#!/bin/sh
# Упаковка собранных прошивок модульной системы в ota/modular/ (файлы для приложения «Бойлерная»).
#   sh tools/pack_modular.sh <модуль> <папка сборки> <код версии>
#   модуль: logic | temps | ot | screen | thermostat
# RP2040: firmware.bin.gz (gzip, для обновления по шине/воздуху) + firmware.uf2 (первая прошивка).
# ESP32-S3: firmware.bin.gz - это приложение как есть (НЕ сжатое; имя общее с RP), плюс
#   bootloader.bin, partitions.bin, boot_app0.bin - для первой прошивки по USB.
# manifest.txt: «<размер> <md5> <код версии>» файла firmware.bin.gz.
set -e
M="$1"; B="$2"; V="$3"
ROOT=$(cd "$(dirname "$0")/.." && pwd)
case "$M" in
  logic) D="$ROOT/ota/modular" ;;
  *) D="$ROOT/ota/modular/$M" ;;
esac
mkdir -p "$D"
case "$M" in
  logic|temps|ot)
    BIN=$(ls "$B"/*.ino.bin | head -1); UF2=$(ls "$B"/*.ino.uf2 | head -1)
    gzip -9 -n -c "$BIN" > "$D/firmware.bin.gz"
    cp "$UF2" "$D/firmware.uf2" ;;
  screen|thermostat)
    BIN=$(ls "$B"/*.ino.bin | head -1)
    cp "$BIN" "$D/firmware.bin.gz"
    cp "$(ls "$B"/*.ino.bootloader.bin | head -1)" "$D/bootloader.bin"
    cp "$(ls "$B"/*.ino.partitions.bin | head -1)" "$D/partitions.bin"
    cp "$(find "${ESP32_CORE:-/home/claude/w/acli/user/hardware/espressif/esp32}" -name boot_app0.bin | head -1)" "$D/boot_app0.bin" ;;
  *) echo "неизвестный модуль $M"; exit 1 ;;
esac
SZ=$(wc -c < "$D/firmware.bin.gz" | tr -d ' ')
MD=$(md5sum "$D/firmware.bin.gz" | cut -d' ' -f1)
echo "$SZ $MD $V" > "$D/manifest.txt"
echo "$M: $(cat "$D/manifest.txt")"
