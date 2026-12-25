from __future__ import annotations

import argparse
import asyncio
import hmac
import json
import logging
import os
import subprocess
import tempfile
import time
import uuid
from pathlib import Path

from .config import Settings
from .db import create_pool
from .plans import home_domain
from .security import digest

LOG = logging.getLogger("boilernaya-reconcile")
USERS_PATH = Path("/etc/boilernaya-connect/users.json")
MAP_PATH = Path("/etc/nginx/conf.d/connect-homes.conf")
STATE_PATH = Path("/var/lib/boilernaya-connect/reconciler-state.json")


def nginx_map(homes, domain="") -> str:
    if domain:
        domain = home_domain(domain)
    lines = ["# Managed by boilernaya-reconcile. Do not edit."]
    # Never accept a routing cookie on a dedicated hostname, or vice versa.
    for variable, output, active in (("$cookie_connect_home", "$connect_upstream", not domain),
                                     ("$host", "$connect_by_host", bool(domain))):
        lines.extend([f"map {variable} {output} {{", '    default "";'])
        if active:
            for home in sorted(homes, key=lambda item: item["reverse_port"]):
                name = str(home["id"]) + ("." + domain if domain else "")
                lines.append(f'    {name} 127.0.0.1:{home["reverse_port"]};')
        lines.append("}")
    return "\n".join(lines) + "\n"


def chisel_users(homes, current: dict, pending: dict[uuid.UUID, str]) -> tuple[dict, list[str]]:
    users: dict[str, list[str]] = {}
    missing: list[str] = []
    indexed = {}
    for key in current:
        name, sep, value = key.partition(":")
        if sep:
            indexed[name] = value
    for home in homes:
        home_id = home["id"]
        secret = pending.get(home_id) or indexed.get(str(home_id))
        if secret and home.get("secret_hash") is not None:
            if not hmac.compare_digest(home["secret_hash"], digest(secret)):
                secret = None
        if not secret:
            missing.append(str(home_id))
            continue
        users[f"{home_id}:{secret}"] = [f"^R:127\\.0\\.0\\.1:{home['reverse_port']}$"]
    return users, missing


def atomic_write(path: Path, content: bytes, mode: int, owner: str, group: str) -> bool:
    import grp
    import pwd

    previous = path.read_bytes() if path.exists() else None
    if previous == content:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(prefix=f".{path.name}.", dir=path.parent)
    try:
        os.fchmod(fd, mode)
        os.fchown(fd, pwd.getpwnam(owner).pw_uid, grp.getgrnam(group).gr_gid)
        with os.fdopen(fd, "wb") as handle:
            handle.write(content)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    except BaseException:
        try:
            os.close(fd)
        except OSError:
            pass
        Path(temporary).unlink(missing_ok=True)
        raise
    return True


def read_pending(outbox: Path) -> tuple[dict[uuid.UUID, tuple[str, int]], list[Path]]:
    pending: dict[uuid.UUID, tuple[str, int]] = {}
    files: list[Path] = []
    if not outbox.exists():
        return pending, files
    for path in outbox.glob("*.json"):
        try:
            if path.stat().st_size > 4096:
                continue
            data = json.loads(path.read_text(encoding="utf-8"))
            home_id = uuid.UUID(data["home_id"])
            secret = data["secret"]
            version = int(data["config_version"])
            if path.name != f"{home_id}.json" or len(secret) < 40 or len(secret) > 128 or version < 1:
                continue
            pending[home_id] = (secret, version)
            files.append(path)
        except (OSError, ValueError, KeyError, TypeError, json.JSONDecodeError):
            LOG.warning("Ignoring an invalid outbox file")
    return pending, files


def listening_ports() -> set[int]:
    output = subprocess.check_output(["ss", "-ltnH"], text=True, timeout=10)
    ports: set[int] = set()
    for line in output.splitlines():
        columns = line.split()
        if len(columns) < 4:
            continue
        try:
            ports.add(int(columns[3].rsplit(":", 1)[1]))
        except (ValueError, IndexError):
            continue
    return ports


