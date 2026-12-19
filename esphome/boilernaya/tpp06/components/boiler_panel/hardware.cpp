#include "panel.h"

#include "esphome/core/hal.h"
#include "esphome/core/log.h"
#include <algorithm>
#include <cerrno>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fcntl.h>
#include <fstream>
#include <linux/input.h>
#include <sys/ioctl.h>
#include <sys/stat.h>
#include <unistd.h>

namespace esphome::boiler_panel {
static const char *const TAG = "boiler_panel.hw";
static const char *const RELAY_ROOTS[] = {
    "/sys/class/gpio/KC_CTL1/", "/sys/class/gpio/KC_CTL2/", "/sys/class/gpio/KC_CTL3/"};
static const char *const LED_ROOTS[] = {
    "/sys/class/leds/button3_led/", "/sys/class/leds/button2_led/", "/sys/class/leds/button1_led/"};
static const char *const BACKLIGHT = "/sys/class/backlight/backlight/";
static const char *const SETTINGS_FILE = "/data/tpp06-cutter/esphome/boilernaya-panel.ini";
static constexpr std::array<int, 9> WAIT_SECONDS{15, 30, 60, 120, 300, 600, 900, 1800, 0};

int Panel::read_integer(const std::string &path) const {
  std::ifstream file(path);
  int value = -1;
  if (!(file >> value)) return -1;
  return value;
}

bool Panel::write_integer(const std::string &path, int value) const {
  int fd = ::open(path.c_str(), O_WRONLY | O_CLOEXEC);
  if (fd < 0) return false;
  char data[20];
  int count = snprintf(data, sizeof(data), "%d\n", value);
  bool ok = ::write(fd, data, count) == count;
  ::close(fd);
  return ok;
}

std::string Panel::background_file(bool lock) const {
  std::string file = simulation_ ? "simulator-background" : "/data/tpp06-cutter/esphome/boilernaya-background";
  return file + (lock ? "-lock.rgb565" : ".rgb565");
}

bool Panel::write_background(bool lock, int offset, const std::string &data) {
  constexpr size_t total = WIDTH * HEIGHT * sizeof(uint16_t);
  constexpr size_t chunk = 6144;
  if (offset < 0 || size_t(offset) >= total || offset % chunk != 0 ||
      (offset != 0 && size_t(offset) != photo_written_[lock]) || data.size() != chunk * 4 / 3)
    return false;
  std::array<uint8_t, chunk> decoded;
  if (base64_decode(data, decoded.data(), decoded.size()) != decoded.size()) return false;
  const auto file = background_file(lock);
  const auto temp = file + ".tmp";
  const int fd = ::open(temp.c_str(), O_WRONLY | O_CLOEXEC | (offset ? 0 : O_CREAT | O_TRUNC), 0600);
  if (fd < 0) return false;
  const bool complete = size_t(offset) + chunk == total;
  bool ok = ::pwrite(fd, decoded.data(), chunk, offset) == ssize_t(chunk);
  if (ok && complete) ok = ::fsync(fd) == 0;
  if (::close(fd) != 0) ok = false;
  if (!ok) return false;
  if (!complete) {
    photo_written_[lock] = size_t(offset) + chunk;
    return true;
  }
  photo_written_[lock] = 0;
  if (::rename(temp.c_str(), file.c_str()) != 0) return false;
  photo_available_[lock] = true;
  for (auto &photo : photo_cache_)
    if (photo.separate == lock) photo.theme = -1;
  const bool standby = page_ == Page::STANDBY;
  const bool visible = lock ? standby && settings_.lock_background == 4 :
      settings_.background == 3 && (!standby || settings_.lock_background == 0);
  if (started_ && visible) navigate(page_);
  return true;
}

void Panel::load_settings() {
  std::string file = simulation_ ? "simulator-settings.ini" : SETTINGS_FILE;
  std::ifstream input(file);
  int version = 0;
  Settings candidate;
  if (!(input >> version >> candidate.theme >> candidate.home >> candidate.brightness >>
        candidate.dim >> candidate.timeout >> candidate.standby_mode >> candidate.assignment[0] >>
        candidate.assignment[1] >> candidate.assignment[2]) || (version < 1 || version > SETTINGS_VERSION))
    return;
  candidate.theme = std::clamp(candidate.theme, 0, 1);
  if (version == 1) candidate.home = 0;
  else if (!(input >> candidate.favorite >> candidate.lock_charts[0] >> candidate.show_date >> candidate.animations >>
             candidate.quick[0] >> candidate.quick[1] >> candidate.quick[2])) return;
  if (version >= 3 && !(input >> candidate.lock_charts[1])) return;
  if (version >= 4 && !(input >> candidate.lock_charts[2] >> candidate.lock_charts[3])) return;
  if (version >= 5 && !(input >> candidate.background >> candidate.home_layout >> candidate.lock_layout)) return;
  candidate.lock_card_transparency = candidate.theme ? 10 : 18;
  // Version 5 readers ignore the optional trailing fields, including after a rollback.
  if (version == 5 && input >> std::ws && !input.eof() &&
      !(input >> candidate.lock_background >> candidate.lock_photo_transparency >> candidate.lock_card_transparency))
    return;
  if (version == 2 && candidate.lock_charts[0] == 8) candidate.lock_charts[0] = 0;
  candidate.home = std::clamp(candidate.home, 0, int(DASHBOARDS.size()) - 1);
  candidate.favorite = std::clamp(candidate.favorite, 0, std::max(0, int(zones_.size()) - 1));
  const Settings defaults;
  for (size_t i = 0; i < candidate.lock_charts.size(); ++i)
    if (candidate.lock_charts[i] < 0 || candidate.lock_charts[i] >= int(LOCK_CHART_COUNT))
      candidate.lock_charts[i] = defaults.lock_charts[i];
  candidate.show_date = candidate.show_date != 0;
  candidate.animations = candidate.animations != 0;
  candidate.background = std::clamp(candidate.background, 0, photo_available_[0] ? 3 : 2);
  candidate.home_layout = std::clamp(candidate.home_layout, 0, 2);
  candidate.lock_layout = std::clamp(candidate.lock_layout, 0, 2);
  candidate.lock_background = std::clamp(candidate.lock_background, 0, 4);
  if (candidate.lock_background == 4 && !photo_available_[1]) candidate.lock_background = 0;
  candidate.lock_photo_transparency = std::clamp(candidate.lock_photo_transparency, 0, 100);
  candidate.lock_card_transparency = std::clamp(candidate.lock_card_transparency, 0, 100);
  for (int &mapping : candidate.quick) mapping = std::clamp(mapping, 0, int(targets_.size()) + 6);
  candidate.brightness = std::clamp(candidate.brightness, 15, 100);
  candidate.dim = std::clamp(candidate.dim, 1, candidate.brightness);
  if (std::find(WAIT_SECONDS.begin(), WAIT_SECONDS.end(), candidate.timeout) == WAIT_SECONDS.end())
    candidate.timeout = 60;
  candidate.standby_mode = std::clamp(candidate.standby_mode, 0, 1);
  for (int &mapping : candidate.assignment) mapping = std::clamp(mapping, 0, int(targets_.size()) + 4);
  settings_ = candidate;
}

void Panel::save_settings() {
  const std::string file = simulation_ ? "simulator-settings.ini" : SETTINGS_FILE;
  const std::string temp = file + ".tmp";
  char data[160];
  int size = snprintf(data, sizeof(data), "%u %d %d %d %d %d %d %d %d %d %d %d %d %d %d %d %d %d %d %d %d %d %d %d %d %d\n",
      SETTINGS_VERSION, settings_.theme, settings_.home, settings_.brightness, settings_.dim,
      settings_.timeout, settings_.standby_mode, settings_.assignment[0], settings_.assignment[1],
      settings_.assignment[2], settings_.favorite, settings_.lock_charts[0],
      settings_.show_date, settings_.animations, settings_.quick[0], settings_.quick[1], settings_.quick[2],
      settings_.lock_charts[1], settings_.lock_charts[2], settings_.lock_charts[3],
      settings_.background, settings_.home_layout, settings_.lock_layout,
      settings_.lock_background, settings_.lock_photo_transparency, settings_.lock_card_transparency);
  int fd = ::open(temp.c_str(), O_WRONLY | O_TRUNC | O_CREAT | O_CLOEXEC, 0600);
  if (fd < 0) {
    ESP_LOGW(TAG, "Settings could not be opened");
    return;
  }
  bool ok = ::write(fd, data, size) == size && ::fsync(fd) == 0;
  ::close(fd);
  if (ok) ok = ::rename(temp.c_str(), file.c_str()) == 0;
  if (ok) settings_dirty_ = false;
  else ESP_LOGW(TAG, "Settings write failed");
}

void Panel::settings_changed() {
  settings_dirty_ = true;
  save_at_ = millis() + 1200;
  dirty_ = true;
  refresh_indicators();
  publish_appearance();
}

void Panel::apply_brightness(int percent) {
  if (simulation_) return;
  const int value = std::clamp((backlight_max_ * percent + 50) / 100, 0, backlight_max_);
  if (!write_integer(std::string(BACKLIGHT) + "brightness", value))
    ESP_LOGW(TAG, "Unable to update backlight");
}

void Panel::restore_brightness() { apply_brightness(settings_.brightness); }

bool Panel::read_relay(int index, bool &value) const {
  if (index < 0 || index >= 3) return false;
  if (simulation_) {
    value = relay_state_[index];
    return true;
  }
  std::ifstream direction(std::string(RELAY_ROOTS[index]) + "direction");
  std::string mode;
  if (!(direction >> mode) || mode != "out") return false;
  const int raw = read_integer(std::string(RELAY_ROOTS[index]) + "value");
  if (raw != 0 && raw != 1) return false;
  value = raw == 1;
  return true;
}

bool Panel::relays_available() const {
  return relay_control_ && relay_valid_[0] && relay_valid_[1] && relay_valid_[2];
}

void Panel::set_led(size_t index, bool on) {
  if (simulation_ || index >= 3) return;
  const std::string root = LED_ROOTS[index];
  int max = read_integer(root + "max_brightness");
  if (max > 0) write_integer(root + "brightness", on ? max : 0);
}

bool Panel::set_relay(int index, bool value) {
  if (!relay_control_ || index < 0 || index >= 3) return false;
  bool current = false;
  if (!read_relay(index, current)) return false;
  if (simulation_) {
    relay_state_[index] = value;
  } else if (current != value && !write_integer(std::string(RELAY_ROOTS[index]) + "value", value)) {
    return false;
  }
  bool confirmed = false;
  if (!read_relay(index, confirmed) || confirmed != value) return false;
  relay_valid_[index] = true;
  relay_state_[index] = confirmed;
  if (relays_[index]) relays_[index]->report(confirmed);
  refresh_indicators();
  dirty_ = true;
  return true;
}

void Panel::poll_relays() {
  for (int index = 0; index < 3; ++index) {
    bool value = false;
    const bool valid = read_relay(index, value);
    if (valid && (!relay_valid_[index] || value != relay_state_[index])) {
      relay_state_[index] = value;
      if (relays_[index]) relays_[index]->report(value);
      dirty_ = true;
    }
    relay_valid_[index] = valid;
  }
  refresh_indicators();
}

void Panel::refresh_indicators() {
  const bool connection = connected();
  for (size_t i = 0; i < 3; ++i) {
    const int assignment = button_assignment(i);
    bool on = false;
    if (assignment >= 1 && assignment <= 3)
      on = relay_valid_[assignment - 1] && relay_state_[assignment - 1];
    else if (assignment == 4 && connection)
      on = custom_states_[i] == "on" || custom_states_[i] == "open";
    else if (assignment >= 5 && size_t(assignment - 5) < targets_.size() && connection)
      on = targets_[assignment - 5].state == "on";
    if (led_state_[i] != int(on)) {
      set_led(i, on);
      led_state_[i] = int(on);
    }
  }
}

void Panel::register_relay(PanelRelay *relay, int index) {
  if (index >= 0 && index < 3) relays_[index] = relay;
}

void PanelRelay::write_state(bool state) {
  if (!panel_ || !panel_->set_relay(channel_, state)) {
    bool previous;
    if (panel_ && panel_->read_relay(channel_, previous)) publish_state(previous);
    ESP_LOGW(TAG, "Relay command not applied");
  }
}

void Panel::open_inputs() {
  if (simulation_) return;
  touch_fd_ = ::open("/dev/input/event1", O_RDONLY | O_NONBLOCK | O_CLOEXEC);
  key_fd_ = ::open("/dev/input/event0", O_RDONLY | O_NONBLOCK | O_CLOEXEC);
  if (touch_fd_ < 0) ESP_LOGE(TAG, "Touchscreen device not available");
  if (key_fd_ < 0) ESP_LOGW(TAG, "Physical keys not available");
  if (touch_fd_ >= 0) {
    input_absinfo x{}, y{};
    if ((ioctl(touch_fd_, EVIOCGABS(ABS_MT_POSITION_X), &x) == 0 &&
         ioctl(touch_fd_, EVIOCGABS(ABS_MT_POSITION_Y), &y) == 0) ||
        (ioctl(touch_fd_, EVIOCGABS(ABS_X), &x) == 0 && ioctl(touch_fd_, EVIOCGABS(ABS_Y), &y) == 0)) {
      min_x_ = x.minimum; max_x_ = std::max(x.maximum, x.minimum + 1);
      min_y_ = y.minimum; max_y_ = std::max(y.maximum, y.minimum + 1);
      input_swapped_ = (max_x_ - min_x_) > (max_y_ - min_y_);
      ESP_LOGI(TAG, "Touch axes %d..%d x %d..%d; swap=%s",
               min_x_, max_x_, min_y_, max_y_, YESNO(input_swapped_));
    }
  }
  int maximum = read_integer(std::string(BACKLIGHT) + "max_brightness");
  if (maximum > 0) backlight_max_ = maximum;
}

void Panel::read_keys() {
  if (key_fd_ < 0) return;
  input_event ev{};
  while (::read(key_fd_, &ev, sizeof(ev)) == sizeof(ev)) {
    if (ev.type != EV_KEY || ev.code < KEY_F1 || ev.code > KEY_F3 || ev.value == 2) continue;
    const size_t index = ev.code - KEY_F1;
    const bool pressed = ev.value == 1;
    if (pressed != key_down_[index]) {
      key_down_[index] = pressed;
      if (pressed) {
        uint32_t now = millis();
        if (now - key_changed_[index] >= 100) {
          key_changed_[index] = now;
          pointer_activity();
          activate_button(index);
        }
      }
    }
  }
}

void Panel::pointer_activity() {
  last_activity_ = millis();
  if (page_ == Page::STANDBY) {
    restore_brightness();
    navigate(last_page_);
  }
}

void Panel::pointer_read(lv_indev_t *indev, lv_indev_data_t *data) {
  auto *panel = static_cast<Panel *>(lv_indev_get_user_data(indev));
  if (panel) panel->read_touch(data);
}

void Panel::read_touch(lv_indev_data_t *data) {
  const bool was_touching = touching_;
  if (simulation_) {
    if (const char *path = getenv("TPP06_SIM_INPUT")) {
      std::ifstream input(path);
      int x, y, down;
      if (input >> x >> y >> down) {
        raw_x_ = std::clamp(x, 0, WIDTH - 1);
        raw_y_ = std::clamp(y, 0, HEIGHT - 1);
        touching_ = down != 0;
      }
    }
  } else if (touch_fd_ >= 0) {
    input_event ev{};
    while (::read(touch_fd_, &ev, sizeof(ev)) == sizeof(ev)) {
      if (ev.type == EV_ABS) {
        if (ev.code == ABS_MT_POSITION_X || ev.code == ABS_X) raw_x_ = ev.value;
        if (ev.code == ABS_MT_POSITION_Y || ev.code == ABS_Y) raw_y_ = ev.value;
        if (ev.code == ABS_MT_TRACKING_ID) touching_ = ev.value >= 0;
      } else if (ev.type == EV_KEY && ev.code == BTN_TOUCH) {
        touching_ = ev.value != 0;
      } else if (ev.type == EV_SYN && ev.code == SYN_DROPPED) {
        touching_ = false;
        touch_valid_ = false;
        suppress_click_ = true;
      }
    }
  }
  const auto scale = [](int raw, int minimum, int maximum, int extent) {
    return std::clamp((raw - minimum) * (extent - 1) / std::max(1, maximum - minimum), 0, extent - 1);
  };
  if (input_swapped_) {
    data->point.x = scale(raw_y_, min_y_, max_y_, WIDTH);
    data->point.y = scale(raw_x_, min_x_, max_x_, HEIGHT);
  } else {
    data->point.x = scale(raw_x_, min_x_, max_x_, WIDTH);
    data->point.y = scale(raw_y_, min_y_, max_y_, HEIGHT);
  }
  if (touching_ && !was_touching) {
    touch_start_ = data->point;
    pointer_wake_guard_ = page_ == Page::STANDBY || page_change_ ||
        display_->transition_active() ||
        static_cast<int32_t>(millis() - transition_until_) < 0;
    touch_valid_ = !pointer_wake_guard_;
    suppress_click_ = pointer_wake_guard_;
    swipe_handled_ = false;
  }
  if (touching_) pointer_activity();
  if (touch_valid_ && (touching_ || was_touching) && !swipe_handled_) {
    const int dx = data->point.x - touch_start_.x;
    const int dy = data->point.y - touch_start_.y;
    const int ax = std::abs(dx), ay = std::abs(dy);
    if (std::max(ax, ay) >= 24) suppress_click_ = true;
    Swipe swipe = Swipe::NONE;
    if (ax >= 52 && ax * 2 > ay * 3) swipe = dx < 0 ? Swipe::LEFT : Swipe::RIGHT;
    if (ay >= 58 && ay * 2 > ax * 3) {
      // Preserve list scrolling for profiles with more than six zones.
      if (page_ != Page::ZONES || zones_.size() <= 6 || touch_start_.y < 62 || touch_start_.y >= 428)
        swipe = dy < 0 ? Swipe::UP : Swipe::DOWN;
    }
    if (swipe != Swipe::NONE) {
      swipe_handled_ = true;
      lv_indev_wait_release(pointer_);
      handle_swipe(swipe);
    }
  }
  data->state = touching_ && !pointer_wake_guard_ ? LV_INDEV_STATE_PRESSED : LV_INDEV_STATE_RELEASED;
}

void Panel::on_shutdown() {
  if (settings_dirty_) save_settings();
  if (touch_fd_ >= 0) ::close(touch_fd_);
  if (key_fd_ >= 0) ::close(key_fd_);
  touch_fd_ = key_fd_ = -1;
}

}  // namespace esphome::boiler_panel
