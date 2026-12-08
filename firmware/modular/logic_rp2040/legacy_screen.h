#pragma once
// =======================================================================
//  Модульная система: экран схемы ПРЕЖНЕЙ прошивки (пример 250706_Ekran_bez_mozgov),
//  адрес SCREEN_ADDR (66). Регистры - как в рабочей логике примера:
//    логика пишет:  HR 1..17  температуры (°C целые; улица < 0 - как 100+|t|)
//                   coil 1..8 состояния (1 насос смесителя, 2 рециркуляция, 3 котёл,
//                             4 зона Саши, 5 зал/гостевая, 6 Тихон, 7 нагрев бойлера, 8 электрокотёл)
//    логика читает: IR 1 уставка бойлера, IR 3 период рециркуляции (мин),
//                   IR 4 уставка комнаты Саши, DI 0 лето (1) / зима (0)
//  Изменение на экране применяется к настройкам (и передаётся в HA через шлюз,
//  если он есть). Первое прочитанное после запуска - только запоминается.
// =======================================================================
#include <Arduino.h>
#include <ModbusRTUMaster.h>
#include "control.h"

class OtLink;

class LegacyScreen {
public:
  explicit LegacyScreen(ModbusRTUMaster& m) : _mb(m) {}
  // Раз в ~2 с. Возвращает true, если с экрана пришло изменение настроек.
  bool update(SystemState& st, const OtLink& ot, unsigned long nowMs);
  bool linkOk() const { return _ok; }
  // Последнее изменение с экрана для передачи в HA: номер настройки и значение.
  uint8_t  pendingId = 0;
  int16_t  pendingVal = 0;
  // Первый запуск после перехода (своих сохранённых настроек нет): взять уставки и
  // «зима/лето» с экрана - в доме действуют именно они.
  bool adoptFirst = false;
private:
  ModbusRTUMaster& _mb;
  bool _ok = false, _have = false;
  uint8_t _fails = 0;
  uint16_t _lastIr[8] = {0};
  bool _lastSummer = false;
  unsigned long _lastMs = 0;
};

// Номера настроек для передачи в HA (почтовый ящик шлюза 0x05F8: счётчик, номер, значение)
#define SUG_BOILER_SETPOINT   1    // °C x10
#define SUG_RECIRC_PERIOD     2    // мин
#define SUG_ZONE_SETPOINT_1   3    // ..9: уставка зоны 1..7, °C x10
#define SUG_SYSTEM_MODE       10   // индекс сценария (0 дома/зима, 3 лето)
#define REG_SUG_BASE          0x05F8
