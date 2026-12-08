#include "thermostats.h"
#include "config.h"
#include "legacy_screen.h"   // SUG_ZONE_SETPOINT_1
#include "ot_link.h"

static uint16_t t10(float v) { return isnan(v) ? 0x8000 : (uint16_t)(int16_t)lroundf(v * 10.0f); }

bool Thermostats::update(SystemState& st, const OtLink& ot, unsigned long nowMs) {
  if (nowMs - _lastStepMs < THERMO_PERIOD_MS / ZONE_COUNT) return false;   // по одному термостату за шаг
  _lastStepMs = nowMs;
  uint8_t i = _next; _next = (_next + 1) % ZONE_COUNT;
  if (nowMs - _last[i] < (_present[i] ? THERMO_PERIOD_MS : THERMO_PROBE_MS) && _last[i]) return false;
  _last[i] = nowMs;
  const uint8_t addr = THERMO_BASE_ADDR + 1 + i;

  uint16_t h[THERMO_HR_COUNT] = {0};
  h[0] = ++_alive;
  h[1] = st.zoneAirSensorOk[i] ? t10(st.zoneAirTemp[i]) : 0x8000;
  h[2] = st.zoneFloorSensorOk[i] ? t10(st.zoneFloorTemp[i]) : 0x8000;
  h[3] = t10(st.zoneSetpoint[i]);
  h[4] = (st.zoneValveOn[i] ? 1 : 0) | (st.systemMode == SYS_MODE_SUMMER ? 2 : 0) | ((st.zoneModeRequested[i] & ZONE_INACTIVE_BIT) ? 4 : 0);
  h[5] = t10(st.outdoorTemp);
  h[6] = st.currentMinuteOfDay >= 0 ? (uint16_t)st.currentMinuteOfDay : 0xFFFF;
  h[7] = i + 1;
  char name[33] = {0};
  strncpy(name, ZONES[i].name, 32);
  for (int k = (int)strlen(name) - 1; k >= 0 && name[k] == ' '; k--) name[k] = 0;   // в config.h имена с пробелом
  for (int k = 0; k < 16; k++) h[8 + k] = ((uint16_t)(uint8_t)name[k * 2] << 8) | (uint8_t)name[k * 2 + 1];

  if (_mb.writeMultipleHoldingRegisters(addr, 0, h, THERMO_HR_COUNT) != 0) {
    if (++_fails[i] >= 3) { _fails[i] = 3; _present[i] = false; _haveSeq[i] = false; }
    return false;
  }
  _fails[i] = 0; _present[i] = true;
  {   // v7.7: данные для продвинутого вида (термостат 1.0 ответит ошибкой - не страшно)
    uint16_t x[THERMO_HR_EXT];
    x[0] = (ot.flame() ? 1 : 0) | (st.boilerDemandOn ? 2 : 0) | (st.pumpFloorOn ? 4 : 0) | (st.boilerHeating ? 8 : 0)
         | (ot.linkOk() ? 16 : 0) | (st.floorHeatingBlocked ? 32 : 0);
    x[1] = t10(st.supplyTemp);
    x[2] = t10(st.boilerTemp);
    x[3] = t10(ot.boilerTemp());
    x[4] = (uint16_t)constrain(lroundf(st.zoneDutyPct[i]), 0, 100);
    x[5] = t10(st.haOutdoorDelta);
    x[6] = t10(st.zoneEffectiveSetpoint[i]);
    x[7] = (uint16_t)constrain(lroundf(st.totalDutyPct), 0, 100);
    _mb.writeMultipleHoldingRegisters(addr, THERMO_HR_COUNT, x, THERMO_HR_EXT);
  }
  uint16_t r[2];
  if (_mb.readInputRegisters(addr, 0, r, 2) != 0) return false;
  if (!_haveSeq[i]) { _haveSeq[i] = true; _seq[i] = r[0]; return false; }     // первое чтение - только запомнить
  if (r[0] == _seq[i]) return false;
  _seq[i] = r[0];
  float sp = (int16_t)r[1] / 10.0f;
  if (!(sp >= 5.0f && sp <= 35.0f)) return false;
  st.zoneSetpoint[i] = sp;
  pendingId = SUG_ZONE_SETPOINT_1 + i; pendingVal = (int16_t)r[1];
  Serial.printf("[THERMO] зона %u: уставка с термостата %.1f\n", i + 1, sp);
  return true;
}
