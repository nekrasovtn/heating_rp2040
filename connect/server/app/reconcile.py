from __future__ import annotations

import argparse
import asyncio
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

LOG = logging.getLogger("boilernaya-reconcile")
USERS_PATH = Path("/etc/boilernaya-connect/users.json")
MAP_PATH = Path("/etc/nginx/conf.d/connect-homes.conf")
STATE_PATH = Path("/var/lib/boilernaya-connect/reconciler-state.json")


def nginx_map(homes) -> str:
    lines = ["# Managed by boilernaya-reconcile. Do not edit.", "map $cookie_connect_home $connect_upstream {", '    default "";']
    for home in sorted(homes, key=lambda item: item["reverse_port"]):
        lines.append(f'    {home["id"]} 127.0.0.1:{home["reverse_port"]};')
    lines.append("}")
    return "\n".join(lines) + "\n"


def chisel_users(homes, current: dict, pending: dict[uuid.UUID, str]) -> tuple[dict, list[str]]:
    users: dict[str, list[str]] = {}
    missing: list[str] = []
    for home in homes:
        home_id = home["id"]
        secret = pending.get(home_id)
        if not secret:
            prefix = f"{home_id}:"
            auth = next((key for key in current if key.startswith(prefix)), None)
            if auth:
                secret = auth[len(prefix):]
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
        LOG.warning("Could not close upstream connections for port %s", port)


def previous_ports() -> dict[str, int]:
    try:
        data = json.loads(STATE_PATH.read_text(encoding="utf-8"))
        return {str(key): int(value) for key, value in data.items()}
    except (OSError, ValueError, TypeError, json.JSONDecodeError):
        return {}


async def reconcile_once(pool, settings: Settings, reload_nginx: bool = True) -> None:
    pending, pending_files = read_pending(settings.outbox)
    async with pool.acquire() as connection:
        homes = await connection.fetch(
            "SELECT id,reverse_port,config_version,tunnel_online FROM homes "
            "WHERE tunnel_node=$1 AND status='active' AND subscription_until>now()",
            settings.node,
        )
        # Keep credentials for paused/expired homes so resume works without
        # exposing long-term tunnel secrets in PostgreSQL. Only active homes
        # receive an Nginx route; revoked homes lose their ACL permanently.
        credential_homes = await connection.fetch(
            "SELECT id,reverse_port,config_version FROM homes "
            "WHERE tunnel_node=$1 AND status!='revoked'",
            settings.node,
        )
        active_ids = {home["id"] for home in homes}
        valid_pending = {
            home["id"]: pending[home["id"]][0]
            for home in credential_homes
            if home["id"] in pending and home["config_version"] == pending[home["id"]][1]
        }
        current = json.loads(USERS_PATH.read_text(encoding="utf-8")) if USERS_PATH.exists() else {}
        users, missing = chisel_users(credential_homes, current, valid_pending)
        if missing:
            LOG.error("No tunnel secret available for %s active homes", len(missing))
        users_changed = atomic_write(
            USERS_PATH,
            (json.dumps(users, sort_keys=True, separators=(",", ":")) + "\n").encode("utf-8"),
            0o640,
            "root",
            "chisel",
        )
        old_ports = previous_ports()
        new_ports = {str(home["id"]): home["reverse_port"] for home in homes}
        previous_map = MAP_PATH.read_bytes() if MAP_PATH.exists() else None
        map_changed = atomic_write(
            MAP_PATH, nginx_map(homes).encode("utf-8"), 0o644, "root", "root"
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
        for home in homes:
            is_online = home["reverse_port"] in online
            if is_online != home["tunnel_online"]:
                await connection.execute(
                    "UPDATE homes SET tunnel_online=$1,tunnel_changed_at=now() WHERE id=$2",
                    is_online,
                    home["id"],
                )
        await connection.execute(
            "UPDATE homes SET tunnel_online=false,tunnel_changed_at=now() "
            "WHERE tunnel_node=$1 AND tunnel_online AND NOT (id=ANY($2::uuid[]))",
            settings.node,
            list(active_ids),
        )
    for home_id, port in old_ports.items():
        if home_id not in new_ports:
            close_upstream(port)
    for path in pending_files:
        try:
            home_id = uuid.UUID(path.stem)
            if home_id in active_ids or time.time() - path.stat().st_mtime > 300:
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


async def run(once: bool, interval: float) -> None:
    settings = Settings.from_env()
    pool = await create_pool(settings.database_url)
    try:
        while True:
            started = time.monotonic()
            try:
                await reconcile_once(pool, settings)
            except Exception:
                LOG.exception("Reconciliation failed")
            if once:
                return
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
