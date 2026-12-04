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
  b[6] = FW_VERSION_CODE;
  _mb.writeMultipleHoldingRegisters(ESP32_HA_ADDR, REG_FWSTAT_BASE, b, REG_FWSTAT_COUNT);
}

void FwUpdate::fail(uint8_t err) {
  if (_state == FW_RECV || _state == FW_VERIFY) Update.end(false);   // сбросить незаконченную запись
  if (LittleFS.exists("firmware.bin")) LittleFS.remove("firmware.bin");
  _state = FW_ERROR; _err = err;
  pushStatus();
}

void FwUpdate::poll(const SystemState& st, unsigned long nowMs) {
  (void)st;
  if (_state == FW_RECV || _state == FW_VERIFY || _state == FW_REBOOT) return;  // во время передачи - в step()
  uint16_t c[REG_FWCTL_COUNT];
  if (_mb.readHoldingRegisters(ESP32_HA_ADDR, REG_FWCTL_BASE, c, REG_FWCTL_COUNT) != 0) return; // старый ESP - молчим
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
    if (size < 1024 || size > 1024UL * 1024UL) { fail(6); return; }
    char md5[33];
    for (int i = 0; i < 16; i++) {
      uint8_t v = (i & 1) ? (c[4 + i / 2] & 0xFF) : (c[4 + i / 2] >> 8);
      sprintf(md5 + i * 2, "%02x", v);
    }
    if (!Update.begin(size, U_FLASH)) { fail(1); return; }
    Update.setMD5(md5);
    _state = FW_RECV; _lastProgressMs = nowMs; _waitUntilMs = 0;
    Serial.print(F("[FW] start, size=")); Serial.println(size);
  }
  pushStatus();
}

void FwUpdate::step(unsigned long nowMs) {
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
