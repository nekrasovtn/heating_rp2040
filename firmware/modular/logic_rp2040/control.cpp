#include "out_map.h"
#include "ot_link.h"
#include "control.h"
#include "climate.h"

// ===== ZonePid =====
void ZonePid::begin(uint16_t windowSec) {
  _windowSec = windowSec;
  _integral = 0;
  _prevError = 0;
  _derivativeAccumSec = 0;
  _windowStartMs = millis();
}

float ZonePid::compute(float temp, float setpoint, float dtSec,
                        float kp, float ki, float kd, float minDutyPct, float ffPct, float taperBandC, bool freezeI,
                        float tempReal) {
  if (isnan(temp)) return 0;
  float error = setpoint - temp;
  // v7.0: интеграл копится по РЕАЛЬНОЙ ошибке (уставка - фактическая температура), а не по
  // прогнозной. Раньше прогноз «скоро догреется» (по скорости роста, которую даёт сам нагрев)
  // уменьшал ошибку интеграла, мощность падала, рост останавливался - и комната годами
  // недогревалась на 0.5-1 °C. Прогноз теперь влияет только на П-часть и «мягкий потолок».
  float errorI = isnan(tempReal) ? error : setpoint - tempReal;

  // ИЗМЕНЕНО: честная производная. compute() вызывается практически
  // непрерывно (каждую итерацию главного цикла), а температура реально
  // обновляется раз в ~0.4-1.2с (датчики DS18B20) - между обновлениями
  // error не меняется вообще. Раньше производная считалась как
  // (error-_prevError)/dtSec, где dtSec - время с ПРОШЛОГО ВЫЗОВА
  // функции (доли мс) - в момент, когда датчик наконец обновлялся,
  // реальный скачок ошибки делился на крошечный dtSec и давал
  // искусственно огромный, дёрганый всплеск. Теперь производная
  // считается только когда error ДЕЙСТВИТЕЛЬНО изменился, по РЕАЛЬНО
  // накопленному времени с прошлого такого изменения - и переведена в
  // °C/мин (а не °C/сек), чтобы разумные значения Kd попадали в
  // привычный диапазон 0-50 на слайдере в HA, а не требовали чисел в
  // тысячи.
  _derivativeAccumSec += dtSec;
  float derivative = 0;
  if (error != _prevError) {
    float dtMin = _derivativeAccumSec / 60.0f;
    derivative = (error - _prevError) / max(dtMin, 0.001f);
    _derivativeAccumSec = 0;
  }

  // ИЗМЕНЕНО: anti-windup (clamping). Считаем "пробный" выход БЕЗ
  // добавления нового приращения интеграла на этом шаге и проверяем,
  // не упирается ли он уже в 0/100%, причём именно в ту сторону, куда
  // продолжает толкать текущая ошибка. Если да - копить интеграл дальше
  // бессмысленно и вредно (integral windup: мощность и так уже на 100%,
  // а лишний накопленный запас потом держит её на 100% ещё какое-то
  // время ПОСЛЕ того, как температура реально доехала до уставки).
  // Как только ошибка меняет знак (температура пересекла уставку) -
  // условие насыщения перестаёт выполняться, и интеграл сразу снова
  // работает как обычно.
  float provisionalOut = kp * error + ki * _integral + kd * derivative + ffPct;
  bool saturatedHigh = provisionalOut >= 100.0f && errorI > 0;
  bool saturatedLow  = provisionalOut <= 0.0f   && errorI < 0;
  if (!freezeI && !saturatedHigh && !saturatedLow) {
    _integral += errorI * dtSec;
    float maxIntegral = 100.0f / max(ki, 0.0001f);
    _integral = constrain(_integral, -maxIntegral, maxIntegral);
  }

  _prevError = error;
  float out = kp * error + ki * _integral + kd * derivative + ffPct;
  // v6: "мягкий потолок" по ПРОГНОЗНОЙ температуре. Интеграл ПИД копился часами и
  // сам по себе разряжается очень медленно (Ki мал), поэтому в v5 нагрев
  // продолжался, пока комната уже грелась от солнца. Если по прогнозу
  // температура вот-вот выше уставки - выход плавно гасится в ноль на
  // участке taperBandC (°C) выше уставки; сам интеграл при этом не
  // трогается (он - память о реальной потребности дома).
  // v7.0: потолок работает, только когда комната УЖЕ почти у уставки (реальная ошибка < 0.1 °C),
  // иначе прогноз мог выключать нагрев, пока в комнате ещё холодно.
  if (taperBandC > 0 && error < 0 && errorI < 0.1f) {
    float g = constrain((error + taperBandC) / taperBandC, 0.0f, 1.0f);
    out *= g;
  }
  out = constrain(out, 0.0f, 100.0f);
  // v6.4: гистерезис порога минимальной скважности. Раньше при out около порога
  // (из-за шага датчика 0.1 C) скважность прыгала 0 <-> ~8 % каждые несколько секунд.
  if (out < minDutyPct) {
    if (_wasOn && out >= minDutyPct * 0.5f) out = minDutyPct;   // уже греем - держим минимум
    else out = 0;
  }
  _wasOn = out > 0;
  return out;
}

