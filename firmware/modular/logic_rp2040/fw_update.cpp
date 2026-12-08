#include "fw_update.h"
#include "ha_link.h"      // ESP32_HA_ADDR
#include <LittleFS.h>
#include <Updater.h>

// Коды ошибок (в HA)
// 1 - не хватило места / не удалось начать, 2 - ошибка записи, 3 - нет прогресса,
// 4 - MD5/проверка не сошлась, 5 - отменено из HA, 6 - неверные параметры

void FwUpdate::begin() {
  // После успешного обновления загрузчик оставляет файл - убираем, чтобы не занимал место.
  if (LittleFS.exists("firmware.bin")) LittleFS.remove("firmware.bin");
}

void FwUpdate::pushStatus() {
  uint16_t b[REG_FWSTAT_COUNT];
  b[0] = (uint16_t)(_off >> 16); b[1] = (uint16_t)(_off & 0xFFFF);
  b[2] = _state; b[3] = _err;
  b[4] = _size ? (uint16_t)((uint64_t)_off * 1000ULL / _size) : 0;
  b[5] = _session;
  b[6] = _target ? _modVer : FW_VERSION_CODE;
  _mb.writeMultipleHoldingRegisters(ESP32_HA_ADDR, REG_FWSTAT_BASE, b, REG_FWSTAT_COUNT);
}

void FwUpdate::fail(uint8_t err) {
  if (_target) {                                                     // модулю - отмена (он сам сбросит запись)
    uint16_t c[2] = {2, _session};
    if (_state == FW_RECV) _mb.writeMultipleHoldingRegisters(_target, MOD_REG_FWCTL, c, 2);
    _modWait = false;
  } else {
    if (_state == FW_RECV || _state == FW_VERIFY) Update.end(false);   // сбросить незаконченную запись
    if (LittleFS.exists("firmware.bin")) LittleFS.remove("firmware.bin");
  }
  _state = FW_ERROR; _err = err;
  pushStatus();
}

void FwUpdate::poll(const SystemState& st, unsigned long nowMs) {
  (void)st;
  if (_state == FW_RECV || _state == FW_VERIFY || _state == FW_REBOOT) return;  // во время передачи - в step()
  uint16_t c[REG_FWCTL_COUNT + 1];
  uint8_t tgt = 0;
  if (_mb.readHoldingRegisters(ESP32_HA_ADDR, REG_FWCTL_BASE, c, REG_FWCTL_COUNT + 1) == 0) tgt = c[REG_FWCTL_COUNT] <= 247 ? (uint8_t)c[REG_FWCTL_COUNT] : 0;
  else if (_mb.readHoldingRegisters(ESP32_HA_ADDR, REG_FWCTL_BASE, c, REG_FWCTL_COUNT) != 0) return; // старый ESP - молчим
  uint16_t cmd = c[0], ses = c[1];
  uint32_t size = ((uint32_t)c[2] << 16) | c[3];
  if (!_haveSeen) {                       // после перезагрузки RP старую команду не выполняем повторно
    _haveSeen = true; _lastSeenSession = ses; _session = ses;
    pushStatus();
    return;
  }
  if (cmd == 1 && ses != _lastSeenSession) {
    _lastSeenSession = ses; _session = ses;
    _err = 0; _off = 0; _size = size;
    if (size < 1024 || size > ((tgt && tgt != ESP32_HA_ADDR) ? 4UL : 1UL) * 1024UL * 1024UL) { fail(6); return; }   // модулям ESP32 - до 4 МБ
    char md5[33];
    for (int i = 0; i < 16; i++) {
      uint8_t v = (i & 1) ? (c[4 + i / 2] & 0xFF) : (c[4 + i / 2] >> 8);
      sprintf(md5 + i * 2, "%02x", v);
    }
    _target = (tgt == ESP32_HA_ADDR) ? 0 : tgt;
    _modWait = false;
    if (_target) {                         // v7.3: прошивка модулю на шине - логика только передаёт куски
      uint16_t p[8];
      if (_mb.readInputRegisters(_target, MOD_REG_PASSPORT, p, 8) != 0 || p[0] != MOD_MAGIC) { _modVer = 0; fail(7); return; }
      _modVer = p[2];
      if (p[4] & MOD_ERR_SMALL_FS) { fail(8); return; }
      uint16_t mc[12];
      mc[0] = 1; mc[1] = ses; mc[2] = c[2]; mc[3] = c[3];
      for (int i = 0; i < 8; i++) mc[4 + i] = c[4 + i];
      if (_mb.writeMultipleHoldingRegisters(_target, MOD_REG_FWCTL, mc, 12) != 0) { fail(7); return; }
      _state = FW_RECV; _lastProgressMs = nowMs; _waitUntilMs = nowMs + 300;
      Serial.printf("[FW] прошивка модулю %u, size=%lu\n", _target, (unsigned long)size);
      pushStatus();
      return;
    }
    if (!Update.begin(size, U_FLASH)) { fail(1); return; }
    Update.setMD5(md5);
    _state = FW_RECV; _lastProgressMs = nowMs; _waitUntilMs = 0;
    Serial.print(F("[FW] start, size=")); Serial.println(size);
  }
  pushStatus();
}

