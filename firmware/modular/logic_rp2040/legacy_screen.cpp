#include "legacy_screen.h"
#include "ot_link.h"
#include "config.h"

static uint16_t scrT(float t) {                     // как в примере: целые градусы, минус - 100+|t|
  if (isnan(t)) return 0;
  int v = (int)lroundf(t);
  return v < 0 ? (uint16_t)(100 - v) : (uint16_t)v;
}

bool LegacyScreen::update(SystemState& st, const OtLink& ot, unsigned long nowMs) {
  if (nowMs - _lastMs < 2000UL) return false;
  _lastMs = nowMs;
  bool changed = updateLegacy(st, ot, nowMs);
  if (updateExt(st, ot, nowMs, !changed)) changed = true;
  return changed;
}

static uint16_t t10(float v) { return isnan(v) ? 0x8000 : (uint16_t)(int16_t)lroundf(v * 10.0f); }

bool LegacyScreen::updateExt(SystemState& st, const OtLink& ot, unsigned long nowMs, bool readMailbox) {
  if (!_extOk && _extRetryAt && (long)(nowMs - _extRetryAt) < 0) return false;
  uint16_t h[49];
  h[0] = ++_extAlive;
  h[1] = (st.systemMode == SYS_MODE_SUMMER ? 1 : 0) | (st.boilerHeating ? 2 : 0) | (st.pumpFloorOn ? 4 : 0)
       | (st.pumpBoilerOn ? 8 : 0) | (st.pumpRecircOn ? 16 : 0) | (st.boilerDemandOn ? 32 : 0)
       | (ot.flame() ? 64 : 0) | (ot.linkOk() ? 128 : 0) | (st.boilerPriority ? 256 : 0)
       | (st.sterilizationActive ? 512 : 0) | (st.floorHeatingBlocked ? 1024 : 0) | (ot.linkOk() ? 2048 : 0);
  h[2] = t10(st.boilerTemp);
  h[3] = t10(st.boilerSetpoint);
  h[4] = t10(st.supplyTemp);
  h[5] = t10(st.returnTemp);
  h[6] = t10(ot.boilerTemp());
  h[7] = t10(ot.boilerSetpoint());
  h[8] = t10(st.outdoorTemp);
  h[9] = t10(st.haOutdoorDelta);
  h[10] = (uint16_t)constrain(lroundf(st.totalDutyPct), 0, 100);
  h[11] = st.currentMinuteOfDay >= 0 ? (uint16_t)st.currentMinuteOfDay : 0xFFFF;
  uint16_t act = 0, valves = 0;
  for (uint8_t i = 0; i < ZONE_COUNT; i++) {
    if (!(st.zoneModeRequested[i] & ZONE_INACTIVE_BIT)) act |= 1u << i;
    if (st.zoneValveOn[i]) valves |= 1u << i;
  }
  h[12] = act; h[13] = valves;
  h[14] = st.recircPulsePeriodMin;
  for (uint8_t i = 0; i < 3; i++) {
    h[15 + i] = isnan(st.phaseV[i]) ? 0x7FFF : (uint16_t)lroundf(st.phaseV[i]);
    h[18 + i] = isnan(st.phaseA[i]) ? 0x7FFF : (uint16_t)lroundf(st.phaseA[i] * 10);
  }
  for (uint8_t i = 0; i < 7; i++) {
    bool z = i < ZONE_COUNT;
    h[21 + i] = z && st.zoneAirSensorOk[i] ? t10(st.zoneAirTemp[i]) : 0x8000;
    h[28 + i] = z && st.zoneFloorSensorOk[i] ? t10(st.zoneFloorTemp[i]) : 0x8000;
    h[35 + i] = z ? t10(st.zoneSetpoint[i]) : 0x8000;
    h[42 + i] = z ? (uint16_t)constrain(lroundf(st.zoneDutyPct[i]), 0, 100) : 0;
  }
  if (_mb.writeMultipleHoldingRegisters(SCREEN_ADDR, 100, h, 49) != 0) {
    _extOk = false; _extHaveSeq = false; _extRetryAt = nowMs + 300000UL;   // прежняя прошивка экрана
    return false;
  }
  if (!_extOk) _extNamesAt = 0;
  _extOk = true;
  if (!_extNamesAt || nowMs - _extNamesAt >= 30000UL) {
    uint16_t n[84] = {0};
    for (uint8_t i = 0; i < 7 && i < ZONE_COUNT; i++) {
      char name[25] = {0};
      strncpy(name, ZONES[i].name, 24);
      for (int k = (int)strlen(name) - 1; k >= 0 && name[k] == ' '; k--) name[k] = 0;
      for (int k = 0; k < 12; k++) n[i * 12 + k] = ((uint16_t)(uint8_t)name[k * 2] << 8) | (uint8_t)name[k * 2 + 1];
    }
    if (_mb.writeMultipleHoldingRegisters(SCREEN_ADDR, 150, n, 84) == 0) _extNamesAt = nowMs;
  }
  if (!readMailbox) return false;
  uint16_t r[3];
  if (_mb.readInputRegisters(SCREEN_ADDR, 100, r, 3) != 0) return false;
  if (!_extHaveSeq) { _extHaveSeq = true; _extSeq = r[0]; return false; }
  if (r[0] == _extSeq) return false;
  _extSeq = r[0];
  int16_t v = (int16_t)r[2];
  switch (r[1]) {
    case SUG_BOILER_SETPOINT:
      if (v < 300 || v > 800) return false;
      st.boilerSetpoint = v / 10.0f; break;
    case SUG_RECIRC_PERIOD:
      if (v < 5 || v > 180) return false;
      st.recircPulsePeriodMin = v; break;
    case SUG_SYSTEM_MODE:
      st.systemMode = v == SYS_MODE_SUMMER ? SYS_MODE_SUMMER : SYS_MODE_HOME; v = st.systemMode; break;
    default:
      if (r[1] >= SUG_ZONE_SETPOINT_1 && r[1] < SUG_ZONE_SETPOINT_1 + ZONE_COUNT && v >= 50 && v <= 350) {
        st.zoneSetpoint[r[1] - SUG_ZONE_SETPOINT_1] = v / 10.0f; break;
      }
      return false;
  }
  pendingId = (uint8_t)r[1]; pendingVal = v;
  Serial.printf("[SCREEN] с экрана: настройка %u = %d\n", r[1], v);
  return true;
}

