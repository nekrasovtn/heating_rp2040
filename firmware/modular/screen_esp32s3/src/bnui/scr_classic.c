// Экран схемы, вид «Пример»: интерфейс прошивки-примера (SquareLine, src/ui) - раскладка и все элементы
// прежние (прошивка по-прежнему пишет в них данные), меняется только оформление: фон «сияние»,
// стеклянные панели, шрифт Inter, цвета темы, трубы и насосы в цветах приложения.
// Прошивка во время работы меняет у некоторых элементов только прозрачность заливки (трубы, точки
// состояния, полоски комнат) и дуги насосов - здесь задаём им цвет и тонкий контур, видимый
// и в выключенном состоянии.
#include "scr_ui.h"
#include "../ui/ui.h"
#include <string.h>
#include <stdio.h>

static const scr_theme_t* T;

static void glass(lv_obj_t* o, int radius) {
  if (!o) return;
  lv_obj_set_style_radius(o, radius, 0);
  lv_obj_set_style_bg_color(o, T->surf, 0);
  lv_obj_set_style_bg_opa(o, T->surf_opa, 0);
  lv_obj_set_style_bg_grad_dir(o, LV_GRAD_DIR_NONE, 0);
  lv_obj_set_style_border_color(o, T->edge, 0);
  lv_obj_set_style_border_opa(o, T->edge_opa, 0);
  lv_obj_set_style_border_width(o, 1, 0);
  lv_obj_set_style_shadow_color(o, T->shadow, 0);
  lv_obj_set_style_shadow_opa(o, T->shadow_opa, 0);
  lv_obj_set_style_shadow_width(o, 18, 0);
  lv_obj_set_style_shadow_ofs_y(o, 6, 0);
  lv_obj_set_style_shadow_spread(o, -6, 0);
  lv_obj_set_style_outline_width(o, 0, 0);
}
static void inner(lv_obj_t* o) {                // комната на плане дома
  if (!o) return;
  lv_obj_set_style_radius(o, 10, 0);
  lv_obj_set_style_bg_color(o, T->fill, 0);
  lv_obj_set_style_bg_opa(o, T->fill_opa + (T->dark ? 6 : 4), 0);
  lv_obj_set_style_bg_grad_dir(o, LV_GRAD_DIR_NONE, 0);
  lv_obj_set_style_border_width(o, 0, 0);
  lv_obj_set_style_shadow_width(o, 0, 0);
}
static void txt(lv_obj_t* l, const lv_font_t* f, lv_color_t c) {
  if (!l) return;
  lv_obj_set_style_text_font(l, f, 0);
  lv_obj_set_style_text_color(l, c, 0);
}
static void pipe(lv_obj_t* o, lv_color_t c) {   // трубы: заливка включает прошивка, контур виден всегда
  if (!o) return;
  lv_obj_set_style_radius(o, 4, 0);
  lv_obj_set_style_bg_color(o, c, 0);
  lv_obj_set_style_bg_grad_dir(o, LV_GRAD_DIR_NONE, 0);
  lv_obj_set_style_border_color(o, T->ink, 0);
  lv_obj_set_style_border_opa(o, T->dark ? 40 : 50, 0);
  lv_obj_set_style_border_width(o, 1, 0);
  lv_obj_set_style_shadow_width(o, 0, 0);
  lv_obj_set_style_outline_width(o, 0, 0);
}
static void flag(lv_obj_t* o, lv_color_t c, int radius) {   // точки состояния и полоски комнат
  if (!o) return;
  lv_obj_set_style_radius(o, radius, 0);
  lv_obj_set_style_bg_color(o, c, 0);
  lv_obj_set_style_bg_grad_dir(o, LV_GRAD_DIR_NONE, 0);
  lv_obj_set_style_shadow_width(o, 0, 0);
  lv_obj_set_style_border_width(o, 0, 0);
  lv_obj_set_style_outline_width(o, 0, 0);
}
static void bar(lv_obj_t* b, int role) {
  if (!b) return;
  glass(b, 20);
  lv_obj_set_style_radius(b, 18, LV_PART_INDICATOR);
  lv_obj_set_style_bg_opa(b, T->dark ? 190 : 170, LV_PART_INDICATOR);
  lv_obj_set_style_bg_color(b, role == C_HEAT ? T->heat2 : T->water2, LV_PART_INDICATOR);
  lv_obj_set_style_bg_grad_color(b, role == C_HEAT ? T->heat : T->water, LV_PART_INDICATOR);
  lv_obj_set_style_bg_grad_dir(b, LV_GRAD_DIR_VER, LV_PART_INDICATOR);
}
static void dropdown(lv_obj_t* d, bool on_glass) {
  if (!d) return;
  lv_obj_set_style_radius(d, 12, 0);
  lv_obj_set_style_bg_color(d, on_glass ? T->surf : T->ink, 0);
  lv_obj_set_style_bg_opa(d, on_glass ? T->surf_opa : (T->dark ? 30 : 24), 0);
  lv_obj_set_style_bg_grad_dir(d, LV_GRAD_DIR_NONE, 0);
  lv_obj_set_style_border_color(d, T->edge, 0);
  lv_obj_set_style_border_opa(d, on_glass ? T->edge_opa : 0, 0);
  lv_obj_set_style_border_width(d, on_glass ? 1 : 0, 0);
  lv_obj_set_style_shadow_width(d, 0, 0);
  lv_obj_set_style_text_font(d, &bn_f14, 0);
  lv_obj_set_style_text_color(d, T->ink, 0);
  lv_obj_set_style_text_font(d, &lv_font_montserrat_12, LV_PART_INDICATOR);   // стрелка - из шрифта со значками
  lv_obj_set_style_text_color(d, T->muted, LV_PART_INDICATOR);
  lv_obj_t* l = lv_dropdown_get_list(d);
  if (l) {
    lv_obj_set_style_radius(l, 14, 0);
    lv_obj_set_style_bg_color(l, T->surf, 0);
    lv_obj_set_style_bg_opa(l, 250, 0);
    lv_obj_set_style_border_color(l, T->edge, 0);
    lv_obj_set_style_border_opa(l, T->dark ? 30 : 255, 0);
    lv_obj_set_style_text_font(l, &bn_f16, 0);
    lv_obj_set_style_text_color(l, T->ink, 0);
    lv_obj_set_style_shadow_color(l, T->shadow, 0);
    lv_obj_set_style_shadow_opa(l, T->dark ? 160 : 70, 0);
    lv_obj_set_style_shadow_width(l, 24, 0);
    lv_obj_set_style_bg_color(l, T->accent, LV_PART_SELECTED);
    lv_obj_set_style_bg_opa(l, LV_OPA_COVER, LV_PART_SELECTED);
    lv_obj_set_style_text_color(l, T->on_accent, LV_PART_SELECTED);
    lv_obj_set_style_bg_color(l, T->accent, LV_PART_SELECTED | LV_STATE_CHECKED);
    lv_obj_set_style_text_color(l, T->on_accent, LV_PART_SELECTED | LV_STATE_CHECKED);
  }
}
static void icon(lv_obj_t* i, lv_color_t c) {
  if (!i) return;
  lv_obj_set_style_bg_opa(i, 0, 0);               // у значков в примере был тёмный квадрат
  lv_obj_set_style_border_width(i, 0, 0);
  lv_obj_set_style_img_recolor(i, c, 0);
  lv_obj_set_style_img_recolor_opa(i, LV_OPA_COVER, 0);
}
static void spinner(lv_obj_t* s, lv_color_t c) {
  if (!s) return;
  lv_obj_set_style_arc_opa(s, 0, LV_PART_MAIN);
  lv_obj_set_style_arc_color(s, c, LV_PART_INDICATOR);
  lv_obj_set_style_arc_width(s, 3, LV_PART_INDICATOR);
  lv_obj_set_style_arc_rounded(s, true, LV_PART_INDICATOR);
}
// «27 *C» -> «27°» во всех надписях (прошивка-пример писала «*C»: в её шрифте не было знака градуса)
static void fix_deg(lv_obj_t* p) {
  for (uint32_t i = 0; i < lv_obj_get_child_cnt(p); i++) {
    lv_obj_t* c = lv_obj_get_child(p, i);
    if (lv_obj_check_type(c, &lv_label_class)) {
      const char* t = lv_label_get_text(c);
      const char* k = strstr(t, "*C");
      if (k) {
        char b[48]; int n = (int)(k - t);
        while (n > 0 && t[n - 1] == ' ') n--;
        if (n > 40) n = 40;
        memcpy(b, t, n); strcpy(b + n, "°");
        lv_label_set_text(c, b);
      }
    }
    fix_deg(c);
  }
}

