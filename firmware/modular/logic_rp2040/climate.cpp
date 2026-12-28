#include "climate.h"
#include <LittleFS.h>
#include <Wire.h>
#include <string.h>
#include <cstddef>

static float clampf(float v, float lo, float hi) { return v < lo ? lo : (v > hi ? hi : v); }
static bool isFiniteF(float v) { return !isnan(v) && v > -1e9f && v < 1e9f; }

// =======================================================================
//  ZoneLearn
// =======================================================================
void ZoneLearn::clear() { memset(this, 0, sizeof(*this)); }

void ZoneLearn::sanitize() {
  for (int h = 0; h < 24; h++) {
    k[h] = isFiniteF(k[h]) ? clampf(k[h], 0.0f, CLIMATE_LEARN_K_MAX) : 0.0f;
    b[h] = isFiniteF(b[h]) ? clampf(b[h], -CLIMATE_LEARN_B_ABS_MAX, CLIMATE_LEARN_B_ABS_MAX) : 0.0f;
  }
  for (int i = 0; i < CLIMATE_BASE_BINS; i++)
    base[i] = isFiniteF(base[i]) ? clampf(base[i], 0.0f, 100.0f) : 0.0f;
}

// =======================================================================
//  ZoneClimate
// =======================================================================
static const float BASE_CENTERS[CLIMATE_BASE_BINS] = {-20, -14, -8, -3, 2, 7, 12, 17};

