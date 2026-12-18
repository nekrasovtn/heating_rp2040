#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
ESPHOME_BIN="${ESPHOME_BIN:-esphome}"
unset CC CXX AR OBJDUMP READELF
"$ESPHOME_BIN" compile simulator.yaml
mkdir -p artifacts
cp .esphome/build/tpp06-boilernaya-simulator/.pioenvs/tpp06-boilernaya-simulator/program artifacts/simulator