def close_upstream(port: int) -> None:
    result = subprocess.run(
        ["ss", "-K", f"dst 127.0.0.1 and dport = :{port}"],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        timeout=5,
        check=False,
    )
    if result.returncode:
        raise RuntimeError(f"Unable to close upstream connections for port {port}")
    if subprocess.check_output(["ss", "-tnH", "state", "established",
                                f"dst 127.0.0.1 and dport = :{port}"], timeout=5).strip():
        raise RuntimeError(f"Connections remain on port {port}")


def previous_ports() -> dict[str, int]:
    try:
        data = json.loads(STATE_PATH.read_text(encoding="utf-8"))
        return {str(key): int(value) for key, value in data.items()}
    except (OSError, ValueError, TypeError, json.JSONDecodeError):
        return {}


async def reconcile_once(pool, settings: Settings, reload_nginx: bool = True) -> None:
    started = time.monotonic()
    pending, pending_files = read_pending(settings.outbox)
    async with pool.acquire() as connection:
        # One snapshot. Subscription edits change config_version, not the
        # identity of the queued Chisel credential.
        credential_homes = await connection.fetch(
            "SELECT id,reverse_port,secret_hash,"
            "(status='active' AND subscription_until>now()) AS eligible FROM homes "
            "WHERE tunnel_node=$1 AND status!='revoked'", settings.node,
        )
        valid_pending = {
            home["id"]: pending[home["id"]][0]
            for home in credential_homes
            if home["id"] in pending
            and hmac.compare_digest(home["secret_hash"], digest(pending[home["id"]][0]))
        }
        revoked_pending = set()
        unconfirmed = pending.keys() - valid_pending.keys()
        if unconfirmed:
            revoked_pending = {row["id"] for row in await connection.fetch(
                "SELECT id FROM homes WHERE tunnel_node=$1 AND status='revoked' AND id=ANY($2::uuid[])",
                settings.node, list(unconfirmed),
            )}
        current = json.loads(USERS_PATH.read_text(encoding="utf-8")) if USERS_PATH.exists() else {}
        if current and not credential_homes:
            # Empty database during restore is not the same as a final revocation.
            known = await connection.fetchval(
                "SELECT EXISTS(SELECT 1 FROM homes WHERE tunnel_node=$1)", settings.node,
            )
            if not known:
                raise RuntimeError("No database inventory for configured node. Check restore and node name")
        users, missing = chisel_users(credential_homes, current, valid_pending)
        if missing:
            LOG.error("No tunnel secret available for %s homes", len(missing))
        missing_ids = set(missing)
        homes = [h for h in credential_homes if h["eligible"] and str(h["id"]) not in missing_ids]
        users_changed = atomic_write(
            USERS_PATH,
            (json.dumps(users, sort_keys=True, separators=(",", ":")) + "\n").encode("utf-8"),
            0o640,
            "root",
            "chisel",
        )
        old_ports = previous_ports()
        new_ports = {str(home["id"]): home["reverse_port"] for home in homes}
        domain = await connection.fetchval("SELECT value FROM server_settings WHERE key=$1",
                                           "routing:" + settings.node) or ""
        routing_error = domain and domain != settings.homes_domain
        if routing_error:
            # Never keep a stale map (including revoked homes), and never
            # silently fall back to the shared origin on a configuration error.
            homes = []
            domain = ""
            new_ports = {}
        previous_map = MAP_PATH.read_bytes() if MAP_PATH.exists() else None
        map_changed = atomic_write(
            MAP_PATH, nginx_map(homes, domain).encode("utf-8"), 0o644, "root", "root"
        )
        if map_changed and reload_nginx:
            try:
                subprocess.run(["nginx", "-t"], check=True, timeout=15, capture_output=True)
                subprocess.run(["systemctl", "reload", "nginx"], check=True, timeout=15, capture_output=True)
            except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as exc:
                detail = getattr(exc, "stderr", None) or getattr(exc, "stdout", None) or b""
                if isinstance(detail, bytes):
                    detail = detail.decode("utf-8", errors="replace")
                LOG.error("Nginx rejected the generated home map: %s", detail.strip() or exc)
                if previous_map is not None:
                    atomic_write(MAP_PATH, previous_map, 0o644, "root", "root")
                    subprocess.run(["nginx", "-t"], check=False, timeout=15, capture_output=True)
                    subprocess.run(["systemctl", "reload", "nginx"], check=False, timeout=15, capture_output=True)
                raise
        if users_changed:
            LOG.info("Updated Chisel ACL for %s homes", len(users))
        online = listening_ports()
        online_ids = [home["id"] for home in homes if home["reverse_port"] in online]
        await connection.execute(
            "WITH desired AS (SELECT id, (status='active' AND subscription_until>now() "
            "AND id=ANY($2::uuid[])) AS connected FROM homes WHERE tunnel_node=$1) "
            "UPDATE homes h SET tunnel_online=d.connected, tunnel_changed_at=now() "
            "FROM desired d WHERE h.id=d.id AND h.tunnel_online IS DISTINCT FROM d.connected",
            settings.node, online_ids,
        )
    for home_id, port in old_ports.items():
        if home_id not in new_ports:
            try:
                close_upstream(port)
            except (OSError, RuntimeError, subprocess.SubprocessError):
                LOG.exception("Will retry upstream shutdown for port %s", port)
                new_ports[home_id] = port
    if reload_nginx and not routing_error:
        await pool.execute("INSERT INTO server_settings(key,value) VALUES($1,$2) ON CONFLICT(key) "
                           "DO UPDATE SET value=excluded.value,updated_at=now() "
                           "WHERE server_settings.value IS DISTINCT FROM excluded.value",
                           "applied:" + settings.node, domain)
    # Never acknowledge an uncommitted activation. A file can appear before
    # its database transaction commits. Retain unmatched entries for review.
    for path in pending_files:
        try:
            home_id = uuid.UUID(path.stem)
            if home_id in valid_pending or home_id in revoked_pending:
                path.unlink(missing_ok=True)
        except (OSError, ValueError):
            continue
    atomic_write(
        STATE_PATH,
        (json.dumps(new_ports, sort_keys=True) + "\n").encode("utf-8"),
        0o600,
        "root",
        "root",
    )

    if routing_error:
        raise RuntimeError("Routing domain does not match provisioned wildcard")
    remaining = sum(1 for _ in settings.outbox.glob("*.json")) + len(new_ports) - len(homes)
    await pool.execute(
        "INSERT INTO reconcile_status(node,finished_at,duration_ms,missing,pending) "
        "VALUES ($1,now(),$2,$3,$4) ON CONFLICT(node) DO UPDATE SET "
        "finished_at=excluded.finished_at,duration_ms=excluded.duration_ms,"
        "missing=excluded.missing,pending=excluded.pending",
        settings.node, int((time.monotonic() - started) * 1000), len(missing), remaining,
    )
    if missing:
        raise RuntimeError(f"Missing Chisel configuration for {len(missing)} homes")


async def run(once: bool, interval: float) -> None:
    settings = Settings.from_env()
    pool = await create_pool(settings.database_url)
    try:
        if once:
            await reconcile_once(pool, settings)
            return
        while True:
            started = time.monotonic()
            try:
                await reconcile_once(pool, settings)
            except Exception:
                LOG.exception("Reconciliation failed")
            delay = max(1.0, interval - (time.monotonic() - started))
            await asyncio.sleep(delay)
    finally:
        await pool.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Reconcile Connect homes with Chisel and Nginx")
    parser.add_argument("--once", action="store_true")
    parser.add_argument("--interval", type=float, default=5.0)
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    asyncio.run(run(args.once, max(2.0, args.interval)))

if __name__ == "__main__":
    main()
