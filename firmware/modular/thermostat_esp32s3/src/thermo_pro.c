// Вид «Продвинутый» термостата: тёмный фон с мягким свечением, крупная дуга уставки,
// тонкая внутренняя дуга - сколько сейчас в комнате, воздух и пол вместе, карточки
// «Улица / Котёл / Мощность». Анимации: плавная смена чисел и дуг, «дыхание» свечения
// при нагреве, мерцание пламени, когда горит котёл.
#include "thermo_ui.h"
#include <math.h>
#include <stdio.h>
#include <string.h>

LV_FONT_DECLARE(bn_font_16)
LV_FONT_DECLARE(bn_font_20)
LV_FONT_DECLARE(bn_font_28)
LV_FONT_DECLARE(bn_font_44)
LV_FONT_DECLARE(bn_font_big)
LV_IMG_DECLARE(bn_ic_flame)
LV_IMG_DECLARE(bn_ic_thermo)
LV_IMG_DECLARE(bn_ic_bolt)
LV_IMG_DECLARE(bn_ic_snow)

#define SP_MIN   10.0f
#define SP_MAX   30.0f
#define SP_STEP  0.5f
#define CX 240
#define CY 214
#define C_BG1    lv_color_hex(0x0d131c)
#define C_BG2    lv_color_hex(0x172131)
#define C_INK    lv_color_hex(0xeef2f7)
#define C_MUTED  lv_color_hex(0x8d9aad)
#define C_TRACK  lv_color_hex(0x253042)
#define C_HEAT   lv_color_hex(0xf08a4b)
#define C_COOL   lv_color_hex(0x6f9bd1)
#define C_OK     lv_color_hex(0x63c08a)
#define C_BAD    lv_color_hex(0xe0675a)
#define C_GLASS  lv_color_hex(0xffffff)

static lv_obj_t *scr, *glow1, *glow2, *lb_name, *lb_time, *dot, *arc, *arc_now, *lb_cap, *lb_air, *lb_sp, *pill, *lb_pill;
static lv_obj_t *c_out_v, *c_out_s, *c_kot_v, *c_kot_s, *c_pwr_v, *c_pwr_s, *ic_flame, *ic_out, *picker;
static float g_sp = NAN, g_local = NAN;
static uint32_t g_edit_ms;
static int g_air10 = 0x7fffffff;      // показанное значение (для плавной смены)
static bool g_heat_anim, g_flame_anim;
static lv_color_t g_tone;

static void fmt_t(char* b, size_t n, float t, const char* suffix) {
  if (isnan(t)) { snprintf(b, n, "—%s", suffix); return; }
  int t10 = (int)lroundf(t * 10.0f);
  snprintf(b, n, "%s%d,%d%s", t10 < 0 ? "−" : "", abs(t10) / 10, abs(t10) % 10, suffix);
}
static void fmt_i(char* b, size_t n, float t, const char* suffix) {
  if (isnan(t)) { snprintf(b, n, "—%s", suffix); return; }
  int v = (int)lroundf(t);
  snprintf(b, n, "%s%d%s", v < 0 ? "−" : "", abs(v), suffix);
}

// ---------- анимации ----------
static void anim_arc(void* o, int32_t v) { lv_arc_set_value((lv_obj_t*)o, (int16_t)v); }
static void anim_opa(void* o, int32_t v) { lv_obj_set_style_opa((lv_obj_t*)o, (lv_opa_t)v, 0); }
static void anim_bg_opa(void* o, int32_t v) { lv_obj_set_style_bg_opa((lv_obj_t*)o, (lv_opa_t)v, 0); }
static void anim_air(void* o, int32_t v) {
  char b[16]; fmt_t(b, sizeof b, v / 10.0f, "°");
  lv_label_set_text((lv_obj_t*)o, b);
}
static void arc_to(lv_obj_t* a, int v) {
  lv_anim_del(a, anim_arc);
  int cur = lv_arc_get_value(a);
  if (cur == v) return;
  lv_anim_t x; lv_anim_init(&x);
  lv_anim_set_var(&x, a); lv_anim_set_exec_cb(&x, anim_arc);
  lv_anim_set_values(&x, cur, v); lv_anim_set_time(&x, 450);
  lv_anim_set_path_cb(&x, lv_anim_path_ease_out);
  lv_anim_start(&x);
}
static void pulse(lv_obj_t* o, lv_anim_exec_xcb_t cb, int from, int to, int ms, bool on) {
  lv_anim_del(o, cb);
  if (!on) return;
  lv_anim_t x; lv_anim_init(&x);
  lv_anim_set_var(&x, o); lv_anim_set_exec_cb(&x, cb);
  lv_anim_set_values(&x, from, to); lv_anim_set_time(&x, ms);
  lv_anim_set_playback_time(&x, ms); lv_anim_set_repeat_count(&x, LV_ANIM_REPEAT_INFINITE);
  lv_anim_set_path_cb(&x, lv_anim_path_ease_in_out);
  lv_anim_start(&x);
}

