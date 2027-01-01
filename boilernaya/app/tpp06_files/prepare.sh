# Run inside the selected panel's authorized maintenance session.
set -e
umask 077
base=/data/boilernaya-panel
init=/etc/init.d/S99tuya-app
test -w /etc/init.d && test -w /data || { echo BN_ERROR=readonly; exit 1; }
test -x /usr/share/udhcpc/default.script || { echo BN_ERROR=dhcp; exit 1; }
for tool in wpa_supplicant udhcpc ifconfig pidof readlink awk sync ls grep md5sum touch nohup; do
    command -v "$tool" >/dev/null || { echo "tool=$tool"; echo BN_ERROR=tools; exit 1; }
done
# Linux must already be feeding the hardware watchdog.
watch=no
for pid in $(pidof ak_watchdog); do
    for fd in /proc/"$pid"/fd/*; do
        if [ "$(readlink "$fd")" = /dev/watchdog ]; then watch=yes; fi
    done
done
[ "$watch" = yes ] || { echo BN_ERROR=watch; exit 1; }
test ! -L "$base"
mkdir -p "$base"
chmod 700 "$base"
cd "$base"
for f in first-start previous-start wifi.conf program working first.new previous.new wifi.new program.new /etc/init.d/.boilernaya-new; do
    test ! -L "$f"
    if [ -e "$f" ]; then test -f "$f"; fi
done
# Copy the active profile locally. Never send SSID or credentials over ADB.
if [ ! -s wifi.conf ] || ! grep -q '^# Boilernaya TPP06 startup v1' "$init"; then
    profile=
    for pid in $(pidof wpa_supplicant); do
        args=$(tr '\000' '\n' < "/proc/$pid/cmdline")
        if printf '%s\n' "$args" | grep -Eq '^(-i)?wlan0$'; then
            test -z "$profile"
            profile=$(printf '%s\n' "$args" | awk '/^-c$/ {getline; print; exit} /^-c\// {print substr($0,3); exit}')
        fi
    done
    case "$profile" in /*) ;; *) echo BN_ERROR=wifi; exit 1 ;; esac
    if [ ! -f "$profile" ] || ! grep -Eq '^[[:space:]]*network[[:space:]]*=[[:space:]]*\{' "$profile" ||
       ! grep -Eq '^[[:space:]]*ssid[[:space:]]*=' "$profile"; then
        echo BN_ERROR=wifi
        exit 1
    fi
    cp "$profile" wifi.new
    chmod 600 wifi.new
    [ "$(md5sum "$profile" | awk '{print $1}')" = "$(md5sum wifi.new | awk '{print $1}')" ]
    mv -f wifi.new wifi.conf
fi
test -s wifi.conf
if [ ! -e first-start ]; then
    cp "$init" first.new
    chmod 755 first.new
    mv -f first.new first-start
fi
test -s first-start
cp "$init" previous.new
[ "$(md5sum "$init" | awk '{print $1}')" = "$(md5sum previous.new | awk '{print $1}')" ]
chmod 755 previous.new
mv -f previous.new previous-start
sync
echo BN_OK
