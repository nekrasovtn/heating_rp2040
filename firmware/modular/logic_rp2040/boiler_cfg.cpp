#include "boiler_cfg.h"
#include <LittleFS.h>
#include "config.h"
#include "ot_link.h"

BoilerCfg BOILER;

static const char* BOIL_FILE = "/boiler.dat";
static const uint32_t BOIL_FILE_MAGIC = 0x424F4931UL;   // "BOI1"
#define BOIL_SAVE_MS 600000UL                           // наработку - не чаще раза в 10 минут

struct BoilFile { uint32_t magic; BoilerSettings s; uint32_t secHeat, secDhw, starts; uint16_t crc; };

static uint16_t crc16b(const uint8_t* d, size_t n) {
  uint16_t c = 0xFFFF;
  for (size_t i = 0; i < n; i++) { c ^= d[i]; for (int b = 0; b < 8; b++) c = (c & 1) ? (c >> 1) ^ 0xA001 : c >> 1; }
  return c;
}

bool BoilerCfg::valid(const BoilerSettings& b) {
  return b.fuel <= 1 && b.ctrl <= 1 && b.method <= 1 &&
         b.pmin10 >= 10 && b.pmax10 <= 1000 && b.pmin10 <= b.pmax10 &&
         b.load >= 5 && b.load <= 100 && b.k1000 >= 300 && b.k1000 <= 3000;
}

void BoilerCfg::begin() {
  _s = {BOILER_DEFAULT_FUEL, BOILER_DEFAULT_CTRL, BOILER_DEFAULT_METHOD,
        BOILER_DEFAULT_PMIN10, BOILER_DEFAULT_PMAX10, BOILER_DEFAULT_LOAD, 1000};
  File f = LittleFS.open(BOIL_FILE, "r");
  if (f) {
    BoilFile bf{};
    size_t n = f.read((uint8_t*)&bf, sizeof(bf));
    f.close();
    if (n == sizeof(bf) && bf.magic == BOIL_FILE_MAGIC &&
        bf.crc == crc16b((uint8_t*)&bf, offsetof(BoilFile, crc)) && valid(bf.s)) {
      _s = bf.s; _secHeat = bf.secHeat; _secDhw = bf.secDhw; _starts = bf.starts;
    }
  }
  _savedHeat = (uint32_t)_secHeat; _savedDhw = (uint32_t)_secDhw; _savedStarts = _starts;
  _lastSaveMs = millis();
}

bool BoilerCfg::save() {
  BoilFile bf{BOIL_FILE_MAGIC, _s, (uint32_t)_secHeat, (uint32_t)_secDhw, _starts, 0};
  bf.crc = crc16b((uint8_t*)&bf, offsetof(BoilFile, crc));
  File f = LittleFS.open("/boiler.tmp", "w");
  if (!f) return false;
  bool ok = f.write((uint8_t*)&bf, sizeof(bf)) == sizeof(bf);
  f.close();
  if (!ok) { LittleFS.remove("/boiler.tmp"); return false; }
  // Без remove(): rename в LittleFS атомарно замещает существующий файл.
  if (!LittleFS.rename("/boiler.tmp", BOIL_FILE)) return false;
  _savedHeat = (uint32_t)_secHeat; _savedDhw = (uint32_t)_secDhw; _savedStarts = _starts;
  return true;
}

