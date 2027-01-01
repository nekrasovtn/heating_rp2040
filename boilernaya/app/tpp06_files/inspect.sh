# Inventory only. Emit fixed codes and bounded non-secret device attributes.
set -e
fail() { printf 'BN_ERROR=%s\n' "$1"; exit 1; }
[ "$(id -u)" = 0 ] || fail access
home=/data/boilernaya-panel
old=/data/tpp06-cutter
init=/etc/init.d/S99tuya-app
for tool in uname cat grep awk df md5sum cut head tail sed; do
    command -v "$tool" >/dev/null || { echo "tool=$tool"; fail tools; }
done
arch=$(uname -m)
kernel=$(uname -r)
echo "arch=$arch"
echo "kernel=$kernel"
case "$arch" in armv5*) ;; *) fail cpu ;; esac
[ -c /dev/fb0 ] || fail framebuffer
[ -c /dev/input/event1 ] || fail touch
[ -c /dev/watchdog ] || fail watchdog
bpp=$(cat /sys/class/graphics/fb0/bits_per_pixel 2>/dev/null || :)
size=$(cat /sys/class/graphics/fb0/virtual_size 2>/dev/null || :)
# sysfs reports backing pages, not necessarily the visible area. fbset with
# no mode argument reads the active geometry and does not change the display.
if command -v fbset >/dev/null; then
    visible=$(fbset -fb /dev/fb0 2>/dev/null | awk '$1=="geometry" && NF>=6 {print $2","$3","$6; exit}')
    if [ -n "$visible" ]; then
        size=$(echo "$visible" | cut -d, -f1,2)
        bpp=$(echo "$visible" | cut -d, -f3)
        [ "$size" = 320,480 ] || { echo "screen=$size"; fail geometry; }
    fi
fi
printf 'bpp=%s\n' "$bpp"
printf 'screen=%s\n' "$size"
if [ -n "$bpp" ] && [ "$bpp" != 16 ]; then fail bpp; fi
case "$size" in ''|320,480|320,960|320,1440|320,1920) ;; *) fail geometry ;; esac
if [ -z "$bpp" ] || [ -z "$size" ]; then
    # Older Anyka fb drivers do not always export a complete sysfs description.
    # Allow missing attributes only on the documented platform, never a conflicting value.
    [ "$arch" = armv5tejl ] && [ "$kernel" = 4.4.192V2.4 ] &&
        [ -c /dev/input/event0 ] && [ -d /sys/class/backlight/backlight ] || fail no_geometry
    case "$(readlink -f /data)" in /data|/tuya/data) ;; *) fail no_geometry ;; esac
    echo profile=anyka
fi
for n in 1 2 3; do
    test -e "/sys/class/gpio/KC_CTL$n/value" || fail "relay$n"
done
test -f "$init" && test -r "$init" || fail launcher
test ! -L "$init" || fail link
for path in "$home" "$old" "$old/esphome" "$old/network"; do test ! -L "$path" || fail link; done
test -r /sys/class/net/wlan0/address || fail mac
test -r /proc/sys/kernel/random/boot_id || fail boot
test -d /data || fail storage
if grep -q '^# Boilernaya TPP06 startup v1' "$init"; then
    kind=ours
elif grep -Eq 'TPP06_MULTIBOOT_V1|TPP06_CUTTER_LAUNCHER' "$init"; then
    kind=legacy
elif grep -qi tuya "$init" && ! grep -Eqi 'tpp06|esphome|boilernaya' "$init"; then
    kind=stock
else
    kind=unknown
fi
printf 'kind=%s\n' "$kind"
printf 'mac=%s\n' "$(cat /sys/class/net/wlan0/address)"
printf 'boot=%s\n' "$(cat /proc/sys/kernel/random/boot_id)"
printf 'launcher=%s\n' "$(md5sum "$init" | awk '{print $1}')"
printf 'space=%s\n' "$(df -k /data | tail -1 | awk '{print $(NF-2)}')"
if [ -f "$old/diagnostics/multiboot.log" ]; then
    reason=$(grep 'FALLBACK stock reason=' "$old/diagnostics/multiboot.log" | tail -1 | sed 's/.*reason=//')
    case "$reason" in *[!A-Za-z0-9_-]*|'') ;; *) printf 'reason=%s\n' "$reason";; esac
fi
if [ -e "$old/boot_pending" ]; then echo pending=yes; fi
for k in mode boot_policy network_mode active_mode persistent_confirmed failure_count; do
    if [ -f "$old/$k" ]; then
        v=$(head -1 "$old/$k")
        case "$v" in *[!A-Za-z0-9_-]*|'') ;; *) printf '%s=%s\n' "$k" "$v";; esac
    fi
done
if [ -e "$old/no_stock_fallback" ]; then echo only=yes; fi
for flag in "$old/relay-service/commissioned" "$old/relay-migration" "$old/relay_backend"; do
    if [ -e "$flag" ] || [ -L "$flag" ]; then echo relay=separate; break; fi
done
for item in program working; do
    test ! -L "$home/$item" || fail link
    if [ -s "$home/$item" ]; then echo "$item=yes"; fi
done
if [ -s "$old/esphome/esphome" ] && [ ! -L "$old/esphome/esphome" ]; then echo original=yes; fi
if [ -d /tmp/boilernaya-panel ]; then
    head -1 /tmp/boilernaya-panel/state 2>/dev/null | sed 's/^/state=/'
    head -1 /tmp/boilernaya-panel/child 2>/dev/null | sed 's/^/pid=/'
fi
if grep -Eq '^[ ]*[0-9]+: [0-9A-Fa-f]+:17A5 [^ ]+ 0A ' /proc/net/tcp /proc/net/tcp6 2>/dev/null; then echo api=yes; fi
if grep -Eq '^[ ]*[0-9]+: [0-9A-Fa-f]+:1F92 [^ ]+ 0A ' /proc/net/tcp /proc/net/tcp6 2>/dev/null; then echo ota=yes; fi
echo BN_OK
