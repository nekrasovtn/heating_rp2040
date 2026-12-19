#pragma once

#include "framebuffer.h"
#include "esphome/components/text/text.h"
#include "esphome/components/api/api_server.h"
#include "esphome/components/api/custom_api_device.h"
#include "esphome/components/font/font.h"
#include "esphome/components/lvgl/lvgl_esphome.h"
#include "esphome/components/switch/switch.h"
#include "esphome/components/time/real_time_clock.h"
#include "esphome/core/component.h"

#include <array>
#include <cmath>
#include <cstdint>
#include <string>
#include <vector>
#include <functional>

namespace esphome::boiler_panel {

class PanelRelay;

struct ColorTheme {
  uint32_t background, surface, edge, chip, ink, muted, accent, on_accent, heat, cold, good, warning, bad;
  std::array<uint32_t, 3> glows;
};

struct Metric {
  std::string key, entity, state, attribute;
  std::array<float, 48> history{};
  uint8_t history_size{0}, history_next{0};
  void sample();
  void sample(float value);
  float number() const;
  bool available() const;
};

struct ForecastPoint {
  float temperature{NAN};
  std::string condition;
  int64_t timestamp;
};

struct Zone {
  std::string name, entity, power_entity, air_entity, floor_entity, mode, action;
  float current{NAN}, target{NAN}, power{NAN}, air{NAN}, floor{NAN};
  float minimum{15}, maximum{32}, step{0.1f};
  bool boiler{false};
  Metric temperature_history;
  std::array<bool, 48> heating_history{};
  void sample_temperature(float temperature, bool heating);
  float pending{NAN};
  uint32_t send_at{0}, reply_by{0}, confirmed_at{0};
  int request{0};
  bool acknowledged{false};
};

struct ButtonTarget {
  std::string name, entity, state;
};

class Panel final : public Component, public api::CustomAPIDevice {
 public:
  void set_lvgl_id(lvgl::LvglComponent *value) { lvgl_ = value; }
  void set_display_id(Framebuffer *value) { display_ = value; }
  void set_clock_id(time::RealTimeClock *value) { clock_ = value; }
  void set_font_small(font::Font *value) { small_ = value; }
  void set_font_normal(font::Font *value) { normal_ = value; }
  void set_font_medium(font::Font *value) { medium_ = value; }
  void set_font_large(font::Font *value) { large_ = value; }
  void set_font_clock(font::Font *value) { clock_font_ = value; }
  void set_simulation(bool value) { simulation_ = value; }
  void set_relay_control(bool value) { relay_control_ = value; }
  void set_timezone_label(const std::string &value) { timezone_label_ = value; }
  void set_salt_button(const std::string &value) { salt_button_ = value; }
  void add_metric(std::string key, std::string entity, std::string attribute);
  void add_zone(std::string name, std::string entity, std::string power_entity,
                std::string air_entity, std::string floor_entity,
                float minimum, float maximum, float step, bool boiler);
  void add_target(std::string name, std::string entity);
  void add_vent_mode(std::string mode) { vent_modes_.push_back(std::move(mode)); }
  void set_custom_target(int index, const std::string &entity);
  void set_quick_target(int index, const std::string &entity);
  void set_weather_entity(const std::string &entity);
  void set_chart_entity(size_t slot, const std::string &value);
  void bind_appearance(text::Text *control);
  void set_appearance(const std::string &value);
  bool write_background(bool lock, int offset, const std::string &data);
  void set_temperature_sender(std::function<void(int, int, std::string, float)> sender) { temperature_sender_ = std::move(sender); }
  void temperature_failed(int index, int request, const std::string &error);
  void temperature_accepted(int index, int request);
  const std::string &weather_entity() const { return weather_entity_; }
  bool begin_forecast_update();
  bool receive_forecast(const std::string &entity, const std::vector<ForecastPoint> &points, bool daily);
  void fetch_daily_forecast(const std::string &entity);
  void set_daily_forecast_sender(std::function<void(std::string)> sender) { daily_forecast_sender_ = std::move(sender); }
  void register_relay(PanelRelay *relay, int index);
  bool set_relay(int index, bool value);
  bool read_relay(int index, bool &value) const;
  bool relays_available() const;
  bool in_standby() const;
  void start();
  void setup() override;
  void loop() override;
  void on_shutdown() override;
  float get_setup_priority() const override { return setup_priority::LATE + 10; }

