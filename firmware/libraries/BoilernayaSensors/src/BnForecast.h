#pragma once
#include <stdint.h>
#include <math.h>

// Configured by the controller's config.h. No wall clock required on RP2040.
// A legacy ESP exposes just dT and two winds, with no age or horizon.
struct BnForecast {
  static constexpr uint16_t Magic = 0xF101;
  static constexpr uint16_t Words = 14;  // 0x0052..0x005f, one RTU response
  static constexpr uint16_t Missing = 0x7fff;
  uint32_t source = 0, received = 0, target = 0;
  uint32_t sampledMs = 0;
  uint16_t horizonMin = FC_LEARN_HORIZON_MIN;
  uint16_t ageAtSample = 0;
  float liveWeight = 1, forecastWeight = 1;

  bool extended() const { return target != 0; }
  uint32_t elapsed(uint32_t now) const {
    // Loop timestamp may be just before the RTU read. Subtract modulo 2^32.
    uint32_t d = now - sampledMs;
    return d > UINT32_MAX - 60000U ? 0 : d;
  }
  static float fade(uint32_t age, uint32_t full, uint32_t end) {
    return age <= full ? 1.f : age >= end ? 0.f : float(end - age) / float(end - full);
  }
  static float wind(uint16_t word) { return word <= 600 ? word * 0.1f : NAN; }
  static float delta(uint16_t word) {
    int16_t v = (int16_t)word;
    return v >= -200 && v <= 200 ? v * 0.1f : NAN;
  }
  static uint32_t pair(const uint16_t *p) { return (uint32_t(p[0]) << 16) | p[1]; }

  template<class State>
  bool read(State& s, const uint16_t* r, uint32_t now) {
    const uint32_t origin = pair(r + 6), rx = pair(r + 8), due = pair(r + 12);
    if (r[3] != Magic || r[5] < 1 || r[5] > 6 || r[10] >= 10800 || r[11] >= 900 ||
        due < 1577836800U + r[5] * 3600U || r[2] > 200 ||
        (r[0] != Missing && r[0] > 600) || (r[1] != Missing && r[1] > 600) ||
        (r[4] != Missing && !isfinite(delta(r[4])))) return false;
    const uint32_t sample = due - r[5] * 3600U;
    if (rx > sample || (rx && sample - rx > r[10]) ||
        (!rx && (r[4] != Missing || r[1] != Missing || r[10]))) return false;
    uint32_t ageMs = r[11] * 1000U;
    // A repeating (even frozen) ESP response cannot renew the same HA sample.
    if (due == target && origin == source && horizonMin == r[5] * 60U) {
      uint32_t local = elapsed(now);
      if (local >= 900000U) return false;
      if (local > ageMs) ageMs = local;
    }
    source = origin;
    horizonMin = r[5] * 60U;
    target = due;
    received = rx;
    sampledMs = now - ageMs;
    ageAtSample = r[10];
    s.haOutdoorDelta = delta(r[4]);
    s.haWindNowMs = wind(r[0]);
    s.haWindAheadMs = wind(r[1]);
    s.windCoef = r[2] * 0.01f;
    refresh(s, now);
    return true;
  }

  template<class State>
  void refresh(State& s, uint32_t now) {
    if (!extended()) return;
    uint32_t age = elapsed(now) / 1000U;
    liveWeight = fade(age, 300, 900);
    forecastWeight = received ? fade(ageAtSample + age, 7200, 10800) : 0;
    if (liveWeight == 0) s.haWindNowMs = NAN;
    if (liveWeight == 0 || forecastWeight == 0) s.haWindAheadMs = s.haOutdoorDelta = NAN;
  }
};

// Trust is fitted only against observations from one source and one horizon.
// These transient samples are not part of the persisted zone calibration.
class BnForecastLearning {
  static constexpr uint32_t StepMs = FC_LEARN_SAMPLE_MIN * 60000U;
  static constexpr unsigned Capacity = 1 + 360 / FC_LEARN_SAMPLE_MIN;
  struct Sample { uint32_t start, delayMs; float predicted, outdoor; };
  Sample samples[Capacity]{};
  unsigned count = 0;
  uint32_t lastMs = 0, source = 0;
  uint16_t horizon = 0;
  uint8_t sensor = 0;
  bool have = false, extended = false;
  float xy = 0, xx = 0;
public:
  template<class State>
  void reset(State& s) {
    have = false;
    count = 0;
    xy = xx = 0;
    s.fcLearnN = 0;
    s.fcTrust = FC_LEARN_PRIOR_TRUST;
  }

  template<class State>
  void update(State& s, uint32_t now, bool observed) {
    auto& f = s.forecast;
    f.refresh(s, now);
    if (extended != f.extended() || source != f.source || horizon != f.horizonMin ||
        (sensor && s.outdoorSource && sensor != s.outdoorSource)) {
      if (source != f.source || extended != f.extended()) s.windRefMs = NAN;
      reset(s);
    }
    extended = f.extended();
    source = f.source;
    horizon = f.horizonMin;
    if (s.outdoorSource) sensor = s.outdoorSource;

    if (!isfinite(s.outdoorTemp) || !isfinite(s.haOutdoorDelta) || !s.outdoorSource) {
      count = 0;
      have = false;
      return;
    }

    // Consume mature samples BEFORE insertion, including at the 6 h boundary.
    unsigned keep = 0;
    for (unsigned i = 0; i < count; ++i) {
      const auto& item = samples[i];
      uint32_t age = now - item.start;
      if (age < item.delayMs) samples[keep++] = item;
      else if (age - item.delayMs < 300000U) {
        if (!observed) { samples[keep++] = item; continue; }
        float actual = s.outdoorTemp - item.outdoor;
        xy = xy * FC_LEARN_FORGET + item.predicted * actual;
        xx = xx * FC_LEARN_FORGET + item.predicted * item.predicted;
        if (s.fcLearnN < 65000) ++s.fcLearnN;
      }
    }
    count = keep;
    uint32_t ageMs = extended ? f.elapsed(now) : 0;
    if (observed && ageMs <= 300000U && f.forecastWeight == 1 &&
        fabsf(s.haOutdoorDelta) >= FC_LEARN_MIN_PRED_C &&
        (!have || now - lastMs >= StepMs) && count < Capacity) {
      samples[count++] = {now, horizon * 60000U - ageMs, s.haOutdoorDelta, s.outdoorTemp};
      lastMs = now;
      have = true;
    }
    float t = (xy + FC_LEARN_PRIOR_WEIGHT * FC_LEARN_PRIOR_TRUST) / (xx + FC_LEARN_PRIOR_WEIGHT);
    s.fcTrust = fminf(1, fmaxf(0, t));
  }
};
