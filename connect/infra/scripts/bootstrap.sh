#!/usr/bin/env bash
set -euo pipefail

if [[ ${EUID:-$(id -u)} -ne 0 ]]; then
  echo "Run as root" >&2
  exit 1
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=/dev/null
source "$ROOT/versions.env"
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a

apt-get update
apt-get install -y ca-certificates curl jq gzip zstd nginx fail2ban ufw \
  docker.io docker-compose-v2 unattended-upgrades conntrack certbot python3-venv

systemctl enable --now docker

install -D -m 0644 "$ROOT/security/docker-daemon.json" /etc/docker/daemon.json
systemctl restart docker

install -D -m 0644 "$ROOT/security/sysctl.conf" /etc/sysctl.d/60-boilernaya-connect.conf
sysctl --system >/dev/null

install -D -m 0644 "$ROOT/security/fail2ban-jail.local" /etc/fail2ban/jail.d/boilernaya-connect.local
systemctl enable --now fail2ban
systemctl restart fail2ban

rm -f /etc/ssh/sshd_config.d/60-boilernaya-connect.conf
install -D -m 0644 "$ROOT/security/sshd_config.conf" /etc/ssh/sshd_config.d/00-boilernaya-connect.conf
sshd -t
systemctl reload ssh

ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp comment 'SSH key only'
ufw allow 80/tcp comment 'Connect HTTP'
ufw allow 443/tcp comment 'Connect HTTPS and tunnel'
ufw --force enable

install -d -m 0755 /var/www/boilernaya-connect
install -D -m 0644 "$ROOT/nginx/connect-runtime.conf" /etc/nginx/conf.d/connect-runtime.conf
if [[ ! -s /etc/nginx/conf.d/connect-homes.conf ]]; then
  install -D -m 0644 "$ROOT/nginx/connect-homes.conf" /etc/nginx/conf.d/connect-homes.conf
fi
install -D -m 0644 "$ROOT/nginx/connect.conf" /etc/nginx/sites-available/boilernaya-connect.conf
ln -sfn /etc/nginx/sites-available/boilernaya-connect.conf /etc/nginx/sites-enabled/boilernaya-connect.conf
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl enable --now nginx
systemctl reload nginx

if [[ -n ${CONNECT_DOMAIN:-} ]]; then
  [[ "$CONNECT_DOMAIN" =~ ^[a-z0-9.-]+$ ]] || { echo "Invalid CONNECT_DOMAIN" >&2; exit 1; }
  cert_dir="/etc/letsencrypt/live/$CONNECT_DOMAIN"
  if [[ ! -s "$cert_dir/fullchain.pem" ]]; then
    certbot certonly --webroot --webroot-path /var/www/boilernaya-connect \
      --domain "$CONNECT_DOMAIN" --preferred-challenges http --non-interactive \
      --agree-tos --register-unsafely-without-email --keep-until-expiring
  fi
  sed "s/@CONNECT_DOMAIN@/$CONNECT_DOMAIN/g" "$ROOT/nginx/connect-tls.conf" \
    > /etc/nginx/sites-available/boilernaya-connect.conf
  install -D -m 0755 "$ROOT/scripts/renewal-hook.sh" \
    /etc/letsencrypt/renewal-hooks/deploy/boilernaya-connect-nginx.sh
  nginx -t
  systemctl reload nginx
  systemctl enable --now certbot.timer
fi

if ! id chisel >/dev/null 2>&1; then
  useradd --system --home-dir /nonexistent --shell /usr/sbin/nologin chisel
fi
install -d -o root -g chisel -m 0750 /etc/boilernaya-connect
install -d -o root -g chisel -m 0750 /var/lib/boilernaya-connect
install -d -o root -g root -m 0700 /var/backups/boilernaya-connect

if [[ ! -x /usr/local/bin/chisel ]] || [[ "$(cat /usr/local/lib/boilernaya-chisel-version 2>/dev/null || true)" != "$CHISEL_VERSION" ]]; then
  work="$(mktemp -d)"
  trap 'rm -rf "$work"' EXIT
  base="https://github.com/jpillora/chisel/releases/download/v${CHISEL_VERSION}"
  archive="chisel_${CHISEL_VERSION}_linux_amd64.gz"
  curl -fsSL "$base/$archive" -o "$work/$archive"
  curl -fsSL "$base/chisel_${CHISEL_VERSION}_checksums.txt" -o "$work/checksums.txt"
  (cd "$work" && grep " ${archive}\$" checksums.txt | sha256sum -c -)
  gzip -dc "$work/$archive" > "$work/chisel"
  install -m 0755 "$work/chisel" /usr/local/bin/chisel
  printf '%s\n' "$CHISEL_VERSION" > /usr/local/lib/boilernaya-chisel-version
  rm -rf "$work"
  trap - EXIT
fi

if [[ ! -s /etc/boilernaya-connect/chisel-key.pem ]]; then
  /usr/local/bin/chisel server --keygen /etc/boilernaya-connect/chisel-key.pem
fi
if [[ ! -s /etc/boilernaya-connect/users.json ]]; then
  install -o root -g chisel -m 0640 "$ROOT/config/users.json" /etc/boilernaya-connect/users.json
