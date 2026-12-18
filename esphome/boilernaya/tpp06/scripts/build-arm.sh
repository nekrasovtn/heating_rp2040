#!/usr/bin/env bash
set -euo pipefail

# Linux compiler, not the ESP32/ESP8266 PlatformIO targets.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
ESPHOME_BIN="${ESPHOME_BIN:-esphome}"
ssl_prefix="${TPP06_OPENSSL_PREFIX:-$HOME/.local/tpp06-openssl-armv5}"
if [[ ! -f "$ssl_prefix/lib/libcrypto.a" ]]; then
    bash scripts/build-openssl-arm.sh
fi
export CC="arm-linux-gnueabi-gcc -march=armv5te -marm -mfloat-abi=soft -I$ssl_prefix/include"
export CXX="arm-linux-gnueabi-g++ -march=armv5te -marm -mfloat-abi=soft -static -I$ssl_prefix/include -L$ssl_prefix/lib"
export AR=arm-linux-gnueabi-ar
export OBJDUMP=arm-linux-gnueabi-objdump
export READELF=arm-linux-gnueabi-readelf
export ESPHOME_CCACHE_ENABLE=0

"$ESPHOME_BIN" compile panel.yaml
mkdir -p artifacts
arm-linux-gnueabi-strip -o artifacts/program .esphome/build/tpp06-panel/.pioenvs/tpp06-panel/program
readelf -h artifacts/program
readelf -A artifacts/program
if readelf -l artifacts/program | grep -q INTERP; then
    echo "The target requires a static executable." >&2
    exit 1
fi
if ! readelf -A artifacts/program | grep -Eq 'Tag_CPU_arch: v5TE$'; then
    echo "The target requires an ARMv5TE executable. Check the cross-compiler and OpenSSL build." >&2
    exit 1
fi
sha256sum artifacts/program
