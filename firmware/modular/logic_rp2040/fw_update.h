#pragma once
// v6.6: обновление прошивки RP2040 по воздуху.
// HA кладёт файл (.bin.gz) в /config/www, ESP скачивает его частями и отдаёт
// по Modbus; RP пишет в LittleFS через штатный Updater (arduino-pico),
// проверяет MD5 и перезагружается - встроенный загрузчик (12 КБ в начале
// флеша) переписывает программу. Обрыв/битый файл - RP остаётся на старой
// прошивке. Никаких delay(): за один шаг - максимум одна запись и одно чтение.
#include <Arduino.h>
#include <ModbusRTUMaster.h>
#include "config.h"
#include "control.h"

// ESP -> RP (RP читает): команда
#define REG_FWCTL_BASE      0x0580   // 0 cmd (1=обновить, 2=отмена), 1 session, 2-3 размер, 4-11 MD5 (16 байт)
#define REG_FWCTL_COUNT     12
#define REG_FWCTL_TARGET    0x058C   // v7.3 (ESP 3.16+): кому прошивка - 0 сам модуль логики, иначе адрес модуля на шине
// v7.3: регистры модулей на шине (как в библиотеке BnModule)
#define MOD_REG_PASSPORT    0xFF00
#define MOD_REG_FWCTL       0xFE00
#define MOD_REG_FWCHUNK     0xFE10
#define MOD_REG_FWSTAT      0xFE80
#define MOD_MAGIC           0x424E
#define MOD_ERR_SMALL_FS    0x8000
// ESP -> RP: кусок файла
#define REG_FWCHUNK_BASE    0x0500   // 0 session, 1-2 смещение, 3 длина (байт), 4.. данные
#define FW_CHUNK_WORDS      64
#define REG_FWCHUNK_COUNT   (4 + FW_CHUNK_WORDS)
// RP -> ESP (RP пишет): статус
#define REG_FWSTAT_BASE     0x0590   // 0-1 нужное смещение, 2 состояние, 3 ошибка, 4 прогресс ‰, 5 session, 6 версия
#define REG_FWSTAT_COUNT    7

enum FwState : uint8_t { FW_IDLE = 0, FW_RECV = 1, FW_VERIFY = 2, FW_REBOOT = 3, FW_ERROR = 4 };
// Ошибки (в HA): 1 мало места / не удалось начать, 2 запись, 3 нет прогресса, 4 MD5, 5 отменено,
// 6 неверный размер, 7 модуль не отвечает или прошит не «Бойлерной» (нужна первая прошивка по USB),
// 8 у модуля мала область FS (прошит без «FS: 512KB»), 9 модуль не вернулся после перезагрузки

class FwUpdate {
public:
  explicit FwUpdate(ModbusRTUMaster& m) : _mb(m) {}
  void begin();                                  // после монтирования LittleFS
  // Редкая проверка команды + публикация статуса (вызывать вместе с климатическим блоком)
  void poll(const SystemState& st, unsigned long nowMs);
  // Шаг передачи (вызывать каждую итерацию loop; сам ограничивает частоту)
  void step(unsigned long nowMs);
  bool busy() const { return _state == FW_RECV || _state == FW_VERIFY || _state == FW_REBOOT; }
  uint8_t target() const { return _target; }      // 0 - сам модуль логики
private:
  void stepModule(unsigned long nowMs);
  bool readEspChunk(uint8_t* buf, uint16_t& len, unsigned long nowMs);
  void pushStatus();
  void fail(uint8_t err);
  ModbusRTUMaster& _mb;
  uint8_t  _state = FW_IDLE, _err = 0;
  uint16_t _session = 0, _lastSeenSession = 0;
  bool     _haveSeen = false;
  uint32_t _size = 0, _off = 0;
  unsigned long _lastStepMs = 0, _lastProgressMs = 0, _rebootAtMs = 0, _waitUntilMs = 0;
  uint8_t  _target = 0;                 // v7.3: прошивка для модуля на шине
  uint16_t _modVer = 0;
  bool     _modWait = false;            // модуль принял файл и перезагружается
  unsigned long _modWaitStart = 0;
};