fi
chown root:chisel /etc/boilernaya-connect/chisel-key.pem /etc/boilernaya-connect/users.json
chmod 0640 /etc/boilernaya-connect/chisel-key.pem /etc/boilernaya-connect/users.json

install -D -m 0644 "$ROOT/systemd/chisel.service" /etc/systemd/system/boilernaya-chisel.service
install -D -m 0644 "$ROOT/systemd/api.service" /etc/systemd/system/boilernaya-connect-api.service
install -D -m 0644 "$ROOT/systemd/reconcile.service" /etc/systemd/system/boilernaya-connect-reconcile.service
systemctl daemon-reload
if [[ ${CONNECT_RESTORE_MODE:-0} != 1 ]]; then
  systemctl enable --now boilernaya-chisel
  systemctl restart boilernaya-chisel
fi

SERVER="$ROOT/../server"
[[ -d "$SERVER/app" && -d "$SERVER/migrations" ]] || { echo "Connect server sources are missing" >&2; exit 1; }
if ! id connect >/dev/null 2>&1; then
  useradd --system --home-dir /nonexistent --shell /usr/sbin/nologin connect
fi
install -d -o root -g connect -m 0750 /var/lib/boilernaya-connect
install -d -o connect -g connect -m 0750 /var/lib/boilernaya-connect/outbox
chown -R root:connect "$SERVER"

if [[ ! -x /opt/boilernaya-connect/venv/bin/python ]]; then
  python3 -m venv /opt/boilernaya-connect/venv
fi
requirements="$SERVER/requirements.lock"
[[ -s "$requirements" ]] || requirements="$SERVER/requirements.txt"
/opt/boilernaya-connect/venv/bin/pip install --disable-pip-version-check --no-cache-dir -r "$requirements"

target_domain="$CONNECT_DOMAIN"
target_node="$CONNECT_NODE"
if [[ -s /etc/boilernaya-connect/connect.env ]]; then
  set -a
  source /etc/boilernaya-connect/connect.env
  set +a
fi
CONNECT_DOMAIN="$target_domain"
CONNECT_NODE="$target_node"
: "${CONNECT_DB_PASSWORD:=$(openssl rand -hex 32)}"
: "${CONNECT_LEASE_KEY:=$(openssl rand 32 | base64 -w0)}"
CONNECT_DATABASE_URL="postgresql://connect:$CONNECT_DB_PASSWORD@127.0.0.1:5432/connect"
# Chisel uses its own PEM encoding; the canonical SHA-256 fingerprint is
# emitted by the running server and is safe to read from its journal.
if [[ ${CONNECT_RESTORE_MODE:-0} == 1 ]]; then
  fingerprint="${CONNECT_CHISEL_FINGERPRINT:?Missing archived Chisel fingerprint}"
else
  fingerprint="$(journalctl -u boilernaya-chisel --no-pager -o cat \
  | sed -n 's/.*server: Fingerprint \([A-Za-z0-9+\/=]\{44\}\)$/\1/p' \
  | tail -n 1)"
fi
[[ ${#fingerprint} -eq 44 ]] || { echo "Chisel fingerprint is missing or malformed" >&2; exit 1; }
[[ "$(printf '%s' "$fingerprint" | base64 -d 2>/dev/null | wc -c)" -eq 32 ]] \
  || { echo "Chisel fingerprint is not a SHA-256 value" >&2; exit 1; }
CONNECT_CHISEL_FINGERPRINT="$fingerprint"
CONNECT_OUTBOX=/var/lib/boilernaya-connect/outbox
umask 0077
cat > /etc/boilernaya-connect/connect.env <<EOF
CONNECT_DB_PASSWORD=$CONNECT_DB_PASSWORD
CONNECT_DATABASE_URL=$CONNECT_DATABASE_URL
CONNECT_DOMAIN=$CONNECT_DOMAIN
CONNECT_NODE=$CONNECT_NODE
CONNECT_LEASE_KEY=$CONNECT_LEASE_KEY
CONNECT_CHISEL_FINGERPRINT=$CONNECT_CHISEL_FINGERPRINT
CONNECT_OUTBOX=$CONNECT_OUTBOX
EOF
chown root:connect /etc/boilernaya-connect/connect.env
chmod 0640 /etc/boilernaya-connect/connect.env

export COMPOSE_FILE="$ROOT/docker-compose.yml"
docker compose --env-file /etc/boilernaya-connect/connect.env -f "$COMPOSE_FILE" up -d --wait postgres
# On restore the archived ACL must not be reconciled against an empty DB.
if [[ ${CONNECT_RESTORE_MODE:-0} == 1 ]]; then
  exit 0
fi
"$ROOT/scripts/admin.sh" migrate
systemctl enable --now boilernaya-connect-api
systemctl restart boilernaya-connect-api
for attempt in {1..30}; do
  if curl -fsS -H "Host: $CONNECT_DOMAIN" http://127.0.0.1:8080/connect/api/v1/health >/dev/null; then
    break
  fi
  [[ $attempt -lt 30 ]] || { echo "Connect API did not become healthy" >&2; exit 1; }
  sleep 1
done
systemctl enable --now boilernaya-connect-reconcile
systemctl restart boilernaya-connect-reconcile

systemctl enable --now unattended-upgrades
"$ROOT/scripts/verify.sh"
