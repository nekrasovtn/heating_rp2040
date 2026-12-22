#!/usr/bin/env bash
set -euo pipefail
[[ ${EUID:-$(id -u)} -eq 0 ]] || { echo "Run as root" >&2; exit 1; }
[[ $# -eq 1 ]] || { echo "Usage: restore.sh /path/to/archive.tar.zst" >&2; exit 1; }
ARCHIVE="$(realpath "$1")"
[[ -s "$ARCHIVE" ]] || { echo "Archive not found" >&2; exit 1; }

WORK="$(mktemp -d)"
cleanup() {
  systemctl start boilernaya-connect-api boilernaya-connect-reconcile 2>/dev/null || true
  rm -rf "$WORK"
}
trap cleanup EXIT
tar --zstd -xpf "$ARCHIVE" -C "$WORK"
[[ -d "$WORK/rootfs/opt/boilernaya-connect/infra" ]] || { echo "Invalid Connect archive" >&2; exit 1; }

systemctl stop boilernaya-connect-reconcile boilernaya-connect-api 2>/dev/null || true

# Restore managed files before bootstrap so existing keys and certificates are reused.
install -d -m 0755 /opt/boilernaya-connect
cp -a "$WORK/rootfs/opt/boilernaya-connect/infra/." /opt/boilernaya-connect/infra/
if [[ -d "$WORK/rootfs/opt/boilernaya-connect/server" ]]; then
  install -d -m 0755 /opt/boilernaya-connect/server
  cp -a "$WORK/rootfs/opt/boilernaya-connect/server/." /opt/boilernaya-connect/server/
fi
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
  /etc/nginx/conf.d/connect-runtime.conf \
  /etc/nginx/conf.d/connect-homes.conf \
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

if [[ -s "$WORK/postgres.dump" ]]; then
  systemctl stop boilernaya-connect-reconcile boilernaya-connect-api
  export COMPOSE_FILE=/opt/boilernaya-connect/infra/docker-compose.yml
  docker compose --env-file /etc/boilernaya-connect/connect.env -f "$COMPOSE_FILE" \
    cp "$WORK/postgres.dump" postgres:/tmp/boilernaya-restore.dump
  docker compose --env-file /etc/boilernaya-connect/connect.env -f "$COMPOSE_FILE" \
    exec -T postgres pg_restore -U connect -d connect --clean --if-exists --no-owner \
    --no-privileges --exit-on-error /tmp/boilernaya-restore.dump
  docker compose --env-file /etc/boilernaya-connect/connect.env -f "$COMPOSE_FILE" \
    exec -T postgres rm -f /tmp/boilernaya-restore.dump
  systemctl start boilernaya-connect-api
  set -a
  source /etc/boilernaya-connect/connect.env
  set +a
  for attempt in {1..30}; do
    if curl -fsS -H "Host: $CONNECT_DOMAIN" http://127.0.0.1:8080/connect/api/v1/health >/dev/null; then
      break
    fi
    [[ $attempt -lt 30 ]] || { echo "Connect API did not become healthy after restore" >&2; exit 1; }
    sleep 1
  done
  systemctl start boilernaya-connect-reconcile
  /opt/boilernaya-connect/infra/scripts/verify.sh
fi
