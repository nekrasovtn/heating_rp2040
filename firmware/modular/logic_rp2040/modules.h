#pragma once
// =======================================================================
//  v7.3: ТАБЛИЦА МОДУЛЕЙ - кто есть на шине, какая прошивка и версия.
//  Логика раз в несколько секунд читает паспорт одного модуля (по кругу) и
//  отдаёт таблицу в ESP -> HA (обновления модулей в приложении).
//
//  RP -> ESP (RP пишет) 0x0640: 16 строк по 4 регистра:
//    0 адрес (0 - сам модуль логики), 1 тип (BN_TYPE_*, 0xFF - прошивка не «Бойлерной»,
//    0 - нет ответа), 2 версия (701 = 7.0.1), 3 флаги: бит0 на связи, бит1 мала область FS
// =======================================================================
#include <Arduino.h>
#include <ModbusRTUMaster.h>

#define REG_MODTAB_BASE   0x0640
#define MODTAB_ROWS       16
#define MODTAB_COUNT      (MODTAB_ROWS * 4)

class ModuleTable {
public:
  // addrs - кого опрашивать (без логики), n - сколько.
  void setAddrs(const uint8_t* addrs, uint8_t n);
  // Один шаг (вызывать раз в несколько секунд): один паспорт и таблица в ESP.
  void poll(ModbusRTUMaster& mb, uint8_t espAddr, bool fwBusy);
private:
  uint8_t  _addr[MODTAB_ROWS - 1] = {0};
  uint8_t  _n = 0, _next = 0;
  uint16_t _type[MODTAB_ROWS - 1] = {0}, _ver[MODTAB_ROWS - 1] = {0}, _flags[MODTAB_ROWS - 1] = {0};
};

extern ModuleTable MODULES;
