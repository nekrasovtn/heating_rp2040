"""One-time Nginx adjustment for Connect installations through r5."""
import os
from pathlib import Path
import shutil
import stat
import subprocess
import tempfile
import time

BASE = Path("/etc/nginx")
ENABLED = BASE / "sites-enabled/boilernaya-connect.conf"
OLD = '    add_header X-Frame-Options "DENY" always;'
NEW = '''    # HA embeds Supervisor add-ons on its own origin only.
    set $connect_frames DENY;
    if ($uri ~ "^/api/hassio_ingress/") { set $connect_frames SAMEORIGIN; }
    add_header X-Frame-Options $connect_frames always;'''


def migrate(site):
    if NEW in site and OLD not in site:
        return site
    if site.count(OLD) != 1 or "$connect_frames" in site or "proxy_pass http://$connect_upstream;" not in site:
        raise RuntimeError("Unknown Connect frame policy, no changes made")
    return site.replace(OLD, NEW)


def active_site(enabled=ENABLED, base=BASE):
    path = enabled.resolve(strict=True)
    if not path.is_relative_to(base) or not path.is_file():
        raise RuntimeError("Unexpected Nginx site path")
    return path


def verify_loaded():
    # Never print the configuration or any embedded secrets.
    dump = subprocess.check_output(["nginx", "-T"]).decode(errors="replace")
    site = dump.partition("# configuration file " + str(ENABLED) + ":")[2].split("# configuration file ", 1)[0]
    if NEW not in site or OLD in site:
        raise RuntimeError("Nginx did not load the updated Connect site")


def main():
    if os.geteuid():
        raise RuntimeError("Run as root on the Connect VPS")
    site = active_site()
    print("Active site:", site, flush=True)
    info = site.stat()
    if info.st_uid or info.st_mode & 0o022:
        raise RuntimeError("Unsafe site owner or permissions")
    subprocess.run(["nginx", "-t"], check=True)
    old = site.read_text()
    new = migrate(old)
    if old == new:
        verify_loaded()
        print("Ingress already configured")
        return
    backup = Path("/var/backups") / time.strftime("connect-nginx-%Y%m%d-%H%M%S.bak")
    with backup.open("xb") as f:
        os.fchmod(f.fileno(), 0o600)
        f.write(old.encode())
    print("Backup:", backup, flush=True)
    with tempfile.TemporaryDirectory(dir=BASE) as tmp:
        candidate = Path(tmp) / "site"
        shutil.copy2(site, candidate)
        candidate.write_text(new)
        os.chown(candidate, 0, info.st_gid)
        os.chmod(candidate, stat.S_IMODE(info.st_mode))
        if site.read_text() != old:
            raise RuntimeError("Configuration changed, run again")
        candidate.replace(site)
        try:
            verify_loaded()
            subprocess.run(["systemctl", "reload", "nginx"], check=True)
        except BaseException:
            shutil.copy2(site, candidate)
            candidate.write_text(old)
            os.chown(candidate, 0, info.st_gid)
            candidate.replace(site)
            subprocess.run(["nginx", "-t"], check=True)
            subprocess.run(["systemctl", "reload", "nginx"], check=True)
            raise
    print("Connect Ingress OK")


if __name__ == "__main__":
    main()
