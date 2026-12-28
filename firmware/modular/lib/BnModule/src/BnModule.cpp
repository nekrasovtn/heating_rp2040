#include "BnModule.h"
#if defined(ARDUINO_ARCH_ESP32)
  // ESP32 (экран схемы, термостаты): прошивка пишется во вторую OTA-область штатным Update
  #include <Update.h>
  #define BN_REBOOT()      ESP.restart()
  #define BN_FW_CLEANUP()  do {} while (0)
#else
  #include <LittleFS.h>
  #include <Updater.h>
  #define BN_REBOOT()      rp2040.reboot()
  #define BN_FW_CLEANUP()  do { if (LittleFS.exists("firmware.bin")) LittleFS.remove("firmware.bin"); } while (0)
#endif

// Коды ошибок приёма прошивки (как у классического RP2040):
// 1 не удалось начать, 2 ошибка записи, 3 нет прогресса, 4 MD5 не сошёлся, 5 отменено, 6 неверные параметры
#define BN_FW_STALL_MS  90000UL
#if defined(ARDUINO_ARCH_ESP32)
#define BN_FW_MAX_BYTES (4UL * 1024UL * 1024UL)   // приложение ESP32 (экран, термостат) - до 3 МБ
#else
#define BN_FW_MAX_BYTES (1024UL * 1024UL)
#endif

#if defined(ARDUINO_ARCH_ESP32)
#include <esp_ota_ops.h>
// ESP32: «область для обновления» - вторая OTA-область приложения (нет её - схема разделов без OTA)
uint32_t bnFsBytes() { const esp_partition_t* p = esp_ota_get_next_update_partition(nullptr); return p ? p->size : 0; }
#else
extern uint8_t _FS_start;
extern uint8_t _FS_end;
uint32_t bnFsBytes() { return (uint32_t)(&_FS_end - &_FS_start); }
#endif

void BnSlave::begin(HardwareSerial& port, uint32_t baud, uint8_t address, BnRegs* regs, const BnModuleInfo& info, int de) {
  _port = &port; _addr = address; _regs = regs; _info = info; _de = de;
  _charUs = (11UL * 1000000UL) / baud;            // 1 старт + 8 + чётность/стоп ~ 11 бит
  if (_de >= 0) { pinMode(_de, OUTPUT); digitalWrite(_de, LOW); }
  BN_FW_CLEANUP();                                              // остаток после обновления
  if (bnFsBytes() < BN_FS_MIN_BYTES) {
    errorFlags |= BN_ERR_SMALL_FS;
    Serial.printf("[BN] ВНИМАНИЕ: область FS %lu КБ - обновление по шине невозможно. "
                  "Прошейте с Flash Size «2MB (Sketch: 1.5MB, FS: 512KB)»\n", (unsigned long)(bnFsBytes() / 1024));
  }
}

uint16_t BnSlave::crc16(const uint8_t* d, uint16_t n) {
  uint16_t c = 0xFFFF;
  for (uint16_t i = 0; i < n; i++) {
    c ^= d[i];
    for (uint8_t b = 0; b < 8; b++) c = (c & 1) ? (c >> 1) ^ 0xA001 : (c >> 1);
  }
  return c;
}

void BnSlave::poll() {
  if (!_port) return;
  unsigned long nowUs = micros();
  while (_port->available()) {
    int c = _port->read();
    if (c < 0) break;
    if (_len && nowUs - _lastByteUs > _charUs * 4) _len = 0;   // пауза внутри - это начало нового пакета
    if (_len < sizeof(_buf)) _buf[_len++] = (uint8_t)c;
    _lastByteUs = nowUs = micros();
  }
  if (_len && micros() - _lastByteUs > _charUs * 4) {          // тишина 3.5 символа - пакет закончился
    uint16_t n = _len; _len = 0;
    if (n >= 4) {
      uint16_t crc = crc16(_buf, n - 2);
      if ((crc & 0xFF) == _buf[n - 2] && (crc >> 8) == _buf[n - 1] && _buf[0] == _addr) handleFrame(_buf, n - 2);
    }
  }
  fwStep();
}

