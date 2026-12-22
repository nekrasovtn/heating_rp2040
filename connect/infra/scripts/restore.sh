#!/usr/bin/env bash
set -euo pipefail
[[ ${EUID:-$(id -u)} -eq 0 ]] || { echo "Run as root" >&2; exit 1; }
[[ $# -eq 1 ]] || { echo "Usage: restore.sh /path/to/archive.tar.zst" >&2; exit 1; }
ARCHIVE="$(realpath "$1")"
[[ -s "$ARCHIVE" ]] || { echo "Archive not found" >&2; exit 1; }

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
tar --zstd -xpf "$ARCHIVE" -C "$WORK"
[[ -d "$WORK/rootfs/opt/boilernaya-connect/infra" ]] || { echo "Invalid Connect archive" >&2; exit 1; }

install -d -m 0755 /opt/boilernaya-connect
cp -a "$WORK/rootfs/opt/boilernaya-connect/infra/." /opt/boilernaya-connect/infra/
chmod +x /opt/boilernaya-connect/infra/scripts/*.sh
/opt/boilernaya-connect/infra/scripts/bootstrap.sh

cp -a "$WORK/rootfs/etc/boilernaya-connect/." /etc/boilernaya-connect/
for item in \
  /etc/ssh/sshd_config.d/00-boilernaya-connect.conf \
  /etc/sysctl.d/60-boilernaya-connect.conf \
  /etc/fail2ban/jail.d/boilernaya-connect.local \
  /etc/nginx/sites-available/boilernaya-connect.conf \
  /etc/docker/daemon.json; do
  [[ -e "$WORK/rootfs/$item" ]] && cp -a "$WORK/rootfs/$item" "$item"
done
[[ -d "$WORK/rootfs/etc/ufw" ]] && cp -a "$WORK/rootfs/etc/ufw/." /etc/ufw/

chown root:chisel /etc/boilernaya-connect/chisel-key.pem /etc/boilernaya-connect/users.json
chmod 0640 /etc/boilernaya-connect/chisel-key.pem /etc/boilernaya-connect/users.json
sshd -t
nginx -t
sysctl --system >/dev/null
systemctl restart fail2ban nginx boilernaya-chisel
systemctl reload ssh
ufw --force enable
/opt/boilernaya-connect/infra/scripts/verify.sh
