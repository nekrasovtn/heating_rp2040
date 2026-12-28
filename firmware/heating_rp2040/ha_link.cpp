#include "ha_link.h"

HaLink::HaLink(HeatingBus& modbus) : _modbus(modbus) {}

int16_t HaLink::tempToReg(float t) {
  if (isnan(t)) return TEMP_NAN_CODE;
  long v = lround(t * 10.0f);
  v = constrain(v, -3000L, 3000L);
  return (int16_t)v;
}

float HaLink::regToTemp(int16_t r) {
  if (r == TEMP_NAN_CODE) return NAN;
  return r / 10.0f;
}

bool HaLink::pullSetpoints(SystemState& state) {
  uint16_t buf[REG_SET_COUNT];
  uint8_t err = _modbus.readHoldingRegisters(
      ESP32_HA_ADDR, REG_SET_ZONE_BASE, buf, REG_SET_COUNT);
  if (err != 0) { _failCount++; return false; }
  _failCount = 0;
  _lastOkMs = millis();

  // НОВОЕ: пока ESP не подтвердил, что подтянул к себе реальные настройки
  // после своей (пере)загрузки - полностью игнорируем этот блок. RP2040
  // продолжает работать по тому, что уже загружено из своей EEPROM (см.
  // settings_store.h). Это и есть фикс "настройки не сохраняются после
  // отключения питания": раньше "заводские" значения свежезагруженного
  // ESP тут же перетирали реальные настройки на каждом опросе.
  state.espSynced = buf[REG_SET_ESP_SYNCED] != 0;
  if (!state.espSynced) return true;

  for (uint8_t i = 0; i < ZONE_COUNT; i++) {
    float t = regToTemp((int16_t)buf[REG_SET_ZONE_BASE + i]);
    if (!isnan(t)) state.zoneSetpoint[i] = t;
  }

  float boilerSp = regToTemp((int16_t)buf[REG_SET_BOILER]);
  if (!isnan(boilerSp)) state.boilerSetpoint = boilerSp;

  float hyst = regToTemp((int16_t)buf[REG_SET_BOILER_HYSTERESIS]);
  if (!isnan(hyst) && hyst >= 0.5f && hyst <= 10.0f) {
    state.boilerHysteresis = hyst;
  }

  state.recircMode             = (uint8_t)buf[REG_SET_RECIRC_MODE];
  state.recircPulseOnSec       = buf[REG_SET_RECIRC_ON_SEC];
  state.recircPulsePeriodMin   = buf[REG_SET_RECIRC_PERIOD_MIN];
  state.recircScheduleStartMin = buf[REG_SET_RECIRC_SCHED_START];
  state.recircScheduleStopMin  = buf[REG_SET_RECIRC_SCHED_STOP];
  state.heatingEnabled         = buf[REG_SET_HEATING_ENABLE] != 0;
  state.systemMode             = (uint8_t)buf[REG_SET_SYSTEM_MODE];
  state.diagnosticsEnabled     = buf[REG_SET_DIAGNOSTICS_EN] != 0;

  uint8_t mode = (uint8_t)buf[REG_SET_BOILER_MODE];
  if (mode <= BOILER_MODE_ECO && state.systemMode == SYS_MODE_HOME) {
    state.boilerMode = mode;
  }

  for (uint8_t i = 0; i < ZONE_COUNT; i++) {
    uint16_t zm = buf[REG_SET_ZONE_MODE_BASE + i];
    if ((zm & ZONE_MODE_MASK) <= ZONE_MODE_COMBO && (zm & ~(uint16_t)(ZONE_MODE_MASK | ZONE_INACTIVE_BIT)) == 0)
      state.zoneModeRequested[i] = (uint8_t)zm;   // v6.8: + бит неактивной зоны
  }

  // v6.7: минуту не пишем напрямую - её ведут часы RP (HaLink::tick), здесь только синхронизация
  uint16_t curMin = buf[REG_SET_CURRENT_MINUTE];
  if (curMin <= 1439) { state.timeRxMin = (int16_t)curMin; state.timeRxMs = millis(); }

  // НОВОЕ: ПИД зон (runtime-настраиваемый из HA)
  float kp = (int16_t)buf[REG_SET_PID_KP] / 100.0f;
  if (kp >= 0.0f && kp <= 200.0f) state.pidKp = kp;
  float ki = (int16_t)buf[REG_SET_PID_KI] / 1000.0f;
  if (ki >= 0.0f && ki <= 5.0f) state.pidKi = ki;
  float kd = (int16_t)buf[REG_SET_PID_KD] / 100.0f;
  if (kd >= 0.0f && kd <= 200.0f) state.pidKd = kd;
  float minDuty = buf[REG_SET_PID_MIN_DUTY] / 10.0f;
  if (minDuty >= 0.0f && minDuty <= 100.0f) state.pidMinDutyPct = minDuty;

  // НОВОЕ: косвенный счётчик энергии
  uint16_t powerLevel = buf[REG_SET_BOILER_POWER_LEVEL];
  if (powerLevel <= 2) state.boilerPowerLevel = (uint8_t)powerLevel;
  float price = buf[REG_SET_ENERGY_PRICE] / 100.0f;
  if (price >= 0.0f && price <= 1000.0f) state.energyPriceRub = price;
  state.energyResetCounterEcho = buf[REG_SET_ENERGY_RESET_CTR];

  // НОВОЕ: команда назначения датчика. Сюда доходим только после проверки
  // REG_SET_ESP_SYNCED выше, поэтому sensCmdFresh=true означает "значение
  // реально от синхронизированного ESP" (иначе RP принял бы устаревший
  // счётчик за базу отсчёта).
  state.sensCmdSeq    = buf[REG_SET_SENS_CMD_SEQ];
  state.sensCmdAction = buf[REG_SET_SENS_CMD_ACTION];
  state.sensCmdSlot   = buf[REG_SET_SENS_CMD_SLOT];
  for (uint8_t k = 0; k < 4; k++) {
    uint16_t w = buf[REG_SET_SENS_CMD_ADDR + k];
    state.sensCmdAddr[2 * k]     = (uint8_t)(w >> 8);
    state.sensCmdAddr[2 * k + 1] = (uint8_t)(w & 0xFF);
  }
  state.sensCmdFresh = true;

  return true;
}

