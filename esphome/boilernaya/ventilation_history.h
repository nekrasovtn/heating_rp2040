#pragma once

// Почасовой журнал в энергонезависимой памяти ESP32 (NVS), как у оксидайзера.
// 720 ячеек = 30 суток; интеграция забирает их после восстановления связи.
#include <cmath>
#include <cstdint>
#include <cstring>
#include "esphome/core/hal.h"
#include "esphome/core/preferences.h"
#include "esphome/components/api/custom_api_device.h"

namespace ventilation {

constexpr uint32_t HISTORY_MAGIC = 0x56454E31;  // VEN1
constexpr size_t HISTORY_HOURS = 720;

struct HistoryHour {
  uint32_t hour{0};  // Unix-час; номер ячейки = hour % 720
  float flow_sum{0};
  float ach_sum{0};
  float loss_sum{0};
  uint32_t run_seconds{0};
  uint16_t flow_count{0};
  uint16_t ach_count{0};
  uint16_t loss_count{0};
  uint16_t reserved{0};

  static float mean(float sum, uint16_t count) { return count ? sum / count : NAN; }
};

struct HistoryData {
  uint32_t magic{HISTORY_MAGIC};
  HistoryHour rows[HISTORY_HOURS];
};

class History {
 public:
  void setup() {
    pref_ = esphome::global_preferences->make_preference<HistoryData>(
        esphome::fnv1_hash("ventilation_history_v1"), true);
    // Журнал ~17 КБ: читаем прямо в статический объект, не занимая стек задачи ESP32.
    if (pref_.load(&data_) && data_.magic == HISTORY_MAGIC) return;
    memset(&data_, 0, sizeof(data_));
    data_.magic = HISTORY_MAGIC;
  }

  void sample(uint32_t epoch, bool time_valid, float flow, float ach, float loss, bool requested) {
    if (!time_valid || epoch < 1577836800UL) return;  // нет достоверной даты — не портим журнал
    const uint32_t hour = epoch / 3600;
    HistoryHour &row = data_.rows[hour % HISTORY_HOURS];
    if (row.hour != hour) {
      row = HistoryHour{};
      row.hour = hour;
    }
    add_(flow, row.flow_sum, row.flow_count);
    add_(ach, row.ach_sum, row.ach_count);
    add_(loss, row.loss_sum, row.loss_count);
    if (requested) row.run_seconds += 60;
    dirty_ = true;
    save_();
  }

  uint32_t latest_hour() const {
    uint32_t latest = 0;
    for (const auto &row : data_.rows) if (row.hour > latest) latest = row.hour;
    return latest;
  }

  // Следующий завершённый час для отправки; порядок ячеек не важен, HA сортирует ряд.
  const HistoryHour *next(int &cursor, uint32_t current_hour) {
    for (int i = cursor + 1; i < static_cast<int>(HISTORY_HOURS); i++) {
      const HistoryHour &row = data_.rows[i];
      if (row.hour && row.hour < current_hour && current_hour - row.hour <= HISTORY_HOURS &&
          (row.flow_count || row.ach_count || row.loss_count || row.run_seconds)) {
        cursor = i;
        return &row;
      }
    }
    cursor = static_cast<int>(HISTORY_HOURS);
    return nullptr;
  }

 private:
  static void add_(float value, float &sum, uint16_t &count) {
    if (!std::isfinite(value) || count == 65535) return;
    sum += value;
    count++;
  }

  void save_() {
    const uint32_t now = (esphome::millis)();
    if (!dirty_ || now - last_save_ms_ < 600000UL) return;  // бережём flash: не чаще 10 минут
    pref_.save(&data_);
    esphome::global_preferences->sync();
    last_save_ms_ = now;
    dirty_ = false;
  }

  HistoryData data_{};
  esphome::ESPPreferenceObject pref_;
  uint32_t last_save_ms_{0};
  bool dirty_{false};
};

}  // namespace ventilation

inline ventilation::History &ventilation_history() {
  static ventilation::History history;
  return history;
}
