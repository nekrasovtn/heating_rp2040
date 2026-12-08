// Интерфейс термостата комнаты: мягкий светлый фон, крупная температура воздуха, кольцо уставки,
// кнопки «−» / «+», состояние зоны. Долгое нажатие на название - выбор зоны (1..7).
#include "thermo_ui.h"
#include "lvgl.h"
#include <math.h>
#include <stdio.h>
#include <string.h>

LV_FONT_DECLARE(bn_font_20)
LV_FONT_DECLARE(bn_font_28)
LV_FONT_DECLARE(bn_font_44)
LV_FONT_DECLARE(bn_font_big)

#define SP_MIN   10.0f
#define SP_MAX   30.0f
#define SP_STEP  0.5f
#define C_INK    lv_color_hex(0x2b2622)
#define C_MUTED  lv_color_hex(0x857b71)
#define C_CARD   lv_color_hex(0xfffdfa)
#define C_LINE   lv_color_hex(0xebe4da)
#define C_ACCENT lv_color_hex(0xc9834f)
#define C_COOL   lv_color_hex(0x7c93a8)

static lv_obj_t *scr, *lb_name, *lb_time, *arc, *lb_air, *lb_air_cap, *lb_sp, *pill, *lb_pill, *lb_info, *btn_minus, *btn_plus;
static lv_obj_t *zone_box;
static float g_sp = NAN, g_local = NAN;
static uint32_t g_edit_ms = 0;
static lv_timer_t* commit_timer;
static int g_zone = 1;

static void fmt_t(char* b, size_t n, float t, const char* suffix) {
  if (isnan(t)) { snprintf(b, n, "—%s", suffix); return; }
  int t10 = (int)lroundf(t * 10.0f);
  snprintf(b, n, "%s%d,%d%s", t10 < 0 ? "−" : "", abs(t10) / 10, abs(t10) % 10, suffix);
}

static void show_sp(float sp, bool editing) {
  char b[24];
  if (isnan(sp)) { lv_label_set_text(lb_sp, "уставка —"); return; }
  char t[16]; fmt_t(t, sizeof t, sp, "°");
  snprintf(b, sizeof b, editing ? "→ %s" : "уставка %s", t);
  lv_label_set_text(lb_sp, b);
  lv_obj_set_style_text_color(lb_sp, editing ? C_ACCENT : C_MUTED, 0);
  lv_arc_set_value(arc, (int)lroundf((sp - SP_MIN) * 2));
}

static void commit_cb(lv_timer_t* t) {
  (void)t;
  if (isnan(g_local)) return;
  if (lv_tick_elaps(g_edit_ms) < 1800) return;
  thermo_ui_on_setpoint(g_local);
  g_sp = g_local; g_local = NAN;
  show_sp(g_sp, false);
}

static void step_cb(lv_event_t* e) {
  float d = (float)(intptr_t)lv_event_get_user_data(e) * SP_STEP;
  float base = !isnan(g_local) ? g_local : (!isnan(g_sp) ? g_sp : 21.0f);
  float v = base + d;
  if (v < SP_MIN) v = SP_MIN;
  if (v > SP_MAX) v = SP_MAX;
  g_local = v; g_edit_ms = lv_tick_get();
  show_sp(v, true);
}

static void arc_cb(lv_event_t* e) {
  (void)e;
  g_local = SP_MIN + lv_arc_get_value(arc) / 2.0f; g_edit_ms = lv_tick_get();
  show_sp(g_local, true);
}

static void zone_pick_cb(lv_event_t* e) {
  int z = (int)(intptr_t)lv_event_get_user_data(e);
  lv_obj_add_flag(zone_box, LV_OBJ_FLAG_HIDDEN);
  if (z >= 1 && z <= 7 && z != g_zone) thermo_ui_on_zone(z);
}

static void name_long_cb(lv_event_t* e) { (void)e; lv_obj_clear_flag(zone_box, LV_OBJ_FLAG_HIDDEN); lv_obj_move_foreground(zone_box); }

static lv_obj_t* round_btn(lv_obj_t* parent, const char* txt, int dx, intptr_t dir) {
  lv_obj_t* b = lv_btn_create(parent);
  lv_obj_set_size(b, 84, 84);
  lv_obj_align(b, dx < 0 ? LV_ALIGN_BOTTOM_LEFT : LV_ALIGN_BOTTOM_RIGHT, dx < 0 ? 28 : -28, -28);
  lv_obj_set_style_radius(b, LV_RADIUS_CIRCLE, 0);
  lv_obj_set_style_bg_color(b, C_CARD, 0);
  lv_obj_set_style_bg_color(b, C_LINE, LV_STATE_PRESSED);
  lv_obj_set_style_shadow_width(b, 18, 0);
  lv_obj_set_style_shadow_opa(b, LV_OPA_10, 0);
  lv_obj_set_style_shadow_ofs_y(b, 4, 0);
  lv_obj_set_style_border_width(b, 1, 0);
  lv_obj_set_style_border_color(b, C_LINE, 0);
  lv_obj_t* l = lv_label_create(b);
  lv_label_set_text(l, txt);
  lv_obj_set_style_text_font(l, &bn_font_44, 0);
  lv_obj_set_style_text_color(l, C_INK, 0);
  lv_obj_center(l);
  lv_obj_add_event_cb(b, step_cb, LV_EVENT_CLICKED, (void*)dir);
  return b;
}

