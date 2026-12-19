#include "panel.h"
#include "esphome/components/api/api_connection.h"
#include "esphome/components/api/homeassistant_service.h"

#include "esphome/core/hal.h"
#include "esphome/core/log.h"
#include <algorithm>
#include <cerrno>
#include <cctype>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <map>
#include <sstream>
#include <ctime>
#include <sys/stat.h>
#include <sys/time.h>

namespace {
time_t ha_epoch = 0;
uint64_t ha_sync_ms = 0;

int set_panel_time(const timeval *value) {
  if (!value || value->tv_sec < 1546300800) {
    errno = EINVAL;
    return -1;
  }
  ha_epoch = value->tv_sec;
  ha_sync_ms = esphome::millis_64();
  return 0;
}

bool is_home_assistant(esphome::api::APIConnection &client) {
  return client.is_authenticated() && !client.is_marked_for_removal() &&
         std::string_view(client.get_name()).starts_with("Home Assistant");
}
}  // namespace

// Store ESPHome's HA time response in the panel process. The Linux clock can
// be unset, glibc rejects the timeval + timezone combination, and changing the
// system clock would require privileges the UI does not need.
extern "C" int __wrap_settimeofday(const timeval *value, const struct timezone *) {
  return set_panel_time(value);
}

// The ARM Linux build uses glibc's 64-bit time ABI.
extern "C" int __wrap___settimeofday64(const timeval *value, const struct timezone *) {
  return set_panel_time(value);
}