bool HaLink::pushStatus(const SystemState& state, const SensorHub& sensors) {
  uint16_t buf[REG_STAT_COUNT];
  memset(buf, 0, sizeof(buf));
  auto O = [](uint16_t reg) { return reg - REG_STAT_ZONE_AIR_BASE; };

  // Only the display channels bridge a short gap. The validity mask,
  // control temperature, faults and relay commands below remain strict.
  for (uint8_t i = 0; i < ZONE_COUNT; i++) {
    buf[O(REG_STAT_ZONE_AIR_BASE)   + i] = (uint16_t)tempToReg(sensors.displayTemp(ZONES[i].airSensorIdx));
    buf[O(REG_STAT_ZONE_FLOOR_BASE) + i] = (uint16_t)tempToReg(sensors.displayTemp(ZONES[i].floorSensorIdx));
  }
  buf[O(REG_STAT_BOILER_TEMP)] = (uint16_t)tempToReg(sensors.displayTemp(BOILER_SENSOR_IDX));
  buf[O(REG_STAT_SUPPLY_TEMP)] = (uint16_t)tempToReg(sensors.displayTemp(SUPPLY_SENSOR_IDX));
  buf[O(REG_STAT_RETURN_TEMP)] = (uint16_t)tempToReg(sensors.displayTemp(RETURN_SENSOR_IDX));

  uint16_t valveMask = 0;
  for (uint8_t i = 0; i < ZONE_COUNT; i++)
    if (state.zoneValveOn[i]) valveMask |= (1u << i);
  buf[O(REG_STAT_ZONE_VALVE_MASK)] = valveMask;

  uint16_t pumpMask = 0;
  if (state.pumpFloorOn)  pumpMask |= (1u << 0);
  if (state.pumpBoilerOn) pumpMask |= (1u << 1);
  if (state.pumpRecircOn) pumpMask |= (1u << 2);
  buf[O(REG_STAT_PUMP_MASK)] = pumpMask;

  buf[O(REG_STAT_VALVE3W_POS)] = state.valve3wPosition;

  uint16_t boilerFlags = 0;
  if (state.boilerPriority) boilerFlags |= (1u << 0);
  if (state.boilerHeating)  boilerFlags |= (1u << 1);
  if (state.boilerDemandOn) boilerFlags |= (1u << 2);
  buf[O(REG_STAT_BOILER_FLAGS)] = boilerFlags;

  buf[O(REG_STAT_FAULT_LOW)]   = (uint16_t)(state.faultBits & 0xFFFF);
  buf[O(REG_STAT_FAULT_HIGH)]  = (uint16_t)((state.faultBits >> 16) & 0xFFFF);
  buf[O(REG_STAT_UPTIME_LOW)]  = (uint16_t)(state.uptimeSec & 0xFFFF);
  buf[O(REG_STAT_UPTIME_HIGH)] = (uint16_t)((state.uptimeSec >> 16) & 0xFFFF);

  for (uint8_t i = 0; i < ZONE_COUNT; i++)
    buf[O(REG_STAT_ZONE_CTRL_BASE) + i] = (uint16_t)tempToReg(state.zoneControlTemp[i]);

  uint16_t modePacked = 0;
  for (uint8_t i = 0; i < ZONE_COUNT; i++)
    modePacked |= (uint16_t)(state.zoneEffectiveMode[i] & 0x3) << (2 * i);
  buf[O(REG_STAT_ZONE_MODE_PACKED)] = modePacked;

  uint16_t airOkMask = 0, floorOkMask = 0;
  for (uint8_t i = 0; i < ZONE_COUNT; i++) {
    if (state.zoneAirSensorOk[i])   airOkMask   |= (1u << i);
    if (state.zoneFloorSensorOk[i]) floorOkMask |= (1u << i);
  }
  buf[O(REG_STAT_ZONE_SENSOR_MASK)] = (uint16_t)((floorOkMask << 8) | airOkMask);

  // НОВОЕ: скважность ПИД по зонам (%*10) - "на сколько процентов сейчас греет"
  for (uint8_t i = 0; i < ZONE_COUNT; i++) {
    long v = lround(state.zoneDutyPct[i] * 10.0f);
    buf[O(REG_STAT_ZONE_DUTY_BASE) + i] = (uint16_t)constrain(v, 0L, 1000L);
  }

  // НОВОЕ: эхо реально применённых настроек - см. пояснение в ha_link.h.
  for (uint8_t i = 0; i < ZONE_COUNT; i++)
    buf[O(REG_STAT_SET_ZONE_BASE) + i] = (uint16_t)tempToReg(state.zoneSetpoint[i]);
  buf[O(REG_STAT_SET_BOILER)]             = (uint16_t)tempToReg(state.boilerSetpoint);
  buf[O(REG_STAT_SET_BOILER_HYST)]        = (uint16_t)tempToReg(state.boilerHysteresis);
  buf[O(REG_STAT_SET_RECIRC_MODE)]        = state.recircMode;
  buf[O(REG_STAT_SET_RECIRC_ON_SEC)]      = state.recircPulseOnSec;
  buf[O(REG_STAT_SET_RECIRC_PERIOD_MIN)]  = state.recircPulsePeriodMin;
  buf[O(REG_STAT_SET_RECIRC_SCHED_START)] = state.recircScheduleStartMin;
  buf[O(REG_STAT_SET_RECIRC_SCHED_STOP)]  = state.recircScheduleStopMin;
  buf[O(REG_STAT_SET_HEATING_ENABLE)]     = state.heatingEnabled ? 1 : 0;
  buf[O(REG_STAT_SET_SYSTEM_MODE)]        = state.systemMode;
  buf[O(REG_STAT_SET_DIAGNOSTICS_EN)]     = state.diagnosticsEnabled ? 1 : 0;
  buf[O(REG_STAT_SET_BOILER_MODE)]        = state.boilerMode;
  for (uint8_t i = 0; i < ZONE_COUNT; i++)
    buf[O(REG_STAT_SET_ZONE_MODE_BASE) + i] = state.zoneModeRequested[i];
  buf[O(REG_STAT_SET_PID_KP)]       = (uint16_t)lround(state.pidKp * 100.0f);
  buf[O(REG_STAT_SET_PID_KI)]       = (uint16_t)lround(state.pidKi * 1000.0f);
  buf[O(REG_STAT_SET_PID_KD)]       = (uint16_t)lround(state.pidKd * 100.0f);
  buf[O(REG_STAT_SET_PID_MIN_DUTY)] = (uint16_t)lround(state.pidMinDutyPct * 10.0f);

  // НОВОЕ: эхо настроек счётчика энергии + сами накопленные значения
  buf[O(REG_STAT_SET_BOILER_POWER_LEVEL)] = state.boilerPowerLevel;
  buf[O(REG_STAT_SET_ENERGY_PRICE)]       = (uint16_t)lround(state.energyPriceRub * 100.0f);

  uint32_t heatingKwhX10 = (uint32_t)lround(state.energyHeatingKwh * 10.0f);
  buf[O(REG_STAT_ENERGY_HEATING_KWH_LOW)]  = (uint16_t)(heatingKwhX10 & 0xFFFF);
  buf[O(REG_STAT_ENERGY_HEATING_KWH_HIGH)] = (uint16_t)((heatingKwhX10 >> 16) & 0xFFFF);

  uint32_t dhwKwhX10 = (uint32_t)lround(state.energyDhwKwh * 10.0f);
  buf[O(REG_STAT_ENERGY_DHW_KWH_LOW)]  = (uint16_t)(dhwKwhX10 & 0xFFFF);
  buf[O(REG_STAT_ENERGY_DHW_KWH_HIGH)] = (uint16_t)((dhwKwhX10 >> 16) & 0xFFFF);

  uint8_t err = _modbus.writeMultipleHoldingRegisters(
      ESP32_HA_ADDR, REG_STAT_ZONE_AIR_BASE, buf, REG_STAT_COUNT);
  if (err != 0) { _failCount++; return false; }
  _failCount = 0;
  _lastOkMs = millis();
  return true;
}

