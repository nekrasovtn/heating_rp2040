#include "panel.h"

#include "esphome/core/hal.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <fstream>

namespace esphome::boiler_panel {
namespace {
const ColorTheme GRAPHITE{0x13161a, 0x20252b, 0x353c44, 0x2a3038, 0xe9ecef, 0xa2adb8,
    0x8fb0d6, 0x111921, 0xf39757, 0x67b4e8, 0x6abf91, 0xedb96a, 0xe77570,
    {0x283c52, 0x382c46, 0x1f4440}};
const ColorTheme WARM{0xf5f1eb, 0xfffdfa, 0xe2d9ce, 0xeee7de, 0x2b2622, 0x796f65,
    0xb9825a, 0xffffff, 0xd96e28, 0x337eaa, 0x298b58, 0xb47818, 0xc65353,
    {0xf3d9c2, 0xe6dff0, 0xd6e8df}};
struct LockChart {
  const char *name, *key, *unit;
  int decimals;
};
constexpr std::array<LockChart, 9> LOCK_CHARTS{{
    {"Датчик улицы", "outdoor", "°", 1}, {"В доме", "indoor", "°", 1},
    {"Дом теряет", "loss", " кВт", 1}, {"Вентиляция", "vent_flow", " м³/ч", 0},
    {"Энергия", "energy", " кВт·ч", 1}, {"Вода сегодня", "water_today", " м³", 2},
    {"Ветер", "wind", " м/с", 1}, {"Влажность", "humidity", "%", 0},
    {"Прогноз погоды", "", "°", 1},
}};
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

const lv_image_dsc_t *Panel::load_background_photo(bool lock, bool separate) {
  if (!photo_available_[separate]) return nullptr;
  auto &photo = photo_cache_[lock];
  const int transparency = lock ? settings_.lock_photo_transparency : 40;
  if (photo.theme == settings_.theme && photo.transparency == transparency && photo.separate == separate)
    return &photo.image;
  std::ifstream input(background_file(separate), std::ios::binary);
  photo.pixels.resize(WIDTH * HEIGHT);
  const auto size = photo.pixels.size() * sizeof(uint16_t);
  if (!input.read(reinterpret_cast<char *>(photo.pixels.data()), size)) {
    photo.theme = -1;
    return nullptr;
  }
  const auto base = theme().background;
  for (int y = 0; y < HEIGHT; ++y) {
    const int original = 96 + std::min(y, HEIGHT - 1 - y) * 55 / (HEIGHT / 2);
    const int weight = transparency <= 40 ? 256 - (256 - original) * transparency / 40 :
                                          original * (100 - transparency) / 60;
    for (int x = 0; x < WIDTH; ++x) {
      auto &pixel = photo.pixels[y * WIDTH + x];
      const uint32_t color = ((pixel & 0xf800) << 8) | ((pixel & 0x07e0) << 5) | ((pixel & 0x001f) << 3);
      const auto shaded = mix_color(base, color, weight);
      pixel = ((shaded >> 8) & 0xf800) | ((shaded >> 5) & 0x07e0) | ((shaded >> 3) & 0x001f);
    }
  }
  photo.image = {};
  photo.image.header.magic = LV_IMAGE_HEADER_MAGIC;
  photo.image.header.cf = LV_COLOR_FORMAT_RGB565;
  photo.image.header.w = WIDTH;
  photo.image.header.h = HEIGHT;
  photo.image.header.stride = WIDTH * 2;
  photo.image.data_size = size;
  photo.image.data = reinterpret_cast<const uint8_t *>(photo.pixels.data());
  photo.theme = settings_.theme;
  photo.transparency = transparency;
  photo.separate = separate;
  return &photo.image;
}

void Panel::render_background() {
  const auto &t = theme();
  const bool lock = page_ == Page::STANDBY;
  const int background = lock && settings_.lock_background > 0 ? settings_.lock_background - 1 : settings_.background;
  lv_obj_set_style_bg_color(screen_, lv_color_hex(t.background), 0);
  lv_obj_set_style_bg_opa(screen_, LV_OPA_COVER, 0);
  if (background == 1) return;
  if (background == 3) {
    const auto *image = load_background_photo(lock, lock && settings_.lock_background == 4);
    if (image) {
      lv_obj_set_style_bg_image_src(screen_, image, 0);
      return;
    }
  }
  if (background == 2) {
    lv_obj_set_style_bg_grad_color(screen_, lv_color_hex(t.glows[1]), 0);
    lv_obj_set_style_bg_grad_dir(screen_, LV_GRAD_DIR_VER, 0);
    return;
  }
  const size_t index = settings_.theme;
  auto &pixels = background_pixels_[index];
  auto &image = background_images_[index];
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
  lv_obj_set_style_bg_image_src(screen_, &image, 0);
}

lv_obj_t *Panel::card(lv_obj_t *parent, int x, int y, int w, int h, int radius) {
  lv_obj_t *object = lv_obj_create(parent);
  plain(object);
  lv_obj_set_pos(object, x, y);
  lv_obj_set_size(object, w, h);
  lv_obj_set_style_radius(object, radius, 0);
  lv_obj_set_style_bg_color(object, lv_color_hex(theme().surface), 0);
  const auto opacity = page_ == Page::STANDBY ? (100 - settings_.lock_card_transparency) * LV_OPA_COVER / 100 :
                                               settings_.theme ? 230 : 210;
  lv_obj_set_style_bg_opa(object, opacity, 0);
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
  if (panel && target && !panel->suppress_click_) panel->handle_action(int(reinterpret_cast<intptr_t>(lv_obj_get_user_data(target))));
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
  sparkline(parent, metric(key), x, y, width, height, color);
}

void Panel::sparkline(lv_obj_t *parent, const Metric *source, int x, int y,
                       int width, int height, uint32_t color, const Zone *zone) {
  auto *plot = lv_obj_create(parent);
  plain(plot);
  lv_obj_set_pos(plot, x, y);
  lv_obj_set_size(plot, width, height);
  auto *chart = new Sparkline{plot, source, color, zone};
  lv_obj_add_event_cb(plot, draw_sparkline, LV_EVENT_DRAW_MAIN, chart);
  lv_obj_add_event_cb(plot, [](lv_event_t *event) {
    delete static_cast<Sparkline *>(lv_event_get_user_data(event));
  }, LV_EVENT_DELETE, chart);
  sparklines_.push_back(chart);
}

void Panel::draw_sparkline(lv_event_t *event) {
  auto &chart = *static_cast<Sparkline *>(lv_event_get_user_data(event));
  auto *layer = lv_event_get_layer(event);
  lv_area_t bounds;
  lv_obj_get_coords(chart.object, &bounds);
  lv_draw_line_dsc_t line;
  lv_draw_line_dsc_init(&line);
  line.color = lv_color_hex(chart.color);
  line.width = 2;
  line.opa = LV_OPA_70;
  lv_draw_triangle_dsc_t fill;
  lv_draw_triangle_dsc_init(&fill);
  fill.color = line.color;
  fill.opa = LV_OPA_20;
  if (chart.count < 2) {
    line.width = 1;
    line.opa = LV_OPA_20;
    line.p1 = {bounds.x1, bounds.y2 - 1};
    line.p2 = {bounds.x2, bounds.y2 - 1};
    lv_draw_line(layer, &line);
    return;
  }
  for (size_t i = 1; i < chart.count; ++i) {
    const auto &a = chart.points[i - 1], &b = chart.points[i];
    if (a.y < 0 || b.y < 0) continue;
    line.p1 = {bounds.x1 + a.x, bounds.y1 + a.y};
    line.p2 = {bounds.x1 + b.x, bounds.y1 + b.y};
    const lv_point_precise_t left{line.p1.x, bounds.y2}, right{line.p2.x, bounds.y2};
    fill.p[0] = line.p1; fill.p[1] = left; fill.p[2] = line.p2;
    lv_draw_triangle(layer, &fill);
    fill.p[0] = left; fill.p[1] = right;
    lv_draw_triangle(layer, &fill);
    lv_draw_line(layer, &line);
  }
  if (chart.reference_y >= 0) {
    line.width = 1;
    line.dash_width = 4;
    line.dash_gap = 4;
    line.opa = LV_OPA_60;
    line.p1 = {bounds.x1, bounds.y1 + chart.reference_y};
    line.p2 = {bounds.x2, bounds.y1 + chart.reference_y};
    lv_draw_line(layer, &line);
  }
  line.width = 3;
  line.dash_width = 0;
  line.opa = LV_OPA_90;
  for (size_t i = 1; i < chart.count; ++i) {
    if (!chart.heating[i - 1]) continue;
    line.p1 = {bounds.x1 + chart.points[i - 1].x, bounds.y2 - 1};
    line.p2 = {bounds.x1 + chart.points[i].x, bounds.y2 - 1};
    lv_draw_line(layer, &line);
  }

}

void Panel::update_sparklines() {
  for (auto *chart : sparklines_) {
    const auto *source = chart->source;
    if (!source) continue;
    const float reference = chart->zone ? chart->zone->target : NAN;
    const bool reference_changed = std::isfinite(reference) != std::isfinite(chart->reference) ||
        (std::isfinite(reference) && chart->reference != reference);
    if (!reference_changed && chart->sample_size == source->history_size && chart->sample_next == source->history_next)
      continue;
    chart->reference = reference;
    chart->sample_size = source->history_size;
    chart->sample_next = source->history_next;
    chart->count = std::min<size_t>(source->history_size, chart->points.size());
    const int width = lv_obj_get_width(chart->object);
    const int height = lv_obj_get_height(chart->object);
    std::array<float, 24> values{};
    float lower = INFINITY, upper = -INFINITY;
    for (size_t i = 0; i < chart->count; ++i) {
      const auto sample = i * (source->history_size - 1) / std::max<size_t>(1, chart->count - 1);
      const auto pos = (source->history_next + source->history.size() - source->history_size + sample) %
          source->history.size();
      values[i] = source->history[pos];
      chart->heating[i] = chart->zone && chart->zone->heating_history[pos];
      if (std::isfinite(values[i])) {
        lower = std::min(lower, values[i]);
        upper = std::max(upper, values[i]);
      }
    }
    if (std::isfinite(lower) && std::isfinite(reference)) {
      lower = std::min(lower, reference);
      upper = std::max(upper, reference);
    }
    const auto project = [lower, upper, height](float value) {
      if (!std::isfinite(value) || !std::isfinite(lower)) return -1;
      const float level = upper - lower > 0.001f ? (value - lower) / (upper - lower) : 0.5f;
      return height - 5 - int(level * (height - 10));
    };
    chart->reference_y = project(reference);
    for (size_t i = 0; i < chart->count; ++i) {
      const int x = 1 + int(i * (width - 3) / std::max<size_t>(1, chart->count - 1));
      chart->points[i] = {x, project(values[i])};
    }
    lv_obj_invalidate(chart->object);
  }
}

void Panel::small_metric(int x, int y, int w, int h, const std::string &caption,
                          const std::string &key, int decimals, const std::string &unit,
                          uint32_t color, bool with_history) {
  auto *box = card(screen_, x, y, w, h);
  if (with_history) sparkline(box, key, 4, 27, w - 8, h - 30, color);
  light_dot(box, 12, 14, color, 7);
  title(box, caption, 25, 8, w - 34);
  value_label(box, 12, 32, w - 23, fmedium(), color,
      [this,key,decimals,unit] { return value(key, decimals, unit.c_str()); });
}

void Panel::build_header(const char *caption) {
  auto *heading = label(screen_, caption, 14, 8, 210, fmedium(), theme().ink);
  lv_label_set_long_mode(heading, LV_LABEL_LONG_CLIP);
  value_label(screen_, 218, 9, 87, fnormal(), theme().ink,
              [this] { return read_clock(); }, LV_TEXT_ALIGN_RIGHT);
}

void Panel::build_nav() {
  const auto active = std::find(DASHBOARDS.begin(), DASHBOARDS.end(), page_);
  if (active == DASHBOARDS.end()) {
    button(screen_, "Домой", 12, 430, 94, 38, HOME);
    return;
  }
  for (size_t i = 0; i < DASHBOARDS.size(); ++i) {
    light_dot(screen_, 107 + 16 * i, 446,
              DASHBOARDS[i] == page_ ? theme().accent : theme().edge, 7);
  }
}

void Panel::build_home() {
  const auto &t = theme();
  if (settings_.home_layout == 0) {
    build_header("Сводка");
    build_summary();
  } else if (settings_.home_layout == 1) {
    build_header("Климат");
    auto *inside = card(screen_, 12, 53, 296, 136, 18);
    title(inside, "В ДОМЕ", 16, 13, 135);
    auto *temperature = value_label(inside, 15, 20, 266, fclock(), t.ink,
                                    [this] { return value("indoor", 1, "°"); });
    lv_label_set_long_mode(temperature, LV_LABEL_LONG_CLIP);
    pulse_dot(inside, 17, 107, t.heat, [this] { return state("heat") == "on"; });
    value_label(inside, 34, 101, 240, fsmall(), t.muted, [this] {
      const auto heat = state("heat");
      return heat == "on" ? "Отопление работает" : heat == "off" ? "Отопление в ожидании" : "Нет данных об отоплении";
    });
    bind(inside, ZONES);
    auto *outside = card(screen_, 12, 201, 296, 102, 14);
    weather_icon(outside, 209, 11, 64, 51, 0);
    title(outside, "НА УЛИЦЕ", 15, 10, 170);
    value_label(outside, 14, 29, 182, flarge(), t.ink, [this] { return value("outdoor", 1, "°"); });
    value_label(outside, 15, 72, 270, fsmall(), t.muted, [this] {
      return "Ветер " + value("wind", 1, " м/с") + " · Влажность " + value("humidity", 0, "%");
    });
    bind(outside, OUTDOOR_SCREEN);
    build_forecast_strip(315);
  } else {
    build_header("Системы");
    struct System {
      const char *name, *detail, *key, *unit;
      int decimals, action;
      uint32_t color;
    };
    const System systems[]{
        {"Отопление", "Температура подачи", "supply", "°", 1, BOILER_SCREEN, t.heat},
        {"Горячая вода", "Температура в бойлере", "dhw", "°", 1, BOILER_SCREEN, t.warning},
        {"Вентиляция", "Расход вытяжки", "vent_flow", " м³/ч", 0, VENT, t.cold},
        {"Водоснабжение", "Расход за сегодня", "water_today", " м³", 2, WATER, t.good},
        {"Энергия", "Потребление за сегодня", "energy", " кВт·ч", 1, ENERGY_SCREEN, t.accent},
    };
    auto *list = card(screen_, 12, 53, 296, 365, 18);
    for (size_t i = 0; i < std::size(systems); ++i) {
      const auto system = systems[i];
      auto *row = lv_obj_create(list);
      plain(row);
      lv_obj_set_size(row, 282, 66);
      lv_obj_set_pos(row, 7, 7 + i * 70);
      if (i) {
        lv_obj_set_style_border_side(row, LV_BORDER_SIDE_TOP, 0);
        lv_obj_set_style_border_color(row, lv_color_hex(t.edge), 0);
        lv_obj_set_style_border_width(row, 1, 0);
      }
      light_dot(row, 10, 22, system.color, 8);
      label(row, system.name, 28, 13, 149, fnormal(), t.ink);
      label(row, system.detail, 28, 38, 182, fsmall(), t.muted);
      value_label(row, 169, 16, 103, fnormal(), system.color, [this, system] {
        return value(system.key, system.decimals, system.unit);
      }, LV_TEXT_ALIGN_RIGHT);
      bind(row, system.action);
    }
  }
  build_nav();
}

void Panel::build_summary() {
  auto *hero = card(screen_, 12, 53, 296, 120, 18);
  sparkline(hero, "indoor", 7, 37, 173, 77, theme().accent);
  title(hero, "ТЕМПЕРАТУРА ДОМА", 13, 10, 170);
  value_label(hero, 12, 30, 166, flarge(), theme().ink,
              [this] { return value("indoor", 1, "°"); });
  pulse_dot(hero, 13, 88, theme().heat, [this] { return state("heat") == "on"; });
  value_label(hero, 27, 82, 152, fsmall(), theme().muted, [this] {
    return state("heat") == "on" ? "Котёл греет" : state("heat") == "off" ? "Котёл ожидает" : "Котёл недоступен";
  });
  bind(hero, ZONES);
  auto *outside = card(hero, 182, 12, 102, 95, 13);
  sparkline(outside, "outdoor", 4, 33, 94, 58, theme().cold);
  title(outside, "На улице", 9, 8, 85);
  value_label(outside, 8, 31, 89, fmedium(), theme().ink, [this] { return value("outdoor", 1, "°"); });
  bind(outside, OUTDOOR_SCREEN);

  small_metric(12, 181, 296, 73, "Дом теряет", "loss", 1, " кВт", theme().heat, true);
  small_metric(12, 262, 144, 75, "Горячая вода", "dhw", 1, "°", theme().heat, true);
  bind(lv_obj_get_child(screen_, -1), BOILER_SCREEN);
  small_metric(164, 262, 144, 75, "Вентиляция", "vent_flow", 0, " м³/ч", theme().cold, true);
  bind(lv_obj_get_child(screen_, -1), VENT);
  auto *water = card(screen_, 12, 345, 144, 77);
  sparkline(water, "water_today", 4, 27, 136, 46, theme().cold);
  title(water, "Вода сегодня", 11, 8, 122);
  value_label(water, 11, 29, 122, fmedium(), theme().ink, [this] {
    return format_number(num("water_today") * 1000, 0, " л");
  });
  value_label(water, 11, 56, 122, fsmall(), theme().muted, [this] { return "Соль " + value("salt",0,"%"); });
  bind(water, WATER);
  auto *energy = card(screen_, 164, 345, 144, 77);
  sparkline(energy, "energy", 4, 27, 136, 46, theme().warning);
  title(energy, "Энергия", 11, 8, 122);
  value_label(energy, 11, 29, 122, fmedium(), theme().ink, [this] { return value("cost",0," ₽"); });
  value_label(energy, 11, 56, 122, fsmall(), theme().muted, [this] { return value("energy",1," кВт·ч"); });
  bind(energy, ENERGY_SCREEN);
}

void Panel::chart_card(int y, const char *caption, const char *key, int decimals, const char *unit, uint32_t color) {
  auto *box = card(screen_, 12, y, 296, 175, 18);
  sparkline(box, key, 10, 57, 276, 108, color);
  title(box, caption, 14, 12, 268);
  value_label(box, 13, 35, 270, flarge(), theme().ink,
      [this, key, decimals, unit] { return value(key, decimals, unit); });
}

void Panel::build_outdoor() {
  build_header("Уличный климат");
  chart_card(53, "Температура · история", "outdoor", 1, "°", theme().cold);
  auto *local = card(screen_, 12, 237, 296, 87);
  value_label(local, 12, 8, 272, fnormal(), theme().ink, [this] {
    const auto condition = weather_caption();
    return condition.empty() ? std::string("Текущая погода") : condition;
  });
  value_label(local, 12, 34, 272, fsmall(), theme().muted, [this] {
    return "Ветер " + value("wind", 1, " м/с") + " · Влажность " + value("humidity", 0, "%");
  });
  value_label(local, 12, 58, 272, fsmall(), theme().cold, [this] {
    return "По прогнозу " + value("outdoor_ahead", 1, "°");
  });
  small_metric(12, 332, 296, 87, "Дом теряет", "loss", 1, " кВт", theme().heat, true);
  build_nav();
}

void Panel::build_boiler() {
  build_header("Бойлер");
  chart_card(53, "Горячая вода · история", "dhw", 1, "°", theme().heat);
  small_metric(12, 237, 144, 94, "Подача", "supply", 1, "°", theme().heat, true);
  small_metric(164, 237, 144, 94, "Обратка", "return", 1, "°", theme().cold, true);
  const auto boiler = std::find_if(zones_.begin(), zones_.end(), [](const Zone &zone) { return zone.boiler; });
  if (boiler != zones_.end())
    button(screen_, "Термостат бойлера", 12, 347, 296, 54, ZONE_BASE + (boiler - zones_.begin()));
  build_nav();
}

void Panel::build_energy() {
  build_header("Энергия");
  chart_card(53, "Отопление сегодня", "energy", 1, " кВт·ч", theme().warning);
  small_metric(12, 237, 296, 87, "Стоимость сегодня", "cost", 0, " ₽", theme().warning, true);
  small_metric(12, 332, 296, 87, "Дом теряет", "loss", 1, " кВт", theme().heat, true);
  build_nav();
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
  const auto index = selected_zone_;
  const auto &zone = zones_[index];
  const uint32_t color = zone.boiler ? theme().cold : theme().heat;
  build_header(zone.name.c_str());

  auto *box = card(screen_, 12, 55, 296, 350, 18);
  title(box, zone.boiler ? "Горячая вода" : "Температура зоны", 13, 13, 160);
  auto *status = card(box, 180, 9, 104, 29, 10);
  pulse_dot(status, 9, 11, color, [this, index] { return zone_status(zones_[index]) == "Греет"; });
  value_label(status, 22, 6, 79, fsmall(), theme().muted,
              [this, index] { return zone_status(zones_[index]); });

  value_label(box, 13, 44, 115, flarge(), theme().ink, [this, index] {
    return connected() ? format_number(zones_[index].current, 1, "°") : "—";
  });
  value_label(box, 14, 92, 122, fsmall(), theme().muted, [this, index] {
    const auto &z = zones_[index];
    if (!connected() || z.mode == "off" || !std::isfinite(z.current) || !std::isfinite(z.target))
      return std::string();
    const float difference = z.current - z.target;
    if (std::abs(difference) < z.step * 1.5f) return std::string("В норме");
    return (difference > 0 ? "+" : "") + format_number(difference, 1, "° к цели");
  });
  title(box, "Уставка", 139, 43, 143);
  auto *stepper = card(box, 134, 64, 150, 44, 12);
  button(stepper, "−", 3, 3, 38, 38, TARGET_DOWN);
  button(stepper, "+", 109, 3, 38, 38, TARGET_UP);
  value_label(stepper, 43, 10, 64, fnormal(), theme().ink, [this, index] {
    const auto &z = zones_[index];
    return connected() ? format_number(std::isfinite(z.pending) ? z.pending : z.target, 1, "°") : "—";
  }, LV_TEXT_ALIGN_CENTER);

  title(box, "История температуры", 13, 126, 181);
  value_label(box, 194, 126, 89, fsmall(), theme().muted, [this, index] {
    return std::isfinite(zones_[index].pending) ? std::string("Отправка...") : std::string("Уставка");
  }, LV_TEXT_ALIGN_RIGHT);
  sparkline(box, &zone.temperature_history, 13, 150, 270, 91, color, &zone);

  value_label(box, 13, 250, 270, fsmall(), theme().muted, [this, index] {
    const auto &z = zones_[index];
    if (z.boiler) {
      const float remaining = connected() && std::isfinite(z.target) && std::isfinite(z.current) ?
          std::max(0.0f, z.target - z.current) : NAN;
      return "До уставки " + format_number(remaining, 1, "°");
    }
    return "Воздух " + format_number(connected() ? z.air : NAN, 1, "°") +
        " · Пол " + format_number(connected() ? z.floor : NAN, 1, "°");
  });
  if (!zone.boiler) {
    value_label(box, 13, 269, 270, fsmall(), theme().muted, [this, index] {
      return "Мощность " + format_number(connected() ? zones_[index].power : NAN, 0, "%");
    });
  }
  bar(box, 13, 290, 270, 5, color, [this, index] {
    const auto &z = zones_[index];
    if (!connected()) return float(NAN);
    if (!z.boiler) return z.power;
    return std::isfinite(z.target) && z.target > 0 ? 100 * z.current / z.target : NAN;
  });
  auto *mode = button(box, "", 13, 304, 270, 36, ZONE_POWER);
  value_label(mode, 4, 9, 262, fnormal(), theme().ink, [this, index] {
    const auto &mode = zones_[index].mode;
    if (!connected() || mode.empty() || mode == "unknown" || mode == "unavailable") return "Нет связи";
    return mode == "off" ? "Включить нагрев" : "Выключить нагрев";
  }, LV_TEXT_ALIGN_CENTER);
  build_nav();
  button(screen_, "Все зоны", 204, 430, 104, 38, ZONES);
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

void Panel::setting_row(int y, const char *caption, std::function<std::string()> text, int down, int up) {
  auto *row = card(screen_, 12, y, 296, 63, 12);
  title(row, caption, 10, 5, 272);
  button(row, "<", 9, 25, 39, 31, down);
  value_label(row, 53, 31, 190, fnormal(), theme().ink, std::move(text), LV_TEXT_ALIGN_CENTER);
  button(row, ">", 248, 25, 39, 31, up);
}

void Panel::build_settings() {
  build_header("Настройки");
  button(screen_, "Графит", 12, 49, 144, 34, THEME_DARK, settings_.theme == 0);
  button(screen_, "Тёплая", 164, 49, 144, 34, THEME_LIGHT, settings_.theme == 1);
  setting_row(91, "Домашняя страница", [this] { return DASHBOARD_NAMES[settings_.home]; }, HOME_PREV, HOME_NEXT);
  setting_row(160, "Термостат по свайпу вправо", [this] {
    return zones_.empty() ? std::string("Нет зон") : zones_[settings_.favorite].name;
  }, FAVORITE_PREV, FAVORITE_NEXT);
  static constexpr const char *backgrounds[]{"Фон · Свечение", "Фон · Однотонный", "Фон · Градиент", "Фон · Фото"};
  static constexpr const char *layouts[]{"Сводка", "Климат", "Системы"};
  static constexpr const char *locks[]{"Прогноз", "Выделенный", "Статус дома"};
  button(screen_, backgrounds[settings_.background], 12, 232, 296, 37, NEXT_BACKGROUND);
  button(screen_, std::string("Главная · ") + layouts[settings_.home_layout], 12, 277, 144, 38, NEXT_HOME_LAYOUT);
  button(screen_, std::string("Блокировка · ") + locks[settings_.lock_layout], 164, 277, 144, 38, NEXT_LOCK_LAYOUT);
  button(screen_, "Экран и часы", 12, 327, 144, 42, DISPLAY_OPTIONS);
  button(screen_, "Датчики блокировки", 164, 327, 144, 42, LOCK_OPTIONS);
  button(screen_, "Реле", 164, 430, 144, 38, BUTTON_SETTINGS);
  build_nav();
}

void Panel::build_display_settings() {
  build_header("Экран и часы");
  setting_row(49, "Яркость экрана", [this] { return std::to_string(settings_.brightness) + "%"; },
              BRIGHTNESS_DOWN, BRIGHTNESS_UP);
  setting_row(119, "Яркость в ожидании", [this] { return std::to_string(settings_.dim) + "%"; }, DIM_DOWN, DIM_UP);
  setting_row(189, "Время простоя", [this] {
    if (!settings_.timeout) return std::string("Нет");
    if (settings_.timeout < 60) return std::to_string(settings_.timeout) + " с";
    return std::to_string(settings_.timeout / 60) + " мин";
  }, TIMEOUT_DOWN, TIMEOUT_UP);
  button(screen_, settings_.standby_mode ? "Экран гаснет" : "В ожидании часы",
         12, 261, 296, 44, TOGGLE_STANDBY);
  button(screen_, settings_.show_date ? "Дата: вкл." : "Дата: выкл.", 12, 314, 144, 49, TOGGLE_DATE);
  button(screen_, settings_.animations ? "Анимации: вкл." : "Анимации: выкл.",
         164, 314, 144, 49, TOGGLE_ANIMATION);
  button(screen_, "Назад", 12, 430, 94, 38, BACK);
}

void Panel::build_lock_settings() {
  build_header("Блокировка");
  static_assert(LOCK_CHARTS.size() == LOCK_CHART_COUNT);
  static constexpr const char *labels[2][4]{
      {"Показание 1", "Показание 2", "Показание 3", "Показание 4"},
      {"График 1", "График 2", "График 3", "График 4"},
  };
  for (size_t i = 0; i < settings_.lock_charts.size(); ++i)
    setting_row(57 + i * 69, labels[settings_.lock_layout == 1][i], [this, i] {
      return chart_sources_[i].entity.empty() ? std::string(LOCK_CHARTS[settings_.lock_charts[i]].name) : chart_sources_[i].key;
    },
                LOCK_CHART_BASE + i * 2, LOCK_CHART_BASE + i * 2 + 1);
  button(screen_, "Заблокировать сейчас", 12, 340, 296, 47, STANDBY_NOW);
  button(screen_, "Назад", 12, 430, 94, 38, BACK);
}

void Panel::build_quick() {
  title(screen_, "ВЫКЛЮЧАТЕЛИ", 14, 16, 200);
  value_label(screen_, 218, 11, 87, fnormal(), theme().ink,
              [this] { return read_clock(); }, LV_TEXT_ALIGN_RIGHT);
  for (size_t i = 0; i < settings_.quick.size(); ++i) {
    auto *box = button(screen_, "", 12 + i % 2 * 152, 42 + i / 2 * 58, 144, 52, QUICK_TOGGLE_BASE + i);
    auto *name = value_label(box, 8, 8, 128, fsmall(), theme().ink,
                            [this, i] { return target_name(button_assignment(i, true), i, true); });
    lv_label_set_long_mode(name, LV_LABEL_LONG_CLIP);
    value_label(box, 8, 29, 128, fsmall(), theme().muted, [this, i] { return quick_state(i); });
  }
  title(screen_, "УВЕДОМЛЕНИЯ", 14, 219, 286);
  auto *feed = card(screen_, 12, 244, 296, 151);
  value_label(feed, 12, 10, 270, fnormal(), theme().ink, [this] {
    if (!connected()) return std::string("Нет связи с Home Assistant");
    if (state("fault") == "on") return std::string("Бойлерная требует внимания");
    return state("fault") == "off" ? std::string("Нет активных тревог") : std::string("Статус тревог недоступен");
  });
  value_label(feed, 12, 41, 270, fsmall(), theme().muted, [this] {
    return "Соль " + value("salt", 0, "%") + " · " +
        (state("ox_regen") == "on" || state("so_regen") == "on" ? "Регенерация" : "Водоочистка");
  });
  for (size_t i = 0; i < 3; ++i) {
    auto *entry = value_label(feed, 12, 72 + 24 * i, 270, fsmall(), theme().warning, [this, i] {
      if (!connected()) return std::string();
      return i == 0 && notifications_[i].empty() ? std::string("Нет недавних событий") : notifications_[i];
    });
    lv_label_set_long_mode(entry, LV_LABEL_LONG_CLIP);
  }
  button(screen_, "Закрыть", 12, 428, 296, 39, CLOSE_QUICK);
}

void Panel::build_buttons() {
  build_header("Реле панели");
  for (int i = 0; i < 3; ++i) {
    auto *tile = button(screen_, "", 12, 57 + i * 91, 296, 78, RELAY_TOGGLE_BASE + i);
    title(tile, "Реле " + std::to_string(i + 1), 14, 12, 269);
    value_label(tile, 14, 36, 269, fnormal(), theme().ink, [this, i] {
      return relay_valid_[i] ? (relay_state_[i] ? "Включено" : "Выключено") : "Недоступно";
    });
  }
  label(screen_, "Назначения физических кнопок\nменяются в приложении «Бойлерная».",
        14, 339, 287, fsmall(), theme().muted);
  button(screen_, "Назад", 12, 430, 94, 38, BACK);
}

std::string Panel::forecast_temperature() const {
  const auto &forecast = hourly_forecast_;
  const auto oldest = (forecast.history_next + forecast.history.size() - forecast.history_size) % forecast.history.size();
  for (size_t i = 0; i < forecast.history_size; ++i) {
    const float temperature = forecast.history[(oldest + i) % forecast.history.size()];
    if (std::isfinite(temperature)) return format_number(temperature, 1, "°");
  }
  return format_number(weather_now_temperature_.number(), 1, "°");
}

void Panel::weather_icon(lv_obj_t *parent, int x, int y, int w, int h, size_t index) {
  auto *icon = lv_obj_create(parent);
  plain(icon);
  lv_obj_set_pos(icon, x, y);
  lv_obj_set_size(icon, w, h);
  forecast_icons_[index] = icon;
  lv_obj_add_event_cb(icon, [](lv_event_t *event) {
    auto *panel = static_cast<Panel *>(lv_event_get_user_data(event));
    const auto found = std::find(panel->forecast_icons_.begin(), panel->forecast_icons_.end(),
                                 lv_event_get_target(event));
    const size_t slot = found - panel->forecast_icons_.begin();
    if (slot >= panel->forecast_icons_.size()) return;
    if (slot < 2) {
      auto condition = slot == 1 ? panel->forecast_condition_ : panel->current_weather();
      if (condition.empty()) condition = panel->current_weather();
      panel->draw_forecast_icon(event, condition);
    } else {
      panel->draw_forecast_icon(event, panel->forecast_periods_[slot - 2].condition);
    }
  }, LV_EVENT_DRAW_MAIN, this);
}

void Panel::draw_forecast_icon(lv_event_t *event, const std::string &condition) const {
  if (condition.empty() || condition == "unknown" || condition == "unavailable") return;
  auto *layer = lv_event_get_layer(event);
  lv_area_t bounds;
  lv_obj_get_coords(static_cast<lv_obj_t *>(lv_event_get_target(event)), &bounds);
  const int width = lv_area_get_width(&bounds), height = lv_area_get_height(&bounds);
  const auto shape = [&](int x, int y, int w, int h, int radius, uint32_t color) {
    lv_draw_rect_dsc_t dsc;
    lv_draw_rect_dsc_init(&dsc);
    dsc.bg_color = lv_color_hex(color);
    dsc.bg_opa = LV_OPA_COVER;
    dsc.radius = radius * height / 39;
    const lv_area_t rect{bounds.x1 + x * width / 49, bounds.y1 + y * height / 39,
                         bounds.x1 + (x + w) * width / 49 - 1, bounds.y1 + (y + h) * height / 39 - 1};
    lv_draw_rect(layer, &dsc, &rect);
  };
  if (condition == "sunny" || condition == "clear-night") {
    const auto color = condition == "sunny" ? theme().warning : theme().muted;
    shape(12, 6, 25, 25, 13, color);
    if (condition == "sunny") {
      shape(22, 0, 4, 4, 2, color);
      shape(22, 34, 4, 4, 2, color);
      shape(5, 16, 5, 4, 2, color);
      shape(39, 16, 5, 4, 2, color);
    } else {
      shape(22, 4, 19, 20, 10, theme().surface);
      shape(38, 6, 3, 3, 2, theme().warning);
    }
    return;
  }
  if (condition == "partlycloudy") shape(26, 2, 17, 17, 9, theme().warning);
  const auto cloud = mix_color(theme().muted, theme().surface, 76);
  shape(14, 7, 19, 20, 10, cloud);
  shape(7, 16, 36, 12, 6, cloud);
  if (condition.starts_with("snow") || condition == "hail") {
    for (int x : {12, 23, 34}) shape(x, 32, 4, 4, 2, theme().accent);
  } else if (condition == "rainy" || condition == "pouring" || condition == "lightning-rainy") {
    for (int x : {13, 23, 33}) shape(x, 30, 3, 8, 2, theme().cold);
  } else if (condition == "fog" || condition.starts_with("wind")) {
    shape(11, 33, 29, 3, 2, theme().muted);
  } else if (condition == "lightning") {
    shape(22, 29, 4, 8, 2, theme().warning);
  }
}

std::string Panel::forecast_period_label(size_t index) const {
  const auto &period = forecast_periods_[index];
  if (!period.timestamp) return {};
  const auto local = ESPTime::from_epoch_local(period.timestamp);
  if (daily_forecast_) {
    static constexpr const char *days[]{"Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"};
    return local.day_of_week >= 1 && local.day_of_week <= 7 ? days[local.day_of_week - 1] : "";
  }
  char text[8];
  snprintf(text, sizeof(text), "%02d:%02d", local.hour, local.minute);
  return text;
}

void Panel::build_forecast_strip(int y) {
  auto *box = card(screen_, 12, y, 296, 103, 14);
  value_label(box, 12, 5, 270, fsmall(), theme().muted, [this] {
    if (!weather_entity_.empty() || simulation_) {
      if (hourly_forecast_.history_size) return std::string(daily_forecast_ ? "Прогноз по дням" : "Ближайшие часы");
      return std::string("Ожидаем прогноз");
    }
    return std::string("Источник прогноза не выбран");
  });
  for (size_t i = 0; i < forecast_periods_.size(); ++i) {
    const int x = 7 + i * 71;
    weather_icon(box, x + 17, 44, 35, 28, i + 2);
    value_label(box, x, 25, 69, fsmall(), theme().muted,
                [this, i] { return forecast_period_label(i); }, LV_TEXT_ALIGN_CENTER);
    value_label(box, x, 76, 69, fnormal(), theme().ink, [this, i] {
      const auto temperature = forecast_periods_[i].temperature;
      return std::isfinite(temperature) ? format_number(temperature, 1, "°") : std::string();
    }, LV_TEXT_ALIGN_CENTER);
  }
}

void Panel::build_standby() {
  const bool weather = settings_.lock_layout == 0;
  const bool show_graph = settings_.lock_layout == 1;
  const auto &t = theme();
  if (weather) {
    value_label(screen_, 16, 9, 211, fclock(), t.ink, [this] { return read_clock(); });
    if (settings_.show_date)
      value_label(screen_, 20, 84, 191, fnormal(), t.muted, [this] { return read_date(); });
    weather_icon(screen_, 243, 15, 57, 46, 0);
    value_label(screen_, 223, 65, 89, fmedium(), t.ink, [this] {
      const auto temperature = weather_now_temperature_.number();
      return std::isfinite(temperature) ? format_number(temperature, 1, "°") : value("outdoor", 1, "°");
    }, LV_TEXT_ALIGN_CENTER);
    value_label(screen_, 17, 117, 286, fnormal(), t.ink, [this] { return weather_caption(); });
    build_forecast_strip(149);
  } else if (show_graph) {
    value_label(screen_, 14, 12, 217, fclock(), t.ink, [this] { return read_clock(); });
    if (settings_.show_date)
      value_label(screen_, 17, 86, 210, fnormal(), t.muted, [this] { return read_date(); });
    weather_icon(screen_, 249, 19, 49, 39, 1);
    value_label(screen_, 233, 62, 78, fmedium(), t.ink,
                [this] { return forecast_temperature(); }, LV_TEXT_ALIGN_CENTER);
    value_label(screen_, 233, 87, 78, fsmall(), t.muted, [this] {
      if (hourly_forecast_.history_size) return daily_forecast_ ? "По дням" : "По часам";
      return std::isfinite(weather_now_temperature_.number()) ? "Сейчас" : "";
    }, LV_TEXT_ALIGN_CENTER);
  } else {
    if (settings_.show_date)
      value_label(screen_, 16, 30, 288, fnormal(), t.muted, [this] { return read_date(); }, LV_TEXT_ALIGN_CENTER);
    value_label(screen_, 16, 57, 288, fclock(), t.ink, [this] { return read_clock(); }, LV_TEXT_ALIGN_CENTER);
    auto *status = card(screen_, 45, 145, 230, 34, 17);
    pulse_dot(status, 16, 13, t.heat, [this] { return state("heat") == "on"; });
    value_label(status, 32, 7, 185, fsmall(), t.ink, [this] {
      const auto heat = state("heat");
      return heat == "on" ? "Котёл греет" : heat == "off" ? "Котёл ожидает" : "Нет данных о котле";
    });
  }

  struct Rect { int x, y, w, h; };
  static constexpr Rect layouts[3][4]{
      {{12, 260, 144, 41}, {164, 260, 144, 41}, {12, 305, 144, 41}, {164, 305, 144, 41}},
      {{12, 112, 296, 112}, {12, 231, 94, 112}, {113, 231, 94, 112}, {214, 231, 94, 112}},
      {{10, 9, 134, 61}, {152, 9, 134, 61}, {10, 77, 134, 61}, {152, 77, 134, 61}},
  };
  auto *house = screen_;
  if (!weather && !show_graph) house = card(screen_, 12, 195, 296, 148, 18);
  for (size_t i = 0; i < settings_.lock_charts.size(); ++i) {
    const auto [x, y, w, h] = layouts[settings_.lock_layout][i];
    const int selection = settings_.lock_charts[i];
    const auto chart = LOCK_CHARTS[selection];
    const auto &source = chart_sources_[i];
    const auto *custom = source.entity.empty() ? nullptr : &source;
    const auto color = *chart.key && selection != 0 ? theme().heat : theme().cold;
    auto *box = card(house, x, y, w, h, weather ? 9 : 11);
    if (!weather && !show_graph) {
      lv_obj_set_style_bg_opa(box, LV_OPA_TRANSP, 0);
      lv_obj_set_style_border_width(box, 0, 0);
    }
    const bool wide = w == 296;
    if (show_graph) {
      const int graph_x = wide ? 148 : 7;
      const int graph_y = wide ? 8 : 54;
      sparkline(box, custom ? custom : *chart.key ? metric(chart.key) : &hourly_forecast_,
                graph_x, graph_y, w - graph_x - 8, h - graph_y - 8, color);
    } else if (!weather) light_dot(box, 10, 10, color, 6);
    const int label_width = weather ? w - 16 : show_graph ? (wide ? 138 : w - 16) : w - 32;
    auto *caption = label(box, !source.key.empty() ? source.key : *chart.key ? chart.name : "Прогноз",
                          show_graph || weather ? 8 : 22, weather ? 2 : show_graph ? 6 : 4,
                          label_width, fsmall(), theme().muted);
    lv_obj_set_height(caption, 18);
    auto *reading = value_label(box, 8, weather ? 19 : show_graph ? (wide ? 23 : 29) : 23,
                wide ? 138 : w - 16, weather ? fsmall() : w < 115 ? fnormal() : fmedium(),
                show_graph ? theme().ink : color, [this, chart, custom] {
      if (custom) return format_number(custom->number(), custom->entity.starts_with("binary_sensor.") ? 0 : 1,
                                       (custom->attribute.empty() ? "" : " " + custom->attribute).c_str());
      return *chart.key ? value(chart.key, chart.decimals, chart.unit) : forecast_temperature();
    }, weather ? LV_TEXT_ALIGN_RIGHT : show_graph ? LV_TEXT_ALIGN_LEFT : LV_TEXT_ALIGN_CENTER);
    lv_label_set_long_mode(reading, LV_LABEL_LONG_CLIP);
  }

  auto *septic = card(screen_, 12, 351, 296, 63, 13);
  title(septic, "Септик · сегодня", 11, 12, 138);
  value_label(septic, 130, 9, 155, fnormal(), theme().ink, [this] {
    const float used = num("septic"), limit = num("septic_limit");
    if (!std::isfinite(used)) return std::string("—");
    return limit > 0 ? format_number(used, 0) + " / " + format_number(limit, 0, " л")
                     : format_number(used, 0, " л");
  }, LV_TEXT_ALIGN_RIGHT);
  bar(septic, 11, 44, 274, 8, theme().good, [this] {
    const float used = num("septic"), limit = num("septic_limit");
    return std::isfinite(used) && limit > 0 ? std::clamp(used / limit, 0.0f, 1.0f) * 100 : 0.0f;
  });
  auto *notice = card(screen_, 12, 422, 296, 44, 11);
  lock_notice_ = label(notice, "", 10, 13, 276, fsmall(), theme().muted);
  lv_label_set_long_mode(lock_notice_, LV_LABEL_LONG_CLIP);
  shown_notice_.clear();
  lock_notice_start_ = millis();
  update_lock_notice(lock_notice_start_);

}

void Panel::update_lock_notice(uint32_t now) {
  if (!lock_notice_) return;
  const auto count = std::count_if(notifications_.begin(), notifications_.end(),
                                    [](const std::string &text) { return !text.empty(); });
  const std::string message = count ? notifications_[((now - lock_notice_start_) / 5000) % count] : "Нет уведомлений";
  if (message == shown_notice_) return;
  const bool animate = settings_.animations && !shown_notice_.empty();
  shown_notice_ = message;
  lv_label_set_text(lock_notice_, message.c_str());
  if (animate) {
    lv_anim_t fade;
    lv_anim_init(&fade);
    lv_anim_set_var(&fade, lock_notice_);
    lv_anim_set_values(&fade, LV_OPA_30, LV_OPA_COVER);
    lv_anim_set_duration(&fade, 180);
    lv_anim_set_exec_cb(&fade, [](void *object, int32_t opacity) {
      lv_obj_set_style_text_opa(static_cast<lv_obj_t *>(object), opacity, 0);
    });
    lv_anim_start(&fade);
  }
}

void Panel::handle_swipe(Swipe swipe) {
  const Page home = DASHBOARDS[settings_.home];
  const auto current = std::find(DASHBOARDS.begin(), DASHBOARDS.end(), page_);
  Page next = page_;
  switch (swipe) {
    case Swipe::LEFT:
      if (current != DASHBOARDS.end()) next = DASHBOARDS[(current - DASHBOARDS.begin() + 1) % DASHBOARDS.size()];
      else if (page_ == Page::THERMOSTAT) next = home;
      break;
    case Swipe::RIGHT:
      if (page_ == home && !zones_.empty()) {
        selected_zone_ = settings_.favorite;
        next = Page::THERMOSTAT;
      } else if (current != DASHBOARDS.end()) {
        next = DASHBOARDS[(current - DASHBOARDS.begin() + DASHBOARDS.size() - 1) % DASHBOARDS.size()];
      } else if (page_ == Page::THERMOSTAT) next = home;
      break;
    case Swipe::UP:
      if (page_ == Page::QUICK) next = overlay_return_;
      else if (current != DASHBOARDS.end() || page_ == Page::THERMOSTAT) {
        overlay_return_ = page_;
        next = Page::SETTINGS;
      }
      break;
    case Swipe::DOWN:
      if (page_ == Page::SETTINGS) next = overlay_return_;
      else if (page_ == Page::DISPLAY_SETTINGS || page_ == Page::LOCK_SETTINGS || page_ == Page::BUTTONS)
        next = Page::SETTINGS;
      else if (current != DASHBOARDS.end() || page_ == Page::THERMOSTAT) {
        overlay_return_ = page_;
        next = Page::QUICK;
      }
      break;
    case Swipe::NONE: break;
  }
  if (next != page_) {
    transition_ = swipe;
    navigate(next);
  }
}

void Panel::navigate(Page page) {
  pending_page_=page;
  page_change_=true;
  last_activity_=millis();
}

void Panel::draw_page(Page next, bool animate) {
  if (next==Page::STANDBY && page_!=Page::STANDBY) last_page_=page_;
  const bool waking = page_ == Page::STANDBY && next != Page::STANDBY;
  page_=next;
  texts_.clear();
  progress_.clear();
  sparklines_.clear();
  pulses_.clear();
  message_=nullptr;
  forecast_icons_.fill(nullptr);
  lock_notice_ = nullptr;
  auto *new_screen=lv_obj_create(nullptr);
  screen_=new_screen;
  plain(screen_);
  lv_obj_set_size(screen_,WIDTH,HEIGHT);
  render_background();
  switch (page_) {
    case Page::HOME:build_home();break;
    case Page::ZONES:build_zones();break;
    case Page::OUTDOOR:build_outdoor();break;
    case Page::BOILER:build_boiler();break;
    case Page::ENERGY:build_energy();break;
    case Page::THERMOSTAT:build_thermostat();break;
    case Page::WATER:build_water();break;
    case Page::VENT:build_vent();break;
    case Page::SETTINGS:build_settings();break;
    case Page::DISPLAY_SETTINGS:build_display_settings();break;
    case Page::LOCK_SETTINGS:build_lock_settings();break;
    case Page::QUICK:build_quick();break;
    case Page::BUTTONS:build_buttons();break;
    case Page::STANDBY:build_standby();break;
  }
  lv_obj_update_layout(screen_);
  update_sparklines();
  const auto swipe = transition_;
  transition_ = Swipe::NONE;
  auto *display = lvgl_->get_disp();
  const bool slide = animate && settings_.animations &&
      (waking || swipe != Swipe::NONE) && display_->capture_transition();
  lv_screen_load_anim(screen_, LV_SCREEN_LOAD_ANIM_NONE, 0, 0, true);
  transition_until_ = millis() + 1;
  if (slide) {
    update_ui(millis());
    lv_refr_now(display);
    lv_display_enable_invalidation(display, false);
    transition_frozen_ = true;
    using Slide = Framebuffer::Slide;
    const auto direction = swipe == Swipe::LEFT ? Slide::LEFT : swipe == Swipe::RIGHT ? Slide::RIGHT :
        swipe == Swipe::DOWN ? Slide::DOWN : Slide::UP;
    display_->start_transition(direction);
  }
  if (page_==Page::STANDBY) apply_brightness(settings_.standby_mode?0:settings_.dim);
  else restore_brightness();
  dirty_=true;
}

void Panel::update_ui(uint32_t now,bool force) {
  last_ui_update_=now;
  dirty_=false;
  if (page_ == Page::THERMOSTAT || page_ == Page::STANDBY) update_sparklines();
  if (page_ == Page::STANDBY) update_lock_notice(now);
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
    if (binding.arc && !settings_.animations) lv_arc_set_value(binding.object, value);
    else if (binding.arc) {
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
    } else lv_bar_set_value(binding.object, value, settings_.animations ? LV_ANIM_ON : LV_ANIM_OFF);
    binding.last=value;
  }
  for (auto &pulse:pulses_) {
    bool running=pulse.active();
    if (running!=pulse.running) {
      lv_anim_delete(pulse.object,nullptr);
      if (running && settings_.animations) {
        lv_anim_t animation;
        lv_anim_init(&animation);
        lv_anim_set_var(&animation,pulse.object);
        lv_anim_set_exec_cb(&animation,[](void *obj,int32_t opacity){
          lv_obj_set_style_bg_opa(static_cast<lv_obj_t*>(obj),opacity,0);
        });
        lv_anim_set_values(&animation,90,255);
        lv_anim_set_duration(&animation,850);
        lv_anim_set_playback_duration(&animation,850);
        lv_anim_set_path_cb(&animation,lv_anim_path_ease_in_out);
        lv_anim_set_completed_cb(&animation, [](lv_anim_t *finished) {
          lv_obj_set_style_bg_opa(static_cast<lv_obj_t *>(finished->var), LV_OPA_COVER, 0);
        });
        lv_anim_start(&animation);
      } else lv_obj_set_style_bg_opa(pulse.object, running ? LV_OPA_COVER : LV_OPA_30, 0);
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
  if (action >= QUICK_TOGGLE_BASE && action < QUICK_TOGGLE_BASE + int(settings_.quick.size())) {
    const int slot = action - QUICK_TOGGLE_BASE;
    activate_assignment(button_assignment(slot, true), slot, true);
    dirty_ = true;
    return;
  }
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
  if (action >= LOCK_CHART_BASE && action < LOCK_CHART_BASE + int(settings_.lock_charts.size() * 2)) {
    const int code = action - LOCK_CHART_BASE;
    if (!chart_sources_[code / 2].entity.empty()) { show_message("Датчик выбран в Бойлерной"); return; }
    auto &selection = settings_.lock_charts[code / 2];
    selection = (selection + (code % 2 ? 1 : LOCK_CHART_COUNT - 1)) % LOCK_CHART_COUNT;
    settings_changed();
    return;
  }
  switch(action) {
    case HOME:navigate(DASHBOARDS[settings_.home]);break;
    case ZONES:navigate(Page::ZONES);break;
    case WATER:navigate(Page::WATER);break;
    case VENT:navigate(Page::VENT);break;
    case OUTDOOR_SCREEN:navigate(Page::OUTDOOR);break;
    case BOILER_SCREEN:navigate(Page::BOILER);break;
    case ENERGY_SCREEN:navigate(Page::ENERGY);break;
    case DISPLAY_OPTIONS:navigate(Page::DISPLAY_SETTINGS);break;
    case LOCK_OPTIONS:navigate(Page::LOCK_SETTINGS);break;
    case CLOSE_QUICK:navigate(overlay_return_);break;
    case NEXT_BACKGROUND:settings_.background=(settings_.background+1)%(photo_available_[0] ? 4 : 3);settings_changed();navigate(page_);break;
    case NEXT_HOME_LAYOUT:settings_.home_layout=(settings_.home_layout+1)%3;settings_changed();navigate(page_);break;
    case NEXT_LOCK_LAYOUT:settings_.lock_layout=(settings_.lock_layout+1)%3;settings_changed();navigate(page_);break;
    case BUTTON_SETTINGS:navigate(Page::BUTTONS);break;
    case BACK:navigate(Page::SETTINGS);break;
    case TARGET_DOWN:set_zone_target(-1);break;
    case TARGET_UP:set_zone_target(1);break;
    case ZONE_POWER:{
      if (selected_zone_ >= zones_.size()) break;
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
    case THEME_DARK:case THEME_LIGHT:
      settings_.theme=action==THEME_DARK?0:1;
      settings_changed();navigate(page_);break;
    case HOME_PREV:case HOME_NEXT: {
      const int count = DASHBOARDS.size();
      settings_.home = (settings_.home + (action == HOME_NEXT ? 1 : count - 1)) % count;
      overlay_return_ = DASHBOARDS[settings_.home];
      settings_changed();
      break;
    }
    case FAVORITE_PREV:case FAVORITE_NEXT: {
      const int count = zones_.size();
      if (count) {
        settings_.favorite = (settings_.favorite + (action == FAVORITE_NEXT ? 1 : count - 1)) % count;
        settings_changed();
      }
      break;
    }
    case TOGGLE_DATE:settings_.show_date = !settings_.show_date;settings_changed();navigate(page_);break;
    case TOGGLE_ANIMATION:settings_.animations = !settings_.animations;settings_changed();navigate(page_);break;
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
