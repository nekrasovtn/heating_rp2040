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