void sc_style(lv_obj_t* scr) {
  T = su_t();
  if (!scr) return;
  // фон
  const void* bg = su_bg();
  lv_obj_set_style_bg_color(scr, T->bg, 0);
  lv_obj_set_style_bg_img_src(scr, bg, 0);
  lv_obj_set_style_bg_img_opa(scr, LV_OPA_COVER, 0);

  // надписи - шрифт Inter и цвета темы
  for (uint32_t i = 0; i < lv_obj_get_child_cnt(scr); i++) {
    lv_obj_t* c = lv_obj_get_child(scr, i);
    if (lv_obj_check_type(c, &lv_label_class)) txt(c, &bn_f14, T->ink);
  }
  fix_deg(scr);
  txt(ui_LbTime, &bn_n48, T->ink);
  txt(ui_LbCurrTempBKN, &bn_n24, T->ink);
  txt(ui_LbCurTempKotE, &bn_n24, T->ink);
  txt(ui_LbCurTempKotG, &bn_n24, T->ink);
  lv_obj_t* air[] = {ui_LbCurrKomSTemp, ui_LbCurrKuhnTemp, ui_LbCurrKomGTemp, ui_LbCurrKomTTemp, ui_LbCurrGostTemp, ui_LbCurrKorrTemp};
  lv_obj_t* flr[] = {ui_LbCurrKomSTempP, ui_LbCurrGostTempP, ui_LbCurrKomGTempP, ui_LbCurrKuhnTempP, ui_LbCurrKomTTempP, ui_LbCurrKorrTempP};
  for (int i = 0; i < 6; i++) { txt(air[i], &bn_f16, T->ink); txt(flr[i], &bn_f14, T->ink2); }
  txt(ui_LbCurrOutTemp, &bn_f16, T->ink);
  txt(ui_LbCurrNasosSuTempP, &bn_f16, T->ink);
  txt(ui_LbCurrNasosSuSpeed, &bn_f14, T->ink2);
  txt(ui_LbCurrVentIntakeTemp, &bn_f14, T->ink2);
  txt(ui_LbCurrVentOutTemp, &bn_f14, T->ink2);
  lv_obj_t* el[] = {ui_LbElF1V, ui_LbElF2V, ui_LbElF3V};
  lv_obj_t* ea[] = {ui_LbElF1A, ui_LbElF2A, ui_LbElF3A};
  for (int i = 0; i < 3; i++) { txt(el[i], &bn_f14, T->ink); txt(ea[i], &bn_f14, T->ink2); }
  txt(ui_LbRs232St, &bn_f14, T->ink);
  txt(ui_LbWifiSt, &bn_f14, T->ink);
  txt(ui_SetTempOk, &bn_f16, T->on_accent);

  // панели
  glass(ui_PnDom, 18);
  lv_obj_t* rooms[] = {ui_Panel25, ui_Panel26, ui_Panel27, ui_Panel28, ui_Panel29, ui_Panel2, ui_Panel4, ui_Panel5};
  for (int i = 0; i < 8; i++) inner(rooms[i]);
  glass(ui_PnNasosSmes, 14);
  glass(ui_PnRec, 14);
  glass(ui_PNtrivent, 12);
  glass(ui_PnVentSt, 16);
  glass(ui_PnEL, 14);
  glass(ui_BtnRs232, 12);
  glass(ui_BtnWifi, 12);
  glass(ui_PnKomSSetTemp, 18);
  lv_obj_set_style_bg_opa(ui_PnKomSSetTemp, 250, 0);

  // бак и котлы
  bar(ui_BarBKN, C_WATER);
  bar(ui_BarKotE, C_HEAT);
  bar(ui_BarKotG, C_HEAT);

  // выпадающие списки и барабан уставки
  dropdown(ui_SwSetTempBKN, false);
  dropdown(ui_SwSetTempKotE, false);
  dropdown(ui_SwSetTempKotG, false);
  dropdown(ui_SwSetTimeRec, false);
  dropdown(ui_SwSetZimSw, true);
  dropdown(ui_SwSetVentSpeed, false);
  uint16_t zs = lv_dropdown_get_selected(ui_SwSetZimSw);
  lv_dropdown_set_options(ui_SwSetZimSw, "Зима\nЛето");
  lv_dropdown_set_selected(ui_SwSetZimSw, zs);
  uint16_t vs = lv_dropdown_get_selected(ui_SwSetVentSpeed);
  char vo[96]; strncpy(vo, lv_dropdown_get_options(ui_SwSetVentSpeed), sizeof vo - 1); vo[sizeof vo - 1] = 0;
  if (!strncmp(vo, "OFF", 3)) { char nb[100]; snprintf(nb, sizeof nb, "Выкл%s", vo + 3); lv_dropdown_set_options(ui_SwSetVentSpeed, nb); lv_dropdown_set_selected(ui_SwSetVentSpeed, vs); }
  lv_obj_t* r = ui_RlKomSSetTemp;
  lv_obj_set_style_bg_color(r, T->ink, 0);
  lv_obj_set_style_bg_opa(r, T->dark ? 20 : 16, 0);
  lv_obj_set_style_border_width(r, 0, 0);
  lv_obj_set_style_radius(r, 12, 0);
  lv_obj_set_style_text_font(r, &bn_f16, 0);
  lv_obj_set_style_text_color(r, T->ink2, 0);
  lv_obj_set_style_bg_color(r, T->accent, LV_PART_SELECTED);
  lv_obj_set_style_bg_opa(r, LV_OPA_COVER, LV_PART_SELECTED);
  lv_obj_set_style_text_color(r, T->on_accent, LV_PART_SELECTED);
  lv_obj_set_style_text_font(r, &bn_f20, LV_PART_SELECTED);
  flag(ui_BtExtPnKomSSetTemp, T->accent, 14);
  lv_obj_set_style_bg_opa(ui_BtExtPnKomSSetTemp, LV_OPA_COVER, 0);
  // кнопка открытия уставки комнаты - прозрачная область нажатия
  flag(ui_BtKomSTempSetPol, T->accent, 10);
  lv_obj_set_style_opa(ui_BtKomSTempSetPol, LV_OPA_COVER, 0);
  lv_obj_set_style_bg_opa(ui_BtKomSTempSetPol, 0, 0);
  lv_obj_set_style_bg_opa(ui_BtKomSTempSetPol, 60, LV_STATE_PRESSED);

  // трубы: горячие - цвет нагрева, ГВС и рециркуляция - цвет воды
  pipe(ui_BtnLineKotG1, T->heat); pipe(ui_BtnLineKotG2, T->heat); pipe(ui_BtnLineKot, T->heat);
  pipe(ui_BtnLineKotE1, T->heat); pipe(ui_BtnLineSmes1, T->heat); pipe(ui_BtmLineSmes2, T->heat);
  pipe(ui_BtnLineBKN1, T->water); pipe(ui_BtnLineBKN2, T->water); pipe(ui_BtnLineRec, T->water);
  // полоски «комната греет» и точки связи
  lv_obj_t* st[] = {ui_BtCurrKomSSt, ui_BtCurrKomTSt, ui_BtCurrGostSt, ui_BtCurrKomGSt, ui_BtCurrKuhnSt, ui_BtCurrKorrSt};
  for (int i = 0; i < 6; i++) flag(st[i], T->heat, 3);
  flag(ui_btWiFist, T->ok, LV_RADIUS_CIRCLE);
  flag(ui_btMBst1, T->ok, LV_RADIUS_CIRCLE);

  // насосы, клапан, вентиляция, котлы - значки в цвете текста, вращение насоса - акцент
  icon(ui_ImgNasosKotE, T->ink2); icon(ui_ImgNasosKotG, T->ink2);
  icon(ui_ImgNasosSmes, T->ink2); icon(ui_ImgNasosREC, T->ink2);
  icon(ui_ImgTrivent, T->ink2); icon(ui_ImgVent, T->ink2);
  lv_obj_set_style_img_recolor(ui_ImgButton1, T->heat, 0);
  lv_obj_set_style_img_recolor_opa(ui_ImgButton1, LV_OPA_COVER, 0);
  lv_obj_set_style_img_recolor(ui_ImgButton2, T->warn, 0);
  lv_obj_set_style_img_recolor_opa(ui_ImgButton2, LV_OPA_COVER, 0);
  spinner(ui_SPinNasosSmes, T->accent); spinner(ui_SPinNASOSkotE, T->heat);
  spinner(ui_SpinNasosKotG, T->heat);   spinner(ui_SPinNasosRec, T->water);
  // подписи температур - поверх полупрозрачных полос (координаты прежние)
  lv_obj_move_foreground(ui_LbCurrTempBKN);
  lv_obj_move_foreground(ui_LbCurTempKotE);
  lv_obj_move_foreground(ui_LbCurTempKotG);
  lv_obj_invalidate(scr);
}
