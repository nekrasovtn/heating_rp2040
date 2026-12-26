#include "sterilize.h"
#include <LittleFS.h>

uint16_t SterilizationController::crc16(const uint8_t* d, size_t n) {
  uint16_t crc = 0xFFFF;
  for (size_t i = 0; i < n; i++) {
    crc ^= d[i];
    for (uint8_t b = 0; b < 8; b++) crc = (crc & 1) ? (crc >> 1) ^ 0xA001 : (crc >> 1);
  }
  return crc;
}

bool SterilizationController::load(SystemState& st) {
  File f = LittleFS.open(FILE_PATH, "r");
  if (!f) return false;
  Persisted p{};
  size_t n = f.read(reinterpret_cast<uint8_t*>(&p), sizeof(p));
  f.close();
  if (n != sizeof(p)) return false;
  if (p.magic != MAGIC || p.version != VERSION || p.length != sizeof(p)) return false;
  if (crc16(reinterpret_cast<const uint8_t*>(&p), offsetof(Persisted, crc)) != p.crc) return false;
  if (p.enabled <= 1) st.sterEnabled = p.enabled != 0;
  if (p.dow <= 6) st.sterDow = p.dow;
  if (p.minute < 1440) st.sterMinute = p.minute;
  st.sterLastDay = p.lastDay;
  if (p.lastResult <= STERIL_RES_CANCELLED) st.sterLastResult = p.lastResult;
  return true;
}

bool SterilizationController::save(const SystemState& st, unsigned long nowMs) {
  Persisted p{};
  memset(&p, 0, sizeof(p));
  p.magic = MAGIC; p.version = VERSION; p.length = sizeof(p);
  p.enabled = st.sterEnabled ? 1 : 0; p.dow = st.sterDow; p.minute = st.sterMinute;
  p.lastDay = st.sterLastDay; p.lastResult = st.sterLastResult;
  p.crc = crc16(reinterpret_cast<const uint8_t*>(&p), offsetof(Persisted, crc));
  File f = LittleFS.open(FILE_PATH_TMP, "w");
  if (!f) return false;
  size_t w = f.write(reinterpret_cast<const uint8_t*>(&p), sizeof(p));
  f.close();
  if (w != sizeof(p)) { LittleFS.remove(FILE_PATH_TMP); return false; }
  // Без remove(): rename в LittleFS атомарно замещает существующий файл.
  if (!LittleFS.rename(FILE_PATH_TMP, FILE_PATH)) return false;
  _saved = Cfg{p.enabled, p.dow, p.minute};
  _dirty = false; _lastSaveMs = nowMs;
  return true;
}

void SterilizationController::begin(SystemState& st, unsigned long nowMs) {
  // НИКОГДА не форматируем здесь: монтирование уже выполнено в
  // SettingsStore::begin(), форматирование стёрло бы ВСЕ настройки.
  LittleFS.begin();
  bool ok = load(st);
  Serial.println(ok ? F("[Steril] steril.dat загружен") : F("[Steril] steril.dat нет/битый - расписание по умолчанию"));
  _saved = Cfg{(uint8_t)(st.sterEnabled ? 1 : 0), st.sterDow, st.sterMinute};
  _lastSaveMs = nowMs;
  st.sterPhase = STERIL_IDLE;
  st.sterilizationActive = false;
}

void SterilizationController::start(SystemState& st, unsigned long nowMs) {
  st.sterilizationActive = true;
  st.sterilizationStartMs = nowMs;
  st.sterPhase = STERIL_HEATING;
  _phaseStartMs = nowMs; _holdStartMs = nowMs; _lastTickMs = nowMs;
  st.sterHoldMin = 0;
  if (st.dayNumber != 0xFFFF) _attemptDay = st.dayNumber;
  Serial.println(F("[Steril] старт стерилизации"));
}

void SterilizationController::finish(SystemState& st, uint8_t result, unsigned long nowMs) {
  st.sterilizationActive = false;
  st.sterPhase = STERIL_IDLE;
  st.sterLastResult = result;
  if (result == STERIL_RES_OK && st.dayNumber != 0xFFFF) st.sterLastDay = st.dayNumber;
  _dirty = true;
  Serial.println(result == STERIL_RES_OK ? F("[Steril] стерилизация завершена") :
                 result == STERIL_RES_FAILED ? F("[Steril] стерилизация НЕ удалась (датчик или таймаут)") :
                 F("[Steril] стерилизация отменена"));
  if (nowMs - _lastSaveMs >= CLIMATE_MIN_SAVE_GAP_MS || !_lastSaveMs) save(st, nowMs);
}

