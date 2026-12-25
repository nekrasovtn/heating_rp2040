"""One-time Nginx adjustment for Connect installations through r5."""
import os
from pathlib import Path
import shutil
import stat
import subprocess
import tempfile
import time

SITE = Path("/etc/nginx/sites-available/boilernaya-connect.conf")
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


def main():
    if os.geteuid() or SITE.resolve() != SITE or not SITE.is_file():
        raise RuntimeError("Run as root on the Connect VPS")
    info = SITE.stat()
    if info.st_uid or info.st_mode & 0o022:
        raise RuntimeError("Unsafe site owner or permissions")
    subprocess.run(["nginx", "-t"], check=True)
    old = SITE.read_text()
    new = migrate(old)
    if old == new:
        print("Ingress already configured")
        return
    backup = SITE.with_name(SITE.name + time.strftime(".%Y%m%d-%H%M%S.bak"))
    with backup.open("xb") as f:
        os.fchmod(f.fileno(), 0o600)
        f.write(old.encode())
    print("Backup:", backup, flush=True)
    with tempfile.TemporaryDirectory(dir=SITE.parent) as tmp:
        candidate = Path(tmp) / "site"
        shutil.copy2(SITE, candidate)
        candidate.write_text(new)
        os.chown(candidate, 0, info.st_gid)
        os.chmod(candidate, stat.S_IMODE(info.st_mode))
        if SITE.read_text() != old:
            raise RuntimeError("Configuration changed, run again")
        candidate.replace(SITE)
        try:
            subprocess.run(["nginx", "-t"], check=True)
            subprocess.run(["systemctl", "reload", "nginx"], check=True)
        except BaseException:
            shutil.copy2(SITE, candidate)
            candidate.write_text(old)
            os.chown(candidate, 0, info.st_gid)
            candidate.replace(SITE)
            subprocess.run(["nginx", "-t"], check=True)
            subprocess.run(["systemctl", "reload", "nginx"], check=True)
            raise
    print("Connect Ingress OK")


if __name__ == "__main__":
    main()
