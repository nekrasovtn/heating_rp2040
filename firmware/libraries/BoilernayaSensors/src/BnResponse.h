#pragma once
#include <stdint.h>
#include <math.h>

// Volatile, per-room system identification. Fit dT/dt = gain * filtered
// demand - loss * (Tin - Tout). Estimate emitter time constant by comparing
// fits, not by timing the first quantised change of a DS18B20.
struct BnRoom {
  struct Fit {
    float x = 0, filtered = 0, sum = 0, xx = 0, xd = 0, xy = 0;
  } f[6];
  float temp = 0, seconds = 0, start = NAN, last = NAN, gradient = 0;
  float dd = 0, dy = 0, yy = 0, weight = 0;
  uint32_t lastMs = 0, learnedMs = 0;
  uint16_t heat = 0, cool = 0, lag = 0;
  uint8_t quality = 0;
  bool active = false;
  void interrupt() {
    start = NAN;
    active = false;
    seconds = gradient = 0;
    for (auto &v : f) v.sum = 0;
  }
  void observe(float t, float outside, bool on, float dt, uint32_t now, bool usable, bool shaded = true) {
    constexpr int tau[] = {10, 30, 60, 90, 120, 180};
    if (learnedMs && uint32_t(now - learnedMs) > 48UL*3600000) *this = BnRoom{};
    if (!usable || !isfinite(t) || !isfinite(outside) || t < 5 || t > 38 ||
        t-outside < 5 || t-outside > 80 || !(dt > 0 && dt <= 30) ||
        (active && (uint32_t(now-lastMs) > 30000 || fabsf(t-last) > 0.6f))) {
      interrupt();
      return;
    }
    if (!active) {
      start = temp = t;
      for (auto &v : f) v.x = v.filtered = 0.5f;
    }
    // Apply identical smoothing to input and output to reduce quantisation noise.
    const float alpha = dt/(600+dt);
    temp += alpha*(t-temp);
    active = true;
    last = t;
    lastMs = now;
    for (int i=0; i<6; ++i) {
      auto &v = f[i];
      v.x += (float(on)-v.x) * dt/(tau[i]*60.f+dt);
      v.filtered += alpha*(v.x-v.filtered);
      v.sum = shaded ? v.sum + dt*v.filtered : 0;
    }
    if (!shaded) {
      start = temp;
      seconds = gradient = 0;
      return;
    }
    gradient += dt*(t-outside);
    seconds += dt;
    if (seconds < 1200) return;
    const float d = gradient/seconds, y = (temp-start)*3600/seconds;
    if (fabsf(y) > 3) { interrupt(); return; }
    constexpr float decay = 0.992f;
    dd = dd*decay + d*d;
    dy = dy*decay + d*y;
    yy = yy*decay + y*y;
    weight = weight*decay + 1;
    float best = 0, warm = 0, cold = 0;
    int minutes = 0;
    for (int i=0; i<6; ++i) {
      auto &v = f[i];
      const float x = v.sum/seconds;
      v.sum = 0;
      v.xx = decay*v.xx + x*x;
      v.xd = decay*v.xd + x*d;
      v.xy = decay*v.xy + x*y;
      const float det = v.xx*dd-v.xd*v.xd;
      if (weight < 22 || det < 0.002f*weight*dd || yy < 0.05f) continue;
      const float gain = (v.xy*dd-dy*v.xd)/det;
      const float loss = (v.xy*v.xd-dy*v.xx)/det;
      const float score = (gain*v.xy-loss*dy)/yy;
      if (score > best && gain > 0 && gain <= 6 && loss > 0 && loss <= 0.2f) {
        best = score;
        cold = loss*d;
        warm = gain-cold;
        minutes = tau[i];
      }
    }
    quality = uint8_t(lroundf(fminf(best,1)*100));
    lag = quality >= 25 ? minutes : 0;
    heat = lag && warm >= 0.05f ? lroundf(60/warm) : 0;
    cool = lag && cold >= 0.05f ? lroundf(60/cold) : 0;
    learnedMs = now;
    seconds = gradient = 0;
    start = temp;
  }
  int horizon() const {
    // A weak or unexcited fit must not take control of the weather horizon.
    if (!active || quality < 45 || !heat || !cool) return 0;
    int h = (lag + (heat < cool ? heat : cool)/2 + 30)/60;
    return h < 1 ? 1 : h > 6 ? 6 : h;
  }
};

#include "BnTransient.h"

struct BnResponse {
  BnTransient transient[ZONE_COUNT];
  BnRoom room[ZONE_COUNT];
  float weatherDelta[ZONE_COUNT]{};
  bool group = false;
  uint8_t vent = 0; // 0 unavailable, 1 idle, 2 requested, 3 safety alarm
  uint32_t ventMs = 0, configMs = 0;
  uint16_t starts = 0;
  int recommended() const {
    int a[ZONE_COUNT], n = 0;
    for (auto &r : room) {
      int h = r.horizon();
      if (!h) continue;
      int i = n++;
      while (i && a[i-1] > h) { a[i] = a[i-1]; --i; }
      a[i] = h;
    }
    return n ? (a[(n-1)/2] + a[n/2] + 1)/2 : 0;
  }
  void expire(uint32_t now) {
    if (uint32_t(now-ventMs) > 30000UL) vent = 0;
    if (uint32_t(now-configMs) > 90000UL) group = false;
  }
  template<class S> void encode(const S& s, uint16_t *p) const {
    for (int i=0; i<ZONE_COUNT; ++i) {
      const auto &r = room[i];
      *p++ = r.active ? r.heat : 0;
      *p++ = r.active ? r.cool : 0;
      *p++ = r.active ? r.lag : 0;
      *p++ = r.active ? r.quality : 0;
      // Priority follows the interlocks; no inferred burner state.
      uint16_t why = s.zoneModeRequested[i]&ZONE_INACTIVE_BIT ? 1 :
        s.zoneSensorBlocked[i] ? 2 : s.zoneFloorLimited[i] ? 3 :
        !s.heatingEnabled || s.floorHeatingBlocked ? 4 :
        s.dhwBlocked || s.boilerHeating || s.valve3wPosition != 0 ? 5 :
        !isfinite(s.zoneControlTemp[i]) ? 6 :
        transient[i].paused() ? transient[i].reason :
        s.zonePredTemp[i] > s.zoneEffectiveSetpoint[i] && s.zonePredTemp[i] > s.zoneControlTemp[i] ? 7 :
        s.zoneFfPct[i] > 0.05f ? (weatherDelta[i] > 0.05f ? 8 :
          weatherDelta[i] < -0.05f ? 9 : 10) : 0;
      *p++ = (why << 8) | uint16_t(lroundf(fmaxf(0,fminf(100,s.zoneDutyPct[i]))));
    }
    *p++ = starts;
    *p++ = vent;
    *p++ = group;
    *p = recommended();
  }
};
