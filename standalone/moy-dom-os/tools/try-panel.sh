#!/bin/sh
# Install only after a successful unprivileged build. The operator reboots explicitly.
set -eu
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
cd "$(dirname "$0")/.."
case "${1:-demo}" in
    demo) set -- --demo ;;
    live) set -- ;;
    retry) set -- retry ;;
    *) echo "Укажите live, retry или demo" >&2; exit 2 ;;
esac
if [ "$(id -u)" != 0 ]; then
    echo "Запустите sudo sh tools/try-panel.sh demo или от root" >&2
    exit 1
fi
sha256sum --quiet -c SHA256SUMS
if [ "${1:-}" = retry ]; then exec /usr/bin/python3 -I os/panel.py retry; fi
/usr/bin/python3 -I os/panel.py check
if ! command -v mksquashfs >/dev/null || ! command -v apksigner >/dev/null ||
   ! command -v java >/dev/null || ! command -v modprobe >/dev/null ||
   [ ! -s /etc/ssl/certs/ca-certificates.crt ]; then
    apt-get update
    apt-get install -y --no-install-recommends --no-remove ca-certificates squashfs-tools apksigner default-jre-headless kmod
fi
apksigner version >/dev/null
cache=/var/cache/moy-dom-build
free=$(df -Pk /var/cache | awk 'END{print $4}')
if [ "$free" -lt 2097152 ]; then
    echo "Нужно 2 ГиБ свободного места для сборки в /var/cache" >&2
    exit 1
fi
# A private user cannot traverse /root. Copy only the assets required to build.
src=$(mktemp -d /run/moy-source.XXXXXXXX)
trap 'rm -rf -- "$src"' EXIT
mkdir -p "$src"/os "$src"/bin "$src"/app
install -m 644 os/image.py os/interface.py os/packages.json "$src"/os/
install -m 644 LICENSE NOTICE "$src"/
install -m 644 app/*.js app/*.qml app/demo.json "$src"/app/
install -m 644 bin/moy-dom "$src"/bin/
chmod 755 "$src" "$src"/app "$src"/bin "$src"/os
image="$cache/moy-dom-arm64.squashfs"
systemd-run --quiet --wait --pipe --collect --unit=moy-dom-build.service \
    -p DynamicUser=yes -p User=moy-os-builder -p NoNewPrivileges=yes \
    -p ProtectHome=yes -p CacheDirectory=moy-dom-build -p CacheDirectoryMode=0700 \
    -p WorkingDirectory=/ -p UMask=0022 \
    /usr/bin/python3 -I "$src/os/image.py" --cache "$cache/archives" --output "$image"
digest=$(sha256sum "$image")
/usr/bin/python3 -I os/panel.py trial --image "$image" --sha256 "${digest%% *}" "$@"
