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

# Restore managed files before bootstrap so existing keys and certificates are reused.
install -d -m 0755 /opt/boilernaya-connect
cp -a "$WORK/rootfs/opt/boilernaya-connect/infra/." /opt/boilernaya-connect/infra/
chmod +x /opt/boilernaya-connect/infra/scripts/*.sh

if [[ -d "$WORK/rootfs/etc/boilernaya-connect" ]]; then
  install -d -m 0750 /etc/boilernaya-connect
  cp -a "$WORK/rootfs/etc/boilernaya-connect/." /etc/boilernaya-connect/
fi
for item in \
  /etc/ssh/sshd_config.d/00-boilernaya-connect.conf \
  /etc/sysctl.d/60-boilernaya-connect.conf \
  /etc/fail2ban/jail.d/boilernaya-connect.local \
  /etc/nginx/sites-available/boilernaya-connect.conf \
  /etc/docker/daemon.json; do
  if [[ -e "$WORK/rootfs/$item" ]]; then
    install -d "$(dirname "$item")"
    cp -a "$WORK/rootfs/$item" "$item"
  fi
done
if [[ -d "$WORK/rootfs/etc/ufw" ]]; then
  cp -a "$WORK/rootfs/etc/ufw/." /etc/ufw/
fi
if [[ -d "$WORK/rootfs/etc/letsencrypt" ]]; then
  install -d -m 0755 /etc/letsencrypt
  cp -a "$WORK/rootfs/etc/letsencrypt/." /etc/letsencrypt/
fi

/opt/boilernaya-connect/infra/scripts/bootstrap.sh
