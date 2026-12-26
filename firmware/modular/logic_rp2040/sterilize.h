// v6.3: еженедельная стерилизация бойлера (профилактика легионеллы).
// Расписание: день недели + время (настраиваются в HA), принудительный
// запуск и отмена кнопками. Работает в любом режиме системы (дом/отпуск/...).
// Хранится в /steril.dat (редко: только при изменении настроек и по итогам).
#pragma once
#include <Arduino.h>
#include "config.h"
#include "control.h"

class SterilizationController {
public:
  void begin(SystemState& st, unsigned long nowMs);
  void update(SystemState& st, unsigned long nowMs);
private:
  struct Persisted {
    uint32_t magic; uint16_t version; uint16_t length;
    uint8_t enabled, dow; uint16_t minute;
    uint16_t lastDay; uint8_t lastResult; uint8_t pad;
    uint16_t crc;
  };
  static const uint32_t MAGIC = 0x53544552UL;   // "STER"
  static const uint16_t VERSION = 1;
  static constexpr const char* FILE_PATH     = "/steril.dat";
  static constexpr const char* FILE_PATH_TMP = "/steril.tmp";
  struct Cfg { uint8_t enabled, dow; uint16_t minute; };

  Cfg _saved{}, _pending{}; bool _pendingSet = false; unsigned long _changedMs = 0, _lastSaveMs = 0;
  bool _dirty = false;                       // изменился lastDay/lastResult
  uint16_t _forceBase = 0, _cancelBase = 0; bool _haveBase = false;
  unsigned long _phaseStartMs = 0, _lastTickMs = 0;
  uint32_t _holdStartMs = 0;
  uint16_t _attemptDay = 0xFFFF;             // в какой день уже пробовали (чтобы не зациклиться при неудаче)
  unsigned long _lastDueCheckMs = 0;

  static uint16_t crc16(const uint8_t* d, size_t n);
  bool load(SystemState& st);
  bool save(const SystemState& st, unsigned long nowMs);
  void start(SystemState& st, unsigned long nowMs);
  void finish(SystemState& st, uint8_t result, unsigned long nowMs);
};
