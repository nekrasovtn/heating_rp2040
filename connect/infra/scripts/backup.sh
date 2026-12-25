#!/usr/bin/env bash
set -euo pipefail
[[ ${EUID:-$(id -u)} -eq 0 ]] || { echo "Run as root" >&2; exit 1; }
set -a
source /etc/boilernaya-connect/connect.env
set +a

DEST="${1:-/var/backups/boilernaya-connect}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
WORK="$(mktemp -d)"
API_ACTIVE=0
RECONCILE_ACTIVE=0
cleanup() {
  [[ $API_ACTIVE -eq 0 ]] || systemctl start boilernaya-connect-api
  [[ $RECONCILE_ACTIVE -eq 0 ]] || systemctl start boilernaya-connect-reconcile
  rm -rf "$WORK"
}
trap cleanup EXIT
install -d -m 0700 "$DEST" "$WORK/rootfs/etc" "$WORK/rootfs/opt/boilernaya-connect"

if systemctl is-active --quiet boilernaya-connect-reconcile; then
  RECONCILE_ACTIVE=1
fi
if systemctl is-active --quiet boilernaya-connect-api; then
  API_ACTIVE=1
fi
# Record both states before stopping anything: stopping the API also stops
# the reconciler because its systemd unit requires the API.
if [[ $RECONCILE_ACTIVE -eq 1 ]]; then
  systemctl stop boilernaya-connect-reconcile
fi
if [[ $API_ACTIVE -eq 1 ]]; then
  systemctl stop boilernaya-connect-api
fi

# No new activations can race the last reconciliation or the database dump.
(cd /opt/boilernaya-connect/server && /opt/boilernaya-connect/venv/bin/python -m app.reconcile --once)
/opt/boilernaya-connect/infra/scripts/admin.sh verify-inventory
cp -a /etc/boilernaya-connect "$WORK/rootfs/etc/"
cp -a /opt/boilernaya-connect/infra "$WORK/rootfs/opt/boilernaya-connect/"
[[ ! -d /opt/boilernaya-connect/server ]] || cp -a /opt/boilernaya-connect/server "$WORK/rootfs/opt/boilernaya-connect/"
for item in \
  /etc/ssh/sshd_config.d/00-boilernaya-connect.conf \
  /etc/sysctl.d/60-boilernaya-connect.conf \
  /etc/fail2ban/jail.d/boilernaya-connect.local \
  /etc/nginx/sites-available/boilernaya-connect.conf \
  /etc/nginx/conf.d/connect-runtime.conf \
  /etc/nginx/conf.d/connect-wildcard.conf \
  /etc/nginx/conf.d/connect-homes.conf \
  /etc/docker/daemon.json; do
  [[ -e "$item" ]] && cp -a --parents "$item" "$WORK/rootfs/"
done
cp -a /etc/ufw "$WORK/rootfs/etc/"
[[ ! -d /etc/letsencrypt ]] || cp -a /etc/letsencrypt "$WORK/rootfs/etc/"

export COMPOSE_FILE=/opt/boilernaya-connect/infra/docker-compose.yml
docker compose --env-file /etc/boilernaya-connect/connect.env -f "$COMPOSE_FILE" \
  exec -T postgres pg_dump -U connect -d connect --format=custom --no-owner --no-privileges \
  > "$WORK/postgres.dump"
chmod 0600 "$WORK/postgres.dump"

{
  echo "format=3"
  echo "created_utc=$STAMP"
  . /etc/os-release
  echo "os=$PRETTY_NAME"
  /usr/local/bin/chisel --version 2>/dev/null || true
  docker --version 2>/dev/null || true
  docker compose --env-file /etc/boilernaya-connect/connect.env -f "$COMPOSE_FILE" \
    exec -T postgres pg_dump --version 2>/dev/null || true
} > "$WORK/manifest.txt"

archive="$DEST/boilernaya-connect-$STAMP.tar.zst"
tar --zstd -cpf "$archive" -C "$WORK" .
sha256sum "$archive" > "$archive.sha256"
chmod 0600 "$archive" "$archive.sha256"
find "$DEST" -type f -name 'boilernaya-connect-*.tar.zst*' -mtime +14 -delete
printf '%s\n' "$archive"