void BnSlave::reply(const uint8_t* f, uint16_t n) {
  uint8_t out[260];
  memcpy(out, f, n);
  uint16_t crc = crc16(out, n);
  out[n] = crc & 0xFF; out[n + 1] = crc >> 8;
  if (_de >= 0) digitalWrite(_de, HIGH);
  _port->write(out, n + 2);
  _port->flush();
  if (_de >= 0) digitalWrite(_de, LOW);
}

void BnSlave::exception(uint8_t fc, uint8_t code) {
  uint8_t r[3] = {_addr, (uint8_t)(fc | 0x80), code};
  reply(r, 3);
}

// --- служебные блоки поверх регистров модуля ---
bool BnSlave::rdInput(uint16_t a, uint16_t& v) {
  if (a >= BN_REG_PASSPORT && a < BN_REG_PASSPORT + BN_PASSPORT_COUNT) {
    switch (a - BN_REG_PASSPORT) {
      case 0: v = BN_MAGIC; break;
      case 1: v = _info.type; break;
      case 2: v = _info.fwVersion; break;
      case 3: v = (uint16_t)min<unsigned long>(millis() / 60000UL, 65535UL); break;
      case 4: v = errorFlags; break;
      case 5: v = _info.channels; break;
      case 6: v = _addr; break;
      default: v = settingsCrc; break;
    }
    return true;
  }
  if (a >= BN_REG_FWSTAT && a < BN_REG_FWSTAT + BN_FWSTAT_COUNT) {
    switch (a - BN_REG_FWSTAT) {
      case 0: v = (uint16_t)(_fwOff >> 16); break;
      case 1: v = (uint16_t)(_fwOff & 0xFFFF); break;
      case 2: v = _fwState; break;
      case 3: v = _fwErr; break;
      case 4: v = _fwSize ? (uint16_t)((uint64_t)_fwOff * 1000ULL / _fwSize) : 0; break;
      case 5: v = _fwSession; break;
      default: v = _info.fwVersion; break;
    }
    return true;
  }
  if (a >= BN_REG_SVCSTAT && a < BN_REG_SVCSTAT + BN_SVCSTAT_COUNT) { v = svcStat[a - BN_REG_SVCSTAT]; return true; }
  return _regs && _regs->readInput(a, v);
}

bool BnSlave::rdHolding(uint16_t a, uint16_t& v) {
  if (a >= BN_REG_FWCTL && a < BN_REG_FWCTL + BN_FWCTL_COUNT) { v = _fwCtl[a - BN_REG_FWCTL]; return true; }
  if (a >= BN_REG_SVC && a < BN_REG_SVC + BN_SVC_COUNT) { v = _svc[a - BN_REG_SVC]; return true; }
  return _regs && _regs->readHolding(a, v);
}

bool BnSlave::wrHolding(uint16_t a, uint16_t v) {
  if (a >= BN_REG_FWCTL && a < BN_REG_FWCTL + BN_FWCTL_COUNT) { _fwCtl[a - BN_REG_FWCTL] = v; return true; }
  if (a >= BN_REG_FWCHUNK && a < BN_REG_FWCHUNK + BN_FWCHUNK_COUNT) {
    if (_fwChunkReady) return false;                       // прошлый кусок ещё не записан - мастер повторит
    _fwChunk[a - BN_REG_FWCHUNK] = v; return true;
  }
  if (a >= BN_REG_SVC && a < BN_REG_SVC + BN_SVC_COUNT) { _svc[a - BN_REG_SVC] = v; return true; }
  return _regs && _regs->writeHolding(a, v);
}

