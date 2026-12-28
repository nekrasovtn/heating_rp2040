#pragma once

#include <cstdint>
#include <cmath>
#include <string>

namespace ventilation {

// Flow through the free duct area, using mean velocity across that area.
inline float airflow(float velocity_m_s, float area_m2) {
  if (!std::isfinite(velocity_m_s) || velocity_m_s < 0 ||
      !std::isfinite(area_m2) || area_m2 <= 0) return NAN;
  return velocity_m_s * area_m2 * 3600.0f;
}

inline float measured_airflow(float flow_m3_h) {
  if (!std::isfinite(flow_m3_h) || flow_m3_h < 0) return NAN;
  return flow_m3_h;
}

inline float nominal_airflow(bool requested, float fan_flow_m3_h, float leakage_m3_h) {
  const float flow = requested ? fan_flow_m3_h : leakage_m3_h;
  if (!std::isfinite(flow) || flow < 0 || (requested && flow == 0)) return NAN;
  return flow;
}

inline float airflow_for_method(const std::string &method, bool requested,
                                float measured_flow_m3_h, float velocity_m_s,
                                float area_m2, float fan_flow_m3_h,
                                float leakage_m3_h) {
  if (method == "По расходомеру HA") return measured_airflow(measured_flow_m3_h);
  if (method == "По скорости и сечению") return airflow(velocity_m_s, area_m2);
  if (method == "По производительности вентилятора")
    return nominal_airflow(requested, fan_flow_m3_h, leakage_m3_h);
  return NAN;
}

inline float changes_per_hour(float flow_m3_h, float volume_m3) {
  if (!std::isfinite(flow_m3_h) || flow_m3_h < 0 ||
      !std::isfinite(volume_m3) || volume_m3 <= 0) return NAN;
  return flow_m3_h / volume_m3;
}

// Sensible heating load of outdoor replacement air at standard air density.
inline float heating_loss_w(float flow_m3_h, float indoor_c, float supply_c) {
  if (!std::isfinite(flow_m3_h) || flow_m3_h < 0 ||
      !std::isfinite(indoor_c) || !std::isfinite(supply_c)) return NAN;
  return 0.335f * flow_m3_h * std::fmax(0.0f, indoor_c - supply_c);
}

inline bool in_schedule(unsigned minute, unsigned start, unsigned end) {
  if (minute >= 1440 || start >= 1440 || end >= 1440 || start == end) return false;
  return start < end ? minute >= start && minute < end : minute >= start || minute < end;
}

inline bool pulse(unsigned elapsed_minutes, unsigned run_minutes, unsigned idle_minutes) {
  if (!run_minutes || run_minutes > 1440 || idle_minutes > 1440) return false;
  return elapsed_minutes % (run_minutes + idle_minutes) < run_minutes;
}

inline bool has_mode(const std::string &modes, const std::string &wanted) {
  size_t start = 0;
  while (start <= modes.size()) {
    size_t end = modes.find(" + ", start);
    if (end == std::string::npos) end = modes.size();
    if (modes.compare(start, end - start, wanted) == 0) return true;
    start = end + 3;
  }
  return false;
}

inline bool humidity_request(float humidity, float threshold, float hysteresis, bool latched) {
  if (!std::isfinite(humidity) || !std::isfinite(threshold) || !std::isfinite(hysteresis)) return false;
  if (humidity >= threshold) return true;
  if (humidity <= threshold - hysteresis) return false;
  return latched;
}

inline bool mode_request(const std::string &selected, bool presence, bool activity,
                         float humidity, float humidity_threshold, float humidity_hysteresis,
                         bool humidity_latched, bool time_valid, unsigned minute,
                         unsigned start, unsigned end, unsigned elapsed,
                         unsigned run, unsigned idle) {
  if (selected == "Выключено") return false;
  const std::string &modes = selected;
  if (has_mode(modes, "Непрерывно") || (has_mode(modes, "По присутствию") && presence) ||
      (has_mode(modes, "По активности") && activity)) return true;
  const bool scheduled = has_mode(modes, "По времени");
  bool pulsed = has_mode(modes, "Импульсный");
  if (scheduled && time_valid && in_schedule(minute, start, end)) {
    if (!pulsed) return true;
    elapsed = (minute + 1440 - start) % 1440;
  } else if (scheduled) {
    pulsed = false;
  }
  if (pulsed && pulse(elapsed, run, idle)) return true;
  return has_mode(modes, "По влажности") &&
      humidity_request(humidity, humidity_threshold, humidity_hysteresis, humidity_latched);
}

}  // namespace ventilation

