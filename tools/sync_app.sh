#!/bin/sh
# Копия интеграции внутри приложения должна совпадать с custom_components/boilernaya.
set -e
cd "$(dirname "$0")/.."
rm -rf boilernaya/app/integration
cp -r custom_components/boilernaya boilernaya/app/integration
find boilernaya/app/integration -name __pycache__ -prune -exec rm -rf {} \;
echo "ok"