 private:
  enum class Page { HOME, ZONES, OUTDOOR, BOILER, VENT, WATER, ENERGY,
                    THERMOSTAT, SETTINGS, DISPLAY_SETTINGS, LOCK_SETTINGS, BUTTONS, QUICK, STANDBY };
  static constexpr std::array<Page, 7> DASHBOARDS{
      Page::HOME, Page::ZONES, Page::OUTDOOR, Page::BOILER, Page::VENT, Page::WATER, Page::ENERGY};
  static constexpr std::array<const char *, 7> DASHBOARD_NAMES{
      "Сводка", "Температуры дома", "Уличный климат", "Бойлер", "Вентиляция", "Вода", "Энергия"};
  enum class Swipe { NONE, LEFT, RIGHT, UP, DOWN };
  enum Action {
    HOME = 1, ZONES, WATER, VENT, OUTDOOR_SCREEN, BOILER_SCREEN, ENERGY_SCREEN, BACK, HOME_PREV, HOME_NEXT,
    STANDBY_NOW, BRIGHTNESS_DOWN, BRIGHTNESS_UP, DIM_DOWN, DIM_UP,
    TIMEOUT_DOWN, TIMEOUT_UP, TOGGLE_STANDBY, BUTTON_SETTINGS, WAKE,
    TARGET_DOWN, TARGET_UP, ZONE_POWER, HEAT_TOGGLE, SALT_CONFIRM, SALT_COMMIT,
    THEME_DARK, THEME_LIGHT, DISPLAY_OPTIONS, LOCK_OPTIONS,
    FAVORITE_PREV, FAVORITE_NEXT, TOGGLE_DATE, TOGGLE_ANIMATION, CLOSE_QUICK, NEXT_BACKGROUND, NEXT_HOME_LAYOUT, NEXT_LOCK_LAYOUT,
    ZONE_BASE = 100, MODE_BASE = 200, RELAY_TOGGLE_BASE = 320, QUICK_TOGGLE_BASE = 330,
    LOCK_CHART_BASE = 360
  };
  static constexpr int WIDTH = 320;
  static constexpr int HEIGHT = 480;
  static constexpr uint32_t SETTINGS_VERSION = 5;
  static constexpr size_t LOCK_CHART_COUNT = 9;
  struct Settings {
    int theme{0}, home{0}, brightness{80}, dim{12}, timeout{60}, standby_mode{0};
    int favorite{0}, show_date{1}, animations{1}, background{0}, home_layout{0}, lock_layout{0};
    int lock_background{0}, lock_photo_transparency{40}, lock_card_transparency{18};
    std::array<int, 4> lock_charts{0, 8, 1, 2};
    std::array<int, 3> assignment{1, 2, 3};
    std::array<int, 6> quick{5, 6, 0};
  } settings_;
  struct TextBinding {
    lv_obj_t *label;
    std::function<std::string()> render;
    std::string last;
  };
  struct ProgressBinding {
    lv_obj_t *object;
    std::function<float()> value;
    int last{-1};
    bool arc{false};
  };
  struct Sparkline {
    lv_obj_t *object;
    const Metric *source;
    uint32_t color;
    const Zone *zone{nullptr};
    float reference{NAN};
    int reference_y{-1};
    std::array<bool, 24> heating{};
    std::array<lv_point_t, 24> points{};
    size_t count{0};
    uint8_t sample_next{255}, sample_size{255};
  };
  struct Pulse {
    lv_obj_t *object;
    std::function<bool()> active;
    bool running{false};
  };

  bool connected() const;
  const Metric *metric(const std::string &key) const;
  Metric *metric(const std::string &key);
  float num(const std::string &key) const;
  std::string state(const std::string &key) const;
  std::string value(const std::string &key, int decimals = 1, const char *suffix = "") const;
  std::string zone_status(const Zone &zone) const;
  std::string target_name(int assignment, size_t index, bool quick = false) const;
  std::string quick_state(size_t index) const;
  void activate_assignment(int assignment, size_t index, bool quick = false);
  ESPTime local_time() const;
  std::string read_clock() const;
  std::string read_date() const;
  std::string weather_caption() const;
  void update_notifications(bool connection, uint32_t now);
  void update_lock_notice(uint32_t now);
  void publish_appearance();
  void subscribe();
  void subscribe_button_state(size_t index);
  void bind_live_source(Metric &metric, std::array<char, 101> &storage, const char *attribute);
  void refresh_live_source(const char *entity_id, const char *attribute);
  void seed_demo();
  void tick_pending(uint32_t now);
  bool service(const std::string &name, const std::string &entity,
               const std::string &parameter = "", const std::string &value = "");
  void set_zone_target(int delta);
  void choose_mode(size_t index);
  void activate_button(size_t index);
  bool allowed_target(const std::string &entity) const;

