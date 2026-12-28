#include "energy_meter.h"
#include <LittleFS.h>
#include <string.h>
#include <cstddef>

uint16_t EnergyMeter::crc16(const uint8_t* data, size_t len) {
  uint16_t crc = 0xFFFF;
  for (size_t i = 0; i < len; i++) {
    crc ^= data[i];
    for (uint8_t b = 0; b < 8; b++) {
      if (crc & 1) crc = (crc >> 1) ^ 0xA001;
      else         crc >>= 1;
    }
  }
  return crc;
}

bool EnergyMeter::load(Persisted& out) {
  File f = LittleFS.open(FILE_PATH, "r");
  if (!f) return false;                       // файла ещё нет - первый запуск
  size_t n = f.read(reinterpret_cast<uint8_t*>(&out), sizeof(out));
  f.close();
  if (n != sizeof(out)) return false;          // файл есть, но неполный/битый

  if (out.magic != MAGIC || out.version != VERSION) return false;
  uint16_t storedCrc = out.crc;
  uint16_t calc = crc16(reinterpret_cast<const uint8_t*>(&out), offsetof(Persisted, crc));
  return storedCrc == calc;
}

bool EnergyMeter::save() {
  Persisted p{};
  p.magic     = MAGIC;
  p.version   = VERSION;
  p.heatingKwh = _heatingKwh;
  p.dhwKwh     = _dhwKwh;
  p.crc = 0;
  p.crc = crc16(reinterpret_cast<const uint8_t*>(&p), offsetof(Persisted, crc));

  // Та же схема "во временный файл + атомарный rename", что и в
  // settings_store.cpp - см. пояснение там про power-fail safety: даже
  // обрыв питания посреди записи не может оставить "порванный" файл.
  const char* tmpPath = "/energy.tmp";
  File f = LittleFS.open(tmpPath, "w");
  if (!f) return false;
  size_t written = f.write(reinterpret_cast<const uint8_t*>(&p), sizeof(p));
  f.close();
  if (written != sizeof(p)) {
    LittleFS.remove(tmpPath);
    return false;
  }
  // Без remove(): rename в LittleFS атомарно замещает существующий файл,
  // а удаление до rename оставляло окно для потери файла при сбое питания.
  return LittleFS.rename(tmpPath, FILE_PATH);
}

void EnergyMeter::begin() {
  // LittleFS.begin() уже вызывается в SettingsStore::begin(); повторный
  // вызов безопасен (просто не делает ничего лишнего) - вызываем и тут
  // на случай, если порядок begin() в .ino когда-нибудь поменяют.
  // НИКОГДА не форматируем здесь: монтирование уже выполнено в
  // SettingsStore::begin(), форматирование стёрло бы ВСЕ настройки.
  LittleFS.begin();

  Persisted p{};
  if (load(p)) {
    _heatingKwh = p.heatingKwh;
    _dhwKwh     = p.dhwKwh;
    Serial.print(F("[EnergyMeter] energy.dat valid: heating="));
    Serial.print((float)_heatingKwh);
    Serial.print(F(" kWh, dhw="));
    Serial.print((float)_dhwKwh);
    Serial.println(F(" kWh"));
  } else {
    _heatingKwh = 0.0;
    _dhwKwh     = 0.0;
    Serial.println(F("[EnergyMeter] energy.dat нет/битый - счётчики начаты с нуля"));
  }

  _lastSavedHeatingKwh = _heatingKwh;
  _lastSavedDhwKwh     = _dhwKwh;
  _dirty        = false;
  _lastSaveMs   = millis();
  _haveLastUpdate = false;
  _haveResetBaseline = false;
}

void EnergyMeter::update(bool heating, uint8_t valve3wPosition, float powerKw, unsigned long nowMs) {
  if (!_haveLastUpdate) {
    // Первый вызов после старта - только фиксируем точку отсчёта, ещё
    // не с чем считать dt (иначе получим огромный ложный интервал от 0).
    _lastUpdateMs = nowMs;
    _haveLastUpdate = true;
    return;
  }

  uint32_t dtMs = uint32_t(nowMs - _lastUpdateMs);
  _lastUpdateMs = nowMs;

  // Длительный разрыв наблюдения нельзя целиком приписать последнему состоянию.
  if (heating && dtMs > 0 && dtMs < 60000UL && isfinite(powerKw) && powerKw > 0) {
    double dtHours = dtMs / 3600000.0;
    double addKwh  = (double)powerKw * dtHours;
    if (valve3wPosition == 0) {
      _heatingKwh += addKwh;
      _dirty = true;
    } else if (valve3wPosition == 1) {
      _dhwKwh += addKwh;
      _dirty = true;
    }
    // valve3wPosition == 2 (клапан в движении) штатно не должно
    // совпадать с boilerDemandOn==true (см. BoilerDemandController) -
    // но если вдруг совпало, эту долю секунды просто не засчитываем ни
    // в одну из категорий, вместо того чтобы гадать.
  }

  bool intervalElapsed = (nowMs - _lastSaveMs) >= ENERGY_SAVE_INTERVAL_MS;
  if (_dirty && intervalElapsed) {
    if (save()) {
      _lastSavedHeatingKwh = _heatingKwh;
      _lastSavedDhwKwh     = _dhwKwh;
      _dirty = false;
    }
    _lastSaveMs = nowMs;
  }
}

void EnergyMeter::handleResetRequest(uint16_t requestCounter, unsigned long nowMs) {
  if (!_haveResetBaseline) {
    // Первое увиденное значение после старта - просто база отсчёта, а
    // не команда сбросить (иначе любой ненулевой счётчик, доставшийся
    // от предыдущей сессии ESP, выглядел бы как "только что нажали").
    _resetBaseline = requestCounter;
    _haveResetBaseline = true;
    return;
  }
  if (requestCounter == _resetBaseline) return;

  if (requestCounter > _resetBaseline) {
    // Реальное нажатие кнопки на ESP (счётчик вырос).
    _heatingKwh = 0.0;
    _dhwKwh     = 0.0;
    _dirty = true;
    // Сброс - редкое и важное действие, сохраняем сразу, не дожидаясь
    // обычного периодического таймера.
    if (save()) {
      _lastSavedHeatingKwh = _heatingKwh;
      _lastSavedDhwKwh     = _dhwKwh;
      _dirty = false;
    }
    _lastSaveMs = nowMs;
  } else {
    // Значение УМЕНЬШИЛОСЬ - это не нажатие, а ESP перезагрузился и его
    // локальный счётчик обнулился. Просто принимаем новую базу, ничего
    // не сбрасываем.
  }
  _resetBaseline = requestCounter;
}
