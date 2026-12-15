#pragma once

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

}  // namespace ventilation
