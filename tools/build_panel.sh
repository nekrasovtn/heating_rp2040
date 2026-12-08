#!/bin/sh
# Собрать панель «Бойлерной» из frontend/panel/*.js в один файл компонента (и копию в приложение).
set -e
cd "$(dirname "$0")/.."
OUT=custom_components/boilernaya/www/boilernaya-panel.js
mkdir -p "$(dirname "$OUT")"
cat frontend/panel/*.js > "$OUT"
node --check "$OUT"
mkdir -p boilernaya/app/integration/www
cp "$OUT" boilernaya/app/integration/www/
echo "собрано: $OUT ($(wc -c < "$OUT") байт)"
