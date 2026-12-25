"""Connect update agent. Only locally pinned, signed releases from one repository."""

import base64
import fcntl
import hashlib
import json
import logging
import os
import re
import shutil
import socket
import subprocess as sp
import tempfile
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

ROOT = Path("/opt/boilernaya-connect")
HOME = ROOT / "updater"
STATE = Path("/var/lib/boilernaya-updater")
SOCKET = Path("/run/boilernaya-updater/control.sock")
CHANNELS = ("developer", "stable", "beta")
BASE = "https://raw.githubusercontent.com/nekrasovtn/heating_rp2040/developer/connect/releases/"
LIMIT = 2 * 1024 * 1024
INTERVAL = 21600
BACKUPS = Path("/var/backups/boilernaya-connect")
VHOST = Path("/etc/nginx/sites-available/boilernaya-connect.conf")
RUNTIME = Path("/etc/nginx/conf.d/connect-runtime.conf")
MAP = Path("/etc/nginx/conf.d/connect-homes.conf")
ENV = Path("/etc/boilernaya-connect/connect.env")
API, REC = "boilernaya-connect-api", "boilernaya-connect-reconcile"
PYTHON = ROOT / "venv/bin/python"
ADMIN = ROOT / "infra/scripts/admin.sh"
JS = "server/app/static/admin.js"


def require(ok, msg):
    if not ok:
        raise RuntimeError(msg)


def run(*cmd):
    return sp.run(cmd, check=True, stdout=sp.PIPE, timeout=1800).stdout


