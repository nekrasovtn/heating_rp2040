// Экран схемы: общие детали новых видов - темы, мелкие элементы, настройки, выбор вида.
#include "scr_ui.h"
#include "bn_netedit.h"
#include <math.h>
#include <stdio.h>
#include <string.h>
#include <stdlib.h>

const scr_theme_t SCR_DARK = {
  .bg1 = LV_COLOR_MAKE(0x12, 0x17, 0x1f), .bg2 = LV_COLOR_MAKE(0x1a, 0x21, 0x2c), .card = LV_COLOR_MAKE(0x20, 0x27, 0x32),
  .line = LV_COLOR_MAKE(0x2e, 0x37, 0x45), .ink = LV_COLOR_MAKE(0xee, 0xf1, 0xf5), .muted = LV_COLOR_MAKE(0x8e, 0x99, 0xa8),
  .accent = LV_COLOR_MAKE(0x8f, 0xb4, 0xe0), .heat = LV_COLOR_MAKE(0xe8, 0x8b, 0x55), .cool = LV_COLOR_MAKE(0x6f, 0x9b, 0xd1),
  .ok = LV_COLOR_MAKE(0x63, 0xc0, 0x8a), .bad = LV_COLOR_MAKE(0xe0, 0x67, 0x5a), .glass = false};
const scr_theme_t SCR_GLASS = {
  .bg1 = LV_COLOR_MAKE(0x06, 0x0b, 0x14), .bg2 = LV_COLOR_MAKE(0x0e, 0x17, 0x26), .card = LV_COLOR_MAKE(0xff, 0xff, 0xff),
  .line = LV_COLOR_MAKE(0xff, 0xff, 0xff), .ink = LV_COLOR_MAKE(0xf1, 0xf4, 0xf8), .muted = LV_COLOR_MAKE(0x93, 0xa3, 0xb8),
  .accent = LV_COLOR_MAKE(0x8f, 0xc1, 0xff), .heat = LV_COLOR_MAKE(0xff, 0x93, 0x4f), .cool = LV_COLOR_MAKE(0x5f, 0xb0, 0xff),
  .ok = LV_COLOR_MAKE(0x5f, 0xd3, 0x93), .bad = LV_COLOR_MAKE(0xff, 0x6b, 0x5e), .glass = true};

