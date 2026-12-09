// Экран схемы, вид «Новый» (вариант 0) и «Обзор» (вариант 1): стеклянные карточки поверх «сияния»,
// вкладки внизу «Схема (или Обзор) / Комнаты / Котельная / Настройки».
//   «Схема»: котёл → тёплый пол → дом, котёл → бойлер ГВС → рециркуляция, карточки соединены трубами
//            (по работающим бегут капли потока);
//   «Обзор»: кольцо температуры котла, состояние отопления, бойлер и улица.
// Сетка: поля 14, промежутки 10, содержимое 452×334.
#include "scr_ui.h"
#include <math.h>
#include <stdio.h>
#include <string.h>

#define CW 452                     // ширина содержимого
#define HW 221                     // половина (две колонки с промежутком 10)

static lv_obj_t *scr, *tabs[4], *tabbtn[4], *popup;
static int g_var;                  // 0 «Новый» (схема), 1 «Обзор»
// схема
typedef struct { lv_obj_t *card, *val, *unit, *sub, *pill, *extra; } sc_t;
static sc_t sk, sf, sh, sb, sr;
static lv_obj_t *sp_kf, *sp_fh, *sp_kb, *sp_br, *sd_kf, *sd_fh, *sd_kb, *sd_br;
static su_status_t st;
// обзор
static lv_obj_t *h_arc, *h_flame, *h_val, *h_cap, *h_title, *h_line, *h_pow, *h_bar;
static lv_obj_t *w_val, *w_unit, *w_pill, *w_tank, *o_val, *o_sub, *o_badge;
// комнаты
typedef struct { lv_obj_t *box, *name, *heat, *temp, *l1, *l2; } tile_t;
static tile_t rt[SCR_ZONES];
static lv_obj_t *sum_val, *sum_sub;
// котельная
typedef struct { lv_obj_t *val, *unit, *s1, *s2; } kc_t;
static kc_t kc[5];
static lv_obj_t *ph_v[3], *ph_a[3], *ph_bar[3];

// ---------- вкладки ----------
static int g_tab;
static void show_tab(int t) {
  g_tab = t;
  for (int i = 0; i < 4; i++) {
    bool on = i == t;
    if (on) lv_obj_clear_flag(tabs[i], LV_OBJ_FLAG_HIDDEN); else lv_obj_add_flag(tabs[i], LV_OBJ_FLAG_HIDDEN);
    if (on) lv_obj_add_state(tabbtn[i], LV_STATE_CHECKED); else lv_obj_clear_state(tabbtn[i], LV_STATE_CHECKED);
    for (uint32_t k = 0; k < lv_obj_get_child_cnt(tabbtn[i]); k++) {
      lv_obj_t* c = lv_obj_get_child(tabbtn[i], k);
      su_set_role(c, on ? C_ACCENT : C_MUTED);
    }
  }
}
static void tab_cb(lv_event_t* e) { show_tab((int)(intptr_t)lv_event_get_user_data(e)); }
void sn_test_tab(int t) { show_tab(t); }
void sn_test_scroll(int y) { lv_obj_scroll_to_y(lv_obj_get_child(tabs[3], 0), y, LV_ANIM_OFF); }

static lv_obj_t* make_tab(void) {
  lv_obj_t* t = su_box(scr, SU_M, SU_TOP, CW, 334);
  lv_obj_add_flag(t, LV_OBJ_FLAG_HIDDEN);
  return t;
}
static void tabbar(void) {
  lv_obj_t* bar = su_card(scr, SU_M, 410, CW, 58);
  lv_obj_set_style_radius(bar, 29, 0);
  static const char* names[] = {"Схема", "Комнаты", "Котельная", "Настройки"};
  if (g_var) names[0] = "Обзор"; else names[0] = "Схема";
  const lv_img_dsc_t* ic[] = {g_var ? &bn_i20_squaresfour : &bn_i20_treestructure, &bn_i20_housesimple, &bn_i20_flame, &bn_i20_sliders};
  int w = (CW - 8) / 4;
  for (int i = 0; i < 4; i++) {
    lv_obj_t* b = tabbtn[i] = lv_btn_create(bar);
    lv_obj_remove_style_all(b);
    lv_obj_set_size(b, w, 50);
    lv_obj_set_pos(b, 4 + i * w, 3);
    lv_obj_set_style_radius(b, 25, 0);
    lv_obj_set_style_bg_color(b, su_t()->accent, LV_STATE_CHECKED);
    lv_obj_set_style_bg_opa(b, su_t()->dark ? 40 : 34, LV_STATE_CHECKED);
    lv_obj_t* im = su_icon(b, ic[i], C_MUTED);
    lv_obj_align(im, LV_ALIGN_TOP_MID, 0, 6);
    lv_obj_t* l = su_text(b, &bn_f12, C_MUTED, names[i]);
    lv_obj_align(l, LV_ALIGN_TOP_MID, 0, 28);
    lv_obj_add_event_cb(b, tab_cb, LV_EVENT_CLICKED, (void*)(intptr_t)i);
  }
}