uint8_t ZoneClimate::binFor(float t) {
  uint8_t best = 0; float bd = 1e9f;
  for (uint8_t i = 0; i < CLIMATE_BASE_BINS; i++) {
    float d = fabsf(t - BASE_CENTERS[i]);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

void ZoneClimate::begin(ZoneLearn* learn, unsigned long nowMs) {
  _lrn = learn;
  _ringN = 0; _ringHead = 0; _accSample = 0; _learnAccMs = 0;
  _slope = 0; _slopeValid = false;
  _lastHeatingMs = nowMs;           // после старта считаем, что только что грели
  _prevSp = NAN; _lastSpChangeMs = nowMs;
  _dirty = false;
}

void ZoneClimate::pushSample(float t) {
  _ring[_ringHead] = t;
  _ringHead = (_ringHead + 1) % CLIMATE_SLOPE_SAMPLES;
  if (_ringN < CLIMATE_SLOPE_SAMPLES) _ringN++;
  if (_ringN < CLIMATE_SLOPE_MIN_SAMPLES) { _slopeValid = false; return; }
  // МНК-наклон по отсчётам раз в минуту (устойчив к квантованию датчика 0.06 °C)
  float n = _ringN, sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (uint8_t i = 0; i < _ringN; i++) {
    uint8_t idx = (_ringHead + CLIMATE_SLOPE_SAMPLES - _ringN + i) % CLIMATE_SLOPE_SAMPLES;
    float x = i, y = _ring[idx];
    sx += x; sy += y; sxx += x * x; sxy += x * y;
  }
  float den = n * sxx - sx * sx;
  if (den <= 0) return;
  float perMin = (n * sxy - sx * sy) / den;
  float perH = clampf(perMin * 60.0f, -10.0f, 10.0f);
  _slope = _slopeValid ? 0.5f * _slope + 0.5f * perH : perH;
  _slopeValid = true;
}

float ZoneClimate::baseDuty(float outdoor, float* confOut) const {
  *confOut = 0;
  if (!_lrn || isnan(outdoor)) return 0;
  float t = clampf(outdoor, BASE_CENTERS[0], BASE_CENTERS[CLIMATE_BASE_BINS - 1]);
  uint8_t lo = 0;
  while (lo < CLIMATE_BASE_BINS - 2 && t >= BASE_CENTERS[lo + 1]) lo++;
  uint8_t hi = lo + 1;
  bool okLo = _lrn->nBase[lo] >= CLIMATE_BASE_MIN_N;
  bool okHi = _lrn->nBase[hi] >= CLIMATE_BASE_MIN_N;
  float cLo = fminf(1.0f, _lrn->nBase[lo] / (float)CLIMATE_BASE_FULL_N);
  float cHi = fminf(1.0f, _lrn->nBase[hi] / (float)CLIMATE_BASE_FULL_N);
  if (okLo && okHi) {
    float w = (t - BASE_CENTERS[lo]) / (BASE_CENTERS[hi] - BASE_CENTERS[lo]);
    *confOut = cLo + (cHi - cLo) * w;
    return _lrn->base[lo] + (_lrn->base[hi] - _lrn->base[lo]) * w;
  }
  // одна из соседних корзин не обучена - берём только ту, что есть, и
  // только если мы к ней достаточно близко (ближе половины шага)
  if (okLo && (t - BASE_CENTERS[lo]) <= 0.5f * (BASE_CENTERS[hi] - BASE_CENTERS[lo])) { *confOut = cLo * 0.7f; return _lrn->base[lo]; }
  if (okHi && (BASE_CENTERS[hi] - t) <= 0.5f * (BASE_CENTERS[hi] - BASE_CENTERS[lo])) { *confOut = cHi * 0.7f; return _lrn->base[hi]; }
  return 0;
}

void ZoneClimate::learnTick(const SystemState& st, uint8_t z, float T, float sp, unsigned long nowMs) {
  if (!_lrn || st.climateMode != CLIMATE_MODE_FULL) return;
  if (isnan(T) || !_slopeValid) return;
  int minute = st.currentMinuteOfDay;
  float S = st.solarIdx;

  // (1) свободный выбег: нагрева не было достаточно давно -> наклон температуры
  //     объясняется солнцем и внутренними тепловыделениями (+ потерями)
  bool freeRun = (nowMs - _lastHeatingMs) >= CLIMATE_FREE_RUN_SETTLE_MS;
  if (freeRun && minute >= 0 && !isnan(S) && fabsf(_slope) <= 4.0f) {
    int h = minute / 60; if (h > 23) h = 23;
    float x = clampf(S / 100.0f, 0.0f, 1.0f);
    float y = _slope;
    float err = y - (_lrn->k[h] * x + _lrn->b[h]);
    float norm = 1.0f + x * x;
    _lrn->k[h] = clampf(_lrn->k[h] + CLIMATE_LEARN_RATE * err * x / norm, 0.0f, CLIMATE_LEARN_K_MAX);
    _lrn->b[h] = clampf(_lrn->b[h] + CLIMATE_LEARN_RATE * err / norm, -CLIMATE_LEARN_B_ABS_MAX, CLIMATE_LEARN_B_ABS_MAX);
    if (_lrn->nAll[h] < 255) _lrn->nAll[h]++;
    if (x > 0.15f && _lrn->nSun[h] < 255) _lrn->nSun[h]++;
    _dirty = true;
  }

  // (2) установившийся режим -> какая скважность держит уставку при этой улице
  float outdoor = st.outdoorTemp;
  bool steady = fabsf(sp - T) < 0.35f && fabsf(_slope) < 0.3f &&
                (nowMs - _lastSpChangeMs) > 3600000UL &&
                (isnan(S) || S < 15.0f) &&
                st.heatingEnabled && !st.floorHeatingBlocked &&
                !st.dhwBlocked && !st.boilerHeating && st.valve3wPosition == 0 &&
                !st.zoneSensorBlocked[z] && !st.zoneFloorLimited[z] &&
                isfinite(st.zoneDutyRawPct[z]);
  if (steady && !isnan(outdoor)) {
    uint8_t bin = binFor(outdoor);
    float duty = st.zoneDutyRawPct[z];
    if (_lrn->nBase[bin] == 0) _lrn->base[bin] = duty;
    else _lrn->base[bin] += CLIMATE_BASE_ALPHA * (duty - _lrn->base[bin]);
    _lrn->base[bin] = clampf(_lrn->base[bin], 0.0f, 100.0f);
    if (_lrn->nBase[bin] < 255) _lrn->nBase[bin]++;
    _dirty = true;
  }
}

ClimateOut ZoneClimate::step(SystemState& st, uint8_t z, float T, float sp, float dtSec, unsigned long nowMs) {
  ClimateOut co;
  st.response.weatherDelta[z] = 0;
  const bool path = !st.zoneSensorBlocked[z] && !st.zoneFloorLimited[z] &&
      !st.dhwBlocked && !st.boilerHeating && st.valve3wPosition == 0;
  auto &event = st.response.transient[z];
  const bool wasPaused = event.paused();
  event.update(st.zoneAirTemp[z], sp, dtSec, nowMs,
      st.climateMode == CLIMATE_MODE_FULL && st.zoneEffectiveMode[z] == ZONE_MODE_AIR &&
      st.zoneAirSensorOk[z] && path && isfinite(T), st.climateLookaheadMin, event.solarGain(st));
  // Do not feed an anomalous slope into the next training interval.
  if (wasPaused && !event.paused()) { _ringN = 0; _slopeValid = false; }
  st.response.room[z].observe(st.zoneAirTemp[z], st.outdoorTemp,
      st.boilerDemandApplied && (!st.headsInstalled || st.zoneValveOn[z]), dtSec, nowMs,
      st.zoneAirSensorOk[z] && path,
      !event.paused() && (!isfinite(st.solarIdx) || st.solarIdx < 15));
  co.predTemp = T;
  if (isnan(T)) { _ringN = 0; _slopeValid = false; return co; }

  if (_ringN == 0) { pushSample(T); _accSample = 0; }
  _accSample += dtSec;
  if (_accSample >= 60.0f) { pushSample(T); _accSample = 0; }
  co.slope = _slopeValid ? _slope : NAN;

  bool heatingNow = st.headsInstalled ? st.zoneValveOn[z]
                                      : (st.boilerDemandOn && st.valve3wPosition == 0);
  if (heatingNow) _lastHeatingMs = nowMs;
  if (isnan(_prevSp) || fabsf(sp - _prevSp) > 0.05f) { _prevSp = sp; _lastSpChangeMs = nowMs; }

  if (!path || event.paused()) _learnAccMs = 0;
  else _learnAccMs += (unsigned long)(dtSec * 1000.0f);
  if (_learnAccMs >= CLIMATE_LEARN_TICK_MS) { _learnAccMs = 0; learnTick(st, z, T, sp, nowMs); }

  uint8_t mode = st.climateMode;
  if (mode == CLIMATE_MODE_OFF) return co;

  float lookH = clampf(st.climateLookaheadMin, 0, CLIMATE_LOOKAHEAD_MAX_MIN) / 60.0f;
  float slopeUse = 0;
  if (_slopeValid) slopeUse = clampf(_slope, 0.0f, CLIMATE_MAX_SLOPE_C_PER_H);

  int minute = st.currentMinuteOfDay;
  if (mode == CLIMATE_MODE_FULL && _lrn && minute >= 0) {
    int hA = ((minute + 30) / 60) % 24;
    float S = st.solarIdx;
    float x = isnan(S) ? 0.0f : clampf(S / 100.0f, 0.0f, 1.0f);
    // Прогноз солнца из HA (только пока источник - HA: у локального
    // датчика другая шкала, смешивать нельзя).
    if (st.solarActual == 1 && !isnan(st.haSolarAheadIdx))
      x = fmaxf(x, clampf(st.haSolarAheadIdx / 100.0f, 0.0f, 1.0f));
    float conf = fminf(1.0f, _lrn->nAll[hA] / 12.0f);
    if (x > 0.15f) conf *= fminf(1.0f, _lrn->nSun[hA] / (float)CLIMATE_LEARN_MIN_N_SUN);
    float model = conf * (_lrn->k[hA] * x + _lrn->b[hA]);
    co.sunSlope = model;
    co.conf = conf;
    slopeUse = fmaxf(slopeUse, clampf(model, 0.0f, CLIMATE_MAX_SLOPE_C_PER_H));
  }
  float rise = fminf(lookH * slopeUse, CLIMATE_MAX_PRED_RISE_C);
  co.predTemp = T + rise;
  if (event.lead > 0 && !event.solarGain(st) && T > sp && T < sp+CLIMATE_TAPER_BAND_C)
    co.predTemp = fmaxf(sp,T-event.lead);

  if (mode == CLIMATE_MODE_FULL && !isnan(st.outdoorTemp)) {
    float c = 0;
    // Оценка для фактической улицы остаётся опорой. Разная заполненность
    // соседних диапазонов не должна превращать потепление в команду греть сильнее.
    const float current = baseDuty(st.outdoorTemp, &c);
    if (c > 0) {
      float base = current * c;
      const float neutral = base;
      const float shift = st.climateTeffShift;
      if (shift != 0) {
        float confidence = 0;
        const float delta = baseDuty(st.outdoorTemp + shift, &confidence) - current;
        if (delta * shift < 0) base += delta * fminf(c, confidence);
      }
      // Если по прогнозу уже "перебор" - базовую подпитку плавно убираем.
      float ePred = sp - co.predTemp;
      float scale = clampf((ePred + 0.5f) / 0.6f, 0.0f, 1.0f);
      co.ffPct = base * (st.ffWeightPct / 100.0f) * scale;
      st.response.weatherDelta[z] = (base-neutral) * (st.ffWeightPct / 100.0f) * scale;
    }
  }
  return co;
}

void ZoneClimate::idle(SystemState& st, uint8_t z) {
  st.response.transient[z].clear();
  _ringN = 0; _slopeValid = false; _learnAccMs = 0;
  st.response.room[z].interrupt();
  st.zoneFfPct[z] = 0; st.zonePredTemp[z] = NAN; st.zoneSunSlope[z] = 0;
}

float ZoneClimate::progressPct() const {
  if (!_lrn) return 0;
  int n = 0;
  for (int h = 0; h < 24; h++) if (_lrn->nAll[h] >= 6) n++;
  return 100.0f * n / 24.0f;
}

void ZoneClimate::publish(SystemState& st, uint8_t z, const ClimateOut& co) {
  st.zoneSlope[z]     = co.slope;
  st.zonePredTemp[z]  = co.predTemp;
  st.zoneFfPct[z]     = co.ffPct;
  st.zoneSunSlope[z]  = co.sunSlope;
  st.zoneLearnConf[z] = progressPct();
}

// =======================================================================
//  SolarInput
// =======================================================================
float SolarInput::vemlCorrect(float lux) {
  // Намеренно БЕЗ поправки на нелинейность в яркий свет: нам нужен лишь
  // монотонный индекс (масштаб потом подстраивает обучение), а проверить
  // табличную поправку на реальном датчике здесь нечем.
  return lux;
}

void SolarInput::i2cEnsure() {
  if (!_wireStarted) {
    Wire.setSDA(SOLAR_I2C_SDA);
    Wire.setSCL(SOLAR_I2C_SCL);
    Wire.begin();
    Wire.setClock(100000);
    _wireStarted = true;
  }
}

bool SolarInput::i2cProbe() {
  // BH1750 (GY-302): 0x23 (ADDR на землю) / 0x5C (ADDR на питание)
  const uint8_t bh[2] = {0x23, 0x5C};
  for (uint8_t i = 0; i < 2; i++) {
    Wire.beginTransmission(bh[i]);
    Wire.write((uint8_t)0x01);                 // power on
    if (Wire.endTransmission() != 0) continue;
    Wire.beginTransmission(bh[i]);
    Wire.write((uint8_t)0x10);                 // непрерывное измерение, 1 лк
    if (Wire.endTransmission() != 0) continue;
    _dev = 1; _addr = bh[i];
    Serial.print(F("[Solar] найден BH1750, адрес 0x")); Serial.println(_addr, HEX);
    return true;
  }
  // VEML7700: 0x10. Конфиг: усиление 1/8, интегрирование 25 мс (до ~120 000 лк)
  Wire.beginTransmission(0x10);
  Wire.write((uint8_t)0x00); Wire.write((uint8_t)0x00); Wire.write((uint8_t)0x13);
  if (Wire.endTransmission() == 0) {
    _dev = 2; _addr = 0x10;
    Serial.println(F("[Solar] найден VEML7700, адрес 0x10"));
    return true;
  }
  return false;
}

void SolarInput::i2cRead() {
  bool ok = false;
  float lux = NAN;
  if (_dev == 1) {
    if (Wire.requestFrom(_addr, (size_t)2) == 2 && Wire.available() >= 2) {
      uint8_t hi = Wire.read(), lo = Wire.read();
      lux = (((uint16_t)hi << 8) | lo) / 1.2f;
      ok = true;
    }
  } else if (_dev == 2) {
    Wire.beginTransmission(_addr);
    Wire.write((uint8_t)0x04);
    if (Wire.endTransmission(false) == 0 && Wire.requestFrom(_addr, (size_t)2) == 2 && Wire.available() >= 2) {
      uint8_t lo = Wire.read(), hi = Wire.read();
      lux = vemlCorrect((((uint16_t)hi << 8) | lo) * 1.8432f);
      ok = true;
    }
  }
  if (ok) { _lux = lux; _luxFresh = true; _failStreak = 0; }
  else if (++_failStreak >= 5) {
    Serial.println(F("[Solar] датчик освещённости пропал"));
    _dev = 0; _luxFresh = false; _scanned = false; _failStreak = 0;
  }
}

void SolarInput::update(SystemState& st, unsigned long nowMs) {
  float idx = NAN, lux = NAN;
  uint8_t act = 0;
  uint8_t src = st.solarSource;
#if MODULAR_SYSTEM
  // v7.4: на плате модуля логики GP4/GP5 - это RS-485: локальный I2C-датчик солнца там включать нельзя
  // (иначе пропадёт связь со всеми модулями) - берём солнце из HA.
  if (src == 1) src = 0;
#endif

  if (src == 1) {
    i2cEnsure();
    if (!_dev && (!_scanned || nowMs - _lastScanMs >= SOLAR_I2C_RESCAN_MS)) {
      _scanned = true; _lastScanMs = nowMs;
      i2cProbe();
      _lastReadMs = nowMs;
    }
    if (_dev && nowMs - _lastReadMs >= SOLAR_I2C_READ_PERIOD_MS) {
      _lastReadMs = nowMs;
      i2cRead();
    }
    if (_dev && _luxFresh && !isnan(_lux)) {
      lux = _lux;
      idx = clampf(lux / SOLAR_LUX_FULL_SCALE * 100.0f, 0.0f, 100.0f);
      act = (_dev == 1) ? 2 : 3;
    }
  } else if (src == 2) {
    if (!_adcInit) { analogReadResolution(12); _adcInit = true; }
    long sum = 0;
    for (uint8_t i = 0; i < 4; i++) sum += analogRead(SOLAR_ADC_PIN);
    idx = clampf((sum / 4.0f) / 4095.0f * 100.0f, 0.0f, 100.0f);
    act = 4;
  }
  // нет локального датчика / выбран "из HA" -> значение из HA
  if (src != 3 && isnan(idx) && !isnan(st.haSolarIdx)) {
    idx = clampf(st.haSolarIdx, 0.0f, 100.0f);
    act = 1;
  }

  static uint8_t lastAct = 255;
  if (isnan(idx) || act != lastAct) _filt = NAN;   // сменился источник - фильтр с нуля
  lastAct = act;
  if (!isnan(idx)) {
    if (isnan(_filt)) _filt = idx;
    else {
      float dt = (nowMs - _lastFiltMs) / 1000.0f;
      float a = 1.0f - expf(-dt / SOLAR_FILTER_TAU_SEC);
      _filt += a * (idx - _filt);
    }
  }
  _lastFiltMs = nowMs;
  st.solarIdx = _filt;
  st.solarActual = isnan(_filt) ? 0 : act;
  st.solarLux = lux;
}

// =======================================================================
//  HouseLoss
// =======================================================================
void HouseLoss::begin(float persistedUa) {
  if (isFiniteF(persistedUa) && persistedUa > 5.0f && persistedUa < 3000.0f) { _ua = persistedUa; _uaFromFlash = true; _lastSavedUa = _ua; }
}

void HouseLoss::finalizeBucket(float energyNow, unsigned long nowMs) {
  Bucket bk{};
  float e = energyNow - _startEnergy;
  bool enough = _ticks > 0 && _nTin >= 0.8f * _ticks && _nTout >= 0.8f * _ticks;
  bk.valid = enough && e >= 0.0f && e < 100.0f;
  bk.e = e;
  bk.tin  = _nTin  ? (float)(_sumTin / _nTin)   : NAN;
  bk.tout = _nTout ? (float)(_sumTout / _nTout) : NAN;
  _b[_head] = bk;
  _head = (_head + 1) % HOUSE_LOSS_BUCKETS;
  if (_n < HOUSE_LOSS_BUCKETS) _n++;
  _sumTin = _sumTout = 0; _nTin = _nTout = _ticks = 0;
  _startEnergy = energyNow;
  _bucketStartMs += HOUSE_LOSS_BUCKET_SEC * 1000UL;
  if (nowMs - _bucketStartMs >= HOUSE_LOSS_BUCKET_SEC * 1000UL) _bucketStartMs = nowMs;
  recompute();
}

void HouseLoss::recompute() {
  float sumE = 0, sumTin = 0, sumTout = 0; uint8_t v = 0;
  float firstT[3], lastT[3]; uint8_t nf = 0, nl = 0;
  // порядок: от старых к новым
  for (uint8_t i = 0; i < _n; i++) {
    uint8_t idx = (_head + HOUSE_LOSS_BUCKETS - _n + i) % HOUSE_LOSS_BUCKETS;
    const Bucket& b = _b[idx];
    if (!b.valid) continue;
    sumE += b.e; sumTin += b.tin; sumTout += b.tout; v++;
    if (nf < 3) firstT[nf++] = b.tin;
  }
  if (v < HOUSE_LOSS_MIN_BUCKETS) { _status = _n ? 1 : 0; return; }
  // последние 3 валидных
  for (int i = (int)_n - 1; i >= 0 && nl < 3; i--) {
    uint8_t idx = (_head + HOUSE_LOSS_BUCKETS - _n + i) % HOUSE_LOSS_BUCKETS;
    if (_b[idx].valid) lastT[nl++] = _b[idx].tin;
  }
  float tf = 0, tl = 0;
  for (uint8_t i = 0; i < nf; i++) tf += firstT[i];
  for (uint8_t i = 0; i < nl; i++) tl += lastT[i];
  tf /= nf; tl /= nl;
  float storage = HOUSE_THERMAL_MASS_KWH_PER_K * (tl - tf);   // кВт·ч ушло на нагрев самого дома
  float p = (sumE - storage) / v;                              // средние потери, кВт
  float dT = sumTin / v - sumTout / v;
  _p24 = p; _e24 = sumE * 24.0f / v; _status = 2;
  if (dT >= HOUSE_LOSS_MIN_DELTA_T && p > 0.05f) {
    float uaNow = p * 1000.0f / dT;
    _ua = (isnan(_ua) || _uaFromFlash) ? uaNow : _ua + HOUSE_LOSS_UA_ALPHA * (uaNow - _ua);
    _uaFromFlash = false;
    if (isnan(_lastSavedUa) || fabsf(_ua - _lastSavedUa) > 0.03f * _lastSavedUa) { _dirty = true; _lastSavedUa = _ua; }
  }
}

void HouseLoss::update(SystemState& st, unsigned long nowMs) {
  // средняя температура в доме - по воздушным датчикам зон
  float sum = 0; uint8_t n = 0;
  for (uint8_t i = 0; i < ZONE_COUNT; i++)
    if (st.zoneAirSensorOk[i] && !isnan(st.zoneAirTemp[i]) && !(st.zoneModeRequested[i] & ZONE_INACTIVE_BIT)) { sum += st.zoneAirTemp[i]; n++; }
  float tin = n ? sum / n : NAN;
  st.houseIndoorAvg = tin;

  if (!_started) {
    _started = true; _bucketStartMs = nowMs; _lastSampleMs = nowMs;
    _startEnergy = st.energyHeatingKwh;
  }
  if (nowMs - _lastSampleMs >= 10000UL) {
    _lastSampleMs = nowMs;
    _ticks++;
    if (!isnan(tin)) { _sumTin += tin; _nTin++; }
    if (!isnan(st.outdoorTemp)) { _sumTout += st.outdoorTemp; _nTout++; }
  }
  if (nowMs - _bucketStartMs >= HOUSE_LOSS_BUCKET_SEC * 1000UL) finalizeBucket(st.energyHeatingKwh, nowMs);

  st.houseUaWk = _ua;
  st.houseLoss24Kw = (_status == 2) ? _p24 : NAN;
  st.houseHeat24Kwh = (_status == 2) ? _e24 : NAN;
  st.houseLossStatus = (_status == 2) ? 2 : (!isnan(_ua) && _uaFromFlash ? 3 : _status);
  if (!isnan(_ua) && !isnan(tin) && !isnan(st.outdoorTemp))
    st.houseLossKw = fmaxf(0.0f, _ua * (tin - st.outdoorTemp) / 1000.0f);
  else st.houseLossKw = NAN;
}

// =======================================================================
//  ClimateManager
// =======================================================================
uint16_t ClimateManager::crc16(const uint8_t* d, size_t n) {
  uint16_t crc = 0xFFFF;
  for (size_t i = 0; i < n; i++) {
    crc ^= d[i];
    for (uint8_t b = 0; b < 8; b++) crc = (crc & 1) ? (crc >> 1) ^ 0xA001 : (crc >> 1);
  }
  return crc;
}

ClimateManager::Cfg ClimateManager::cfgOf(const SystemState& st) const {
  Cfg c; memset(&c, 0, sizeof(c));
  c.mode = st.climateMode; c.solarSource = st.solarSource; c.heads = st.headsInstalled ? 1 : 0;
  c.ffWeight = st.ffWeightPct; c.lookaheadMin = st.climateLookaheadMin;
  c.dhwLimit = st.dhwLimitEnabled ? 1 : 0;
  return c;
}

bool ClimateManager::load(SystemState& st) {
  File f = LittleFS.open(FILE_PATH, "r");
  if (!f) return false;
  Persisted p{};
  size_t n = f.read(reinterpret_cast<uint8_t*>(&p), sizeof(p));
  f.close();
  if (n != sizeof(p)) return false;
  if (p.magic != MAGIC || p.version != VERSION || p.length != sizeof(p)) return false;
  if (crc16(reinterpret_cast<const uint8_t*>(&p), offsetof(Persisted, crc)) != p.crc) return false;
  if (p.mode <= CLIMATE_MODE_FULL) st.climateMode = p.mode;
  if (p.solarSource <= 3) st.solarSource = p.solarSource;
  st.headsInstalled = p.heads != 0;
  if (p.ffWeight <= 100) st.ffWeightPct = p.ffWeight;
  if (p.lookaheadMin <= CLIMATE_LOOKAHEAD_MAX_MIN) st.climateLookaheadMin = p.lookaheadMin;
  st.dhwLimitEnabled = (p.pad & 1) == 0;        // бит 0 поля pad: 1 = ограничение ГВС выключено (старые файлы: 0 = включено)
  for (uint8_t z = 0; z < ZONE_COUNT; z++) { _learn[z] = p.z[z]; _learn[z].sanitize(); }
  _house.begin(p.ua);
  return true;
}

bool ClimateManager::save(const SystemState& st, unsigned long nowMs) {
  Persisted p{};
  memset(&p, 0, sizeof(p));
  p.magic = MAGIC; p.version = VERSION; p.length = sizeof(p);
  Cfg c = cfgOf(st);
  p.mode = c.mode; p.solarSource = c.solarSource; p.heads = c.heads; p.ffWeight = c.ffWeight;
  p.lookaheadMin = c.lookaheadMin;
  p.pad = c.dhwLimit ? 0 : 1;
  p.ua = _house.ua();
  for (uint8_t z = 0; z < ZONE_COUNT; z++) p.z[z] = _learn[z];
  p.crc = crc16(reinterpret_cast<const uint8_t*>(&p), offsetof(Persisted, crc));

  File f = LittleFS.open(FILE_PATH_TMP, "w");
  if (!f) return false;
  size_t w = f.write(reinterpret_cast<const uint8_t*>(&p), sizeof(p));
  f.close();
  if (w != sizeof(p)) { LittleFS.remove(FILE_PATH_TMP); return false; }
  // Без remove(): rename в LittleFS атомарно замещает существующий файл.
  if (!LittleFS.rename(FILE_PATH_TMP, FILE_PATH)) return false;
  _savedCfg = c;
  _tablesDirty = false;
  _lastSaveMs = nowMs; _everSaved = true;
  return true;
}

void ClimateManager::begin(SystemState& st, unsigned long nowMs) {
  for (uint8_t z = 0; z < ZONE_COUNT; z++) _learn[z].clear();
  // НИКОГДА не форматируем здесь: монтирование уже выполнено в
  // SettingsStore::begin(), форматирование стёрло бы ВСЕ настройки.
  LittleFS.begin();
  bool ok = load(st);
  Serial.println(ok ? F("[Climate] climate.dat загружен") : F("[Climate] climate.dat нет/битый - обучение с нуля, настройки по умолчанию"));
  for (uint8_t z = 0; z < ZONE_COUNT; z++) _zone[z].begin(&_learn[z], nowMs);
  _savedCfg = cfgOf(st);
  _lastSaveMs = nowMs;
}

void ClimateManager::updateOutdoor(SystemState& st, const SensorHub& sensors, unsigned long nowMs) {
  const float raw = sensors.getTemp(OUTDOOR_SENSOR_IDX);
  const uint32_t token = sensors.outdoorSampleToken();
  const uint32_t elapsed = uint32_t(nowMs - _outLastGoodMs);
  if (_outHave && elapsed > OUTDOOR_SENSOR_LOST_MS) _outHave = false;
  if (!isfinite(raw)) {
    _outOutliers = 0;
  } else if (!_outHave || token != _outToken) {
    _outToken = token;
    // Повторные вызовы регулятора не подтверждают скачок. Сравнение с
    // последним принятым измерением не зависит от инерции фильтра.
    bool take = !_outHave || fabsf(raw - _outAccepted) <= OUTDOOR_JUMP_REJECT_C;
    if (!take) {
      if (!_outOutliers || fabsf(raw - _outCandidate) > OUTDOOR_JUMP_REJECT_C) {
        _outCandidate = raw;
        _outOutliers = 0;
      }
      take = ++_outOutliers > 5;
    }
    if (take) {
      _outOutliers = 0;
      _outAccepted = raw;
      if (!_outHave) _outF = raw;
      else _outF += (1.0f - expf(-float(elapsed) / (1000.0f * OUTDOOR_FILTER_TAU_SEC))) * (raw - _outF);
      _outHave = true;
      _outLastGoodMs = nowMs;
    }
  }
  const bool sensorFresh = _outHave;
  if (sensorFresh) { st.outdoorTemp = _outF; st.outdoorSource = 1; }
  else if (!isnan(st.haOutdoorTemp)) { st.outdoorTemp = st.haOutdoorTemp; st.outdoorSource = 2; }
  else { st.outdoorTemp = NAN; st.outdoorSource = 0; }
}

void ClimateManager::updateStore(SystemState& st, unsigned long nowMs) {
  // сброс обученных таблиц по кнопке из HA (тот же приём, что у сброса энергии)
  uint16_t ctr = st.climateResetCtrEcho;
  if (st.espSynced) {
    if (!_haveResetBaseline) { _resetBaseline = ctr; _haveResetBaseline = true; }
    else if (ctr != _resetBaseline) {
      if (ctr > _resetBaseline) {
        for (uint8_t z = 0; z < ZONE_COUNT; z++) _learn[z].clear();
        _forecastLearning.reset(st);
        Serial.println(F("[Climate] обучение сброшено по команде из HA"));
        _tablesDirty = true;
        _lastSaveMs = nowMs - CLIMATE_MIN_SAVE_GAP_MS;   // сохранить сразу
        save(st, nowMs);
      }
      _resetBaseline = ctr;
    }
  }

  bool d = false;
  for (uint8_t z = 0; z < ZONE_COUNT; z++) d |= _zone[z].takeDirty();
  d |= _house.takeDirty();
  if (d) _tablesDirty = true;

  // настройки: сохраняем после "тишины" (как SettingsStore)
  Cfg c = cfgOf(st);
  if (memcmp(&c, &_savedCfg, sizeof(Cfg)) != 0) {
    if (!_cfgPending || memcmp(&c, &_pendingCfg, sizeof(Cfg)) != 0) {
      _pendingCfg = c; _cfgPending = true; _cfgChangedMs = nowMs;
    } else if (nowMs - _cfgChangedMs >= CLIMATE_CFG_DEBOUNCE_MS &&
               nowMs - _lastSaveMs >= CLIMATE_MIN_SAVE_GAP_MS) {
      save(st, nowMs);
      _cfgPending = false;
    }
  } else {
    _cfgPending = false;
  }

  // таблицы: раз в CLIMATE_SAVE_INTERVAL_MS и только если были изменения
  if (_tablesDirty && nowMs - _lastSaveMs >= CLIMATE_SAVE_INTERVAL_MS) save(st, nowMs);
}

void ClimateManager::updateDhwAvail(SystemState& st, unsigned long nowMs) {
  float dt = _dhwLastMs ? (nowMs - _dhwLastMs) / 1000.0f : 0;
  _dhwLastMs = nowMs;
  st.dhwBlocked = st.boilerPriority || st.valve3wPosition == 1;
  if (dt > 0 && dt < 60) {
    float a = 1.0f - expf(-dt / DHW_AVAIL_TAU_SEC);
    st.dhwAvail += a * ((st.dhwBlocked ? 0.0f : 1.0f) - st.dhwAvail);
  }
  st.dhwComp = 1.0f / fmaxf(st.dhwAvail, DHW_AVAIL_MIN);
}

// Ограничитель ГВС. Бойлер уступает контур отоплению ТОЛЬКО когда одновременно:
//  - ограничение включено (кнопка в HA) и нет стерилизации;
//  - дому не хватает тепла: худшая зона холоднее уставки на DHW_STARVE_ON_C
//    дольше DHW_STARVE_CONFIRM_MIN (с гистерезисом);
//  - ГВС реально занимало заметную долю времени (иначе дело не в нём);
//  - бойлер греет подряд дольше DHW_MAX_CONT_MIN;
//  - вода не холоднее DHW_MIN_TEMP_C (ниже - бойлер никогда не прерываем).
// Уступка длится DHW_YIELD_MIN минут или меньше (пока недобор не исчезнет,
// вода не остынет до минимума, выключат ограничение/начнётся стерилизация).
void ClimateManager::updateDhwLimit(SystemState& st, unsigned long nowMs) {
  const unsigned long MIN = 60000UL;
  bool active = st.dhwLimitEnabled && st.effectiveBoilerMode() != BOILER_MODE_STERILIZE &&
                !isnan(st.boilerTemp);

  float worst = -99.0f, worstSlope = NAN;
  for (uint8_t z = 0; z < ZONE_COUNT; z++) {
    float sp = st.zoneEffectiveSetpoint[z], t = st.zoneControlTemp[z];
    if (isnan(sp) || isnan(t)) continue;
    float e = sp - t;
    if (e > worst) { worst = e; worstSlope = st.zoneSlope[z]; }
  }
  bool heatOk = st.heatingEnabled && !st.floorHeatingBlocked && worst > -90.0f;
  // "Недобор" не считаем, пока худшая зона и так заметно греется (дом догоняет сам):
  // иначе постоянный недогрев из-за настройки ПИД выглядел бы как нехватка времени.
  bool recovering = !isnan(worstSlope) && worstSlope > DHW_RECOVER_SLOPE_C_PER_H;

  if (!heatOk) { _starveSince = 0; _starved = false; }
  else if (worst >= DHW_STARVE_ON_C && !recovering) {
    if (!_starveSince) _starveSince = nowMs;
    if (nowMs - _starveSince >= DHW_STARVE_CONFIRM_MIN * MIN) _starved = true;
  } else if (worst < DHW_STARVE_OFF_C || recovering) { _starveSince = 0; _starved = false; }
  else if (!_starved) _starveSince = 0;

  // сколько минут бойлер греет подряд (уступка прерывает отсчёт)
  if (st.boilerHeating) { if (!_dhwSince) _dhwSince = nowMs; }
  else if (!st.dhwYield) _dhwSince = 0;

  if (st.dhwYield) {
    bool stop = !active || !_starved || st.boilerTemp < DHW_MIN_TEMP_C ||
                (nowMs - _yieldSince) >= DHW_YIELD_MIN * MIN;
    if (stop) { st.dhwYield = false; _dhwSince = 0; }
  } else if (active && _starved && _dhwSince && (nowMs - _dhwSince) >= DHW_MAX_CONT_MIN * MIN &&
             st.boilerTemp >= DHW_MIN_TEMP_C && (1.0f - st.dhwAvail) >= DHW_MIN_SHARE_FOR_YIELD) {
    st.dhwYield = true; _yieldSince = nowMs;
    if (st.dhwYieldCount < 65535) st.dhwYieldCount++;
  }
  if (!st.dhwLimitEnabled) st.dhwYield = false;

  st.dhwLimitState = !st.dhwLimitEnabled ? 0 : st.dhwYield ? 3 : (_starved ? 2 : 1);
}

// v6.5: сдвиг "эффективной" уличной температуры от прогноза и ветра (только вычисление, ничего не обучает)
float climateTeffShift(const SystemState& st) {
  float w = st.fcWeight * clampf(st.fcTrust, 0.0f, 1.0f) * st.forecast.forecastWeight;
  float shift = 0;
  if (!isnan(st.haOutdoorDelta))
    shift += w * clampf(st.haOutdoorDelta, -st.fcMaxDelta, st.fcMaxDelta);
  if (!isnan(st.haWindNowMs) && !isnan(st.windRefMs) && st.windCoef > 0) {
    float wind = st.haWindNowMs;
    if (!isnan(st.haWindAheadMs)) wind += w * (st.haWindAheadMs - st.haWindNowMs);
    shift -= st.windCoef * clampf(wind - st.windRefMs, -CLIMATE_WIND_MAX_DEV_MS, CLIMATE_WIND_MAX_DEV_MS);
  }
  return clampf(shift * st.forecast.liveWeight, -CLIMATE_TEFF_MAX_SHIFT_C, CLIMATE_TEFF_MAX_SHIFT_C);
}

void ClimateManager::alertStep(AlertState& a, bool cond, bool recovered, unsigned long nowMs, unsigned long onMs,
                               unsigned long offMs) {
  if (!a.on) {
    a.okSince = 0;
    if (cond) {
      if (!a.since) a.since = nowMs ? nowMs : 1;
      if (nowMs - a.since >= onMs) { a.on = true; a.okSince = 0; }
    } else a.since = 0;
  } else {
    if (recovered) {
      if (!a.okSince) a.okSince = nowMs ? nowMs : 1;
      if (nowMs - a.okSince >= offMs) { a.on = false; a.since = 0; a.okSince = 0; }
    } else a.okSince = 0;
  }
}

// v6.5: тревоги для уведомлений (логика на RP, HA только пересылает)
void ClimateManager::updateAlerts(SystemState& st, unsigned long nowMs) {
  const unsigned long MIN = 60000UL;
  // 0: нет горячей воды - бойлер долго холодный (датчик жив)
  float tb = st.boilerTemp;
  bool haveB = !isnan(tb);
  alertStep(_alBoiler, haveB && tb < st.alBoilerColdC, haveB && tb >= st.alBoilerColdC + 5.0f, nowMs,
            st.alBoilerMin * MIN, ALERT_BOILER_OK_MIN * MIN);
  // 1: дом не прогревается - худшая зона заметно холоднее уставки при включённом отоплении
  float worst = -99.0f;
  for (uint8_t z = 0; z < ZONE_COUNT; z++) {
    float sp = st.zoneEffectiveSetpoint[z], t = st.zoneControlTemp[z];
    if (isnan(sp) || isnan(t)) continue;
    if (sp - t > worst) worst = sp - t;
  }
  bool heatOk = st.heatingEnabled && !st.floorHeatingBlocked && worst > -90.0f;
  float houseOk = st.alHouseColdC - 1.0f; if (houseOk < 0.5f) houseOk = 0.5f;
  alertStep(_alHouse, heatOk && worst >= st.alHouseColdC, !heatOk || worst < houseOk, nowMs,
            st.alHouseMin * MIN, ALERT_HOUSE_OK_MIN * MIN);
  st.alertBits = (_alBoiler.on ? 1 : 0) | (_alHouse.on ? 2 : 0);
}

// v6.5: ветер ("обычный" ветер), обучение доверия к прогнозу, общая мощность, итоговый сдвиг температуры
void ClimateManager::updateForecast(SystemState& st, unsigned long nowMs) {
  // Удержанное значение после обрыва датчика пригодно для краткого
  // продолжения работы, но не как наблюдение для обучения.
  bool observed = st.outdoorSource == 1 ? uint32_t(nowMs - _outLastGoodMs) < 60000U
                                        : st.outdoorSource == 2;
  _forecastLearning.update(st, nowMs, observed);
  // обычный ветер: медленное среднее, шаг раз в минуту
  if (!isnan(st.haWindNowMs)) {
    if (isnan(st.windRefMs)) { st.windRefMs = st.haWindNowMs; _windLastMs = nowMs; }
    else if (nowMs - _windLastMs >= 60000UL) {
      _windLastMs = nowMs;
      st.windRefMs += (st.haWindNowMs - st.windRefMs) * (1.0f / (CLIMATE_WIND_REF_TAU_H * 60.0f));
    }
  }
  // общая мощность отопления - среднее по зонам
  float d = 0; uint8_t na = 0;
  for (uint8_t z = 0; z < ZONE_COUNT; z++) {
    if (st.zoneModeRequested[z] & ZONE_INACTIVE_BIT) continue;   // v6.8
    d += isnan(st.zoneDutyPct[z]) ? 0.0f : st.zoneDutyPct[z]; na++;
  }
  st.totalDutyPct = na ? d / na : 0.0f;
  st.climateTeffShift = climateTeffShift(st);
}

void ClimateManager::update(SystemState& st, const SensorHub& sensors, unsigned long nowMs) {
  updateDhwAvail(st, nowMs);
  updateDhwLimit(st, nowMs);
  updateAlerts(st, nowMs);
  updateOutdoor(st, sensors, nowMs);
  updateForecast(st, nowMs);
  _solar.update(st, nowMs);
  _house.update(st, nowMs);
  float prog = 0; uint8_t np = 0;
  for (uint8_t z = 0; z < ZONE_COUNT; z++) {
    if (st.zoneModeRequested[z] & ZONE_INACTIVE_BIT) continue;   // v6.8
    prog += _zone[z].progressPct(); np++;
  }
  st.learnProgressPct = np ? prog / np : 0.0f;
  updateStore(st, nowMs);
}
