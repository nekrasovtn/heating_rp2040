#!/bin/sh
# Boilernaya TPP06 startup v1. This file runs on the Linux panel, under BusyBox init.
# Never make a choice for the next boot based on the uptime of another device.
PATH=/sbin:/bin:/usr/sbin:/usr/bin
export PATH
umask 077
home=/data/boilernaya-panel
# /data may point to /tuya/data. Compare /proc/PID/exe with the physical path.
home=$(cd -P "$home" && pwd -P) || exit 1
run=/tmp/boilernaya-panel
program=$home/program
good=$home/working
export ESPHOME_PREFDIR=/data/tpp06-cutter/esphome/prefs

atomic_copy() {
    cp "$1" "$2.part" && chmod 700 "$2.part" && sync && mv -f "$2.part" "$2" && sync
}

network() {
    # Never stop an existing network manager. A late router must not hold up the UI.
    while :; do
        if [ -e /sys/class/net/wlan0/address ]; then
            if ! pidof wpa_supplicant >/dev/null; then
                ifconfig wlan0 up
                wpa_supplicant -B -i wlan0 -D nl80211 -c "$home/wifi.conf" -P "$run/wpa.pid"
            fi
            if ! pidof udhcpc >/dev/null; then
                udhcpc -b -i wlan0 -p "$run/dhcp.pid" -s /usr/share/udhcpc/default.script
            fi
        fi
        sleep 20
    done
}

state() {
    printf '%s\n' "$1" > "$run/state.new" && mv -f "$run/state.new" "$run/state"
}

# A local listener is independent of Wi-Fi association, DNS, HA and wall time.
listening() {
    # A different process listening on 6053 must not make a broken build the new backup.
    sockets=$(cat /proc/net/tcp /proc/net/tcp6 2>/dev/null |
        awk '$2 ~ /:17A5$/ && $4 == "0A" && $10 > 0 {print $10}')
    [ -n "$sockets" ] || return 1
    for socket in $sockets; do
        if ls -l "/proc/$child/fd" 2>/dev/null | grep -Fq "socket:[$socket]"; then return 0; fi
    done
    return 1
}

stop_ui() {
    if [ -n "$child" ] && kill -0 "$child" 2>/dev/null; then
        kill "$child" 2>/dev/null
        sleep 2
        if kill -0 "$child" 2>/dev/null; then kill -KILL "$child" 2>/dev/null; fi
    fi
}

monitor() {
    child=
    attempts=0
    restored=no
    trap 'stop_ui; exit 0' TERM INT
    while [ "$attempts" -lt 3 ]; do
        state starting
        "$program" </dev/null >/dev/null 2>&1 &
        child=$!
        echo "$child" > "$run/child"
        elapsed=0
        consecutive=0
        previous=
        while kill -0 "$child" 2>/dev/null; do
            sleep 5
            elapsed=$((elapsed + 5))
            kill -0 "$child" 2>/dev/null || break
            # ESPHome OTA can exec a different program in the same process.
            exe=$(readlink "/proc/$child/exe")
            # A user staged a repair but has not yet requested the separate reboot.
            if [ "$exe" = "$program (deleted)" ] && [ -f "$run/staged" ]; then
                state staged
                elapsed=0
                consecutive=0
                continue
            fi
            if [ "$exe" != "$program" ] || ! listening; then
                consecutive=0
                state waiting
                if [ "$elapsed" -ge 120 ]; then stop_ui; break; fi
                continue
            fi
            current=$(ls -i "$program" | awk '{print $1}')
            if [ "$current" != "$previous" ]; then
                previous=$current
                consecutive=0
                elapsed=0
                state checking
            fi
            consecutive=$((consecutive + 5))
            elapsed=0
            if [ "$consecutive" -eq 120 ]; then
                attempts=0
                # Save the running inode, never a new untested OTA file at the same path.
                if [ "$restored" = yes ]; then
                    state rolled_back
                elif [ -x "$good" ] && [ "$(md5sum "$good" | awk '{print $1}')" = "$(md5sum "/proc/$child/exe" | awk '{print $1}')" ]; then
                    state ready
                elif atomic_copy "/proc/$child/exe" "$good"; then
                    state ready
                else
                    state no_backup
                fi
            fi
        done
        wait "$child" 2>/dev/null
        child=
        attempts=$((attempts + 1))
        if [ "$attempts" -eq 3 ] && [ "$restored" = no ] && [ -x "$good" ]; then
            if atomic_copy "$good" "$program"; then
                restored=yes
                attempts=0
            fi
        fi
        state retry
        sleep 4
    done
    # Leave networking available to the installation wizard. Never reset Linux in a loop.
    state maintenance
}

case "$1" in
    start)
        mkdir "$run" 2>/dev/null || exit 0
        network </dev/null >/dev/null 2>&1 &
        echo "$!" > "$run/network"
        mkdir -p "$ESPHOME_PREFDIR" || { state maintenance; exit 1; }
        monitor </dev/null >/dev/null 2>&1 &
        echo "$!" > "$run/monitor"
        ;;
    stop)
        for task in monitor network; do
            if [ -f "$run/$task" ]; then
                pid=$(cat "$run/$task")
                case "$pid" in ''|*[!0-9]*) continue ;; esac
                if tr '\000' '\n' < "/proc/$pid/cmdline" | grep -q 'S99tuya-app'; then
                    kill "$pid" 2>/dev/null
                fi
            fi
        done
        ;;
esac
exit 0
