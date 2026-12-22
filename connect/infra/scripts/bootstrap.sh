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
  docker.io docker-compose-v2 unattended-upgrades conntrack certbot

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
systemctl daemon-reload
systemctl enable --now boilernaya-chisel
systemctl restart boilernaya-chisel

systemctl enable --now unattended-upgrades
"$ROOT/scripts/verify.sh"
