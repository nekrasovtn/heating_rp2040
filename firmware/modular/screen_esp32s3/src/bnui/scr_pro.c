// Экран схемы, вид «Продвинутый»: схема котельной поверх фона из примера, «стеклянные»
// полупрозрачные элементы, бегущий поток в трубах (котёл → смеситель → коллектор → зоны,
// котёл → бойлер, рециркуляция), вращающийся насос, уровень нагрева бойлера, мерцание пламени,
// «дыхание» греющих зон. Нажатие на зону - окно уставки; шестерёнка - настройки снизу вверх.
#include "scr_ui.h"
#include <math.h>
#include <stdio.h>
#include <string.h>

LV_IMG_DECLARE(ui_img_fon3_png)
#define TH (&SCR_GLASS)

typedef struct { lv_obj_t* line; lv_obj_t* dot[3]; lv_point_t p[2]; bool on; } flow_t;
static flow_t F_kot_mix, F_mix_man, F_man, F_kot_dhw, F_rec;
static lv_obj_t *scr, *lb_time, *lb_out, *ic_out, *dot_bus, *dot_wifi, *sheet, *pop, *pop_box, *pop_name, *pop_air, *pop_sp, *pop_sub;
static lv_obj_t *kot, *kot_ic, *kot_t, *kot_s, *tank, *tank_fill, *tank_t, *tank_s, *mix_spin, *mix_t, *rec_node, *rec_s;
typedef struct { lv_obj_t *box, *bar, *name, *air, *stub; bool heat; } chip_t;
static chip_t chip[SCR_ZONES];
static lv_obj_t *ph_v[3], *ph_bar[3], *ph_a[3], *lb_vent, *lb_pwr;
static bool g_flame, g_spin;
static int g_pop_zone = -1, g_tank_h = -1;
static scr_model_t M;

// ---------- поток: точки бегут по отрезку ----------
static void flow_exec(void* o, int32_t v) {
  flow_t* f = (flow_t*)lv_obj_get_user_data((lv_obj_t*)o);
  lv_coord_t x = f->p[0].x + (f->p[1].x - f->p[0].x) * v / 1000 - 4;
  lv_coord_t y = f->p[0].y + (f->p[1].y - f->p[0].y) * v / 1000 - 4;
  lv_obj_set_pos((lv_obj_t*)o, x, y);
}
static void flow_make(flow_t* f, int x0, int y0, int x1, int y1) {
  f->p[0].x = x0; f->p[0].y = y0; f->p[1].x = x1; f->p[1].y = y1;
  f->line = lv_line_create(scr);
  lv_line_set_points(f->line, f->p, 2);
  lv_obj_set_style_line_width(f->line, 6, 0);
  lv_obj_set_style_line_rounded(f->line, true, 0);
  lv_obj_set_style_line_color(f->line, lv_color_white(), 0);
  lv_obj_set_style_line_opa(f->line, 40, 0);
  for (int i = 0; i < 3; i++) {
    f->dot[i] = su_dot(scr, 8, TH->heat);
    lv_obj_set_user_data(f->dot[i], f);
    lv_obj_add_flag(f->dot[i], LV_OBJ_FLAG_HIDDEN);
  }
}
static void flow_set(flow_t* f, bool on, lv_color_t c) {
  lv_obj_set_style_line_color(f->line, on ? c : lv_color_white(), 0);
  lv_obj_set_style_line_opa(f->line, on ? 150 : 40, 0);
  for (int i = 0; i < 3; i++) lv_obj_set_style_bg_color(f->dot[i], c, 0);
  if (on == f->on) return;
  f->on = on;
  int len = abs(f->p[1].x - f->p[0].x) + abs(f->p[1].y - f->p[0].y);
  int ms = len * 14 + 400;                                   // одинаковая «скорость воды»
  for (int i = 0; i < 3; i++) {
    lv_anim_del(f->dot[i], flow_exec);
    if (!on) { lv_obj_add_flag(f->dot[i], LV_OBJ_FLAG_HIDDEN); continue; }
    lv_obj_clear_flag(f->dot[i], LV_OBJ_FLAG_HIDDEN);
    lv_anim_t a; lv_anim_init(&a);
    lv_anim_set_var(&a, f->dot[i]); lv_anim_set_exec_cb(&a, flow_exec);
    lv_anim_set_values(&a, 0, 1000); lv_anim_set_time(&a, ms);
    lv_anim_set_delay(&a, i * ms / 3); lv_anim_set_repeat_count(&a, LV_ANIM_REPEAT_INFINITE);
    lv_anim_start(&a);
  }
}

