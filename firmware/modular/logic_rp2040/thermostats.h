#pragma once
// =======================================================================
//  v7.4: ТЕРМОСТАТЫ КОМНАТ (ESP32-S3 480×480, прошивка thermostat_esp32s3).
//  Термостат зоны N (1..7) - модуль на шине с адресом 79 + N (80..86).
//  Логика раз в 2 с пишет ему данные зоны (holding 0..23) и читает изменение уставки
//  (input 0..1). Уставка с термостата применяется сразу и уходит в HA тем же
//  «почтовым ящиком», что изменения с экрана схемы (0x05F8).
//  Нет термостата - адрес опрашивается редко (раз в 30 с), шину не тормозит.
// =======================================================================
#include <Arduino.h>
#include <ModbusRTUMaster.h>
#include "control.h"

#define THERMO_BASE_ADDR   79
#define THERMO_HR_COUNT    24
#define THERMO_PERIOD_MS   2000UL
#define THERMO_PROBE_MS    30000UL

class Thermostats {
public:
  explicit Thermostats(ModbusRTUMaster& m) : _mb(m) {}
  // Один шаг (не чаще THERMO_PERIOD_MS на термостат). true - на термостате изменили уставку
  // (уже применена в state), pendingId/pendingVal - для передачи в HA.
  bool update(SystemState& st, unsigned long nowMs);
  bool present(uint8_t zone) const { return zone < ZONE_COUNT && _present[zone]; }
  uint8_t  pendingId = 0;
  int16_t  pendingVal = 0;
private:
  ModbusRTUMaster& _mb;
  bool     _present[ZONE_COUNT] = {};
  uint8_t  _fails[ZONE_COUNT] = {};
  uint16_t _seq[ZONE_COUNT] = {};
  bool     _haveSeq[ZONE_COUNT] = {};
  unsigned long _last[ZONE_COUNT] = {};
  uint16_t _alive = 0;
  uint8_t  _next = 0;
  unsigned long _lastStepMs = 0;
};
