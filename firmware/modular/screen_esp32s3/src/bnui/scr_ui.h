#pragma once
// Экран схемы «Бойлерной»: интерфейс (LVGL 8, 480×480, чистый C - рисуется и на компьютере).
//   вид 0 - «Пример»: интерфейс прошивки-примера (src/ui, SquareLine) - раскладка прежняя,
//           оформление в стиле приложения (scr_classic.c);
//   вид 1 - «Новый»: схема из карточек и вкладки «Схема / Комнаты / Котельная / Настройки» (scr_new.c);
//   вид 2 - «Продвинутый»: анимированная схема котельной на одном экране (scr_pro.c);
//   вид 3 - «Обзор»: сводка (котёл, бойлер, улица) и те же вкладки (scr_new.c, второй вариант).
// Оформление как в приложении: темы «Графит» (тёмная, по умолчанию) и «Тёплая» (светлая),
// или по расписанию; фон - мягкое «сияние», стеклянные карточки, шрифт Inter, значки Phosphor.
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

// ---- для прошивки ----
void scr_ui_set_view(int view, lv_obj_t* sample_screen);   // 0 пример, 1 новый, 2 продвинутый, 3 обзор
int  scr_ui_view(void);
void scr_ui_update(const scr_model_t* m);
// Тема: 0 «Тёплая» (светлая), 1 «Графит» (тёмная), 2 по расписанию (светлая с light_from до dark_from, минуты)
void scr_ui_set_theme(int mode, int light_from, int dark_from);
// Экран «Пример»: оформление + долгое нажатие на объект (часы) - окно выбора вида
void scr_ui_attach_picker(lv_obj_t* sample_screen, lv_obj_t* long_press_target);

// Реализует прошивка:
void scr_ui_on_change(int id, int value);   // пользователь поменял настройку (после паузы в нажатиях)
void scr_ui_on_view(int view);              // выбрал вид (сохранить в памяти)
void scr_ui_on_brightness(int v);           // яркость подсветки 10..255
void scr_ui_on_theme(int mode, int light_from, int dark_from);   // выбрал тему (сохранить)

// ================= внутреннее: дизайн-система =================
// Шрифты: Inter (текст), Inter Display с цифрами одной ширины (значения)
extern const lv_font_t bn_f12, bn_f14, bn_f16, bn_f20, bn_n24, bn_n34, bn_n48, bn_n72;
// Значки Phosphor (A8, перекрашиваются): 20, 28 и 48 px
extern const lv_img_dsc_t bn_i20_flame, bn_i20_drop, bn_i20_fan, bn_i20_lightning, bn_i20_thermometersimple, bn_i20_snowflake,
  bn_i20_sun, bn_i20_moon, bn_i20_wifihigh, bn_i20_wifislash, bn_i20_arrowsleftright, bn_i20_arrowsclockwise, bn_i20_shower,
  bn_i20_waves, bn_i20_housesimple, bn_i20_gearsix, bn_i20_minus, bn_i20_plus, bn_i20_caretright, bn_i20_caretdown, bn_i20_check,
  bn_i20_warningcircle, bn_i20_x, bn_i20_leaf, bn_i20_gauge, bn_i20_clock, bn_i20_power, bn_i20_squaresfour, bn_i20_sliders,
  bn_i20_treestructure;
extern const lv_img_dsc_t bn_i28_flame, bn_i28_drop, bn_i28_fan, bn_i28_lightning, bn_i28_thermometersimple, bn_i28_snowflake,
  bn_i28_sun, bn_i28_moon, bn_i28_waves, bn_i28_shower, bn_i28_arrowsclockwise, bn_i28_housesimple, bn_i28_gearsix,
  bn_i28_squaresfour, bn_i28_sliders, bn_i28_minus, bn_i28_plus, bn_i28_x, bn_i28_wifihigh, bn_i28_palette;
extern const lv_img_dsc_t bn_i48_flame, bn_i48_flamefill, bn_i48_drop, bn_i48_dropfill, bn_i48_fan, bn_i48_snowflake, bn_i48_sun,
  bn_i48_housesimple, bn_i48_lightning, bn_i48_waves;

typedef struct {
  bool dark;
  lv_color_t bg, g1, g2, g3;            // фон и пятна «сияния»
  lv_color_t surf; lv_opa_t surf_opa;   // стекло карточек
  lv_color_t edge; lv_opa_t edge_opa;   // тонкая светлая кромка карточек
  lv_color_t shadow; lv_opa_t shadow_opa;
  lv_color_t fill; lv_opa_t fill_opa;   // заливка элементов внутри карточек (кнопки, дорожки)
  lv_color_t ink, ink2, muted, faint;
  lv_color_t accent, on_accent;
  lv_color_t heat, heat2, water, water2, ok, warn, bad;
} scr_theme_t;
extern const scr_theme_t SCR_WARM, SCR_GRAPHITE;
const scr_theme_t* su_t(void);          // текущая тема

