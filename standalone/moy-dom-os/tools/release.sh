#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
find app bin os tests tools docs/licenses -type f ! -path '*/__pycache__/*' -print | LC_ALL=C sort | xargs sha256sum > SHA256SUMS
sha256sum CMakeLists.txt LICENSE NOTICE README.md docs/*.md >>SHA256SUMS
mkdir -p dist
tar -cJf dist/moy-dom-os-alpha3-graphics.tar.xz --exclude='__pycache__' --transform='s,^,moy-dom-os/,' app bin os tests tools docs/licenses docs/*.md README.md NOTICE LICENSE SHA256SUMS CMakeLists.txt