void HaLink::pushSensorHealth(const SensorHub& sensors, uint32_t now) {
  // Legacy gateways get one probe per minute. Neither transaction may
  // put normal setpoint/relay exchanges into a communication backoff.
  if (_healthSentMs && uint32_t(now - _healthSentMs) < (_healthSupported ? 5000UL : 60000UL)) return;
  _healthSentMs = now;
  uint16_t cap = 0;
  _healthSupported = !_modbus.readAuxHolding(ESP32_HA_ADDR, REG_SENSOR_HEALTH_CAP, cap)
                     && cap == SENSOR_HEALTH_MAGIC;
  if (!_healthSupported) return;

  static_assert(SENSOR_COUNT == 18 && SENSOR_HEALTH_WORDS * SENSOR_COUNT <= 123, "Modbus health layout");
  uint16_t buf[SENSOR_COUNT * SENSOR_HEALTH_WORDS];
  for (uint8_t i = 0; i < SENSOR_COUNT; ++i) {
    auto* out = buf + i * SENSOR_HEALTH_WORDS;
    const auto& s = sensors.stats(i);
    out[0] = (uint16_t(sensors.health(i)) << 12) | (s.window << 6) | s.recentErrors();
    out[1] = s.consecutive;
    out[2] = s.retriesOk >> 16;
    out[3] = uint16_t(s.retriesOk);
    out[4] = s.failed >> 16;
    out[5] = uint16_t(s.failed);
  }
  _healthSupported = !_modbus.writeMultipleHoldingRegisters(ESP32_HA_ADDR, REG_SENSOR_HEALTH_BASE,
                                                           buf, SENSOR_COUNT * SENSOR_HEALTH_WORDS, true);
}

