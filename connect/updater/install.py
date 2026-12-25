"""One-time installation on an existing, single-domain Connect VPS."""

import argparse
import fcntl
import json
import os
import pwd
import re
import shutil
import stat
import sys
import tempfile
import time
import zipfile
from pathlib import Path

import worker as w
import ingress

UNIT = "boilernaya-connect-updater.service"
DOMAIN = "boilernaia.duckdns.org"


# These are bootstrap templates under /opt, never the active files in /etc/nginx.
# A site-specific template can be kept without accepting modified scripts or code.
TEMPLATES = frozenset(
    {
        "infra/nginx/connect-tls.conf",
        "infra/nginx/connect-runtime.conf",
        "infra/nginx/connect-homes.conf",
        "infra/nginx/connect-wildcard.conf.example",
    }
)


def tls_config(current):
    # Match complete, uncommented directives in the standard single-domain layout.
    lines = current.splitlines(keepends=True)
    contents = [line.partition("#")[0].strip() for line in lines]

    def unique(pattern, message):
        found = [i for i, line in enumerate(contents) if re.fullmatch(pattern, line)]
        w.require(len(found) == 1, message)
        return found[0]

    name = unique(r"server_name\s+" + re.escape(DOMAIN) + r"\s*;", "Unknown TLS vhost")
    upstream = unique(r"proxy_pass\s+http://\$connect_upstream\s*;", "Unknown Connect upstream")
    locations = [i for i in range(name + 1, upstream) if re.match(r"location\s", contents[i])]
    w.require(
        locations and re.fullmatch(r"location\s+/\s*\{", contents[locations[-1]]), "Unknown HA location"
    )
    start = locations[-1]
    end = next((i for i in range(upstream + 1, len(lines)) if contents[i] == "}"), None)
    w.require(end is not None, "Missing end of HA location")

    # Migrate only the two exact legacy values in the HA location. API and
    # Chisel use the same directives intentionally and must retain them.
    def header_index(header):
        pattern = re.compile(r"(?i)proxy_set_header\s+" + re.escape(header) + r"(?:\s|$)")
        indexes = [i for i in range(start + 1, end) if pattern.match(contents[i])]
        w.require(len(indexes) <= 1, "Duplicate HA header " + header)
        return indexes[0] if indexes else None

    def migrate(index, header, legacy, expected):
        match = re.fullmatch(
            r"(?i)(proxy_set_header\s+" + re.escape(header) + r"\s+)([^;\s]+)\s*;", contents[index]
        )
        w.require(match and match[2] in (legacy, expected), "Conflicting upstream header " + header)
        if match[2] == legacy:
            # Keep original indentation, trailing comment and whitespace.
            offset = len(lines[index]) - len(lines[index].lstrip())
            lines[index] = (
                lines[index][: offset + match.start(2)] + expected + lines[index][offset + match.end(2) :]
            )
            print("Migrating legacy HA header:", header, flush=True)

    host = header_index("Host")
    w.require(host is not None, "Missing HA upstream Host")
    migrate(host, "Host", "$host", "127.0.0.1")

    def append(index, directive):
        indent = re.match(r"[ \t]*", lines[index]).group()
        lines[index] += indent + directive + "\n"

    guard = 'if ($host != "' + DOMAIN + '") { return 404; }'
    if guard not in contents[name + 1 : start]:
        append(name, guard)
    for header in ["X-Forwarded-For", "X-Real-IP", "Forwarded"]:
        index = header_index(header)
        if index is None:
            append(host, "proxy_set_header " + header + ' "";')
        elif header == "X-Forwarded-For":
            migrate(index, header, "$remote_addr", '""')
        else:
            w.require(
                re.fullmatch(r"(?i)proxy_set_header\s+" + header + r'\s+""\s*;', contents[index]),
                "Conflicting upstream header " + header,
            )
    site = "".join(lines)
    return ingress.migrate(site) if ingress.OLD in site else site


