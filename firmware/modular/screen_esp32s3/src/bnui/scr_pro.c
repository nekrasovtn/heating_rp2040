// Экран схемы, вид «Продвинутый»: живая схема котельной на одном экране.
//   котёл → насос пола → коллектор → 7 комнат; котёл → бойлер ГВС → рециркуляция.
// Работающие узлы светятся, по трубам бегут капли потока, крыльчатка насоса вращается,
// бак наполняется по температуре. Снизу - электросеть и мощность дома; шестерёнка - настройки
// (панель выезжает снизу); нажатие на комнату - окно с уставкой.
#include "scr_ui.h"
#include <math.h>
#include <stdio.h>
#include <string.h>

// геометрия схемы
#define BX 24          // котёл: круг
#define BY 74
#define BD 104
#define BCX (BX + BD / 2)
#define BCY (BY + BD / 2)
#define PD 56          // насос
#define PX 152
#define PCX (PX + PD / 2)
#define MX 281         // коллектор (левый край трубы)
#define RX 298         // комнаты
#define RW 168
#define RH 38
#define RY0 76
#define RSTEP 44
#define TX 24          // бак
#define TY 238
#define TW 104
#define TH 136
#define RCD 44         // узел рециркуляции
#define RCX 164
#define RCY 276
#define PIPE 6

static lv_obj_t *scr, *popup, *sheet_ov, *sheet;
static su_status_t st;
static lv_obj_t *boiler, *b_ic, *b_val, *b_sub, *pump, *p_ic, *p_cap, *p_ring, *rec_ring;
static lv_obj_t *pipe_sup1, *pipe_sup2, *manifold, *pipe_dhw, *pipe_rec;
static lv_obj_t *flow[3], *dflow[2], *rflow[2];
static lv_obj_t *tank, *t_fill, *t_val, *t_sub, *rec, *rec_ic, *rec_cap;
typedef struct { lv_obj_t *chip, *name, *temp, *dot, *stub; } rchip_t;
static rchip_t rc[SCR_ZONES];
static lv_obj_t *e_a[3], *e_v[3], *e_bar[3], *pow_val;
static bool g_pump_on, g_dhw_on, g_rec_on, g_flame_on;

// ---------- элементы схемы ----------
static lv_obj_t* pipe(int x, int y, int w, int h) {
  lv_obj_t* p = su_box(scr, x, y, w, h);
  lv_obj_set_style_radius(p, LV_MIN(w, h) / 2, 0);
  lv_obj_set_style_bg_opa(p, LV_OPA_COVER, 0);
  return p;
}
static void pipe_set(lv_obj_t* p, bool on, int role) {
  lv_obj_set_style_bg_color(p, on ? su_c(role) : su_t()->ink, 0);
  lv_obj_set_style_bg_opa(p, on ? LV_OPA_COVER : (su_t()->dark ? 34 : 40), 0);
}
static lv_obj_t* node(int x, int y, int d) {
  lv_obj_t* n = su_card(scr, x, y, d, d);
  lv_obj_set_style_radius(n, LV_RADIUS_CIRCLE, 0);
  return n;
}
static void glow(lv_obj_t* n, bool on, int role) {      // свечение работающего узла
  if (on) {
    lv_obj_set_style_border_color(n, su_c(role), 0);
    lv_obj_set_style_border_opa(n, 170, 0);
    lv_obj_set_style_border_width(n, 2, 0);
    lv_obj_set_style_shadow_color(n, su_c(role), 0);
    lv_obj_set_style_shadow_opa(n, su_t()->dark ? 110 : 90, 0);
    lv_obj_set_style_shadow_width(n, 28, 0);
    lv_obj_set_style_shadow_spread(n, 0, 0);
    lv_obj_set_style_shadow_ofs_y(n, 0, 0);
  } else {
    lv_obj_set_style_border_color(n, su_t()->edge, 0);
    lv_obj_set_style_border_opa(n, su_t()->edge_opa, 0);
    lv_obj_set_style_border_width(n, 1, 0);
    lv_obj_set_style_shadow_color(n, su_t()->shadow, 0);
    lv_obj_set_style_shadow_opa(n, su_t()->shadow_opa, 0);
    lv_obj_set_style_shadow_width(n, 26, 0);
    lv_obj_set_style_shadow_spread(n, -10, 0);
    lv_obj_set_style_shadow_ofs_y(n, 8, 0);
  }
}