void thermo_ui_init(void) {
  scr = lv_obj_create(NULL);
  lv_obj_clear_flag(scr, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_set_style_bg_color(scr, lv_color_hex(0xf6efe6), 0);          // мягкий тёплый градиент
  lv_obj_set_style_bg_grad_color(scr, lv_color_hex(0xe6e4f0), 0);
  lv_obj_set_style_bg_grad_dir(scr, LV_GRAD_DIR_VER, 0);

  lb_name = lv_label_create(scr);
  lv_obj_set_style_text_font(lb_name, &bn_font_28, 0);
  lv_obj_set_style_text_color(lb_name, C_INK, 0);
  lv_obj_align(lb_name, LV_ALIGN_TOP_LEFT, 28, 24);
  lv_obj_add_flag(lb_name, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_add_event_cb(lb_name, name_long_cb, LV_EVENT_LONG_PRESSED, NULL);

  lb_time = lv_label_create(scr);
  lv_obj_set_style_text_font(lb_time, &bn_font_20, 0);
  lv_obj_set_style_text_color(lb_time, C_MUTED, 0);
  lv_obj_align(lb_time, LV_ALIGN_TOP_RIGHT, -28, 30);

  arc = lv_arc_create(scr);
  lv_obj_set_size(arc, 300, 300);
  lv_obj_align(arc, LV_ALIGN_CENTER, 0, -22);
  lv_arc_set_rotation(arc, 135);
  lv_arc_set_bg_angles(arc, 0, 270);
  lv_arc_set_range(arc, 0, (int)((SP_MAX - SP_MIN) * 2));
  lv_obj_set_style_arc_width(arc, 14, LV_PART_MAIN);
  lv_obj_set_style_arc_color(arc, C_LINE, LV_PART_MAIN);
  lv_obj_set_style_arc_width(arc, 14, LV_PART_INDICATOR);
  lv_obj_set_style_arc_color(arc, C_ACCENT, LV_PART_INDICATOR);
  lv_obj_set_style_arc_rounded(arc, true, LV_PART_INDICATOR);
  lv_obj_set_style_bg_color(arc, C_CARD, LV_PART_KNOB);
  lv_obj_set_style_pad_all(arc, 6, LV_PART_KNOB);
  lv_obj_set_style_shadow_width(arc, 10, LV_PART_KNOB);
  lv_obj_set_style_shadow_opa(arc, LV_OPA_20, LV_PART_KNOB);
  lv_obj_add_event_cb(arc, arc_cb, LV_EVENT_VALUE_CHANGED, NULL);

  lb_air_cap = lv_label_create(scr);
  lv_label_set_text(lb_air_cap, "в комнате");
  lv_obj_set_style_text_font(lb_air_cap, &bn_font_20, 0);
  lv_obj_set_style_text_color(lb_air_cap, C_MUTED, 0);
  lv_obj_align(lb_air_cap, LV_ALIGN_CENTER, 0, -100);

  lb_air = lv_label_create(scr);
  lv_obj_set_style_text_font(lb_air, &bn_font_big, 0);
  lv_obj_set_style_text_color(lb_air, C_INK, 0);
  lv_obj_align(lb_air, LV_ALIGN_CENTER, 0, -28);

  lb_sp = lv_label_create(scr);
  lv_obj_set_style_text_font(lb_sp, &bn_font_28, 0);
  lv_obj_set_style_text_color(lb_sp, C_MUTED, 0);
  lv_obj_align(lb_sp, LV_ALIGN_CENTER, 0, 44);

  pill = lv_obj_create(scr);
  lv_obj_clear_flag(pill, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_set_size(pill, LV_SIZE_CONTENT, 40);
  lv_obj_set_style_radius(pill, 20, 0);
  lv_obj_set_style_border_width(pill, 0, 0);
  lv_obj_set_style_pad_hor(pill, 18, 0);
  lv_obj_set_style_pad_ver(pill, 0, 0);
  lv_obj_align(pill, LV_ALIGN_BOTTOM_MID, 0, -74);
  lb_pill = lv_label_create(pill);
  lv_obj_set_style_text_font(lb_pill, &bn_font_20, 0);
  lv_obj_center(lb_pill);

  btn_minus = round_btn(scr, "−", -150, -1);
  btn_plus = round_btn(scr, "+", 150, 1);

  lb_info = lv_label_create(scr);
  lv_obj_set_style_text_font(lb_info, &bn_font_20, 0);
  lv_obj_set_style_text_color(lb_info, C_MUTED, 0);
  lv_obj_align(lb_info, LV_ALIGN_BOTTOM_MID, 0, -36);

  // выбор зоны (долгое нажатие на название)
  zone_box = lv_obj_create(scr);
  lv_obj_set_size(zone_box, 380, 380);
  lv_obj_center(zone_box);
  lv_obj_set_style_radius(zone_box, 24, 0);
  lv_obj_set_style_bg_color(zone_box, C_CARD, 0);
  lv_obj_set_style_border_color(zone_box, C_LINE, 0);
  lv_obj_set_style_shadow_width(zone_box, 30, 0);
  lv_obj_set_style_shadow_opa(zone_box, LV_OPA_20, 0);
  lv_obj_set_flex_flow(zone_box, LV_FLEX_FLOW_ROW_WRAP);
  lv_obj_set_flex_align(zone_box, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
  lv_obj_t* cap = lv_label_create(zone_box);
  lv_label_set_text(cap, "Какая это комната?");
  lv_obj_set_width(cap, 340);
  lv_obj_set_style_text_align(cap, LV_TEXT_ALIGN_CENTER, 0);
  lv_obj_set_style_text_font(cap, &bn_font_20, 0);
  lv_obj_set_style_text_color(cap, C_MUTED, 0);
  for (int z = 1; z <= 7; z++) {
    lv_obj_t* b = lv_btn_create(zone_box);
    lv_obj_set_size(b, 96, 72);
    lv_obj_set_style_radius(b, 16, 0);
    lv_obj_set_style_bg_color(b, lv_color_hex(0xf1ebe3), 0);
    lv_obj_set_style_shadow_width(b, 0, 0);
    lv_obj_t* l = lv_label_create(b);
    char t[16]; snprintf(t, sizeof t, "Зона %d", z);
    lv_label_set_text(l, t);
    lv_obj_set_style_text_font(l, &bn_font_20, 0);
    lv_obj_set_style_text_color(l, C_INK, 0);
    lv_obj_center(l);
    lv_obj_add_event_cb(b, zone_pick_cb, LV_EVENT_CLICKED, (void*)(intptr_t)z);
  }
  lv_obj_add_flag(zone_box, LV_OBJ_FLAG_HIDDEN);

  commit_timer = lv_timer_create(commit_cb, 300, NULL);
  lv_scr_load(scr);
}

void thermo_ui_update(const thermo_view_t* v) {
  char b[64];
  g_zone = v->zone;
  lv_label_set_text(lb_name, v->name[0] ? v->name : "Комната");
  if (v->minute >= 0) { snprintf(b, sizeof b, "%02d:%02d", v->minute / 60, v->minute % 60); lv_label_set_text(lb_time, b); }
  else lv_label_set_text(lb_time, "");
  fmt_t(b, sizeof b, !isnan(v->air) ? v->air : v->floor_t, "°");
  lv_label_set_text(lb_air, b);
  lv_label_set_text(lb_air_cap, !isnan(v->air) ? "в комнате" : (!isnan(v->floor_t) ? "пол" : "нет датчика"));
  // уставку с логики показываем, только если пользователь сейчас её не меняет
  if (isnan(g_local)) { if (!isnan(v->setpoint)) g_sp = v->setpoint; show_sp(g_sp, false); }

  const char* st; lv_color_t bg, fg;
  if (!v->link)          { st = "нет связи с котельной"; bg = lv_color_hex(0xf3dcd4); fg = lv_color_hex(0x9a4a3a); }
  else if (v->inactive)  { st = "зона выключена";        bg = lv_color_hex(0xece7e0); fg = C_MUTED; }
  else if (v->summer)    { st = "лето — отопление выкл."; bg = lv_color_hex(0xece7e0); fg = C_MUTED; }
  else if (v->heating)   { st = "греет";                  bg = lv_color_hex(0xf6dcc4); fg = lv_color_hex(0x9b5a2c); }
  else                   { st = "тепло, не греет";        bg = lv_color_hex(0xdfe7ee); fg = C_COOL; }
  lv_label_set_text(lb_pill, st);
  lv_obj_set_style_bg_color(pill, bg, 0);
  lv_obj_set_style_text_color(lb_pill, fg, 0);
  lv_obj_set_style_arc_color(arc, (v->heating && v->link) ? C_ACCENT : C_COOL, LV_PART_INDICATOR);

  char o[16], f[16];
  fmt_t(o, sizeof o, v->outdoor, "°"); fmt_t(f, sizeof f, v->floor_t, "°");
  if (!isnan(v->air) && !isnan(v->floor_t)) snprintf(b, sizeof b, "улица %s   ·   пол %s", o, f);
  else snprintf(b, sizeof b, "улица %s", o);
  lv_label_set_text(lb_info, b);
}
