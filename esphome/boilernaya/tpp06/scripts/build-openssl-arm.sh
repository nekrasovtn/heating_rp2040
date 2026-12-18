#!/usr/bin/env bash
set -euo pipefail

# ESPHome's official host OTA uses OpenSSL's EVP implementation.
version=3.5.10
work="${TPP06_OPENSSL_WORK:-$HOME/.cache/tpp06-openssl}"
prefix="${TPP06_OPENSSL_PREFIX:-$HOME/.local/tpp06-openssl-armv5}"
archive="openssl-$version.tar.gz"
base="https://github.com/openssl/openssl/releases/download/openssl-$version"
mkdir -p "$work"
cd "$work"
if [[ ! -f "$archive" ]]; then
    curl --fail --location --retry 2 -o "$archive" "$base/$archive"
fi
curl --fail --location --retry 2 -o "$archive.sha256" "$base/$archive.sha256"
expected="$(head -n1 "$archive.sha256" | awk '{print $1}')"
printf '%s  %s\n' "$expected" "$archive" | sha256sum --check
if [[ ! -d "openssl-$version" ]]; then
    tar -xf "$archive"
fi
cd "openssl-$version"
./Configure linux-armv4 no-shared no-asm no-tests no-apps no-docs no-dso no-engine no-legacy \
    --cross-compile-prefix=arm-linux-gnueabi- --prefix="$prefix" --libdir=lib \
    -march=armv5te -marm -mfloat-abi=soft -DBROKEN_CLANG_ATOMICS
make -j"${TPP06_OPENSSL_JOBS:-2}" build_libs
make install_dev
test -f "$prefix/lib/libcrypto.a"
echo "ARM OpenSSL installed at $prefix"
