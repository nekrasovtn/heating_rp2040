#pragma once
#include <Arduino.h>
#include "config.h"

// НОВОЕ: косвенный счётчик электроэнергии. Физического счётчика в
// системе нет - потребление считается ПО ВРЕМЕНИ, пока держится реальный
// запрос тепла (см. пояснение в config.h), умноженному на вручную
// заданную мощность котла (3/6/9 кВт). Разделяется на "отопление" и
// "ГВС" по позиции трёхходового клапана в момент, когда запрос активен.
//
// Хранится ОТДЕЛЬНО от обычных настроек (settings_store.h) - тот модуль
// пишет во флеш после "тишины" (настройки меняются редко), а энергия
// копится непрерывно, пока греет котёл, и тишины может не быть часами.
// Здесь вместо этого - обычный периодический таймер (ENERGY_SAVE_INTERVAL_MS).
//
// Использование (в главном .ino):
//   EnergyMeter energyMeter;
//   void setup() {
//     ...
//     energyMeter.begin();
//     ...
//   }
//   void loop() {
//     ...
//     energyMeter.update(state.boilerDemandApplied, state.valve3wPosition,
//                         BOILER_POWER_LEVELS_KW[state.boilerPowerLevel], now);
//     energyMeter.handleResetRequest(state.energyResetCounterEcho, now);
//     state.energyHeatingKwh = energyMeter.heatingKwh();
//     state.energyDhwKwh     = energyMeter.dhwKwh();
//     ...
//   }
class EnergyMeter {
public:
  // Грузит накопленные значения из LittleFS (если файла нет/битый -
  // остаётся 0, это нормально для первой прошивки).
  void begin();

  // Вызывать на каждой итерации главного цикла. Подтверждённый нагрев и
  // valve3wPosition - текущие значения из SystemState, powerKw - уже
  // выбранная по boilerPowerLevel мощность (см. BOILER_POWER_LEVELS_KW).
  void update(bool heating, uint8_t valve3wPosition, float powerKw, unsigned long nowMs);

  // Сброс счётчиков по запросу из HA. requestCounter - "сырое" значение
  // счётчика нажатий кнопки с ESP (state.energyResetCounterEcho); функция
  // сама отслеживает, было ли оно уже "принято" ранее, и не даёт ложно
  // сработать при перезагрузке ESP (когда его счётчик обнуляется).
  void handleResetRequest(uint16_t requestCounter, unsigned long nowMs);

  float heatingKwh() const { return (float)_heatingKwh; }
  float dhwKwh()     const { return (float)_dhwKwh; }

private:
  struct Persisted {
    uint32_t magic;
    uint16_t version;
    double   heatingKwh;
    double   dhwKwh;
    uint16_t crc;
  };
  static const uint32_t MAGIC   = 0x454E5247UL; // "ENRG"
  static const uint16_t VERSION = 1;
  static constexpr const char* FILE_PATH = "/energy.dat";

  double _heatingKwh = 0.0;
  double _dhwKwh     = 0.0;

  unsigned long _lastUpdateMs = 0;
  bool          _haveLastUpdate = false;

  unsigned long _lastSaveMs = 0;
  double        _lastSavedHeatingKwh = 0.0;
  double        _lastSavedDhwKwh     = 0.0;
  bool          _dirty = false;

  bool          _haveResetBaseline = false;
  uint16_t      _resetBaseline = 0;

  static uint16_t crc16(const uint8_t* data, size_t len);
  bool load(Persisted& out);
  bool save();
};