// ---------- уставка ----------
static void show_sp(float sp, bool editing) {
  char b[32], t[16];
  if (isnan(sp)) { lv_label_set_text(lb_sp, "цель —"); return; }
  fmt_t(t, sizeof t, sp, "°");
  snprintf(b, sizeof b, editing ? "новая цель %s" : "цель %s", t);
  lv_label_set_text(lb_sp, b);
  lv_obj_set_style_text_color(lb_sp, editing ? C_HEAT : C_MUTED, 0);
  arc_to(arc, (int)lroundf((sp - SP_MIN) * 2));
}
static void commit_cb(lv_timer_t* t) {
  (void)t;
  if (isnan(g_local) || lv_tick_elaps(g_edit_ms) < 1800) return;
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
  lv_anim_del(arc, anim_arc);
  g_local = SP_MIN + lv_arc_get_value(arc) / 2.0f; g_edit_ms = lv_tick_get();
  char b[32], t[16]; fmt_t(t, sizeof t, g_local, "°");
  snprintf(b, sizeof b, "новая цель %s", t);
  lv_label_set_text(lb_sp, b);
  lv_obj_set_style_text_color(lb_sp, C_HEAT, 0);
}
static void name_long_cb(lv_event_t* e) { (void)e; thermo_picker_show(picker); }