// ---------- анимации ----------
static void ax(void* o, int32_t v) { lv_obj_set_x((lv_obj_t*)o, v); }
static void ay(void* o, int32_t v) { lv_obj_set_y((lv_obj_t*)o, v); }
static void arot(void* o, int32_t v) { lv_arc_set_rotation((lv_obj_t*)o, (uint16_t)(v % 360)); }
// бегущая дуга вокруг узла (поворот значков A8 в LVGL 8 не рисуется)
static lv_obj_t* ring(lv_obj_t* n, int d, int role) {
  lv_obj_t* a = lv_arc_create(n);
  lv_obj_remove_style_all(a);
  lv_obj_clear_flag(a, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_set_size(a, d - 8, d - 8);
  lv_obj_center(a);
  lv_arc_set_bg_angles(a, 0, 0);
  lv_arc_set_angles(a, 0, 90);
  lv_obj_set_style_arc_width(a, 3, LV_PART_INDICATOR);
  lv_obj_set_style_arc_rounded(a, true, LV_PART_INDICATOR);
  lv_obj_set_style_arc_color(a, su_c(role), LV_PART_INDICATOR);
  lv_obj_add_flag(a, LV_OBJ_FLAG_HIDDEN);
  return a;
}
static void drops(lv_obj_t** d, int n, bool on, lv_anim_exec_xcb_t cb, int from, int to, int ms) {
  for (int i = 0; i < n; i++) {
    lv_anim_del(d[i], cb);
    if (!on) { lv_obj_add_flag(d[i], LV_OBJ_FLAG_HIDDEN); continue; }
    lv_obj_clear_flag(d[i], LV_OBJ_FLAG_HIDDEN);
    lv_anim_t a; lv_anim_init(&a);
    lv_anim_set_var(&a, d[i]); lv_anim_set_exec_cb(&a, cb);
    lv_anim_set_values(&a, from, to); lv_anim_set_time(&a, ms);
    lv_anim_set_delay(&a, i * ms / n); lv_anim_set_repeat_count(&a, LV_ANIM_REPEAT_INFINITE);
    lv_anim_start(&a);
  }
}
static void spin(lv_obj_t* arc, bool on, int ms) {
  lv_anim_del(arc, arot);
  if (!on) { lv_obj_add_flag(arc, LV_OBJ_FLAG_HIDDEN); return; }
  lv_obj_clear_flag(arc, LV_OBJ_FLAG_HIDDEN);
  lv_anim_t a; lv_anim_init(&a);
  lv_anim_set_var(&a, arc); lv_anim_set_exec_cb(&a, arot);
  lv_anim_set_values(&a, 0, 359); lv_anim_set_time(&a, ms);
  lv_anim_set_repeat_count(&a, LV_ANIM_REPEAT_INFINITE);
  lv_anim_start(&a);
}

// ---------- настройки (выезжающая панель) ----------
static void aysheet(void* o, int32_t v) { lv_obj_set_y((lv_obj_t*)o, v); }
static void sheet_hide_ready(lv_anim_t* a) { (void)a; lv_obj_add_flag(sheet_ov, LV_OBJ_FLAG_HIDDEN); }
static void sheet_open(bool open) {
  if (open) { lv_obj_clear_flag(sheet_ov, LV_OBJ_FLAG_HIDDEN); lv_obj_move_foreground(sheet_ov); }
  lv_anim_t a; lv_anim_init(&a);
  lv_anim_set_var(&a, sheet); lv_anim_set_exec_cb(&a, aysheet);
  lv_anim_set_values(&a, open ? 480 : 44, open ? 44 : 480);
  lv_anim_set_time(&a, open ? 280 : 220);
  lv_anim_set_path_cb(&a, open ? lv_anim_path_ease_out : lv_anim_path_ease_in);
  if (!open) lv_anim_set_ready_cb(&a, sheet_hide_ready);
  lv_anim_start(&a);
}
static void gear_cb(lv_event_t* e) { (void)e; sheet_open(true); }
static void sheet_close_cb(lv_event_t* e) { (void)e; sheet_open(false); }
static void sheet_bg_cb(lv_event_t* e) { if (lv_event_get_target(e) == sheet_ov) sheet_open(false); }
void sp_test_sheet(void) { lv_obj_clear_flag(sheet_ov, LV_OBJ_FLAG_HIDDEN); lv_obj_move_foreground(sheet_ov); lv_obj_set_y(sheet, 44); }
void sp_test_popup(int z) { su_zone_open(popup, z); }

static void chip_cb(lv_event_t* e) { su_zone_open(popup, (int)(intptr_t)lv_event_get_user_data(e)); }

lv_obj_t* sp_create(void) {
  scr = su_screen();
  su_status_build(&st, scr, gear_cb);

  // трубы (под узлами)
  pipe_sup1 = pipe(BX + BD - 4, BCY - PIPE / 2, PX - (BX + BD) + 8, PIPE);
  pipe_sup2 = pipe(PX + PD - 4, BCY - PIPE / 2, MX - (PX + PD) + 8, PIPE);
  manifold = pipe(MX, RY0 + RH / 2 - 2, PIPE, (SCR_ZONES - 1) * RSTEP + 4);
  pipe_dhw = pipe(BCX - PIPE / 2, BY + BD - 4, PIPE, TY - (BY + BD) + 8);
  pipe_rec = pipe(TX + TW - 4, RCY + RCD / 2 - PIPE / 2, RCX - (TX + TW) + 8, PIPE);
  for (int i = 0; i < 3; i++) { flow[i] = su_dot(scr, 8, C_INK); lv_obj_set_y(flow[i], BCY - 4); lv_obj_add_flag(flow[i], LV_OBJ_FLAG_HIDDEN); }
  for (int i = 0; i < 2; i++) { dflow[i] = su_dot(scr, 8, C_INK); lv_obj_set_x(dflow[i], BCX - 4); lv_obj_add_flag(dflow[i], LV_OBJ_FLAG_HIDDEN); }
  for (int i = 0; i < 2; i++) { rflow[i] = su_dot(scr, 8, C_INK); lv_obj_set_y(rflow[i], RCY + RCD / 2 - 4); lv_obj_add_flag(rflow[i], LV_OBJ_FLAG_HIDDEN); }

  // котёл
  boiler = node(BX, BY, BD);
  b_ic = su_icon(boiler, &bn_i48_flame, C_FAINT);
  lv_obj_align(b_ic, LV_ALIGN_TOP_MID, 0, 12);
  b_val = su_text(boiler, &bn_n24, C_INK, "—");
  lv_obj_align(b_val, LV_ALIGN_TOP_MID, 0, 62);
  lv_obj_t* bn = su_text(scr, &bn_f14, C_INK2, "Котёл");
  lv_obj_set_pos(bn, BCX + 14, BY + BD + 10);
  b_sub = su_text(scr, &bn_f12, C_MUTED, "");
  lv_obj_set_pos(b_sub, BCX + 14, BY + BD + 29);

  // насос пола
  pump = node(PX, BCY - PD / 2, PD);
  p_ic = su_icon(pump, &bn_i28_fan, C_MUTED);
  lv_obj_center(p_ic);
  p_ring = ring(pump, PD, C_ACCENT);
  p_cap = su_text(scr, &bn_f12, C_MUTED, "");
  lv_obj_align_to(p_cap, pump, LV_ALIGN_OUT_BOTTOM_MID, 0, 6);

  // комнаты
  for (int i = 0; i < SCR_ZONES; i++) {
    rchip_t* r = &rc[i];
    int y = RY0 + i * RSTEP;
    r->stub = pipe(MX + PIPE - 2, y + RH / 2 - 2, RX - MX - PIPE + 4, 4);
    r->chip = su_card(scr, RX, y, RW, RH);
    lv_obj_set_style_radius(r->chip, RH / 2, 0);
    lv_obj_add_flag(r->chip, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_set_style_border_color(r->chip, su_t()->accent, LV_STATE_PRESSED);
    lv_obj_set_style_border_opa(r->chip, 180, LV_STATE_PRESSED);
    lv_obj_add_event_cb(r->chip, chip_cb, LV_EVENT_CLICKED, (void*)(intptr_t)i);
    r->dot = su_dot(r->chip, 6, C_HEAT);
    lv_obj_align(r->dot, LV_ALIGN_LEFT_MID, 12, 0);
    r->name = su_text(r->chip, &bn_f14, C_INK2, "");
    su_label_fit(r->name, 96);
    lv_obj_align(r->name, LV_ALIGN_LEFT_MID, 24, 0);
    r->temp = su_text(r->chip, &bn_f16, C_INK, "—");
    lv_obj_align(r->temp, LV_ALIGN_RIGHT_MID, -14, 0);
  }

  // бак ГВС
  tank = su_card(scr, TX, TY, TW, TH);
  lv_obj_set_style_radius(tank, 26, 0);
  lv_obj_set_style_clip_corner(tank, true, 0);
  t_fill = su_box(tank, 0, TH, TW, 0);
  lv_obj_set_style_bg_opa(t_fill, su_t()->dark ? 150 : 120, 0);
  lv_obj_set_style_bg_color(t_fill, su_t()->water2, 0);
  lv_obj_set_style_bg_grad_color(t_fill, su_t()->water, 0);
  lv_obj_set_style_bg_grad_dir(t_fill, LV_GRAD_DIR_VER, 0);
  t_val = su_text(tank, &bn_n34, C_INK, "—");
  lv_obj_align(t_val, LV_ALIGN_CENTER, 0, -8);
  t_sub = su_text(tank, &bn_f12, C_INK2, "");
  lv_obj_align(t_sub, LV_ALIGN_CENTER, 0, 22);
  lv_obj_t* tn = su_text(scr, &bn_f14, C_INK2, "Бойлер ГВС");
  lv_obj_set_pos(tn, TX + 6, TY + TH + 6);

  // рециркуляция
  rec = node(RCX, RCY, RCD);
  rec_ic = su_icon(rec, &bn_i20_arrowsclockwise, C_MUTED);
  lv_obj_center(rec_ic);
  rec_ring = ring(rec, RCD, C_WATER);
  lv_obj_t* rn = su_text(scr, &bn_f12, C_INK2, "рециркуляция");
  lv_obj_align_to(rn, rec, LV_ALIGN_OUT_BOTTOM_MID, 0, 6);
  rec_cap = su_text(scr, &bn_f12, C_MUTED, "");
  lv_obj_align_to(rec_cap, rec, LV_ALIGN_OUT_BOTTOM_MID, 0, 23);

  // низ: электросеть и мощность дома
  lv_obj_t* bar = su_card(scr, SU_M, 410, 452, 58);
  lv_obj_set_style_radius(bar, 29, 0);
  lv_obj_t* li = su_badge(bar, &bn_i20_lightning, C_WARN, 34);
  lv_obj_align(li, LV_ALIGN_LEFT_MID, 12, 0);
  for (int i = 0; i < 3; i++) {
    int x = 58 + i * 92;
    char t[4]; snprintf(t, sizeof t, "L%d", i + 1);
    lv_obj_t* l = su_text(bar, &bn_f12, C_MUTED, t);
    lv_obj_set_pos(l, x, 9);
    e_a[i] = su_text(bar, &bn_f14, C_INK, "—");
    lv_obj_set_pos(e_a[i], x + 20, 8);
    e_bar[i] = su_bar(bar, 76, 4, C_WARN);
    lv_obj_set_pos(e_bar[i], x, 30);
    e_v[i] = su_text(bar, &bn_f12, C_MUTED, "");
    lv_obj_set_pos(e_v[i], x, 37);
  }
  lv_obj_t* sep = su_box(bar, 340, 12, 1, 34);
  lv_obj_set_style_bg_color(sep, su_t()->ink, 0);
  lv_obj_set_style_bg_opa(sep, su_t()->dark ? 30 : 40, 0);
  lv_obj_t* hl = su_text(bar, &bn_f12, C_MUTED, "дом");
  lv_obj_set_pos(hl, 356, 9);
  pow_val = su_text(bar, &bn_f20, C_INK, "—");
  lv_obj_set_pos(pow_val, 356, 26);

  // окно комнаты и панель настроек
  popup = su_zone_popup(scr);
  sheet_ov = su_box(scr, 0, 0, 480, 480);
  lv_obj_add_flag(sheet_ov, LV_OBJ_FLAG_CLICKABLE | LV_OBJ_FLAG_FLOATING | LV_OBJ_FLAG_HIDDEN);
  lv_obj_set_style_bg_color(sheet_ov, lv_color_black(), 0);
  lv_obj_set_style_bg_opa(sheet_ov, su_t()->dark ? 140 : 80, 0);
  lv_obj_add_event_cb(sheet_ov, sheet_bg_cb, LV_EVENT_CLICKED, NULL);
  sheet = su_card(sheet_ov, 0, 480, 480, 470);
  lv_obj_add_flag(sheet, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_set_style_radius(sheet, 30, 0);
  lv_obj_set_style_bg_opa(sheet, 250, 0);
  lv_obj_t* grab = su_box(sheet, 220, 8, 40, 5);
  lv_obj_set_style_radius(grab, 3, 0);
  lv_obj_set_style_bg_color(grab, su_t()->ink, 0);
  lv_obj_set_style_bg_opa(grab, 60, 0);
  lv_obj_t* tt = su_text(sheet, &bn_f20, C_INK, "Настройки");
  lv_obj_set_pos(tt, 24, 24);
  lv_obj_t* x = su_btn(sheet, 40, 40, sheet_close_cb, NULL);
  lv_obj_set_pos(x, 480 - 24 - 40 + 4, 18);
  lv_obj_center(su_icon(x, &bn_i20_x, C_INK2));
  lv_obj_t* list = su_box(sheet, 8, 66, 464, 370);
  lv_obj_add_flag(list, LV_OBJ_FLAG_CLICKABLE);
  su_settings_build(list);
  return scr;
}
void sp_forget(void) { scr = NULL; }

// ---------- данные ----------
static void set_txt(lv_obj_t* l, const char* t) { if (strcmp(lv_label_get_text(l), t)) lv_label_set_text(l, t); }

void sp_update(const scr_model_t* m) {
  if (!scr) return;
  char a[24], b[64];
  su_status_update(&st, m);

  // котёл
  su_fmt_i(a, sizeof a, m->kotel, "°"); set_txt(b_val, a);
  lv_obj_align(b_val, LV_ALIGN_TOP_MID, 0, 62);
  if (isnan(m->kotel_sp)) set_txt(b_sub, m->flame ? "нагрев" : "ожидание");
  else { su_fmt_i(a, sizeof a, m->kotel_sp, "°"); snprintf(b, sizeof b, "цель %s · %s", a, m->flame ? "нагрев" : "ожидание"); set_txt(b_sub, b); }
  if (m->flame != g_flame_on) {
    g_flame_on = m->flame;
    lv_img_set_src(b_ic, m->flame ? &bn_i48_flamefill : &bn_i48_flame);
    su_set_role(b_ic, m->flame ? C_HEAT : C_FAINT);
    su_pulse(b_ic, su_anim_opa, 170, 255, 600, m->flame);
    if (!m->flame) lv_obj_set_style_opa(b_ic, LV_OPA_COVER, 0);
    glow(boiler, m->flame, C_HEAT);
  }

  // отопление
  bool pump_on = m->pump_floor && !m->summer;
  su_fmt_i(a, sizeof a, m->supply, "°"); snprintf(b, sizeof b, "подача %s", a); set_txt(p_cap, b);
  lv_obj_align_to(p_cap, pump, LV_ALIGN_OUT_BOTTOM_MID, 0, 6);
  pipe_set(pipe_sup1, m->demand || m->flame, C_HEAT);
  pipe_set(pipe_sup2, pump_on, C_HEAT);
  pipe_set(manifold, pump_on, C_HEAT);
  if (pump_on != g_pump_on) {
    g_pump_on = pump_on;
    spin(p_ring, pump_on, 1600);
    su_set_role(p_ic, pump_on ? C_ACCENT : C_MUTED);
    glow(pump, pump_on, C_ACCENT);
    for (int i = 0; i < 3; i++) lv_obj_set_style_bg_color(flow[i], su_t()->dark ? lv_color_white() : su_t()->heat2, 0);
    drops(flow, 3, pump_on, ax, BX + BD, MX - 4, 1500);
  }
  for (int i = 0; i < SCR_ZONES; i++) {
    rchip_t* r = &rc[i];
    bool show = i < m->nz && m->z[i].name[0];
    if (!show) { lv_obj_add_flag(r->chip, LV_OBJ_FLAG_HIDDEN); lv_obj_add_flag(r->stub, LV_OBJ_FLAG_HIDDEN); continue; }
    lv_obj_clear_flag(r->chip, LV_OBJ_FLAG_HIDDEN); lv_obj_clear_flag(r->stub, LV_OBJ_FLAG_HIDDEN);
    const scr_zone_t* z = &m->z[i];
    set_txt(r->name, z->name);
    su_fmt_t(a, sizeof a, z->air, "°"); set_txt(r->temp, a);
    lv_obj_align(r->temp, LV_ALIGN_RIGHT_MID, -14, 0);
    su_set_role(r->temp, z->active ? C_INK : C_MUTED);
    if (z->valve) lv_obj_clear_flag(r->dot, LV_OBJ_FLAG_HIDDEN); else lv_obj_add_flag(r->dot, LV_OBJ_FLAG_HIDDEN);
    pipe_set(r->stub, z->valve && pump_on, C_HEAT);
  }
  su_zone_update(popup, m);

  // горячая вода
  su_fmt_i(a, sizeof a, m->dhw, "°"); set_txt(t_val, a);
  lv_obj_align(t_val, LV_ALIGN_CENTER, 0, -8);
  if (isnan(m->dhw_sp)) set_txt(t_sub, m->dhw_heat ? "нагрев" : "");
  else { su_fmt_i(a, sizeof a, m->dhw_sp, "°"); snprintf(b, sizeof b, "из %s", a); set_txt(t_sub, b); }
  lv_obj_align(t_sub, LV_ALIGN_CENTER, 0, 22);
  int lvl = (isnan(m->dhw) || isnan(m->dhw_sp) || m->dhw_sp < 1) ? 0 : (int)LV_MIN(100, LV_MAX(0, (m->dhw - 15) * 100 / (m->dhw_sp - 15)));
  int fh = TH * lvl / 100;
  lv_obj_set_pos(t_fill, 0, TH - fh); lv_obj_set_height(t_fill, fh);
  pipe_set(pipe_dhw, m->dhw_heat, C_HEAT);
  if (m->dhw_heat != g_dhw_on) {
    g_dhw_on = m->dhw_heat;
    for (int i = 0; i < 2; i++) lv_obj_set_style_bg_color(dflow[i], su_t()->dark ? lv_color_white() : su_t()->heat2, 0);
    drops(dflow, 2, m->dhw_heat, ay, BY + BD, TY - 6, 1100);
    glow(tank, m->dhw_heat, C_HEAT);
    lv_obj_set_style_radius(tank, 26, 0);
  }
  int rcm = su_pending(SCR_SET_RECIRC, m->recirc_min);
  if (rcm > 0) snprintf(b, sizeof b, "каждые %d мин", rcm); else snprintf(b, sizeof b, "—");
  set_txt(rec_cap, b);
  lv_obj_align_to(rec_cap, rec, LV_ALIGN_OUT_BOTTOM_MID, 0, 23);
  pipe_set(pipe_rec, m->pump_rec, C_WATER);
  if (m->pump_rec != g_rec_on) {
    g_rec_on = m->pump_rec;
    spin(rec_ring, m->pump_rec, 2000);
    su_set_role(rec_ic, m->pump_rec ? C_WATER : C_MUTED);
    glow(rec, m->pump_rec, C_WATER);
    for (int i = 0; i < 2; i++) lv_obj_set_style_bg_color(rflow[i], su_t()->dark ? lv_color_white() : su_t()->water2, 0);
    drops(rflow, 2, m->pump_rec, ax, TX + TW, RCX - 4, 900);
  }

  // электросеть
  for (int i = 0; i < 3; i++) {
    if (isnan(m->ph_a[i])) { set_txt(e_a[i], "—"); lv_bar_set_value(e_bar[i], 0, LV_ANIM_OFF); }
    else { su_fmt_t(a, sizeof a, m->ph_a[i], " А"); set_txt(e_a[i], a); lv_bar_set_value(e_bar[i], (int)LV_MIN(100, m->ph_a[i] * 4), LV_ANIM_ON); }
    if (isnan(m->ph_v[i])) set_txt(e_v[i], "— В"); else { snprintf(b, sizeof b, "%d В", (int)lroundf(m->ph_v[i])); set_txt(e_v[i], b); }
  }
  if (m->total_duty >= 0) snprintf(b, sizeof b, "%d %%", m->total_duty); else snprintf(b, sizeof b, "—");
  set_txt(pow_val, b);
}