def plan(bootstrap, files):
    extra = bootstrap["extra"]
    new = {**extra, **{"server/app/" + k: v for k, v in files.items()}}
    result = {}
    conflicts = []
    for name, value in new.items():
        path = w.ROOT / name
        w.require(
            path.resolve() == path and (not path.exists() or path.is_file()),
            "Unsafe release path: " + str(path),
        )
        if path.exists():
            current = path.read_bytes()
            if current == value.encode():
                continue
            if w.digest(current) not in bootstrap["known"].get(name, ()):
                if name in TEMPLATES:
                    print("Keeping local Nginx template:", path, flush=True)
                else:
                    conflicts.append(str(path))
                continue
        result[path] = value.encode()
    w.require(not conflicts, "Local modifications: " + ", ".join(conflicts))
    runtime = extra["infra/nginx/connect-runtime.conf"].encode()
    if w.RUNTIME.read_bytes() != runtime:
        w.require(
            w.digest(w.RUNTIME.read_bytes())
            in bootstrap["known"].get("infra/nginx/connect-runtime.conf", ()),
            "Custom Nginx runtime",
        )
        result[w.RUNTIME] = runtime
    if w.VHOST.parent == Path("/etc/nginx/sites-available"):
        w.VHOST = ingress.active_site()
    tls = tls_config(w.VHOST.read_text()).encode()
    if tls != w.VHOST.read_bytes():
        result[w.VHOST] = tls
    return result


def check_nginx_candidate(changes):
    # Ubuntu loads conf.d/*.conf lexically, so homes (first map) precedes runtime.
    # Test the proposed files without touching the live config or stopping the API.
    with tempfile.TemporaryDirectory(prefix="connect-nginx-") as directory:
        root = Path(directory)
        conf = root / "conf.d"
        conf.mkdir()
        for source, target in (
            (w.MAP, conf / "connect-homes.conf"),
            (w.RUNTIME, conf / "connect-runtime.conf"),
            (w.VHOST, root / "site.conf"),
        ):
            target.write_bytes(changes[source] if source in changes else source.read_bytes())
        main = root / "nginx.conf"
        main.write_text(
            "pid test.pid; error_log stderr; events {}\n"
            "http { access_log off; client_body_temp_path body; proxy_temp_path proxy; "
            "fastcgi_temp_path fastcgi; uwsgi_temp_path uwsgi; scgi_temp_path scgi;\n"
            "include conf.d/*.conf; include site.conf; }\n"
        )
        w.run("nginx", "-t", "-p", directory + "/", "-c", main)
    print("Connect Nginx candidate OK", flush=True)


# Earlier deployments used sudo cp -a, preserving the ubuntu account as owner.
# Trust only a fixed set of release paths and bytes from verified baselines.
def permission_plan(bootstrap, files, changes, legacy_uid):
    expected = {name: set(hashes) for name, hashes in bootstrap["known"].items()}
    for name, value in {**bootstrap["extra"], **{"server/app/" + k: v for k, v in files.items()}}.items():
        expected.setdefault(name, set()).add(w.digest(value.encode()))
    managed = {p.relative_to(w.ROOT).as_posix() for p in changes if p.is_relative_to(w.ROOT)}
    managed.update(
        (
            "infra/scripts/admin.sh",
            "infra/scripts/backup.sh",
            "infra/docker-compose.yml",
            "server/requirements.lock",
        )
    )
    managed.update("server/app/" + name for name in files)
    managed.update("server/migrations/" + p.name for p in (w.ROOT / "server/migrations").glob("*.sql"))
    dirs = {w.ROOT}
    for name in managed:
        dirs.update(p for p in (w.ROOT / name).parents if p.is_relative_to(w.ROOT))
    paths = sorted(dirs, key=lambda p: (len(p.parts), str(p))) + [w.ROOT / name for name in sorted(managed)]
    repairs = {}
    errors = []
    for path in paths:
        directory = path in dirs
        if not directory and path in changes and not path.exists() and not path.is_symlink():
            continue
        if path.resolve() != path or not path.exists():
            errors.append(f"Unexpected or missing path {path}")
            continue
        st = path.lstat()
        mode = stat.S_IMODE(st.st_mode)
        valid = stat.S_ISDIR(st.st_mode) if directory else stat.S_ISREG(st.st_mode) and st.st_nlink == 1
        if not valid or st.st_uid not in (0, legacy_uid) or mode & 0o7002:
            errors.append(f"Unsafe owner or mode {path} (uid={st.st_uid}, mode={mode:o})")
            continue
        if st.st_uid == 0 and not mode & 0o022:
            continue
        checksum = None
        if not directory:
            checksum = w.digest(path.read_bytes())
            if checksum not in expected.get(path.relative_to(w.ROOT).as_posix(), ()):
                errors.append(f"Unknown contents, cannot repair ownership of {path}")
                continue
        # Preserve the connect group on server files. No new access bits.
        gid = st.st_gid if st.st_uid == 0 else 0
        repairs[path] = dict(
            uid=st.st_uid,
            gid=st.st_gid,
            mode=mode,
            dev=st.st_dev,
            ino=st.st_ino,
            group=gid,
            secure_mode=mode & ~0o022,
            checksum=checksum,
        )
    w.require(not errors, "Permission check failed:\n" + "\n".join(errors))
    for path, entry in repairs.items():
        print(f"Permission plan: {path} -> root:{entry['group']} {entry['secure_mode']:04o}", flush=True)
    return repairs