// ---------- построение ----------
static lv_obj_t* glass(lv_obj_t* p, int x, int y, int w, int h, int r) {
  lv_obj_t* o = lv_obj_create(p);
  lv_obj_remove_style_all(o);
  lv_obj_clear_flag(o, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_set_pos(o, x, y); lv_obj_set_size(o, w, h);
  lv_obj_set_style_radius(o, r, 0);
  lv_obj_set_style_bg_color(o, C_GLASS, 0);
  lv_obj_set_style_bg_opa(o, 16, 0);
  lv_obj_set_style_border_color(o, C_GLASS, 0);
  lv_obj_set_style_border_opa(o, 26, 0);
  lv_obj_set_style_border_width(o, 1, 0);
  return o;
}
static lv_obj_t* label(lv_obj_t* p, const lv_font_t* f, lv_color_t c, const char* t) {
  lv_obj_t* l = lv_label_create(p);
  lv_obj_set_style_text_font(l, f, 0);
  lv_obj_set_style_text_color(l, c, 0);
  lv_label_set_text(l, t);
  return l;
}
static lv_obj_t* icon(lv_obj_t* p, const lv_img_dsc_t* src, lv_color_t c) {
  lv_obj_t* i = lv_img_create(p);
  lv_img_set_src(i, src);
  lv_obj_set_style_img_recolor(i, c, 0);
  lv_obj_set_style_img_recolor_opa(i, LV_OPA_COVER, 0);
  return i;
}
static void card(lv_obj_t* p, int x, const char* title, const lv_img_dsc_t* ic, lv_color_t icc, lv_obj_t** val, lv_obj_t** sub, lv_obj_t** ico) {
  lv_obj_t* c = glass(p, x, 380, 140, 90, 20);
  lv_obj_t* i = icon(c, ic, icc);
  lv_obj_set_pos(i, 10, 6);
  lv_obj_t* t = label(c, &bn_font_16, C_MUTED, title);
  lv_obj_set_pos(t, 38, 7);
  *val = label(c, &bn_font_28, C_INK, "—");
  lv_obj_set_pos(*val, 14, 28);
  *sub = label(c, &bn_font_16, C_MUTED, "");
  lv_obj_set_width(*sub, 120);
  lv_label_set_long_mode(*sub, LV_LABEL_LONG_DOT); lv_obj_set_height(*sub, lv_font_get_line_height(lv_obj_get_style_text_font(*sub, 0)));
  lv_obj_set_pos(*sub, 14, 64);
  if (ico) *ico = i;
}
static lv_obj_t* round_btn(lv_obj_t* p, const char* t, int x, intptr_t dir) {
  lv_obj_t* b = lv_btn_create(p);
  lv_obj_remove_style_all(b);
  lv_obj_set_pos(b, x, 300); lv_obj_set_size(b, 76, 76);
  lv_obj_set_style_radius(b, LV_RADIUS_CIRCLE, 0);
  lv_obj_set_style_bg_color(b, C_GLASS, 0);
  lv_obj_set_style_bg_opa(b, 20, 0);
  lv_obj_set_style_bg_opa(b, 60, LV_STATE_PRESSED);
  lv_obj_set_style_border_color(b, C_GLASS, 0);
  lv_obj_set_style_border_opa(b, 40, 0);
  lv_obj_set_style_border_width(b, 1, 0);
  lv_obj_set_style_transform_width(b, -4, LV_STATE_PRESSED);
  lv_obj_set_style_transform_height(b, -4, LV_STATE_PRESSED);
  lv_obj_t* l = label(b, &bn_font_44, C_INK, t);
  lv_obj_center(l);
  lv_obj_add_event_cb(b, step_cb, LV_EVENT_CLICKED, (void*)dir);
  return b;
}
static lv_obj_t* glow(lv_obj_t* p, int d, lv_opa_t opa) {
  lv_obj_t* g = lv_obj_create(p);
  lv_obj_remove_style_all(g);
  lv_obj_clear_flag(g, LV_OBJ_FLAG_CLICKABLE | LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_set_size(g, d, d);
  lv_obj_set_pos(g, CX - d / 2, CY - d / 2);
  lv_obj_set_style_radius(g, LV_RADIUS_CIRCLE, 0);
  lv_obj_set_style_bg_color(g, C_COOL, 0);
  lv_obj_set_style_bg_opa(g, opa, 0);
  return g;
}

lv_obj_t* t2_create(void) {
  scr = lv_obj_create(NULL);
  lv_obj_clear_flag(scr, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_set_style_bg_color(scr, C_BG1, 0);
  lv_obj_set_style_bg_grad_color(scr, C_BG2, 0);
  lv_obj_set_style_bg_grad_dir(scr, LV_GRAD_DIR_VER, 0);

  glow1 = glow(scr, 380, 14);          // мягкое свечение за дугой: два круга - «размытый» край
  glow2 = glow(scr, 300, 18);

  lb_name = label(scr, &bn_font_28, C_INK, "Комната");
  lv_obj_set_pos(lb_name, 24, 18);
  lv_obj_set_width(lb_name, 320);
  lv_label_set_long_mode(lb_name, LV_LABEL_LONG_DOT); lv_obj_set_height(lb_name, lv_font_get_line_height(lv_obj_get_style_text_font(lb_name, 0)));
  lv_obj_add_flag(lb_name, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_add_event_cb(lb_name, name_long_cb, LV_EVENT_LONG_PRESSED, NULL);
  lb_time = label(scr, &bn_font_20, C_MUTED, "");
  lv_obj_align(lb_time, LV_ALIGN_TOP_RIGHT, -24, 24);
  dot = lv_obj_create(scr);
  lv_obj_remove_style_all(dot);
  lv_obj_set_size(dot, 8, 8);
  lv_obj_set_style_radius(dot, 4, 0);
  lv_obj_set_style_bg_opa(dot, LV_OPA_COVER, 0);
  lv_obj_set_style_bg_color(dot, C_OK, 0);
  lv_obj_align_to(dot, lb_time, LV_ALIGN_OUT_LEFT_MID, -8, 0);

  arc = lv_arc_create(scr);
  lv_obj_set_size(arc, 330, 330);
  lv_obj_set_pos(arc, CX - 165, CY - 165);
  lv_arc_set_rotation(arc, 135);
  lv_arc_set_bg_angles(arc, 0, 270);
  lv_arc_set_range(arc, 0, (int)((SP_MAX - SP_MIN) * 2));
  lv_obj_set_style_arc_width(arc, 18, LV_PART_MAIN);
  lv_obj_set_style_arc_color(arc, C_TRACK, LV_PART_MAIN);
  lv_obj_set_style_arc_rounded(arc, true, LV_PART_MAIN);
  lv_obj_set_style_arc_width(arc, 18, LV_PART_INDICATOR);
  lv_obj_set_style_arc_color(arc, C_HEAT, LV_PART_INDICATOR);
  lv_obj_set_style_arc_rounded(arc, true, LV_PART_INDICATOR);
  lv_obj_set_style_bg_color(arc, C_INK, LV_PART_KNOB);
  lv_obj_set_style_pad_all(arc, 7, LV_PART_KNOB);
  lv_obj_set_style_border_color(arc, C_BG1, LV_PART_KNOB);
  lv_obj_set_style_border_width(arc, 4, LV_PART_KNOB);
  lv_obj_add_event_cb(arc, arc_cb, LV_EVENT_VALUE_CHANGED, NULL);

  arc_now = lv_arc_create(scr);                 // сколько сейчас - тонкая дуга внутри
  lv_obj_set_size(arc_now, 284, 284);
  lv_obj_set_pos(arc_now, CX - 142, CY - 142);
  lv_arc_set_rotation(arc_now, 135);
  lv_arc_set_bg_angles(arc_now, 0, 270);
  lv_arc_set_range(arc_now, 0, (int)((SP_MAX - SP_MIN) * 2));
  lv_obj_remove_style(arc_now, NULL, LV_PART_KNOB);
  lv_obj_clear_flag(arc_now, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_set_style_arc_width(arc_now, 4, LV_PART_MAIN);
  lv_obj_set_style_arc_color(arc_now, C_TRACK, LV_PART_MAIN);
  lv_obj_set_style_arc_opa(arc_now, 120, LV_PART_MAIN);
  lv_obj_set_style_arc_width(arc_now, 4, LV_PART_INDICATOR);
  lv_obj_set_style_arc_color(arc_now, C_INK, LV_PART_INDICATOR);
  lv_obj_set_style_arc_opa(arc_now, 150, LV_PART_INDICATOR);

  lb_cap = label(scr, &bn_font_16, C_MUTED, "в комнате");
  lv_obj_align(lb_cap, LV_ALIGN_TOP_MID, 0, CY - 104);
  lb_air = label(scr, &bn_font_big, C_INK, "—");
  lv_obj_align(lb_air, LV_ALIGN_TOP_MID, 0, CY - 88);
  lb_sp = label(scr, &bn_font_20, C_MUTED, "цель —");
  lv_obj_align(lb_sp, LV_ALIGN_TOP_MID, 0, CY + 42);

  pill = lv_obj_create(scr);
  lv_obj_remove_style_all(pill);
  lv_obj_clear_flag(pill, LV_OBJ_FLAG_SCROLLABLE | LV_OBJ_FLAG_CLICKABLE);
  lv_obj_set_size(pill, LV_SIZE_CONTENT, 34);
  lv_obj_set_style_radius(pill, 17, 0);
  lv_obj_set_style_pad_hor(pill, 16, 0);
  lv_obj_set_style_bg_opa(pill, 40, 0);
  lv_obj_set_style_bg_color(pill, C_HEAT, 0);
  lv_obj_align(pill, LV_ALIGN_TOP_MID, 0, CY + 78);
  lb_pill = label(pill, &bn_font_16, C_HEAT, "");
  lv_obj_center(lb_pill);

  round_btn(scr, "−", 34, -1);
  round_btn(scr, "+", 370, 1);

  card(scr, 18, "Улица", &bn_ic_thermo, C_COOL, &c_out_v, &c_out_s, &ic_out);
  card(scr, 170, "Котёл", &bn_ic_flame, C_HEAT, &c_kot_v, &c_kot_s, &ic_flame);
  card(scr, 322, "Мощность", &bn_ic_bolt, lv_color_hex(0xe9c46a), &c_pwr_v, &c_pwr_s, NULL);

  picker = thermo_picker_create(scr, true);
  lv_timer_create(commit_cb, 300, NULL);
  g_tone = C_COOL;
  return scr;
}

void t2_update(const thermo_view_t* v) {
  char b[64], t1[16], t2[16];
  lv_label_set_text(lb_name, v->name[0] ? v->name : "Комната");
  if (v->minute >= 0) { snprintf(b, sizeof b, "%02d:%02d", v->minute / 60, v->minute % 60); lv_label_set_text(lb_time, b); }
  else lv_label_set_text(lb_time, "");
  lv_obj_align_to(dot, lb_time, LV_ALIGN_OUT_LEFT_MID, -8, 0);
  lv_obj_set_style_bg_color(dot, v->link ? C_OK : C_BAD, 0);

  // воздух (или пол, если датчика воздуха нет) - плавно «досчитывает» до нового значения
  float main_t = !isnan(v->air) ? v->air : v->floor_t;
  lv_label_set_text(lb_cap, !isnan(v->air) ? (!isnan(v->floor_t) ? (snprintf(b, sizeof b, "в комнате · пол %s", (fmt_t(t1, sizeof t1, v->floor_t, "°"), t1)), b) : "в комнате")
                                           : (!isnan(v->floor_t) ? "пол" : "нет датчика"));
  if (isnan(main_t)) { lv_anim_del(lb_air, anim_air); lv_label_set_text(lb_air, "—"); g_air10 = 0x7fffffff; }
  else {
    int n10 = (int)lroundf(main_t * 10);
    if (g_air10 == 0x7fffffff) { g_air10 = n10; anim_air(lb_air, n10); }
    else if (n10 != g_air10) {
      lv_anim_t a; lv_anim_init(&a);
      lv_anim_set_var(&a, lb_air); lv_anim_set_exec_cb(&a, anim_air);
      lv_anim_set_values(&a, g_air10, n10); lv_anim_set_time(&a, 700);
      lv_anim_set_path_cb(&a, lv_anim_path_ease_out);
      lv_anim_start(&a);
      g_air10 = n10;
    }
    int pos = (int)lroundf((main_t - SP_MIN) * 2);
    if (pos < 0) pos = 0;
    if (pos > 40) pos = 40;
    arc_to(arc_now, pos);
  }
  if (isnan(g_local)) { if (!isnan(v->setpoint)) g_sp = v->setpoint; show_sp(g_sp, false); }

  // состояние зоны
  bool heat = v->link && v->heating && !v->summer && !v->inactive;
  const char* st; lv_color_t c;
  if (!v->link)          { st = "нет связи с котельной"; c = C_BAD; }
  else if (v->inactive)  { st = "зона выключена"; c = C_MUTED; }
  else if (v->summer)    { st = "лето — отопление выключено"; c = C_MUTED; }
  else if (heat)         { if (v->ext && v->duty >= 0) snprintf(b, sizeof b, "греет · %d %%", v->duty); else snprintf(b, sizeof b, "греет"); st = b; c = C_HEAT; }
  else                   { st = "тепло, не греет"; c = C_COOL; }
  lv_label_set_text(lb_pill, st);
  lv_obj_set_style_text_color(lb_pill, c, 0);
  lv_obj_set_style_bg_color(pill, c, 0);
  lv_obj_set_style_arc_color(arc, heat ? C_HEAT : C_COOL, LV_PART_INDICATOR);

  lv_color_t tone = heat ? C_HEAT : C_COOL;
  if (tone.full != g_tone.full) {
    g_tone = tone;
    lv_obj_set_style_bg_color(glow1, tone, 0);
    lv_obj_set_style_bg_color(glow2, tone, 0);
  }
  if (heat != g_heat_anim) {                  // «дыхание» свечения при нагреве
    g_heat_anim = heat;
    pulse(glow2, anim_bg_opa, 14, 46, 1600, heat);
    pulse(glow1, anim_bg_opa, 8, 26, 1600, heat);
    if (!heat) { lv_obj_set_style_bg_opa(glow2, 18, 0); lv_obj_set_style_bg_opa(glow1, 12, 0); }
  }

  // улица и прогноз
  fmt_t(t1, sizeof t1, v->outdoor, "°");
  lv_label_set_text(c_out_v, t1);
  if (v->ext && !isnan(v->fc_delta) && !isnan(v->outdoor) && fabsf(v->fc_delta) >= 0.5f) {
    fmt_i(t2, sizeof t2, v->outdoor + v->fc_delta, "°");
    snprintf(b, sizeof b, "%s %s", v->fc_delta > 0 ? "потепл." : "похол.", t2);
  } else b[0] = 0;
  lv_label_set_text(c_out_s, b);
  lv_img_set_src(ic_out, (!isnan(v->outdoor) && v->outdoor < 0) ? &bn_ic_snow : &bn_ic_thermo);

  // котёл
  bool flame = v->ext && v->flame;
  if (!v->ext) { lv_label_set_text(c_kot_v, "—"); lv_label_set_text(c_kot_s, ""); }
  else {
    float kt = !isnan(v->kotel) ? v->kotel : v->supply;
    fmt_i(t1, sizeof t1, kt, "°");
    lv_label_set_text(c_kot_v, t1);
    lv_label_set_text(c_kot_s, flame ? "горит" : v->dhw ? "бойлер" : v->demand ? "запрос" : "ждёт");
  }
  if (flame != g_flame_anim) {                // мерцание пламени
    g_flame_anim = flame;
    pulse(ic_flame, anim_opa, 150, 255, 380, flame);
    if (!flame) lv_obj_set_style_opa(ic_flame, 110, 0);
  }
  if (!flame && !g_flame_anim) lv_obj_set_style_opa(ic_flame, 110, 0);

  // мощность зоны
  if (v->ext && v->duty >= 0) { snprintf(t1, sizeof t1, "%d %%", v->duty); lv_label_set_text(c_pwr_v, t1); }
  else lv_label_set_text(c_pwr_v, "—");
  if (v->ext && !isnan(v->supply)) { fmt_i(t2, sizeof t2, v->supply, "°"); snprintf(b, sizeof b, "пол %s", t2); }
  else b[0] = 0;
  lv_label_set_text(c_pwr_s, b);
}