float BoilerCfg::update(const SystemState& st, const OtLink& ot, float electricKw, unsigned long nowMs) {
  const float k = _s.k1000 / 1000.0f;
  const float pmin = _s.pmin10 / 10.0f, pmax = _s.pmax10 / 10.0f;
  const bool otData = _s.ctrl == 1 && ot.linkOk();
  const bool flame = otData && ot.flame();
  _mod = NAN;
  if (_s.fuel == 0) {                              // электрокотёл - как раньше
    // По применённому запросу (boilerDemandApplied): если блокировка
    // удержала реле выключенным, энергия не начисляется.
    _on = st.boilerDemandApplied;
    _kw = _on ? electricKw : 0.0f;
  } else if (_s.method == 1 && _s.ctrl == 1) {           // газ по OpenTherm: только пока горит пламя
    _on = flame;
    if (flame) {
      float t = ot.boilerTemp(), sp = ot.boilerSetpoint();
      // Mizudo модулирует к своей уставке: далеко ниже уставки - полная мощность, у уставки - минимум
      _mod = (isnan(t) || isnan(sp) || sp < 30.0f) ? 0.5f
           : fminf(1.0f, fmaxf(0.0f, (sp - t) / BOIL_MOD_BAND_K));
      _kw = (pmin + (pmax - pmin) * _mod) * k;
    } else _kw = 0.0f;
  } else {                                         // косвенный профиль, только подтверждённый выход
    _on = st.boilerDemandApplied;
    _kw = _on ? pmax * (_s.load / 100.0f) * k : 0.0f;
  }

  // наработка горелки (по пламени OpenTherm, без модуля - по запросу тепла)
  // интервал с прошлого шага относим к тому, что было на прошлом шаге (горелка, клапан)
  // При потере OT не выдавать логический запрос за работающую горелку.
  const bool known = !otEnabled() || ot.flameKnown();
  const bool burning = otEnabled() ? flame : st.boilerDemandApplied;
  if (_prevKnown && _prevFlame) {
    double dt = uint32_t(nowMs - _lastMs) / 1000.0;
    if (dt > 0 && dt < 60) { if (_prevValve == 1) _secDhw += dt; else if (_prevValve == 0) _secHeat += dt; }
  }
  // Возврат телеметрии сам по себе не подтверждает новый розжиг.
  if (known && _prevKnown && burning && !_prevFlame) _starts++;
  _prevKnown = known;
  _prevFlame = burning;
  _prevValve = st.valve3wPosition;
  _lastMs = nowMs;
  if (nowMs - _lastSaveMs >= BOIL_SAVE_MS) {
    _lastSaveMs = nowMs;
    if ((uint32_t)_secHeat != _savedHeat || (uint32_t)_secDhw != _savedDhw || _starts != _savedStarts) save();
  }
  return _kw;
}

void BoilerCfg::poll(HeatingBus& mb, uint8_t espAddr, const OtLink& ot) {
  uint16_t c[REG_BOILCMD_COUNT];
  if (mb.readHoldingRegisters(espAddr, REG_BOILCMD_BASE, c, REG_BOILCMD_COUNT) == 0) {
    if (_lastSeq == 0xFFFF || c[0] == 0) {
      _lastSeq = c[0];                    // первое чтение / ESP перезагрузился - только запоминаем
    } else if (c[0] != _lastSeq) {
      _lastSeq = c[0];
      BoilerSettings n{(uint8_t)c[1], (uint8_t)c[2], (uint8_t)c[3], c[4], c[5], (uint8_t)c[6], c[7]};
      if (c[1] > 1 || c[2] > 1 || c[3] > 1 || c[6] > 100 || !valid(n)) _result = BOIL_RES_INVALID;
      else if (memcmp(&n, &_s, sizeof(n)) == 0) _result = BOIL_RES_SAME;
      else { _s = n; _result = save() ? BOIL_RES_APPLIED : BOIL_RES_INVALID; }
    }
  }
  const bool otData = _s.ctrl == 1 && ot.linkOk();
  uint32_t h = (uint32_t)_secHeat, d = (uint32_t)_secDhw;
  auto t10 = [](float v) -> uint16_t { return isnan(v) ? 0x8000 : (uint16_t)(int16_t)lroundf(v * 10.0f); };
  uint16_t s[REG_BOILSTAT_COUNT] = {
    BOIL_MAGIC, _result, _s.fuel, _s.ctrl, _s.method, _s.pmin10, _s.pmax10, _s.load, _s.k1000,
    (uint16_t)(_s.ctrl == 0 ? 2 : (ot.linkOk() ? 1 : 0)),      // 2 = модуль не используется
    (uint16_t)(otData && ot.flame()),
    t10(otData ? ot.boilerTemp() : NAN), t10(otData ? ot.boilerSetpoint() : NAN),
    (uint16_t)(isnan(_mod) ? 0xFFFF : lroundf(_mod * 100)),
    (uint16_t)lroundf(_kw * 10.0f),
    (uint16_t)(h & 0xFFFF), (uint16_t)(h >> 16), (uint16_t)(d & 0xFFFF), (uint16_t)(d >> 16),
    (uint16_t)(_starts & 0xFFFF), (uint16_t)(_starts >> 16)};
  mb.writeMultipleHoldingRegisters(espAddr, REG_BOILSTAT_BASE, s, REG_BOILSTAT_COUNT);
}
