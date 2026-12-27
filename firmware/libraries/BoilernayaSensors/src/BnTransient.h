#pragma once
#include <math.h>
#include <stdint.h>

// Per-zone, volatile and independent of HA. These are patterns in the air
// measurement, not a sensor for occupancy, an open window or a fireplace.
struct BnTransient {
  enum Reason : uint8_t { Normal=0, Gain=11, Cooling=12, Drop=13, Spike=14 };
  float history[13]{}, target = NAN, peak = 0;
  uint32_t sampleAt = 0, lastAt = 0, eventAt = 0, peakAt = 0;
  uint8_t count = 0, head = 0, reason = Normal;
  float lead = 0;
  bool paused() const { return reason != Normal; }
  void clear() { count = head = reason = 0; target = NAN; lead = 0; }

  void update(float air, float sp, float dt, uint32_t now, bool enabled, uint16_t lookMinutes, bool sunny=false) {
    if (!enabled || !isfinite(air) || !isfinite(sp) || !(dt > 0 && dt <= 30)) {
      clear();
      return;
    }
    if (!count || now-lastAt > 30000 || fabsf(sp-target) > .05f) {
      clear();
      target = sp;
      sampleAt = lastAt = now;
      history[0] = air;
      count = head = 1;
      return;
    }
    lastAt = now;
    // A previous downward trend must never override a fresh rise.
    if (!lookMinutes || air > history[(head+12)%13]) lead = 0;
    if (now-sampleAt < 60000) return;
    sampleAt = now;
    // Compare with 1, 5 and 13 minutes ago, before overwriting the oldest slot.
    const bool full = count == 13;
    const float jump = air-history[(head+12)%13];
    const float delta = air-history[(head+13-count)%13];
    const float shortDelta = count >= 5 ? air-history[(head+8)%13] : 0;
    history[head] = air;
    head = (head+1)%13;
    if (count < 13) ++count;
    lead = 0;
    const float excess = air-sp;
    // Slow heating in sunlight is expected. Let the solar model observe it.
    // The existing spike and rapid cooling guards stay active in daylight.
    if (sunny && reason == Gain && delta < .5f) reason = Normal;
    const bool warm = reason == Gain || reason == Spike || reason == Cooling;
    const bool falling = shortDelta <= -.25f || jump <= -.375f || (full && delta <= -.375f);
    if (falling && (!warm || excess < -.15f)) {
      if (reason != Drop) eventAt = now;
      reason = Drop;
    } else if (excess > .05f && (jump >= .375f || (shortDelta >= .5f && excess > .15f))) {
      if (!warm) eventAt = now;
      reason = Spike;
      peakAt = now;
      peak = air;
    } else if (warm) {
      if (air > peak) { peak = air; peakAt = now; }
      if (peak-air >= .125f && shortDelta < -.03f) reason = Cooling;
      if (excess >= .1f && delta >= .125f && reason == Cooling) {
        reason = Gain;
        peakAt = now;
        peak = air;
      }
      if (reason == Cooling && full && jump <= 0 && lookMinutes && excess > 0 && excess < .3f && delta < -.05f) {
        // Only relax anticipation while approaching target from above.
        lead = fminf(.24f, -delta * fminf(float(lookMinutes),30.f)/13.f);
      }
      if (now-eventAt >= 6UL*3600000 || (now-peakAt > 1200000 && excess < .05f) ||
          (now-peakAt > 3600000 && fabsf(delta) < .06f)) { reason = Normal; lead = 0; }
    } else if (reason == Drop) {
      if (now-eventAt >= 1800000 || (now-eventAt >= 600000 && shortDelta >= 0)) reason = Normal;
    } else if (full && delta >= (sunny ? .5f : .125f) && excess >= .125f) {
      reason = Gain;
      peakAt = eventAt = now;
      peak = air;
    }
  }
  // Under sustained sunshine the normal controller needs to shed heat.
  // Keep the learning pause but allow normal integral correction and taper.
  template<class S> bool solarGain(const S& s) const {
    return s.solarIdx >= 5 || (s.solarActual == 1 && s.haSolarAheadIdx >= 5);
  }
  bool limitI(float error) const {
    // Leave positive demand available during recovery. Never suspend heating.
    return paused() && reason != Drop && error < 0;
  }
};