// Sensible power only. Air temperatures around the core exclude both heaters.
namespace ventilation {
struct Recovery {
  float supply_eff = NAN, exhaust_eff = NAN, recovered = NAN, residual = NAN;
  float preheat = NAN, imbalance = NAN, gross = NAN, exhaust_power = NAN;
};
inline Recovery recovery(float outdoor, float inlet, float supply, float extract,
                         float discharge, float qs, float qe) {
  Recovery r;
  if (!(qs > 0 && qe > 0 && qs <= 5000 && qe <= 5000)) return r;
  r.imbalance = 100.f*(qs-qe)/fmaxf(qs,qe);
  constexpr float k = 0.335f; // rho * cp / 3600, W/(m³/h K)
  const float span = extract-inlet;
  if (fabsf(span) >= 3) {
    r.supply_eff = 100*(supply-inlet)/span;
    r.exhaust_eff = 100*(extract-discharge)/span;
  }
  r.recovered = k*qs*(supply-inlet);
  r.exhaust_power = k*qe*(extract-discharge);
  r.preheat = k*qs*(inlet-outdoor);
  // Approximate unbalanced extra extract as infiltration at outdoor T.
  r.gross = k*fmaxf(qs,qe)*(extract-outdoor);
  r.residual = r.gross-r.recovered-r.preheat;
  return r;
}

// Monitor and demand interface only. Interlocks, run-on and frost protection
// belong to the local certified controller, not to an HA state or an ESP relay.
struct Hrv {
  enum { Outdoor, Inlet, Supply, Extract, Discharge, Qs, Qe, Return, Permit,
         Frost, Contact, SupplyFilter, ExtractFilter, Count };
  float v[Count]{};
  uint32_t received = 0, stamp = 0;
  bool water = false, fresh = false;
  bool wired = false, healthy = false, call = false;
  Recovery metrics;
  uint8_t signal = 0;
  const char *status = "Нет данных";

  bool read(const std::string &x, uint32_t epoch, uint32_t now) {
    if (x.compare(0,3,"R1,") != 0 || !epoch) return false;
    size_t pos = 3;
    uint32_t ts = 0;
    float values[Count];
    for (int i = -1; i < Count; ++i) {
      bool neg = pos < x.size() && x[pos]=='-';
      if (neg) ++pos;
      size_t first = pos;
      uint32_t n = 0;
      while (pos < x.size() && x[pos]>='0' && x[pos]<='9') {
        uint32_t digit = x[pos++]-'0';
        if (n > (UINT32_MAX-digit)/10) return false;
        n = n*10+digit;
      }
      if (pos == first || (i+1 == Count ? pos != x.size() : pos >= x.size() || x[pos++]!=',')) return false;
      if (i < 0) {
        if (neg || n <= stamp || n > epoch+3 || epoch > n+20) return false;
        ts = n;
      } else {
        if (n == 999999 && !neg) { values[i] = NAN; continue; }
        if (i == Qs || i == Qe || i >= SupplyFilter) {
          if (neg || n > 50000) return false;
        } else if (i >= Permit && i <= Contact) {
          if (neg || (n != 0 && n != 10)) return false;
        } else if (n > (neg ? 600u : 1200u)) return false;
        values[i] = (neg ? -1.f : 1.f)*n/10;
      }
    }
    for (int i=0; i<Count; ++i) v[i] = values[i];
    stamp = ts;
    received = now;
    return true;
  }
  void update(uint32_t now, const std::string &heater, float target, float minReturn) {
    fresh = stamp && uint32_t(now-received) < 40000;
    if (!fresh) stamp = 0;
    metrics = Recovery{};
    signal = 0;
    status = "Нет свежих данных";
    const bool local = wired && heater.find("Водяной") == 0;
    if ((!fresh && !local) || heater == "Выключено") {
      water = false;
      if (heater == "Выключено") status = "Выключено";
      return;
    }
    const bool bare = heater == "Без нагревателя";
    float inlet = bare ? v[Outdoor] : v[Inlet];
    if (fresh) metrics = recovery(v[Outdoor], inlet, v[Supply], v[Extract], v[Discharge], v[Qs], v[Qe]);
    if (bare) { signal = 1; status = "Только рекуперация"; water = false; return; }
    const bool electric = heater == "Электрический";
    if ((local && !healthy) || (fresh && (v[Frost] == 1 ||
        (!electric && std::isfinite(v[Return]) && v[Return] <= minReturn)))) {
      status = local && !healthy ? "Нет разрешения установки" : "Риск замерзания";
      signal = 3;
      water = false;
      return;
    }
    if (local) {
      water = call;
      signal = call ? 2 : 1;
      status = call ? "Запрос по контакту" : "Контакт · ожидание";
      return;
    }
    if (v[Permit] != 1 || v[Frost] != 0 || (!electric && !std::isfinite(v[Return]))) {
      status = "Проверьте защиты и датчики";
      water = false;
      return;
    }
    if (electric) {
      water = false;
      status = v[Qs] > 0 ? "Электронагрев · штатный регулятор" : "Нет подтверждения расхода";
      signal = 1;
      return;
    }
    if (std::isfinite(v[Contact])) water = v[Contact] == 1;
    else if (std::isfinite(inlet) && std::isfinite(target) && v[Qs] > 0) {
      if (inlet <= target-0.5f) water = true;
      if (inlet >= target+0.5f) water = false;
    } else {
      water = false;
      status = "Нет расхода или температуры";
      return;
    }
    signal = water ? 2 : 1;
    status = water ? "Запрос тепла" : "Ожидание";
  }
};
inline Hrv &hrv() { static Hrv v; return v; }

// Display only. Percentages are setpoints, never measurements of flow.
inline std::string fan_reference(const std::string &mode, float pct) {
  if (!(pct >= 0 && pct <= 100)) return "—";
  if (mode == "Ступени") return std::to_string(pct == 0 ? 0 : pct <= 33 ? 1 : pct <= 66 ? 2 : 3);
  if (mode == "0–10 В") return std::to_string(int(pct)/10) + "," + std::to_string(int(pct)%10) + " В";
  return std::to_string(int(pct)) + "%";
}
} // namespace ventilation