// Роли цвета (текст, значки)
enum { C_INK, C_INK2, C_MUTED, C_FAINT, C_ACCENT, C_HEAT, C_WATER, C_OK, C_WARN, C_BAD, C_ON_ACCENT };
lv_color_t su_c(int role);

// Сетка экрана
#define SU_M   14      // поля
#define SU_G   10      // промежуток между карточками
#define SU_TOP 66      // начало содержимого (под строкой состояния)

lv_obj_t* su_screen(void);                                   // экран с фоном темы
const void* su_bg(void);                                     // картинка фона темы
lv_obj_t* su_box(lv_obj_t* p, int x, int y, int w, int h);   // пустой контейнер без стиля
lv_obj_t* su_card(lv_obj_t* p, int x, int y, int w, int h);  // стеклянная карточка (тень, кромка)
lv_obj_t* su_text(lv_obj_t* p, const lv_font_t* f, int role, const char* t);
lv_obj_t* su_over(lv_obj_t* p, const char* t);               // надстрочник: мелкие прописные, разрядка
lv_obj_t* su_icon(lv_obj_t* p, const lv_img_dsc_t* src, int role);
lv_obj_t* su_badge(lv_obj_t* p, const lv_img_dsc_t* src, int role, int d);   // значок в цветном круге
lv_obj_t* su_dot(lv_obj_t* p, int d, int role);
lv_obj_t* su_bar(lv_obj_t* p, int w, int h, int role);       // полоса с градиентом (C_HEAT / C_WATER / C_ACCENT)
lv_obj_t* su_pill(lv_obj_t* p, const char* t, int role);     // «таблетка» с текстом
void su_pill_set(lv_obj_t* pill, const char* t, int role);
void su_set_role(lv_obj_t* o, int role);                     // перекрасить текст/значок
lv_obj_t* su_btn(lv_obj_t* p, int w, int h, lv_event_cb_t cb, void* ud);   // кнопка-заливка (нажатие - акцент)
void su_label_fit(lv_obj_t* l, int w);                       // одна строка с многоточием

void su_fmt_t(char* b, int n, float t, const char* suffix);     // 21,4°
void su_fmt_i(char* b, int n, float t, const char* suffix);     // 21°
void su_anim_opa(void* o, int32_t v);
void su_pulse(lv_obj_t* o, lv_anim_exec_xcb_t cb, int from, int to, int ms, bool on);

// Строка состояния (время, улица, режим, шина, WiFi) - одна на экран
typedef struct { lv_obj_t *time, *out_ic, *out, *mode_ic, *mode, *bus, *wifi, *gear, *cluster; } su_status_t;
void su_status_build(su_status_t* s, lv_obj_t* scr, lv_event_cb_t gear_cb);
void su_status_update(su_status_t* s, const scr_model_t* m);

// Отложенная отправка изменений (+/- нажимают несколько раз - уходит одно значение)
void su_change(int id, int value);
int  su_pending(int id, int fallback);

// Элементы управления
lv_obj_t* su_seg(lv_obj_t* p, const char** items, int n, int w, lv_event_cb_t cb);
void su_seg_set(lv_obj_t* s, int idx);
typedef struct { lv_obj_t *box, *val, *unit; } su_stepper_t;
void su_stepper(su_stepper_t* st, lv_obj_t* p, int w, lv_event_cb_t cb, int code);

// Настройки (одинаковые в обоих видах): строит список в parent (карточка с прокруткой)
void su_settings_build(lv_obj_t* parent);
void su_settings_update(const scr_model_t* m);
void su_settings_forget(void);          // экран с настройками удалён
// Окно комнаты (уставка) - одно на экран
lv_obj_t* su_zone_popup(lv_obj_t* scr);
void su_zone_open(lv_obj_t* popup, int zone);
void su_zone_update(lv_obj_t* popup, const scr_model_t* m);
// Окно выбора вида (для «Примера»)
lv_obj_t* su_view_picker(lv_obj_t* scr);
void su_view_picker_show(lv_obj_t* ov);
const scr_model_t* su_model(void);      // последние данные (NULL - ещё не было)

lv_obj_t* sn_create(int variant);       // вид «Новый» (0 - схема) или «Обзор» (1)
void sn_update(const scr_model_t* m);
void sn_forget(void);
lv_obj_t* sp_create(void);              // вид «Продвинутый»
void sp_update(const scr_model_t* m);
void sp_forget(void);
void sc_style(lv_obj_t* sample_screen); // оформление «Примера» под текущую тему

#ifdef __cplusplus
}
#endif
