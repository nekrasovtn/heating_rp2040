// Экран схемы: дизайн-система (темы, фон, карточки, элементы), строка состояния, настройки,
// окно комнаты, выбор вида, переключение видов и тем.
#include "scr_ui.h"
#include "bn_netedit.h"
#include <math.h>
#include <stdio.h>
#include <string.h>
#include <stdlib.h>

// ---------- темы (цвета - как в приложении «Бойлерная») ----------
#define C(h) LV_COLOR_MAKE((((h) >> 16) & 0xFF), (((h) >> 8) & 0xFF), ((h) & 0xFF))   // скобки: макрос LVGL их не ставит
const scr_theme_t SCR_GRAPHITE = {
  .dark = true,
  .bg = C(0x13161a), .g1 = C(0x283c52), .g2 = C(0x382c46), .g3 = C(0x1f4440),
  .surf = C(0x1f2328), .surf_opa = 214, .edge = C(0xffffff), .edge_opa = 18,
  .shadow = C(0x000000), .shadow_opa = 120, .fill = C(0xffffff), .fill_opa = 16,
  .ink = C(0xe9ecef), .ink2 = C(0xc3cad2), .muted = C(0x8e98a3), .faint = C(0x3a424c),
  .accent = C(0x8fb0d6), .on_accent = C(0x0f151c),
  .heat = C(0xff8a3d), .heat2 = C(0xffb85c), .water = C(0x3aa8ff), .water2 = C(0x2fd0c0),
  .ok = C(0x4cc785), .warn = C(0xf2b14a), .bad = C(0xf06a5f)};
const scr_theme_t SCR_WARM = {
  .dark = false,
  .bg = C(0xf5f1eb), .g1 = C(0xf3d9c2), .g2 = C(0xe6dff0), .g3 = C(0xd6e8df),
  .surf = C(0xfffdfa), .surf_opa = 206, .edge = C(0xffffff), .edge_opa = 210,
  .shadow = C(0x5a4127), .shadow_opa = 46, .fill = C(0x5a4127), .fill_opa = 18,
  .ink = C(0x2b2622), .ink2 = C(0x4f4740), .muted = C(0x8a7f74), .faint = C(0xe0d6ca),
  .accent = C(0xb9825a), .on_accent = C(0xffffff),
  .heat = C(0xf0782a), .heat2 = C(0xffa94a), .water = C(0x1583d8), .water2 = C(0x19b3a4),
  .ok = C(0x1f9d55), .warn = C(0xd98a00), .bad = C(0xd64545)};

static const scr_theme_t* g_th = &SCR_GRAPHITE;
const scr_theme_t* su_t(void) { return g_th; }
lv_color_t su_c(int role) {
  const scr_theme_t* t = g_th;
  switch (role) {
    case C_INK2: return t->ink2;   case C_MUTED: return t->muted;  case C_FAINT: return t->faint;
    case C_ACCENT: return t->accent; case C_HEAT: return t->heat;  case C_WATER: return t->water;
    case C_OK: return t->ok;       case C_WARN: return t->warn;    case C_BAD: return t->bad;
    case C_ON_ACCENT: return t->on_accent;
    default: return t->ink;
  }
}

// ---------- фон: мягкое «сияние» (как фон «Сияние» в приложении), с подмешиванием шума против полос ----------
static lv_color_t* g_bg_px;
static lv_img_dsc_t g_bg = {.header.cf = LV_IMG_CF_TRUE_COLOR, .header.w = 480, .header.h = 480,
                            .data_size = 480 * 480 * sizeof(lv_color_t)};
static void bg_render(const scr_theme_t* t) {
  if (!g_bg_px) g_bg_px = (lv_color_t*)lv_mem_alloc(480 * 480 * sizeof(lv_color_t));
  if (!g_bg_px) return;
  // пятна: центр, полуоси (доли экрана), где гаснет, цвет - сверху вниз как в CSS приложения
  struct { float cx, cy, rx, ry, stop; lv_color_t c; } b[3] = {
    {0.62f, 0.96f, 0.46f, 0.50f, 0.70f, t->g3}, {0.88f, 0.22f, 0.38f, 0.46f, 0.72f, t->g2}, {0.12f, 0.18f, 0.42f, 0.52f, 0.70f, t->g1}};
  static const uint8_t bay[16] = {0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5};
  for (int y = 0; y < 480; y++) {
    for (int x = 0; x < 480; x++) {
      float r = t->bg.ch.red * 255.0f / 31, g = t->bg.ch.green * 255.0f / 63, bl = t->bg.ch.blue * 255.0f / 31;
      for (int k = 0; k < 3; k++) {
        float dx = (x / 480.0f - b[k].cx) / b[k].rx, dy = (y / 480.0f - b[k].cy) / b[k].ry;
        float d = sqrtf(dx * dx + dy * dy) / b[k].stop;
        if (d >= 1.0f) continue;
        float w = 1.0f - d; w = w * w * (3.0f - 2.0f * w);       // плавно
        r += (b[k].c.ch.red * 255.0f / 31 - r) * w;
        g += (b[k].c.ch.green * 255.0f / 63 - g) * w;
        bl += (b[k].c.ch.blue * 255.0f / 31 - bl) * w;
      }
      float dith = (bay[(y & 3) * 4 + (x & 3)] + 0.5f) / 16.0f;   // упорядоченный шум
      int R = (int)(r * 31 / 255 + dith), G = (int)(g * 63 / 255 + dith), B = (int)(bl * 31 / 255 + dith);
      if (R > 31) R = 31; if (G > 63) G = 63; if (B > 31) B = 31;
      lv_color_t c; c.ch.red = R; c.ch.green = G; c.ch.blue = B;
      g_bg_px[y * 480 + x] = c;
    }
  }
  g_bg.data = (const uint8_t*)g_bg_px;
  lv_img_cache_invalidate_src(&g_bg);
}

