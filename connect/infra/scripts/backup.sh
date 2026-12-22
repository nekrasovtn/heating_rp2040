#!/usr/bin/env bash
set -euo pipefail
[[ ${EUID:-$(id -u)} -eq 0 ]] || { echo "Run as root" >&2; exit 1; }

DEST="${1:-/var/backups/boilernaya-connect}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
install -d -m 0700 "$DEST" "$WORK/rootfs/etc" "$WORK/rootfs/opt/boilernaya-connect"

cp -a /etc/boilernaya-connect "$WORK/rootfs/etc/"
cp -a /opt/boilernaya-connect/infra "$WORK/rootfs/opt/boilernaya-connect/"
for item in \
  /etc/ssh/sshd_config.d/00-boilernaya-connect.conf \
  /etc/sysctl.d/60-boilernaya-connect.conf \
  /etc/fail2ban/jail.d/boilernaya-connect.local \
  /etc/nginx/sites-available/boilernaya-connect.conf \
  /etc/docker/daemon.json; do
  [[ -e "$item" ]] && cp -a --parents "$item" "$WORK/rootfs/"
done
cp -a /etc/ufw "$WORK/rootfs/etc/"
[[ ! -d /etc/letsencrypt ]] || cp -a /etc/letsencrypt "$WORK/rootfs/etc/"

{
  echo "format=1"
  echo "created_utc=$STAMP"
  . /etc/os-release
  echo "os=$PRETTY_NAME"
  /usr/local/bin/chisel --version 2>/dev/null || true
  docker --version 2>/dev/null || true
} > "$WORK/manifest.txt"

archive="$DEST/boilernaya-connect-$STAMP.tar.zst"
tar --zstd -cpf "$archive" -C "$WORK" .
sha256sum "$archive" > "$archive.sha256"
chmod 0600 "$archive" "$archive.sha256"
find "$DEST" -type f -name 'boilernaya-connect-*.tar.zst*' -mtime +14 -delete
printf '%s\n' "$archive"