namespace esphome::boiler_panel {
static const char *const TAG = "boiler_panel";

namespace {
float parse_number(const std::string &text) {
  if (text.empty()) return NAN;
  char *end = nullptr;
  const float value = strtof(text.c_str(), &end);
  if (end == text.c_str() || *end != '\0' || !std::isfinite(value)) return NAN;
  return value;
}

std::string fmt(float number, int decimals = 1, const char *suffix = "") {
  if (!std::isfinite(number)) return "—";
  char buffer[48];
  snprintf(buffer, sizeof(buffer), "%.*f%s", decimals, number == 0 ? 0.0f : number, suffix);
  for (char *p = buffer; *p; ++p) if (*p == '.') *p = ',';
  return buffer;
}

std::string wire_float(float number) {
  char buffer[32];
  snprintf(buffer, sizeof(buffer), "%.2f", number);
  return buffer;
}

bool due(uint32_t now, uint32_t deadline) {
  return deadline != 0 && static_cast<int32_t>(now - deadline) >= 0;
}

}  // namespace

float Metric::number() const {
  if (entity.starts_with("binary_sensor.")) {
    if (state == "on") return 1;
    if (state == "off") return 0;
  }
  return parse_number(state);
}
bool Metric::available() const { return !state.empty() && state != "unavailable" && state != "unknown"; }
void Metric::sample() { sample(number()); }
void Metric::sample(float value) {
  history[history_next] = value;
  history_next = (history_next + 1) % history.size();
  history_size = std::min<int>(history_size + 1, history.size());
}

void Zone::sample_temperature(float temperature, bool heating) {
  heating_history[temperature_history.history_next] = heating;
  temperature_history.sample(temperature);
}

void Panel::add_metric(std::string key, std::string entity, std::string attribute) {
  metrics_.push_back(Metric{std::move(key), std::move(entity), {}, std::move(attribute)});
}

void Panel::add_zone(std::string name, std::string entity, std::string power_entity,
                      std::string air_entity, std::string floor_entity,
                      float minimum, float maximum, float step, bool boiler) {
  Zone zone;
  zone.name = std::move(name);
  zone.entity = std::move(entity);
  zone.power_entity = std::move(power_entity);
  zone.air_entity = std::move(air_entity);
  zone.floor_entity = std::move(floor_entity);
  zone.minimum = minimum;
  zone.maximum = maximum;
  zone.step = step;
  zone.boiler = boiler;
  zones_.push_back(std::move(zone));
}

void Panel::add_target(std::string name, std::string entity) {
  targets_.push_back(ButtonTarget{std::move(name), std::move(entity), ""});
}

const Metric *Panel::metric(const std::string &key) const {
  auto found = std::find_if(metrics_.begin(), metrics_.end(), [&key](const Metric &m) { return m.key == key; });
  return found == metrics_.end() ? nullptr : &*found;
}

Metric *Panel::metric(const std::string &key) {
  return const_cast<Metric *>(static_cast<const Panel *>(this)->metric(key));
}

float Panel::num(const std::string &key) const {
  const auto *m = metric(key);
  return connected() && m ? m->number() : NAN;
}

std::string Panel::state(const std::string &key) const {
  const auto *m = metric(key);
  return connected() && m && m->available() ? m->state : "";
}

std::string Panel::value(const std::string &key, int decimals, const char *suffix) const {
  return fmt(num(key), decimals, suffix);
}

bool Panel::connected() const {
  if (simulation_) return true;
  if (!api::global_api_server) return false;
  for (const auto &client : api::global_api_server->active_clients())
    if (is_home_assistant(*client)) return true;
  return false;
}

void Panel::subscribe() {
  if (!api::global_api_server || simulation_) return;
  for (size_t i = 0; i < metrics_.size(); ++i) {
    if (metrics_[i].entity.empty()) continue;
    api::global_api_server->subscribe_home_assistant_state(metrics_[i].entity, metrics_[i].attribute,
        [this, i](StringRef text) {
          metrics_[i].state = text.str();
          if (!metrics_[i].history_size) metrics_[i].sample();
          if (metrics_[i].key == "weather_condition") invalidate_weather_icons();
          dirty_ = true;
        });
  }
  for (size_t i = 0; i < zones_.size(); ++i) {
    const std::string entity = zones_[i].entity;
    api::global_api_server->subscribe_home_assistant_state(entity, {},
        [this, i](StringRef text) { zones_[i].mode = text.str(); dirty_ = true; });
    api::global_api_server->subscribe_home_assistant_state(entity, std::string("hvac_action"),
        [this, i](StringRef text) { zones_[i].action = text.str(); dirty_ = true; });
    api::global_api_server->subscribe_home_assistant_state(entity, std::string("current_temperature"),
        [this, i](StringRef text) {
          auto &zone = zones_[i];
          zone.current = parse_number(text.str());
          if (!zone.temperature_history.history_size && std::isfinite(zone.current))
            zone.sample_temperature(zone.current, zone.action == "heating");
          dirty_ = true;
        });
    api::global_api_server->subscribe_home_assistant_state(entity, std::string("temperature"),
        [this, i](StringRef text) {
          auto &zone = zones_[i];
          zone.target = parse_number(text.str());
          if (std::isfinite(zone.pending) && zone.reply_by) {
            if (std::isfinite(zone.target) && std::abs(zone.pending - zone.target) < 0.04f) {
              if (!zone.confirmed_at) zone.confirmed_at = millis();
            } else {
              zone.confirmed_at = 0;
            }
          }
          dirty_ = true;
        });
    api::global_api_server->subscribe_home_assistant_state(entity, std::string("target_temp_step"),
        [this, i](StringRef text) {
          const float step = parse_number(text.str());
          if (std::isfinite(step) && step > 0) zones_[i].step = step;
        });
    api::global_api_server->subscribe_home_assistant_state(entity, std::string("min_temp"),
        [this, i](StringRef text) {
          const float bound = parse_number(text.str());
          if (std::isfinite(bound) && bound < zones_[i].maximum) zones_[i].minimum = bound;
        });
    api::global_api_server->subscribe_home_assistant_state(entity, std::string("max_temp"),
        [this, i](StringRef text) {
          const float bound = parse_number(text.str());
          if (std::isfinite(bound) && bound > zones_[i].minimum) zones_[i].maximum = bound;
        });
    if (!zones_[i].power_entity.empty()) {
      api::global_api_server->subscribe_home_assistant_state(zones_[i].power_entity, {},
          [this, i](StringRef text) { zones_[i].power = parse_number(text.str()); dirty_ = true; });
    }
    if (!zones_[i].air_entity.empty()) {
      api::global_api_server->subscribe_home_assistant_state(zones_[i].air_entity, {},
          [this, i](StringRef text) { zones_[i].air = parse_number(text.str()); dirty_ = true; });
    }
    if (!zones_[i].floor_entity.empty()) {
      api::global_api_server->subscribe_home_assistant_state(zones_[i].floor_entity, {},
          [this, i](StringRef text) { zones_[i].floor = parse_number(text.str()); dirty_ = true; });
    }
  }
  for (size_t i = 0; i < targets_.size(); ++i) {
    api::global_api_server->subscribe_home_assistant_state(targets_[i].entity, {},
        [this, i](StringRef text) { targets_[i].state = text.str(); dirty_ = true; refresh_indicators(); });
  }
}

void Panel::seed_demo() {
  const std::map<std::string, std::string> values = {
      {"outdoor","1.0"},{"weather_condition","partlycloudy"},{"outdoor_ahead","-1.2"},{"wind","2.8"},{"humidity","71"},{"indoor","24.4"},{"dhw","55.4"},{"loss","2.9"},{"heat","on"},
      {"heating_enabled","on"},{"supply","40.8"},{"return","34.0"},{"energy","40.4"},
      {"notices","07:42 · Мало соли\n07:40 · Водоочистка"},
      {"cost","444"},{"fault","off"},{"water_today","0.14"},{"water_flow","0.0"},
      {"oxidizer","99"},{"softener","71"},{"salt","30"},{"filter_in","0"},{"filter_out","0"},
      {"septic","140"},{"septic_limit","950"},
      {"ox_regen","off"},{"so_regen","off"},{"vent_mode","Непрерывно"},
      {"vent_request","on"},{"vent_flow","100"},{"vent_exchange","0.34"},{"vent_loss","784"}};
  for (auto &metric_value : metrics_) {
    auto it = values.find(metric_value.key);
    if (it != values.end()) {
      metric_value.state = it->second;
      const float baseline = metric_value.number();
      if (std::isfinite(baseline)) {
        for (int i = 0; i < 36; ++i) {
          const float variation = std::max(0.2f, std::abs(baseline) * 0.07f);
          metric_value.history[metric_value.history_next] = baseline + variation *
              (0.32f * std::sin(i * 0.34f) + 0.31f * std::sin(i * 1.15f) + (i - 35) / 35.0f);
          metric_value.history_next = (metric_value.history_next + 1) % metric_value.history.size();
          ++metric_value.history_size;
        }
      }
    }
  }
  for (auto &target : targets_) target.state = "off";
  forecast_condition_ = "partlycloudy";
  for (const float temperature : {1.0f, 0.6f, 0.3f, -0.5f, -1.2f, -1.8f, -1.6f, -0.8f})
    hourly_forecast_.sample(temperature);
  const auto demo_hour = local_time();
  const auto start = demo_hour.timestamp - demo_hour.minute * 60 - demo_hour.second + 3600;
  forecast_periods_ = {{{1.0f, start, "partlycloudy"}, {0.3f, start + 3600, "cloudy"},
                        {-1.2f, start + 7200, "snowy"}, {-1.6f, start + 10800, "clear-night"}}};
  const std::array<float, 6> actual{22.9f,24.9f,24.8f,35.5f,32.1f,55.4f};
  const std::array<float, 6> targets{21.5f,25.2f,24.5f,21.0f,29.4f,55.0f};
  for (size_t i = 0; i < zones_.size(); ++i) {
    zones_[i].current = actual[i % actual.size()];
    zones_[i].target = targets[i % targets.size()];
    for (int j = 0; j < 36; ++j)
      zones_[i].sample_temperature(zones_[i].current + 0.3f * std::sin(j * 0.22f) + (j - 35) * 0.028f,
                                   i == 1 && j % 12 < 8);
    zones_[i].mode = "heat";
    zones_[i].action = i == 1 ? "heating" : "idle";
    zones_[i].power = i == 1 ? 100 : 0;
    if (i < 3) zones_[i].air = actual[i];
    if (i == 3) { zones_[i].air=24.9f; zones_[i].floor=35.5f; }
    if (i == 4) zones_[i].floor=32.1f;
  }
}

std::string Panel::zone_status(const Zone &zone) const {
  if (!connected() || zone.mode.empty() || zone.mode == "unavailable" || zone.mode == "unknown")
    return "Нет связи";
  if (zone.mode == "off") return "Выключено";
  if (zone.action == "heating" || (std::isfinite(zone.power) && zone.power > 0.1f)) return "Греет";
  return "Ожидание";
}

ESPTime Panel::local_time() const {
  if (ha_epoch == 0) return clock_->now();
  const auto epoch = ha_epoch + static_cast<time_t>((millis_64() - ha_sync_ms) / 1000);
#ifdef USE_TIME_TIMEZONE
  struct tm local{};
  if (time::epoch_to_local_tm(epoch, time::get_global_tz(), &local))
    return ESPTime::from_c_tm(&local, epoch);
#endif
  return ESPTime::from_epoch_local(epoch);
}

std::string Panel::read_clock() const {
  const auto now = local_time();
  if (now.is_valid()) {
    char time[10];
    snprintf(time, sizeof(time), "%02d:%02d", now.hour, now.minute);
    return time;
  }
  if (simulation_) return "07:42";
  return "--:--";
}

std::string Panel::read_date() const {
  static const char *const months[] = {"января","февраля","марта","апреля","мая","июня",
      "июля","августа","сентября","октября","ноября","декабря"};
  const auto now = local_time();
  if (now.is_valid() && now.month >= 1 && now.month <= 12) {
    return std::to_string(now.day_of_month) + " " + months[now.month - 1];
  }
  return simulation_ ? "18 декабря" : "Ожидаем время HA";
}

std::string Panel::weather_caption() const {
  const auto condition = current_weather();
  static const std::map<std::string, const char *> names{
      {"sunny", "Ясно"}, {"clear-night", "Ясно"}, {"partlycloudy", "Переменная облачность"},
      {"cloudy", "Облачно"}, {"fog", "Туман"}, {"rainy", "Дождь"}, {"pouring", "Ливень"},
      {"snowy", "Снег"}, {"snowy-rainy", "Мокрый снег"}, {"lightning", "Гроза"},
      {"lightning-rainy", "Гроза с дождём"}, {"windy", "Ветрено"}, {"windy-variant", "Ветрено"}};
  const auto found = names.find(condition);
  return found == names.end() ? std::string() : found->second;
}

std::string Panel::current_weather() const {
  if (weather_now_.available()) return weather_now_.state;
  return state("weather_condition");
}

void Panel::invalidate_weather_icons() {
  for (auto *icon : forecast_icons_)
    if (icon) lv_obj_invalidate(icon);
}

void Panel::clear_forecast() {
  forecast_updated_ = 0;
  hourly_forecast_.history_size = 0;
  forecast_periods_ = {};
  forecast_condition_.clear();
  invalidate_weather_icons();
}

void Panel::update_notifications(bool connection, uint32_t now) {
  std::array<std::string, 5> next;
  size_t count = 0;
  if (!connection) {
    next[count++] = "Нет связи с Home Assistant";
  } else {
    std::istringstream feed(state("notices"));
    std::string line;
    while (count < next.size() && std::getline(feed, line)) {
      if (!line.empty()) next[count++] = std::move(line);
    }
    if (!count) {
      const float salt = num("salt");
      if (state("fault") == "on") next[count++] = "Бойлерная требует внимания";
      if (std::isfinite(salt) && salt <= 20) next[count++] = "Мало соли";
      if (state("ox_regen") == "on") next[count++] = "Промывка оксидайзера";
      if (state("so_regen") == "on") next[count++] = "Регенерация умягчителя";
    }
  }
  if (next != notifications_) {
    notifications_ = std::move(next);
    lock_notice_start_ = now;
  }
}

void Panel::set_custom_target(int index, const std::string &entity) {
  if (index >= 0 && index < 3) {
    const auto target = entity.starts_with("ha:") ? entity.substr(3) : entity;
    const bool local = entity == "off" || entity == "relay:1" || entity == "relay:2" || entity == "relay:3";
    const std::string next = local || allowed_target(target) ? entity : "";
    if (custom_targets_[index] == next) return;
    custom_targets_[index] = next;
    subscribe_button_state(index);
    if (started_) refresh_indicators();
    dirty_ = true;
  }
}

void Panel::subscribe_button_state(size_t index) {
  const auto &assignment = custom_targets_[index];
  const std::string entity = assignment.starts_with("ha:") ? assignment.substr(3) : assignment;
  auto &id = custom_state_ids_[index];
  if (simulation_ || !api::global_api_server || !allowed_target(entity)) {
    custom_states_[index].clear();
    return;
  }
  if (entity == id.data() && custom_state_bound_[index]) return;
  custom_states_[index].clear();
  std::copy(entity.c_str(), entity.c_str() + entity.size() + 1, id.begin());
  if (!custom_state_bound_[index]) {
    api::global_api_server->subscribe_home_assistant_state(id.data(), nullptr, [this, index](StringRef text) {
      if (button_assignment(index) != 4) return;
      custom_states_[index] = text.str();
      refresh_indicators();
    });
    custom_state_bound_[index] = true;
  }
  refresh_live_source(id.data(), nullptr);
}

void Panel::bind_appearance(text::Text *control) {
  appearance_control_ = control;
  publish_appearance();
}

void Panel::publish_appearance() {
  if (!appearance_control_) return;
  const auto &s = settings_;
  const std::array<int, 19> values{s.theme, s.background, s.home_layout, s.lock_layout, s.show_date, s.animations,
      s.lock_charts[0], s.lock_charts[1], s.lock_charts[2], s.lock_charts[3], s.home, s.favorite,
      s.brightness, s.dim, s.timeout, s.standby_mode,
      s.lock_background, s.lock_photo_transparency, s.lock_card_transparency};
  std::string encoded;
  for (const int value : values) {
    if (!encoded.empty()) encoded += ',';
    encoded += std::to_string(value);
  }
  if (appearance_control_->state != encoded) appearance_control_->publish_state(encoded);
}

void Panel::set_appearance(const std::string &value) {
  std::istringstream input(value);
  std::array<int, 19> parts{};
  const auto count = std::count(value.begin(), value.end(), ',') + 1;
  if (count != 16 && count != 19) return;
  for (size_t i = 0; i < size_t(count); ++i) {
    char separator;
    if ((i && (!(input >> separator) || separator != ',')) || !(input >> parts[i])) return;
  }
  if (input >> std::ws && !input.eof()) return;
  auto &s = settings_;
  s.theme = std::clamp(parts[0], 0, 1);
  s.background = std::clamp(parts[1], 0, photo_available_[0] ? 3 : 2);
  s.home_layout = std::clamp(parts[2], 0, 2);
  s.lock_layout = std::clamp(parts[3], 0, 2);
  s.show_date = parts[4] != 0;
  s.animations = parts[5] != 0;
  for (size_t i = 0; i < s.lock_charts.size(); ++i)
    s.lock_charts[i] = std::clamp(parts[6 + i], 0, int(LOCK_CHART_COUNT) - 1);
  const int home = std::clamp(parts[10], 0, int(DASHBOARDS.size()) - 1);
  const bool show_new_home = page_ == DASHBOARDS[s.home] && home != s.home;
  s.home = home;
  s.favorite = std::clamp(parts[11], 0, std::max(0, int(zones_.size()) - 1));
  s.brightness = std::clamp(parts[12], 15, 100);
  s.dim = std::clamp(parts[13], 1, s.brightness);
  const std::array<int, 9> timeouts{0, 15, 30, 60, 120, 300, 600, 900, 1800};
  if (std::find(timeouts.begin(), timeouts.end(), parts[14]) != timeouts.end()) s.timeout = parts[14];
  s.standby_mode = parts[15] != 0;
  if (count == 19) {
    s.lock_background = std::clamp(parts[16], 0, 4);
    if (s.lock_background == 4 && !photo_available_[1]) s.lock_background = 0;
    s.lock_photo_transparency = std::clamp(parts[17], 0, 100);
    s.lock_card_transparency = std::clamp(parts[18], 0, 100);
  }
  settings_changed();
  if (started_) navigate(show_new_home ? DASHBOARDS[s.home] : page_);
}

void Panel::set_quick_target(int index, const std::string &entity) {
  if (index < 0 || index >= int(quick_targets_.size())) return;
  const auto target = entity.starts_with("ha:") ? entity.substr(3) : entity;
  const auto domain = target.substr(0, target.find('.'));
  const bool toggleable = domain == "switch" || domain == "light" || domain == "fan" || domain == "input_boolean" || domain == "button";
  const bool local = entity == "off" || entity == "relay:1" || entity == "relay:2" || entity == "relay:3";
  quick_targets_[index] = local || (toggleable && allowed_target(target)) ? entity : "";
  dirty_ = true;
}

void Panel::set_weather_entity(const std::string &entity) {
  const bool valid = entity.starts_with("weather.") && entity.size() > 8 && entity.size() <= 100 &&
      std::all_of(entity.begin() + 8, entity.end(), [](unsigned char ch) {
        return (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') || ch == '_';
      });
  const std::string next = valid ? entity : "";
  if (next == weather_entity_) return;
  weather_entity_ = next;
  if (simulation_) return;
  weather_now_ = {};
  weather_now_temperature_ = {};
  weather_now_.entity = weather_now_temperature_.entity = next;
  if (!next.empty()) {
    std::copy(next.c_str(), next.c_str() + next.size() + 1, weather_id_.begin());
    if (weather_bound_) {
      refresh_live_source(weather_id_.data(), nullptr);
      refresh_live_source(weather_id_.data(), "temperature");
    } else if (api::global_api_server) {
      bind_live_source(weather_now_, weather_id_, nullptr);
      bind_live_source(weather_now_temperature_, weather_id_, "temperature");
      weather_bound_ = true;
    }
  }
  forecast_requested_ = 0;
  clear_forecast();
  dirty_ = true;
}

void Panel::bind_live_source(Metric &metric, std::array<char, 101> &storage, const char *attribute) {
  api::global_api_server->subscribe_home_assistant_state(storage.data(), attribute, [this, &metric](StringRef text) {
    if (metric.entity.empty()) return;
    metric.state = text.str();
    if (!metric.history_size && std::isfinite(metric.number())) metric.sample();
    if (&metric == &weather_now_) invalidate_weather_icons();
    dirty_ = true;
  });
  refresh_live_source(storage.data(), attribute);
}

void Panel::refresh_live_source(const char *entity_id, const char *attribute) {
  if (!api::global_api_server) return;
  api::SubscribeHomeAssistantStateResponse subscription;
  subscription.entity_id = StringRef(entity_id);
  if (attribute) subscription.attribute = StringRef(attribute);
  for (const auto &client : api::global_api_server->active_clients())
    if (is_home_assistant(*client) && !client->send_message(subscription))
      ESP_LOGW(TAG, "Could not refresh state subscription: %s", entity_id);
}

void Panel::set_chart_entity(size_t slot, const std::string &value) {
  if (slot >= chart_sources_.size()) return;
  auto &metric = chart_sources_[slot];
  if (value.empty()) {
    metric = {};
  } else if (value.front() == '|' && value.back() == '|' && value.size() > 2) {
    metric = {};
    metric.key = value.substr(1, value.size() - 2);
  } else {
    const auto first = value.find('|');
    const auto second = first == std::string::npos ? first : value.find('|', first + 1);
    if (second == std::string::npos || first > 100) return;
    auto entity = value.substr(0, first);
    const auto dot = entity.find('.');
    const auto domain = entity.substr(0, dot);
    if (dot == std::string::npos || dot + 1 == entity.size() ||
        (domain != "sensor" && domain != "binary_sensor" && domain != "number" && domain != "input_number") ||
        !std::all_of(entity.begin() + dot + 1, entity.end(), [](unsigned char ch) {
          return (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') || ch == '_';
        })) return;
    const bool changed = metric.entity != entity;
    if (changed) metric = {};
    metric.entity = std::move(entity);
    metric.key = value.substr(first + 1, second - first - 1);
    metric.attribute = value.substr(second + 1);
    if (changed) {
      auto &id = chart_ids_[slot];
      std::copy(metric.entity.c_str(), metric.entity.c_str() + metric.entity.size() + 1, id.begin());
      if (chart_bound_[slot]) refresh_live_source(id.data(), nullptr);
      else if (api::global_api_server && !simulation_) {
        bind_live_source(metric, id, nullptr);
        chart_bound_[slot] = true;
      }
    }
  }
  if (started_ && (page_ == Page::STANDBY || page_ == Page::LOCK_SETTINGS)) navigate(page_);
}

bool Panel::begin_forecast_update() {
  const auto now = millis();
  if (simulation_ || !connected() || weather_entity_.empty() ||
      (forecast_requested_ && now - forecast_requested_ < 15 * 60 * 1000)) return false;
  forecast_requested_ = now;
  return true;
}

bool Panel::receive_forecast(const std::string &entity, const std::vector<ForecastPoint> &points, bool daily) {
  if (entity != weather_entity_ || points.empty()) return false;
  hourly_forecast_.history_size = 0;
  for (const auto &point : points) hourly_forecast_.sample(point.temperature);
  forecast_condition_ = points.front().condition;
  forecast_periods_ = {};
  for (size_t i = 0; i < forecast_periods_.size() && i < points.size(); ++i) {
    const auto &point = points[i];
    forecast_periods_[i] = {point.temperature, static_cast<time_t>(point.timestamp), point.condition};
  }
  daily_forecast_ = daily;
  invalidate_weather_icons();
  forecast_updated_ = millis();
  dirty_ = true;
  return true;
}

void Panel::fetch_daily_forecast(const std::string &entity) {
  if (entity == weather_entity_ && connected() && daily_forecast_sender_) daily_forecast_sender_(entity);
}

bool Panel::allowed_target(const std::string &entity) const {
  if (entity.empty() || entity.size() > 100) return false;
  const auto dot = entity.find('.');
  if (dot == std::string::npos || dot == entity.size() - 1) return false;
  const auto domain = entity.substr(0, dot);
  if (domain != "switch" && domain != "light" && domain != "fan" &&
      domain != "input_boolean" && domain != "cover" && domain != "scene" && domain != "script" && domain != "button")
    return false;
  return std::all_of(entity.begin() + dot + 1, entity.end(), [](unsigned char ch) {
    return (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') || ch == '_';
  });
}

bool Panel::service(const std::string &name, const std::string &entity,
                    const std::string &parameter, const std::string &value) {
  if (!connected() || entity.empty()) {
    show_message("Home Assistant недоступен");
    return false;
  }
  if (simulation_) {
    ESP_LOGI(TAG, "Simulated action %s", name.c_str());
    return true;
  }
  auto *api_server = api::global_api_server;
  if (pending_action_id_) {
    show_message("Жду ответ Home Assistant");
    return false;
  }
  api::HomeassistantActionRequest request;
  request.service = ProgmemStringRef(StringRef(name));
  request.call_id = ++panel_action_id_;
  request.data.init(parameter.empty() ? 1 : 2);
  auto &target = request.data.emplace_back();
  target.key = ProgmemStringRef(StringRef("entity_id"));
  target.value = ProgmemStringRef(StringRef(entity));
  if (!parameter.empty()) {
    auto &arg = request.data.emplace_back();
    arg.key = ProgmemStringRef(StringRef(parameter));
    arg.value = ProgmemStringRef(StringRef(value));
  }
  bool sent = false;
  for (const auto &client : api_server->active_clients()) {
    if (is_home_assistant(*client) && client->send_homeassistant_action(request)) {
      sent = true;
      break;
    }
  }
  if (!sent) {
    show_message("HA не принимает действия");
    return false;
  }
  const auto id = pending_action_id_ = request.call_id;
  api_server->register_action_response_callback(id, [this](const api::ActionResponse &response) {
    pending_action_id_ = 0;
    show_message(response.is_success() ? "Home Assistant принял команду" : "Home Assistant отклонил команду");
  });
  set_timeout("panel_action", 5000, [this, id] {
    if (pending_action_id_ != id) return;
    api::global_api_server->handle_action_response(id, false, {});
    show_message("Проверьте разрешение ESPHome");
  });
  return true;
}

void Panel::set_zone_target(int delta) {
  if (selected_zone_ >= zones_.size()) return;
  auto &zone = zones_[selected_zone_];
  if (!connected() || !std::isfinite(zone.target) ||
      zone.mode == "off" || zone.mode == "unknown" || zone.mode == "unavailable") {
    show_message("Уставка недоступна");
    return;
  }
  const float base = std::isfinite(zone.pending) ? zone.pending : zone.target;
  const float next = std::clamp(base + zone.step * delta, zone.minimum, zone.maximum);
  if (std::abs(next - base) < 0.01f) return;
  zone.pending = next;
  ++zone.request;
  zone.acknowledged = false;
  zone.send_at = millis() + 250;
  zone.reply_by = zone.confirmed_at = 0;
  dirty_ = true;
}

void Panel::tick_pending(uint32_t now) {
  for (size_t i = 0; i < zones_.size(); ++i) {
    auto &zone = zones_[i];
    if (!std::isfinite(zone.pending)) continue;
    if (due(now, zone.send_at)) {
      zone.send_at = 0;
      if (simulation_) {
        service("climate.set_temperature", zone.entity, "temperature", wire_float(zone.pending));
        zone.target = zone.pending;
        zone.pending = NAN;
      } else if (connected() && temperature_sender_) {
        zone.reply_by = now + 12000;
        temperature_sender_(i, zone.request, zone.entity, zone.pending);
      } else {
        zone.pending = NAN;
      }
      dirty_ = true;
    }
    if (zone.confirmed_at && now - zone.confirmed_at >= 1500) {
      zone.pending = NAN;
      zone.reply_by = zone.confirmed_at = 0;
      dirty_ = true;
    } else if (due(now, zone.reply_by)) {
      zone.pending = NAN;
      zone.reply_by = 0;
      show_message(zone.acknowledged ? "Уставка не подтверждена" : "Проверьте разрешение ESPHome");
      dirty_ = true;
    }
  }
}

void Panel::temperature_accepted(int index, int request) {
  if (index >= 0 && size_t(index) < zones_.size() && zones_[index].request == request)
    zones_[index].acknowledged = true;
}

void Panel::temperature_failed(int index, int request, const std::string &error) {
  if (index < 0 || size_t(index) >= zones_.size()) return;
  auto &zone = zones_[index];
  if (zone.request != request || !zone.reply_by) return;
  ESP_LOGW(TAG, "Home Assistant rejected thermostat command: %s", error.c_str());
  zone.pending = NAN;
  zone.reply_by = zone.confirmed_at = 0;
  show_message(error.find("not allowed") != std::string::npos ? "Разрешите действия в ESPHome" : "HA отклонил уставку");
  dirty_ = true;
}

void Panel::choose_mode(size_t index) {
  if (index >= vent_modes_.size()) return;
  if (const Metric *mode = metric("vent_mode"); mode && service(
      "select.select_option", mode->entity, "option", vent_modes_[index])) {
    if (simulation_) metric("vent_mode")->state = vent_modes_[index];
    show_message("Режим отправлен");
    dirty_ = true;
  }
}

int Panel::button_assignment(size_t index, bool quick) const {
  const auto &target = quick ? quick_targets_[index] : custom_targets_[index];
  if (target == "off") return 0;
  if (target.starts_with("relay:")) return target.back() - '0';
  if (target.starts_with("ha:")) return 4;
  return quick ? settings_.quick[index] : settings_.assignment[index];
}

std::string Panel::target_name(int assignment, size_t index, bool quick) const {
  if (assignment == 0) return "Не назначено";
  if (assignment == int(targets_.size()) + 5) return "Отопление";
  if (assignment == int(targets_.size()) + 6) return "Вентиляция";
  if (assignment <= 3) return "Реле " + std::to_string(assignment);
  if (assignment == 4) {
    const auto &entity = quick ? quick_targets_[index] : custom_targets_[index];
    return entity.empty() ? "HA: задайте сущность" : entity.starts_with("ha:") ? entity.substr(3) : entity;
  }
  size_t target = assignment - 5;
  if (target < targets_.size()) return targets_[target].name;
  return "Не назначена";
}

void Panel::activate_button(size_t index) {
  if (index >= 3) return;
  activate_assignment(button_assignment(index), index);
}

std::string Panel::quick_state(size_t index) const {
  const int assignment = button_assignment(index, true);
  if (!assignment) return {};
  if (assignment <= 3) {
    return relay_valid_[assignment - 1] ? (relay_state_[assignment - 1] ? "Включено" : "Выключено") : "Недоступно";
  }
  if (!connected()) return "Нет связи";
  if (assignment == 4) return quick_targets_[index].empty() ? "Задайте ID в HA" : "Переключить";
  if (assignment == int(targets_.size()) + 6) return state("vent_mode").empty() ? "Недоступно" : state("vent_mode");
  const auto current = assignment == int(targets_.size()) + 5 ? state("heating_enabled") : targets_[assignment - 5].state;
  return current == "on" ? "Включено" : current == "off" ? "Выключено" : "Недоступно";
}

void Panel::activate_assignment(int assignment, size_t index, bool quick) {
  if (assignment == 0) return;
  if (assignment == int(targets_.size()) + 5) {
    if (auto *heat = metric("heating_enabled"); heat && heat->available()) {
      if (service("switch.toggle", heat->entity) && simulation_) heat->state = heat->state == "on" ? "off" : "on";
    } else show_message("Отопление недоступно");
    return;
  }
  if (assignment == int(targets_.size()) + 6) {
    if (vent_modes_.size() >= 2 && !state("vent_mode").empty())
      choose_mode(state("vent_mode") == vent_modes_[0] ? 1 : 0);
    else show_message("Вентиляция недоступна");
    return;
  }
  if (assignment <= 3) {
    const int relay = assignment - 1;
    bool state = false;
    if (read_relay(relay, state) && set_relay(relay, !state)) {
      if (page_ != Page::STANDBY) show_message("Реле " + std::to_string(assignment) + (!state ? " включено" : " выключено"));
    } else {
      show_message("Реле недоступно");
    }
    return;
  }
  std::string entity;
  if (assignment == 4) entity = quick ? quick_targets_[index] : custom_targets_[index];
  else if (size_t(assignment - 5) < targets_.size()) entity = targets_[assignment - 5].entity;
  if (entity.starts_with("ha:")) entity.erase(0, 3);
  if (!allowed_target(entity)) { show_message("Назначьте устройство HA"); return; }
  const std::string domain = entity.substr(0, entity.find('.'));
  const std::string action = domain == "button" ? "button.press" :
      (domain == "scene" || domain == "script") ? domain + ".turn_on" : domain + ".toggle";
  if (service(action, entity)) {
    if (simulation_ && assignment >= 5) {
      auto &target = targets_[assignment - 5];
      target.state = target.state == "on" ? "off" : "on";
    }
    show_message("Команда отправлена");
  }
}

void Panel::setup() {
  for (size_t i = 0; i < photo_available_.size(); ++i) {
    struct stat photo {};
    photo_available_[i] = ::stat(background_file(i != 0).c_str(), &photo) == 0 &&
                         photo.st_size == WIDTH * HEIGHT * int(sizeof(uint16_t));
  }
  load_settings();
  subscribe();
  if (simulation_) seed_demo();
  open_inputs();
  poll_relays();
}

void Panel::start() {
  if (started_) return;
  if (!display_->ready() || lvgl_->get_disp() == nullptr) {
    ESP_LOGW(TAG, "Panel UI did not start: framebuffer or LVGL display is unavailable");
    return;
  }
  started_ = true;
  restore_brightness();
  pointer_ = lv_indev_create();
  lv_indev_set_type(pointer_, LV_INDEV_TYPE_POINTER);
  lv_indev_set_display(pointer_, lvgl_->get_disp());
  lv_indev_set_user_data(pointer_, this);
  lv_indev_set_read_cb(pointer_, pointer_read);
  lv_display_add_event_cb(lvgl_->get_disp(), [](lv_event_t *event) {
    static_cast<Framebuffer *>(lv_event_get_user_data(event))->record_frame();
  }, LV_EVENT_REFR_READY, display_);
  last_activity_ = millis();
  have_connection_ = connected();
  for (size_t i = 0; i < custom_targets_.size(); ++i) subscribe_button_state(i);
  if (!simulation_ && !weather_bound_ && !weather_entity_.empty()) {
    bind_live_source(weather_now_, weather_id_, nullptr);
    bind_live_source(weather_now_temperature_, weather_id_, "temperature");
    weather_bound_ = true;
  }
  for (size_t i = 0; i < chart_sources_.size(); ++i)
    if (!simulation_ && !chart_bound_[i] && !chart_sources_[i].entity.empty()) {
      bind_live_source(chart_sources_[i], chart_ids_[i], nullptr);
      chart_bound_[i] = true;
    }
  draw_page(DASHBOARDS[settings_.home], false);
  ESP_LOGI(TAG, "Independent panel interface ready");
}

bool Panel::in_standby() const { return page_ == Page::STANDBY; }

void Panel::loop() {
  if (!started_) return;
  const uint32_t now = millis();
  if (transition_frozen_ && !display_->transition_active()) {
    lv_display_enable_invalidation(lvgl_->get_disp(), true);
    lv_obj_invalidate(screen_);
    transition_frozen_ = false;
  }
  read_keys();
  tick_pending(now);
  const bool connection = connected();
  if (connection != have_connection_) {
    have_connection_ = connection;
    forecast_requested_ = 0;
    dirty_ = true;
    if (!connection) {
      for (auto &value : custom_states_) value.clear();
      for (auto &target : targets_) target.state.clear();
      for (auto &item : metrics_) item.state.clear();
      for (auto &item : chart_sources_) item.state.clear();
      weather_now_.state.clear();
      weather_now_temperature_.state.clear();
      clear_forecast();
      for (auto &zone : zones_) {
        zone.mode.clear(); zone.action.clear();
        zone.current = zone.target = zone.power = zone.air = zone.floor = NAN;
        zone.pending = NAN;
        zone.send_at = zone.reply_by = zone.confirmed_at = 0;
      }
    }
    refresh_indicators();
  }
  if (now - last_relay_poll_ >= 500) {
    last_relay_poll_ = now;
    poll_relays();
  }
  if (settings_dirty_ && due(now, save_at_)) {
    save_at_ = now + 10000;
    save_settings();
  }
  if (forecast_updated_ && now - forecast_updated_ >= 45 * 60 * 1000) {
    clear_forecast();
    dirty_ = true;
  }
  if (page_ != Page::STANDBY && settings_.timeout && now - last_activity_ >= uint32_t(settings_.timeout) * 1000)
    navigate(Page::STANDBY);
  if (page_change_ && !display_->transition_active() && due(now, transition_until_)) {
    page_change_ = false;
    draw_page(pending_page_);
  }
  if (now - last_sample_ >= 60000) {
    for (auto &item : metrics_) item.sample(connection ? item.number() : NAN);
    for (auto &item : chart_sources_) if (!item.entity.empty()) item.sample(connection ? item.number() : NAN);
    for (auto &zone : zones_) {
      zone.sample_temperature(connection ? zone.current : NAN,
          connection && zone.mode != "off" &&
          (zone.action == "heating" || (std::isfinite(zone.power) && zone.power > 0.1f)));
    }
    last_sample_ = now;
    update_sparklines();
  }
  if (dirty_ || now - last_ui_update_ >= 900) {
    if (now - last_ui_update_ >= 90) {
      update_notifications(connection, now);
      update_ui(now);
    }
  }
}

}  // namespace esphome::boiler_panel
