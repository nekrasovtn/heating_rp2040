#!/usr/bin/env bash
set -euo pipefail

fail() { echo "FAIL: $*" >&2; exit 1; }
ok() { echo "OK: $*"; }

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=/dev/null
source "$ROOT/versions.env"

[[ ${EUID:-$(id -u)} -eq 0 ]] || fail "run as root"
sshd -t
effective_ssh="$(sshd -T)"
grep -qx 'permitrootlogin no' <<<"$effective_ssh" || fail "root SSH login is enabled"
grep -qx 'passwordauthentication no' <<<"$effective_ssh" || fail "SSH password authentication is enabled"
ok "SSH key-only configuration"

ufw_status="$(ufw status)"
grep -q 'Status: active' <<<"$ufw_status" || fail "UFW is inactive"
grep -Eq '^22/tcp +ALLOW' <<<"$ufw_status" || fail "SSH is not allowed"
grep -Eq '^80/tcp +ALLOW' <<<"$ufw_status" || fail "HTTP is not allowed"
grep -Eq '^443/tcp +ALLOW' <<<"$ufw_status" || fail "HTTPS is not allowed"
ok "UFW is active"

systemctl is-active --quiet nginx || fail "nginx is inactive"
systemctl is-active --quiet fail2ban || fail "fail2ban is inactive"
systemctl is-active --quiet docker || fail "docker is inactive"
systemctl is-active --quiet boilernaya-chisel || fail "chisel is inactive"
ok "required services are active"

listeners="$(ss -ltn)"
grep -q '127.0.0.1:9443' <<<"$listeners" || fail "chisel is not listening on loopback"
if grep -Eq '(^|[[:space:]])(0\.0\.0\.0|\[::\]|:::|\*):9443[[:space:]]' <<<"$listeners"; then
  fail "chisel is publicly exposed"
fi
ok "chisel listens only on 127.0.0.1:9443"

code="$(curl -sS -o /dev/null -w '%{http_code}' http://127.0.0.1/healthz)"
[[ "$code" == 200 ]] || fail "nginx health endpoint returned $code"
code="$(curl -sS -o /dev/null -w '%{http_code}' http://127.0.0.1/)"
expected_root=404
[[ -n ${CONNECT_DOMAIN:-} && -s "/etc/letsencrypt/live/$CONNECT_DOMAIN/fullchain.pem" ]] && expected_root=308
[[ "$code" == "$expected_root" ]] || fail "default nginx endpoint returned $code instead of $expected_root"
ok "nginx exposes no default application"

[[ -s /etc/boilernaya-connect/chisel-key.pem ]] || fail "chisel key is missing"
[[ "$(stat -c '%a' /etc/boilernaya-connect/chisel-key.pem)" == 640 ]] || fail "unexpected chisel key permissions"
ok "persistent tunnel key is present"

if [[ -n ${CONNECT_DOMAIN:-} ]]; then
  cert="/etc/letsencrypt/live/$CONNECT_DOMAIN/fullchain.pem"
  [[ -s "$cert" ]] || fail "TLS certificate is missing"
  openssl x509 -checkend 86400 -noout -in "$cert" || fail "TLS certificate expires within 24 hours"
  systemctl is-active --quiet certbot.timer || fail "certbot timer is inactive"
  code="$(curl -sS --resolve "$CONNECT_DOMAIN:443:127.0.0.1" -o /dev/null -w '%{http_code}' "https://$CONNECT_DOMAIN/healthz")"
  [[ "$code" == 200 ]] || fail "HTTPS health endpoint returned $code"
  headers="$(curl -sS --resolve "$CONNECT_DOMAIN:443:127.0.0.1" -o /dev/null -D - "https://$CONNECT_DOMAIN/")"
  grep -qi '^Strict-Transport-Security: max-age=31536000' <<<"$headers" || fail "HSTS is missing"
  ok "HTTPS certificate, renewal timer and HSTS"
fi