void SterilizationController::update(SystemState& st, unsigned long nowMs) {
  bool cancelled = false;
  // --- кнопки: счётчики нажатий, первое значение после синхронизации - точка отсчёта ---
  if (!(st.espSynced && st.sterCmdValid)) _haveBase = false;      // ESP перезагрузился - счётчики начнутся заново
  else {
    if (!_haveBase) { _forceBase = st.sterForceCtr; _cancelBase = st.sterCancelCtr; _haveBase = true; }
    else {
      // нажатие = счётчик вырос на небольшое число; большой скачок (сброс счётчика) игнорируем
      uint16_t dc = (uint16_t)(st.sterCancelCtr - _cancelBase);
      if (dc != 0) {
        _cancelBase = st.sterCancelCtr;
        cancelled = dc < 100;
        if (cancelled && st.sterilizationActive) finish(st, STERIL_RES_CANCELLED, nowMs);
      }
      uint16_t df = (uint16_t)(st.sterForceCtr - _forceBase);
      if (df != 0) {
        _forceBase = st.sterForceCtr;
        if (!cancelled && df < 100 && !st.sterilizationActive) start(st, nowMs);
      }
    }
  }

  // --- автозапуск по расписанию (проверяем раз в 20 с) ---
  if (!cancelled && !st.sterilizationActive && st.sterEnabled && st.dayNumber != 0xFFFF && st.currentMinuteOfDay >= 0 &&
      nowMs - _lastDueCheckMs >= 20000UL) {
    _lastDueCheckMs = nowMs;
    uint16_t today = st.dayNumber;
    uint8_t dow = (uint8_t)((today + 3) % 7);                // 1970-01-01 - четверг; 0=Пн ... 6=Вс
    // v6.8.1: запуск только в окне 3 ч после заданного времени (после перезагрузки днём
    // или при сбое часов стерилизация не стартует внезапно посреди дня)
    int since = st.currentMinuteOfDay - (int)st.sterMinute;
    bool timeOk = since >= 0 && since < STERIL_START_WINDOW_MIN && nowMs >= STERIL_BOOT_GRACE_MS;
    // нет записи о прошлой стерилизации (первая прошивка / пустая ФС): отсчёт просрочки начинаем с сегодня,
    // иначе после каждой прошивки стерилизация стартовала бы сразу
    if (st.sterLastDay == 0xFFFF) { st.sterLastDay = (uint16_t)(today - 1); _dirty = true; }
    uint16_t ago = (uint16_t)(today - st.sterLastDay);
    bool overdue = ago >= 8 && ago < 400;                    // мусор/переполнение - не "просрочка"
    bool doneToday = st.sterLastDay == today || _attemptDay == today;
    if (timeOk && !doneToday && (dow == st.sterDow || overdue)) start(st, nowMs);
  }

  // Только непрерывная выдержка. Первый горячий замер открывает интервал,
  // время до него не засчитывается. Пауза длиннее срока выборки рвёт интервал.
  if (st.sterilizationActive) {
    const uint32_t elapsed = uint32_t(nowMs - _phaseStartMs);
    const bool gap = uint32_t(nowMs - _lastTickMs) >= BnTemperatureSample::maxAgeMs;
    _lastTickMs = nowMs;
    if (!isfinite(st.boilerTemp) || elapsed >= BOILER_STERILIZE_TIMEOUT_MIN * 60000UL) {
      st.sterHoldMin = 0;
      finish(st, STERIL_RES_FAILED, nowMs);
    } else if (st.boilerTemp < BOILER_STERILIZE_MIN_HOLD_C) {
      st.sterPhase = STERIL_HEATING;
      st.sterHoldMin = 0;
    } else {
      if (st.sterPhase != STERIL_HOLDING || gap) _holdStartMs = nowMs;
      st.sterPhase = STERIL_HOLDING;
      st.sterHoldMin = uint32_t(nowMs - _holdStartMs) / 60000UL;
      if (st.sterHoldMin >= BOILER_STERILIZE_HOLD_MIN) finish(st, STERIL_RES_OK, nowMs);
    }
  }

  // --- сохранение: настройки после "тишины", итог - сразу (см. finish) ---
  Cfg c{(uint8_t)(st.sterEnabled ? 1 : 0), st.sterDow, st.sterMinute};
  if (memcmp(&c, &_saved, sizeof(Cfg)) != 0) {
    if (!_pendingSet || memcmp(&c, &_pending, sizeof(Cfg)) != 0) { _pending = c; _pendingSet = true; _changedMs = nowMs; }
    else if (nowMs - _changedMs >= CLIMATE_CFG_DEBOUNCE_MS && nowMs - _lastSaveMs >= CLIMATE_MIN_SAVE_GAP_MS) {
      save(st, nowMs); _pendingSet = false;
    }
  } else _pendingSet = false;
  if (_dirty && nowMs - _lastSaveMs >= CLIMATE_MIN_SAVE_GAP_MS) save(st, nowMs);
}