const void* su_bg(void) { if (!g_bg.data) bg_render(g_th); return g_bg.data ? &g_bg : NULL; }
lv_obj_t* su_screen(void) {
  if (!g_bg.data) bg_render(g_th);
  lv_obj_t* s = lv_obj_create(NULL);
  lv_obj_remove_style_all(s);
  lv_obj_clear_flag(s, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_set_style_bg_color(s, g_th->bg, 0);
  lv_obj_set_style_bg_opa(s, LV_OPA_COVER, 0);
  if (g_bg.data) lv_obj_set_style_bg_img_src(s, &g_bg, 0);
  lv_obj_set_style_text_font(s, &bn_f14, 0);
  lv_obj_set_style_text_color(s, g_th->ink, 0);
  return s;
}

// ---------- мелкие элементы ----------
lv_obj_t* su_box(lv_obj_t* p, int x, int y, int w, int h) {
  lv_obj_t* o = lv_obj_create(p);
  lv_obj_remove_style_all(o);
  lv_obj_clear_flag(o, LV_OBJ_FLAG_SCROLLABLE | LV_OBJ_FLAG_CLICKABLE);
  lv_obj_set_pos(o, x, y);
  lv_obj_set_size(o, w, h);
  return o;
}
lv_obj_t* su_card(lv_obj_t* p, int x, int y, int w, int h) {
  lv_obj_t* o = su_box(p, x, y, w, h);
  lv_obj_set_style_radius(o, 22, 0);
  lv_obj_set_style_bg_color(o, g_th->surf, 0);
  lv_obj_set_style_bg_opa(o, g_th->surf_opa, 0);
  lv_obj_set_style_border_color(o, g_th->edge, 0);
  lv_obj_set_style_border_opa(o, g_th->edge_opa, 0);
  lv_obj_set_style_border_width(o, 1, 0);
  lv_obj_set_style_shadow_color(o, g_th->shadow, 0);
  lv_obj_set_style_shadow_opa(o, g_th->shadow_opa, 0);
  lv_obj_set_style_shadow_width(o, 26, 0);
  lv_obj_set_style_shadow_ofs_y(o, 8, 0);
  lv_obj_set_style_shadow_spread(o, -10, 0);
  return o;
}
lv_obj_t* su_text(lv_obj_t* p, const lv_font_t* f, int role, const char* t) {
  lv_obj_t* l = lv_label_create(p);
  lv_obj_set_style_text_font(l, f, 0);
  lv_obj_set_style_text_color(l, su_c(role), 0);
  lv_label_set_text(l, t ? t : "");
  return l;
}
lv_obj_t* su_over(lv_obj_t* p, const char* t) {
  lv_obj_t* l = su_text(p, &bn_f12, C_MUTED, t);
  lv_obj_set_style_text_letter_space(l, 1, 0);
  return l;
}
lv_obj_t* su_icon(lv_obj_t* p, const lv_img_dsc_t* src, int role) {
  lv_obj_t* i = lv_img_create(p);
  lv_img_set_src(i, src);
  lv_obj_set_style_img_recolor(i, su_c(role), 0);
  lv_obj_set_style_img_recolor_opa(i, LV_OPA_COVER, 0);
  lv_obj_clear_flag(i, LV_OBJ_FLAG_CLICKABLE);
  return i;
}
lv_obj_t* su_badge(lv_obj_t* p, const lv_img_dsc_t* src, int role, int d) {
  lv_obj_t* o = su_box(p, 0, 0, d, d);
  lv_obj_set_style_radius(o, d >= 40 ? LV_RADIUS_CIRCLE : d / 3, 0);
  lv_obj_set_style_bg_color(o, su_c(role), 0);
  lv_obj_set_style_bg_opa(o, g_th->dark ? 46 : 34, 0);
  lv_obj_t* i = su_icon(o, src, role);
  lv_obj_center(i);
  return o;
}
void su_set_role(lv_obj_t* o, int role) {
  if (lv_obj_check_type(o, &lv_img_class)) lv_obj_set_style_img_recolor(o, su_c(role), 0);
  else lv_obj_set_style_text_color(o, su_c(role), 0);
}
lv_obj_t* su_dot(lv_obj_t* p, int d, int role) {
  lv_obj_t* o = su_box(p, 0, 0, d, d);
  lv_obj_set_style_radius(o, LV_RADIUS_CIRCLE, 0);
  lv_obj_set_style_bg_opa(o, LV_OPA_COVER, 0);
  lv_obj_set_style_bg_color(o, su_c(role), 0);
  return o;
}
lv_obj_t* su_bar(lv_obj_t* p, int w, int h, int role) {
  lv_obj_t* b = lv_bar_create(p);
  lv_obj_remove_style_all(b);
  lv_obj_set_size(b, w, h);
  lv_bar_set_range(b, 0, 100);
  lv_obj_set_style_radius(b, LV_RADIUS_CIRCLE, LV_PART_MAIN);
  lv_obj_set_style_bg_color(b, g_th->fill, LV_PART_MAIN);
  lv_obj_set_style_bg_opa(b, g_th->fill_opa, LV_PART_MAIN);
  lv_obj_set_style_radius(b, LV_RADIUS_CIRCLE, LV_PART_INDICATOR);
  lv_obj_set_style_bg_opa(b, LV_OPA_COVER, LV_PART_INDICATOR);
  lv_color_t a = role == C_HEAT ? g_th->heat2 : role == C_WATER ? g_th->water2 : su_c(role);
  lv_color_t z = role == C_HEAT ? g_th->heat : role == C_WATER ? g_th->water : su_c(role);
  lv_obj_set_style_bg_color(b, a, LV_PART_INDICATOR);
  lv_obj_set_style_bg_grad_color(b, z, LV_PART_INDICATOR);
  lv_obj_set_style_bg_grad_dir(b, w >= h ? LV_GRAD_DIR_HOR : LV_GRAD_DIR_VER, LV_PART_INDICATOR);
  lv_obj_set_style_anim_time(b, 500, 0);
  return b;
}
lv_obj_t* su_pill(lv_obj_t* p, const char* t, int role) {
  lv_obj_t* o = lv_obj_create(p);
  lv_obj_remove_style_all(o);
  lv_obj_clear_flag(o, LV_OBJ_FLAG_SCROLLABLE | LV_OBJ_FLAG_CLICKABLE);
  lv_obj_set_size(o, LV_SIZE_CONTENT, 24);
  lv_obj_set_style_radius(o, 12, 0);
  lv_obj_set_style_pad_hor(o, 10, 0);
  lv_obj_t* l = su_text(o, &bn_f12, role, t);
  lv_obj_align(l, LV_ALIGN_LEFT_MID, 0, 0);
  su_pill_set(o, t, role);
  return o;
}
void su_pill_set(lv_obj_t* o, const char* t, int role) {
  lv_obj_t* l = lv_obj_get_child(o, 0);
  if (strcmp(lv_label_get_text(l), t)) lv_label_set_text(l, t);
  lv_obj_set_style_text_color(l, su_c(role), 0);
  lv_obj_set_style_bg_color(o, su_c(role), 0);
  lv_obj_set_style_bg_opa(o, role == C_MUTED ? (g_th->dark ? 26 : 22) : (g_th->dark ? 40 : 30), 0);
}
lv_obj_t* su_btn(lv_obj_t* p, int w, int h, lv_event_cb_t cb, void* ud) {
  lv_obj_t* b = lv_btn_create(p);
  lv_obj_remove_style_all(b);
  lv_obj_set_size(b, w, h);
  lv_obj_set_style_radius(b, LV_RADIUS_CIRCLE, 0);
  lv_obj_set_style_bg_color(b, g_th->fill, 0);
  lv_obj_set_style_bg_opa(b, g_th->fill_opa + 8, 0);
  lv_obj_set_style_bg_color(b, g_th->accent, LV_STATE_PRESSED);
  lv_obj_set_style_bg_opa(b, g_th->dark ? 110 : 90, LV_STATE_PRESSED);
  lv_obj_set_style_transform_width(b, -2, LV_STATE_PRESSED);
  lv_obj_set_style_transform_height(b, -2, LV_STATE_PRESSED);
  lv_obj_set_ext_click_area(b, 6);
  if (cb) lv_obj_add_event_cb(b, cb, LV_EVENT_CLICKED, ud);
  return b;
}
void su_label_fit(lv_obj_t* l, int w) {
  lv_obj_set_width(l, w);
  lv_label_set_long_mode(l, LV_LABEL_LONG_DOT);
  lv_obj_set_height(l, lv_font_get_line_height(lv_obj_get_style_text_font(l, 0)));
}

void su_fmt_t(char* b, int n, float t, const char* suffix) {
  if (isnan(t)) { snprintf(b, n, "—"); return; }
  int t10 = (int)lroundf(t * 10.0f);
  snprintf(b, n, "%s%d,%d%s", t10 < 0 ? "−" : "", abs(t10) / 10, abs(t10) % 10, suffix);
}
void su_fmt_i(char* b, int n, float t, const char* suffix) {
  if (isnan(t)) { snprintf(b, n, "—"); return; }
  int v = (int)lroundf(t);
  snprintf(b, n, "%s%d%s", v < 0 ? "−" : "", abs(v), suffix);
}
void su_anim_opa(void* o, int32_t v) { lv_obj_set_style_opa((lv_obj_t*)o, (lv_opa_t)v, 0); }
void su_pulse(lv_obj_t* o, lv_anim_exec_xcb_t cb, int from, int to, int ms, bool on) {
  lv_anim_del(o, cb);
  if (!on) return;
  lv_anim_t x; lv_anim_init(&x);
  lv_anim_set_var(&x, o); lv_anim_set_exec_cb(&x, cb);
  lv_anim_set_values(&x, from, to); lv_anim_set_time(&x, ms);
  lv_anim_set_playback_time(&x, ms); lv_anim_set_repeat_count(&x, LV_ANIM_REPEAT_INFINITE);
  lv_anim_set_path_cb(&x, lv_anim_path_ease_in_out);
  lv_anim_start(&x);
}

// ---------- строка состояния ----------
void su_status_build(su_status_t* s, lv_obj_t* scr, lv_event_cb_t gear_cb) {
  memset(s, 0, sizeof *s);
  s->time = su_text(scr, &bn_n34, C_INK, "--:--");
  lv_obj_set_pos(s->time, SU_M + 6, 12);
  s->out_ic = su_icon(scr, &bn_i20_thermometersimple, C_MUTED);
  lv_obj_align_to(s->out_ic, s->time, LV_ALIGN_OUT_RIGHT_MID, 14, 1);
  s->out = su_text(scr, &bn_f16, C_INK2, "—");
  lv_obj_align_to(s->out, s->out_ic, LV_ALIGN_OUT_RIGHT_MID, 3, 0);
  int right = SU_M;
  if (gear_cb) {
    s->gear = su_btn(scr, 44, 44, gear_cb, NULL);
    lv_obj_set_style_bg_color(s->gear, g_th->surf, 0);
    lv_obj_set_style_bg_opa(s->gear, g_th->surf_opa, 0);
    lv_obj_set_style_border_color(s->gear, g_th->edge, 0);
    lv_obj_set_style_border_opa(s->gear, g_th->edge_opa, 0);
    lv_obj_set_style_border_width(s->gear, 1, 0);
    lv_obj_align(s->gear, LV_ALIGN_TOP_RIGHT, -SU_M, 10);
    lv_obj_center(su_icon(s->gear, &bn_i20_gearsix, C_INK));
    right += 44 + 8;
  }
  lv_obj_t* c = s->cluster = lv_obj_create(scr);
  lv_obj_remove_style_all(c);
  lv_obj_clear_flag(c, LV_OBJ_FLAG_SCROLLABLE | LV_OBJ_FLAG_CLICKABLE);
  lv_obj_set_size(c, LV_SIZE_CONTENT, 44);
  lv_obj_set_style_radius(c, 22, 0);
  lv_obj_set_style_bg_color(c, g_th->surf, 0);
  lv_obj_set_style_bg_opa(c, g_th->surf_opa, 0);
  lv_obj_set_style_border_color(c, g_th->edge, 0);
  lv_obj_set_style_border_opa(c, g_th->edge_opa, 0);
  lv_obj_set_style_border_width(c, 1, 0);
  lv_obj_set_style_pad_hor(c, 14, 0);
  lv_obj_set_style_pad_column(c, 6, 0);
  lv_obj_set_flex_flow(c, LV_FLEX_FLOW_ROW);
  lv_obj_set_flex_align(c, LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
  lv_obj_align(c, LV_ALIGN_TOP_RIGHT, -right, 10);
  s->mode_ic = su_icon(c, &bn_i20_snowflake, C_WATER);
  s->mode = su_text(c, &bn_f14, C_INK, "Зима");
  su_box(c, 0, 0, 4, 1);                      // отступы вокруг разделителя (в LVGL 8 нет margin)
  lv_obj_t* sep = su_box(c, 0, 0, 1, 18);
  lv_obj_set_style_bg_color(sep, g_th->ink, 0);
  lv_obj_set_style_bg_opa(sep, g_th->dark ? 40 : 46, 0);
  su_box(c, 0, 0, 4, 1);
  s->bus = su_icon(c, &bn_i20_arrowsleftright, C_OK);
  su_box(c, 0, 0, 2, 1);
  s->wifi = su_icon(c, &bn_i20_wifihigh, C_OK);
}
void su_status_update(su_status_t* s, const scr_model_t* m) {
  char b[24];
  if (m->minute >= 0) snprintf(b, sizeof b, "%d:%02d", m->minute / 60, m->minute % 60); else snprintf(b, sizeof b, "--:--");
  if (strcmp(lv_label_get_text(s->time), b)) lv_label_set_text(s->time, b);
  su_fmt_t(b, sizeof b, m->outdoor, "°");
  lv_label_set_text(s->out, b);
  lv_obj_align_to(s->out_ic, s->time, LV_ALIGN_OUT_RIGHT_MID, 14, 1);
  lv_obj_align_to(s->out, s->out_ic, LV_ALIGN_OUT_RIGHT_MID, 3, 0);
  lv_img_set_src(s->mode_ic, m->summer ? &bn_i20_sun : &bn_i20_snowflake);
  su_set_role(s->mode_ic, m->summer ? C_WARN : C_WATER);
  lv_label_set_text(s->mode, m->summer ? "Лето" : "Зима");
  su_set_role(s->bus, m->link ? C_OK : C_BAD);
  lv_img_set_src(s->wifi, m->wifi ? &bn_i20_wifihigh : &bn_i20_wifislash);
  su_set_role(s->wifi, m->wifi ? C_OK : C_MUTED);
}

// ---------- отложенная отправка изменений ----------
typedef struct { int id, val; uint32_t t; bool on; } pend_t;
static pend_t g_pend[12];
static lv_timer_t* g_pend_timer;
static void pend_cb(lv_timer_t* t) {
  (void)t;
  for (int i = 0; i < 12; i++) if (g_pend[i].on && lv_tick_elaps(g_pend[i].t) >= 1500) {
    g_pend[i].on = false;
    scr_ui_on_change(g_pend[i].id, g_pend[i].val);
  }
}
void su_change(int id, int value) {
  if (!g_pend_timer) g_pend_timer = lv_timer_create(pend_cb, 250, NULL);
  int k = -1;
  for (int i = 0; i < 12; i++) if (g_pend[i].on && g_pend[i].id == id) k = i;
  for (int i = 0; k < 0 && i < 12; i++) if (!g_pend[i].on) k = i;
  if (k < 0) k = 0;
  g_pend[k].id = id; g_pend[k].val = value; g_pend[k].t = lv_tick_get(); g_pend[k].on = true;
  if (id == SCR_SET_MODE) { g_pend[k].on = false; scr_ui_on_change(id, value); }   // режим - сразу
}
int su_pending(int id, int fallback) {
  for (int i = 0; i < 12; i++) if (g_pend[i].on && g_pend[i].id == id) return g_pend[i].val;
  return fallback;
}

// ---------- переключатель-«сегменты» ----------
lv_obj_t* su_seg(lv_obj_t* p, const char** items, int n, int w, lv_event_cb_t cb) {
  lv_obj_t* s = lv_obj_create(p);
  lv_obj_remove_style_all(s);
  lv_obj_clear_flag(s, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_set_size(s, w, 40);
  lv_obj_set_style_radius(s, 20, 0);
  lv_obj_set_style_bg_color(s, g_th->fill, 0);
  lv_obj_set_style_bg_opa(s, g_th->fill_opa, 0);
  lv_obj_set_style_pad_all(s, 3, 0);
  lv_obj_set_style_pad_column(s, 2, 0);
  lv_obj_set_flex_flow(s, LV_FLEX_FLOW_ROW);
  for (int i = 0; i < n; i++) {
    lv_obj_t* b = lv_btn_create(s);
    lv_obj_remove_style_all(b);
    lv_obj_set_flex_grow(b, 1);
    lv_obj_set_height(b, 34);
    lv_obj_set_style_radius(b, 17, 0);
    lv_obj_set_style_bg_color(b, g_th->accent, LV_STATE_CHECKED);
    lv_obj_set_style_bg_opa(b, LV_OPA_COVER, LV_STATE_CHECKED);
    lv_obj_set_style_bg_color(b, g_th->fill, LV_STATE_PRESSED);
    lv_obj_set_style_bg_opa(b, g_th->fill_opa + 20, LV_STATE_PRESSED);
    lv_obj_t* l = su_text(b, &bn_f14, C_INK2, items[i]);
    lv_obj_set_style_text_color(l, g_th->on_accent, LV_STATE_CHECKED);
    lv_obj_add_flag(l, LV_OBJ_FLAG_EVENT_BUBBLE);
    lv_obj_center(l);
    lv_obj_add_event_cb(b, cb, LV_EVENT_CLICKED, (void*)(intptr_t)i);
  }
  return s;
}
void su_seg_set(lv_obj_t* s, int idx) {
  for (uint32_t i = 0; i < lv_obj_get_child_cnt(s); i++) {
    lv_obj_t* b = lv_obj_get_child(s, i);
    lv_obj_t* l = lv_obj_get_child(b, 0);
    if ((int)i == idx) { lv_obj_add_state(b, LV_STATE_CHECKED); lv_obj_add_state(l, LV_STATE_CHECKED); }
    else { lv_obj_clear_state(b, LV_STATE_CHECKED); lv_obj_clear_state(l, LV_STATE_CHECKED); }
  }
}

// ---------- кнопки «− значение +» ----------
void su_stepper(su_stepper_t* st, lv_obj_t* p, int w, lv_event_cb_t cb, int code) {
  lv_obj_t* s = st->box = su_box(p, 0, 0, w, 44);
  lv_obj_add_flag(s, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_set_style_radius(s, 22, 0);
  lv_obj_set_style_bg_color(s, g_th->fill, 0);
  lv_obj_set_style_bg_opa(s, g_th->fill_opa, 0);
  for (int i = 0; i < 2; i++) {
    lv_obj_t* b = su_btn(s, 38, 38, cb, (void*)(intptr_t)(i ? code : -code));
    lv_obj_set_style_bg_color(b, g_th->surf, 0);
    lv_obj_set_style_bg_opa(b, g_th->dark ? 150 : 230, 0);
    lv_obj_align(b, i ? LV_ALIGN_RIGHT_MID : LV_ALIGN_LEFT_MID, i ? -3 : 3, 0);
    lv_obj_center(su_icon(b, i ? &bn_i20_plus : &bn_i20_minus, C_INK));
  }
  st->val = su_text(s, &bn_f16, C_INK, "—");
  lv_obj_align(st->val, LV_ALIGN_CENTER, 0, 0);
  st->unit = NULL;
}

// ---------- настройки ----------
typedef struct {
  lv_obj_t *mode, *bright, *theme, *view, *note, *wifi, *row_lf, *row_df;
  su_stepper_t boil, rec, lf, df;
} set_inst_t;
static set_inst_t g_set[2];
static int g_nset;
static scr_model_t g_m;              // последние данные
static bool g_have_m;
const scr_model_t* su_model(void) { return g_have_m ? &g_m : NULL; }
static int g_theme_mode = 1, g_light_from = 7 * 60, g_dark_from = 21 * 60;
static void theme_apply_now(void);

static void mode_cb(lv_event_t* e) {
  int i = (int)(intptr_t)lv_event_get_user_data(e);
  for (int k = 0; k < g_nset; k++) su_seg_set(g_set[k].mode, i);
  su_change(SCR_SET_MODE, i ? 3 : 0);
}
static void view_cb(lv_event_t* e) {
  int i = (int)(intptr_t)lv_event_get_user_data(e);
  scr_ui_on_view(i);
  scr_ui_set_view(i, NULL);
}
static void theme_cb(lv_event_t* e) {
  int i = (int)(intptr_t)lv_event_get_user_data(e);   // 0 графит, 1 тёплая, 2 авто
  int mode = i == 0 ? 1 : i == 1 ? 0 : 2;
  if (mode == g_theme_mode) return;
  g_theme_mode = mode;
  scr_ui_on_theme(g_theme_mode, g_light_from, g_dark_from);
  theme_apply_now();
}
static void step_cb(lv_event_t* e) {
  int code = (int)(intptr_t)lv_event_get_user_data(e);   // ±1 бойлер, ±2 рециркуляция, ±3/±4 время тем
  int a = abs(code), up = code > 0;
  if (a == 1) {
    int cur = su_pending(SCR_SET_BOILER, g_have_m && !isnan(g_m.dhw_sp) ? (int)lroundf(g_m.dhw_sp * 10) : 550);
    int v = cur + (up ? 10 : -10);
    if (v < 300) v = 300;
    if (v > 800) v = 800;
    su_change(SCR_SET_BOILER, v);
  } else if (a == 2) {
    int cur = su_pending(SCR_SET_RECIRC, g_have_m && g_m.recirc_min > 0 ? g_m.recirc_min : 30);
    int v = cur + (up ? 5 : -5);
    if (v < 5) v = 5;
    if (v > 180) v = 180;
    su_change(SCR_SET_RECIRC, v);
  } else {
    int* p = a == 3 ? &g_light_from : &g_dark_from;
    *p = (*p + (up ? 30 : -30) + 1440) % 1440;
    scr_ui_on_theme(g_theme_mode, g_light_from, g_dark_from);
    theme_apply_now();
  }
  if (g_have_m) su_settings_update(&g_m);
}
static void wifi_cb(lv_event_t* e) { (void)e; bn_netedit_open(g_have_m ? g_m.ssid : "", g_have_m ? g_m.host : "", true); }
static void bright_cb(lv_event_t* e) { scr_ui_on_brightness(lv_slider_get_value(lv_event_get_target(e))); }

// строка списка: значок в цветном квадрате, заголовок (+ пояснение), справа - элемент
static lv_obj_t* srow(lv_obj_t* p, const lv_img_dsc_t* ic, int role, const char* title, const char* sub, bool last) {
  lv_obj_t* r = lv_obj_create(p);
  lv_obj_remove_style_all(r);
  lv_obj_clear_flag(r, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_set_size(r, lv_pct(100), 62);
  if (!last) {
    lv_obj_t* sep = su_box(r, 46, 61, 400, 1);
    lv_obj_set_style_bg_color(sep, g_th->ink, 0);
    lv_obj_set_style_bg_opa(sep, g_th->dark ? 22 : 26, 0);
  }
  lv_obj_t* b = su_badge(r, ic, role, 32);
  lv_obj_align(b, LV_ALIGN_LEFT_MID, 0, 0);
  lv_obj_t* t = su_text(r, &bn_f16, C_INK, title);
  lv_obj_align(t, LV_ALIGN_LEFT_MID, 46, sub ? -9 : 0);
  if (sub) { lv_obj_t* s = su_text(r, &bn_f12, C_MUTED, sub); lv_obj_align(s, LV_ALIGN_LEFT_MID, 46, 11); }
  return r;
}

void su_settings_build(lv_obj_t* parent) {
  if (g_nset >= 2) return;
  set_inst_t* S = &g_set[g_nset++];
  memset(S, 0, sizeof *S);
  lv_obj_set_flex_flow(parent, LV_FLEX_FLOW_COLUMN);
  lv_obj_add_flag(parent, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_set_scroll_dir(parent, LV_DIR_VER);
  lv_obj_set_scrollbar_mode(parent, LV_SCROLLBAR_MODE_ACTIVE);
  lv_obj_set_style_pad_hor(parent, 16, 0);
  lv_obj_set_style_pad_ver(parent, 4, 0);
  lv_obj_set_style_bg_color(parent, g_th->muted, LV_PART_SCROLLBAR);
  lv_obj_set_style_bg_opa(parent, 120, LV_PART_SCROLLBAR);
  lv_obj_set_style_width(parent, 4, LV_PART_SCROLLBAR);
  lv_obj_set_style_radius(parent, 2, LV_PART_SCROLLBAR);
  lv_obj_set_style_pad_right(parent, 4, LV_PART_SCROLLBAR);

  lv_obj_t* r = srow(parent, &bn_i20_snowflake, C_WATER, "Режим", "летом - только горячая вода", false);
  static const char* modes[] = {"Зима", "Лето"};
  S->mode = su_seg(r, modes, 2, 150, mode_cb);
  lv_obj_align(S->mode, LV_ALIGN_RIGHT_MID, 0, 0);

  r = srow(parent, &bn_i20_drop, C_WATER, "Бойлер ГВС", "температура в баке", false);
  su_stepper(&S->boil, r, 140, step_cb, 1);
  lv_obj_align(S->boil.box, LV_ALIGN_RIGHT_MID, 0, 0);

  r = srow(parent, &bn_i20_arrowsclockwise, C_ACCENT, "Рециркуляция", "интервал включения насоса", false);
  su_stepper(&S->rec, r, 140, step_cb, 2);
  lv_obj_align(S->rec.box, LV_ALIGN_RIGHT_MID, 0, 0);

  r = srow(parent, &bn_i20_sun, C_WARN, "Яркость", NULL, false);
  S->bright = lv_slider_create(r);
  lv_obj_remove_style_all(S->bright);
  lv_obj_set_size(S->bright, 200, 8);
  lv_slider_set_range(S->bright, 10, 255);
  lv_slider_set_value(S->bright, 150, LV_ANIM_OFF);
  lv_obj_set_style_radius(S->bright, 4, LV_PART_MAIN);
  lv_obj_set_style_bg_color(S->bright, g_th->fill, LV_PART_MAIN);
  lv_obj_set_style_bg_opa(S->bright, g_th->fill_opa + 10, LV_PART_MAIN);
  lv_obj_set_style_radius(S->bright, 4, LV_PART_INDICATOR);
  lv_obj_set_style_bg_color(S->bright, g_th->accent, LV_PART_INDICATOR);
  lv_obj_set_style_bg_opa(S->bright, LV_OPA_COVER, LV_PART_INDICATOR);
  lv_obj_set_style_bg_color(S->bright, lv_color_white(), LV_PART_KNOB);
  lv_obj_set_style_bg_opa(S->bright, LV_OPA_COVER, LV_PART_KNOB);
  lv_obj_set_style_radius(S->bright, LV_RADIUS_CIRCLE, LV_PART_KNOB);
  lv_obj_set_style_pad_all(S->bright, 9, LV_PART_KNOB);
  lv_obj_set_style_shadow_width(S->bright, 10, LV_PART_KNOB);
  lv_obj_set_style_shadow_opa(S->bright, 90, LV_PART_KNOB);
  lv_obj_set_style_shadow_color(S->bright, lv_color_black(), LV_PART_KNOB);
  lv_obj_set_ext_click_area(S->bright, 16);
  lv_obj_align(S->bright, LV_ALIGN_RIGHT_MID, -10, 0);
  lv_obj_add_event_cb(S->bright, bright_cb, LV_EVENT_VALUE_CHANGED, NULL);

  r = srow(parent, &bn_i20_moon, C_ACCENT, "Тема", NULL, false);
  static const char* themes[] = {"Графит", "Тёплая", "Авто"};
  S->theme = su_seg(r, themes, 3, 236, theme_cb);
  lv_obj_align(S->theme, LV_ALIGN_RIGHT_MID, 0, 0);

  r = S->row_lf = srow(parent, &bn_i20_sun, C_WARN, "Светлая с", "по расписанию", false);
  su_stepper(&S->lf, r, 140, step_cb, 3);
  lv_obj_align(S->lf.box, LV_ALIGN_RIGHT_MID, 0, 0);
  r = S->row_df = srow(parent, &bn_i20_moon, C_ACCENT, "Тёмная с", "по расписанию", false);
  su_stepper(&S->df, r, 140, step_cb, 4);
  lv_obj_align(S->df.box, LV_ALIGN_RIGHT_MID, 0, 0);

  r = srow(parent, &bn_i20_wifihigh, C_OK, "WiFi", NULL, false);
  S->wifi = su_text(r, &bn_f14, C_MUTED, "");
  su_label_fit(S->wifi, 170);
  lv_obj_align(S->wifi, LV_ALIGN_LEFT_MID, 100, 0);
  lv_obj_t* wb = su_btn(r, 120, 40, wifi_cb, NULL);
  lv_obj_align(wb, LV_ALIGN_RIGHT_MID, 0, 0);
  lv_obj_center(su_text(wb, &bn_f14, C_INK, "Изменить"));

  r = srow(parent, &bn_i20_squaresfour, C_ACCENT, "Вид экрана", NULL, true);
  lv_obj_set_height(r, 104);
  lv_obj_align(lv_obj_get_child(r, 0), LV_ALIGN_TOP_LEFT, 0, 12);
  lv_obj_align(lv_obj_get_child(r, 1), LV_ALIGN_TOP_LEFT, 46, 18);
  static const char* views[] = {"Пример", "Новый", "Продвинутый", "Обзор"};
  S->view = su_seg(r, views, 4, lv_pct(100), view_cb);
  lv_obj_align(S->view, LV_ALIGN_BOTTOM_LEFT, 0, -12);

  S->note = su_text(parent, &bn_f12, C_WARN, "");
  lv_obj_set_width(S->note, lv_pct(100));
  lv_label_set_long_mode(S->note, LV_LABEL_LONG_WRAP);
  lv_obj_set_style_pad_ver(S->note, 8, 0);
  lv_obj_add_flag(S->note, LV_OBJ_FLAG_HIDDEN);
}
void su_settings_forget(void) { g_nset = 0; }

static void hm(char* b, int n, int m) { snprintf(b, n, "%d:%02d", m / 60, m % 60); }
void su_settings_update(const scr_model_t* m) {
  g_m = *m; g_have_m = true;
  char b[64];
  for (int k = 0; k < g_nset; k++) {
    set_inst_t* S = &g_set[k];
    su_seg_set(S->mode, m->summer ? 1 : 0);
    int bs = su_pending(SCR_SET_BOILER, isnan(m->dhw_sp) ? -1 : (int)lroundf(m->dhw_sp * 10));
    if (bs < 0) lv_label_set_text(S->boil.val, "—"); else { snprintf(b, sizeof b, "%d°", (bs + 5) / 10); lv_label_set_text(S->boil.val, b); }
    int rc = su_pending(SCR_SET_RECIRC, m->recirc_min);
    if (rc <= 0) lv_label_set_text(S->rec.val, "—"); else { snprintf(b, sizeof b, "%d мин", rc); lv_label_set_text(S->rec.val, b); }
    if (!lv_obj_has_state(S->bright, LV_STATE_PRESSED) && m->brightness >= 10) lv_slider_set_value(S->bright, m->brightness, LV_ANIM_OFF);
    su_seg_set(S->theme, g_theme_mode == 1 ? 0 : g_theme_mode == 0 ? 1 : 2);
    if (g_theme_mode == 2) { lv_obj_clear_flag(S->row_lf, LV_OBJ_FLAG_HIDDEN); lv_obj_clear_flag(S->row_df, LV_OBJ_FLAG_HIDDEN); }
    else { lv_obj_add_flag(S->row_lf, LV_OBJ_FLAG_HIDDEN); lv_obj_add_flag(S->row_df, LV_OBJ_FLAG_HIDDEN); }
    hm(b, sizeof b, g_light_from); lv_label_set_text(S->lf.val, b);
    hm(b, sizeof b, g_dark_from); lv_label_set_text(S->df.val, b);
    su_seg_set(S->view, scr_ui_view());
    if (!m->ssid[0]) lv_label_set_text(S->wifi, "не задана");
    else { snprintf(b, sizeof b, "%s · %s", m->ssid, m->wifi ? "есть связь" : "нет связи"); lv_label_set_text(S->wifi, b); }
    if (m->ext) lv_obj_add_flag(S->note, LV_OBJ_FLAG_HIDDEN);
    else {
      lv_obj_clear_flag(S->note, LV_OBJ_FLAG_HIDDEN);
      lv_label_set_text(S->note, "Модуль логики старше 7.7: часть данных и уставки комнат недоступны. Обновите модуль логики в приложении.");
    }
  }
}

// ---------- окно комнаты ----------
typedef struct { lv_obj_t *ov, *name, *now, *sp, *minus, *plus, *note, *chip, *bar, *barv; int zone; } zpop_t;
static zpop_t* zp_of(lv_obj_t* ov) { return (zpop_t*)lv_obj_get_user_data(ov); }
static void zp_close(lv_obj_t* ov) { lv_obj_add_flag(ov, LV_OBJ_FLAG_HIDDEN); }
static void zp_bg_cb(lv_event_t* e) { if (lv_event_get_target(e) == lv_event_get_current_target(e)) zp_close(lv_event_get_current_target(e)); }
static void zp_x_cb(lv_event_t* e) { zp_close((lv_obj_t*)lv_event_get_user_data(e)); }
static void zp_free_cb(lv_event_t* e) { lv_mem_free(lv_event_get_user_data(e)); }
static void zp_step_cb(lv_event_t* e) {
  lv_obj_t* ov = (lv_obj_t*)lv_event_get_user_data(e);
  zpop_t* z = zp_of(ov);
  const scr_model_t* m = su_model();
  if (!m || z->zone < 0 || z->zone >= m->nz || !m->z[z->zone].sp_edit) return;
  int id = SCR_SET_ZONE1 + z->zone;
  int cur = su_pending(id, isnan(m->z[z->zone].sp) ? 210 : (int)lroundf(m->z[z->zone].sp * 10));
  int v = cur + (lv_event_get_target(e) == z->plus ? 5 : -5);
  if (v < 50) v = 50;
  if (v > 300) v = 300;
  su_change(id, v);
  su_zone_update(ov, m);
}
lv_obj_t* su_zone_popup(lv_obj_t* scr) {
  zpop_t* z = (zpop_t*)lv_mem_alloc(sizeof(zpop_t));
  memset(z, 0, sizeof *z);
  z->zone = -1;
  lv_obj_t* ov = z->ov = su_box(scr, 0, 0, 480, 480);
  lv_obj_add_flag(ov, LV_OBJ_FLAG_CLICKABLE | LV_OBJ_FLAG_FLOATING | LV_OBJ_FLAG_HIDDEN);
  lv_obj_set_style_bg_color(ov, lv_color_black(), 0);
  lv_obj_set_style_bg_opa(ov, g_th->dark ? 150 : 90, 0);
  lv_obj_set_user_data(ov, z);
  lv_obj_add_event_cb(ov, zp_bg_cb, LV_EVENT_CLICKED, NULL);
  lv_obj_add_event_cb(ov, zp_free_cb, LV_EVENT_DELETE, z);
  lv_obj_t* c = su_card(ov, 30, 70, 420, 340);
  lv_obj_add_flag(c, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_set_style_radius(c, 30, 0);
  lv_obj_set_style_bg_opa(c, g_th->dark ? 246 : 248, 0);
  lv_obj_set_style_shadow_width(c, 40, 0);
  lv_obj_set_style_shadow_ofs_y(c, 16, 0);
  lv_obj_set_style_shadow_opa(c, g_th->dark ? 170 : 70, 0);
  z->name = su_text(c, &bn_f20, C_INK, "");
  su_label_fit(z->name, 290);
  lv_obj_set_pos(z->name, 24, 22);
  z->now = su_text(c, &bn_f14, C_MUTED, "");
  su_label_fit(z->now, 300);
  lv_obj_set_pos(z->now, 24, 52);
  lv_obj_t* x = su_btn(c, 40, 40, zp_x_cb, ov);
  lv_obj_set_pos(x, 420 - 24 - 40 + 6, 18);
  lv_obj_center(su_icon(x, &bn_i20_x, C_INK2));
  lv_obj_t* cap = su_over(c, "ЦЕЛЬ");
  lv_obj_align(cap, LV_ALIGN_TOP_MID, 0, 104);
  z->sp = su_text(c, &bn_n72, C_INK, "—");
  lv_obj_align(z->sp, LV_ALIGN_TOP_MID, 0, 120);
  for (int i = 0; i < 2; i++) {
    lv_obj_t* b = su_btn(c, 72, 72, zp_step_cb, ov);
    lv_obj_set_style_border_color(b, g_th->ink, 0);
    lv_obj_set_style_border_opa(b, g_th->dark ? 30 : 40, 0);
    lv_obj_set_style_border_width(b, 1, 0);
    lv_obj_align(b, i ? LV_ALIGN_TOP_RIGHT : LV_ALIGN_TOP_LEFT, i ? -24 : 24, 124);
    lv_obj_center(su_icon(b, i ? &bn_i28_plus : &bn_i28_minus, C_INK));
    if (i) z->plus = b; else z->minus = b;
  }
  lv_obj_t* line = su_box(c, 24, 238, 372, 1);
  lv_obj_set_style_bg_color(line, g_th->ink, 0);
  lv_obj_set_style_bg_opa(line, g_th->dark ? 22 : 26, 0);
  z->chip = su_pill(c, "тепло", C_MUTED);
  lv_obj_set_pos(z->chip, 24, 258);
  z->barv = su_text(c, &bn_f14, C_INK2, "");
  lv_obj_align(z->barv, LV_ALIGN_TOP_RIGHT, -24, 260);
  z->bar = su_bar(c, 372, 6, C_HEAT);
  lv_obj_set_pos(z->bar, 24, 296);
  z->note = su_text(c, &bn_f12, C_MUTED, "");
  su_label_fit(z->note, 372);
  lv_obj_set_pos(z->note, 24, 310);
  return ov;
}
void su_zone_open(lv_obj_t* ov, int zone) {
  zpop_t* z = zp_of(ov);
  z->zone = zone;
  lv_obj_clear_flag(ov, LV_OBJ_FLAG_HIDDEN);
  lv_obj_move_foreground(ov);
  if (su_model()) su_zone_update(ov, su_model());
}
void su_zone_update(lv_obj_t* ov, const scr_model_t* m) {
  zpop_t* z = zp_of(ov);
  if (!z || z->zone < 0 || z->zone >= m->nz || lv_obj_has_flag(ov, LV_OBJ_FLAG_HIDDEN)) return;
  const scr_zone_t* q = &m->z[z->zone];
  char a[24], f[24], b[80];
  lv_label_set_text(z->name, q->name);
  su_fmt_t(a, sizeof a, q->air, "°"); su_fmt_t(f, sizeof f, q->floor_t, "°");
  snprintf(b, sizeof b, "сейчас %s · пол %s", a, f);
  lv_label_set_text(z->now, b);
  int sp = su_pending(SCR_SET_ZONE1 + z->zone, isnan(q->sp) ? -1 : (int)lroundf(q->sp * 10));
  if (sp < 0) lv_label_set_text(z->sp, "—"); else su_fmt_t(b, sizeof b, sp / 10.0f, "°"), lv_label_set_text(z->sp, b);
  for (int i = 0; i < 2; i++) {
    lv_obj_t* btn = i ? z->plus : z->minus;
    if (q->sp_edit) { lv_obj_clear_state(btn, LV_STATE_DISABLED); lv_obj_set_style_opa(btn, LV_OPA_COVER, 0); }
    else { lv_obj_add_state(btn, LV_STATE_DISABLED); lv_obj_set_style_opa(btn, 90, 0); }
  }
  su_pill_set(z->chip, q->valve ? "обогрев" : q->active ? "тепло" : "выключена", q->valve ? C_HEAT : C_MUTED);
  if (q->duty >= 0) { snprintf(b, sizeof b, "клапан %d %%", q->duty); lv_bar_set_value(z->bar, q->duty, LV_ANIM_ON); }
  else { snprintf(b, sizeof b, "клапан —"); lv_bar_set_value(z->bar, 0, LV_ANIM_OFF); }
  lv_label_set_text(z->barv, b);
  lv_label_set_text(z->note, q->sp_edit ? "Новая цель уйдёт в котельную через пару секунд" : "Цель этой комнаты меняется в приложении");
}

// ---------- окно выбора вида ----------
static void pick_bg_cb(lv_event_t* e) { if (lv_event_get_target(e) == lv_event_get_current_target(e)) lv_obj_add_flag(lv_event_get_current_target(e), LV_OBJ_FLAG_HIDDEN); }
static void pick_cb(lv_event_t* e) {
  int v = (int)(intptr_t)lv_event_get_user_data(e);
  lv_obj_t* ov = lv_obj_get_parent(lv_obj_get_parent(lv_event_get_current_target(e)));
  lv_obj_add_flag(ov, LV_OBJ_FLAG_HIDDEN);
  scr_ui_on_view(v);
  scr_ui_set_view(v, NULL);
}
lv_obj_t* su_view_picker(lv_obj_t* scr) {
  lv_obj_t* ov = su_box(scr, 0, 0, 480, 480);
  lv_obj_add_flag(ov, LV_OBJ_FLAG_CLICKABLE | LV_OBJ_FLAG_FLOATING | LV_OBJ_FLAG_HIDDEN);
  lv_obj_set_style_bg_color(ov, lv_color_black(), 0);
  lv_obj_set_style_bg_opa(ov, g_th->dark ? 150 : 100, 0);
  lv_obj_add_event_cb(ov, pick_bg_cb, LV_EVENT_CLICKED, NULL);
  lv_obj_t* c = su_card(ov, 40, 34, 400, 412);
  lv_obj_add_flag(c, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_set_style_radius(c, 30, 0);
  lv_obj_set_style_bg_opa(c, 248, 0);
  lv_obj_t* t = su_text(c, &bn_f20, C_INK, "Вид экрана");
  lv_obj_set_pos(t, 24, 22);
  static const char* names[] = {"Пример", "Новый", "Продвинутый", "Обзор"};
  static const char* subs[] = {"план дома, как раньше", "схема из карточек и вкладки", "живая схема котельной", "сводка и вкладки"};
  const lv_img_dsc_t* ic[] = {&bn_i20_housesimple, &bn_i20_treestructure, &bn_i20_waves, &bn_i20_squaresfour};
  for (int i = 0; i < 4; i++) {
    lv_obj_t* b = su_btn(c, 352, 74, pick_cb, (void*)(intptr_t)i);
    lv_obj_set_style_radius(b, 18, 0);
    lv_obj_set_pos(b, 24, 64 + i * 84);
    lv_obj_t* bd = su_badge(b, ic[i], C_ACCENT, 44);
    lv_obj_align(bd, LV_ALIGN_LEFT_MID, 16, 0);
    lv_obj_t* n = su_text(b, &bn_f16, C_INK, names[i]);
    lv_obj_align(n, LV_ALIGN_LEFT_MID, 74, -10);
    lv_obj_t* s = su_text(b, &bn_f14, C_MUTED, subs[i]);
    lv_obj_align(s, LV_ALIGN_LEFT_MID, 74, 12);
  }
  return ov;
}
void su_view_picker_show(lv_obj_t* ov) {
  lv_obj_clear_flag(ov, LV_OBJ_FLAG_HIDDEN);
  lv_obj_move_foreground(ov);
}

// ---------- переключение видов и тем ----------
static int g_view = 0, g_new_var = -1;   // g_new_var - какой вариант сейчас в g_scr_new (0 новый, 1 обзор)
static lv_obj_t *g_sample, *g_scr_new, *g_scr_pro, *g_sample_picker, *g_pick_target;
static scr_model_t g_last;
static bool g_have_last;

static void sample_long_cb(lv_event_t* e) { (void)e; if (g_sample_picker) su_view_picker_show(g_sample_picker); }
void scr_ui_attach_picker(lv_obj_t* sample_screen, lv_obj_t* target) {
  g_sample = sample_screen;
  g_pick_target = target;
  sc_style(sample_screen);
  g_sample_picker = su_view_picker(sample_screen);
  lv_obj_add_flag(target, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_add_event_cb(target, sample_long_cb, LV_EVENT_LONG_PRESSED, NULL);
}

int scr_ui_view(void) { return g_view; }

void scr_ui_set_view(int view, lv_obj_t* sample_screen) {
  if (sample_screen) g_sample = sample_screen;
  if (view < 0 || view > 3) view = 0;
  lv_obj_t* s = NULL;
  lv_obj_t* old = NULL;
  if (view == 1 || view == 3) {
    int var = view == 3;
    if (g_scr_new && g_new_var != var) {            // «Новый» и «Обзор» - один экран, другой вариант
      su_settings_forget(); sn_forget();
      if (g_scr_pro) { sp_forget(); if (lv_scr_act() == g_scr_pro) old = g_scr_pro; else lv_obj_del_async(g_scr_pro); g_scr_pro = NULL; }
      if (lv_scr_act() == g_scr_new) old = g_scr_new; else lv_obj_del_async(g_scr_new);
      g_scr_new = NULL;
    }
    if (!g_scr_new) { g_scr_new = sn_create(var); g_new_var = var; }
    s = g_scr_new;
  }
  else if (view == 2) { if (!g_scr_pro) g_scr_pro = sp_create(); s = g_scr_pro; }
  else s = g_sample;
  g_view = view;
  if (g_have_last) scr_ui_update(&g_last);
  if (s && lv_scr_act() != s) lv_scr_load_anim(s, LV_SCR_LOAD_ANIM_FADE_ON, 250, 0, false);
  if (old) lv_obj_del_delayed(old, 400);          // прежний экран - после смены
}

static const scr_theme_t* theme_for(int minute) {
  if (g_theme_mode == 0) return &SCR_WARM;
  if (g_theme_mode == 1 || minute < 0) return &SCR_GRAPHITE;
  bool day = g_light_from <= g_dark_from ? (minute >= g_light_from && minute < g_dark_from)
                                         : (minute >= g_light_from || minute < g_dark_from);
  return day ? &SCR_WARM : &SCR_GRAPHITE;
}
static void theme_rebuild(const scr_theme_t* t) {
  if (t == g_th && g_bg.data) return;
  g_th = t;
  bg_render(t);
  // пересоздать новые виды (старые экраны удаляются после смены)
  lv_obj_t* old_new = g_scr_new; lv_obj_t* old_pro = g_scr_pro;
  su_settings_forget();
  if (old_new) sn_forget();
  if (old_pro) sp_forget();
  g_scr_new = g_scr_pro = NULL;
  if (g_view == 1 || g_view == 3) { g_new_var = g_view == 3; g_scr_new = sn_create(g_new_var); }
  if (g_view == 2) g_scr_pro = sp_create();
  if (g_sample) {
    if (g_sample_picker) { lv_obj_del_async(g_sample_picker); g_sample_picker = NULL; }
    sc_style(g_sample);
    g_sample_picker = su_view_picker(g_sample);
    lv_obj_invalidate(g_sample);
  }
  lv_obj_t* s = (g_view == 1 || g_view == 3) ? g_scr_new : g_view == 2 ? g_scr_pro : g_sample;
  if (g_have_last) scr_ui_update(&g_last);
  if (s) lv_scr_load(s);
  if (old_new) lv_obj_del_async(old_new);      // асинхронно: смену могла вызвать кнопка на этом экране
  if (old_pro) lv_obj_del_async(old_pro);
}
static void theme_apply_now(void) { theme_rebuild(theme_for(g_have_last ? g_last.minute : -1)); }
void scr_ui_set_theme(int mode, int light_from, int dark_from) {
  g_theme_mode = mode < 0 || mode > 2 ? 1 : mode;
  if (light_from >= 0 && light_from < 1440) g_light_from = light_from;
  if (dark_from >= 0 && dark_from < 1440) g_dark_from = dark_from;
  if (!g_sample && !g_scr_new && !g_scr_pro) { g_th = theme_for(g_have_last ? g_last.minute : -1); return; }   // ещё до экранов
  theme_apply_now();
}

void scr_ui_update(const scr_model_t* m) {
  g_last = *m; g_have_last = true;
  if (g_theme_mode == 2 && theme_for(m->minute) != g_th) { theme_rebuild(theme_for(m->minute)); return; }
  if ((g_view == 1 || g_view == 3) && g_scr_new) sn_update(m);
  else if (g_view == 2 && g_scr_pro) sp_update(m);
  su_settings_update(m);
}
