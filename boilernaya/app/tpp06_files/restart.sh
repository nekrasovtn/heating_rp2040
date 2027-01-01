# Called only by the explicit UI restart action, on the same inspected console.
set -e
[ -x /sbin/reboot ] && command -v nohup >/dev/null || { echo BN_ERROR=reboot; exit 1; }
sync
nohup sh -c 'sleep 2 && exec /sbin/reboot' </dev/null >/dev/null 2>&1 &
kill -0 "$!" 2>/dev/null || { echo BN_ERROR=reboot; exit 1; }
echo BN_OK
