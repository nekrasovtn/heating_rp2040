#include "panel.h"

#include "esphome/core/hal.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>

namespace esphome::boiler_panel {
namespace {
const ColorTheme GRAPHITE{0x13161a, 0x20252b, 0x353c44, 0x2a3038, 0xe9ecef, 0xa2adb8,
    0x8fb0d6, 0x111921, 0xf39757, 0x67b4e8, 0x6abf91, 0xedb96a, 0xe77570,
    {0x283c52, 0x382c46, 0x1f4440}};
const ColorTheme WARM{0xf5f1eb, 0xfffdfa, 0xe2d9ce, 0xeee7de, 0x2b2622, 0x796f65,
    0xb9825a, 0xffffff, 0xd96e28, 0x337eaa, 0x298b58, 0xb47818, 0xc65353,
    {0xf3d9c2, 0xe6dff0, 0xd6e8df}};
const std::array<int, 9> WAIT_SECONDS{15,30,60,120,300,600,900,1800,0};

std::string format_number(float value, int decimals = 1, const char *suffix = "") {
  if (!std::isfinite(value)) return "—";
  char text[48];
  snprintf(text, sizeof(text), "%.*f%s", decimals, value == 0 ? 0.0f : value, suffix);
  for (char *p = text; *p; ++p) if (*p == '.') *p = ',';
  return text;
}

void plain(lv_obj_t *object) {
  lv_obj_remove_style_all(object);
  lv_obj_set_scrollable(object, false);
  lv_obj_set_clickable(object, false);
  lv_obj_set_style_pad_all(object, 0, 0);
}

uint32_t mix_color(uint32_t from, uint32_t to, int weight) {
  uint32_t result = 0;
  for (int shift : {0, 8, 16}) {
    int start = (from >> shift) & 255;
    int end = (to >> shift) & 255;
    result |= uint32_t(std::clamp(start + (end - start) * weight / 256, 0, 255)) << shift;
  }
  return result;
}

std::string on_off(const std::string &value) {
  return value == "on" ? "Включено" : value == "off" ? "Выключено" : "Нет данных";
}

int percent(float value) {
  return std::isfinite(value) ? std::clamp(int(std::lround(value)), 0, 100) : 0;
}
}  // namespace

const ColorTheme &Panel::theme() const { return settings_.theme ? WARM : GRAPHITE; }

void Panel::render_background() {
  const size_t index = settings_.theme;
  auto &pixels = background_pixels_[index];
  auto &image = background_images_[index];
  const auto &t = theme();
  if (pixels.empty()) {
    pixels.resize(WIDTH * HEIGHT);
    const std::array<int, 3> center_x{38, 282, 200};
    const std::array<int, 3> center_y{75, 110, 447};
    const std::array<int, 3> radius_x{168,125,180};
    const std::array<int, 3> radius_y{220,210,210};
    const std::array<int, 4> dither{0,2,3,1};
    std::array<std::array<int, WIDTH>, 3> x_distance{};
    std::array<std::array<int, HEIGHT>, 3> y_distance{};
    for (size_t spot=0;spot<center_x.size();++spot) {
      for (int x=0;x<WIDTH;++x) {
        int dx=x-center_x[spot];
        x_distance[spot][x]=dx*dx*256/(radius_x[spot]*radius_x[spot]);
      }
      for (int y=0;y<HEIGHT;++y) {
        int dy=y-center_y[spot];
        y_distance[spot][y]=dy*dy*256/(radius_y[spot]*radius_y[spot]);
      }
    }
    for (int y = 0; y < HEIGHT; ++y) {
      for (int x = 0; x < WIDTH; ++x) {
        uint32_t color = t.background;
        for (size_t spot = 0; spot < center_x.size(); ++spot) {
          int weight=std::max(0,256-x_distance[spot][x]-y_distance[spot][y]);
          color = mix_color(color,t.glows[spot],weight*weight*200/65536);
        }
        int noise = dither[(x & 1) | ((y & 1) << 1)];
        uint16_t red = std::min(255, int((color >> 16) & 255) + noise);
        uint16_t green = std::min(255, int((color >> 8) & 255) + noise);
        uint16_t blue = std::min(255, int(color & 255) + noise);
        pixels[y * WIDTH + x] = ((red >> 3) << 11) | ((green >> 2) << 5) | (blue >> 3);
      }
    }
    image = {};
    image.header.magic = LV_IMAGE_HEADER_MAGIC;
    image.header.cf = LV_COLOR_FORMAT_RGB565;
    image.header.w = WIDTH;
    image.header.h = HEIGHT;
    image.header.stride = WIDTH * 2;
    image.data_size = pixels.size() * sizeof(uint16_t);
    image.data = reinterpret_cast<const uint8_t *>(pixels.data());
  }
  lv_obj_set_style_bg_color(screen_, lv_color_hex(t.background), 0);
  lv_obj_set_style_bg_opa(screen_, LV_OPA_COVER, 0);
  lv_obj_set_style_bg_image_src(screen_, &image, 0);
}

lv_obj_t *Panel::card(lv_obj_t *parent, int x, int y, int w, int h, int radius) {
  lv_obj_t *object = lv_obj_create(parent);
  plain(object);
  lv_obj_set_pos(object, x, y);
  lv_obj_set_size(object, w, h);
  lv_obj_set_style_radius(object, radius, 0);
  lv_obj_set_style_bg_color(object, lv_color_hex(theme().surface), 0);
  lv_obj_set_style_bg_opa(object, settings_.theme ? 230 : 210, 0);
  lv_obj_set_style_border_width(object, 1, 0);
  lv_obj_set_style_border_color(object, lv_color_hex(theme().edge), 0);
  lv_obj_set_style_border_opa(object, 185, 0);
  return object;
}

lv_obj_t *Panel::label(lv_obj_t *parent, std::string text, int x, int y, int w,
                        const lv_font_t *font, uint32_t color, lv_text_align_t align) {
  auto *object = lv_label_create(parent);
  lv_obj_set_pos(object, x, y);
  lv_obj_set_width(object, w);
  lv_label_set_long_mode(object, LV_LABEL_LONG_DOT);
  lv_obj_set_style_text_font(object, font, 0);
  lv_obj_set_style_text_color(object, lv_color_hex(color), 0);
  lv_obj_set_style_text_align(object, align, 0);
  lv_obj_set_style_text_letter_space(object, 0, 0);
  lv_obj_set_style_text_line_space(object, 2, 0);
  lv_label_set_text(object, text.c_str());
  return object;
}

lv_obj_t *Panel::value_label(lv_obj_t *parent, int x, int y, int w, const lv_font_t *font,
                              uint32_t color, std::function<std::string()> render,
                              lv_text_align_t align) {
  std::string initial = render();
  auto *object = label(parent, initial, x, y, w, font, color, align);
  texts_.push_back(TextBinding{object, std::move(render), std::move(initial)});
  return object;
}

void Panel::title(lv_obj_t *parent, const std::string &text, int x, int y, int width) {
  label(parent, text, x, y, width, fsmall(), theme().muted);
}

void Panel::light_dot(lv_obj_t *parent, int x, int y, uint32_t color, int size) {
  auto *dot = lv_obj_create(parent);
  plain(dot);
  lv_obj_set_pos(dot, x, y);
  lv_obj_set_size(dot, size, size);
  lv_obj_set_style_radius(dot, LV_RADIUS_CIRCLE, 0);
  lv_obj_set_style_bg_opa(dot, LV_OPA_COVER, 0);
  lv_obj_set_style_bg_color(dot, lv_color_hex(color), 0);
}

void Panel::pulse_dot(lv_obj_t *parent, int x, int y, uint32_t color, std::function<bool()> active) {
  light_dot(parent,x,y,color,9);
  auto *dot=lv_obj_get_child(parent,-1);
  lv_obj_set_style_bg_opa(dot,75,0);
  pulses_.push_back(Pulse{dot,std::move(active),false});
}

void Panel::bind(lv_obj_t *object, int action) {
  lv_obj_set_clickable(object, true);
  lv_obj_set_user_data(object, reinterpret_cast<void *>(static_cast<intptr_t>(action)));
  lv_obj_add_event_cb(object, on_click, LV_EVENT_CLICKED, this);
}

void Panel::on_click(lv_event_t *event) {
  auto *panel = static_cast<Panel *>(lv_event_get_user_data(event));
  auto *target = lv_event_get_current_target_obj(event);
  if (panel && target) panel->handle_action(int(reinterpret_cast<intptr_t>(lv_obj_get_user_data(target))));
}

lv_obj_t *Panel::button(lv_obj_t *parent, const std::string &text, int x, int y, int w,
                         int h, int action, bool active) {
  auto *object = card(parent, x, y, w, h, 11);
  lv_obj_set_style_bg_opa(object, LV_OPA_COVER, 0);
  lv_obj_set_style_bg_color(object, lv_color_hex(active ? theme().accent : theme().chip), 0);
  lv_obj_set_style_bg_color(object, lv_color_hex(theme().accent), LV_STATE_PRESSED);
  lv_obj_set_style_border_opa(object, active ? 0 : 130, 0);
  auto *caption = label(object, text, 2, 0, w - 4, fsmall(),
                        active ? theme().on_accent : theme().ink, LV_TEXT_ALIGN_CENTER);
  lv_obj_center(caption);
  bind(object, action);
  return object;
}

void Panel::bar(lv_obj_t *parent, int x, int y, int width, int height, uint32_t color,
                  std::function<float()> value) {
  auto *object = lv_bar_create(parent);
  lv_obj_set_pos(object, x, y);
  lv_obj_set_size(object, width, height);
  lv_obj_set_style_bg_color(object, lv_color_hex(theme().chip), LV_PART_MAIN);
  lv_obj_set_style_bg_opa(object, LV_OPA_COVER, LV_PART_MAIN);
  lv_obj_set_style_radius(object, 5, LV_PART_MAIN);
  lv_obj_set_style_bg_color(object, lv_color_hex(color), LV_PART_INDICATOR);
  lv_obj_set_style_bg_opa(object, LV_OPA_COVER, LV_PART_INDICATOR);
  lv_obj_set_style_radius(object, 5, LV_PART_INDICATOR);
  lv_obj_set_style_anim_duration(object, 260, 0);
  lv_bar_set_range(object, 0, 100);
  const int initial = percent(value());
  lv_bar_set_value(object, initial, LV_ANIM_OFF);
  progress_.push_back(ProgressBinding{object, std::move(value), initial, false});
}

lv_obj_t *Panel::ring(lv_obj_t *parent, int x, int y, int diameter, int thickness,
                       uint32_t color, std::function<float()> value) {
  auto *object = lv_arc_create(parent);
  lv_obj_remove_style_all(object);
  lv_obj_set_pos(object, x, y);
  lv_obj_set_size(object, diameter, diameter);
  lv_obj_set_style_arc_width(object, thickness, LV_PART_MAIN);
  lv_obj_set_style_arc_color(object, lv_color_hex(theme().chip), LV_PART_MAIN);
  lv_obj_set_style_arc_opa(object, LV_OPA_COVER, LV_PART_MAIN);
  lv_obj_set_style_arc_width(object, thickness, LV_PART_INDICATOR);
  lv_obj_set_style_arc_color(object, lv_color_hex(color), LV_PART_INDICATOR);
  lv_obj_set_style_arc_opa(object, LV_OPA_COVER, LV_PART_INDICATOR);
  lv_obj_set_style_arc_rounded(object, true, LV_PART_MAIN);
  lv_obj_set_style_arc_rounded(object, true, LV_PART_INDICATOR);
  lv_obj_remove_style(object, nullptr, LV_PART_KNOB);
  lv_obj_set_clickable(object, false);
  lv_arc_set_rotation(object, 135);
  lv_arc_set_bg_angles(object, 0, 270);
  lv_arc_set_range(object, 0, 100);
  int initial = percent(value());
  lv_arc_set_value(object, initial);
  progress_.push_back(ProgressBinding{object, std::move(value), initial, true});
  return object;
}

void Panel::sparkline(lv_obj_t *parent, const std::string &key, int x, int y,
                       int width, int height, uint32_t color) {
  auto *plot = lv_obj_create(parent);
  plain(plot);
  lv_obj_set_pos(plot, x, y);
  lv_obj_set_size(plot, width, height);
  Sparkline chart{plot, key, {}, color};
  const int spacing = width / chart.segments.size();
  for (size_t i = 0; i < chart.segments.size(); ++i) {
    auto *segment = lv_obj_create(plot);
    plain(segment);
    lv_obj_set_size(segment, std::max(2, spacing - 2), 1);
    lv_obj_set_pos(segment, i * spacing, height - 1);
    lv_obj_set_style_bg_color(segment, lv_color_hex(color), 0);
    lv_obj_set_style_bg_opa(segment, 180, 0);
    lv_obj_set_style_radius(segment, 3, 0);
    chart.segments[i] = segment;
  }
  sparklines_.push_back(chart);
}

void Panel::update_sparklines() {
  for (auto &chart : sparklines_) {
    const Metric *source = metric(chart.metric);
    if (!source || source->history_size < 2) {
      for (auto *segment : chart.segments) lv_obj_set_hidden(segment, true);
      continue;
    }
    std::array<float, 16> values{};
    float lower = INFINITY, upper = -INFINITY;
    for (size_t i = 0; i < values.size(); ++i) {
      const int sample = (i * (source->history_size - 1)) / (values.size() - 1);
      int idx = (source->history_next + source->history.size() - source->history_size + sample) %
          source->history.size();
      values[i] = source->history[idx];
      if (std::isfinite(values[i])) {
        lower = std::min(lower, values[i]);
        upper = std::max(upper, values[i]);
      }
    }
    int height = lv_obj_get_height(chart.parent);
    if (height <= 0) height = 22;
    for (size_t i = 0; i < values.size(); ++i) {
      auto *segment = chart.segments[i];
      if (!std::isfinite(values[i])) {
        lv_obj_set_hidden(segment, true);
        continue;
      }
      lv_obj_set_hidden(segment, false);
      const float normalized = upper - lower > 0.001f ? (values[i] - lower) / (upper - lower) : 0.5f;
      int h = 3 + int(normalized * (height - 4));
      lv_obj_set_height(segment, h);
      lv_obj_set_y(segment, height - h);
    }
  }
}

void Panel::small_metric(int x, int y, int w, int h, const std::string &caption,
                          const std::string &key, int decimals, const std::string &unit,
                          uint32_t color, bool with_history) {
  auto *box = card(screen_, x, y, w, h);
  light_dot(box, 12, 14, color, 7);
  title(box, caption, 25, 8, w - 34);
  value_label(box, 12, 32, w - 23, fmedium(), color,
      [this,key,decimals,unit] { return value(key, decimals, unit.c_str()); });
  if (with_history) sparkline(box, key, 12, h - 29, w - 24, 21, color);
}

void Panel::build_header(const char *caption, bool gear) {
  label(screen_, caption, 14, 8, 203, fmedium(), theme().ink);
  value_label(screen_, 218, 9, gear ? 55 : 87, fnormal(), theme().ink,
              [this] { return read_clock(); }, LV_TEXT_ALIGN_RIGHT);
  value_label(screen_, 15, 36, 235, fsmall(), theme().muted, [this] {
    return connected() ? state("fault") == "on" ? "Требует внимания" : "На связи · Бойлерная" : "Нет связи с Home Assistant";
  });
  if (gear) button(screen_, "···", 280, 9, 29, 33, SETTINGS);
}

void Panel::build_nav() {
  auto *nav = card(screen_, 8, 428, 304, 44, 15);
  const std::array<std::pair<const char *, int>, 4> items{{{"Дом",HOME},{"Зоны",ZONES},{"Вода",WATER},{"Вент.",VENT}}};
  for (size_t i = 0; i < items.size(); ++i) {
    bool selected = (i == 0 && page_ == Page::HOME) ||
        (i == 1 && (page_ == Page::ZONES || page_ == Page::THERMOSTAT)) ||
        (i == 2 && page_ == Page::WATER) || (i == 3 && page_ == Page::VENT);
    button(nav, items[i].first, 4 + i * 75, 4, 71, 35, items[i].second, selected);
  }
}

void Panel::build_home() {
  build_header("Бойлерная");
  button(screen_, "Сводка", 12, 58, 94, 36, SETTINGS_HOME0, settings_.home == 0);
  button(screen_, "Обзор", 113, 58, 94, 36, SETTINGS_HOME1, settings_.home == 1);
  button(screen_, "Крупно", 214, 58, 94, 36, SETTINGS_HOME2, settings_.home == 2);
  if (settings_.home == 0) build_summary();
  else if (settings_.home == 1) build_overview();
  else build_large();
  build_nav();
}

void Panel::build_summary() {
  auto *hero = card(screen_, 12, 104, 296, 122, 18);
  title(hero, "ТЕМПЕРАТУРА ДОМА", 13, 10, 268);
  value_label(hero, 12, 31, 166, flarge(), theme().ink,
              [this] { return value("indoor", 1, "°"); });
  pulse_dot(hero,13,87,theme().heat,[this]{return state("heat")=="on";});
  value_label(hero, 27, 82, 153, fsmall(), theme().muted, [this] {
    return state("heat") == "on" ? "Котёл: запрос тепла" : state("heat") == "off" ? "Котёл ожидает" : "Котёл недоступен";
  });
  auto *outside = card(hero, 182, 13, 102, 93, 13);
  title(outside, "На улице", 9, 8, 85);
  value_label(outside, 7, 31, 89, fmedium(), theme().cold, [this] { return value("outdoor", 1, "°"); });
  value_label(outside, 8, 66, 86, fsmall(), theme().muted, [this] { return value("loss", 1, " кВт"); });
  bind(hero, ZONES);
  small_metric(12, 235, 144, 84, "Горячая вода", "dhw", 1, "°", theme().heat);
  bind(lv_obj_get_child(screen_, -1), ZONES);
  small_metric(164, 235, 144, 84, "Вентиляция", "vent_flow", 0, " м³/ч", theme().cold);
  bind(lv_obj_get_child(screen_, -1), VENT);
  auto *water = card(screen_, 12, 328, 144, 90);
  light_dot(water, 12, 15, theme().cold, 8);
  title(water, "Вода сегодня", 25, 9, 115);
  value_label(water, 12, 32, 132, fmedium(), theme().ink, [this] {
    return format_number(num("water_today") * 1000, 0, " л");
  });
  value_label(water, 12, 65, 130, fsmall(), theme().muted, [this]{ return "Соль " + value("salt",0,"%"); });
  bind(water, WATER);
  auto *energy = card(screen_, 164, 328, 144, 90);
  light_dot(energy, 12, 15, theme().warning, 8);
  title(energy,"Энергия", 25, 9, 108);
  value_label(energy, 12, 32, 132, fmedium(), theme().ink, [this] { return value("cost",0," ₽"); });
  value_label(energy, 12, 65, 132, fsmall(), theme().muted, [this] { return value("energy",1," кВт·ч"); });
}

void Panel::build_overview() {
  small_metric(12,104,144,99,"Улица","outdoor",1,"°",theme().cold,true);
  small_metric(164,104,144,99,"Дом","indoor",1,"°",theme().ink,true);
  small_metric(12,211,144,99,"Бойлер","dhw",1,"°",theme().heat,true);
  small_metric(164,211,144,99,"Дом теряет","loss",1," кВт",theme().heat,true);
  small_metric(12,318,144,100,"Вода, сегодня","water_today",2," м³",theme().cold,true);
  small_metric(164,318,144,100,"Вентиляция","vent_flow",0," м³/ч",theme().good,true);
  bind(lv_obj_get_child(screen_, -2), WATER);
  bind(lv_obj_get_child(screen_, -1), VENT);
}

void Panel::build_large() {
  auto large_card = [this](int y, const std::string &caption, const std::string &key,
                           uint32_t color, const std::string &sub, int action) {
    auto *box = card(screen_, 12, y, 296, 98, 18);
    light_dot(box, 15, 17, color, 10);
    title(box, caption, 31, 11, 144);
    label(box, sub, 16, 57, 148, fsmall(), theme().muted);
    value_label(box, 150, 25, 135, flarge(), color, [this,key]{ return value(key,1,"°"); }, LV_TEXT_ALIGN_RIGHT);
    bind(box, action);
  };
  large_card(104,"В доме","indoor",theme().ink,"Ср. температура",ZONES);
  large_card(212,"На улице","outdoor",theme().cold,"Наружный датчик",ZONES);
  large_card(320,"Горячая вода","dhw",theme().heat,"Бойлер ГВС",ZONES);
}

void Panel::build_zones() {
  build_header("Температуры");
  auto *list=lv_obj_create(screen_);
  plain(list);
  lv_obj_set_pos(list,12,63);
  lv_obj_set_size(list,296,355);
  if(zones_.size()>6){
    lv_obj_set_scrollable(list,true);
    lv_obj_set_scroll_dir(list,LV_DIR_VER);
    lv_obj_set_scrollbar_mode(list,LV_SCROLLBAR_MODE_AUTO);
  }
  int y = 0;
  for (size_t i = 0; i < zones_.size(); ++i) {
    auto *box = card(list, 0, y, 296, 55, 13);
    light_dot(box, 12, 16, zones_[i].boiler ? theme().cold : theme().heat, 7);
    label(box, zones_[i].name, 25, 7, 153, fnormal(), theme().ink);
    value_label(box, 25, 32, 145, fsmall(), theme().muted, [this,i]{ return zone_status(zones_[i]); });
    value_label(box, 171, 4, 111, fmedium(), theme().ink, [this,i] {
      return connected() ? format_number(zones_[i].current,1,"°") : "—";
    }, LV_TEXT_ALIGN_RIGHT);
    value_label(box, 174, 33, 108, fsmall(), theme().muted, [this,i] {
      return connected() ? "Цель " + format_number(zones_[i].target,1,"°") : "Цель —";
    }, LV_TEXT_ALIGN_RIGHT);
    bind(box, ZONE_BASE + i);
    y += 59;
  }
  build_nav();
}

void Panel::build_thermostat() {
  if (selected_zone_ >= zones_.size()) selected_zone_ = 0;
  const auto &zone = zones_[selected_zone_];
  build_header(zone.name.c_str(), false);
  auto *back = button(screen_, "Все зоны", 12, 61, 93, 32, ZONES);
  (void)back;
  value_label(screen_, 112, 67, 196, fsmall(), theme().muted,
      [this]{return zone_status(zones_[selected_zone_]);}, LV_TEXT_ALIGN_RIGHT);
  ring(screen_, 63, 101, 194, 11, zone.boiler ? theme().cold : theme().heat, [this] {
    const auto &z = zones_[selected_zone_];
    float target = std::isfinite(z.pending) ? z.pending : z.target;
    return connected() ? (target - z.minimum) * 100 / (z.maximum - z.minimum) : NAN;
  });
  value_label(screen_,68,137,184,fsmall(),theme().muted,[this]{
    const auto &z=zones_[selected_zone_];
    if (z.boiler) return std::string("ВОДА В БОЙЛЕРЕ");
    if (connected() && std::isfinite(z.floor) && std::abs(z.current-z.floor)<0.3f) return std::string("ПО ДАТЧИКУ ПОЛА");
    return std::string("В ЗОНЕ");
  },LV_TEXT_ALIGN_CENTER);
  value_label(screen_, 50, 165, 220, fclock(), theme().ink, [this] {
    const auto &z = zones_[selected_zone_];
    return connected() ? format_number(z.current,1,"°") : "—";
  }, LV_TEXT_ALIGN_CENTER);
  value_label(screen_, 55, 237, 210, fnormal(), theme().accent, [this] {
    const auto &z = zones_[selected_zone_];
    return "Цель " + (connected() ? format_number(std::isfinite(z.pending) ? z.pending : z.target,1,"°") : "—");
  }, LV_TEXT_ALIGN_CENTER);
  button(screen_, "−", 28, 294, 80, 57, TARGET_DOWN);
  button(screen_, "+", 212, 294, 80, 57, TARGET_UP);
  value_label(screen_, 111, 305, 98, fmedium(), theme().ink, [this]{
    const auto &z = zones_[selected_zone_];
    return connected() ? format_number(std::isfinite(z.pending) ? z.pending : z.target,1,"°") : "—";
  }, LV_TEXT_ALIGN_CENTER);
  value_label(screen_, 110, 334, 100, fsmall(), theme().muted, [this] {
    return std::isfinite(zones_[selected_zone_].pending) ? "Отправка..." : "Уставка";
  }, LV_TEXT_ALIGN_CENTER);
  auto *details = card(screen_, 12, 361, 296, 58);
  value_label(details,10,8,133,fsmall(),theme().muted,[this]{
    const auto &z=zones_[selected_zone_];
    if (connected() && std::isfinite(z.air) && std::isfinite(z.floor))
      return "Воздух "+format_number(z.air,1,"°");
    return std::string("Мощность");
  });
  value_label(details, 10, 28, 133, fnormal(), theme().heat,[this] {
    const auto &z=zones_[selected_zone_];
    if (connected() && std::isfinite(z.air) && std::isfinite(z.floor))
      return "Пол "+format_number(z.floor,1,"°");
    return connected() ? format_number(z.power,0,"%") : "—";
  });
  auto *mode = button(details, "Режим", 146, 8, 138, 40, ZONE_POWER);
  value_label(mode, 5, 9, 128, fsmall(), theme().ink,
      [this] { return zones_[selected_zone_].mode == "off" ? "Включить" : "Выключить"; },
      LV_TEXT_ALIGN_CENTER);
  lv_obj_set_hidden(lv_obj_get_child(mode, 0), true);
  build_nav();
}

void Panel::build_water() {
  build_header("Водоочистка");
  const auto make_filter = [this](int x, const char *caption, const char *key, uint32_t color) {
    auto *box = card(screen_, x, 63, 144, 119);
    title(box, caption, 11, 9, 128);
    ring(box, 34, 30, 75, 6, color, [this,key] { return num(key); });
    value_label(box, 27, 55, 90, fmedium(), theme().ink,
                [this,key] { return value(key,0,"%"); }, LV_TEXT_ALIGN_CENTER);
    title(box, "Ресурс", 43, 102, 78);
  };
  make_filter(12, "Оксидайзер", "oxidizer", theme().warning);
  make_filter(164, "Умягчитель", "softener", theme().cold);
  auto *salt = card(screen_, 12, 191, 144, 103);
  title(salt, "Соль", 11, 9, 120);
  value_label(salt, 10, 30, 124, fmedium(), theme().warning, [this]{ return value("salt",0,"%"); });
  bar(salt, 11, 69, 122, 6, theme().warning, [this]{ return num("salt"); });
  value_label(salt, 10, 82, 124, fsmall(), theme().muted, [this]{
    return std::isfinite(num("salt")) && num("salt") < 15 ? "Мало соли" : "Запас соли";
  });
  auto *usage = card(screen_, 164, 191, 144, 103);
  title(usage,"Вода сегодня",11,9,126);
  value_label(usage,10,30,123,fmedium(),theme().cold,[this]{
    return format_number(num("water_today")*1000,0," л");
  });
  value_label(usage,10,67,124,fsmall(),theme().muted,[this]{return value("water_flow",2," м³/ч");});
  auto *filters = card(screen_,12,303,296,73);
  title(filters,"Картриджи BB20",11,7,152);
  value_label(filters,11,30,136,fnormal(),theme().ink,[this] {return "Вход " + value("filter_in",0,"%");});
  value_label(filters,149,30,134,fnormal(),theme().ink,[this] {return "Выход " + value("filter_out",0,"%");});
  bar(filters,12,56,126,6,theme().warning,[this]{return num("filter_in");});
  bar(filters,152,56,128,6,theme().warning,[this]{return num("filter_out");});
  auto *action = button(screen_, "Соль засыпана", 12, 385, 296, 34, SALT_CONFIRM);
  (void)action;
  build_nav();
}

void Panel::build_vent() {
  build_header("Вентиляция");
  auto *status = card(screen_,12,63,296,112,18);
  title(status,"РЕЖИМ",12,10,270);
  value_label(status,12,33,272,fmedium(),theme().ink,[this]{
    auto mode = state("vent_mode");
    return mode.empty() ? std::string("Нет данных") : mode;
  });
  pulse_dot(status,12,75,theme().good,[this]{return state("vent_request")=="on";});
  value_label(status,27,70,257,fsmall(),theme().muted,[this]{
    auto request = state("vent_request");
    return request=="on" ? "Запрос вентиляции активен" : request=="off" ? "Запрос отсутствует" : "Нет связи";
  });
  small_metric(12,184,144,91,"Расход","vent_flow",0," м³/ч",theme().cold);
  small_metric(164,184,144,91,"Потери","vent_loss",0," Вт",theme().heat);
  small_metric(12,283,144,66,"Кратность","vent_exchange",2," 1/ч",theme().good);
  auto *mode = card(screen_,164,283,144,66);
  title(mode,"Запрос",12,8,121);
  value_label(mode,12,32,120,fnormal(),theme().ink,[this]{
    return state("vent_request") == "on" ? "Активен" : state("vent_request") == "off" ? "Ожидание" : "—";
  });
  for (size_t i = 0; i < std::min<size_t>(4,vent_modes_.size()); ++i) {
    button(screen_,vent_modes_[i],12+(i%2)*152,357+(i/2)*31,144,28,MODE_BASE+i,
        state("vent_mode")==vent_modes_[i]);
  }
  build_nav();
}

void Panel::build_settings() {
  build_header("Панель",false);
  title(screen_,"ОФОРМЛЕНИЕ",13,60,285);
  button(screen_,"Графит",12,80,144,37,THEME_DARK,settings_.theme==0);
  button(screen_,"Тёплая",164,80,144,37,THEME_LIGHT,settings_.theme==1);
  title(screen_,"ДОМАШНИЙ ЭКРАН",13,127,290);
  button(screen_,"Сводка",12,147,94,34,SETTINGS_HOME0,settings_.home==0);
  button(screen_,"Обзор",113,147,94,34,SETTINGS_HOME1,settings_.home==1);
  button(screen_,"Крупно",214,147,94,34,SETTINGS_HOME2,settings_.home==2);
  auto step_setting=[this](int y,const char *caption,std::function<std::string()> text,int down,int up) {
    auto *row=card(screen_,12,y,296,49,12);
    title(row,caption,10,16,130);
    button(row,"−",147,7,38,34,down);
    value_label(row,188,12,57,fnormal(),theme().ink,std::move(text),LV_TEXT_ALIGN_CENTER);
    button(row,"+",250,7,38,34,up);
  };
  step_setting(191,"Яркость",[this]{return std::to_string(settings_.brightness)+"%";},BRIGHTNESS_DOWN,BRIGHTNESS_UP);
  step_setting(247,"Яркость часов",[this]{return std::to_string(settings_.dim)+"%";},DIM_DOWN,DIM_UP);
  step_setting(303,"Время простоя",[this]{
    if (!settings_.timeout) return std::string("Нет");
    if (settings_.timeout < 60) return std::to_string(settings_.timeout)+" с";
    return std::to_string(settings_.timeout/60)+" мин";
  },TIMEOUT_DOWN,TIMEOUT_UP);
  button(screen_,settings_.standby_mode ? "Экран гаснет" : "В ожидании часы",
         12,360,144,54,TOGGLE_STANDBY);
  button(screen_,"Настройка кнопок",164,360,144,54,BUTTON_SETTINGS);
  build_nav();
}

void Panel::build_buttons() {
  build_header("Кнопки",false);
  title(screen_,"Назначение каждой кнопки отдельно",12,60,296);
  button(screen_,"Назад",248,33,60,25,BACK);
  for (int i=0;i<3;++i) {
    auto *row=card(screen_,12,85+i*80,296,73);
    label(row,"Кнопка "+std::to_string(i+1),11,7,268,fnormal(),theme().ink);
    button(row,"<",8,35,39,30,BUTTON_PREV_BASE+i);
    value_label(row,50,42,196,fsmall(),theme().muted,[this,i]{return assignment_name(i);},LV_TEXT_ALIGN_CENTER);
    button(row,">",249,35,39,30,BUTTON_NEXT_BASE+i);
  }
  title(screen_,"ФИЗИЧЕСКИЕ РЕЛЕ",13,333,290);
  for (int i=0;i<3;++i) {
    auto *b=button(screen_,"",12+i*101,354,94,52,RELAY_TOGGLE_BASE+i);
    value_label(b,4,8,86,fsmall(),theme().ink,[i]{return "Реле "+std::to_string(i+1);},LV_TEXT_ALIGN_CENTER);
    value_label(b,4,29,86,fsmall(),theme().muted,[this,i]{
      return relay_valid_[i] ? (relay_state_[i] ? "Вкл" : "Выкл") : "Недоступно";
    },LV_TEXT_ALIGN_CENTER);
  }
  build_nav();
}

void Panel::build_standby() {
  value_label(screen_,20,119,280,fclock(),theme().ink,[this]{return read_clock();},LV_TEXT_ALIGN_CENTER);
  value_label(screen_,20,198,280,fnormal(),theme().muted,[this]{return read_date();},LV_TEXT_ALIGN_CENTER);
  auto *info=card(screen_,32,266,256,80,16);
  title(info,"В доме",15,10,112);
  title(info,"На улице",141,10,100);
  value_label(info,15,34,110,fmedium(),theme().ink,[this]{return value("indoor",1,"°");});
  value_label(info,141,34,105,fmedium(),theme().cold,[this]{return value("outdoor",1,"°");});
  label(screen_,"Коснитесь экрана",20,421,280,fsmall(),theme().muted,LV_TEXT_ALIGN_CENTER);
  bind(screen_,WAKE);
}

void Panel::navigate(Page page) {
  pending_page_=page;
  page_change_=true;
  last_activity_=millis();
}

void Panel::draw_page(Page next, bool animate) {
  if (next==Page::STANDBY && page_!=Page::STANDBY) last_page_=page_;
  page_=next;
  texts_.clear();
  progress_.clear();
  sparklines_.clear();
  pulses_.clear();
  message_=nullptr;
  auto *new_screen=lv_obj_create(nullptr);
  screen_=new_screen;
  plain(screen_);
  lv_obj_set_size(screen_,WIDTH,HEIGHT);
  render_background();
  switch (page_) {
    case Page::HOME:build_home();break;
    case Page::ZONES:build_zones();break;
    case Page::THERMOSTAT:build_thermostat();break;
    case Page::WATER:build_water();break;
    case Page::VENT:build_vent();break;
    case Page::SETTINGS:build_settings();break;
    case Page::BUTTONS:build_buttons();break;
    case Page::STANDBY:build_standby();break;
  }
  lv_obj_update_layout(screen_);
  update_sparklines();
  const bool fade=animate && page_!=Page::STANDBY;
  lv_screen_load_anim(screen_,fade?LV_SCREEN_LOAD_ANIM_FADE_ON:LV_SCREEN_LOAD_ANIM_NONE,fade?150:0,0,true);
  transition_until_=millis()+(fade?190:1);
  if (page_==Page::STANDBY) apply_brightness(settings_.standby_mode?0:settings_.dim);
  else restore_brightness();
  dirty_=true;
}

void Panel::update_ui(uint32_t now,bool force) {
  last_ui_update_=now;
  dirty_=false;
  for (auto &binding:texts_) {
    const std::string text=binding.render();
    if (force || text!=binding.last) {
      lv_label_set_text(binding.label,text.c_str());
      binding.last=text;
    }
  }
  for (auto &binding:progress_) {
    const int value=percent(binding.value());
    if (!force && binding.last==value) continue;
    if (binding.arc) {
      lv_anim_t animation;
      lv_anim_init(&animation);
      lv_anim_set_var(&animation,binding.object);
      lv_anim_set_exec_cb(&animation,[](void *object,int32_t progress) {
        lv_arc_set_value(static_cast<lv_obj_t*>(object),progress);
      });
      lv_anim_set_values(&animation,binding.last,value);
      lv_anim_set_duration(&animation,250);
      lv_anim_set_path_cb(&animation,lv_anim_path_ease_out);
      lv_anim_start(&animation);
    } else lv_bar_set_value(binding.object,value,LV_ANIM_ON);
    binding.last=value;
  }
  for (auto &pulse:pulses_) {
    bool running=pulse.active();
    if (running!=pulse.running) {
      lv_anim_delete(pulse.object,nullptr);
      if (running) {
        lv_anim_t animation;
        lv_anim_init(&animation);
        lv_anim_set_var(&animation,pulse.object);
        lv_anim_set_exec_cb(&animation,[](void *obj,int32_t opacity){
          lv_obj_set_style_bg_opa(static_cast<lv_obj_t*>(obj),opacity,0);
        });
        lv_anim_set_values(&animation,90,255);
        lv_anim_set_duration(&animation,850);
        lv_anim_set_playback_duration(&animation,850);
        lv_anim_set_repeat_count(&animation,LV_ANIM_REPEAT_INFINITE);
        lv_anim_set_path_cb(&animation,lv_anim_path_ease_in_out);
        lv_anim_start(&animation);
      } else lv_obj_set_style_bg_opa(pulse.object,75,0);
      pulse.running=running;
    }
  }
  if (message_ && static_cast<int32_t>(now-message_until_)>=0) {
    lv_obj_delete(message_);
    message_=nullptr;
  }
  if (salt_pending_ && static_cast<int32_t>(now-salt_until_)>=0) salt_pending_=false;
}

void Panel::show_message(std::string text) {
  if (!screen_ || page_==Page::STANDBY) return;
  if (message_) lv_obj_delete(message_);
  message_=card(screen_,14,385,292,40,12);
  lv_obj_set_style_bg_color(message_,lv_color_hex(theme().chip),0);
  lv_obj_set_style_bg_opa(message_,LV_OPA_COVER,0);
  auto *caption=label(message_,std::move(text),5,5,280,fsmall(),theme().ink,LV_TEXT_ALIGN_CENTER);
  lv_obj_center(caption);
  lv_obj_set_clickable(message_,false);
  message_until_=millis()+2200;
}

void Panel::handle_action(int action) {
  last_activity_=millis();
  if (page_==Page::STANDBY) {pointer_activity();return;}
  if (action>=ZONE_BASE && action<ZONE_BASE+int(zones_.size())) {
    selected_zone_=action-ZONE_BASE;
    navigate(Page::THERMOSTAT);
    return;
  }
  if (action>=MODE_BASE && action<MODE_BASE+int(vent_modes_.size())) {choose_mode(action-MODE_BASE);return;}
  if (action>=RELAY_TOGGLE_BASE && action<RELAY_TOGGLE_BASE+3) {
    int index=action-RELAY_TOGGLE_BASE;
    bool state=false;
    if (!read_relay(index,state) || !set_relay(index,!state)) show_message("Реле недоступно");
    return;
  }
  if ((action>=BUTTON_PREV_BASE&&action<BUTTON_PREV_BASE+3) ||
      (action>=BUTTON_NEXT_BASE&&action<BUTTON_NEXT_BASE+3)) {
    const bool next=action>=BUTTON_NEXT_BASE;
    const int index=action-(next?BUTTON_NEXT_BASE:BUTTON_PREV_BASE);
    const int count=5+targets_.size();
    settings_.assignment[index]=(settings_.assignment[index]+(next?1:count-1))%count;
    settings_changed();
    return;
  }
  switch(action) {
    case HOME:navigate(Page::HOME);break;
    case ZONES:navigate(Page::ZONES);break;
    case WATER:navigate(Page::WATER);break;
    case VENT:navigate(Page::VENT);break;
    case SETTINGS:navigate(Page::SETTINGS);break;
    case BUTTON_SETTINGS:navigate(Page::BUTTONS);break;
    case BACK:navigate(Page::SETTINGS);break;
    case TARGET_DOWN:set_zone_target(-1);break;
    case TARGET_UP:set_zone_target(1);break;
    case ZONE_POWER:{
      auto &zone=zones_[selected_zone_];
      if (zone.mode.empty()||zone.mode=="unavailable"||zone.mode=="unknown") {show_message("Зона недоступна");break;}
      std::string mode=zone.mode=="off"?"heat":"off";
      if(service("climate.set_hvac_mode",zone.entity,"hvac_mode",mode)){
        if(simulation_)zone.mode=mode;
        show_message("Режим отправлен");
      }
      break;
    }
    case HEAT_TOGGLE:
      if(auto *heat=metric("heating_enabled");heat&&heat->available())
        service("switch.toggle",heat->entity);
      break;
    case CHANGE_THEME:case THEME_DARK:case THEME_LIGHT:
      settings_.theme=action==THEME_DARK?0:action==THEME_LIGHT?1:1-settings_.theme;
      settings_changed();navigate(page_);break;
    case SETTINGS_HOME0:case SETTINGS_HOME1:case SETTINGS_HOME2:
      settings_.home=action-SETTINGS_HOME0;settings_changed();navigate(page_);break;
    case HOME_PREV:case HOME_NEXT:
      settings_.home=(settings_.home+(action==HOME_NEXT?1:2))%3;settings_changed();navigate(Page::HOME);break;
    case BRIGHTNESS_DOWN:case BRIGHTNESS_UP:
      settings_.brightness=std::clamp(settings_.brightness+(action==BRIGHTNESS_UP?5:-5),15,100);
      settings_.dim=std::min(settings_.dim,settings_.brightness);settings_changed();restore_brightness();break;
    case DIM_DOWN:case DIM_UP:
      settings_.dim=std::clamp(settings_.dim+(action==DIM_UP?2:-2),1,settings_.brightness);settings_changed();break;
    case TIMEOUT_DOWN:case TIMEOUT_UP:{
      auto found=std::find(WAIT_SECONDS.begin(),WAIT_SECONDS.end(),settings_.timeout);
      int idx=found==WAIT_SECONDS.end()?2:found-WAIT_SECONDS.begin();
      idx=std::clamp(idx+(action==TIMEOUT_UP?1:-1),0,int(WAIT_SECONDS.size()-1));
      settings_.timeout=WAIT_SECONDS[idx];settings_changed();break;
    }
    case TOGGLE_STANDBY:settings_.standby_mode=1-settings_.standby_mode;settings_changed();navigate(page_);break;
    case STANDBY_NOW:navigate(Page::STANDBY);break;
    case SALT_CONFIRM:
      if(!salt_pending_){salt_pending_=true;salt_until_=millis()+5000;show_message("Ещё раз для подтверждения");}
      else {salt_pending_=false;if(service("button.press",salt_button_))show_message("Команда отправлена");}
      break;
    default:break;
  }
  dirty_=true;
}

}  // namespace esphome::boiler_panel
