#pragma once

#include "framebuffer.h"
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
  std::string key, entity, state;
  std::array<float, 48> history{};
  uint8_t history_size{0}, history_next{0};
  void sample();
  float number() const;
  bool available() const;
};

struct Zone {
  std::string name, entity, power_entity, air_entity, floor_entity, mode, action;
  float current{NAN}, target{NAN}, power{NAN}, air{NAN}, floor{NAN};
  float minimum{15}, maximum{32}, step{0.1f};
  bool boiler{false};
  float pending{NAN};
  uint32_t send_at{0}, reply_by{0};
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
  void add_metric(std::string key, std::string entity);
  void add_zone(std::string name, std::string entity, std::string power_entity,
                std::string air_entity, std::string floor_entity,
                float minimum, float maximum, float step, bool boiler);
  void add_target(std::string name, std::string entity);
  void add_vent_mode(std::string mode) { vent_modes_.push_back(std::move(mode)); }
  void set_custom_target(int index, const std::string &entity);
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
  enum class Page { HOME, ZONES, THERMOSTAT, WATER, VENT, SETTINGS, BUTTONS, STANDBY };
  enum Action {
    HOME = 1, ZONES, WATER, VENT, SETTINGS, BACK, CHANGE_THEME, HOME_PREV, HOME_NEXT,
    STANDBY_NOW, BRIGHTNESS_DOWN, BRIGHTNESS_UP, DIM_DOWN, DIM_UP,
    TIMEOUT_DOWN, TIMEOUT_UP, TOGGLE_STANDBY, BUTTON_SETTINGS, WAKE,
    TARGET_DOWN, TARGET_UP, ZONE_POWER, HEAT_TOGGLE, SALT_CONFIRM, SALT_COMMIT,
    SETTINGS_HOME0, SETTINGS_HOME1, SETTINGS_HOME2, THEME_DARK, THEME_LIGHT,
    ZONE_BASE = 100, MODE_BASE = 200, BUTTON_PREV_BASE = 300,
    BUTTON_NEXT_BASE = 310, RELAY_TOGGLE_BASE = 320, CUSTOM_BASE = 330
  };
  static constexpr int WIDTH = 320;
  static constexpr int HEIGHT = 480;
  static constexpr uint32_t SETTINGS_VERSION = 1;
  struct Settings {
    int theme{0}, home{0}, brightness{80}, dim{12}, timeout{60}, standby_mode{0};
    std::array<int, 3> assignment{1, 2, 3};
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
    lv_obj_t *parent;
    std::string metric;
    std::array<lv_obj_t *, 16> segments;
    uint32_t color;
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
  std::string assignment_name(int index) const;
  std::string read_clock() const;
  std::string read_date() const;
  void subscribe();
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
  void update_ui(uint32_t now, bool force = false);
  void draw_page(Page page, bool animate = true);
  void navigate(Page page);
  void handle_action(int action);
  void bind(lv_obj_t *object, int action);
  static void on_click(lv_event_t *event);
  void show_message(std::string message);
  void build_header(const char *title, bool gear = true);
  void build_nav();
  void build_home();
  void build_summary();
  void build_overview();
  void build_large();
  void build_zones();
  void build_thermostat();
  void build_water();
  void build_vent();
  void build_settings();
  void build_buttons();
  void build_standby();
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
  lv_obj_t *screen_{nullptr}, *message_{nullptr};
  std::vector<TextBinding> texts_;
  std::vector<ProgressBinding> progress_;
  std::vector<Sparkline> sparklines_;
  std::vector<Pulse> pulses_;
  std::array<std::vector<uint16_t>, 2> background_pixels_;
  std::array<lv_image_dsc_t, 2> background_images_{};
  std::vector<Metric> metrics_;
  std::vector<Zone> zones_;
  std::vector<ButtonTarget> targets_;
  std::vector<std::string> vent_modes_;
  std::array<PanelRelay *, 3> relays_{};
  std::array<bool, 3> relay_state_{};
  std::array<bool, 3> relay_valid_{};
  std::array<bool, 3> key_down_{};
  std::array<int, 3> led_state_{{-1, -1, -1}};
  std::array<uint32_t, 3> key_changed_{};
  std::array<std::string, 3> custom_targets_;
  std::string timezone_label_, salt_button_;
  int touch_fd_{-1}, key_fd_{-1};
  int raw_x_{0}, raw_y_{0}, min_x_{0}, max_x_{319}, min_y_{0}, max_y_{479};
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