  void open_inputs();
  void read_keys();
  void read_touch(lv_indev_data_t *data);
  static void pointer_read(lv_indev_t *indev, lv_indev_data_t *data);
  void pointer_activity();
  void handle_swipe(Swipe swipe);
  void apply_brightness(int percent);
  void restore_brightness();
  int read_integer(const std::string &path) const;
  bool write_integer(const std::string &path, int value) const;
  void load_settings();
  void save_settings();
  void settings_changed();
  void poll_relays();
  void refresh_indicators();
  void set_led(size_t index, bool on);

  const ColorTheme &theme() const;
  void render_background();
  std::string background_file(bool lock) const;
  const lv_image_dsc_t *load_background_photo(bool lock, bool separate);
  void update_ui(uint32_t now, bool force = false);
  void draw_page(Page page, bool animate = true);
  void navigate(Page page);
  void handle_action(int action);
  void bind(lv_obj_t *object, int action);
  static void on_click(lv_event_t *event);
  void show_message(std::string message);
  void build_header(const char *title);
  void build_nav();
  void build_home();
  void build_summary();
  void build_outdoor();
  void build_boiler();
  void build_energy();
  void build_quick();
  void build_display_settings();
  void build_lock_settings();
  void setting_row(int y, const char *caption, std::function<std::string()> text, int down, int up);
  void chart_card(int y, const char *caption, const char *key, int decimals, const char *unit, uint32_t color);
  void build_zones();
  void build_thermostat();
  void build_water();
  void build_vent();
  void build_settings();
  void build_buttons();
  void build_standby();
  void weather_icon(lv_obj_t *parent, int x, int y, int w, int h, size_t index);
  void draw_forecast_icon(lv_event_t *event, const std::string &condition) const;
  void invalidate_weather_icons();
  void clear_forecast();
  void build_forecast_strip(int y);
  std::string forecast_period_label(size_t index) const;
  std::string current_weather() const;
  std::string forecast_temperature() const;
  int button_assignment(size_t index, bool quick = false) const;
  lv_obj_t *card(lv_obj_t *parent, int x, int y, int w, int h, int radius = 15);
  lv_obj_t *label(lv_obj_t *parent, std::string text, int x, int y, int w,
                  const lv_font_t *font, uint32_t color, lv_text_align_t align = LV_TEXT_ALIGN_LEFT);
  lv_obj_t *value_label(lv_obj_t *parent, int x, int y, int w, const lv_font_t *font,
                         uint32_t color, std::function<std::string()> render,
                         lv_text_align_t align = LV_TEXT_ALIGN_LEFT);
  lv_obj_t *button(lv_obj_t *parent, const std::string &text, int x, int y, int w, int h,
                    int action, bool active = false);
  void title(lv_obj_t *parent, const std::string &text, int x, int y, int width);
  void light_dot(lv_obj_t *parent, int x, int y, uint32_t color, int size = 8);
  void pulse_dot(lv_obj_t *parent, int x, int y, uint32_t color, std::function<bool()> active);
  void sparkline(lv_obj_t *parent, const std::string &key, int x, int y, int width,
                 int height, uint32_t color);
  void sparkline(lv_obj_t *parent, const Metric *source, int x, int y, int width, int height, uint32_t color, const Zone *zone = nullptr);
  static void draw_sparkline(lv_event_t *event);
  void update_sparklines();
  void bar(lv_obj_t *parent, int x, int y, int width, int height, uint32_t color,
           std::function<float()> value);
  lv_obj_t *ring(lv_obj_t *parent, int x, int y, int diameter, int thickness, uint32_t color,
                   std::function<float()> value);
  void small_metric(int x, int y, int width, int height, const std::string &title,
                    const std::string &key, int decimals, const std::string &unit,
                    uint32_t color, bool with_history = false);
  const lv_font_t *fsmall() const { return small_->get_lv_font(); }
  const lv_font_t *fnormal() const { return normal_->get_lv_font(); }
  const lv_font_t *fmedium() const { return medium_->get_lv_font(); }
  const lv_font_t *flarge() const { return large_->get_lv_font(); }
  const lv_font_t *fclock() const { return clock_font_->get_lv_font(); }