bool ZonePid::shouldBeOn(float dutyPct, unsigned long nowMs) {
  unsigned long windowMs = (unsigned long)_windowSec * 1000UL;
#if ZONE_PWM_ALIGN
  // v6.4: окна всех зон выровнены по общему "календарю" (от millis()=0) - зоны включаются
  // одновременно в начале окна, поэтому общая пауза отопления = (1 - макс.мощность) * окно.
  unsigned long elapsed = nowMs % windowMs;
#else
  unsigned long elapsed = nowMs - _windowStartMs;
  if (elapsed >= windowMs) {
    _windowStartMs = nowMs;
    elapsed = 0;
  }
#endif
  unsigned long onTimeMs = (unsigned long)(windowMs * (dutyPct / 100.0f));
  return elapsed < onTimeMs;
}

uint16_t ZonePid::secToWindowEnd(unsigned long nowMs) const {
  unsigned long windowMs = (unsigned long)_windowSec * 1000UL;
#if ZONE_PWM_ALIGN
  unsigned long elapsed = nowMs % windowMs;
#else
  unsigned long elapsed = nowMs - _windowStartMs;
  if (elapsed >= windowMs) return 0;
#endif
  unsigned long rem = (windowMs - elapsed) / 1000UL;
  return rem > 65534UL ? 65534 : (uint16_t)rem;
}

// ===== ZoneController =====
void ZoneController::begin(const ZoneConfig& cfg) {
  _cfg = cfg;
  _pid.begin(cfg.pidWindowSec);
}

