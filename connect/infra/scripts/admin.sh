#!/usr/bin/env bash
set -euo pipefail
[[ ${EUID:-$(id -u)} -eq 0 ]] || { echo "Run as root" >&2; exit 1; }
set -a
source /etc/boilernaya-connect/connect.env
set +a
cd /opt/boilernaya-connect/server
exec /opt/boilernaya-connect/venv/bin/python -m app.cli "$@"