bool HaLink::pushSensors(const SystemState& state) {
  uint16_t buf[REG_STAT_SENS_COUNT];
  memset(buf, 0, sizeof(buf));

  buf[0] = state.sensNewCount;
  buf[1] = state.sensCmdEchoSeq;
  buf[2] = state.sensCmdResult;
  buf[3] = state.sensFoundTotal;

  const uint16_t newBase = REG_STAT_SENS_NEW_LIST - REG_STAT_SENS_BASE;
  for (uint8_t j = 0; j < SENSOR_MAX_NEW; j++) {
    uint16_t b = newBase + 5 * j;
    for (uint8_t k = 0; k < 4; k++)
      buf[b + k] = ((uint16_t)state.sensNewAddr[j][2 * k] << 8) | state.sensNewAddr[j][2 * k + 1];
    buf[b + 4] = (uint16_t)tempToReg(j < state.sensNewCount ? state.sensNewTemp[j] : NAN);
  }

  const uint16_t slotBase = REG_STAT_SENS_SLOT_LIST - REG_STAT_SENS_BASE;
  for (uint8_t s = 0; s < SENSOR_SLOTS_LEGACY; s++) {
    uint16_t b = slotBase + 4 * s;
    for (uint8_t k = 0; k < 4; k++)
      buf[b + k] = ((uint16_t)state.sensSlotAddr[s][2 * k] << 8) | state.sensSlotAddr[s][2 * k + 1];
  }

  uint8_t err = _modbus.writeMultipleHoldingRegisters(
      ESP32_HA_ADDR, REG_STAT_SENS_BASE, buf, REG_STAT_SENS_COUNT);
  // новые слоты (воздух/пол у всех зон) - отдельным блоком: старый ESP его не знает, и это не ошибка связи
  uint16_t ext[(SENSOR_COUNT - SENSOR_SLOTS_LEGACY) * 4];
  for (uint8_t s = SENSOR_SLOTS_LEGACY; s < SENSOR_COUNT; s++)
    for (uint8_t k = 0; k < 4; k++)
      ext[(s - SENSOR_SLOTS_LEGACY) * 4 + k] = ((uint16_t)state.sensSlotAddr[s][2 * k] << 8) | state.sensSlotAddr[s][2 * k + 1];
  _modbus.writeMultipleHoldingRegisters(ESP32_HA_ADDR, REG_STAT_SENS_SLOT_EXT, ext, (SENSOR_COUNT - SENSOR_SLOTS_LEGACY) * 4);
  return err == 0;
}

