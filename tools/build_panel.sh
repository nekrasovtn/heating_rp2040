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
APP_THEME=boilernaya/app/static/appearance.js
{
  printf '%s\n' '// Собрано из frontend/panel/09-appearance.js. Правьте исходник.' '(function () {'
  cat frontend/panel/09-appearance.js
  printf '%s\n' 'const clamp = (v, a, b) => Math.max(a, Math.min(b, v));' \
    'window.BoilernayaAppearance = {themeVars, THEME_LIST, BGS, ACCENTS, PALETTES, ANIMS};' '})();'
} > "$APP_THEME"
node --check "$APP_THEME"
echo "собрано: $OUT ($(wc -c < "$OUT") байт)"
