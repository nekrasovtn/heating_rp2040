#include "settings_store.h"
#include <LittleFS.h>
#include <string.h>
#include <cstddef>

uint16_t SettingsStore::crc16(const uint8_t* data, size_t len) {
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

void SettingsStore::snapshot(const SystemState& state, Persisted& out) const {
  memset(&out, 0, sizeof(out));
  out.magic   = MAGIC;
  out.version = VERSION;
  for (uint8_t i = 0; i < ZONE_COUNT; i++) out.zoneSetpoint[i] = state.zoneSetpoint[i];
  out.boilerSetpoint         = state.boilerSetpoint;
  out.boilerHysteresis       = state.boilerHysteresis;
  out.recircMode             = state.recircMode;
  out.recircPulseOnSec       = state.recircPulseOnSec;
  out.recircPulsePeriodMin   = state.recircPulsePeriodMin;
  out.recircScheduleStartMin = state.recircScheduleStartMin;
  out.recircScheduleStopMin  = state.recircScheduleStopMin;
  out.heatingEnabled         = state.heatingEnabled ? 1 : 0;
  out.systemMode             = state.systemMode;
  out.diagnosticsEnabled     = state.diagnosticsEnabled ? 1 : 0;
  out.boilerMode             = state.boilerMode;
  for (uint8_t i = 0; i < ZONE_COUNT; i++) out.zoneModeRequested[i] = state.zoneModeRequested[i];
  out.pidKp         = state.pidKp;
  out.pidKi         = state.pidKi;
  out.pidKd         = state.pidKd;
  out.pidMinDutyPct = state.pidMinDutyPct;
  // НОВОЕ: настройки счётчика энергии
  out.boilerPowerLevel = state.boilerPowerLevel;
  out.energyPriceRub   = state.energyPriceRub;
  out.crc = 0;
  out.crc = crc16(reinterpret_cast<const uint8_t*>(&out), offsetof(Persisted, crc));
}

bool SettingsStore::loadFile(const char* path, Persisted& out) {
  File f = LittleFS.open(path, "r");
  if (!f) return false;                       // файла ещё нет - первая прошивка
  size_t n = f.read(reinterpret_cast<uint8_t*>(&out), sizeof(out));
  f.close();
  if (n != sizeof(out)) return false;          // файл есть, но неполный/битый

  if (out.magic != MAGIC || out.version != VERSION) return false;
  uint16_t storedCrc = out.crc;
  uint16_t calc = crc16(reinterpret_cast<const uint8_t*>(&out), offsetof(Persisted, crc));
  return storedCrc == calc;
}

bool SettingsStore::load(Persisted& out) {
  // Основной файл; при его отсутствии/повреждении - последняя рабочая
  // копия (settings.bak), чтобы сбой питания при сохранении не сбрасывал
  // настройки на заводские.
  if (loadFile(FILE_PATH, out)) return true;
  return loadFile(FILE_PATH_BAK, out);
}

bool SettingsStore::save(const Persisted& p) {
  // Пишем во ВРЕМЕННЫЙ файл, и только потом атомарно переименовываем
  // поверх старого. Если питание пропадёт посреди записи - на диске
  // останется недописанный settings.tmp, а settings.dat (старая, ещё
  // валидная версия) останется нетронутым: rename() выполняется одной
  // операцией уже ПОСЛЕ того, как временный файл полностью записан и
  // закрыт, так что "порванной" версии итогового файла быть не может.
  File f = LittleFS.open(FILE_PATH_TMP, "w");
  if (!f) return false;
  size_t written = f.write(reinterpret_cast<const uint8_t*>(&p), sizeof(p));
  f.close();
  if (written != sizeof(p)) {
    LittleFS.remove(FILE_PATH_TMP);
    return false;
  }

  // remove() перед rename не нужен (rename в LittleFS сам атомарно
  // замещает файл, а удаление до rename оставляло окно, в котором сбой
  // питания лишал устройство настроек). Старый файл перекладываем в
  // settings.bak - восстанавливаемая последняя рабочая копия.
  if (LittleFS.exists(FILE_PATH)) LittleFS.rename(FILE_PATH, FILE_PATH_BAK);
  return LittleFS.rename(FILE_PATH_TMP, FILE_PATH);
}

void SettingsStore::begin(SystemState& state) {
  if (!LittleFS.begin()) {
    // Файловой системы физически ещё нет на этой плате (самая первая
    // прошивка с LittleFS) - форматируем один раз, дальше begin() будет
    // успешным.
    Serial.println(F("[SettingsStore] LittleFS.begin() не удался - форматирую (первая прошивка)"));
    LittleFS.format();
    LittleFS.begin();
  }

  Persisted p{};
  if (load(p)) {
    for (uint8_t i = 0; i < ZONE_COUNT; i++) state.zoneSetpoint[i] = p.zoneSetpoint[i];
    state.boilerSetpoint         = p.boilerSetpoint;
    state.boilerHysteresis       = p.boilerHysteresis;
    state.recircMode             = p.recircMode;
    state.recircPulseOnSec       = p.recircPulseOnSec;
    state.recircPulsePeriodMin   = p.recircPulsePeriodMin;
    state.recircScheduleStartMin = p.recircScheduleStartMin;
    state.recircScheduleStopMin  = p.recircScheduleStopMin;
    state.heatingEnabled         = p.heatingEnabled != 0;
    state.systemMode             = p.systemMode;
    state.diagnosticsEnabled     = p.diagnosticsEnabled != 0;
    state.boilerMode             = p.boilerMode;
    for (uint8_t i = 0; i < ZONE_COUNT; i++) state.zoneModeRequested[i] = p.zoneModeRequested[i];
    state.pidKp         = p.pidKp;
    state.pidKi         = p.pidKi;
    state.pidKd         = p.pidKd;
    state.pidMinDutyPct = p.pidMinDutyPct;
    // НОВОЕ: настройки счётчика энергии
    state.boilerPowerLevel = p.boilerPowerLevel;
    state.energyPriceRub   = p.energyPriceRub;

    _lastSaved = p;
    _haveLastSaved = true;
    _bootWasValid = true;
    _bootSnapshot = p;
  } else {
    // Файла нет / битый / несовместимая версия структуры - остаёмся на
    // значениях по умолчанию из SystemState (control.h). _haveLastSaved
    // =false заставит update() сохранить их при первой же "тишине".
    _haveLastSaved = false;
    _bootWasValid = false;
    snapshot(state, _bootSnapshot);
  }

  if (_bootWasValid) {
    Serial.println(F("[SettingsStore] settings.dat valid, настройки загружены"));
  } else {
    Serial.println(F("[SettingsStore] settings.dat нет/битый - используются значения по умолчанию"));
  }
  Serial.print(F("[SettingsStore]   boilerSetpoint="));
  Serial.print(_bootSnapshot.boilerSetpoint);
  Serial.print(F(" boilerHysteresis="));
  Serial.println(_bootSnapshot.boilerHysteresis);

  _haveLastSeen = false;
  _lastChangeMs = 0;
  _bootPrintCount = 0;
  _bootLastPrintMs = 0;
}

void SettingsStore::update(const SystemState& state, unsigned long nowMs) {
  Persisted current{};
  snapshot(state, current);

  // Изменилось ли что-то с прошлой итерации цикла - только это двигает
  // таймер "тишины". Сравнение с _lastSaved НЕ должно сбрасывать таймер
  // на каждой итерации, иначе дебаунс никогда не сработает.
  bool changedSinceLastLoop = !_haveLastSeen ||
      memcmp(&current, &_lastSeen, offsetof(Persisted, crc)) != 0;
  if (changedSinceLastLoop) {
    _lastChangeMs = nowMs;
    _lastSeen = current;
    _haveLastSeen = true;
  }

  bool needsSave = !_haveLastSaved ||
      memcmp(&current, &_lastSaved, offsetof(Persisted, crc)) != 0;

  if (needsSave && (nowMs - _lastChangeMs >= SETTINGS_SAVE_DEBOUNCE_MS)) {
    Serial.print(F("[SettingsStore] пишу settings.dat: boilerSetpoint="));
    Serial.print(current.boilerSetpoint);
    Serial.print(F(" boilerHysteresis="));
    Serial.println(current.boilerHysteresis);

    bool ok = save(current);
    Serial.print(F("[SettingsStore] запись "));
    Serial.println(ok ? F("успешна") : F("НЕ УДАЛАСЬ"));

    if (ok) {
      // В отличие от старой EEPROM-эмуляции, здесь это настоящее чтение
      // с файловой системы (не копия в RAM) - надёжный, а не "возможно
      // ложный" индикатор.
      Persisted verify{};
      bool loaded = load(verify);
      size_t cmpLen = offsetof(Persisted, crc);
      bool matches = loaded &&
          memcmp(&verify, &current, cmpLen) == 0;
      if (matches) {
        Serial.println(F("[SettingsStore] readback подтверждён - совпадает с записанным"));
      } else {
        Serial.print(F("[SettingsStore] ВНИМАНИЕ: readback НЕ совпадает! load() вернул: "));
        Serial.println(loaded ? F("true (файл валиден, но байты другие)") : F("false (magic/version/CRC не сошлись при чтении)"));
        // НОВОЕ: точная побайтовая разница - первые 5 расхождений,
        // со смещением и значениями по обе стороны (hex).
        const uint8_t* a = reinterpret_cast<const uint8_t*>(&current);
        const uint8_t* b = reinterpret_cast<const uint8_t*>(&verify);
        int shown = 0;
        for (size_t i = 0; i < cmpLen && shown < 5; i++) {
          if (a[i] != b[i]) {
            Serial.print(F("[SettingsStore]   байт "));
            Serial.print(i);
            Serial.print(F(": записали=0x"));
            Serial.print(a[i], HEX);
            Serial.print(F(" прочитали=0x"));
            Serial.println(b[i], HEX);
            shown++;
          }
        }
        if (shown == 0) {
          Serial.println(F("[SettingsStore]   (расхождений по байтам не найдено?! проверьте cmpLen/magic отдельно)"));
        }
        Serial.print(F("[SettingsStore]   sizeof(Persisted)="));
        Serial.print((unsigned)sizeof(Persisted));
        Serial.print(F(" cmpLen="));
        Serial.println((unsigned)cmpLen);
        Serial.print(F("[SettingsStore]   current.magic=0x"));
        Serial.print(current.magic, HEX);
        Serial.print(F(" verify.magic=0x"));
        Serial.println(verify.magic, HEX);
        // НОВОЕ: crc - единственное поле вне cmpLen, сравним отдельно.
        Serial.print(F("[SettingsStore]   current.crc=0x"));
        Serial.print(current.crc, HEX);
        Serial.print(F(" verify.crc=0x"));
        Serial.println(verify.crc, HEX);
        // Сырые последние 4 байта каждой структуры "как есть в памяти" -
        // чтобы увидеть, не съезжает ли что-то по смещению.
        const uint8_t* rawA = reinterpret_cast<const uint8_t*>(&current);
        const uint8_t* rawB = reinterpret_cast<const uint8_t*>(&verify);
        Serial.print(F("[SettingsStore]   последние 4 байта current: "));
        for (int i = (int)sizeof(Persisted) - 4; i < (int)sizeof(Persisted); i++) {
          Serial.print(rawA[i], HEX); Serial.print(' ');
        }
        Serial.println();
        Serial.print(F("[SettingsStore]   последние 4 байта verify:  "));
        for (int i = (int)sizeof(Persisted) - 4; i < (int)sizeof(Persisted); i++) {
          Serial.print(rawB[i], HEX); Serial.print(' ');
        }
        Serial.println();
      }
    }

    _lastSaved = current;
    _haveLastSaved = true;
  }
}

void SettingsStore::printBootStatusIfNeeded(unsigned long nowMs) {
  // Неблокирующе: до 10 повторов, раз в секунду, только в первые ~10с
  // после старта. Никакого delay()/ожидания - loop() продолжает работать
  // как обычно, это просто "если пора - напечатать ещё раз".
  if (_bootPrintCount >= 10) return;
  if (nowMs - _bootLastPrintMs < 1000 && _bootPrintCount > 0) return;

  _bootLastPrintMs = nowMs;
  _bootPrintCount++;

  Serial.print(F("[SettingsStore] (повтор "));
  Serial.print(_bootPrintCount);
  Serial.print(F("/10) "));
  Serial.println(_bootWasValid
      ? F("settings.dat valid, настройки загружены")
      : F("settings.dat нет/битый - используются значения по умолчанию"));
  Serial.print(F("[SettingsStore]   boilerSetpoint="));
  Serial.print(_bootSnapshot.boilerSetpoint);
  Serial.print(F(" boilerHysteresis="));
  Serial.println(_bootSnapshot.boilerHysteresis);
}