// ---------- мелочи ----------
static lv_obj_t* glass(lv_obj_t* p, int x, int y, int w, int h, int r) {
  lv_obj_t* o = su_card(p, TH, x, y, w, h);
  lv_obj_set_style_radius(o, r, 0);
  lv_obj_set_style_pad_all(o, 0, 0);
  return o;
}
static lv_obj_t* at(lv_obj_t* p, const lv_font_t* f, lv_color_t c, int x, int y, const char* t) {
  lv_obj_t* l = su_label(p, f, c, t); lv_obj_set_pos(l, x, y); return l;
}
static void center_x(lv_obj_t* l, int cx, int y) { lv_obj_update_layout(l); lv_obj_set_pos(l, cx - lv_obj_get_width(l) / 2, y); }
static void anim_h(void* o, int32_t v) { lv_obj_set_height((lv_obj_t*)o, v); lv_obj_align((lv_obj_t*)o, LV_ALIGN_BOTTOM_MID, 0, -4); }
static void anim_bar_opa(void* o, int32_t v) { lv_obj_set_style_bg_opa((lv_obj_t*)o, (lv_opa_t)v, 0); }
static void anim_y(void* o, int32_t v) { lv_obj_set_y((lv_obj_t*)o, v); }
static void anim_zoom(void* o, int32_t v) { lv_obj_set_style_transform_zoom((lv_obj_t*)o, (int16_t)v, 0); }

// ---------- окно уставки зоны ----------
static void pop_show_val(void) {
  char t[16];
  int z = g_pop_zone;
  if (z < 0) return;
  int pv = su_pending(SCR_SET_ZONE1 + z, -1);
  su_fmt_t(t, sizeof t, pv >= 0 ? pv / 10.0f : M.z[z].sp, "°");
  lv_label_set_text(pop_sp, t);
  lv_obj_set_style_text_color(pop_sp, pv >= 0 ? TH->heat : TH->ink, 0);
}
static void pop_step_cb(lv_event_t* e) {
  int d = (int)(intptr_t)lv_event_get_user_data(e);
  int z = g_pop_zone;
  if (z < 0 || !M.z[z].sp_edit) return;
  int cur = su_pending(SCR_SET_ZONE1 + z, !isnan(M.z[z].sp) ? (int)lroundf(M.z[z].sp * 10) : 210);
  int v = cur + d * 5;
  if (v < 50) v = 50;
  if (v > 350) v = 350;
  su_change(SCR_SET_ZONE1 + z, v);
  pop_show_val();
}
static void pop_close_cb(lv_event_t* e) {
  if (lv_event_get_target(e) == pop) { lv_obj_add_flag(pop, LV_OBJ_FLAG_HIDDEN); g_pop_zone = -1; }
}
static void pop_fill(void) {
  char b[64], t[16];
  int z = g_pop_zone;
  lv_label_set_text(pop_name, M.z[z].name);
  su_fmt_t(t, sizeof t, !isnan(M.z[z].air) ? M.z[z].air : M.z[z].floor_t, "°");
  lv_label_set_text(pop_air, t);
  if (!isnan(M.z[z].floor_t) && !isnan(M.z[z].air)) { su_fmt_t(t, sizeof t, M.z[z].floor_t, "°"); snprintf(b, sizeof b, "%s · пол %s", M.z[z].valve ? "греет" : "не греет", t); }
  else snprintf(b, sizeof b, "%s", M.z[z].valve ? "греет" : "не греет");
  if (!M.z[z].sp_edit) strncat(b, " · уставка - в приложении", sizeof b - strlen(b) - 1);
  lv_label_set_text(pop_sub, b);
  pop_show_val();
}
static void chip_cb(lv_event_t* e) {
  g_pop_zone = (int)(intptr_t)lv_event_get_user_data(e);
  pop_fill();
  lv_obj_clear_flag(pop, LV_OBJ_FLAG_HIDDEN);
  lv_obj_move_foreground(pop);
  lv_anim_t a; lv_anim_init(&a);
  lv_anim_set_var(&a, pop); lv_anim_set_exec_cb(&a, su_anim_opa);
  lv_anim_set_values(&a, 0, 255); lv_anim_set_time(&a, 200); lv_anim_start(&a);
  lv_anim_t z; lv_anim_init(&z);
  lv_anim_set_var(&z, pop_box); lv_anim_set_exec_cb(&z, anim_zoom);
  lv_anim_set_values(&z, 215, 256); lv_anim_set_time(&z, 240); lv_anim_set_path_cb(&z, lv_anim_path_overshoot);
  lv_anim_start(&z);
}