def secure_legacy_paths(repairs):
    if not repairs:
        return
    # Keep original metadata for the operator. Do not re-grant write access on rollback.
    log = w.STATE / ("permissions-" + str(time.time_ns()) + ".json")
    w.write(log, w.encode({str(p): entry for p, entry in repairs.items()}))
    for path, entry in repairs.items():
        directory = entry["checksum"] is None
        w.require(path.resolve() == path, "Path changed: " + str(path))
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | (os.O_DIRECTORY if directory else 0))
        try:
            st = os.fstat(fd)
            w.require(
                (st.st_dev, st.st_ino, st.st_uid, st.st_gid, stat.S_IMODE(st.st_mode))
                == (entry["dev"], entry["ino"], entry["uid"], entry["gid"], entry["mode"]),
                "Ownership changed during installation: " + str(path),
            )
            if directory:
                os.fchown(fd, 0, entry["group"])
                os.fchmod(fd, entry["secure_mode"])
            else:
                w.require(stat.S_ISREG(st.st_mode) and st.st_nlink == 1, "Unsafe file: " + str(path))
                with os.fdopen(fd, "rb", closefd=False) as src:
                    data = src.read()
                w.require(
                    w.digest(data) == entry["checksum"], "File changed during installation: " + str(path)
                )
                # Atomic replacement also detaches previously opened writable file descriptors.
                w.write(path, data, entry["secure_mode"], entry["group"])
        finally:
            os.close(fd)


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
    w.require(
        w.ROOT.resolve() == w.ROOT and w.ROOT.stat().st_uid == 0 and not w.ROOT.stat().st_mode & 0o022,
        "Unsafe installation root",
    )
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
    try:
        legacy_uid = pwd.getpwnam("ubuntu").pw_uid
    except KeyError:
        legacy_uid = None
    repairs = permission_plan(boot, files, changes, legacy_uid)
    w.snapshot([p for p in changes if p not in repairs] + [w.MAP])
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
            path.resolve() == path
            and (
                not path.exists()
                or (path.is_dir() and path.stat().st_uid == 0 and not path.stat().st_mode & 0o022)
            ),
            "Unsafe updater directory",
        )
    check_nginx_candidate(changes)
    print("Preflight OK. Files to update:", len(changes), flush=True)
    if not apply:
        return
    w.HOME.mkdir(mode=0o700, exist_ok=True)
    w.STATE.mkdir(mode=0o700, exist_ok=True)
    shutil.chown(w.STATE, group="connect")
    w.STATE.chmod(0o750)
    secure_legacy_paths(repairs)
    w.require(not permission_plan(boot, files, changes, legacy_uid), "Permission repair incomplete")
    w.require(plan(boot, files) == changes, "File changes during preflight")
    w.snapshot([*changes, w.MAP])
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