void BnSlave::fwCommit(uint16_t first, uint16_t count) {
  uint16_t last = first + count;
  if (first <= BN_REG_FWCTL && last > BN_REG_FWCTL) {                 // записали команду
    if (_fwCtl[0] == 2) {                                             // отмена
      if (_fwState == BN_FW_RECV) { Update.end(false); BN_FW_CLEANUP(); }
      if (_fwState == BN_FW_RECV || _fwState == BN_FW_VERIFY) { _fwState = BN_FW_ERROR; _fwErr = 5; }
    } else if (_fwCtl[0] == 1 && _fwCtl[1] != _fwSession && !fwBusy()) _fwStartReq = true;
  }
  if (first <= BN_REG_FWCHUNK && last >= BN_REG_FWCHUNK + 4) _fwChunkReady = true;   // кусок целиком
  if (first <= BN_REG_SVC && last > BN_REG_SVC && onService) onService(_svc, BN_SVC_COUNT);
}

void BnSlave::fwStep() {
  unsigned long now = millis();
  if (_fwState == BN_FW_REBOOT) { if ((long)(now - _fwRebootAtMs) >= 0) BN_REBOOT(); return; }
  if (_fwStartReq) {
    _fwStartReq = false;
    _fwSession = _fwCtl[1]; _fwErr = 0; _fwOff = 0;
    _fwSize = ((uint32_t)_fwCtl[2] << 16) | _fwCtl[3];
    if (_fwSize < 1024 || _fwSize > BN_FW_MAX_BYTES) { _fwState = BN_FW_ERROR; _fwErr = 6; return; }
    char md5[33];
    for (int i = 0; i < 16; i++) {
      uint8_t b = (i & 1) ? (_fwCtl[4 + i / 2] & 0xFF) : (_fwCtl[4 + i / 2] >> 8);
      sprintf(md5 + i * 2, "%02x", b);
    }
    bool skip = onFwStartSkip; onFwStartSkip = false;
    if (!skip && onFwStart && onFwStart(_fwSize, md5)) {            // модуль скачает файл сам (по WiFi)
      _fwState = BN_FW_SELF; _fwLastProgressMs = now; return;
    }
    if (!Update.begin(_fwSize, U_FLASH)) { _fwState = BN_FW_ERROR; _fwErr = 1; return; }
    Update.setMD5(md5);
    _fwState = BN_FW_RECV; _fwLastProgressMs = now;
    return;
  }
  if (_fwState == BN_FW_SELF) return;                       // модуль качает сам - см. fwSelf*()
  if (_fwState != BN_FW_RECV) return;
  if (now - _fwLastProgressMs > BN_FW_STALL_MS) {
    Update.end(false); BN_FW_CLEANUP();
    _fwState = BN_FW_ERROR; _fwErr = 3; return;
  }
  if (!_fwChunkReady) return;
  uint32_t off = ((uint32_t)_fwChunk[1] << 16) | _fwChunk[2];
  uint16_t len = _fwChunk[3];
  if (_fwChunk[0] == _fwSession && off == _fwOff && len > 0 && len <= BN_FW_CHUNK_WORDS * 2) {
    if (_fwOff + len > _fwSize) len = _fwSize - _fwOff;
    uint8_t b[BN_FW_CHUNK_WORDS * 2];
    for (uint16_t i = 0; i < len; i++) b[i] = (i & 1) ? (_fwChunk[4 + i / 2] & 0xFF) : (_fwChunk[4 + i / 2] >> 8);
    if (Update.write(b, len) != len) {
      Update.end(false); BN_FW_CLEANUP();
      _fwState = BN_FW_ERROR; _fwErr = 2; _fwChunkReady = false; return;
    }
    _fwOff += len; _fwLastProgressMs = now;
    if (_fwOff >= _fwSize) {
      _fwState = BN_FW_VERIFY;
      if (!Update.end()) {                                    // MD5 и команда загрузчику
        BN_FW_CLEANUP();
        _fwState = BN_FW_ERROR; _fwErr = 4;
      } else { _fwState = BN_FW_REBOOT; _fwRebootAtMs = now + 1500; }   // мастер успеет прочитать статус
    }
  }
  _fwChunkReady = false;                                      // чужой/повторный кусок просто отбрасываем
}

static inline uint16_t be16(const uint8_t* p) { return ((uint16_t)p[0] << 8) | p[1]; }

