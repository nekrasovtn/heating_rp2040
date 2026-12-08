#pragma once
// Экран схемы «Бойлерной»: новые виды интерфейса (LVGL 8, 480×480, чистый C - рисуется и на компьютере).
//   вид 0 - «Пример»: интерфейс прошивки-примера (src/ui, SquareLine) - без изменений;
//   вид 1 - «Новый»: карточки, вкладки «Схема / Комнаты / Котельная / Настройки»;
//   вид 2 - «Продвинутый»: анимированная схема поверх фона, стекло, потоки в трубах.
// Данные приходят моделью scr_model_t (её заполняет прошивка из регистров модуля логики).
#ifdef __cplusplus
extern "C" {
#endif
#include <stdbool.h>
#include <stdint.h>
#include "lvgl.h"

#define SCR_ZONES 7
// Номера настроек (как SUG_* модуля логики)
#define SCR_SET_BOILER   1    // уставка бойлера ГВС, °C ×10
#define SCR_SET_RECIRC   2    // период рециркуляции, мин
#define SCR_SET_ZONE1    3    // ..9: уставка зоны 1..7, °C ×10
#define SCR_SET_MODE     10   // 0 зима (дома), 3 лето

typedef struct {
  char  name[25];
  float air, floor_t, sp;     // °C, NAN - нет
  int   duty;                 // мощность, % (-1 нет)
  bool  valve;                // греет
  bool  active;               // зона есть и включена
  bool  sp_edit;              // уставку можно менять с экрана
} scr_zone_t;

typedef struct {
  bool  ext;                  // данные от модуля логики 7.7+ (иначе - прежний обмен, меньше данных)
  bool  link;                 // связь с модулем логики
  bool  wifi;                 // WiFi подключён
  int   minute;               // минут с полуночи (-1 нет)
  bool  summer;
  float dhw, dhw_sp, supply, ret, kotel, kotel_sp, outdoor, fc_delta;
  bool  dhw_heat, pump_floor, pump_dhw, pump_rec, demand, flame, ot, dhw_prio, steril, floor_block;
  int   total_duty;           // %, -1 нет
  int   recirc_min;           // период рециркуляции, мин (0 нет)
  int   nz;                   // зон
  scr_zone_t z[SCR_ZONES];
  float ph_v[3], ph_a[3];     // фазы (NAN нет)
  bool  vent_have;            // вентиляция (подключится позже)
  float vent_in, vent_out;
  int   vent_speed;
  int   brightness;           // 10..255
  char  ssid[33];             // сеть WiFi (пусто - не задана)
  char  host[41];             // адрес Home Assistant
} scr_model_t;

void scr_ui_set_view(int view, lv_obj_t* sample_screen);   // 0 пример, 1 новый, 2 продвинутый
int  scr_ui_view(void);
void scr_ui_update(const scr_model_t* m);
// На экране «Пример»: долгое нажатие на объект (часы) - окно выбора вида
void scr_ui_attach_picker(lv_obj_t* sample_screen, lv_obj_t* long_press_target);

// Реализует прошивка:
void scr_ui_on_change(int id, int value);   // пользователь поменял настройку (после паузы в нажатиях)
void scr_ui_on_view(int view);              // выбрал вид (сохранить в памяти)
void scr_ui_on_brightness(int v);           // яркость подсветки 10..255

// ---- внутреннее (общие детали видов) ----
extern const lv_font_t bn_font_14, bn_font_16, bn_font_20, bn_font_28, bn_font_44;
extern const lv_img_dsc_t bn_ic_flame, bn_ic_drop, bn_ic_house, bn_ic_fan, bn_ic_bolt, bn_ic_thermo, bn_ic_snow, bn_ic_gear, bn_ic_pump;
extern const lv_img_dsc_t bn_icl_flame, bn_icl_drop, bn_icl_house, bn_icl_fan, bn_icl_bolt, bn_icl_thermo, bn_icl_snow, bn_icl_gear, bn_icl_pump;

typedef struct { lv_color_t bg1, bg2, card, line, ink, muted, accent, heat, cool, ok, bad; bool glass; } scr_theme_t;
extern const scr_theme_t SCR_DARK, SCR_GLASS;

lv_obj_t* su_label(lv_obj_t* p, const lv_font_t* f, lv_color_t c, const char* t);
lv_obj_t* su_card(lv_obj_t* p, const scr_theme_t* th, int x, int y, int w, int h);
lv_obj_t* su_icon(lv_obj_t* p, const lv_img_dsc_t* src, lv_color_t c);
lv_obj_t* su_dot(lv_obj_t* p, int d, lv_color_t c);
void su_fmt_t(char* b, int n, float t, const char* suffix);     // 21,4°
void su_fmt_i(char* b, int n, float t, const char* suffix);     // 21°
void su_pulse(lv_obj_t* o, lv_anim_exec_xcb_t cb, int from, int to, int ms, bool on);
void su_anim_opa(void* o, int32_t v);
// Настройки (одинаковые в обоих видах): строит список в parent
void su_settings_build(lv_obj_t* parent, const scr_theme_t* th);
void su_settings_update(const scr_model_t* m);
// Отложенная отправка изменений (+/- нажимают несколько раз - уходит одно значение)
void su_change(int id, int value);
int  su_pending(int id, int fallback);       // значение, пока ещё не отправлено (иначе fallback)
// Окно выбора вида (затемнение + 3 кнопки)
lv_obj_t* su_view_picker(lv_obj_t* scr, const scr_theme_t* th);
void su_view_picker_show(lv_obj_t* ov);

lv_obj_t* sn_create(void);                   // вид «Новый»
void sn_update(const scr_model_t* m);
lv_obj_t* sp_create(void);                   // вид «Продвинутый»
void sp_update(const scr_model_t* m);

#ifdef __cplusplus
}
#endif
