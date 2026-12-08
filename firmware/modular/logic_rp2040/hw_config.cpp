#include "hw_config.h"
#include <LittleFS.h>
#include "config.h"

HwConfig HW;

static const char* HW_FILE       = "/hw.dat";
static const char* HW_FILE_TRY   = "/hw_try.dat";     // ждёт перезагрузки
static const char* HW_FILE_TRIAL = "/hw_trial.dat";   // проба идёт сейчас
static const uint32_t HW_FILE_MAGIC = 0x48573031UL;   // "HW01"

struct HwFile { uint32_t magic; HwValues v; uint16_t crc; };

static uint16_t crc16(const uint8_t* d, size_t n) {
  uint16_t c = 0xFFFF;
  for (size_t i = 0; i < n; i++) { c ^= d[i]; for (int b = 0; b < 8; b++) c = (c & 1) ? (c >> 1) ^ 0xA001 : c >> 1; }
  return c;
}

uint8_t HwConfig::espAddr() const { return ESP32_HA_ADDR; }

bool HwConfig::valid(const HwValues& h) {
  const bool txOk = h.txPin == 4 || h.txPin == 8 || h.txPin == 20 || h.txPin == 24;
  const bool rxOk = h.rxPin == 5 || h.rxPin == 9 || h.rxPin == 21 || h.rxPin == 25;
  // Модульная система: поле owPin - адрес модуля температур на шине (не вывод 1-Wire)
  const bool owOk = h.owPin >= 1 && h.owPin <= 247 && h.owPin != h.ioAddr && h.owPin != ESP32_HA_ADDR;
  return h.ioAddr >= 1 && h.ioAddr <= 247 && h.ioAddr != ESP32_HA_ADDR && txOk && rxOk && owOk;
}

bool HwConfig::load(const char* path, HwValues& out) {
  File f = LittleFS.open(path, "r");
  if (!f) return false;
  HwFile hf{};
  size_t n = f.read((uint8_t*)&hf, sizeof(hf));
  f.close();
  if (n != sizeof(hf) || hf.magic != HW_FILE_MAGIC || hf.crc != crc16((uint8_t*)&hf.v, sizeof(hf.v)) || !valid(hf.v))
    return false;
  out = hf.v;
  return true;
}

bool HwConfig::save(const char* path, const HwValues& h) {
  HwFile hf{HW_FILE_MAGIC, h, crc16((const uint8_t*)&h, sizeof(h))};
  String tmp = String(path) + ".tmp";
  File f = LittleFS.open(tmp, "w");
  if (!f) return false;
  bool ok = f.write((uint8_t*)&hf, sizeof(hf)) == sizeof(hf);
  f.close();
  if (!ok) { LittleFS.remove(tmp); return false; }
  LittleFS.remove(path);
  return LittleFS.rename(tmp, path);
}

void HwConfig::begin() {
  _v = {IO_BOARD_ADDR, RS485_TX, RS485_RX, TEMPS_MODULE_ADDR};   // заводские (config.h)
  if (!LittleFS.begin()) return;   // нет ФС (первая прошивка) - заводские; форматирует SettingsStore
  load(HW_FILE, _v);
  if (LittleFS.exists(HW_FILE_TRIAL)) {
    // перезагрузились посреди пробы - проба не удалась, остаёмся на проверенных
    LittleFS.remove(HW_FILE_TRIAL);
    _state = HW_STATE_REVERTED;
    Serial.println(F("[HW] проба новых адресов/выводов прервана - старые значения"));
    return;
  }
  HwValues t{};
  if (load(HW_FILE_TRY, t)) {
    LittleFS.rename(HW_FILE_TRY, HW_FILE_TRIAL);
    _v = t;
    _trial = true;
    _state = HW_STATE_TRIAL;
    Serial.printf("[HW] проба: реле %u, TX GP%u, RX GP%u, модуль температур %u\n", t.ioAddr, t.txPin, t.rxPin, t.owPin);
  } else {
    LittleFS.remove(HW_FILE_TRY);
  }
}

void HwConfig::poll(ModbusRTUMaster& mb, bool ioOk, bool espOk, unsigned long now) {
  if (_rebootAtMs && (long)(now - _rebootAtMs) >= 0) rp2040.reboot();

  if (_trial) {
    if (ioOk && espOk) {
      save(HW_FILE, _v);
      LittleFS.remove(HW_FILE_TRIAL);
      _trial = false;
      _state = HW_STATE_NORMAL;
      _result = HW_RES_CONFIRMED;
      Serial.println(F("[HW] новые адреса/выводы проверены и сохранены"));
    } else if (now > HW_TRIAL_MS) {
      Serial.println(F("[HW] нет связи с новыми значениями - откат"));
      LittleFS.remove(HW_FILE_TRIAL);
      rp2040.reboot();
    }
  }

  // команда из HA (счётчик нажатий кнопки «Применить» на ESP)
  uint16_t c[REG_HWCMD_COUNT];
  if (!_trial && !_rebootAtMs && mb.readHoldingRegisters(ESP32_HA_ADDR, REG_HWCMD_BASE, c, REG_HWCMD_COUNT) == 0) {
    if (_lastSeq == 0xFFFF || c[0] == 0) {
      _lastSeq = c[0];   // первое чтение или ESP перезагрузился - только запоминаем
    } else if (c[0] != _lastSeq) {
      _lastSeq = c[0];
      HwValues n{(uint8_t)c[1], (uint8_t)c[2], (uint8_t)c[3], (uint8_t)c[4]};
      if (c[1] > 247 || c[2] > 29 || c[3] > 29 || c[4] > 29 || !valid(n)) _result = HW_RES_INVALID;
      else if (memcmp(&n, &_v, sizeof(n)) == 0) _result = HW_RES_SAME;
      else if (save(HW_FILE_TRY, n)) { _result = HW_RES_APPLYING; _rebootAtMs = now + 3000; }   // успеть отдать статус
      else _result = HW_RES_INVALID;
    }
  }

  uint16_t s[REG_HWSTAT_COUNT] = {HW_MAGIC_VALUE, _v.ioAddr, espAddr(), _v.txPin, _v.rxPin, _v.owPin, _state, _result};
  mb.writeMultipleHoldingRegisters(ESP32_HA_ADDR, REG_HWSTAT_BASE, s, REG_HWSTAT_COUNT);
}