// ---------- настройки (шторка снизу) ----------
static void sheet_open(bool open) {
  if (open) { lv_obj_clear_flag(sheet, LV_OBJ_FLAG_HIDDEN); lv_obj_move_foreground(sheet); }
  lv_anim_t a; lv_anim_init(&a);
  lv_anim_set_var(&a, sheet); lv_anim_set_exec_cb(&a, anim_y);
  lv_anim_set_values(&a, open ? 480 : 64, open ? 64 : 480); lv_anim_set_time(&a, 300);
  lv_anim_set_path_cb(&a, open ? lv_anim_path_ease_out : lv_anim_path_ease_in);
  if (!open) lv_anim_set_deleted_cb(&a, NULL);
  lv_anim_start(&a);
}
static void gear_cb(lv_event_t* e) { (void)e; sheet_open(true); }
static void sheet_close_cb(lv_event_t* e) { (void)e; sheet_open(false); }

lv_obj_t* sp_create(void) {
  scr = lv_obj_create(NULL);
  lv_obj_clear_flag(scr, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_set_style_bg_color(scr, TH->bg1, 0);
  lv_obj_t* bg = lv_img_create(scr);
  lv_img_set_src(bg, &ui_img_fon3_png);
  lv_obj_set_pos(bg, 0, 0);

  // верхняя панель
  lv_obj_t* top = glass(scr, 10, 10, 460, 52, 26);
  lb_time = at(top, &bn_font_28, TH->ink, 18, 7, "--:--");
  ic_out = su_icon(top, &bn_ic_thermo, TH->cool); lv_obj_set_pos(ic_out, 112, 14);
  lb_out = at(top, &bn_font_20, TH->ink, 138, 13, "—");
  dot_bus = su_dot(top, 10, TH->ok); lv_obj_set_pos(dot_bus, 270, 21);
  at(top, &bn_font_14, TH->muted, 284, 16, "шина");
  dot_wifi = su_dot(top, 10, TH->ok); lv_obj_set_pos(dot_wifi, 336, 21);
  at(top, &bn_font_14, TH->muted, 350, 16, "Wi-Fi");
  lv_obj_t* gear = lv_btn_create(top);
  lv_obj_remove_style_all(gear);
  lv_obj_set_size(gear, 44, 44); lv_obj_set_pos(gear, 410, 4);
  lv_obj_set_style_radius(gear, 22, 0);
  lv_obj_set_style_bg_color(gear, lv_color_white(), LV_STATE_PRESSED);
  lv_obj_set_style_bg_opa(gear, 40, LV_STATE_PRESSED);
  lv_obj_t* gi = su_icon(gear, &bn_ic_gear, TH->ink); lv_obj_center(gi);
  lv_obj_add_event_cb(gear, gear_cb, LV_EVENT_CLICKED, NULL);

  // трубы (под узлами)
  flow_make(&F_kot_mix, 128, 136, 204, 136);
  flow_make(&F_mix_man, 276, 136, 300, 136);
  flow_make(&F_man, 300, 96, 300, 372);
  flow_make(&F_kot_dhw, 76, 190, 76, 250);
  flow_make(&F_rec, 124, 330, 206, 330);

  // котёл
  kot = glass(scr, 24, 84, 104, 104, 52);
  kot_ic = su_icon(kot, &bn_icl_flame, TH->heat); lv_obj_align(kot_ic, LV_ALIGN_TOP_MID, 0, 12);
  kot_t = su_label(kot, &bn_font_20, TH->ink, "—"); lv_obj_align(kot_t, LV_ALIGN_BOTTOM_MID, 0, -14);
  kot_s = at(scr, &bn_font_14, TH->muted, 134, 146, "котёл");
  // бойлер: бак с уровнем нагрева
  tank = glass(scr, 28, 250, 96, 130, 22);
  tank_fill = lv_obj_create(tank);
  lv_obj_remove_style_all(tank_fill);
  lv_obj_clear_flag(tank_fill, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_set_size(tank_fill, 88, 0);
  lv_obj_align(tank_fill, LV_ALIGN_BOTTOM_MID, 0, -4);
  lv_obj_set_style_radius(tank_fill, 18, 0);
  lv_obj_set_style_bg_color(tank_fill, TH->heat, 0);
  lv_obj_set_style_bg_grad_color(tank_fill, lv_color_hex(0xb3473a), 0);
  lv_obj_set_style_bg_grad_dir(tank_fill, LV_GRAD_DIR_VER, 0);
  lv_obj_set_style_bg_opa(tank_fill, 150, 0);
  tank_t = su_label(tank, &bn_font_28, TH->ink, "—"); lv_obj_align(tank_t, LV_ALIGN_CENTER, 0, -10);
  tank_s = su_label(tank, &bn_font_14, TH->ink, ""); lv_obj_align(tank_s, LV_ALIGN_CENTER, 0, 20);
  at(scr, &bn_font_14, TH->muted, 40, 386, "бойлер ГВС");
  // рециркуляция: краны дома
  rec_node = glass(scr, 206, 310, 40, 40, 20);
  lv_obj_t* ri = su_icon(rec_node, &bn_ic_drop, TH->cool); lv_obj_center(ri);
  rec_s = at(scr, &bn_font_14, TH->muted, 176, 356, "рециркуляция");
  // смеситель: насос
  lv_obj_t* mix = glass(scr, 204, 100, 72, 72, 36);
  mix_spin = lv_spinner_create(scr, 1400, 70);
  lv_obj_set_size(mix_spin, 80, 80); lv_obj_set_pos(mix_spin, 200, 96);
  lv_obj_set_style_arc_width(mix_spin, 4, LV_PART_MAIN);
  lv_obj_set_style_arc_opa(mix_spin, 0, LV_PART_MAIN);
  lv_obj_set_style_arc_width(mix_spin, 4, LV_PART_INDICATOR);
  lv_obj_set_style_arc_color(mix_spin, TH->heat, LV_PART_INDICATOR);
  lv_obj_clear_flag(mix_spin, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_add_flag(mix_spin, LV_OBJ_FLAG_HIDDEN);
  lv_obj_t* mi = su_icon(mix, &bn_icl_pump, TH->ink); lv_obj_center(mi);
  mix_t = at(scr, &bn_font_14, TH->muted, 196, 180, "");

  // зоны справа (от коллектора)
  for (int i = 0; i < SCR_ZONES; i++) {
    chip_t* c = &chip[i];
    int y = 76 + i * 46;
    static lv_point_t st[SCR_ZONES][2];
    st[i][0].x = 300; st[i][0].y = y + 20; st[i][1].x = 312; st[i][1].y = y + 20;
    c->stub = lv_line_create(scr);
    lv_line_set_points(c->stub, st[i], 2);
    lv_obj_set_style_line_width(c->stub, 4, 0);
    lv_obj_set_style_line_color(c->stub, lv_color_white(), 0);
    lv_obj_set_style_line_opa(c->stub, 40, 0);
    c->box = glass(scr, 308, y, 164, 40, 20);
    lv_obj_add_flag(c->box, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_set_style_bg_opa(c->box, 60, LV_STATE_PRESSED);
    lv_obj_add_event_cb(c->box, chip_cb, LV_EVENT_CLICKED, (void*)(intptr_t)i);
    c->bar = lv_obj_create(c->box);
    lv_obj_remove_style_all(c->bar);
    lv_obj_clear_flag(c->bar, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_set_size(c->bar, 4, 22); lv_obj_set_pos(c->bar, 10, 9);
    lv_obj_set_style_radius(c->bar, 2, 0);
    lv_obj_set_style_bg_color(c->bar, TH->heat, 0);
    lv_obj_set_style_bg_opa(c->bar, 0, 0);
    c->name = at(c->box, &bn_font_14, TH->ink, 22, 10, "");
    lv_obj_set_width(c->name, 72); lv_label_set_long_mode(c->name, LV_LABEL_LONG_DOT); lv_obj_set_height(c->name, lv_font_get_line_height(lv_obj_get_style_text_font(c->name, 0)));
    c->air = su_label(c->box, &bn_font_20, TH->ink, "—"); lv_obj_align(c->air, LV_ALIGN_RIGHT_MID, -10, 0);
  }

  // нижняя панель: фазы, вентиляция, мощность
  lv_obj_t* bot = glass(scr, 10, 406, 460, 64, 22);
  for (int i = 0; i < 3; i++) {
    char b[8]; snprintf(b, sizeof b, "L%d", i + 1);
    at(bot, &bn_font_14, TH->muted, 14 + i * 104, 8, b);
    ph_v[i] = at(bot, &bn_font_14, TH->ink, 38 + i * 104, 8, "—");
    ph_bar[i] = lv_bar_create(bot);
    lv_obj_set_size(ph_bar[i], 88, 6); lv_obj_set_pos(ph_bar[i], 14 + i * 104, 32);
    lv_bar_set_range(ph_bar[i], 0, 320);
    lv_obj_set_style_bg_color(ph_bar[i], lv_color_white(), LV_PART_MAIN);
    lv_obj_set_style_bg_opa(ph_bar[i], 30, LV_PART_MAIN);
    lv_obj_set_style_bg_color(ph_bar[i], lv_color_hex(0xf2c94c), LV_PART_INDICATOR);
    lv_obj_set_style_anim_time(ph_bar[i], 500, 0);
    ph_a[i] = at(bot, &bn_font_14, TH->muted, 14 + i * 104, 40, "");
  }
  lv_obj_t* vi = su_icon(bot, &bn_ic_fan, TH->muted); lv_obj_set_pos(vi, 324, 6);
  lb_vent = at(bot, &bn_font_14, TH->muted, 352, 10, "позже");
  lv_obj_t* pi = su_icon(bot, &bn_ic_bolt, lv_color_hex(0xf2c94c)); lv_obj_set_pos(pi, 324, 34);
  lb_pwr = at(bot, &bn_font_14, TH->ink, 352, 38, "");

  // окно уставки зоны
  pop = lv_obj_create(scr);
  lv_obj_remove_style_all(pop);
  lv_obj_set_size(pop, 480, 480);
  lv_obj_set_style_bg_color(pop, lv_color_black(), 0);
  lv_obj_set_style_bg_opa(pop, LV_OPA_50, 0);
  lv_obj_add_flag(pop, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_add_event_cb(pop, pop_close_cb, LV_EVENT_CLICKED, NULL);
  pop_box = lv_obj_create(pop);
  lv_obj_remove_style_all(pop_box);
  lv_obj_clear_flag(pop_box, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_set_size(pop_box, 340, 250); lv_obj_center(pop_box);
  lv_obj_set_style_radius(pop_box, 28, 0);
  lv_obj_set_style_bg_color(pop_box, lv_color_hex(0x141c28), 0);
  lv_obj_set_style_bg_opa(pop_box, 235, 0);
  lv_obj_set_style_border_color(pop_box, lv_color_white(), 0);
  lv_obj_set_style_border_opa(pop_box, 40, 0);
  lv_obj_set_style_border_width(pop_box, 1, 0);
  lv_obj_set_style_transform_pivot_x(pop_box, 170, 0);
  lv_obj_set_style_transform_pivot_y(pop_box, 125, 0);
  pop_name = su_label(pop_box, &bn_font_20, TH->ink, ""); lv_obj_align(pop_name, LV_ALIGN_TOP_MID, 0, 16);
  pop_air = su_label(pop_box, &bn_font_44, TH->ink, ""); lv_obj_align(pop_air, LV_ALIGN_TOP_MID, 0, 44);
  pop_sub = su_label(pop_box, &bn_font_14, TH->muted, ""); lv_obj_align(pop_sub, LV_ALIGN_TOP_MID, 0, 104);
  for (int k = 0; k < 2; k++) {
    lv_obj_t* b = lv_btn_create(pop_box);
    lv_obj_remove_style_all(b);
    lv_obj_set_size(b, 72, 72);
    lv_obj_align(b, k ? LV_ALIGN_BOTTOM_RIGHT : LV_ALIGN_BOTTOM_LEFT, k ? -22 : 22, -20);
    lv_obj_set_style_radius(b, 36, 0);
    lv_obj_set_style_bg_color(b, lv_color_white(), 0);
    lv_obj_set_style_bg_opa(b, 22, 0);
    lv_obj_set_style_bg_opa(b, 70, LV_STATE_PRESSED);
    lv_obj_t* l = su_label(b, &bn_font_44, TH->ink, k ? "+" : "−"); lv_obj_center(l);
    lv_obj_add_event_cb(b, pop_step_cb, LV_EVENT_CLICKED, (void*)(intptr_t)(k ? 1 : -1));
  }
  pop_sp = su_label(pop_box, &bn_font_28, TH->ink, ""); lv_obj_align(pop_sp, LV_ALIGN_BOTTOM_MID, 0, -42);
  lv_obj_t* cap = su_label(pop_box, &bn_font_14, TH->muted, "цель"); lv_obj_align(cap, LV_ALIGN_BOTTOM_MID, 0, -22);
  lv_obj_add_flag(pop, LV_OBJ_FLAG_HIDDEN);

  // шторка настроек
  sheet = lv_obj_create(scr);
  lv_obj_remove_style_all(sheet);
  lv_obj_clear_flag(sheet, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_set_size(sheet, 480, 420); lv_obj_set_pos(sheet, 0, 480);
  lv_obj_set_style_radius(sheet, 28, 0);
  lv_obj_set_style_bg_color(sheet, lv_color_hex(0x101824), 0);
  lv_obj_set_style_bg_opa(sheet, 242, 0);
  lv_obj_set_style_border_color(sheet, lv_color_white(), 0);
  lv_obj_set_style_border_opa(sheet, 40, 0);
  lv_obj_set_style_border_width(sheet, 1, 0);
  at(sheet, &bn_font_20, TH->ink, 22, 16, "Настройки");
  lv_obj_t* close = lv_btn_create(sheet);
  lv_obj_remove_style_all(close);
  lv_obj_set_size(close, 110, 40); lv_obj_set_pos(close, 352, 10);
  lv_obj_set_style_radius(close, 20, 0);
  lv_obj_set_style_bg_color(close, lv_color_white(), 0);
  lv_obj_set_style_bg_opa(close, 26, 0);
  lv_obj_t* cl = su_label(close, &bn_font_16, TH->ink, "Готово"); lv_obj_center(cl);
  lv_obj_add_event_cb(close, sheet_close_cb, LV_EVENT_CLICKED, NULL);
  lv_obj_t* sc = lv_obj_create(sheet);
  lv_obj_remove_style_all(sc);
  lv_obj_set_pos(sc, 22, 60); lv_obj_set_size(sc, 436, 350);
  lv_obj_set_scroll_dir(sc, LV_DIR_VER);
  su_settings_build(sc, TH);
  lv_obj_add_flag(sheet, LV_OBJ_FLAG_HIDDEN);
  return scr;
}

void sp_update(const scr_model_t* m) {
  char b[64], t1[16], t2[16];
  M = *m;
  if (m->minute >= 0) { snprintf(b, sizeof b, "%02d:%02d", m->minute / 60, m->minute % 60); lv_label_set_text(lb_time, b); }
  su_fmt_t(t1, sizeof t1, m->outdoor, "°");
  if (!isnan(m->fc_delta) && !isnan(m->outdoor) && fabsf(m->fc_delta) >= 0.5f) { su_fmt_i(t2, sizeof t2, m->outdoor + m->fc_delta, "°"); snprintf(b, sizeof b, "%s → %s", t1, t2); }
  else snprintf(b, sizeof b, "%s", t1);
  lv_label_set_text(lb_out, b);
  lv_img_set_src(ic_out, (!isnan(m->outdoor) && m->outdoor < 0) ? &bn_ic_snow : &bn_ic_thermo);
  lv_obj_set_style_bg_color(dot_bus, m->link ? TH->ok : TH->bad, 0);
  lv_obj_set_style_bg_color(dot_wifi, m->wifi ? TH->ok : TH->bad, 0);

  // котёл
  su_fmt_i(t1, sizeof t1, m->kotel, "°"); lv_label_set_text(kot_t, t1);
  lv_label_set_text(kot_s, m->flame ? "горит" : m->demand ? "запрос тепла" : "котёл ждёт");
  lv_obj_set_style_border_color(kot, m->flame ? TH->heat : lv_color_white(), 0);
  lv_obj_set_style_border_opa(kot, m->flame ? 200 : 34, 0);
  if (m->flame != g_flame) { g_flame = m->flame; su_pulse(kot_ic, su_anim_opa, 130, 255, 360, m->flame); if (!m->flame) lv_obj_set_style_opa(kot_ic, 90, 0); }

  // бойлер: уровень = насколько нагрет относительно уставки
  su_fmt_i(t1, sizeof t1, m->dhw, "°"); lv_label_set_text(tank_t, t1);
  if (!isnan(m->dhw_sp)) { su_fmt_i(t2, sizeof t2, m->dhw_sp, "°"); snprintf(b, sizeof b, m->steril ? "стерилиз." : m->dhw_heat ? "греется · %s" : "из %s", t2); } else b[0] = 0;
  lv_label_set_text(tank_s, b);
  int pct = (!isnan(m->dhw) && !isnan(m->dhw_sp) && m->dhw_sp > 10) ? (int)lroundf(m->dhw / m->dhw_sp * 100) : 0;
  if (pct > 100) pct = 100;
  if (pct < 0) pct = 0;
  int h = 122 * pct / 100;
  if (h != g_tank_h) {
    lv_anim_t a; lv_anim_init(&a);
    lv_anim_set_var(&a, tank_fill); lv_anim_set_exec_cb(&a, anim_h);
    lv_anim_set_values(&a, g_tank_h < 0 ? 0 : g_tank_h, h); lv_anim_set_time(&a, 900);
    lv_anim_set_path_cb(&a, lv_anim_path_ease_out);
    lv_anim_start(&a);
    g_tank_h = h;
  }

  // смеситель и потоки
  bool floor = !m->summer && m->pump_floor && !m->floor_block;
  if (floor != g_spin) { g_spin = floor; if (floor) lv_obj_clear_flag(mix_spin, LV_OBJ_FLAG_HIDDEN); else lv_obj_add_flag(mix_spin, LV_OBJ_FLAG_HIDDEN); }
  su_fmt_i(t1, sizeof t1, m->supply, "°"); snprintf(b, sizeof b, "подача %s", t1);
  lv_label_set_text(mix_t, b); center_x(mix_t, 240, 180);
  flow_set(&F_kot_mix, !m->summer && (m->demand || m->flame || floor), TH->heat);
  flow_set(&F_mix_man, floor, TH->heat);
  flow_set(&F_man, floor, TH->heat);
  flow_set(&F_kot_dhw, m->dhw_heat, TH->heat);
  flow_set(&F_rec, m->pump_rec, TH->cool);
  lv_label_set_text(rec_s, m->pump_rec ? "рециркуляция" : m->recirc_min > 0 ? (snprintf(b, sizeof b, "раз в %d мин", m->recirc_min), b) : "рециркуляция");
  center_x(rec_s, 226, 356);

  // зоны
  for (int i = 0; i < SCR_ZONES; i++) {
    chip_t* c = &chip[i];
    const scr_zone_t* z = &m->z[i];
    bool show = i < m->nz && z->active;
    if (!show) { lv_obj_add_flag(c->box, LV_OBJ_FLAG_HIDDEN); lv_obj_add_flag(c->stub, LV_OBJ_FLAG_HIDDEN); continue; }
    lv_obj_clear_flag(c->box, LV_OBJ_FLAG_HIDDEN); lv_obj_clear_flag(c->stub, LV_OBJ_FLAG_HIDDEN);
    lv_label_set_text(c->name, z->name);
    su_fmt_t(t1, sizeof t1, !isnan(z->air) ? z->air : z->floor_t, "°"); lv_label_set_text(c->air, t1);
    bool heat = z->valve && !m->summer;
    lv_obj_set_style_line_color(c->stub, heat && floor ? TH->heat : lv_color_white(), 0);
    lv_obj_set_style_line_opa(c->stub, heat && floor ? 150 : 40, 0);
    lv_obj_set_style_border_color(c->box, heat ? TH->heat : lv_color_white(), 0);
    lv_obj_set_style_border_opa(c->box, heat ? 120 : 34, 0);
    if (heat != c->heat) { c->heat = heat; su_pulse(c->bar, anim_bar_opa, 80, 255, 1100, heat); if (!heat) lv_obj_set_style_bg_opa(c->bar, 0, 0); }
  }
  if (g_pop_zone >= 0) pop_fill();

  // фазы, вентиляция, мощность
  for (int i = 0; i < 3; i++) {
    su_fmt_i(t1, sizeof t1, m->ph_v[i], " В"); lv_label_set_text(ph_v[i], isnan(m->ph_v[i]) ? "—" : t1);
    su_fmt_t(t2, sizeof t2, m->ph_a[i], " А"); lv_label_set_text(ph_a[i], isnan(m->ph_a[i]) ? "" : t2);
    lv_bar_set_value(ph_bar[i], isnan(m->ph_a[i]) ? 0 : (int)lroundf(m->ph_a[i] * 10), LV_ANIM_ON);
  }
  if (m->vent_have) { snprintf(b, sizeof b, "%d %%", m->vent_speed); lv_label_set_text(lb_vent, b); }
  else lv_label_set_text(lb_vent, "позже");
  if (m->total_duty >= 0) snprintf(b, sizeof b, "%s · %d %%", m->summer ? "лето" : "зима", m->total_duty);
  else snprintf(b, sizeof b, "%s", m->summer ? "лето" : "зима");
  lv_label_set_text(lb_pwr, b);
}

#ifdef BN_HOST_TEST
void sp_test_popup(int z) { lv_event_send(chip[z].box, LV_EVENT_CLICKED, NULL); }
void sp_test_sheet(void) { sheet_open(true); }
#endif