void FwUpdate::step(unsigned long nowMs) {
  if (_target) { stepModule(nowMs); return; }
  if (_state == FW_REBOOT) {
    if ((long)(nowMs - _rebootAtMs) >= 0) rp2040.reboot();
    return;
  }
  if (_state != FW_RECV) return;
  if (nowMs - _lastStepMs < FW_OTA_STEP_MS) return;
  if (_waitUntilMs && (long)(nowMs - _waitUntilMs) < 0) return;
  _lastStepMs = nowMs; _waitUntilMs = 0;

  if (nowMs - _lastProgressMs > FW_OTA_STALL_SEC * 1000UL) { fail(3); return; }

  // проверка отмены - раз в ~2 с по команде ESP
  static unsigned long lastCtl = 0;
  if (nowMs - lastCtl > 2000) {
    lastCtl = nowMs;
    uint16_t c[2];
    if (_mb.readHoldingRegisters(ESP32_HA_ADDR, REG_FWCTL_BASE, c, 2) == 0 && (c[0] == 2 || c[1] != _session)) {
      fail(5); return;
    }
  }

  // 1) сообщаем, какое смещение нужно
  pushStatus();
  // 2) читаем кусок
  uint16_t r[REG_FWCHUNK_COUNT];
  if (_mb.readHoldingRegisters(ESP32_HA_ADDR, REG_FWCHUNK_BASE, r, REG_FWCHUNK_COUNT) != 0) { _waitUntilMs = nowMs + 200; return; }
  uint32_t off = ((uint32_t)r[1] << 16) | r[2];
  uint16_t len = r[3];
  if (r[0] != _session || off != _off || len == 0 || len > FW_CHUNK_WORDS * 2) {
    _waitUntilMs = nowMs + 100;            // ESP ещё качает этот кусок
    return;
  }
  if (_off + len > _size) len = _size - _off;
  uint8_t buf[FW_CHUNK_WORDS * 2];
  for (uint16_t i = 0; i < len; i++) {
    uint16_t w = r[4 + i / 2];
    buf[i] = (i & 1) ? (w & 0xFF) : (w >> 8);
  }
  if (Update.write(buf, len) != len) { fail(2); return; }
  _off += len; _lastProgressMs = nowMs;

  if (_off >= _size) {
    _state = FW_VERIFY; pushStatus();
    if (!Update.end()) {                    // здесь проверяется MD5 и записывается команда загрузчику
      _state = FW_ERROR; _err = 4;
      if (LittleFS.exists("firmware.bin")) LittleFS.remove("firmware.bin");
      pushStatus();
      Serial.println(F("[FW] MD5/проверка не сошлась - остаёмся на текущей прошивке"));
      return;
    }
    _state = FW_REBOOT; pushStatus();
    Serial.println(F("[FW] файл принят, перезагрузка в загрузчик"));
    _rebootAtMs = nowMs + 1500;             // дать ESP забрать статус
  }
}

// Кусок файла с ESP для текущего смещения _off. false - ещё не готов (ESP качает) или ошибка связи.
bool FwUpdate::readEspChunk(uint8_t* buf, uint16_t& len, unsigned long nowMs) {
  uint16_t r[REG_FWCHUNK_COUNT];
  if (_mb.readHoldingRegisters(ESP32_HA_ADDR, REG_FWCHUNK_BASE, r, REG_FWCHUNK_COUNT) != 0) { _waitUntilMs = nowMs + 200; return false; }
  uint32_t off = ((uint32_t)r[1] << 16) | r[2];
  len = r[3];
  if (r[0] != _session || off != _off || len == 0 || len > FW_CHUNK_WORDS * 2) { _waitUntilMs = nowMs + 100; return false; }
  if (_off + len > _size) len = _size - _off;
  for (uint16_t i = 0; i < len; i++) { uint16_t w = r[4 + i / 2]; buf[i] = (i & 1) ? (w & 0xFF) : (w >> 8); }
  return true;
}

