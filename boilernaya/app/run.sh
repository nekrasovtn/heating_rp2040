#!/bin/sh
# Запуск приложения: если включена бета-версия (скачана из ветки beta в /data/beta) - она,
# а если бета упала - стабильная версия из образа.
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
