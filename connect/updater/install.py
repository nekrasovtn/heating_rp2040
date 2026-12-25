"""One-time installation on an existing, single-domain Connect VPS."""

import argparse
import fcntl
import json
import os
import re
import shutil
import sys
import time
import zipfile
from pathlib import Path

import worker as w

UNIT = "boilernaya-connect-updater.service"
DOMAIN = "boilernaia.duckdns.org"


def tls_config(current):
    # Add only the required proxy guards, preserving certificate paths and local TLS options.
    anchor = "        proxy_pass http://$connect_upstream;"
    host = "        proxy_set_header Host 127.0.0.1;"
    name = "    server_name " + DOMAIN + ";"
    guard = '    if ($host != "' + DOMAIN + '") { return 404; }'
    w.require(current.count(anchor) == 1 and current.count(name) == 1, "Unknown TLS vhost")
    top, tail = current.split(anchor)
    w.require(tail.count(host) == 1 and "location " not in tail, "Unknown upstream")
    if guard not in top:
        top = top.replace(name, name + "\n" + guard)
    for header in ["Forwarded", "X-Real-IP", "X-Forwarded-For"]:
        pattern = r"(?im)^\s*proxy_set_header\s+" + header + r"\s+([^;]*);"
        values = re.findall(pattern, tail)
        w.require(not values or values == ['""'], "Conflicting upstream header " + header)
        if not values:
            tail = tail.replace(host, host + "\n        proxy_set_header " + header + ' "";')
    return top + anchor + tail


def plan(bootstrap, files):
    extra = bootstrap["extra"]
    new = {**extra, **{"server/app/" + k: v for k, v in files.items()}}
    result = {}
    for name, value in new.items():
        path = w.ROOT / name
        if path.exists():
            current = path.read_bytes()
            if current == value.encode():
                continue
            w.require(
                w.digest(current) in bootstrap["known"].get(name, ()), "Local modifications: " + str(path)
            )
        result[path] = value.encode()
    runtime = extra["infra/nginx/connect-runtime.conf"].encode()
    if w.RUNTIME.read_bytes() != runtime:
        w.require(
            w.digest(w.RUNTIME.read_bytes()) in bootstrap["known"]["infra/nginx/connect-runtime.conf"],
            "Custom Nginx runtime",
        )
        result[w.RUNTIME] = runtime
    tls = tls_config(w.VHOST.read_text()).encode()
    if tls != w.VHOST.read_bytes():
        result[w.VHOST] = tls
    return result


def install(z, apply):
    release = z.read("release.json")
    public = bytes.fromhex(z.read("release.pub").decode())
    boot = json.loads(z.read("bootstrap.json"))
    body = json.loads(release)["release"]
    meta, files = w.verify(release, public, body["channel"], body["compat"])
    print("Connect", meta["version"], meta["channel"], "signature OK", flush=True)
    if apply is None:
        return
    w.require(os.geteuid() == 0, "Use sudo")
    w.require(w.ENV.is_file() and w.PYTHON.is_file() and w.ADMIN.is_file(), "Not a Connect VPS")
    w.run(
        "bash",
        "-ec",
        'source "$1"; test "$CONNECT_DOMAIN" = "$2" && test -z "${CONNECT_HOMES_DOMAIN:-}" || exit 1',
        "check",
        w.ENV,
        DOMAIN,
    )
    w.require(not Path("/etc/nginx/conf.d/connect-wildcard.conf").exists(), "Review wildcard mode separately")
    unit = Path("/etc/systemd/system") / UNIT
    if w.STATE.joinpath("pending.json").exists():
        w.require(apply, "Interrupted installation. Repeat with --apply for recovery.")
        w.restore()
    previous = w.STATE / "status.json"
    if previous.exists() and w.read(previous).get("current"):
        w.require(w.read(previous)["current"] == meta, "Already installed. Use the admin page for updates.")
        w.require((w.HOME / "release.pub").read_bytes() == public, "Existing signing key differs")
        w.validate_live(files["static/admin.js"].encode())
        print("Already installed")
        return
    w.preflight()
    changes = plan(boot, files)
    w.snapshot(changes)
    server = w.ROOT / "server"
    schema = {
        p.name: w.digest(p.read_bytes())
        for p in [server / "requirements.lock", *sorted((server / "migrations").glob("*.sql"))]
    }
    schema["003_subscriptions.sql"] = w.digest(
        boot["extra"]["server/migrations/003_subscriptions.sql"].encode()
    )
    w.require(w.digest(w.encode(schema)) == body["compat"], "Check requirements.lock and migrations")
    w.require(os.access(w.ADMIN, os.X_OK), "admin.sh must be executable")
    for path in (w.HOME, w.STATE):
        w.require(
            path.resolve() == path and (not path.exists() or path.stat().st_uid == 0),
            "Unsafe updater directory",
        )
    print("Preflight OK. Files to update:", len(changes), flush=True)
    if not apply:
        return
    w.HOME.mkdir(mode=0o700, exist_ok=True)
    w.STATE.mkdir(mode=0o700, exist_ok=True)
    shutil.chown(w.STATE, group="connect")
    w.STATE.chmod(0o750)
    w.write(w.HOME / "worker.py", z.read("worker.py"))
    w.write(w.HOME / "release.pub", public)
    w.write(unit, z.read(UNIT), 0o644)
    w.run("systemctl", "daemon-reload")
    w.write(w.package(meta), release)
    state = dict(channel=meta["channel"], highest={meta["channel"]: meta}, current=None)
    w.deploy(state, meta, files, changes, first=True)
    print("Backup:", state["backup"], flush=True)


if __name__ == "__main__":
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group(required=True)
    for name in ("check", "apply", "check-package"):
        modes.add_argument("--" + name, action="store_true")
    args = parser.parse_args()
    with zipfile.ZipFile(sys.argv[0]) as z:
        if args.check_package:
            install(z, None)
        elif w.SOCKET.is_socket() and w.STATE.joinpath("status.json").is_file():
            w.require(not w.read(w.STATE / "status.json").get("busy"), "Agent is busy")
            install(z, False)
        else:
            with open("/run/boilernaya-connect-update.lock", "a") as lock:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                install(z, args.apply)

    if args.apply:
        # The service takes the same lock, so start it only after releasing ours.
        w.run("systemctl", "enable", "--now", UNIT)
        for _ in range(25):
            if w.SOCKET.is_socket():
                w.run("systemctl", "is-active", "--quiet", UNIT)
                print("Connect OK · https://" + DOMAIN + "/connect/admin/updates")
                break
            time.sleep(0.4)
        else:
            raise RuntimeError("Check journalctl -u " + UNIT)
