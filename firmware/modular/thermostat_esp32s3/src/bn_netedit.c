// Окно «Сеть WiFi» с экранной клавиатурой (общее для экрана схемы и термостата, тот же файл в обоих).
// Поля: сеть, пароль (пусто - оставить прежний), адрес Home Assistant. «Сохранить» -> bn_netedit_on_save().
#include "bn_netedit.h"
#include <string.h>

LV_FONT_DECLARE(bn_font_16)
LV_FONT_DECLARE(bn_font_20)

static lv_obj_t *ov, *ta_ssid, *ta_pass, *ta_host, *kb;

static void ta_focus_cb(lv_event_t* e) { lv_keyboard_set_textarea(kb, lv_event_get_target(e)); }
static void close(void) { if (ov) { lv_obj_del_async(ov); ov = NULL; } }
static void cancel_cb(lv_event_t* e) { (void)e; close(); }
static void save_cb(lv_event_t* e) {
  (void)e;
  const char* s = lv_textarea_get_text(ta_ssid);
  if (!s[0]) return;
  bn_netedit_on_save(s, lv_textarea_get_text(ta_pass), lv_textarea_get_text(ta_host));
  close();
}
static void kb_cb(lv_event_t* e) {
  lv_event_code_t c = lv_event_get_code(e);
  if (c == LV_EVENT_READY) save_cb(e);
  else if (c == LV_EVENT_CANCEL) close();
}

static lv_obj_t* field(lv_obj_t* p, const char* cap, const char* val, bool pass, int y, bool dark) {
  lv_obj_t* l = lv_label_create(p);
  lv_label_set_text(l, cap);
  lv_obj_set_style_text_font(l, &bn_font_16, 0);
  lv_obj_set_style_text_color(l, dark ? lv_color_hex(0x93a1b5) : lv_color_hex(0x6b625a), 0);
  lv_obj_set_pos(l, 16, y);
  lv_obj_t* t = lv_textarea_create(p);
  lv_textarea_set_one_line(t, true);
  lv_textarea_set_password_mode(t, pass);
  lv_textarea_set_text(t, val ? val : "");
  if (pass) lv_textarea_set_placeholder_text(t, "оставить прежний");
  lv_obj_set_size(t, 280, 40);
  lv_obj_set_pos(t, 176, y - 8);
  lv_obj_set_style_text_font(t, &bn_font_16, 0);
  lv_obj_set_style_bg_color(t, dark ? lv_color_hex(0x222c3b) : lv_color_hex(0xf3eee8), 0);
  lv_obj_set_style_text_color(t, dark ? lv_color_hex(0xeef1f5) : lv_color_hex(0x2b2622), 0);
  lv_obj_set_style_border_color(t, dark ? lv_color_hex(0x3a4a63) : lv_color_hex(0xe2d6c8), 0);
  lv_obj_add_event_cb(t, ta_focus_cb, LV_EVENT_FOCUSED, NULL);
  lv_obj_add_event_cb(t, ta_focus_cb, LV_EVENT_CLICKED, NULL);
  return t;
}
static lv_obj_t* btn(lv_obj_t* p, const char* t, int x, lv_event_cb_t cb, bool main, bool dark) {
  lv_obj_t* b = lv_btn_create(p);
  lv_obj_set_size(b, 140, 40);
  lv_obj_set_pos(b, x, 6);
  lv_obj_set_style_radius(b, 20, 0);
  lv_obj_set_style_shadow_width(b, 0, 0);
  lv_obj_set_style_bg_color(b, main ? lv_color_hex(0x5f8fd1) : (dark ? lv_color_hex(0x2a3546) : lv_color_hex(0xe9e2d9)), 0);
  lv_obj_t* l = lv_label_create(b);
  lv_label_set_text(l, t);
  lv_obj_set_style_text_font(l, &bn_font_16, 0);
  lv_obj_set_style_text_color(l, main || dark ? lv_color_white() : lv_color_hex(0x2b2622), 0);
  lv_obj_center(l);
  lv_obj_add_event_cb(b, cb, LV_EVENT_CLICKED, NULL);
  return b;
}

void bn_netedit_open(const char* ssid, const char* host, bool dark) {
  if (ov) return;
  ov = lv_obj_create(lv_layer_top());
  lv_obj_remove_style_all(ov);
  lv_obj_set_size(ov, 480, 480);
  lv_obj_clear_flag(ov, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_add_flag(ov, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_set_style_bg_color(ov, dark ? lv_color_hex(0x111822) : lv_color_hex(0xfbf8f4), 0);
  lv_obj_set_style_bg_opa(ov, LV_OPA_COVER, 0);
  lv_obj_t* t = lv_label_create(ov);
  lv_label_set_text(t, "Сеть WiFi");
  lv_obj_set_style_text_font(t, &bn_font_20, 0);
  lv_obj_set_style_text_color(t, dark ? lv_color_hex(0xeef1f5) : lv_color_hex(0x2b2622), 0);
  lv_obj_set_pos(t, 16, 16);
  btn(ov, "Отмена", 168, cancel_cb, false, dark);
  btn(ov, "Сохранить", 324, save_cb, true, dark);
  ta_ssid = field(ov, "Сеть", ssid, false, 70, dark);
  ta_pass = field(ov, "Пароль", "", true, 120, dark);
  ta_host = field(ov, "Адрес HA", host, false, 170, dark);
  kb = lv_keyboard_create(ov);
  lv_obj_set_size(kb, 480, 250);
  lv_obj_align(kb, LV_ALIGN_BOTTOM_MID, 0, 0);
  lv_keyboard_set_textarea(kb, ta_ssid);
  lv_obj_add_event_cb(kb, kb_cb, LV_EVENT_ALL, NULL);
  lv_obj_add_state(ta_ssid, LV_STATE_FOCUSED);
}
