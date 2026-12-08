#pragma once
// Интерфейс термостата комнаты (LVGL 8, 480×480). Чистый C, без Arduino - рисуется и на компьютере (тест).
// Два вида: 0 - «Обычный» (светлый), 1 - «Продвинутый» (тёмный, дуга уставки, котёл и погода, анимации).
#ifdef __cplusplus
extern "C" {
#endif
#include <stdbool.h>
#include <stdint.h>
#include "lvgl.h"

typedef struct {
  char  name[33];      // название зоны (UTF-8)
  float air;           // воздух, °C (NAN - нет датчика)
  float floor_t;       // пол, °C (NAN - нет)
  float setpoint;      // уставка, °C (NAN - ещё не пришла)
  float outdoor;       // улица, °C (NAN - нет)
  int   minute;        // время, минут с полуночи (-1 - нет)
  bool  heating;       // клапан зоны открыт
  bool  summer;        // режим «Лето» - отопление выключено
  bool  inactive;      // зона выключена в приложении
  bool  link;          // есть связь с модулем логики
  int   zone;          // номер зоны 1..7
  // v1.1 (модуль логики 7.7+, иначе ext = false)
  bool  ext;           // есть данные котла/погоды
  bool  flame;         // горелка котла горит
  bool  demand;        // котлу передан запрос тепла
  bool  floor_pump;    // насос тёплого пола работает
  bool  dhw;           // греется бойлер ГВС
  bool  ot_link;       // связь с котлом по OpenTherm
  float supply;        // подача в тёплый пол, °C
  float dhw_t;         // бойлер ГВС, °C
  float kotel;         // вода котла, °C (OpenTherm)
  int   duty;          // мощность зоны, % (-1 нет)
  float fc_delta;      // прогноз: изменение улицы через 2-5 ч, °C (NAN нет)
} thermo_view_t;

void thermo_ui_init(void);
void thermo_ui_update(const thermo_view_t* v);
void thermo_ui_set_style(int style);   // 0 обычный, 1 продвинутый
int  thermo_ui_style(void);
void thermo_ui_set_net(const char* ssid, const char* host, bool connected);   // для окна «WiFi»
// Реализует прошивка:
void thermo_ui_on_setpoint(float sp);  // пользователь поменял уставку (после паузы в нажатиях)
void thermo_ui_on_zone(int zone);      // выбрал другую зону
void thermo_ui_on_style(int style);    // выбрал другой вид (сохранить)

// Внутреннее: виды и общее окно «Какая это комната / вид»
lv_obj_t* t1_create(void);
void t1_update(const thermo_view_t* v);
lv_obj_t* t2_create(void);
void t2_update(const thermo_view_t* v);
lv_obj_t* thermo_picker_create(lv_obj_t* parent, bool dark);
void thermo_picker_show(lv_obj_t* box);

#ifdef __cplusplus
}
#endif