bool LegacyScreen::updateLegacy(SystemState& st, const OtLink& ot, unsigned long nowMs) {
  (void)nowMs;
  // --- данные на экран ---
  uint16_t hr[17];
  float floorT[ZONE_COUNT];
  for (uint8_t i = 0; i < ZONE_COUNT; i++) floorT[i] = st.zoneFloorTemp[i];
  hr[0]  = scrT(st.boilerTemp);           // 1 бойлер
  hr[1]  = scrT(ot.boilerTemp());         // 2 газовый котёл (OpenTherm)
  hr[2]  = scrT(st.outdoorTemp);          // 3 улица
  hr[3]  = scrT(st.zoneAirTemp[4]);       // 4 воздух Саша
  hr[4]  = scrT(st.zoneAirTemp[1]);       // 5 воздух зал
  hr[5]  = scrT(st.zoneAirTemp[3]);       // 6 воздух Тихон
  hr[6]  = 0;                             // 7 электрокотёл - нет
  hr[7]  = scrT(st.supplyTemp);           // 8 смеситель (подача в пол)
  hr[8]  = scrT(st.zoneAirTemp[0]);       // 9 воздух кухня
  hr[9]  = scrT(floorT[4]);               // 10 пол Саша
  hr[10] = scrT(floorT[1]);               // 11 пол зал
  hr[11] = scrT(st.zoneAirTemp[5]);       // 12 воздух коридор
  hr[12] = scrT(st.zoneAirTemp[2]);       // 13 воздух гостевая
  hr[13] = scrT(floorT[3]);               // 14 пол Тихон
  hr[14] = scrT(floorT[0]);               // 15 пол кухня
  hr[15] = scrT(floorT[2]);               // 16 пол гостевая
  hr[16] = scrT(floorT[5]);               // 17 пол коридор
  bool ok = _mb.writeMultipleHoldingRegisters(SCREEN_ADDR, 1, hr, 17) == 0;
  bool co[8] = {
    st.pumpFloorOn,                        // 1 насос смесителя
    st.pumpRecircOn,                       // 2 рециркуляция
    ot.linkOk() ? ot.flame() : st.boilerDemandOn,   // 3 газовый котёл
    st.zoneValveOn[4],                     // 4 Саша
    st.zoneValveOn[2],                     // 5 зал/гостевая (в примере - выход 3)
    st.zoneValveOn[3],                     // 6 Тихон
    st.valve3wPosition == 1,               // 7 нагрев бойлера
    false                                  // 8 электрокотёл
  };
  static int8_t sent[8] = {-1, -1, -1, -1, -1, -1, -1, -1};      // шлём только изменения (и всё раз в минуту)
  static unsigned long fullAt = 0;
  bool full = nowMs - fullAt >= 60000UL; if (full) fullAt = nowMs;
  for (uint8_t i = 0; i < 8; i++) {
    if (!full && sent[i] == (int8_t)co[i]) continue;
    if (_mb.writeSingleCoil(SCREEN_ADDR, 1 + i, co[i]) == 0) sent[i] = co[i]; else { ok = false; sent[i] = -1; }
  }
  // --- настройки с экрана ---
  uint16_t ir[8]; bool di[1] = {false};
  bool rd = _mb.readInputRegisters(SCREEN_ADDR, 0, ir, 8) == 0 && _mb.readDiscreteInputs(SCREEN_ADDR, 0, di, 1) == 0;
  if (ok && rd) { _ok = true; _fails = 0; } else if (++_fails >= 3) { _ok = false; _fails = 3; }
  if (!rd) return false;
  bool changed = false;
  if (!_have) {
    _have = true;
    if (!adoptFirst) { memcpy(_lastIr, ir, sizeof(ir)); _lastSummer = di[0]; return false; }
    adoptFirst = false;                                  // «прошлое» = невозможные значения -> всё применится ниже
    memset(_lastIr, 0xFF, sizeof(_lastIr)); _lastSummer = !di[0];
  }
  if (ir[1] != _lastIr[1] && ir[1] >= 30 && ir[1] <= 80) {
    st.boilerSetpoint = ir[1]; pendingId = SUG_BOILER_SETPOINT; pendingVal = (int16_t)(ir[1] * 10); changed = true;
  }
  if (ir[3] != _lastIr[3] && ir[3] >= 5 && ir[3] <= 180) {
    st.recircPulsePeriodMin = ir[3]; pendingId = SUG_RECIRC_PERIOD; pendingVal = (int16_t)ir[3]; changed = true;
  }
  if (ir[4] != _lastIr[4] && ir[4] >= 5 && ir[4] <= 35) {
    st.zoneSetpoint[4] = ir[4]; pendingId = SUG_ZONE_SETPOINT_1 + 4; pendingVal = (int16_t)(ir[4] * 10); changed = true;
  }
  if (di[0] != _lastSummer) {
    st.systemMode = di[0] ? SYS_MODE_SUMMER : SYS_MODE_HOME; pendingId = SUG_SYSTEM_MODE; pendingVal = st.systemMode; changed = true;
  }
  memcpy(_lastIr, ir, sizeof(ir)); _lastSummer = di[0];
  return changed;
}