void ZoneController::update(SystemState& state, const SensorHub& sensors, uint8_t zoneIdx, float dtSec,
                            ZoneClimate& zc) {
  float air   = sensors.getTemp(_cfg.airSensorIdx);
  float floor = sensors.getTemp(_cfg.floorSensorIdx);
  state.zoneAirTemp[zoneIdx]   = air;
  state.zoneFloorTemp[zoneIdx] = floor;

  bool airOk   = (_cfg.airSensorIdx   >= 0) && sensors.isSensorOk(_cfg.airSensorIdx);
  bool floorOk = (_cfg.floorSensorIdx >= 0) && sensors.isSensorOk(_cfg.floorSensorIdx);
  state.zoneAirSensorOk[zoneIdx]   = airOk;
  state.zoneFloorSensorOk[zoneIdx] = floorOk;

  uint8_t effMode;
  uint8_t reqMode = state.zoneModeRequested[zoneIdx] & ZONE_MODE_MASK;
  if (airOk && floorOk)   effMode = reqMode;
  else if (floorOk)       effMode = ZONE_MODE_FLOOR;
  else if (airOk)         effMode = ZONE_MODE_AIR;
  else                    effMode = reqMode;
  state.zoneEffectiveMode[zoneIdx] = effMode;

  // An unassigned slot may follow other zones. A failed floor limiter must
  // block both PID and the physical thermostat, including in air mode.
  const bool lostFloor = sensors.isAssigned(_cfg.floorSensorIdx) && !floorOk;
  const bool lostAll = !floorOk && !airOk && sensors.isAssigned(_cfg.airSensorIdx);
  state.zoneSensorBlocked[zoneIdx] = lostFloor || lostAll;
  if ((state.zoneModeRequested[zoneIdx] & ZONE_INACTIVE_BIT) || state.zoneSensorBlocked[zoneIdx]) {
    state.zoneFloorLimited[zoneIdx] = false;
    state.zoneControlTemp[zoneIdx] = NAN;
    _tRealFilt = NAN;
    state.zoneDutyRawPct[zoneIdx] = 0;
    state.zoneDutyPct[zoneIdx] = 0;
    state.zoneValveOn[zoneIdx] = false;
    _valve = false; _tFilt = NAN;
    state.zoneNextOnSec[zoneIdx] = 65535;
    zc.idle(state, zoneIdx);
    return;
  }

  float controlTemp;
  const bool floorLimitHit = floorOk && floor >= _cfg.floorSafetyMax;
  switch (effMode) {
    case ZONE_MODE_AIR:
      controlTemp = air;
      break;
    case ZONE_MODE_FLOOR:
      controlTemp = floor;
      break;
    case ZONE_MODE_COMBO:
    default:
      if (!isnan(air) && !isnan(floor)) {
        controlTemp = ZONE_COMBO_AIR_WEIGHT * air + ZONE_COMBO_FLOOR_WEIGHT * floor;
      } else if (!isnan(air)) {
        controlTemp = air;
      } else {
        controlTemp = floor;
      }
      break;
  }
  state.zoneControlTemp[zoneIdx] = controlTemp;

  // При паузе в нагреве продолжаем обновлять измерение для диагностики и обучения.
  if (!state.heatingEnabled || state.floorHeatingBlocked) {
    state.zoneFloorLimited[zoneIdx] = false;
    state.zoneDutyPct[zoneIdx] = 0;
    state.zoneValveOn[zoneIdx] = false;
    _valve = false; _tFilt = NAN;
    state.zoneNextOnSec[zoneIdx] = 65535;
    zc.idle(state, zoneIdx);
    return;
  }

  float setpoint = state.zoneEffectiveSetpoint[zoneIdx];
  // Термостат на входе платы не должен переоткрыть клапан при перегреве пола.
  state.zoneFloorLimited[zoneIdx] = floorLimitHit;

  // v6: упреждение. predTemp - температура, "какой она станет через
  // lookahead минут" (по измеренной скорости роста и по обученной модели
  // солнца/внутренних тепловыделений); ffPct - базовая скважность по погоде.
  // При climateMode==OFF predTemp==controlTemp и ffPct==0, т.е. ровно v5.
  ClimateOut co = zc.step(state, zoneIdx, controlTemp, setpoint, dtSec, millis());

  // ИЗМЕНЕНО: коэффициенты ПИД теперь берутся из state (runtime,
  // настраиваются из HA) вместо жёстких #define.
  // v6.4: сглаживаем вход ПИД (датчик с шагом 0.1 C "дребезжит" на границе округления)
#if ZONE_NOSENSOR_FOLLOW
  // v6.7: нет ни одного исправного датчика - повторяем среднюю мощность зон с датчиками
  if (isnan(controlTemp)) {
    float duty = floorLimitHit ? 0.0f : constrain(state.zoneFollowDutyPct, 0.0f, 100.0f);
    _tFilt = NAN;
    state.zoneDutyRawPct[zoneIdx] = duty;
    state.zoneDutyPct[zoneIdx] = duty;
    bool want = (duty > 0) && _pid.shouldBeOn(duty, millis());
    unsigned long nowM = millis();
    if (want != _valve && (!_switchedOnce || nowM - _lastSwitchMs >= (unsigned long)ZONE_MIN_SWITCH_SEC * 1000UL)) {
      _valve = want; _lastSwitchMs = nowM; _switchedOnce = true;
    }
    state.zoneValveOn[zoneIdx] = _valve;
    if (_valve || want)      state.zoneNextOnSec[zoneIdx] = 0;
    else if (duty > 0)       state.zoneNextOnSec[zoneIdx] = _pid.secToWindowEnd(nowM);
    else                     state.zoneNextOnSec[zoneIdx] = 65535;
    zc.publish(state, zoneIdx, co);
    return;
  }
#endif
  if (!isnan(controlTemp)) {   // v7.0: фактическая температура, сглаженная так же, как вход ПИД
    if (isnan(_tRealFilt)) _tRealFilt = controlTemp;
    else { float a = dtSec / (ZONE_PID_INPUT_TAU_SEC + dtSec); _tRealFilt += a * (controlTemp - _tRealFilt); }
  } else _tRealFilt = NAN;
  float tIn = co.predTemp;
  if (!isnan(tIn)) {
    if (isnan(_tFilt)) _tFilt = tIn;
    else { float a = dtSec / (ZONE_PID_INPUT_TAU_SEC + dtSec); _tFilt += a * (tIn - _tFilt); }
    tIn = _tFilt;
  } else _tFilt = NAN;
  float duty = _pid.compute(tIn, setpoint, dtSec,
                             state.pidKp, state.pidKi, state.pidKd, state.pidMinDutyPct, co.ffPct,
                             state.climateMode >= CLIMATE_MODE_PREDICT ? CLIMATE_TAPER_BAND_C : 0.0f,
                             DHW_COMP_MODE >= 1 && state.climateMode >= CLIMATE_MODE_PREDICT && state.dhwBlocked,
                             _tRealFilt);
  state.zoneDutyRawPct[zoneIdx] = duty;     // "на доступное время" - по нему учимся
  // v6.1: пока бойлер забирает часть времени, скважность считается от
  // ДОСТУПНОГО времени (медленное сглаживание -> без раскачки).
  if (DHW_COMP_MODE >= 2 && state.climateMode >= CLIMATE_MODE_PREDICT && duty > 0)
    duty = fminf(100.0f, duty * state.dhwComp);
  if (floorLimitHit) duty = 0;
  state.zoneDutyPct[zoneIdx] = duty;
  bool want = (duty > 0) && _pid.shouldBeOn(duty, millis());
  // v6.4: не чаще одного переключения реле зоны за ZONE_MIN_SWITCH_SEC (защита реле/клапана
  // от "дребезга"); выключение по лимиту пола/нулевой мощности из-за аварии - сразу.
  unsigned long nowM = millis();
  if (floorLimitHit) want = false;
  if (want != _valve) {
    if (floorLimitHit || !_switchedOnce || nowM - _lastSwitchMs >= (unsigned long)ZONE_MIN_SWITCH_SEC * 1000UL) {
      _valve = want; _lastSwitchMs = nowM; _switchedOnce = true;
    }
  }
  state.zoneValveOn[zoneIdx] = _valve;
  // v6.4: когда зона включится в следующий раз (для кооперативной уступки ГВС)
  if (_valve || want)      state.zoneNextOnSec[zoneIdx] = 0;
  else if (duty > 0)       state.zoneNextOnSec[zoneIdx] = _pid.secToWindowEnd(nowM);
  else                     state.zoneNextOnSec[zoneIdx] = 65535;
  zc.publish(state, zoneIdx, co);
}

