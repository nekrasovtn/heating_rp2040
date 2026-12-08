#!/bin/sh
# Тест модульной системы на компьютере (нужен g++): sh tests/modular/run.sh
cd "$(dirname "$0")"
L=../../firmware/modular/logic_rp2040
g++ -std=c++17 -O1 -w -I shim -I $L -I ../../firmware/modular/lib/BnModule/src -include cmath -o /tmp/bn_test_bus \
  test_bus.cpp ../../firmware/modular/lib/BnModule/src/BnModule.cpp $L/sensors.cpp $L/hw_config.cpp $L/out_map.cpp $L/io_board.cpp $L/ot_link.cpp $L/legacy_screen.cpp $L/boiler_cfg.cpp $L/fw_update.cpp $L/modules.cpp $L/thermostats.cpp && /tmp/bn_test_bus
