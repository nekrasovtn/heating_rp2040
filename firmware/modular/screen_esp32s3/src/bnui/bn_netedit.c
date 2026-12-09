// Окно «Сеть WiFi» с экранной клавиатурой (экран схемы; у термостата - своя копия прежнего вида).
// Поля: сеть, пароль (пусто - оставить прежний), адрес Home Assistant. «Сохранить» -> bn_netedit_on_save().
// Оформление - по текущей теме экрана (scr_ui.h).
#include "bn_netedit.h"
#include "scr_ui.h"
#include <string.h>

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

static lv_obj_t* field(lv_obj_t* p, const char* cap, const char* val, bool pass, int y) {
  const scr_theme_t* T = su_t();
  lv_obj_t* l = su_text(p, &bn_f14, C_MUTED, cap);
  lv_obj_set_pos(l, 24, y + 12);
  lv_obj_t* t = lv_textarea_create(p);
  lv_textarea_set_one_line(t, true);
  lv_textarea_set_password_mode(t, pass);
  lv_textarea_set_text(t, val ? val : "");
  if (pass) lv_textarea_set_placeholder_text(t, "оставить прежний");
  lv_obj_set_size(t, 320, 42);
  lv_obj_set_pos(t, 136, y);
  lv_obj_set_style_text_font(t, &bn_f16, 0);
  lv_obj_set_style_text_color(t, T->ink, 0);
  lv_obj_set_style_text_color(t, T->muted, LV_PART_TEXTAREA_PLACEHOLDER);
  lv_obj_set_style_radius(t, 12, 0);
  lv_obj_set_style_bg_color(t, T->fill, 0);
  lv_obj_set_style_bg_opa(t, T->fill_opa + 6, 0);
  lv_obj_set_style_border_width(t, 1, 0);
  lv_obj_set_style_border_color(t, T->ink, 0);
  lv_obj_set_style_border_opa(t, T->dark ? 24 : 30, 0);
  lv_obj_set_style_border_color(t, T->accent, LV_STATE_FOCUSED);
  lv_obj_set_style_border_opa(t, LV_OPA_COVER, LV_STATE_FOCUSED);
  lv_obj_set_style_pad_hor(t, 12, 0);
  lv_obj_set_style_pad_ver(t, 10, 0);
  lv_obj_set_style_bg_color(t, T->accent, LV_PART_CURSOR);
  lv_obj_add_event_cb(t, ta_focus_cb, LV_EVENT_FOCUSED, NULL);
  lv_obj_add_event_cb(t, ta_focus_cb, LV_EVENT_CLICKED, NULL);
  return t;
}

void bn_netedit_open(const char* ssid, const char* host, bool dark) {
  (void)dark;
  if (ov) return;
  const scr_theme_t* T = su_t();
  ov = lv_obj_create(lv_layer_top());
  lv_obj_remove_style_all(ov);
  lv_obj_set_size(ov, 480, 480);
  lv_obj_clear_flag(ov, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_add_flag(ov, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_set_style_bg_color(ov, T->bg, 0);
  lv_obj_set_style_bg_opa(ov, LV_OPA_COVER, 0);
  if (su_bg()) lv_obj_set_style_bg_img_src(ov, su_bg(), 0);
  lv_obj_t* c = su_card(ov, 0, -30, 480, 260);         // верхняя панель (скругление уходит за край)
  lv_obj_set_style_radius(c, 30, 0);
  lv_obj_set_style_bg_opa(c, T->dark ? 236 : 240, 0);
  lv_obj_t* t = su_text(ov, &bn_f20, C_INK, "Сеть WiFi");
  lv_obj_set_pos(t, 24, 22);
  lv_obj_t* b1 = su_btn(ov, 112, 40, cancel_cb, NULL);
  lv_obj_set_pos(b1, 480 - 24 - 112 - 8 - 128, 14);
  lv_obj_center(su_text(b1, &bn_f14, C_INK, "Отмена"));
  lv_obj_t* b2 = su_btn(ov, 128, 40, save_cb, NULL);
  lv_obj_set_style_bg_color(b2, T->accent, 0);
  lv_obj_set_style_bg_opa(b2, LV_OPA_COVER, 0);
  lv_obj_set_pos(b2, 480 - 24 - 128, 14);
  lv_obj_center(su_text(b2, &bn_f14, C_ON_ACCENT, "Сохранить"));
  ta_ssid = field(ov, "Сеть", ssid, false, 70);
  ta_pass = field(ov, "Пароль", "", true, 120);
  ta_host = field(ov, "Адрес HA", host, false, 170);
  kb = lv_keyboard_create(ov);
  lv_obj_set_size(kb, 480, 240);
  lv_obj_align(kb, LV_ALIGN_BOTTOM_MID, 0, 0);
  lv_obj_set_style_bg_opa(kb, 0, 0);
  lv_obj_set_style_border_width(kb, 0, 0);
  lv_obj_set_style_pad_all(kb, 8, 0);
  lv_obj_set_style_pad_gap(kb, 6, 0);
  lv_obj_set_style_bg_color(kb, T->surf, LV_PART_ITEMS);
  lv_obj_set_style_bg_opa(kb, T->dark ? 200 : 230, LV_PART_ITEMS);
  lv_obj_set_style_radius(kb, 10, LV_PART_ITEMS);
  lv_obj_set_style_border_width(kb, 0, LV_PART_ITEMS);
  lv_obj_set_style_shadow_width(kb, 0, LV_PART_ITEMS);
  lv_obj_set_style_text_color(kb, T->ink, LV_PART_ITEMS);
  lv_obj_set_style_text_font(kb, &lv_font_montserrat_18, LV_PART_ITEMS);
  lv_obj_set_style_bg_color(kb, T->fill, LV_PART_ITEMS | LV_STATE_CHECKED);
  lv_obj_set_style_bg_opa(kb, T->dark ? 110 : 60, LV_PART_ITEMS | LV_STATE_CHECKED);
  lv_obj_set_style_bg_color(kb, T->accent, LV_PART_ITEMS | LV_STATE_PRESSED);
  lv_obj_set_style_bg_opa(kb, LV_OPA_COVER, LV_PART_ITEMS | LV_STATE_PRESSED);
  lv_keyboard_set_textarea(kb, ta_ssid);
  lv_obj_add_event_cb(kb, kb_cb, LV_EVENT_ALL, NULL);
  lv_obj_add_state(ta_ssid, LV_STATE_FOCUSED);
}