// ===== SystemModeController =====
void SystemModeController::begin() {}

void SystemModeController::update(SystemState& state, unsigned long nowMs) {
  float setback = 0;
  state.floorHeatingBlocked = false;

  switch (state.systemMode) {
    case SYS_MODE_HOME:
      setback = 0;
      break;

    case SYS_MODE_AWAY:
      setback = AWAY_SETBACK_C;
      if (state.boilerMode != BOILER_MODE_STERILIZE) {
        state.boilerMode = BOILER_MODE_ECO;
      }
      break;

    case SYS_MODE_VACATION:
      setback = VACATION_SETBACK_C;
      state.recircMode = RECIRC_MODE_OFF;

      // v6.3: стерилизация теперь ведётся SterilizationController по расписанию
      // в ЛЮБОМ режиме (раньше она была только здесь и не работала в режиме "Дом").
      state.boilerMode = BOILER_MODE_ECO;
      break;

    case SYS_MODE_SUMMER:
      state.floorHeatingBlocked = true;
      break;
  }

  for (uint8_t i = 0; i < ZONE_COUNT; i++) {
    state.zoneEffectiveSetpoint[i] = state.zoneSetpoint[i] - setback;
  }
}

// ===== BoilerController =====
void BoilerController::begin() {
  _lastOnMs = _lastOffMs = 0;
  _heating = _everOn = _everOff = false;
}

void BoilerController::update(SystemState& state, const SensorHub& sensors, float dtSec) {
  (void)dtSec;
  float t = sensors.getTemp(BOILER_SENSOR_IDX);
  state.boilerTemp = t;

  if (!isfinite(t)) {
    if (sensors.isAssigned(BOILER_SENSOR_IDX)) state.faultBits |= FAULT_BIT_BOILER_SENSOR;
    else state.faultBits &= ~FAULT_BIT_BOILER_SENSOR;
    if (_heating) {
      _lastOffMs = millis();
      _everOff = true;
    }
    _heating = false;
    state.boilerHeating = false;
    state.boilerPriority = false;
    return;
  }
  state.faultBits &= ~FAULT_BIT_BOILER_SENSOR;

  float sp, hyst;
  // v6.3: идущая по расписанию/кнопке стерилизация важнее выбранного режима
  const uint8_t effMode = state.sterilizationActive ? BOILER_MODE_STERILIZE : state.boilerMode;
  switch (effMode) {
    case BOILER_MODE_STERILIZE:
      sp   = BOILER_STERILIZE_TEMP_C;
      hyst = 2.0f;
      break;
    case BOILER_MODE_ECO:
      sp   = BOILER_ECO_TEMP_C;
      hyst = BOILER_ECO_HYSTERESIS_C;
      break;
    case BOILER_MODE_NORMAL:
    default:
      sp   = state.boilerSetpoint;
      hyst = state.boilerHysteresis;
      break;
  }

  unsigned long now = millis();
  bool wantOn = _heating;

  // v6.2: ограничитель ГВС - принудительная уступка контура отоплению.
  // Нагрев бойлера в это время не разрешается (снимаем и блокируем включение).
  if (state.dhwYield && effMode != BOILER_MODE_STERILIZE) {
    if (!DHW_COOP_MODE) {
      wantOn = false;
    } else {
      // v6.4: кооперативная уступка - греем бойлер только в паузах отопления.
      // Порядок переключения контура (снять запрос котла -> выбег насоса -> клапан ->
      // насос -> запрос) обеспечивают Pump/Valve/Demand-контроллеры по событиям.
      uint16_t gap = 65535;
      for (uint8_t z = 0; z < ZONE_COUNT; z++) {
        if (state.faultBits & (FAULT_BIT_ZONE_BASE << z)) continue;   // подозрительные зоны не считаем (как в anyZoneOpen)
        if (state.zoneNextOnSec[z] < gap) gap = state.zoneNextOnSec[z];
      }
      if (_heating) {
        if (gap < DHW_COOP_STOP_LEAD_SEC) wantOn = false;           // зона скоро включится - возвращаем контур (мин. время работы не держит)
        else if (t >= sp && (!_everOn || now - _lastOnMs >= (unsigned long)BOILER_MIN_ON_SEC * 1000UL)) wantOn = false;
      } else if (gap >= DHW_COOP_MIN_GAP_SEC && t <= sp - hyst &&
                 (!_everOff || now - _lastOffMs >= (unsigned long)BOILER_MIN_OFF_SEC * 1000UL)) {
        wantOn = true;
      }
    }
  } else if (!_heating && t <= sp - hyst) {
    if (!_everOff || now - _lastOffMs >= (unsigned long)BOILER_MIN_OFF_SEC * 1000UL)
      wantOn = true;
  } else if (_heating && t >= sp) {
    if (!_everOn || now - _lastOnMs >= (unsigned long)BOILER_MIN_ON_SEC * 1000UL)
      wantOn = false;
  }

  if (wantOn != _heating) {
    _heating = wantOn;
    if (_heating) { _lastOnMs = now;  _everOn  = true; }
    else          { _lastOffMs = now; _everOff = true; }
  }

  state.boilerHeating  = _heating;
  state.boilerPriority = _heating;
}