// ---------- карточка «значок + заголовок» ----------
static lv_obj_t* head(lv_obj_t* card, const lv_img_dsc_t* ic, int role, const char* title, int d) {
  lv_obj_t* b = su_badge(card, ic, role, d);
  lv_obj_set_pos(b, 14, 14);
  lv_obj_t* t = su_text(card, &bn_f14, C_INK2, title);
  lv_obj_align_to(t, b, LV_ALIGN_OUT_RIGHT_MID, 10, 0);
  return b;
}

// ---------- схема (вариант «Новый») ----------
static lv_obj_t* sh_pipe(lv_obj_t* T, int x, int y, int w, int h) {
  lv_obj_t* p = su_box(T, x, y, w, h);
  lv_obj_set_style_radius(p, 3, 0);
  lv_obj_set_style_bg_opa(p, LV_OPA_COVER, 0);
  return p;
}
static void sh_pipe_set(lv_obj_t* p, lv_obj_t* d, bool on, int role, bool hor, int from, int to) {
  lv_obj_set_style_bg_color(p, on ? su_c(role) : su_t()->ink, 0);
  lv_obj_set_style_bg_opa(p, on ? LV_OPA_COVER : (su_t()->dark ? 34 : 40), 0);
  bool was = !lv_obj_has_flag(d, LV_OBJ_FLAG_HIDDEN);
  if (was == on) return;
  lv_anim_exec_xcb_t cb = hor ? (lv_anim_exec_xcb_t)lv_obj_set_x : (lv_anim_exec_xcb_t)lv_obj_set_y;
  lv_anim_del(d, cb);
  if (!on) { lv_obj_add_flag(d, LV_OBJ_FLAG_HIDDEN); return; }
  lv_obj_clear_flag(d, LV_OBJ_FLAG_HIDDEN);
  lv_anim_t a; lv_anim_init(&a);
  lv_anim_set_var(&a, d); lv_anim_set_exec_cb(&a, cb);
  lv_anim_set_values(&a, from, to); lv_anim_set_time(&a, 700);
  lv_anim_set_repeat_count(&a, LV_ANIM_REPEAT_INFINITE);
  lv_anim_set_repeat_delay(&a, 250);
  lv_anim_start(&a);
}
static lv_obj_t* sh_drop(lv_obj_t* T, int x, int y) {
  lv_obj_t* d = su_dot(T, 6, C_INK);
  lv_obj_set_style_bg_color(d, su_t()->dark ? lv_color_white() : su_t()->heat2, 0);
  lv_obj_set_pos(d, x, y);
  lv_obj_add_flag(d, LV_OBJ_FLAG_HIDDEN);
  return d;
}
static void sh_card(sc_t* c, lv_obj_t* T, int x, int y, int w, int h, const lv_img_dsc_t* ic, int role, const char* title, const lv_font_t* f) {
  c->card = su_card(T, x, y, w, h);
  head(c->card, ic, role, title, 32);
  c->val = su_text(c->card, f, C_INK, "—");
  lv_obj_set_pos(c->val, 14, f == &bn_n48 ? 54 : 56);
  c->unit = su_text(c->card, &bn_f14, C_MUTED, "");
  c->sub = su_text(c->card, &bn_f12, C_MUTED, "");
  su_label_fit(c->sub, w - 28);
  c->pill = su_pill(c->card, "—", C_MUTED);
  c->extra = NULL;
}
static void build_scheme(lv_obj_t* T) {
  const int w3 = 128, wf = 148, gap = 24, h1 = 150, xf = w3 + gap, xh = xf + wf + gap;
  // трубы под карточками: котёл → пол → дом, котёл ↓ бойлер → рециркуляция
  sp_kf = sh_pipe(T, w3 - 4, h1 / 2 - 3, gap + 8, 6);
  sp_fh = sh_pipe(T, xf + wf - 4, h1 / 2 - 3, gap + 8, 6);
  sp_kb = sh_pipe(T, 63, h1 - 4, 6, 18);
  sp_br = sh_pipe(T, HW - 4, 160 + 87 - 3, 18, 6);
  sh_card(&sk, T, 0, 0, w3, h1, &bn_i20_flame, C_HEAT, "Котёл", &bn_n34);
  sh_card(&sf, T, xf, 0, wf, h1, &bn_i20_waves, C_HEAT, "Тёплый пол", &bn_n34);
  sh_card(&sh, T, xh, 0, w3, h1, &bn_i20_housesimple, C_ACCENT, "Дом", &bn_n34);
  for (sc_t* c = &sk; c != &sb; c = c == &sk ? &sf : c == &sf ? &sh : &sb) {
    lv_obj_set_pos(c->sub, 16, 100);
    lv_obj_set_pos(c->pill, 14, 116);
  }
  sh.extra = su_bar(sh.card, w3 - 28, 6, C_HEAT);       // мощность дома
  lv_obj_set_pos(sh.extra, 14, 126);
  lv_obj_add_flag(sh.pill, LV_OBJ_FLAG_HIDDEN);
  sh_card(&sb, T, 0, 160, HW, 174, &bn_i20_drop, C_WATER, "Бойлер ГВС", &bn_n48);
  lv_obj_set_pos(sb.pill, 16, 134);
  lv_obj_add_flag(sb.sub, LV_OBJ_FLAG_HIDDEN);
  sb.extra = su_bar(sb.card, 14, 92, C_WATER);
  lv_obj_set_pos(sb.extra, HW - 14 - 22, 62);
  sh_card(&sr, T, HW + 10, 160, HW, 174, &bn_i20_arrowsclockwise, C_ACCENT, "Рециркуляция", &bn_n48);
  lv_obj_set_pos(sr.pill, 16, 134);
  lv_obj_set_pos(sr.sub, 16, 114);
  sd_kf = sh_drop(T, w3, h1 / 2 - 3);
  sd_fh = sh_drop(T, xf + wf, h1 / 2 - 3);
  sd_kb = sh_drop(T, 63, h1);
  sd_br = sh_drop(T, HW, 160 + 87 - 3);
}