// =======================================================================
//  v6: климатический блок
// =======================================================================
bool HaLink::pullClimate(SystemState& state) {
  if (!state.espSynced) return false;
  uint16_t buf[REG_CSET_COUNT];
  uint8_t err = _modbus.readHoldingRegisters(ESP32_HA_ADDR, REG_CSET_BASE, buf, REG_CSET_COUNT);
  if (err != 0) return false;               // старый ESP / помеха - молча пропускаем
  state.haClimRxMs = millis();              // v6.7: свежесть входов из HA

  // Живые входы из HA - применяем всегда
  float ot = regToTemp((int16_t)buf[REG_CSET_HA_OUTDOOR - REG_CSET_BASE]);
  state.haOutdoorTemp = (!isnan(ot) && ot > -60.0f && ot < 60.0f) ? ot : NAN;
  uint16_t sol = buf[REG_CSET_HA_SOLAR - REG_CSET_BASE];
  state.haSolarIdx = (sol <= 1000) ? sol / 10.0f : NAN;
  uint16_t solA = buf[REG_CSET_SOLAR_AHEAD - REG_CSET_BASE];
  state.haSolarAheadIdx = (solA <= 1000) ? solA / 10.0f : NAN;

  // Настройки - только когда ESP подтвердил, что подтянул их с RP (иначе
  // "заводские" значения свежезагруженного ESP затёрли бы сохранённые)
  if (buf[REG_CSET_VALID - REG_CSET_BASE] == 0) return true;
  uint16_t v;
  v = buf[REG_CSET_MODE - REG_CSET_BASE];          if (v <= CLIMATE_MODE_FULL) state.climateMode = (uint8_t)v;
  v = buf[REG_CSET_LOOKAHEAD_MIN - REG_CSET_BASE]; if (v <= CLIMATE_LOOKAHEAD_MAX_MIN) state.climateLookaheadMin = v;
  v = buf[REG_CSET_SOLAR_SRC - REG_CSET_BASE];     if (v <= 3) state.solarSource = (uint8_t)v;
  v = buf[REG_CSET_HEADS - REG_CSET_BASE];         if (v <= 1) state.headsInstalled = v != 0;
  v = buf[REG_CSET_FF_WEIGHT - REG_CSET_BASE];     if (v <= 100) state.ffWeightPct = (uint8_t)v;
  state.climateResetCtrEcho = buf[REG_CSET_RESET_CTR - REG_CSET_BASE];
  return true;
}

bool HaLink::pushClimate(const SystemState& s) {
  uint16_t buf[REG_CLIM_COUNT];
  memset(buf, 0, sizeof(buf));
  auto O = [](uint16_t reg) { return reg - REG_CLIM_BASE; };
  auto pct10 = [](float v) -> uint16_t { return isnan(v) ? 0xFFFF : (uint16_t)constrain(lround(v * 10.0f), 0L, 1000L); };
  auto kw100 = [](float v) -> uint16_t { return isnan(v) ? 0xFFFF : (uint16_t)constrain(lround(v * 100.0f), 0L, 60000L); };
  auto s100  = [](float v) -> uint16_t { return isnan(v) ? (uint16_t)TEMP_NAN_CODE : (uint16_t)(int16_t)constrain(lround(v * 100.0f), -2000L, 2000L); };

  buf[O(REG_CLIM_MAGIC)]          = CLIM_MAGIC_VALUE;
  buf[O(REG_CLIM_ECHO_MODE)]      = s.climateMode;
  buf[O(REG_CLIM_ECHO_LOOKAHEAD)] = s.climateLookaheadMin;
  buf[O(REG_CLIM_ECHO_SOLAR_SRC)] = s.solarSource;
  buf[O(REG_CLIM_ECHO_HEADS)]     = s.headsInstalled ? 1 : 0;
  buf[O(REG_CLIM_ECHO_FF_WEIGHT)] = s.ffWeightPct;
  buf[O(REG_CLIM_OUTDOOR)]        = (uint16_t)tempToReg(s.outdoorTemp);
  buf[O(REG_CLIM_OUTDOOR_SRC)]    = s.outdoorSource;
  buf[O(REG_CLIM_SOLAR_IDX)]      = pct10(s.solarIdx);
  buf[O(REG_CLIM_SOLAR_SRC_ACTUAL)] = s.solarActual;
  buf[O(REG_CLIM_LUX)]            = isnan(s.solarLux) ? 0 : (uint16_t)constrain(lround(s.solarLux), 0L, 65535L);
  buf[O(REG_CLIM_LOSS_NOW)]       = kw100(s.houseLossKw);
  buf[O(REG_CLIM_UA)]             = isnan(s.houseUaWk) ? 0xFFFF : (uint16_t)constrain(lround(s.houseUaWk), 0L, 60000L);
  buf[O(REG_CLIM_LOSS_24H)]       = kw100(s.houseLoss24Kw);
  buf[O(REG_CLIM_HEAT_24H)]       = isnan(s.houseHeat24Kwh) ? 0xFFFF : (uint16_t)constrain(lround(s.houseHeat24Kwh * 10.0f), 0L, 60000L);
  buf[O(REG_CLIM_INDOOR_AVG)]     = (uint16_t)tempToReg(s.houseIndoorAvg);
  buf[O(REG_CLIM_LOSS_STATUS)]    = s.houseLossStatus;
  buf[O(REG_CLIM_LEARN_PROGRESS)] = pct10(s.learnProgressPct);
  for (uint8_t i = 0; i < ZONE_COUNT; i++) {
    buf[O(REG_CLIM_ZONE_SLOPE) + i] = s100(s.zoneSlope[i]);
    buf[O(REG_CLIM_ZONE_PRED)  + i] = (uint16_t)tempToReg(s.zonePredTemp[i]);
    buf[O(REG_CLIM_ZONE_FF)    + i] = pct10(s.zoneFfPct[i]);
    buf[O(REG_CLIM_ZONE_SUN)   + i] = s100(s.zoneSunSlope[i]);
    buf[O(REG_CLIM_ZONE_LEARN) + i] = (uint16_t)constrain(lround(s.zoneLearnConf[i]), 0L, 100L);
  }
  return _modbus.writeMultipleHoldingRegisters(ESP32_HA_ADDR, REG_CLIM_BASE, buf, REG_CLIM_COUNT) == 0;
}