// ===== Valve3Way =====
void Valve3Way::begin() {
  _phase = IDLE;
  _knownPosition = -1;
  _driveAccepted = false;
}

void Valve3Way::update(SystemState& state, IoBoard& io, bool boilerPriority, unsigned long nowMs, bool boilerOff) {
  const int8_t target = boilerPriority ? 1 : 0;
  const bool single = OUT.valveMode() == OUT_VALVE_SINGLE;
  if (!io.isLinkHealthy()) {
    // v7.7.6: кратковременный сбой шины НЕ сбрасывает ход клапана (позицию и фазу
    // сохраняем, ход перезапустится по выздоровлении) - иначе на занятой шине
    // клапан не завершает 6-секундный ход никогда и насосы/котёл молчат вечно.
    // Полный сброс - только если связи нет давно (прошивка платы могла рестартовать).
    state.valve3wPosition = 2;
    if (millis() - io.lastOkMs() > 2000UL) {
      Serial.println(F("[VALVE] связь с платой потеряна >2 с - состояние клапана сброшено"));
      begin();
    } else {
      _driveAccepted = false;   // перезапустить таймер хода после восстановления
    }
    return;
  }

  if (_phase == IDLE) {
    if (_knownPosition == target) {
      const bool idleOpen = single && target == 1;
      if (io.outputApplied(CH_VALVE3W_OPEN, idleOpen) && io.outputApplied(CH_VALVE3W_CLOSE, false)) {
        state.valve3wPosition = target;
        return;
      }
      _knownPosition = -1;
    }

    state.valve3wPosition = _knownPosition < 0 ? 2 : _knownPosition;
    // Keep the old flow path during pump overrun and wait for the output commands.
    if (!boilerOff || state.boilerDemandOn || !io.outputApplied(CH_BOILER_DEMAND, false) ||
        state.pumpFloorOn || state.pumpBoilerOn ||
        !io.outputApplied(CH_PUMP_FLOOR, false) || !io.outputApplied(CH_PUMP_BOILER, false))
      return;

    _phase = target == 1 ? MOVING_TO_DHW : MOVING_TO_HEATING;
    _driveAccepted = false;
  }

  state.valve3wPosition = 2;
  const bool toDhw = _phase == MOVING_TO_DHW;
  const bool driveStillApplied = io.outputApplied(CH_VALVE3W_OPEN, toDhw) &&
                                 io.outputApplied(CH_VALVE3W_CLOSE, !single && !toDhw);
  if (!driveStillApplied) _driveAccepted = false;
  const bool elapsed = _driveAccepted &&
    nowMs - _moveStartMs >= VALVE3W_TRAVEL_TIME_MS + VALVE3W_OVERRUN_MS;
  if (!elapsed) {
    const bool applied = single || toDhw
      ? io.setOutput(CH_VALVE3W_CLOSE, false) && io.setOutput(CH_VALVE3W_OPEN, toDhw)
      : io.setOutput(CH_VALVE3W_OPEN, false) && io.setOutput(CH_VALVE3W_CLOSE, true);
    if (!applied) {
      _driveAccepted = false;
      return;
    }
    if (!_driveAccepted) {
      _moveStartMs = millis();
      _driveAccepted = true;
    }
    return;
  }

  if (!io.setOutput(CH_VALVE3W_OPEN, single && toDhw) ||
      !io.setOutput(CH_VALVE3W_CLOSE, false)) {
    _driveAccepted = false;
    return;
  }
  _knownPosition = toDhw ? 1 : 0;
  state.valve3wPosition = _knownPosition;
  _phase = IDLE;
}