// v7.3: передача прошивки модулю на шине: ESP -> логика -> модуль (модуль сам пишет, проверяет MD5,
// перезагружается). Смещение берём у модуля - он знает, что уже записал.
void FwUpdate::stepModule(unsigned long nowMs) {
  if (_state != FW_RECV && _state != FW_VERIFY && _state != FW_REBOOT) return;
  if (nowMs - _lastStepMs < FW_OTA_STEP_MS) return;
  if (_waitUntilMs && (long)(nowMs - _waitUntilMs) < 0) return;
  _lastStepMs = nowMs; _waitUntilMs = 0;

  if (_modWait) {                                  // ждём модуль после перезагрузки (до 60 с)
    _waitUntilMs = nowMs + 2000;
    uint16_t p[8], fs[7];
    // перезагрузился: приём прошивки снова «ожидание» (до перезагрузки модуль держит «перезагружаюсь»)
    if (_mb.readInputRegisters(_target, MOD_REG_FWSTAT, fs, 7) == 0 && fs[2] == 0 &&
        _mb.readInputRegisters(_target, MOD_REG_PASSPORT, p, 8) == 0 && p[0] == MOD_MAGIC) {
      _modVer = p[2]; _modWait = false; _state = FW_IDLE;
      Serial.printf("[FW] модуль %u вернулся, версия %u\n", _target, _modVer);
      pushStatus();
    } else if (nowMs - _modWaitStart > 60000UL) { fail(9); }
    return;
  }
  if (nowMs - _lastProgressMs > FW_OTA_STALL_SEC * 1000UL) { fail(3); return; }

  static unsigned long lastCtl = 0;                // отмена из HA
  if (nowMs - lastCtl > 2000) {
    lastCtl = nowMs;
    uint16_t c[2];
    if (_mb.readHoldingRegisters(ESP32_HA_ADDR, REG_FWCTL_BASE, c, 2) == 0 && (c[0] == 2 || c[1] != _session)) { fail(5); return; }
  }

  // состояние модуля: сколько он записал и что делает
  uint16_t ms[7];
  if (_mb.readInputRegisters(_target, MOD_REG_FWSTAT, ms, 7) != 0) { _waitUntilMs = nowMs + 300; return; }
  uint32_t moff = ((uint32_t)ms[0] << 16) | ms[1];
  if (ms[5] != _session) { _waitUntilMs = nowMs + 300; return; }   // модуль ещё не начал нашу сессию
  if (ms[2] == 4) { _state = FW_ERROR; _err = ms[3] ? ms[3] : 2; pushStatus(); return; }
  if (ms[2] == 3) {                                 // файл принят, модуль перезагружается
    _off = _size; _state = FW_REBOOT; _modWait = true; _modWaitStart = nowMs; _waitUntilMs = nowMs + 3000;
    pushStatus(); return;
  }
  if (ms[2] == 2) { _state = FW_VERIFY; pushStatus(); _waitUntilMs = nowMs + 200; return; }
  if (ms[2] == 5) {                                 // модуль качает файл сам (экран/термостат по WiFi) - только ждём
    if (moff != _off) { _off = moff; _lastProgressMs = nowMs; }
    _state = FW_RECV; pushStatus(); _waitUntilMs = nowMs + 1000; return;
  }
  if (moff != _off) { _off = moff; _lastProgressMs = nowMs; }
  pushStatus();                                     // ESP качает кусок для _off
  if (_off >= _size) { _waitUntilMs = nowMs + 200; return; }
  uint8_t buf[FW_CHUNK_WORDS * 2]; uint16_t len = 0;
  if (!readEspChunk(buf, len, nowMs)) return;
  uint16_t w[4 + FW_CHUNK_WORDS] = {0};
  w[0] = _session; w[1] = (uint16_t)(_off >> 16); w[2] = (uint16_t)(_off & 0xFFFF); w[3] = len;
  for (uint16_t i = 0; i < len; i++) w[4 + i / 2] |= (i & 1) ? buf[i] : ((uint16_t)buf[i] << 8);
  if (_mb.writeMultipleHoldingRegisters(_target, MOD_REG_FWCHUNK, w, 4 + (len + 1) / 2) != 0) _waitUntilMs = nowMs + 100;   // модуль ещё пишет прошлый кусок
}