void BnSlave::handleFrame(uint8_t* f, uint16_t n) {
  _lastReqMs = millis();
  uint8_t fc = f[1];
  uint8_t out[256];
  out[0] = _addr; out[1] = fc;
  if (n < 6 && fc != 0x07) { exception(fc, 3); return; }
  uint16_t a = be16(f + 2), q = be16(f + 4);
  switch (fc) {
    case 0x01: case 0x02: {                                    // coils / discrete inputs
      if (q == 0 || q > 2000) { exception(fc, 3); return; }
      uint8_t bytes = (q + 7) / 8; if (bytes > 250) { exception(fc, 3); return; }
      memset(out + 3, 0, bytes); out[2] = bytes;
      for (uint16_t i = 0; i < q; i++) {
        bool v = false;
        bool ok = fc == 1 ? (_regs && _regs->readCoil(a + i, v)) : (_regs && _regs->readDiscrete(a + i, v));
        if (!ok) { exception(fc, 2); return; }
        if (v) out[3 + i / 8] |= 1 << (i % 8);
      }
      reply(out, 3 + bytes); return;
    }
    case 0x03: case 0x04: {                                    // holding / input
      if (q == 0 || q > 125) { exception(fc, 3); return; }
      out[2] = q * 2;
      for (uint16_t i = 0; i < q; i++) {
        uint16_t v = 0;
        bool ok = fc == 3 ? rdHolding(a + i, v) : rdInput(a + i, v);
        if (!ok) { exception(fc, 2); return; }
        out[3 + i * 2] = v >> 8; out[4 + i * 2] = v & 0xFF;
      }
      reply(out, 3 + q * 2); return;
    }
    case 0x05: {                                               // одна катушка
      if (n != 6 || !(q == 0xFF00 || q == 0x0000)) { exception(fc, 3); return; }
      if (!_regs || !_regs->writeCoil(a, q == 0xFF00)) { exception(fc, 2); return; }
      _regs->writeDone(a, 1);
      reply(f, 6); return;
    }
    case 0x06: {                                               // один регистр
      if (!wrHolding(a, q)) { exception(fc, 2); return; }
      fwCommit(a, 1); if (_regs) _regs->writeDone(a, 1);
      reply(f, 6); return;
    }
    case 0x0F: {                                               // много катушек
      if (n < 7 || q == 0 || q > 1968 || f[6] != (q + 7) / 8 || n != 7 + f[6]) {
        exception(fc, 3); return;
      }
      // Never partially apply a rejected multi-coil command to the OT permit.
      if (_info.type == BN_TYPE_OPENTHERM && (a != 0 || q != 1)) { exception(fc, 2); return; }
      for (uint16_t i = 0; i < q; i++) {
        bool v = f[7 + i / 8] & (1 << (i % 8));
        if (!_regs || !_regs->writeCoil(a + i, v)) { exception(fc, 2); return; }
      }
      _regs->writeDone(a, q);
      reply(f, 6); return;
    }
    case 0x10: {                                               // много регистров
      if (n < 7 || q == 0 || q > 123 || f[6] != q * 2 || n < 7 + q * 2) { exception(fc, 3); return; }
      for (uint16_t i = 0; i < q; i++)
        if (!wrHolding(a + i, be16(f + 7 + i * 2))) { exception(fc, 2); return; }
      fwCommit(a, q); if (_regs) _regs->writeDone(a, q);
      reply(f, 6); return;
    }
    default: exception(fc, 1);
  }
}

void BnSlave::fwSelfProgress(uint32_t off) { if (_fwState == BN_FW_SELF) { _fwOff = off; _fwLastProgressMs = millis(); } }
void BnSlave::fwSelfDone(bool ok, uint8_t err) {
  if (_fwState != BN_FW_SELF) return;
  if (ok) { _fwOff = _fwSize; _fwState = BN_FW_REBOOT; _fwRebootAtMs = millis() + 1500; }
  else if (err == 0) { _fwState = BN_FW_IDLE; _fwStartReq = true; _fwSession = 0xFFFF; onFwStartSkip = true; }   // WiFi не вышел - принимаем по шине
  else { _fwState = BN_FW_ERROR; _fwErr = err; }
}
