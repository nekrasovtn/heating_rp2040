#!/bin/sh
# Запуск приложения: если включена бета-версия (скачана из ветки beta в /data/beta) - она,
# а если бета упала - стабильная версия из образа.
# Версия из магазина не старее беты - бета не нужна (иначе обновление из магазина «не применяется»).
STORE_V=$(cat /app/VERSION 2>/dev/null)
BETA_V=$(cat /data/beta/version 2>/dev/null)
if [ -f /data/beta/enabled ] && [ -n "$STORE_V" ] && [ -n "$BETA_V" ]; then
  if python3 -c 'import sys;t=lambda v:tuple(int(x) for x in v.split(".") if x.isdigit());sys.exit(0 if t(sys.argv[1])>=t(sys.argv[2]) else 1)' "$STORE_V" "$BETA_V"; then
    echo "Бойлерная: версия из магазина $STORE_V не старее беты $BETA_V - запускаю её"
    rm -f /data/beta/enabled
  fi
fi
if [ -f /data/beta/enabled ] && [ -f /data/beta/app/server.py ]; then
  echo "Бойлерная: запускаю бета-версию $(cat /data/beta/version 2>/dev/null)"
  python3 -u /data/beta/app/server.py &
  PID=$!
  trap 'kill -TERM $PID 2>/dev/null; wait $PID; exit 0' TERM INT
  wait $PID
  echo "Бойлерная: бета-версия остановилась с ошибкой - запускаю стабильную"
  touch /data/beta/failed
  rm -f /data/beta/enabled
  trap - TERM INT
fi
exec python3 -u /app/server.py
