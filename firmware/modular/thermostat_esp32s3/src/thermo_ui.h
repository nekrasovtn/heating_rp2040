#pragma once
// Интерфейс термостата комнаты (LVGL 8, 480×480). Чистый C, без Arduino - рисуется и на компьютере (тест).
#ifdef __cplusplus
extern "C" {
#endif
#include <stdbool.h>
#include <stdint.h>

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
} thermo_view_t;

void thermo_ui_init(void);
void thermo_ui_update(const thermo_view_t* v);
// Пользователь поменял уставку (после паузы в нажатиях) / выбрал другую зону - реализует прошивка.
void thermo_ui_on_setpoint(float sp);
void thermo_ui_on_zone(int zone);

#ifdef __cplusplus
}
#endif