// v6.2: необязательный блок ограничителя ГВС. Отдельные транзакции: старый ESP
// просто ответит ошибкой - это не влияет на остальной обмен.
bool HaLink::pullClimate2(SystemState& state) {
  if (!state.espSynced) return false;
  uint16_t buf[REG_CSET2_COUNT];
  uint8_t err = _modbus.readHoldingRegisters(ESP32_HA_ADDR, REG_CSET2_BASE, buf, REG_CSET2_COUNT);
  if (err != 0) return false;
  uint16_t valid = 0;
  uint8_t e2 = _modbus.readHoldingRegisters(ESP32_HA_ADDR, REG_CSET_VALID, &valid, 1);
  if (e2 != 0 || valid == 0) return true;     // настройки применяем только после подтверждения эха
  uint16_t v = buf[0];
  if (v <= 1) state.dhwLimitEnabled = (v != 0);
  // v6.5: настройки из HA (диапазоны проверяем, мусор игнорируем)
  uint16_t c4[REG_CSET4_COUNT];
  if (_modbus.readHoldingRegisters(ESP32_HA_ADDR, REG_CSET4_BASE, c4, REG_CSET4_COUNT) == 0) {
    if (c4[0] <= 100)               state.fcWeight      = c4[0] / 100.0f;
    if (c4[1] >= 10 && c4[1] <= 150) state.fcMaxDelta    = c4[1] / 10.0f;
    if (c4[2] >= 200 && c4[2] <= 600) state.alBoilerColdC = c4[2] / 10.0f;
    if (c4[3] >= 5 && c4[3] <= 600)  state.alBoilerMin   = c4[3];
    if (c4[4] >= 5 && c4[4] <= 100)  state.alHouseColdC  = c4[4] / 10.0f;
    if (c4[5] >= 10 && c4[5] <= 1440) state.alHouseMin   = c4[5];
  }
  // Echo flag doubles as capability negotiation. Old bridges receive no
  // unsupported queries. A failed F1 read must never fall back to legacy data.
  if (valid == BnForecast::Magic) {
    uint16_t frame[BnForecast::Words];
    if (_modbus.readHoldingRegisters(ESP32_HA_ADDR, REG_CSET5_BASE, frame, BnForecast::Words) == 0 &&
        state.forecast.read(state, frame, millis())) {
      state.haClim2RxMs = millis();
    } else {
      state.haOutdoorDelta = state.haWindNowMs = state.haWindAheadMs = NAN;
    }
  } else if (valid == 1) {
    state.forecast = BnForecast{};
    uint16_t fc = BnForecast::Missing, c5[REG_CSET5_COUNT];
    bool gotDelta = _modbus.readHoldingRegisters(ESP32_HA_ADDR, REG_CSET2_HA_FORECAST, &fc, 1) == 0;
    bool gotWind = _modbus.readHoldingRegisters(ESP32_HA_ADDR, REG_CSET5_BASE, c5, REG_CSET5_COUNT) == 0;
    state.haOutdoorDelta = gotDelta ? BnForecast::delta(fc) : NAN;
    state.haWindNowMs = gotWind ? BnForecast::wind(c5[0]) : NAN;
    state.haWindAheadMs = gotWind ? BnForecast::wind(c5[1]) : NAN;
    if (gotWind && c5[2] <= 200) state.windCoef = c5[2] / 100.0f;
    if (gotDelta || gotWind) state.haClim2RxMs = millis();
  }
  return true;
}

