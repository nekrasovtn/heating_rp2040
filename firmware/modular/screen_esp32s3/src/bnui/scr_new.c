// Экран схемы, вид «Новый»: тёмные карточки, вкладки «Схема / Комнаты / Котельная / Настройки».
// Анимации умеренные: поток по трубе к отоплению, мерцание пламени, плавная смена вкладок.
#include "scr_ui.h"
#include <math.h>
#include <stdio.h>
#include <string.h>

#define TH (&SCR_DARK)
static lv_obj_t *scr, *lb_time, *pl_mode, *pl_bus, *pl_wifi, *tabs[4], *tabbtn[4];
// схема
static lv_obj_t *k_sub, *k_val, *k_sp, *k_flame, *d_sub, *d_val, *d_sp, *d_bar, *m_sub, *m_val, *r_sub, *r_pill, *r_pill_l;
static lv_obj_t *pipe, *pipe_node, *flow[3], *con_cap;
typedef struct { lv_obj_t *box, *name, *air, *flr, *dot; } tile_t;
static tile_t tile[SCR_ZONES];
// комнаты
typedef struct { lv_obj_t *box, *bar, *name, *sub, *air, *step, *sp; } zrow_t;
static zrow_t zrow[SCR_ZONES];
// котельная
static lv_obj_t *b_kot, *b_dhw, *b_floor, *b_out, *ph_l[3], *ph_bar[3], *v_l;
static bool g_flow_on, g_flame_on;
static scr_model_t M;

static lv_obj_t* tiny(lv_obj_t* p, const lv_font_t* f, lv_color_t c, int x, int y, const char* t) {
  lv_obj_t* l = su_label(p, f, c, t); lv_obj_set_pos(l, x, y); return l;
}
static lv_obj_t* pill(lv_obj_t* p, const char* t, lv_obj_t** lab) {
  lv_obj_t* o = lv_obj_create(p);
  lv_obj_remove_style_all(o);
  lv_obj_clear_flag(o, LV_OBJ_FLAG_SCROLLABLE | LV_OBJ_FLAG_CLICKABLE);
  lv_obj_set_size(o, LV_SIZE_CONTENT, 28);
  lv_obj_set_style_radius(o, 14, 0);
  lv_obj_set_style_pad_hor(o, 12, 0);
  lv_obj_set_style_bg_color(o, TH->card, 0);
  lv_obj_set_style_bg_opa(o, LV_OPA_COVER, 0);
  lv_obj_t* l = su_label(o, &bn_font_14, TH->muted, t);
  lv_obj_center(l);
  if (lab) *lab = l;
  return o;
}

// ---------- вкладки ----------
static int g_tab;
static void show_tab(int t) {
  g_tab = t;
  for (int i = 0; i < 4; i++) {
    if (i == t) {
      lv_obj_clear_flag(tabs[i], LV_OBJ_FLAG_HIDDEN);
      lv_anim_t a; lv_anim_init(&a);
      lv_anim_set_var(&a, tabs[i]); lv_anim_set_exec_cb(&a, su_anim_opa);
      lv_anim_set_values(&a, 60, 255); lv_anim_set_time(&a, 200);
      lv_anim_start(&a);
      lv_obj_add_state(tabbtn[i], LV_STATE_CHECKED);
    } else {
      lv_obj_add_flag(tabs[i], LV_OBJ_FLAG_HIDDEN);
      lv_obj_clear_state(tabbtn[i], LV_STATE_CHECKED);
    }
  }
}
static void tab_cb(lv_event_t* e) { show_tab((int)(intptr_t)lv_event_get_user_data(e)); }

// ---------- поток по трубе: три точки бегут слева направо ----------
static void flow_x(void* o, int32_t v) { lv_obj_set_x((lv_obj_t*)o, v); }
static void flow_set(bool on) {
  if (on == g_flow_on) return;
  g_flow_on = on;
  for (int i = 0; i < 3; i++) {
    lv_anim_del(flow[i], flow_x);
    if (on) {
      lv_obj_clear_flag(flow[i], LV_OBJ_FLAG_HIDDEN);
      lv_anim_t a; lv_anim_init(&a);
      lv_anim_set_var(&a, flow[i]); lv_anim_set_exec_cb(&a, flow_x);
      lv_anim_set_values(&a, 164, 306); lv_anim_set_time(&a, 1500);
      lv_anim_set_delay(&a, i * 500); lv_anim_set_repeat_count(&a, LV_ANIM_REPEAT_INFINITE);
      lv_anim_start(&a);
    } else lv_obj_add_flag(flow[i], LV_OBJ_FLAG_HIDDEN);
  }
  lv_obj_set_style_line_color(pipe, on ? TH->heat : TH->line, 0);
  lv_obj_set_style_border_color(pipe_node, on ? TH->heat : TH->line, 0);
}