void applyHeatingOutputs(SystemState& state, IoBoard& io, OtLink* ot) {
  const bool onFloor = state.valve3wPosition == 0;
  const bool onTank = state.valve3wPosition == 1;
  const bool floorPump = onFloor && state.pumpFloorOn;
  const bool tankPump = onTank && state.pumpBoilerOn;
  const auto demandReady = [&]() {
    // Насос, через который идёт нагрев, должен быть назначен на выход платы
    // (0 = не подключён) и подтверждён платой - при любом способе связи с
    // котлом, иначе котёл греет «в никуда».
    return state.boilerDemandOn && OUT.ch(onTank ? CH_PUMP_BOILER : CH_PUMP_FLOOR) &&
      ((floorPump && io.outputApplied(CH_PUMP_FLOOR, true) &&
        io.outputApplied(CH_PUMP_BOILER, false)) ||
       (tankPump && io.outputApplied(CH_PUMP_BOILER, true) &&
        io.outputApplied(CH_PUMP_FLOOR, false)));
  };

  // Keep the existing flow path if we cannot confirm that heat was disabled.
  const bool flowReady = demandReady();
  bool ok = flowReady || io.setOutput(CH_BOILER_DEMAND, false);
  if (ot && !flowReady) ok &= ot->update(false, millis());
  if (ok) {
    for (uint8_t i = 0; i < ZONE_COUNT; i++)
      ok &= io.setOutput(ZONES[i].relayChannel, state.zoneValveOn[i]);
    ok &= io.setOutput(CH_PUMP_FLOOR, floorPump);
    ok &= io.setOutput(CH_PUMP_BOILER, tankPump);
    if (ok && demandReady()) ok = io.setOutput(CH_BOILER_DEMAND, true);
  }
  ok &= io.setOutput(CH_PUMP_RECIRC, state.pumpRecircOn);
  io.pollOutputs();
  // A poll can invalidate a pump or the demand relay after the initial check.
  bool heatReady = ok && demandReady() && io.outputApplied(CH_BOILER_DEMAND, true);
  if (ot && (flowReady || heatReady)) {
    if (!ot->update(heatReady, millis())) {
      ok = false;
      heatReady = false;
    }
  }
  if (!heatReady && !io.outputApplied(CH_BOILER_DEMAND, false))
    ok &= io.setOutput(CH_BOILER_DEMAND, false);

  state.boilerDemandApplied = heatReady;

  if (!ok || !io.isLinkHealthy()) state.faultBits |= FAULT_BIT_IO_BOARD_COMM;
  else state.faultBits &= ~FAULT_BIT_IO_BOARD_COMM;
}

// ===== PumpController =====
void PumpController::begin() {
  _everFloorPumpJustified = false;
  _lastFloorPumpJustifiedMs = 0;
  _everPriorityCleared = false;
  _boilerPriorityClearedAtMs = 0;
  _boilerPriorityPrev = false;
  _everBoilerHeatingOn = false;
  _lastBoilerHeatingOnMs = 0;
}

void PumpController::update(SystemState& state, bool anyTrustedZoneOpen, unsigned long nowMs) {
  // Отслеживаем "boilerHeating сейчас или недавно было true" - нужно
  // для отсчёта задержки выключения насоса, НЕЗАВИСИМО от клапана.
  if (state.boilerHeating) {
    _lastBoilerHeatingOnMs = nowMs;
    _everBoilerHeatingOn = true;
  }
  bool boilerHeatingRecently = state.boilerHeating ||
    (_everBoilerHeatingOn &&
     (nowMs - _lastBoilerHeatingOnMs) < (unsigned long)BOILER_PUMP_OFF_DELAY_SEC * 1000UL);

  // ИЗМЕНЕНО: насос бойлера включаем ТОЛЬКО когда клапан подтверждённо
  // стоит на ГВС (valve3wPosition == 1) - раньше он включался сразу по
  // появлению запроса на нагрев, пока клапан ещё стоял на отоплении или
  // только начинал ехать, и гонял воду не в тот контур/впустую. Задержка
  // выключения (BOILER_PUMP_OFF_DELAY_SEC) по-прежнему действует, пока
  // клапан ещё на ГВС - он и не успеет уехать раньше, так как сам ждёт
  // выключения именно этого насоса (см. Valve3Way).
  bool wantBoilerPump = boilerHeatingRecently && (state.valve3wPosition == 1);
  state.pumpBoilerOn = wantBoilerPump;

  if (_boilerPriorityPrev && !state.boilerPriority) {
    _boilerPriorityClearedAtMs = nowMs;
    _everPriorityCleared = true;
  }
  _boilerPriorityPrev = state.boilerPriority;

  bool priorityCooldown = _everPriorityCleared &&
    (nowMs - _boilerPriorityClearedAtMs) < (unsigned long)BOILER_PRIORITY_RELEASE_SEC * 1000UL;

  // ИЗМЕНЕНО: раньше приоритет бойлера гасил насос пола МГНОВЕННО (см.
  // старый отдельный "if (state.boilerPriority ...) wantFloorPump =
  // false;" ниже по коду) - это было неверно: появление запроса на
  // нагрев бойлера должно приводить к ТОЙ ЖЕ задержке выключения насоса,
  // что и обычное закрытие зоны, а не к мгновенному обрыву. Поэтому
  // теперь "оправданность" насоса пола учитывает сразу оба условия
  // (открыта зона И бойлер не забрал приоритет), и таймер задержки
  // считается от последнего момента, когда ОБА условия были верны -
  // пропадание любого из них по отдельности запускает один и тот же
  // отсчёт FLOOR_PUMP_OFF_DELAY_SEC, а не разное поведение для разных причин.
  bool floorPumpJustified = anyTrustedZoneOpen && !state.boilerPriority && !priorityCooldown;
  if (floorPumpJustified) {
    _lastFloorPumpJustifiedMs = nowMs;
    _everFloorPumpJustified = true;
  }

  bool wantFloorPump = _everFloorPumpJustified &&
    (nowMs - _lastFloorPumpJustifiedMs) < (unsigned long)FLOOR_PUMP_OFF_DELAY_SEC * 1000UL;

  // Летний режим (floorHeatingBlocked) - единственное, что по-прежнему
  // гасит насос МГНОВЕННО: это жёсткая системная блокировка, а не
  // обычный переход между режимами теплоснабжения.
  if (state.floorHeatingBlocked) wantFloorPump = false;

  // ИСПРАВЛЕНО: симметрично насосу бойлера - насос пола разрешён ТОЛЬКО
  // когда клапан подтверждённо стоит на отоплении (valve3wPosition == 0).
  // Раньше он стартовал сразу при открытии зоны, пока клапан ещё был на
  // ГВС или в движении (2). Дедлока нет: клапан едет на отопление, ожидая
  // лишь остановки насоса бойлера, а не насоса пола. Задержка выключения
  // не затронута: клапан уходит с отопления только после !pumpFloorOn.
  if (state.valve3wPosition != 0) wantFloorPump = false;

  state.pumpFloorOn = wantFloorPump;
}

