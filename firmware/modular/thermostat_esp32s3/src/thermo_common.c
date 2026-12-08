// Термостат: переключение видов и общее окно «Какая это комната?» + «Вид».
#include "thermo_ui.h"
#include <stdio.h>
#include <string.h>
#include "bn_netedit.h"

LV_FONT_DECLARE(bn_font_20)
LV_FONT_DECLARE(bn_font_16)

static int g_style = -1, g_zone_cur = 1;
static lv_obj_t *scr1, *scr2;
static thermo_view_t g_last;
static bool g_have_last;
static char g_ssid[33], g_host[41];
static bool g_conn;
void thermo_ui_set_net(const char* ssid, const char* host, bool connected) {
  strncpy(g_ssid, ssid ? ssid : "", sizeof g_ssid - 1); strncpy(g_host, host ? host : "", sizeof g_host - 1); g_conn = connected;
}

void thermo_ui_init(void) {
  scr1 = t1_create();
  g_style = 0;
  lv_scr_load(scr1);
}

int thermo_ui_style(void) { return g_style; }

void thermo_ui_set_style(int style) {
  style = style == 1 ? 1 : 0;
  if (style == g_style) return;
  lv_obj_t* s;
  if (style == 1) { if (!scr2) scr2 = t2_create(); s = scr2; }
  else { if (!scr1) scr1 = t1_create(); s = scr1; }
  g_style = style;
  if (g_have_last) thermo_ui_update(&g_last);
  lv_scr_load_anim(s, LV_SCR_LOAD_ANIM_FADE_ON, 350, 0, false);
}

void thermo_ui_update(const thermo_view_t* v) {
  g_last = *v; g_have_last = true;
  g_zone_cur = v->zone;
  if (g_style == 1) t2_update(v); else t1_update(v);
}

// ---------- окно выбора зоны и вида ----------
static void close_cb(lv_event_t* e) {
  lv_obj_t* ov = lv_event_get_user_data(e);
  if (lv_event_get_target(e) == ov) lv_obj_add_flag(ov, LV_OBJ_FLAG_HIDDEN);
}
static void zone_cb(lv_event_t* e) {
  int z = (int)(intptr_t)lv_event_get_user_data(e);
  lv_obj_t* ov = lv_obj_get_parent(lv_obj_get_parent(lv_event_get_target(e)));
  lv_obj_add_flag(ov, LV_OBJ_FLAG_HIDDEN);
  if (z >= 1 && z <= 7 && z != g_zone_cur) thermo_ui_on_zone(z);
}
static void style_cb(lv_event_t* e) {
  int s = (int)(intptr_t)lv_event_get_user_data(e);
  lv_obj_t* ov = lv_obj_get_parent(lv_obj_get_parent(lv_event_get_target(e)));
  lv_obj_add_flag(ov, LV_OBJ_FLAG_HIDDEN);
  if (s != g_style) { thermo_ui_on_style(s); thermo_ui_set_style(s); }
}

static void wifi_cb(lv_event_t* e) {
  lv_obj_t* ov = lv_obj_get_parent(lv_obj_get_parent(lv_event_get_target(e)));
  lv_obj_add_flag(ov, LV_OBJ_FLAG_HIDDEN);
  bn_netedit_open(g_ssid, g_host, g_style == 1);
}
static lv_obj_t* pick_btn(lv_obj_t* box, const char* t, int w, bool dark, bool on) {
  lv_obj_t* b = lv_btn_create(box);
  lv_obj_set_size(b, w, 60);
  lv_obj_set_style_radius(b, 16, 0);
  lv_obj_set_style_shadow_width(b, 0, 0);
  lv_color_t bg = dark ? lv_color_hex(on ? 0x3a4a63 : 0x222c3b) : lv_color_hex(on ? 0xe7d3bf : 0xf1ebe3);
  lv_obj_set_style_bg_color(b, bg, 0);
  lv_obj_set_style_bg_color(b, dark ? lv_color_hex(0x4a5d7a) : lv_color_hex(0xe2d6c8), LV_STATE_PRESSED);
  lv_obj_t* l = lv_label_create(b);
  lv_label_set_text(l, t);
  lv_obj_set_style_text_font(l, &bn_font_20, 0);
  lv_obj_set_style_text_color(l, dark ? lv_color_hex(0xe8edf4) : lv_color_hex(0x2b2622), 0);
  lv_obj_center(l);
  return b;
}

