#!/bin/sh
# Тест модульной системы на компьютере (нужен g++): sh tests/modular/run.sh
set -e
cd "$(dirname "$0")"
L=../../firmware/modular/logic_rp2040
g++ -std=c++17 -O1 -w -DBOILERNAYA_BUS_TEST -I ../../firmware/libraries/BoilernayaSensors/src -I shim -I "$L" -I ../../firmware/modular/lib/BnModule/src -include cmath -o /tmp/bn_test_bus \
  test_bus.cpp ../../firmware/modular/lib/BnModule/src/BnModule.cpp "$L/sensors.cpp" "$L/hw_config.cpp" "$L/out_map.cpp" "$L/io_board.cpp" "$L/ot_link.cpp" "$L/legacy_screen.cpp" "$L/boiler_cfg.cpp" "$L/fw_update.cpp" "$L/modules.cpp" "$L/thermostats.cpp" "$L/control.cpp" "$L/climate.cpp" "$L/sterilize.cpp" "$L/energy_meter.cpp"
/tmp/bn_test_bus
g++ -std=c++17 -O1 -Wall -Wextra -Werror -o /tmp/bn_test_rtu_deadlines test_rtu_deadlines.cpp
/tmp/bn_test_rtu_deadlines

H=../../firmware/heating_rp2040
g++ -std=c++17 -O1 -DBOILERNAYA_BUS_TEST -I ../../firmware/libraries/BoilernayaSensors/src -I shim -I shim/dallas -I "$H" -include cmath -o /tmp/bn_test_heating \
  test_heating.cpp "$H/ha_link.cpp" "$H/sensors.cpp" "$H/hw_config.cpp" "$H/out_map.cpp" "$H/io_board.cpp" "$H/control.cpp" "$H/climate.cpp" "$H/sterilize.cpp" "$H/energy_meter.cpp"
/tmp/bn_test_heating

# ESPHome sensor diagnostics, weather exchange and closed-loop simulation.
python3 sensor_gateway.py
python3 weather.py