bool HaLink::pushClimate2(const SystemState& s) {
  uint16_t buf[REG_CLIM2_COUNT];
  memset(buf, 0, sizeof(buf));
  buf[REG_CLIM2_MAGIC - REG_CLIM2_BASE]        = CLIM2_MAGIC_VALUE;
  buf[REG_CLIM2_ECHO_DHW_LIMIT - REG_CLIM2_BASE] = s.dhwLimitEnabled ? 1 : 0;
  buf[REG_CLIM2_DHW_STATE - REG_CLIM2_BASE]    = s.dhwLimitState;
  buf[REG_CLIM2_DHW_SHARE - REG_CLIM2_BASE]    = (uint16_t)constrain(lround((1.0f - s.dhwAvail) * 1000.0f), 0L, 1000L);
  buf[REG_CLIM2_DHW_YIELDS - REG_CLIM2_BASE]   = s.dhwYieldCount;
  bool ok = _modbus.writeMultipleHoldingRegisters(ESP32_HA_ADDR, REG_CLIM2_BASE, buf, REG_CLIM2_COUNT) == 0;
  // v6.5: тревоги - отдельной транзакцией (старый ESP ответит ошибкой, остальной обмен не страдает)
  uint16_t al[REG_CLIM2_EXT_COUNT];
  al[0] = s.alertBits;
  al[1] = (uint16_t)constrain(lround(s.fcTrust * 100.0f), 0L, 100L);
  al[2] = (uint16_t)constrain(lround(s.totalDutyPct * 10.0f), 0L, 1000L);
  al[3] = (uint16_t)(int16_t)constrain(lround(s.climateTeffShift * 10.0f), -200L, 200L);
  al[4] = s.fcLearnN;
  _modbus.writeMultipleHoldingRegisters(ESP32_HA_ADDR, REG_CLIM2_ALERTS, al, REG_CLIM2_EXT_COUNT);
  return ok;
}

// v6.3: стерилизация. Отдельные транзакции, сбой не влияет на остальной обмен.
bool HaLink::pullSterilize(SystemState& state) {
  if (!state.espSynced) return false;
  uint16_t buf[REG_CSET3_COUNT];
  uint8_t err = _modbus.readHoldingRegisters(ESP32_HA_ADDR, REG_CSET3_BASE, buf, REG_CSET3_COUNT);
  if (err != 0) return false;
  uint16_t day = buf[REG_CSET3_DAYNUM - REG_CSET3_BASE];
  if (day > 10000 && day < 60000 && state.currentMinuteOfDay >= 0) {   // v6.7: синхронизация дня для часов RP
    state.dayRx = day; state.dayRxMin = state.currentMinuteOfDay; state.dayRxMs = millis();
  }
  uint16_t en = buf[REG_CSET3_STER_ENABLE - REG_CSET3_BASE];
  if (en > 1) { state.sterCmdValid = false; return true; }   // эхо ещё не подтянуто - ничего не применяем
  state.sterCmdValid = true;
  state.sterEnabled = (en != 0);
  uint16_t v;
  v = buf[REG_CSET3_STER_DOW - REG_CSET3_BASE];    if (v <= 6) state.sterDow = (uint8_t)v;
  v = buf[REG_CSET3_STER_MINUTE - REG_CSET3_BASE]; if (v < 1440) state.sterMinute = v;
  state.sterForceCtr  = buf[REG_CSET3_STER_FORCE_CTR - REG_CSET3_BASE];
  state.sterCancelCtr = buf[REG_CSET3_STER_CANCEL_CTR - REG_CSET3_BASE];
  return true;
}