// ===== RecircScheduler =====
void RecircScheduler::begin() { _cycleStartMs = millis(); }

void RecircScheduler::update(SystemState& state, int currentMinuteOfDay, unsigned long nowMs) {
  if (state.recircMode == RECIRC_MODE_OFF) {
    state.pumpRecircOn = false;
    return;
  }

  if (state.recircMode == RECIRC_MODE_ALWAYS) {
    state.pumpRecircOn = true;
    return;
  }

  bool inSchedule = true;
  if (state.recircMode == RECIRC_MODE_SCHEDULE ||
      state.recircMode == RECIRC_MODE_BOTH) {
    if (currentMinuteOfDay >= 0) {
      if (state.recircScheduleStartMin <= state.recircScheduleStopMin) {
        inSchedule = (currentMinuteOfDay >= state.recircScheduleStartMin &&
                      currentMinuteOfDay <  state.recircScheduleStopMin);
      } else {
        inSchedule = (currentMinuteOfDay >= state.recircScheduleStartMin ||
                      currentMinuteOfDay <  state.recircScheduleStopMin);
      }
    } else {
      if (state.recircMode == RECIRC_MODE_SCHEDULE) {
        state.pumpRecircOn = false;
        return;
      }
      inSchedule = true;
    }
  }

  if (state.recircMode == RECIRC_MODE_SCHEDULE) {
    state.pumpRecircOn = inSchedule;
    return;
  }

  if (!inSchedule) {
    state.pumpRecircOn = false;
    return;
  }

  unsigned long periodMs = (unsigned long)state.recircPulsePeriodMin * 60000UL;
  unsigned long onMs     = (unsigned long)state.recircPulseOnSec    * 1000UL;
  if (periodMs == 0) periodMs = 1;
  unsigned long elapsed = nowMs - _cycleStartMs;
  if (elapsed >= periodMs) { _cycleStartMs = nowMs; elapsed = 0; }
  state.pumpRecircOn = elapsed < onMs;
}

// ===== BoilerDemandController =====
void BoilerDemandController::begin() {
  _lastState = _everChanged = false;
  _lastChangeMs = 0;
}

