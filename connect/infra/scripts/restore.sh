#!/usr/bin/env bash
set -euo pipefail
[[ ${EUID:-$(id -u)} -eq 0 ]] || { echo "Run as root" >&2; exit 1; }
[[ $# -eq 1 ]] || { echo "Usage: restore.sh /path/to/archive.tar.zst" >&2; exit 1; }
ARCHIVE="$(realpath "$1")"
[[ -s "$ARCHIVE" ]] || { echo "Archive not found" >&2; exit 1; }

if [[ -f "$ARCHIVE.sha256" ]]; then
  read -r expected _ < "$ARCHIVE.sha256"
  printf '%s  %s\n' "$expected" "$ARCHIVE" | sha256sum --check -
fi
WORK="$(mktemp -d)"
cleanup() {
  rm -rf "$WORK"
}
trap cleanup EXIT
tar --zstd -xpf "$ARCHIVE" -C "$WORK"
[[ -d "$WORK/rootfs/opt/boilernaya-connect/infra" ]] || { echo "Invalid Connect archive" >&2; exit 1; }

[[ -s "$WORK/postgres.dump" && -s "$WORK/rootfs/etc/boilernaya-connect/users.json" ]] || {
  echo "Incomplete Connect archive" >&2
  exit 1
}
bundle="$WORK/rootfs/opt/boilernaya-connect"
if ! grep -q CONNECT_RESTORE_MODE "$bundle/infra/scripts/bootstrap.sh"; then
  # Format 2 archives started the agent on the empty database. Use the
  # updated restore tooling from this checkout, keeping archived node settings.
  current="$(cd "$(dirname "$0")/../.." && pwd)"
  [[ -f "$current/server/migrations/002_reconcile.sql" &&
     -f "$bundle/infra/versions.env" ]] || {
    echo "For a legacy archive run restore.sh from the complete updated connect/ tree" >&2
    exit 1
  }
  cp -a "$bundle/infra/versions.env" "$WORK/versions.env"
  cp -a "$current/infra/." "$bundle/infra/"
  cp -a "$current/server/." "$bundle/server/"
  cp -a "$WORK/versions.env" "$bundle/infra/versions.env"
  echo "Using current installer and API for a legacy archive"
fi
if compgen -G '/var/lib/boilernaya-connect/outbox/*.json' >/dev/null; then
  echo "Destination has pending activations. Resolve before restoring." >&2
  exit 1
fi

for unit in boilernaya-connect-reconcile boilernaya-connect-api boilernaya-chisel; do
  if systemctl is-active --quiet "$unit"; then systemctl stop "$unit"; fi
done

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
  /etc/nginx/conf.d/connect-wildcard.conf \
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

CONNECT_RESTORE_MODE=1 /opt/boilernaya-connect/infra/scripts/bootstrap.sh
set -a
source /etc/boilernaya-connect/connect.env
set +a
docker compose --env-file /etc/boilernaya-connect/connect.env \
  -f /opt/boilernaya-connect/infra/docker-compose.yml exec -T postgres \
  pg_restore -U connect -d connect --clean --if-exists --no-owner --no-privileges \
  --single-transaction --exit-on-error < "$WORK/postgres.dump"
/opt/boilernaya-connect/infra/scripts/admin.sh migrate
/opt/boilernaya-connect/infra/scripts/admin.sh verify-inventory
(cd /opt/boilernaya-connect/server && /opt/boilernaya-connect/venv/bin/python -m app.reconcile --once)
systemctl enable --now boilernaya-chisel boilernaya-connect-api
for attempt in {1..30}; do
  if curl -fsS -H "Host: $CONNECT_DOMAIN" http://127.0.0.1:8080/connect/api/v1/health >/dev/null; then
    break
  fi
  [[ $attempt -lt 30 ]] || { echo "Connect API did not become healthy after restore" >&2; exit 1; }
  sleep 1
done
systemctl enable --now boilernaya-connect-reconcile unattended-upgrades
/opt/boilernaya-connect/infra/scripts/verify.sh