// ---------- комнаты: уставка ----------
static void zstep_cb(lv_event_t* e) {
  int code = (int)(intptr_t)lv_event_get_user_data(e);    // (зона+1) * знак
  int z = (code > 0 ? code : -code) - 1;
  int cur = su_pending(SCR_SET_ZONE1 + z, !isnan(M.z[z].sp) ? (int)lroundf(M.z[z].sp * 10) : 210);
  int v = cur + (code > 0 ? 5 : -5);
  if (v < 50) v = 50;
  if (v > 350) v = 350;
  su_change(SCR_SET_ZONE1 + z, v);
  char b[16]; su_fmt_t(b, sizeof b, v / 10.0f, "°");
  lv_label_set_text(zrow[z].sp, b);
  lv_obj_set_style_text_color(zrow[z].sp, TH->heat, 0);
}

static lv_obj_t* make_tab(void) {
  lv_obj_t* t = lv_obj_create(scr);
  lv_obj_remove_style_all(t);
  lv_obj_set_pos(t, 0, 56);
  lv_obj_set_size(t, 480, 356);
  lv_obj_clear_flag(t, LV_OBJ_FLAG_SCROLLABLE);
  return t;
}

lv_obj_t* sn_create(void) {
  char b[16];
  scr = lv_obj_create(NULL);
  lv_obj_clear_flag(scr, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_set_style_bg_color(scr, TH->bg1, 0);
  lv_obj_set_style_bg_grad_color(scr, TH->bg2, 0);
  lv_obj_set_style_bg_grad_dir(scr, LV_GRAD_DIR_VER, 0);

  lb_time = tiny(scr, &bn_font_28, TH->ink, 18, 12, "--:--");
  pl_wifi = pill(scr, "Wi-Fi", NULL); lv_obj_align(pl_wifi, LV_ALIGN_TOP_RIGHT, -14, 16);
  pl_bus = pill(scr, "шина", NULL); lv_obj_align_to(pl_bus, pl_wifi, LV_ALIGN_OUT_LEFT_MID, -6, 0);
  pl_mode = pill(scr, "зима", NULL); lv_obj_align_to(pl_mode, pl_bus, LV_ALIGN_OUT_LEFT_MID, -6, 0);

  for (int i = 0; i < 4; i++) tabs[i] = make_tab();

  // ===== Схема =====
  lv_obj_t* T = tabs[0];
  lv_obj_t* c = su_card(T, TH, 12, 4, 150, 104);
  tiny(c, &bn_font_16, TH->ink, 0, 0, "Газовый котёл");
  k_sub = tiny(c, &bn_font_14, TH->muted, 0, 20, "");
  k_val = tiny(c, &bn_font_28, TH->heat, 0, 44, "—");
  k_sp = tiny(c, &bn_font_14, TH->muted, 72, 56, "");
  k_flame = su_icon(c, &bn_ic_flame, TH->heat); lv_obj_align(k_flame, LV_ALIGN_BOTTOM_RIGHT, 0, 0);

  con_cap = su_label(T, &bn_font_14, TH->muted, "на отопление");
  lv_obj_set_pos(con_cap, 190, 10);
  static lv_point_t pp[2] = {{162, 56}, {318, 56}};
  pipe = lv_line_create(T);
  lv_line_set_points(pipe, pp, 2);
  lv_obj_set_style_line_width(pipe, 4, 0);
  lv_obj_set_style_line_dash_width(pipe, 8, 0);
  lv_obj_set_style_line_dash_gap(pipe, 6, 0);
  lv_obj_set_style_line_color(pipe, TH->line, 0);
  pipe_node = su_dot(T, 44, TH->bg1);
  lv_obj_set_pos(pipe_node, 218, 34);
  lv_obj_set_style_border_width(pipe_node, 2, 0);
  lv_obj_set_style_border_color(pipe_node, TH->line, 0);
  lv_obj_t* pi = su_icon(pipe_node, &bn_ic_pump, TH->muted); lv_obj_center(pi);
  for (int i = 0; i < 3; i++) { flow[i] = su_dot(T, 8, TH->heat); lv_obj_set_pos(flow[i], 164, 52); lv_obj_add_flag(flow[i], LV_OBJ_FLAG_HIDDEN); }
  lv_obj_move_foreground(pipe_node);

  c = su_card(T, TH, 318, 4, 150, 104);
  tiny(c, &bn_font_16, TH->ink, 0, 0, "Бойлер ГВС");
  d_sub = tiny(c, &bn_font_14, TH->muted, 0, 20, "");
  d_val = tiny(c, &bn_font_28, TH->ink, 0, 40, "—");
  d_sp = tiny(c, &bn_font_14, TH->muted, 72, 52, "");
  d_bar = lv_bar_create(c);
  lv_obj_set_size(d_bar, 126, 6); lv_obj_set_pos(d_bar, 0, 74);
  lv_bar_set_range(d_bar, 0, 100);
  lv_obj_set_style_bg_color(d_bar, TH->line, LV_PART_MAIN);
  lv_obj_set_style_bg_color(d_bar, TH->heat, LV_PART_INDICATOR);

  c = su_card(T, TH, 12, 116, 224, 84);
  tiny(c, &bn_font_16, TH->ink, 0, 0, "Смесительный узел");
  m_sub = tiny(c, &bn_font_14, TH->muted, 0, 20, "");
  m_val = tiny(c, &bn_font_28, TH->heat, 0, 34, "—");
  tiny(c, &bn_font_14, TH->muted, 76, 46, "в пол");

  c = su_card(T, TH, 244, 116, 224, 84);
  tiny(c, &bn_font_16, TH->ink, 0, 0, "Рециркуляция");
  r_sub = tiny(c, &bn_font_14, TH->muted, 0, 20, "");
  r_pill = pill(c, "ждёт", &r_pill_l); lv_obj_align(r_pill, LV_ALIGN_BOTTOM_RIGHT, 0, 0);
  lv_obj_set_style_bg_color(r_pill, TH->bg1, 0);

  for (int i = 0; i < SCR_ZONES; i++) {
    int col = i % 3, rw = i / 3;
    tile_t* t = &tile[i];
    t->box = su_card(T, TH, 12 + col * 154, 208 + rw * 50, 148, 44);
    lv_obj_set_style_pad_all(t->box, 0, 0);
    lv_obj_set_style_radius(t->box, 14, 0);
    t->name = tiny(t->box, &bn_font_14, TH->muted, 10, 3, "");
    lv_obj_set_width(t->name, 110); lv_label_set_long_mode(t->name, LV_LABEL_LONG_DOT); lv_obj_set_height(t->name, lv_font_get_line_height(lv_obj_get_style_text_font(t->name, 0)));
    t->air = tiny(t->box, &bn_font_20, TH->ink, 10, 19, "—");
    t->flr = su_label(t->box, &bn_font_14, TH->muted, ""); lv_obj_align(t->flr, LV_ALIGN_BOTTOM_RIGHT, -10, -5);
    t->dot = su_dot(t->box, 8, TH->heat); lv_obj_align(t->dot, LV_ALIGN_TOP_RIGHT, -10, 8);
  }

  // ===== Комнаты =====
  T = tabs[1];
  lv_obj_t* list = lv_obj_create(T);
  lv_obj_remove_style_all(list);
  lv_obj_set_pos(list, 12, 4); lv_obj_set_size(list, 456, 348);
  lv_obj_set_flex_flow(list, LV_FLEX_FLOW_COLUMN);
  lv_obj_set_style_pad_row(list, 8, 0);
  lv_obj_set_scroll_dir(list, LV_DIR_VER);
  for (int i = 0; i < SCR_ZONES; i++) {
    zrow_t* z = &zrow[i];
    z->box = su_card(list, TH, 0, 0, 456, 64);
    lv_obj_set_style_pad_all(z->box, 0, 0);
    z->bar = lv_obj_create(z->box);
    lv_obj_remove_style_all(z->bar);
    lv_obj_set_size(z->bar, 4, 40); lv_obj_set_pos(z->bar, 10, 12);
    lv_obj_set_style_radius(z->bar, 2, 0);
    lv_obj_set_style_bg_opa(z->bar, LV_OPA_COVER, 0);
    lv_obj_set_style_bg_color(z->bar, TH->line, 0);
    z->name = tiny(z->box, &bn_font_16, TH->ink, 24, 12, "");
    lv_obj_set_width(z->name, 150); lv_label_set_long_mode(z->name, LV_LABEL_LONG_DOT); lv_obj_set_height(z->name, lv_font_get_line_height(lv_obj_get_style_text_font(z->name, 0)));
    z->sub = tiny(z->box, &bn_font_14, TH->muted, 24, 34, "");
    lv_obj_set_width(z->sub, 150); lv_label_set_long_mode(z->sub, LV_LABEL_LONG_DOT); lv_obj_set_height(z->sub, lv_font_get_line_height(lv_obj_get_style_text_font(z->sub, 0)));
    z->air = su_label(z->box, &bn_font_28, TH->ink, "—"); lv_obj_align(z->air, LV_ALIGN_RIGHT_MID, -168, 0);
    z->step = lv_obj_create(z->box);
    lv_obj_remove_style_all(z->step);
    lv_obj_clear_flag(z->step, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_set_size(z->step, 148, 44);
    lv_obj_align(z->step, LV_ALIGN_RIGHT_MID, -10, 0);
    lv_obj_set_style_radius(z->step, 22, 0);
    lv_obj_set_style_bg_color(z->step, TH->bg1, 0);
    lv_obj_set_style_bg_opa(z->step, LV_OPA_COVER, 0);
    for (int k = 0; k < 2; k++) {
      lv_obj_t* bt = lv_btn_create(z->step);
      lv_obj_remove_style_all(bt);
      lv_obj_set_size(bt, 46, 44);
      lv_obj_align(bt, k ? LV_ALIGN_RIGHT_MID : LV_ALIGN_LEFT_MID, 0, 0);
      lv_obj_set_style_radius(bt, 22, 0);
      lv_obj_set_style_bg_color(bt, TH->accent, LV_STATE_PRESSED);
      lv_obj_set_style_bg_opa(bt, 80, LV_STATE_PRESSED);
      lv_obj_t* l = su_label(bt, &bn_font_28, TH->ink, k ? "+" : "−"); lv_obj_center(l);
      lv_obj_add_event_cb(bt, zstep_cb, LV_EVENT_CLICKED, (void*)(intptr_t)(k ? (i + 1) : -(i + 1)));
    }
    z->sp = su_label(z->step, &bn_font_20, TH->ink, "—"); lv_obj_center(z->sp);
  }

  // ===== Котельная =====
  T = tabs[2];
  c = su_card(T, TH, 12, 4, 224, 118);
  lv_obj_t* ic = su_icon(c, &bn_ic_flame, TH->heat); lv_obj_set_pos(ic, 0, 0);
  tiny(c, &bn_font_16, TH->ink, 32, 2, "Котёл");
  b_kot = tiny(c, &bn_font_14, TH->muted, 0, 30, "");
  c = su_card(T, TH, 244, 4, 224, 118);
  ic = su_icon(c, &bn_ic_drop, TH->cool); lv_obj_set_pos(ic, 0, 0);
  tiny(c, &bn_font_16, TH->ink, 32, 2, "Бойлер ГВС");
  b_dhw = tiny(c, &bn_font_14, TH->muted, 0, 30, "");
  c = su_card(T, TH, 12, 130, 224, 96);
  ic = su_icon(c, &bn_ic_house, TH->heat); lv_obj_set_pos(ic, 0, 0);
  tiny(c, &bn_font_16, TH->ink, 32, 2, "Тёплый пол");
  b_floor = tiny(c, &bn_font_14, TH->muted, 0, 30, "");
  c = su_card(T, TH, 244, 130, 224, 96);
  ic = su_icon(c, &bn_ic_thermo, TH->cool); lv_obj_set_pos(ic, 0, 0);
  tiny(c, &bn_font_16, TH->ink, 32, 2, "Улица");
  b_out = tiny(c, &bn_font_14, TH->muted, 0, 30, "");
  c = su_card(T, TH, 12, 234, 456, 64);
  ic = su_icon(c, &bn_ic_bolt, lv_color_hex(0xe9c46a)); lv_obj_set_pos(ic, 0, 8);
  for (int i = 0; i < 3; i++) {
    snprintf(b, sizeof b, "L%d", i + 1);
    tiny(c, &bn_font_14, TH->muted, 36 + i * 136, 0, b);
    ph_l[i] = tiny(c, &bn_font_16, TH->ink, 58 + i * 136, -2, "—");
    ph_bar[i] = lv_bar_create(c);
    lv_obj_set_size(ph_bar[i], 118, 6); lv_obj_set_pos(ph_bar[i], 36 + i * 136, 28);
    lv_bar_set_range(ph_bar[i], 0, 320);       // 0..32 А
    lv_obj_set_style_bg_color(ph_bar[i], TH->line, LV_PART_MAIN);
    lv_obj_set_style_bg_color(ph_bar[i], lv_color_hex(0xe9c46a), LV_PART_INDICATOR);
    lv_obj_set_style_anim_time(ph_bar[i], 400, 0);
  }
  c = su_card(T, TH, 12, 306, 456, 46);
  ic = su_icon(c, &bn_ic_fan, TH->muted); lv_obj_set_pos(ic, 0, -2);
  tiny(c, &bn_font_16, TH->ink, 32, 0, "Вентиляция");
  v_l = su_label(c, &bn_font_14, TH->muted, "подключится позже"); lv_obj_align(v_l, LV_ALIGN_RIGHT_MID, 0, 0);

  // ===== Настройки =====
  T = tabs[3];
  lv_obj_t* sc = lv_obj_create(T);
  lv_obj_remove_style_all(sc);
  lv_obj_set_pos(sc, 18, 0); lv_obj_set_size(sc, 444, 352);
  lv_obj_set_scroll_dir(sc, LV_DIR_VER);
  su_settings_build(sc, TH);

  // ===== панель вкладок =====
  lv_obj_t* bar = su_card(scr, TH, 12, 416, 456, 54);
  lv_obj_set_style_pad_all(bar, 6, 0);
  lv_obj_set_flex_flow(bar, LV_FLEX_FLOW_ROW);
  lv_obj_set_style_pad_column(bar, 4, 0);
  static const char* names[4] = {"Схема", "Комнаты", "Котельная", "Настройки"};
  for (int i = 0; i < 4; i++) {
    lv_obj_t* bt = lv_btn_create(bar);
    lv_obj_remove_style_all(bt);
    lv_obj_set_flex_grow(bt, 1);
    lv_obj_set_height(bt, 40);
    lv_obj_set_style_radius(bt, 14, 0);
    lv_obj_set_style_bg_color(bt, lv_color_hex(0x334055), LV_STATE_CHECKED);
    lv_obj_set_style_bg_opa(bt, LV_OPA_COVER, LV_STATE_CHECKED);
    lv_obj_t* l = su_label(bt, &bn_font_14, TH->ink, names[i]); lv_obj_center(l);
    lv_obj_add_event_cb(bt, tab_cb, LV_EVENT_CLICKED, (void*)(intptr_t)i);
    tabbtn[i] = bt;
  }
  show_tab(0);
  return scr;
}

static void pill_state(lv_obj_t* p, bool ok, const char* t) {
  lv_obj_t* l = lv_obj_get_child(p, 0);
  lv_label_set_text(l, t);
  lv_obj_set_style_text_color(l, ok ? TH->ok : TH->bad, 0);
}

void sn_update(const scr_model_t* m) {
  char b[96], t1[16], t2[16];
  M = *m;
  if (m->minute >= 0) { snprintf(b, sizeof b, "%02d:%02d", m->minute / 60, m->minute % 60); lv_label_set_text(lb_time, b); }
  lv_label_set_text(lv_obj_get_child(pl_mode, 0), m->summer ? "лето" : "зима");
  pill_state(pl_bus, m->link, "шина");
  pill_state(pl_wifi, m->wifi, "Wi-Fi");
  lv_obj_align(pl_wifi, LV_ALIGN_TOP_RIGHT, -14, 16);
  lv_obj_align_to(pl_bus, pl_wifi, LV_ALIGN_OUT_LEFT_MID, -6, 0);
  lv_obj_align_to(pl_mode, pl_bus, LV_ALIGN_OUT_LEFT_MID, -6, 0);

  // котёл
  lv_label_set_text(k_sub, !m->ext ? (m->flame ? "работает" : "ждёт") : m->flame ? "горелка горит" : m->demand ? "запрос тепла" : m->ot ? "ждёт" : "без OpenTherm");
  su_fmt_i(t1, sizeof t1, m->kotel, "°"); lv_label_set_text(k_val, t1);
  if (!isnan(m->kotel_sp)) { su_fmt_i(t2, sizeof t2, m->kotel_sp, "°"); snprintf(b, sizeof b, "→ %s", t2); } else b[0] = 0;
  lv_label_set_text(k_sp, b);
  lv_obj_align_to(k_sp, k_val, LV_ALIGN_OUT_RIGHT_BOTTOM, 6, -6);
  if (m->flame != g_flame_on) { g_flame_on = m->flame; su_pulse(k_flame, su_anim_opa, 140, 255, 380, m->flame); if (!m->flame) lv_obj_set_style_opa(k_flame, 90, 0); }
  flow_set(!m->summer && (m->pump_floor || m->demand));

  // бойлер
  lv_label_set_text(d_sub, m->steril ? "стерилизация" : m->dhw_heat ? "греется" : "готов");
  su_fmt_i(t1, sizeof t1, m->dhw, "°"); lv_label_set_text(d_val, t1);
  if (!isnan(m->dhw_sp)) { su_fmt_i(t2, sizeof t2, m->dhw_sp, "°"); snprintf(b, sizeof b, "из %s", t2); } else b[0] = 0;
  lv_label_set_text(d_sp, b);
  lv_obj_align_to(d_sp, d_val, LV_ALIGN_OUT_RIGHT_BOTTOM, 6, -6);
  int pct = (!isnan(m->dhw) && !isnan(m->dhw_sp) && m->dhw_sp > 10) ? (int)lroundf(m->dhw / m->dhw_sp * 100) : 0;
  lv_bar_set_value(d_bar, pct > 100 ? 100 : pct < 0 ? 0 : pct, LV_ANIM_ON);

  // смеситель и рециркуляция
  lv_label_set_text(m_sub, m->floor_block ? "пол ждёт бойлер" : m->pump_floor ? "насос работает" : "насос стоит");
  su_fmt_i(t1, sizeof t1, m->supply, "°"); lv_label_set_text(m_val, t1);
  if (m->recirc_min > 0) snprintf(b, sizeof b, "каждые %d мин", m->recirc_min); else snprintf(b, sizeof b, "по расписанию");
  lv_label_set_text(r_sub, b);
  lv_label_set_text(r_pill_l, m->pump_rec ? "работает" : "ждёт");
  lv_obj_set_style_text_color(r_pill_l, m->pump_rec ? TH->heat : TH->muted, 0);

  // комнаты: плитки и список
  for (int i = 0; i < SCR_ZONES; i++) {
    const scr_zone_t* z = &m->z[i];
    bool show = i < m->nz && z->active;
    tile_t* t = &tile[i]; zrow_t* r = &zrow[i];
    if (!show) { lv_obj_add_flag(t->box, LV_OBJ_FLAG_HIDDEN); lv_obj_add_flag(r->box, LV_OBJ_FLAG_HIDDEN); continue; }
    lv_obj_clear_flag(t->box, LV_OBJ_FLAG_HIDDEN); lv_obj_clear_flag(r->box, LV_OBJ_FLAG_HIDDEN);
    lv_label_set_text(t->name, z->name);
    su_fmt_t(t1, sizeof t1, !isnan(z->air) ? z->air : z->floor_t, "°"); lv_label_set_text(t->air, t1);
    if (!isnan(z->floor_t) && !isnan(z->air)) { su_fmt_i(t2, sizeof t2, z->floor_t, "°"); snprintf(b, sizeof b, "пол %s", t2); } else b[0] = 0;
    lv_label_set_text(t->flr, b);
    if (z->valve) lv_obj_clear_flag(t->dot, LV_OBJ_FLAG_HIDDEN); else lv_obj_add_flag(t->dot, LV_OBJ_FLAG_HIDDEN);
    lv_obj_set_style_border_color(t->box, z->valve ? TH->heat : TH->line, 0);

    lv_label_set_text(r->name, z->name);
    lv_obj_set_style_bg_color(r->bar, z->valve ? TH->heat : TH->line, 0);
    if (!isnan(z->floor_t)) { su_fmt_t(t2, sizeof t2, z->floor_t, "°"); snprintf(b, sizeof b, "%s · пол %s", z->valve ? "греет" : "ожидание", t2); }
    else snprintf(b, sizeof b, "%s", z->valve ? "греет" : "ожидание");
    lv_label_set_text(r->sub, b);
    su_fmt_t(t1, sizeof t1, !isnan(z->air) ? z->air : z->floor_t, "°"); lv_label_set_text(r->air, t1);
    if (z->sp_edit) lv_obj_clear_flag(r->step, LV_OBJ_FLAG_HIDDEN); else lv_obj_add_flag(r->step, LV_OBJ_FLAG_HIDDEN);
    int pv = su_pending(SCR_SET_ZONE1 + i, -1);
    if (pv >= 0) { su_fmt_t(t2, sizeof t2, pv / 10.0f, "°"); lv_obj_set_style_text_color(r->sp, TH->heat, 0); }
    else { su_fmt_t(t2, sizeof t2, z->sp, "°"); lv_obj_set_style_text_color(r->sp, TH->ink, 0); }
    lv_label_set_text(r->sp, t2);
  }

  // котельная
  su_fmt_i(t1, sizeof t1, m->kotel, "°"); su_fmt_i(t2, sizeof t2, m->kotel_sp, "°");
  snprintf(b, sizeof b, "вода %s · уставка %s\n%s\n%s", t1, t2, m->flame ? "горелка горит" : m->demand ? "запрос тепла передан" : "горелка не горит",
           m->ext ? (m->ot ? "OpenTherm: связь есть" : "OpenTherm: нет связи") : "");
  lv_label_set_text(b_kot, b);
  su_fmt_i(t1, sizeof t1, m->dhw, "°"); su_fmt_i(t2, sizeof t2, m->dhw_sp, "°");
  snprintf(b, sizeof b, "%s из %s\n%s\n%s", t1, t2, m->dhw_heat ? "греется" : "готов", m->steril ? "идёт стерилизация" : m->dhw_prio ? "приоритет ГВС" : "");
  lv_label_set_text(b_dhw, b);
  su_fmt_i(t1, sizeof t1, m->supply, "°"); su_fmt_i(t2, sizeof t2, m->ret, "°");
  if (m->total_duty >= 0) snprintf(b, sizeof b, "подача %s · обратка %s\nмощность дома %d %%", t1, t2, m->total_duty);
  else snprintf(b, sizeof b, "подача %s · обратка %s", t1, t2);
  lv_label_set_text(b_floor, b);
  su_fmt_t(t1, sizeof t1, m->outdoor, "°");
  if (!isnan(m->fc_delta) && !isnan(m->outdoor)) { su_fmt_i(t2, sizeof t2, m->outdoor + m->fc_delta, "°"); snprintf(b, sizeof b, "сейчас %s\nчерез 2-5 ч %s", t1, t2); }
  else snprintf(b, sizeof b, "сейчас %s", t1);
  lv_label_set_text(b_out, b);
  for (int i = 0; i < 3; i++) {
    if (isnan(m->ph_v[i]) && isnan(m->ph_a[i])) snprintf(b, sizeof b, "—");
    else { su_fmt_i(t1, sizeof t1, m->ph_v[i], " В"); su_fmt_t(t2, sizeof t2, m->ph_a[i], " А"); snprintf(b, sizeof b, "%s · %s", t1, t2); }
    lv_label_set_text(ph_l[i], b);
    lv_bar_set_value(ph_bar[i], isnan(m->ph_a[i]) ? 0 : (int)lroundf(m->ph_a[i] * 10), LV_ANIM_ON);
  }
  if (m->vent_have) { su_fmt_i(t1, sizeof t1, m->vent_in, "°"); su_fmt_i(t2, sizeof t2, m->vent_out, "°"); snprintf(b, sizeof b, "приток %s · вытяжка %s · %d %%", t1, t2, m->vent_speed); lv_label_set_text(v_l, b); }
  else lv_label_set_text(v_l, "подключится позже");
}

#ifdef BN_HOST_TEST
void sn_test_tab(int t) { show_tab(t); }
#endif