// ---------- мелкие элементы ----------
lv_obj_t* su_label(lv_obj_t* p, const lv_font_t* f, lv_color_t c, const char* t) {
  lv_obj_t* l = lv_label_create(p);
  lv_obj_set_style_text_font(l, f, 0);
  lv_obj_set_style_text_color(l, c, 0);
  lv_label_set_text(l, t ? t : "");
  return l;
}
lv_obj_t* su_card(lv_obj_t* p, const scr_theme_t* th, int x, int y, int w, int h) {
  lv_obj_t* o = lv_obj_create(p);
  lv_obj_remove_style_all(o);
  lv_obj_clear_flag(o, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_set_pos(o, x, y); lv_obj_set_size(o, w, h);
  lv_obj_set_style_radius(o, 18, 0);
  lv_obj_set_style_bg_color(o, th->card, 0);
  lv_obj_set_style_bg_opa(o, th->glass ? 22 : LV_OPA_COVER, 0);
  lv_obj_set_style_border_color(o, th->line, 0);
  lv_obj_set_style_border_opa(o, th->glass ? 34 : LV_OPA_COVER, 0);
  lv_obj_set_style_border_width(o, 1, 0);
  lv_obj_set_style_pad_all(o, 12, 0);
  return o;
}
lv_obj_t* su_icon(lv_obj_t* p, const lv_img_dsc_t* src, lv_color_t c) {
  lv_obj_t* i = lv_img_create(p);
  lv_img_set_src(i, src);
  lv_obj_set_style_img_recolor(i, c, 0);
  lv_obj_set_style_img_recolor_opa(i, LV_OPA_COVER, 0);
  return i;
}
lv_obj_t* su_dot(lv_obj_t* p, int d, lv_color_t c) {
  lv_obj_t* o = lv_obj_create(p);
  lv_obj_remove_style_all(o);
  lv_obj_clear_flag(o, LV_OBJ_FLAG_CLICKABLE | LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_set_size(o, d, d);
  lv_obj_set_style_radius(o, LV_RADIUS_CIRCLE, 0);
  lv_obj_set_style_bg_opa(o, LV_OPA_COVER, 0);
  lv_obj_set_style_bg_color(o, c, 0);
  return o;
}
void su_fmt_t(char* b, int n, float t, const char* suffix) {
  if (isnan(t)) { snprintf(b, n, "—%s", suffix); return; }
  int t10 = (int)lroundf(t * 10.0f);
  snprintf(b, n, "%s%d,%d%s", t10 < 0 ? "−" : "", abs(t10) / 10, abs(t10) % 10, suffix);
}
void su_fmt_i(char* b, int n, float t, const char* suffix) {
  if (isnan(t)) { snprintf(b, n, "—%s", suffix); return; }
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
static lv_obj_t* seg_create(lv_obj_t* p, const scr_theme_t* th, const char** items, int n, int w, lv_event_cb_t cb) {
  lv_obj_t* s = lv_obj_create(p);
  lv_obj_remove_style_all(s);
  lv_obj_clear_flag(s, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_set_size(s, w, 40);
  lv_obj_set_style_radius(s, 20, 0);
  lv_obj_set_style_bg_color(s, th->glass ? lv_color_white() : th->bg1, 0);
  lv_obj_set_style_bg_opa(s, th->glass ? 18 : LV_OPA_COVER, 0);
  lv_obj_set_style_pad_all(s, 3, 0);
  lv_obj_set_style_pad_column(s, 2, 0);
  lv_obj_set_flex_flow(s, LV_FLEX_FLOW_ROW);
  for (int i = 0; i < n; i++) {
    lv_obj_t* b = lv_btn_create(s);
    lv_obj_remove_style_all(b);
    lv_obj_set_flex_grow(b, 1);
    lv_obj_set_height(b, 34);
    lv_obj_set_style_radius(b, 17, 0);
    lv_obj_set_style_bg_color(b, th->accent, LV_STATE_CHECKED);
    lv_obj_set_style_bg_opa(b, th->glass ? 90 : LV_OPA_COVER, LV_STATE_CHECKED);
    lv_obj_t* l = su_label(b, &bn_font_14, th->ink, items[i]);
    lv_obj_center(l);
    lv_obj_add_event_cb(b, cb, LV_EVENT_CLICKED, (void*)(intptr_t)i);
  }
  return s;
}
static void seg_set(lv_obj_t* s, int idx) {
  for (uint32_t i = 0; i < lv_obj_get_child_cnt(s); i++) {
    lv_obj_t* b = lv_obj_get_child(s, i);
    if ((int)i == idx) lv_obj_add_state(b, LV_STATE_CHECKED); else lv_obj_clear_state(b, LV_STATE_CHECKED);
  }
}

// ---------- настройки ----------
typedef struct { lv_obj_t *mode, *boil, *rec, *bright, *view, *note, *wifi; } set_inst_t;
static set_inst_t g_set[2];
static int g_nset;
static scr_model_t g_m;              // последние данные (для кнопок +/-)
static bool g_have_m;

static void mode_cb(lv_event_t* e) {
  int i = (int)(intptr_t)lv_event_get_user_data(e);
  for (int k = 0; k < g_nset; k++) seg_set(g_set[k].mode, i);
  su_change(SCR_SET_MODE, i ? 3 : 0);
}
static void view_cb(lv_event_t* e) {
  int i = (int)(intptr_t)lv_event_get_user_data(e);
  scr_ui_on_view(i);
  scr_ui_set_view(i, NULL);
}
static void step_cb(lv_event_t* e) {
  int code = (int)(intptr_t)lv_event_get_user_data(e);   // 1/-1 бойлер, 2/-2 рециркуляция
  if (abs(code) == 1) {
    int cur = su_pending(SCR_SET_BOILER, g_have_m && !isnan(g_m.dhw_sp) ? (int)lroundf(g_m.dhw_sp * 10) : 550);
    int v = cur + (code > 0 ? 10 : -10);
    if (v < 300) v = 300;
    if (v > 800) v = 800;
    su_change(SCR_SET_BOILER, v);
  } else {
    int cur = su_pending(SCR_SET_RECIRC, g_have_m && g_m.recirc_min > 0 ? g_m.recirc_min : 30);
    int v = cur + (code > 0 ? 5 : -5);
    if (v < 5) v = 5;
    if (v > 180) v = 180;
    su_change(SCR_SET_RECIRC, v);
  }
  if (g_have_m) su_settings_update(&g_m);
}
static void wifi_cb(lv_event_t* e) { (void)e; bn_netedit_open(g_have_m ? g_m.ssid : "", g_have_m ? g_m.host : "", true); }
static void bright_cb(lv_event_t* e) {
  int v = lv_slider_get_value(lv_event_get_target(e));
  scr_ui_on_brightness(v);
}

static lv_obj_t* stepper(lv_obj_t* p, const scr_theme_t* th, int code, lv_obj_t** val) {
  lv_obj_t* s = lv_obj_create(p);
  lv_obj_remove_style_all(s);
  lv_obj_clear_flag(s, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_set_size(s, 150, 42);
  lv_obj_set_style_radius(s, 21, 0);
  lv_obj_set_style_bg_color(s, th->glass ? lv_color_white() : th->bg1, 0);
  lv_obj_set_style_bg_opa(s, th->glass ? 18 : LV_OPA_COVER, 0);
  const char* txt[2] = {"−", "+"};
  for (int i = 0; i < 2; i++) {
    lv_obj_t* b = lv_btn_create(s);
    lv_obj_remove_style_all(b);
    lv_obj_set_size(b, 46, 42);
    lv_obj_align(b, i ? LV_ALIGN_RIGHT_MID : LV_ALIGN_LEFT_MID, 0, 0);
    lv_obj_set_style_radius(b, 21, 0);
    lv_obj_set_style_bg_color(b, th->accent, LV_STATE_PRESSED);
    lv_obj_set_style_bg_opa(b, 80, LV_STATE_PRESSED);
    lv_obj_t* l = su_label(b, &bn_font_28, th->ink, txt[i]);
    lv_obj_center(l);
    lv_obj_add_event_cb(b, step_cb, LV_EVENT_CLICKED, (void*)(intptr_t)(i ? code : -code));
  }
  *val = su_label(s, &bn_font_20, th->ink, "—");
  lv_obj_center(*val);
  return s;
}
static lv_obj_t* row(lv_obj_t* p, const scr_theme_t* th, const char* title, const char* sub) {
  lv_obj_t* r = lv_obj_create(p);
  lv_obj_remove_style_all(r);
  lv_obj_clear_flag(r, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_set_size(r, lv_pct(100), 62);
  lv_obj_set_style_border_side(r, LV_BORDER_SIDE_BOTTOM, 0);
  lv_obj_set_style_border_color(r, th->line, 0);
  lv_obj_set_style_border_opa(r, th->glass ? 40 : LV_OPA_COVER, 0);
  lv_obj_set_style_border_width(r, 1, 0);
  lv_obj_t* t = su_label(r, &bn_font_16, th->ink, title);
  lv_obj_align(t, LV_ALIGN_LEFT_MID, 0, sub ? -10 : 0);
  if (sub) { lv_obj_t* s = su_label(r, &bn_font_14, th->muted, sub); lv_obj_align(s, LV_ALIGN_LEFT_MID, 0, 12); }
  return r;
}

void su_settings_build(lv_obj_t* parent, const scr_theme_t* th) {
  if (g_nset >= 2) return;
  set_inst_t* S = &g_set[g_nset++];
  lv_obj_set_flex_flow(parent, LV_FLEX_FLOW_COLUMN);
  lv_obj_t* r = row(parent, th, "Режим", "летом - только ГВС");
  static const char* modes[] = {"Зима", "Лето"};
  S->mode = seg_create(r, th, modes, 2, 140, mode_cb);
  lv_obj_align(S->mode, LV_ALIGN_RIGHT_MID, 0, 0);
  r = row(parent, th, "Бойлер ГВС", "температура воды в баке");
  lv_obj_align(stepper(r, th, 1, &S->boil), LV_ALIGN_RIGHT_MID, 0, 0);
  r = row(parent, th, "Рециркуляция", "насос включается раз в … минут");
  lv_obj_align(stepper(r, th, 2, &S->rec), LV_ALIGN_RIGHT_MID, 0, 0);
  r = row(parent, th, "Яркость", NULL);
  S->bright = lv_slider_create(r);
  lv_obj_set_size(S->bright, 180, 10);
  lv_slider_set_range(S->bright, 10, 255);
  lv_slider_set_value(S->bright, 150, LV_ANIM_OFF);
  lv_obj_set_style_bg_color(S->bright, th->line, LV_PART_MAIN);
  lv_obj_set_style_bg_opa(S->bright, th->glass ? 60 : LV_OPA_COVER, LV_PART_MAIN);
  lv_obj_set_style_bg_color(S->bright, th->accent, LV_PART_INDICATOR);
  lv_obj_set_style_bg_color(S->bright, th->ink, LV_PART_KNOB);
  lv_obj_align(S->bright, LV_ALIGN_RIGHT_MID, -10, 0);
  lv_obj_add_event_cb(S->bright, bright_cb, LV_EVENT_VALUE_CHANGED, NULL);
  r = row(parent, th, "WiFi", NULL);
  S->wifi = su_label(r, &bn_font_14, th->muted, "");
  lv_obj_align(S->wifi, LV_ALIGN_LEFT_MID, 70, 0);
  lv_obj_set_width(S->wifi, 200); lv_label_set_long_mode(S->wifi, LV_LABEL_LONG_DOT);
  lv_obj_set_height(S->wifi, lv_font_get_line_height(&bn_font_14));
  lv_obj_t* wb = lv_btn_create(r);
  lv_obj_remove_style_all(wb);
  lv_obj_set_size(wb, 130, 40);
  lv_obj_align(wb, LV_ALIGN_RIGHT_MID, 0, 0);
  lv_obj_set_style_radius(wb, 20, 0);
  lv_obj_set_style_bg_color(wb, th->glass ? lv_color_white() : th->bg1, 0);
  lv_obj_set_style_bg_opa(wb, th->glass ? 26 : LV_OPA_COVER, 0);
  lv_obj_set_style_bg_color(wb, th->accent, LV_STATE_PRESSED);
  lv_obj_t* wl = su_label(wb, &bn_font_14, th->ink, "Изменить"); lv_obj_center(wl);
  lv_obj_add_event_cb(wb, wifi_cb, LV_EVENT_CLICKED, NULL);
  r = row(parent, th, "Оформление экрана", NULL);
  lv_obj_set_height(r, 100);
  lv_obj_align(lv_obj_get_child(r, 0), LV_ALIGN_TOP_LEFT, 0, 10);
  static const char* views[] = {"Пример", "Новый", "Продвинутый"};
  S->view = seg_create(r, th, views, 3, 400, view_cb);
  lv_obj_align(S->view, LV_ALIGN_BOTTOM_LEFT, 0, -12);
  S->note = su_label(parent, &bn_font_14, th->muted, "");
  lv_obj_set_width(S->note, lv_pct(100));
  lv_label_set_long_mode(S->note, LV_LABEL_LONG_WRAP);
  lv_obj_set_style_pad_top(S->note, 8, 0);
}

void su_settings_update(const scr_model_t* m) {
  g_m = *m; g_have_m = true;
  char b[64];
  for (int k = 0; k < g_nset; k++) {
    set_inst_t* S = &g_set[k];
    seg_set(S->mode, m->summer ? 1 : 0);
    int bs = su_pending(SCR_SET_BOILER, isnan(m->dhw_sp) ? -1 : (int)lroundf(m->dhw_sp * 10));
    if (bs < 0) lv_label_set_text(S->boil, "—"); else { snprintf(b, sizeof b, "%d°", (bs + 5) / 10); lv_label_set_text(S->boil, b); }
    int rc = su_pending(SCR_SET_RECIRC, m->recirc_min);
    if (rc <= 0) lv_label_set_text(S->rec, "—"); else { snprintf(b, sizeof b, "%d", rc); lv_label_set_text(S->rec, b); }
    if (!lv_obj_has_state(S->bright, LV_STATE_PRESSED) && m->brightness >= 10) lv_slider_set_value(S->bright, m->brightness, LV_ANIM_OFF);
    seg_set(S->view, scr_ui_view());
    if (!m->ssid[0]) lv_label_set_text(S->wifi, "не задана");
    else { snprintf(b, sizeof b, "%s · %s", m->ssid, m->wifi ? "есть связь" : "нет связи"); lv_label_set_text(S->wifi, b); }
    lv_obj_set_style_text_color(S->wifi, m->wifi ? lv_color_hex(0x63c08a) : lv_color_hex(0x8e99a8), 0);
    lv_label_set_text(S->note, m->ext ? "" : "Модуль логики старше 7.7: часть данных и уставки зон недоступны (кроме комнаты из примера). Обновите модуль логики в приложении.");
  }
}

// ---------- окно выбора вида ----------
static void pick_close_cb(lv_event_t* e) {
  lv_obj_t* ov = lv_event_get_user_data(e);
  if (lv_event_get_target(e) == ov) lv_obj_add_flag(ov, LV_OBJ_FLAG_HIDDEN);
}
static void pick_cb(lv_event_t* e) {
  int v = (int)(intptr_t)lv_event_get_user_data(e);
  lv_obj_t* ov = lv_obj_get_parent(lv_obj_get_parent(lv_event_get_target(e)));
  lv_obj_add_flag(ov, LV_OBJ_FLAG_HIDDEN);
  scr_ui_on_view(v);
  scr_ui_set_view(v, NULL);
}
lv_obj_t* su_view_picker(lv_obj_t* scr, const scr_theme_t* th) {
  lv_obj_t* ov = lv_obj_create(scr);
  lv_obj_remove_style_all(ov);
  lv_obj_set_size(ov, 480, 480);
  lv_obj_set_pos(ov, 0, 0);
  lv_obj_add_flag(ov, LV_OBJ_FLAG_FLOATING);
  lv_obj_set_style_bg_color(ov, lv_color_black(), 0);
  lv_obj_set_style_bg_opa(ov, LV_OPA_60, 0);
  lv_obj_add_flag(ov, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_add_event_cb(ov, pick_close_cb, LV_EVENT_CLICKED, ov);
  lv_obj_t* box = lv_obj_create(ov);
  lv_obj_set_size(box, 380, 300);
  lv_obj_center(box);
  lv_obj_clear_flag(box, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_set_style_radius(box, 26, 0);
  lv_obj_set_style_bg_color(box, lv_color_hex(0x18202b), 0);
  lv_obj_set_style_border_color(box, lv_color_hex(0x2e3a4b), 0);
  lv_obj_set_style_pad_all(box, 18, 0);
  lv_obj_set_style_pad_row(box, 12, 0);
  lv_obj_set_flex_flow(box, LV_FLEX_FLOW_COLUMN);
  lv_obj_set_flex_align(box, LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
  lv_obj_t* c = su_label(box, &bn_font_20, th->ink, "Оформление экрана");
  (void)c;
  static const char* names[] = {"Пример — как раньше", "Новый — карточки и вкладки", "Продвинутый — анимированная схема"};
  for (int i = 0; i < 3; i++) {
    lv_obj_t* b = lv_btn_create(box);
    lv_obj_set_size(b, 340, 60);
    lv_obj_set_style_radius(b, 16, 0);
    lv_obj_set_style_shadow_width(b, 0, 0);
    lv_obj_set_style_bg_color(b, lv_color_hex(0x263142), 0);
    lv_obj_set_style_bg_color(b, lv_color_hex(0x3a4b63), LV_STATE_PRESSED);
    lv_obj_t* l = su_label(b, &bn_font_16, lv_color_hex(0xeef1f5), names[i]);
    lv_obj_center(l);
    lv_obj_add_event_cb(b, pick_cb, LV_EVENT_CLICKED, (void*)(intptr_t)i);
  }
  lv_obj_add_flag(ov, LV_OBJ_FLAG_HIDDEN);
  return ov;
}
void su_view_picker_show(lv_obj_t* ov) {
  lv_obj_clear_flag(ov, LV_OBJ_FLAG_HIDDEN);
  lv_obj_move_foreground(ov);
  lv_anim_t a; lv_anim_init(&a);
  lv_anim_set_var(&a, ov); lv_anim_set_exec_cb(&a, su_anim_opa);
  lv_anim_set_values(&a, 0, 255); lv_anim_set_time(&a, 220);
  lv_anim_start(&a);
}

// ---------- переключение видов ----------
static int g_view = 0;
static lv_obj_t *g_sample, *g_scr_new, *g_scr_pro, *g_sample_picker;
static scr_model_t g_last;
static bool g_have_last;

static void sample_long_cb(lv_event_t* e) { (void)e; if (g_sample_picker) su_view_picker_show(g_sample_picker); }
void scr_ui_attach_picker(lv_obj_t* sample_screen, lv_obj_t* target) {
  g_sample = sample_screen;
  g_sample_picker = su_view_picker(sample_screen, &SCR_DARK);
  lv_obj_add_flag(target, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_add_event_cb(target, sample_long_cb, LV_EVENT_LONG_PRESSED, NULL);
}

int scr_ui_view(void) { return g_view; }

void scr_ui_set_view(int view, lv_obj_t* sample_screen) {
  if (sample_screen) g_sample = sample_screen;
  if (view < 0 || view > 2) view = 0;
  lv_obj_t* s = NULL;
  if (view == 1) { if (!g_scr_new) g_scr_new = sn_create(); s = g_scr_new; }
  else if (view == 2) { if (!g_scr_pro) g_scr_pro = sp_create(); s = g_scr_pro; }
  else s = g_sample;
  g_view = view;
  if (g_have_last) scr_ui_update(&g_last);
  if (s && lv_scr_act() != s) lv_scr_load_anim(s, LV_SCR_LOAD_ANIM_FADE_ON, 350, 0, false);
}

void scr_ui_update(const scr_model_t* m) {
  g_last = *m; g_have_last = true;
  if (g_view == 1 && g_scr_new) sn_update(m);
  else if (g_view == 2 && g_scr_pro) sp_update(m);
  su_settings_update(m);
}