  lvgl::LvglComponent *lvgl_{nullptr};
  Framebuffer *display_{nullptr};
  time::RealTimeClock *clock_{nullptr};
  font::Font *small_{nullptr}, *normal_{nullptr}, *medium_{nullptr}, *large_{nullptr}, *clock_font_{nullptr};
  lv_indev_t *pointer_{nullptr};
  bool transition_frozen_{false};
  lv_obj_t *screen_{nullptr}, *message_{nullptr};
  std::vector<TextBinding> texts_;
  std::vector<ProgressBinding> progress_;
  std::vector<Sparkline *> sparklines_;
  std::vector<Pulse> pulses_;
  std::array<std::vector<uint16_t>, 2> background_pixels_;
  std::array<lv_image_dsc_t, 2> background_images_{};
  struct BackgroundPhoto {
    std::vector<uint16_t> pixels;
    lv_image_dsc_t image{};
    int theme{-1}, transparency{-1};
    bool separate{false};
  };
  std::array<BackgroundPhoto, 2> photo_cache_;
  std::array<size_t, 2> photo_written_{};
  std::array<bool, 2> photo_available_{};
  text::Text *appearance_control_{nullptr};
  std::function<void(int, int, std::string, float)> temperature_sender_;
  std::function<void(std::string)> daily_forecast_sender_;
  std::vector<Metric> metrics_;
  std::vector<Zone> zones_;
  std::vector<ButtonTarget> targets_;
  std::vector<std::string> vent_modes_;
  std::array<std::string, 5> notifications_;
  lv_obj_t *lock_notice_{nullptr};
  std::string shown_notice_;
  uint32_t lock_notice_start_{0};
  std::array<PanelRelay *, 3> relays_{};
  std::array<bool, 3> relay_state_{};
  std::array<bool, 3> relay_valid_{};
  std::array<bool, 3> key_down_{};
  std::array<int, 3> led_state_{{-1, -1, -1}};
  std::array<uint32_t, 3> key_changed_{};
  std::array<std::string, 3> custom_targets_;
  std::array<std::string, 3> custom_states_;
  std::array<std::array<char, 101>, 3> custom_state_ids_{};
  std::array<bool, 3> custom_state_bound_{};
  std::array<std::string, 6> quick_targets_;
  std::string timezone_label_, salt_button_, weather_entity_, forecast_condition_;
  std::array<Metric, 4> chart_sources_;
  std::array<std::array<char, 101>, 4> chart_ids_{};
  std::array<char, 101> weather_id_{};
  Metric weather_now_, weather_now_temperature_;
  bool weather_bound_{false}, daily_forecast_{false};
  std::array<bool, 4> chart_bound_{};
  uint32_t panel_action_id_{0x40000000}, pending_action_id_{0};
  std::array<lv_obj_t *, 6> forecast_icons_{};
  struct ForecastPeriod {
    float temperature{NAN};
    time_t timestamp{0};
    std::string condition;
  };
  std::array<ForecastPeriod, 4> forecast_periods_{};
  Metric hourly_forecast_;
  uint32_t forecast_requested_{0}, forecast_updated_{0};
  int touch_fd_{-1}, key_fd_{-1};
  int raw_x_{0}, raw_y_{0}, min_x_{0}, max_x_{319}, min_y_{0}, max_y_{479};
  lv_point_t touch_start_{};
  bool suppress_click_{false}, swipe_handled_{false}, touch_valid_{false};
  Swipe transition_{Swipe::NONE};
  Page overlay_return_{Page::HOME};
  bool touching_{false}, pointer_wake_guard_{false}, input_swapped_{false};
  bool simulation_{false}, relay_control_{false}, started_{false}, dirty_{true};
  bool settings_dirty_{false}, salt_pending_{false}, have_connection_{false};
  int backlight_max_{100};
  size_t selected_zone_{0};
  Page page_{Page::HOME}, pending_page_{Page::HOME}, last_page_{Page::HOME};
  bool page_change_{false};
  uint32_t last_activity_{0}, last_ui_update_{0}, last_sample_{0}, last_relay_poll_{0},
      save_at_{0}, message_until_{0}, transition_until_{0}, salt_until_{0};
};

class PanelRelay final : public switch_::Switch, public Component {
 public:
  void set_panel(Panel *panel, int channel) {
    panel_ = panel;
    channel_ = channel;
    panel_->register_relay(this, channel_);
  }
  void setup() override {}
  void report(bool state) { publish_state(state); }
 protected:
  void write_state(bool state) override;
 private:
  Panel *panel_{nullptr};
  int channel_{0};
};

}  // namespace esphome::boiler_panel