void BoilerDemandController::update(SystemState& state, bool anyTrustedZoneOpen, unsigned long nowMs) {
  // ИЗМЕНЕНО: правило теперь зависит от того, где стоит клапан.
  bool want;
  if (state.valve3wPosition == 0) {
    // Клапан на отоплении: тепло нужно, пока открыта хоть одна зона И
    // бойлер ещё не просит зарядку. Как только бойлер запросил нагрев -
    // снимаем запрос немедленно, даже если зона ещё открыта - это сигнал
    // системе начинать переход на ГВС (см. Valve3Way/PumpController).
    want = anyTrustedZoneOpen && !state.boilerHeating;
    // Запреты отопления («Отопление выкл.», «Лето») действуют только на
    // ветку отопления пола.
    want = want && state.heatingEnabled && !state.floorHeatingBlocked;
  } else if (state.valve3wPosition == 1) {
    // Клапан на ГВС: тепло нужно ровно пока бойлер активно просит
    // зарядку. Пропал запрос - снимаем немедленно. Запрет отопления пола
    // («Лето») зарядку бака не останавливает - иначе летом не греется
    // ни бойлер, ни стерилизация.
    want = state.boilerHeating;
  } else {
    // Клапан в движении (2) - позиция не подтверждена. Запроса нет: к
    // этому моменту он уже был снят по правилам выше (клапан начинает
    // ехать только ПОСЛЕ остановки соответствующего насоса, а насос
    // останавливается уже после того, как want стал false).
    want = false;
  }

  if (want != _lastState) {
    // Do not hold a heat request after losing its path or sensor. Limit restarts.
    if (!want || !_everChanged ||
        nowMs - _lastChangeMs >= (unsigned long)BOILER_DEMAND_MIN_CYCLE_SEC * 1000UL) {
      _lastState = want;
      _lastChangeMs = nowMs;
      _everChanged = true;
    }
  }
  state.boilerDemandOn = _lastState;
}

// ===== Diagnostics =====
void Diagnostics::begin() {
  for (auto& t : _zoneTrack) t = ZoneTrack{};
  _pumpTracking = false;
  _trackedPump = -1;
}

void Diagnostics::update(SystemState& state, unsigned long nowMs) {
  if (!state.diagnosticsEnabled) {
    for (uint8_t i = 0; i < ZONE_COUNT; i++)
      state.faultBits &= ~(FAULT_BIT_ZONE_BASE << i);
    state.faultBits &= ~(FAULT_BIT_PUMP_FLOOR | FAULT_BIT_PUMP_BOILER);
    for (auto& t : _zoneTrack) t.tracking = false;
    _pumpTracking = false;
    return;
  }

  for (uint8_t i = 0; i < ZONE_COUNT; i++) {
    // Сравниваем ту же температуру, что и регулятор, включая смешанный режим.
    const float ctrlTemp = state.zoneControlTemp[i];
    uint32_t bit = FAULT_BIT_ZONE_BASE << i;

    if (!state.zoneValveOn[i] || isnan(ctrlTemp)) {
      _zoneTrack[i].tracking = false;
      if (!state.zoneValveOn[i]) state.faultBits &= ~bit;
      continue;
    }
    if (!_zoneTrack[i].tracking || _zoneTrack[i].mode != state.zoneEffectiveMode[i]) {
      _zoneTrack[i].mode = state.zoneEffectiveMode[i];
      state.faultBits &= ~bit;
      _zoneTrack[i].tracking = true;
      _zoneTrack[i].startMs  = nowMs;
      _zoneTrack[i].startTemp = ctrlTemp;
      continue;
    }
    if (nowMs - _zoneTrack[i].startMs >=
        (unsigned long)ZONE_FAULT_CHECK_WINDOW_SEC * 1000UL) {
      float delta = ctrlTemp - _zoneTrack[i].startTemp;
      if (delta <= -ZONE_FAULT_DROP_C) state.faultBits |= bit;
      else                             state.faultBits &= ~bit;
      _zoneTrack[i].startMs   = nowMs;
      _zoneTrack[i].startTemp = ctrlTemp;
    }
  }

  if (isnan(state.supplyTemp) || isnan(state.returnTemp)) {
    state.faultBits |= FAULT_BIT_SUPPLY_RETURN_SENSOR;
    state.faultBits &= ~(FAULT_BIT_PUMP_FLOOR | FAULT_BIT_PUMP_BOILER);
    _pumpTracking = false;
    return;
  }
  state.faultBits &= ~FAULT_BIT_SUPPLY_RETURN_SENSOR;

  int8_t activePump = -1;
  if (state.pumpFloorOn && !state.pumpBoilerOn)      activePump = 0;
  else if (state.pumpBoilerOn && !state.pumpFloorOn) activePump = 1;

  if (activePump < 0) {
    _pumpTracking = false;
    state.faultBits &= ~(FAULT_BIT_PUMP_FLOOR | FAULT_BIT_PUMP_BOILER);
    return;
  }
  if (!_pumpTracking || _trackedPump != activePump) {
    _pumpTracking = true;
    _trackedPump = activePump;
    _pumpTrackStartMs = nowMs;
    state.faultBits &= ~(FAULT_BIT_PUMP_FLOOR | FAULT_BIT_PUMP_BOILER);
    return;
  }
  if (nowMs - _pumpTrackStartMs >=
      (unsigned long)PUMP_FLOW_CHECK_DELAY_SEC * 1000UL) {
    float diff = state.supplyTemp - state.returnTemp;
    uint32_t bit = (activePump == 0) ? FAULT_BIT_PUMP_FLOOR
                                     : FAULT_BIT_PUMP_BOILER;
    if (diff < PUMP_FLOW_TOLERANCE_C) state.faultBits |= bit;
    else                              state.faultBits &= ~bit;
  }
}