static lv_obj_t* cap(lv_obj_t* box, const char* t, bool dark) {
  lv_obj_t* c = lv_label_create(box);
  lv_label_set_text(c, t);
  lv_obj_set_width(c, 380);
  lv_obj_set_style_text_align(c, LV_TEXT_ALIGN_CENTER, 0);
  lv_obj_set_style_text_font(c, &bn_font_16, 0);
  lv_obj_set_style_text_color(c, dark ? lv_color_hex(0x93a1b5) : lv_color_hex(0x857b71), 0);
  return c;
}

lv_obj_t* thermo_picker_create(lv_obj_t* parent, bool dark) {
  lv_obj_t* ov = lv_obj_create(parent);              // затемнение всего экрана: нажатие мимо окна - закрыть
  lv_obj_remove_style_all(ov);
  lv_obj_set_size(ov, 480, 480);
  lv_obj_set_style_bg_color(ov, lv_color_black(), 0);
  lv_obj_set_style_bg_opa(ov, dark ? LV_OPA_60 : LV_OPA_30, 0);
  lv_obj_add_flag(ov, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_add_event_cb(ov, close_cb, LV_EVENT_CLICKED, ov);

  lv_obj_t* box = lv_obj_create(ov);
  lv_obj_set_size(box, 420, 450);
  lv_obj_center(box);
  lv_obj_clear_flag(box, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_set_style_radius(box, 28, 0);
  lv_obj_set_style_bg_color(box, dark ? lv_color_hex(0x161e2a) : lv_color_hex(0xfffdfa), 0);
  lv_obj_set_style_border_color(box, dark ? lv_color_hex(0x2c394c) : lv_color_hex(0xebe4da), 0);
  lv_obj_set_style_border_width(box, 1, 0);
  lv_obj_set_style_pad_all(box, 14, 0);
  lv_obj_set_style_pad_row(box, 10, 0);
  lv_obj_set_style_pad_column(box, 10, 0);
  lv_obj_set_flex_flow(box, LV_FLEX_FLOW_ROW_WRAP);
  lv_obj_set_flex_align(box, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);

  cap(box, "Какая это комната?", dark);
  for (int z = 1; z <= 7; z++) {
    char t[16]; snprintf(t, sizeof t, "Зона %d", z);
    lv_obj_t* b = pick_btn(box, t, 118, dark, false);
    lv_obj_add_event_cb(b, zone_cb, LV_EVENT_CLICKED, (void*)(intptr_t)z);
  }
  cap(box, "Вид термостата", dark);
  lv_obj_t* b0 = pick_btn(box, "Обычный", 180, dark, !dark);
  lv_obj_add_event_cb(b0, style_cb, LV_EVENT_CLICKED, (void*)(intptr_t)0);
  lv_obj_t* b1 = pick_btn(box, "Продвинутый", 180, dark, dark);
  lv_obj_add_event_cb(b1, style_cb, LV_EVENT_CLICKED, (void*)(intptr_t)1);
  lv_obj_t* bw = pick_btn(box, "WiFi…", 370, dark, false);
  lv_obj_set_height(bw, 48);
  lv_obj_add_event_cb(bw, wifi_cb, LV_EVENT_CLICKED, NULL);
  lv_obj_add_flag(ov, LV_OBJ_FLAG_HIDDEN);
  return ov;
}

static void opa_anim(void* o, int32_t v) { lv_obj_set_style_opa((lv_obj_t*)o, (lv_opa_t)v, 0); }

void thermo_picker_show(lv_obj_t* ov) {
  lv_obj_clear_flag(ov, LV_OBJ_FLAG_HIDDEN);
  lv_obj_move_foreground(ov);
  lv_anim_t a; lv_anim_init(&a);
  lv_anim_set_var(&a, ov); lv_anim_set_exec_cb(&a, opa_anim);
  lv_anim_set_values(&a, 0, 255); lv_anim_set_time(&a, 220);
  lv_anim_start(&a);
}