def encode(data):
    return json.dumps(data, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def compat(server):
    files = [server / "requirements.lock", *sorted((server / "migrations").glob("*.sql"))]
    return digest(encode({p.name: digest(p.read_bytes()) for p in files}))


def verify(raw, key, channel, schema):
    require(len(raw) <= LIMIT, "Oversized release")
    envelope = json.loads(raw)
    body = envelope["release"]
    data = encode(body)
    Ed25519PublicKey.from_public_bytes(key).verify(bytes.fromhex(envelope["signature"]), data)
    require(
        body["product"] == "boilernaya-connect-v1" and channel in CHANNELS and body["channel"] == channel,
        "Wrong channel or product",
    )
    require(
        type(body["serial"]) is int
        and body["serial"] > 0
        and re.fullmatch(r"\d+\.\d+\.\d+", body["version"]),
        "Bad version",
    )
    require(body["compat"] == schema, "Incompatible schema or dependencies")
    files = body["files"]
    require(
        {
            "__init__.py",
            "admin.py",
            "main.py",
            "reconcile.py",
            "templates/base.html",
            "templates/updates.html",
            "static/admin.js",
        }
        <= files.keys(),
        "Incomplete release",
    )
    for name, value in files.items():
        require(
            re.fullmatch(r"(?:[\w-]+\.py|templates/[\w-]+\.html|static/[\w-]+\.(?:css|js|svg))", name),
            "Invalid path",
        )
        require(isinstance(value, str), "Expected text")
        if name.endswith(".py"):
            compile(value, name, "exec", dont_inherit=True)
    meta = {k: body[k] for k in ("serial", "channel", "version", "notes")}
    return dict(meta, id=digest(data)), files


def download(channel):
    require(channel in CHANNELS, "Unknown channel")
    return run(
        "curl",
        "-q",
        "--fail",
        "--silent",
        "--show-error",
        "--proto",
        "=https",
        "--max-time",
        "30",
        "--max-filesize",
        str(LIMIT),
        BASE + channel + ".json",
    )


def read(path):
    return json.loads(path.read_bytes())


def now():
    return datetime.now(timezone.utc).strftime("%d.%m.%Y %H:%M UTC")


def write(path, data, mode=0o600, group=None):
    require(path.resolve() == path and not path.is_symlink(), "Unexpected symlink")
    if data is None:
        path.unlink(missing_ok=True)
        return
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as t:
        temp = Path(t.name)
        try:
            t.write(data)
            t.flush()
            if group is not None:
                shutil.chown(temp, group=group)
            os.fchmod(t.fileno(), mode)
            os.fsync(t.fileno())
            os.replace(temp, path)
            fd = os.open(path.parent, os.O_DIRECTORY)
            try:
                os.fsync(fd)
            finally:
                os.close(fd)
        finally:
            temp.unlink(missing_ok=True)


def publish(state, message, *, busy=False, error=False, event=False):
    if event:
        state["history"] = [dict(date=now(), text=message, error=error), *state.get("history", [])][:40]
    state.update(message=message, busy=busy, error=error)
    write(STATE / "status.json", encode(state), 0o640, "connect")


def package(meta):
    require(re.fullmatch("[a-f0-9]{64}", meta["id"]), "Invalid id")
    return STATE / (meta["id"] + ".json")


def unpack(meta):
    actual, files = verify(
        package(meta).read_bytes(),
        (HOME / "release.pub").read_bytes(),
        meta["channel"],
        compat(ROOT / "server"),
    )
    require(meta == actual, "Release mismatch")
    return files


def get(url):
    domain = run("bash", "-ec", 'source "$1"; printf %s "$CONNECT_DOMAIN"', "domain", ENV).decode()
    require(re.fullmatch("[a-zA-Z0-9.-]+", domain), "Invalid domain")
    return run(
        "curl",
        "-q",
        "-fsS",
        "--max-time",
        "5",
        "--noproxy",
        "*",
        "--resolve",
        domain + ":443:127.0.0.1",
        "https://" + domain + url,
    )


def wait_api():
    for _ in range(30):
        try:
            if json.loads(get("/connect/api/v1/health")).get("status") == "ok":
                break
        except (ValueError, sp.CalledProcessError):
            pass
        time.sleep(1)
    else:
        raise RuntimeError("Connect API not ready")


def validate_live(expected):
    wait_api()
    require(b"<form" in get("/connect/admin/login"), "Login template mismatch")
    require(get("/connect/static/admin.js") == expected, "Admin JS mismatch")
    run("bash", ADMIN, "verify-inventory")
    audit = """
import asyncio
from app.config import Settings
from app.db import create_pool
from app.maintenance import verify_inventory
async def check():
    settings=Settings.from_env()
    pool=await create_pool(settings.database_url)
    try:
        await verify_inventory(pool,settings,check_routes=True)
        if not await pool.fetchval("SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version='003_subscriptions.sql')"):
            raise RuntimeError('Missing migration')
    finally:
        await pool.close()
asyncio.run(check())
"""
    run(
        "bash",
        "-ec",
        'set -a; source "$1"; set +a; cd "$2"; exec "$3" -c "$4"',
        "run",
        ENV,
        ROOT / "server",
        PYTHON,
        audit,
    )
    require(b"$connect_by_host" in MAP.read_bytes(), "Route map not updated")
    for s in [API, REC, "nginx", "boilernaya-chisel"]:
        run("systemctl", "is-active", "--quiet", s)


def once():
    run(
        "bash",
        "-ec",
        'set -a; source "$1"; set +a; cd "$2"; exec "$3" -m app.reconcile --once',
        "run",
        ENV,
        ROOT / "server",
        PYTHON,
    )


def backup():
    BACKUPS.mkdir(mode=0o700, parents=True, exist_ok=True)
    dest = Path(tempfile.mkdtemp(prefix="release-", dir=BACKUPS))
    print("Backup directory:", dest, flush=True)
    run("bash", ROOT / "infra/scripts/backup.sh", dest)
    (archive,) = dest.glob("*.tar.zst")
    run("sha256sum", "-c", str(archive) + ".sha256")
    contents = run("tar", "--zstd", "-tf", archive).splitlines()
    require(
        b"./postgres.dump" in contents and b"./rootfs/etc/boilernaya-connect/connect.env" in contents,
        "Incomplete backup",
    )
    return str(archive)


def stop():
    run("systemctl", "stop", REC, API)


def start():
    run("systemctl", "start", API, REC)


class Restored(Exception):
    """Installation failed, previous service recovered."""


def restore():
    journal = STATE / "pending.json"
    pending = read(journal)
    stop()
    for path, entry in pending["original"].items():
        if entry is None:
            write(Path(path), None)
        else:
            data = base64.b64decode(entry["data"])
            if not Path(path).exists() or Path(path).read_bytes() != data:
                write(Path(path), data, entry["mode"], entry["gid"])
    if pending["first"]:
        run("nginx", "-t")
        run("systemctl", "reload", "nginx")
    start()
    wait_api()
    for service in (API, REC, "nginx", "boilernaya-chisel"):
        run("systemctl", "is-active", "--quiet", service)
    old = pending["state"]
    publish(old, "Установка прервана. Предыдущие файлы восстановлены.", event=True, error=True)
    journal.unlink()


def snapshot(changes):
    original = {}
    for path in changes:
        require(path.resolve() == path and path.parent.is_dir(), "Unsafe path")
        if path.exists():
            st = path.stat()
            require(st.st_uid == 0 and not st.st_mode & 0o022, "Unsafe ownership: " + str(path))
            original[str(path)] = dict(
                data=base64.b64encode(path.read_bytes()).decode(), mode=st.st_mode & 0o777, gid=st.st_gid
            )
        else:
            original[str(path)] = None
    return original


def preflight():
    for s in [API, REC, "nginx", "boilernaya-chisel"]:
        run("systemctl", "is-active", "--quiet", s)
    run("nginx", "-t")
    require(json.loads(get("/connect/api/v1/health")).get("status") == "ok", "API unavailable")


def deploy(state, meta, files, changes, *, first=False, rollback=False):
    journal = STATE / "pending.json"
    require(not journal.exists(), "Recovery pending")
    preflight()
    original = snapshot(changes)
    for dest in (STATE, ROOT, BACKUPS if BACKUPS.exists() else BACKUPS.parent):
        require(shutil.disk_usage(dest).free > 128 * 1024 * 1024, "Need free space for backup and recovery")
    if first:
        original.update(snapshot([MAP]))
    name = meta["version"] + " · " + meta["channel"]
    publish(state, "Создаём резервную копию перед установкой " + name, busy=True, event=True)
    write(journal, encode(dict(state=state, original=original, first=first)))
    try:
        stop()
        state["backup"] = backup()
        for dest in (STATE, ROOT):
            require(shutil.disk_usage(dest).free > 16 * 1024 * 1024, "Insufficient space after backup")
        write(journal, encode(dict(state=state, original=original, first=first)))
        publish(state, "Копия проверена. Устанавливаем " + name, busy=True, event=True)
        for path, data in changes.items():
            if path.is_relative_to(ROOT / "server"):
                write(path, data, 0o640, "connect")
            else:
                write(path, data, 0o755 if path.suffix == ".sh" else 0o644)
        if first:
            run("nginx", "-t")
            run("bash", ADMIN, "migrate")
        once()
        if first:
            run("systemctl", "reload", "nginx")
        start()
        publish(state, "Проверяем API, админку и маршруты домов", busy=True, event=True)
        validate_live(files["static/admin.js"].encode())
        state.update(previous=state.get("current"), current=meta, candidate=None, channel=meta["channel"])
        publish(state, ("Выполнен откат на " if rollback else "Установлено ") + name, event=True)
        journal.unlink()
    except BaseException:
        logging.exception("Deployment failed, restoring previous version")
        restore()
        raise Restored("Previous files restored")


def app_changes(old, files):
    changes = {}
    for name in old.keys() | files.keys():
        p = ROOT / "server/app" / name
        expected = old[name].encode() if name in old else None
        require(
            not p.is_symlink() and (p.read_bytes() if p.exists() else None) == expected,
            "Local changes: " + name,
        )
        data = files[name].encode() if name in files else None
        if data != expected:
            changes[p] = data
    return changes


def check(state, channel, manual):
    state.update(channel=channel, candidate=None)
    publish(state, "Проверяем подпись выпуска", busy=True)
    raw = download(channel)
    meta, _ = verify(raw, (HOME / "release.pub").read_bytes(), channel, compat(ROOT / "server"))
    highest = state["highest"].get(channel)
    require(
        not highest or meta["serial"] > highest["serial"] or meta["id"] == highest["id"], "Replayed release"
    )
    state["highest"][channel] = meta
    state["checked"] = now()
    changed = state["current"]["id"] != meta["id"]
    seen = package(meta).exists()
    if changed:
        write(package(meta), raw)
        state["candidate"] = meta
    publish(
        state,
        "Доступна версия " + meta["version"] if changed else "Установлена последняя версия",
        event=manual or (changed and not seen),
    )


def command_ok(state, action, target):
    if action == "check":
        return target in CHANNELS
    key = {"install": "candidate", "rollback": "previous"}.get(action)
    return bool(key and state.get(key) and state[key]["id"] == target)


def execute(action, target, manual=True):
    state = read(STATE / "status.json")
    try:
        require(command_ok(state, action, target), "Stale request")
        if action == "check":
            check(state, target, manual)
        else:
            publish(state, "Проверяем файлы на сервере", busy=True)
            # Let the API finish its response before systemd stops the web process.
            time.sleep(1)
            meta = state["candidate" if action == "install" else "previous"]
            files = unpack(meta)
            changes = app_changes(unpack(state["current"]), files)
            deploy(state, meta, files, changes, rollback=action == "rollback")
    except Restored:
        return
    except Exception as exc:
        logging.exception("Connect update operation failed")
        if (STATE / "pending.json").exists():
            publish(
                state, "Не удалось завершить восстановление. Проверьте журнал службы.", error=True, event=True
            )
            os._exit(1)  # systemd restarts the agent to recover the pending transaction
        msg = "Установка остановлена. Проверьте журнал службы обновлений."
        if action == "check":
            state.update(candidate=None, checked=None)
            msg = "Нет подписанного выпуска для этого канала или GitHub недоступен."
            if not isinstance(exc, (sp.SubprocessError, OSError)):
                msg = "Выпуск отклонён. Проверьте подпись, номер сборки и совместимость."
        publish(state, msg, error=True, event=True)


def serve():
    if (STATE / "pending.json").exists():
        restore()
    state = read(STATE / "status.json")
    if state.get("busy"):
        publish(state, "Проверка прервана. Повторите её.", error=True)
    SOCKET.unlink(missing_ok=True)
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as listener:
        listener.bind(str(SOCKET))
        shutil.chown(SOCKET, group="connect")
        SOCKET.chmod(0o660)
        listener.listen(4)
        listener.settimeout(2)
        task = None
        due = time.monotonic() + 15
        while True:
            busy = task is not None and task.is_alive()
            if not busy and time.monotonic() >= due:
                task = threading.Thread(
                    target=execute, args=("check", read(STATE / "status.json")["channel"], False)
                )
                task.start()
                due = time.monotonic() + INTERVAL
                continue
            try:
                client, _ = listener.accept()
            except TimeoutError:
                continue
            with client:
                try:
                    client.settimeout(1)
                    data = client.makefile("rb").readline(128)
                    action, target = data.decode("ascii").strip().split()
                    if (task is not None and task.is_alive()) or not command_ok(
                        read(STATE / "status.json"), action, target
                    ):
                        client.sendall(b"busy")
                        continue
                    task = threading.Thread(target=execute, args=(action, target))
                    task.start()
                    due = time.monotonic() + INTERVAL
                    client.sendall(b"ok")
                except (ValueError, OSError):
                    continue


if __name__ == "__main__":
    os.umask(0o077)
    with open("/run/boilernaya-connect-update.lock", "a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        serve()