// ---------- обзор ----------
static void build_overview(lv_obj_t* T) {
  lv_obj_t* c = su_card(T, 0, 0, CW, 150);
  h_arc = lv_arc_create(c);
  lv_obj_remove_style_all(h_arc);
  lv_obj_clear_flag(h_arc, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_set_size(h_arc, 118, 118);
  lv_obj_set_pos(h_arc, 16, 16);
  lv_arc_set_rotation(h_arc, 135);
  lv_arc_set_bg_angles(h_arc, 0, 270);
  lv_arc_set_range(h_arc, 20, 85);
  lv_obj_set_style_arc_width(h_arc, 10, LV_PART_MAIN);
  lv_obj_set_style_arc_color(h_arc, su_t()->fill, LV_PART_MAIN);
  lv_obj_set_style_arc_opa(h_arc, su_t()->fill_opa + 10, LV_PART_MAIN);
  lv_obj_set_style_arc_rounded(h_arc, true, LV_PART_MAIN);
  lv_obj_set_style_arc_width(h_arc, 10, LV_PART_INDICATOR);
  lv_obj_set_style_arc_color(h_arc, su_t()->heat, LV_PART_INDICATOR);
  lv_obj_set_style_arc_rounded(h_arc, true, LV_PART_INDICATOR);
  h_flame = su_icon(c, &bn_i20_flame, C_MUTED);
  lv_obj_set_pos(h_flame, 16 + 59 - 10, 16 + 24);
  h_val = su_text(c, &bn_n34, C_INK, "—");
  lv_obj_align_to(h_val, h_arc, LV_ALIGN_CENTER, 0, 4);
  h_cap = su_text(c, &bn_f12, C_MUTED, "котёл");
  lv_obj_align_to(h_cap, h_arc, LV_ALIGN_BOTTOM_MID, 0, -4);
  int x = 154, w = CW - x - 18;
  lv_obj_t* o = su_over(c, "ОТОПЛЕНИЕ");
  lv_obj_set_pos(o, x, 18);
  h_title = su_text(c, &bn_f20, C_INK, "—");
  su_label_fit(h_title, w);
  lv_obj_set_pos(h_title, x, 36);
  h_line = su_text(c, &bn_f14, C_INK2, "");
  su_label_fit(h_line, w);
  lv_obj_set_pos(h_line, x, 66);
  lv_obj_t* pl = su_text(c, &bn_f14, C_MUTED, "Мощность дома");
  lv_obj_set_pos(pl, x, 96);
  h_pow = su_text(c, &bn_f16, C_INK, "—");
  lv_obj_align(h_pow, LV_ALIGN_TOP_RIGHT, -18, 94);
  h_bar = su_bar(c, w, 8, C_HEAT);
  lv_obj_set_pos(h_bar, x, 122);

  c = su_card(T, 0, 160, HW, 174);
  head(c, &bn_i20_drop, C_WATER, "Бойлер ГВС", 36);
  w_val = su_text(c, &bn_n48, C_INK, "—");
  lv_obj_set_pos(w_val, 14, 60);
  w_unit = su_text(c, &bn_f14, C_MUTED, "");
  w_pill = su_pill(c, "—", C_MUTED);
  lv_obj_set_pos(w_pill, 16, 134);
  w_tank = su_bar(c, 14, 92, C_WATER);                 // уровень нагрева бака (температура / цель)
  lv_obj_set_pos(w_tank, HW - 14 - 22, 62);

  c = su_card(T, HW + 10, 160, HW, 174);
  o_badge = head(c, &bn_i20_thermometersimple, C_ACCENT, "Улица", 36);
  o_val = su_text(c, &bn_n48, C_INK, "—");
  lv_obj_set_pos(o_val, 14, 60);
  o_sub = su_text(c, &bn_f14, C_MUTED, "");
  su_label_fit(o_sub, HW - 30);
  lv_obj_set_pos(o_sub, 16, 136);
}

// ---------- комнаты ----------
static void tile_cb(lv_event_t* e) { su_zone_open(popup, (int)(intptr_t)lv_event_get_user_data(e)); }
static void build_rooms(lv_obj_t* T) {
  for (int i = 0; i < SCR_ZONES; i++) {
    tile_t* t = &rt[i];
    t->box = su_card(T, (i % 2) * (HW + 10), (i / 2) * 84, HW, 74);
    lv_obj_add_flag(t->box, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_set_style_bg_opa(t->box, LV_MIN(255, su_t()->surf_opa + 30), LV_STATE_PRESSED);
    lv_obj_set_style_border_color(t->box, su_t()->accent, LV_STATE_PRESSED);
    lv_obj_set_style_border_opa(t->box, 160, LV_STATE_PRESSED);
    lv_obj_add_event_cb(t->box, tile_cb, LV_EVENT_CLICKED, (void*)(intptr_t)i);
    t->name = su_text(t->box, &bn_f14, C_INK2, "");
    su_label_fit(t->name, 150);
    lv_obj_set_pos(t->name, 16, 11);
    t->heat = su_icon(t->box, &bn_i20_flame, C_HEAT);
    lv_obj_set_pos(t->heat, HW - 16 - 20, 10);
    t->temp = su_text(t->box, &bn_n34, C_INK, "—");
    lv_obj_set_pos(t->temp, 14, 28);
    t->l1 = su_text(t->box, &bn_f12, C_MUTED, "");
    lv_obj_align(t->l1, LV_ALIGN_TOP_RIGHT, -16, 36);
    t->l2 = su_text(t->box, &bn_f12, C_MUTED, "");
    lv_obj_align(t->l2, LV_ALIGN_TOP_RIGHT, -16, 52);
  }
  lv_obj_t* c = su_card(T, HW + 10, 3 * 84, HW, 74);
  lv_obj_set_style_bg_opa(c, su_t()->dark ? 120 : 140, 0);
  lv_obj_t* b = su_badge(c, &bn_i20_housesimple, C_ACCENT, 32);
  lv_obj_set_pos(b, 14, 21);
  sum_val = su_text(c, &bn_f16, C_INK, "—");
  lv_obj_set_pos(sum_val, 58, 16);
  sum_sub = su_text(c, &bn_f12, C_MUTED, "");
  su_label_fit(sum_sub, HW - 72);
  lv_obj_set_pos(sum_sub, 58, 40);
}

// ---------- котельная ----------
static lv_obj_t* kcard(lv_obj_t* T, int i, const lv_img_dsc_t* ic, int role, const char* title) {
  lv_obj_t* c = su_card(T, (i % 2) * (HW + 10), (i / 2) * 114, HW, 104);
  head(c, ic, role, title, 32);
  return c;
}
static void kfill(lv_obj_t* c, kc_t* k) {
  k->val = su_text(c, &bn_n34, C_INK, "—");
  lv_obj_set_pos(k->val, 14, 52);
  k->unit = su_text(c, &bn_f14, C_MUTED, "");
  k->s1 = su_text(c, &bn_f12, C_MUTED, "");
  lv_obj_align(k->s1, LV_ALIGN_TOP_RIGHT, -16, 58);
  k->s2 = su_text(c, &bn_f12, C_MUTED, "");
  lv_obj_align(k->s2, LV_ALIGN_TOP_RIGHT, -16, 75);
}
static void build_boiler(lv_obj_t* T) {
  kfill(kcard(T, 0, &bn_i20_flame, C_HEAT, "Котёл"), &kc[0]);
  kfill(kcard(T, 1, &bn_i20_waves, C_HEAT, "Тёплый пол"), &kc[1]);
  kfill(kcard(T, 2, &bn_i20_drop, C_WATER, "Бойлер ГВС"), &kc[2]);
  kfill(kcard(T, 3, &bn_i20_arrowsclockwise, C_ACCENT, "Рециркуляция"), &kc[3]);
  lv_obj_t* c = kcard(T, 4, &bn_i20_lightning, C_WARN, "Электросеть");
  for (int i = 0; i < 3; i++) {
    int x = 14 + i * 66;
    ph_v[i] = su_text(c, &bn_f14, C_INK, "—");
    lv_obj_set_pos(ph_v[i], x, 52);
    ph_bar[i] = su_bar(c, 58, 5, C_WARN);
    lv_obj_set_pos(ph_bar[i], x, 74);
    ph_a[i] = su_text(c, &bn_f12, C_MUTED, "");
    lv_obj_set_pos(ph_a[i], x, 83);
  }
  kfill(kcard(T, 5, &bn_i20_fan, C_MUTED, "Вентиляция"), &kc[4]);
}

lv_obj_t* sn_create(int variant) {
  g_var = variant ? 1 : 0;
  scr = su_screen();
  su_status_build(&st, scr, NULL);
  for (int i = 0; i < 4; i++) tabs[i] = make_tab();
  if (g_var) build_overview(tabs[0]); else build_scheme(tabs[0]);
  build_rooms(tabs[1]);
  build_boiler(tabs[2]);
  lv_obj_t* sc = su_card(tabs[3], 0, 0, CW, 334);
  su_settings_build(sc);
  tabbar();
  popup = su_zone_popup(scr);
  show_tab(g_tab);
  return scr;
}
void sn_forget(void) { scr = NULL; }

// ---------- данные ----------
static void set_txt(lv_obj_t* l, const char* t) { if (strcmp(lv_label_get_text(l), t)) lv_label_set_text(l, t); }
static void value_unit(lv_obj_t* v, lv_obj_t* u, const char* val, const char* unit, int gap) {
  set_txt(v, val);
  set_txt(u, unit);
  lv_obj_update_layout(v);
  lv_obj_align_to(u, v, LV_ALIGN_OUT_RIGHT_BOTTOM, gap, -9);
}

void sn_update(const scr_model_t* m) {
  if (!scr) return;
  char b[64], a[24], c2[24];
  su_status_update(&st, m);
  if (g_var == 0) {
    // схема
    su_fmt_i(a, sizeof a, m->kotel, "°"); set_txt(sk.val, a);
    if (isnan(m->kotel_sp)) set_txt(sk.sub, ""); else { su_fmt_i(a, sizeof a, m->kotel_sp, "°"); snprintf(b, sizeof b, "цель %s", a); set_txt(sk.sub, b); }
    su_pill_set(sk.pill, !m->link ? "нет связи" : m->flame ? "нагрев" : "ожидание", !m->link ? C_BAD : m->flame ? C_HEAT : C_MUTED);
    su_fmt_i(a, sizeof a, m->supply, "°"); set_txt(sf.val, a);
    su_fmt_i(a, sizeof a, m->ret, "°"); snprintf(b, sizeof b, "обратка %s", a); set_txt(sf.sub, b);
    bool pump = m->pump_floor && !m->summer;
    su_pill_set(sf.pill, m->floor_block ? "блокировка" : pump ? "насос работает" : "насос стоит", m->floor_block ? C_WARN : pump ? C_OK : C_MUTED);
    int hz = 0, cn = 0; float sm = 0;
    for (int i = 0; i < m->nz; i++) { if (m->z[i].valve) hz++; if (!isnan(m->z[i].air)) { sm += m->z[i].air; cn++; } }
    if (cn) su_fmt_t(a, sizeof a, sm / cn, "°"); else snprintf(a, sizeof a, "—");
    set_txt(sh.val, a);
    snprintf(b, sizeof b, hz ? "обогрев: %d из %d" : "всё прогрето", hz, m->nz); set_txt(sh.sub, b);
    lv_bar_set_value(sh.extra, m->total_duty > 0 ? m->total_duty : 0, LV_ANIM_ON);
    su_fmt_i(a, sizeof a, m->dhw, "°"); su_fmt_i(c2, sizeof c2, m->dhw_sp, "°"); snprintf(b, sizeof b, "из %s", c2);
    value_unit(sb.val, sb.unit, a, isnan(m->dhw_sp) ? "" : b, 8);
    su_pill_set(sb.pill, m->steril ? "стерилизация" : m->dhw_heat ? "нагрев" : "нагрет", m->steril ? C_WARN : m->dhw_heat ? C_HEAT : C_OK);
    int lv0 = (isnan(m->dhw) || isnan(m->dhw_sp) || m->dhw_sp < 1) ? 0 : (int)LV_MIN(100, LV_MAX(0, (m->dhw - 15) * 100 / (m->dhw_sp - 15)));
    lv_bar_set_value(sb.extra, lv0, LV_ANIM_ON);
    int rcm = su_pending(SCR_SET_RECIRC, m->recirc_min);
    if (rcm > 0) { snprintf(a, sizeof a, "%d", rcm); value_unit(sr.val, sr.unit, a, "мин", 8); } else value_unit(sr.val, sr.unit, "—", "", 8);
    set_txt(sr.sub, "интервал включения насоса");
    su_pill_set(sr.pill, m->pump_rec ? "насос работает" : "ожидание", m->pump_rec ? C_WATER : C_MUTED);
    sh_pipe_set(sp_kf, sd_kf, m->flame || m->demand, C_HEAT, true, 128, 146);
    sh_pipe_set(sp_fh, sd_fh, pump, C_HEAT, true, 300, 318);
    sh_pipe_set(sp_kb, sd_kb, m->dhw_heat, C_HEAT, false, 148, 158);
    sh_pipe_set(sp_br, sd_br, m->pump_rec, C_WATER, true, HW - 2, HW + 6);
  } else {
  // обзор
  int kv = isnan(m->kotel) ? 20 : (int)lroundf(m->kotel);
  lv_arc_set_value(h_arc, kv);
  su_fmt_i(b, sizeof b, m->kotel, "°"); set_txt(h_val, b);
  lv_obj_align_to(h_val, h_arc, LV_ALIGN_CENTER, 0, 4);
  if (isnan(m->kotel_sp)) set_txt(h_cap, "котёл"); else { su_fmt_i(a, sizeof a, m->kotel_sp, "°"); snprintf(b, sizeof b, "цель %s", a); set_txt(h_cap, b); }
  lv_obj_align_to(h_cap, h_arc, LV_ALIGN_BOTTOM_MID, 0, -4);
  su_set_role(h_flame, m->flame ? C_HEAT : C_FAINT);
  su_pulse(h_flame, su_anim_opa, 150, 255, 700, m->flame);
  if (!m->flame) lv_obj_set_style_opa(h_flame, LV_OPA_COVER, 0);
  const char* title = !m->link ? "Нет связи с котельной" : m->flame ? "Нагрев" : m->summer ? "Лето: только горячая вода"
                    : m->demand ? "Запрос тепла" : "Ожидание";
  set_txt(h_title, title);
  su_set_role(h_title, m->link ? C_INK : C_BAD);
  su_fmt_i(a, sizeof a, m->supply, "°"); su_fmt_i(c2, sizeof c2, m->ret, "°");
  snprintf(b, sizeof b, "подача %s · обратка %s", a, c2); set_txt(h_line, b);
  if (m->total_duty >= 0) { snprintf(b, sizeof b, "%d %%", m->total_duty); lv_bar_set_value(h_bar, m->total_duty, LV_ANIM_ON); }
  else { snprintf(b, sizeof b, "—"); lv_bar_set_value(h_bar, 0, LV_ANIM_OFF); }
  set_txt(h_pow, b);

  su_fmt_i(a, sizeof a, m->dhw, "°");
  su_fmt_i(c2, sizeof c2, m->dhw_sp, "°");
  snprintf(b, sizeof b, "из %s", c2);
  value_unit(w_val, w_unit, a, isnan(m->dhw_sp) ? "" : b, 8);
  int lvl = (isnan(m->dhw) || isnan(m->dhw_sp) || m->dhw_sp < 1) ? 0 : (int)LV_MIN(100, LV_MAX(0, (m->dhw - 15) * 100 / (m->dhw_sp - 15)));
  lv_bar_set_value(w_tank, lvl, LV_ANIM_ON);
  su_pill_set(w_pill, m->steril ? "стерилизация" : m->dhw_heat ? "нагрев" : "нагрет", m->steril ? C_WARN : m->dhw_heat ? C_HEAT : C_OK);

  su_fmt_t(a, sizeof a, m->outdoor, "°"); set_txt(o_val, a);
  if (isnan(m->outdoor) || isnan(m->fc_delta)) set_txt(o_sub, "прогноз —");
  else { su_fmt_t(c2, sizeof c2, m->outdoor + m->fc_delta, "°"); snprintf(b, sizeof b, "через 2–5 ч %s", c2); set_txt(o_sub, b); }
  lv_img_set_src(lv_obj_get_child(o_badge, 0), !isnan(m->outdoor) && m->outdoor < 0 ? &bn_i20_snowflake : &bn_i20_thermometersimple);
  }

  // комнаты
  int heating = 0, cnt = 0; float sum = 0;
  for (int i = 0; i < SCR_ZONES; i++) {
    tile_t* t = &rt[i];
    if (i >= m->nz || !m->z[i].name[0]) { lv_obj_add_flag(t->box, LV_OBJ_FLAG_HIDDEN); continue; }
    lv_obj_clear_flag(t->box, LV_OBJ_FLAG_HIDDEN);
    const scr_zone_t* z = &m->z[i];
    set_txt(t->name, z->name);
    su_fmt_t(a, sizeof a, z->air, "°"); set_txt(t->temp, a);
    su_set_role(t->temp, z->active ? C_INK : C_MUTED);
    su_fmt_i(a, sizeof a, z->floor_t, "°"); snprintf(b, sizeof b, "пол %s", a); set_txt(t->l1, b);
    int sp = su_pending(SCR_SET_ZONE1 + i, isnan(z->sp) ? -1 : (int)lroundf(z->sp * 10));
    if (sp < 0) set_txt(t->l2, "цель —"); else { su_fmt_t(a, sizeof a, sp / 10.0f, "°"); snprintf(b, sizeof b, "цель %s", a); set_txt(t->l2, b); }
    lv_obj_align(t->l1, LV_ALIGN_TOP_RIGHT, -16, 36);
    lv_obj_align(t->l2, LV_ALIGN_TOP_RIGHT, -16, 52);
    if (z->valve) lv_obj_clear_flag(t->heat, LV_OBJ_FLAG_HIDDEN); else lv_obj_add_flag(t->heat, LV_OBJ_FLAG_HIDDEN);
    if (z->valve) heating++;
    if (!isnan(z->air)) { sum += z->air; cnt++; }
  }
  if (cnt) { su_fmt_t(a, sizeof a, sum / cnt, "°"); snprintf(b, sizeof b, "Дом %s", a); } else snprintf(b, sizeof b, "Дом —");
  set_txt(sum_val, b);
  snprintf(b, sizeof b, heating ? "обогрев: %d из %d" : "всё прогрето", heating, m->nz); set_txt(sum_sub, b);
  su_zone_update(popup, m);

  // котельная
  su_fmt_i(a, sizeof a, m->kotel, "°"); set_txt(kc[0].val, a);
  su_fmt_i(a, sizeof a, m->kotel_sp, "°"); snprintf(b, sizeof b, "цель %s", a); set_txt(kc[0].s1, b);
  set_txt(kc[0].s2, m->flame ? "нагрев" : m->ot ? "ожидание" : "нет связи с котлом");
  su_set_role(kc[0].s2, m->flame ? C_HEAT : m->ot ? C_MUTED : C_BAD);
  su_fmt_i(a, sizeof a, m->supply, "°"); set_txt(kc[1].val, a);
  su_fmt_i(a, sizeof a, m->ret, "°"); snprintf(b, sizeof b, "обратка %s", a); set_txt(kc[1].s1, b);
  set_txt(kc[1].s2, m->floor_block ? "блокировка" : m->pump_floor ? "насос работает" : "насос стоит");
  su_set_role(kc[1].s2, m->floor_block ? C_WARN : m->pump_floor ? C_OK : C_MUTED);
  su_fmt_i(a, sizeof a, m->dhw, "°"); set_txt(kc[2].val, a);
  su_fmt_i(a, sizeof a, m->dhw_sp, "°"); snprintf(b, sizeof b, "цель %s", a); set_txt(kc[2].s1, b);
  set_txt(kc[2].s2, m->steril ? "стерилизация" : m->dhw_heat ? "нагрев" : "нагрет");
  su_set_role(kc[2].s2, m->steril ? C_WARN : m->dhw_heat ? C_HEAT : C_OK);
  int rc = su_pending(SCR_SET_RECIRC, m->recirc_min);
  if (rc > 0) { snprintf(a, sizeof a, "%d", rc); value_unit(kc[3].val, kc[3].unit, a, "мин", 6); }
  else value_unit(kc[3].val, kc[3].unit, "—", "", 6);
  set_txt(kc[3].s1, "интервал");
  set_txt(kc[3].s2, m->pump_rec ? "насос работает" : "ожидание");
  su_set_role(kc[3].s2, m->pump_rec ? C_OK : C_MUTED);
  for (int i = 0; i < 3; i++) {
    if (isnan(m->ph_v[i])) set_txt(ph_v[i], "—"); else { snprintf(b, sizeof b, "%d В", (int)lroundf(m->ph_v[i])); set_txt(ph_v[i], b); }
    if (isnan(m->ph_a[i])) { set_txt(ph_a[i], "L" ); lv_bar_set_value(ph_bar[i], 0, LV_ANIM_OFF); }
    else {
      su_fmt_t(a, sizeof a, m->ph_a[i], " А"); snprintf(b, sizeof b, "L%d · %s", i + 1, a); set_txt(ph_a[i], b);
      lv_bar_set_value(ph_bar[i], (int)LV_MIN(100, m->ph_a[i] * 4), LV_ANIM_ON);
    }
    if (isnan(m->ph_a[i])) { snprintf(b, sizeof b, "L%d", i + 1); set_txt(ph_a[i], b); }
  }
  if (m->vent_have) {
    su_fmt_i(a, sizeof a, m->vent_out, "°"); set_txt(kc[4].val, a);
    su_fmt_i(a, sizeof a, m->vent_in, "°"); snprintf(b, sizeof b, "приток %s", a); set_txt(kc[4].s1, b);
    snprintf(b, sizeof b, "скорость %d", m->vent_speed); set_txt(kc[4].s2, b);
  } else {
    set_txt(kc[4].val, "—"); set_txt(kc[4].s1, "подключится"); set_txt(kc[4].s2, "позже");
  }
  for (int i = 0; i < 5; i++) { lv_obj_align(kc[i].s1, LV_ALIGN_TOP_RIGHT, -16, 58); lv_obj_align(kc[i].s2, LV_ALIGN_TOP_RIGHT, -16, 75); }
}