bool HaLink::pushSterilize(const SystemState& s) {
  uint16_t buf[REG_CLIM3_COUNT];
  memset(buf, 0, sizeof(buf));
  buf[REG_CLIM3_MAGIC - REG_CLIM3_BASE]       = CLIM3_MAGIC_VALUE;
  buf[REG_CLIM3_ECHO_ENABLE - REG_CLIM3_BASE] = s.sterEnabled ? 1 : 0;
  buf[REG_CLIM3_ECHO_DOW - REG_CLIM3_BASE]    = s.sterDow;
  buf[REG_CLIM3_ECHO_MINUTE - REG_CLIM3_BASE] = s.sterMinute;
  buf[REG_CLIM3_PHASE - REG_CLIM3_BASE]       = s.sterPhase;
  buf[REG_CLIM3_LAST_RESULT - REG_CLIM3_BASE] = s.sterLastResult;
  buf[REG_CLIM3_DAYS_SINCE - REG_CLIM3_BASE]  =
      (s.sterLastDay == 0xFFFF || s.dayNumber == 0xFFFF) ? 0xFFFF : (uint16_t)(s.dayNumber - s.sterLastDay);
  buf[REG_CLIM3_HOLD_MIN - REG_CLIM3_BASE]    = s.sterHoldMin;
  return _modbus.writeMultipleHoldingRegisters(ESP32_HA_ADDR, REG_CLIM3_BASE, buf, REG_CLIM3_COUNT) == 0;
}

// v6.7: часы RP (продолжают идти без ESP/HA) и устаревание входов из HA.
// Independent, low-priority telemetry slot. Legacy gateways get one
// capability probe per minute. This input cannot bypass hydraulic permits.
void HaLink::response(SystemState& s, uint32_t now) {
  if (!s.espSynced || (!_a1 && _probeMs && uint32_t(now-_probeMs) < 60000)) return;
  _probeMs = now;
  uint16_t in[4]{};
  _a1 = !_modbus.readAuxInputs(ESP32_HA_ADDR, 0x0700, in, 4)
      && in[0] == 0xA201 && in[1] <= 1 && in[2] <= 3 && in[3] <= 247;
  if (!_a1) return;
  auto &a = s.response;
  a.configMs = now;
  a.group = in[1];
  if (_ventAddr != in[3]) a.vent = 0;
  _ventAddr = in[3];
  if (_ventAddr) {
    uint16_t v[2]{};
    if (_ventAddr >= 214 && _ventAddr <= 216 &&
        !_modbus.readAuxInputs(_ventAddr, 0x0710, v, 2) &&
        v[0] == 0xB701 && v[1] <= 3) {
      a.vent = v[1];
      a.ventMs = now;
    } else a.vent = 0;
  } else {
    a.vent = in[2];
    a.ventMs = now;
  }
  uint16_t data[5*ZONE_COUNT+4];
  a.encode(s, data);
  _modbus.writeMultipleHoldingRegisters(ESP32_HA_ADDR, 0x0720, data, 5*ZONE_COUNT+4);
}

void HaLink::tick(SystemState& s, unsigned long now) {
  s.response.expire(now);
  // v7.0.1: отметки времени ставятся через millis() внутри обмена с ESP - они могут быть
  // ПОЗЖЕ, чем now этого прохода цикла. Простое now - t тогда переполнялось (~49 дней):
  // входы из HA (солнце, прогноз, ветер) каждый раз признавались устаревшими, а часы
  // и номер дня на этом проходе прыгали. Прошедшее время считаем не меньше нуля.
  auto since = [now](unsigned long t) -> unsigned long { return (long)(now - t) > 0 ? now - t : 0UL; };
  if (s.timeRxMin >= 0) {
    uint32_t m = (uint32_t)s.timeRxMin + since(s.timeRxMs) / 60000UL;
    s.currentMinuteOfDay = (int16_t)(m % 1440UL);
    if (s.dayRx != 0xFFFF && s.dayRxMin >= 0) {
      uint32_t md = (uint32_t)s.dayRxMin + since(s.dayRxMs) / 60000UL;
      // v6.8.1: свежий номер дня от ESP берём как есть (на стыке суток минуты отстают),
      // досчитываем по своим часам только если ESP давно молчит
      s.dayNumber = (since(s.dayRxMs) < 300000UL) ? s.dayRx : (uint16_t)(s.dayRx + md / 1440UL);
    }
  }
  if (s.haClimRxMs == 0 || since(s.haClimRxMs) > HA_INPUT_STALE_MS) {
    s.haOutdoorTemp = NAN; s.haSolarIdx = NAN; s.haSolarAheadIdx = NAN;
  }
  if (s.haClim2RxMs == 0 || since(s.haClim2RxMs) > HA_INPUT_STALE_MS) {
    s.haOutdoorDelta = NAN; s.haWindNowMs = NAN; s.haWindAheadMs = NAN;
  }
}
