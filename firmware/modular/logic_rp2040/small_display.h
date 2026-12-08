#pragma once
// =======================================================================
//  v7.2: МАЛЕНЬКИЙ ЭКРАН НА ПЛАТЕ (OLED SSD1306 128×32; I2C1 GP26/GP27 или I2C0 GP4/GP5; адрес 0x3C/0x3D) -
//  как в прошивках модулей примера (модуль температур, модуль OpenTherm): экран повёрнут вертикально,
//  столбик температур и под ним состояние. Нет экрана - модуль работает как раньше.
//
//  Что видно (сверху вниз): бойлер, подача, улица, в доме (средняя), черта, состояние
//  («K» - котёл греет, «B» - заряд бойлера, «!N» - число неисправностей) и счётчик секунд (жив ли модуль).
//  Экран выключается сам, если GP26 занят аналоговым датчиком солнца (источник «аналоговый вход»).
//  Библиотеки: Adafruit SSD1306, Adafruit GFX (Менеджер библиотек Arduino IDE).
// =======================================================================
#include <Arduino.h>
#include "control.h"
#define SMALL_DISPLAY_NO_WIRE0   // модульная: GP4/GP5 - это RS-485, вторую шину не трогаем

#ifndef SMALL_DISPLAY_ENABLED
#define SMALL_DISPLAY_ENABLED 1
#endif
#define SMALL_DISPLAY_ADDR     0x3C
#define SMALL_DISPLAY_SDA      26
#define SMALL_DISPLAY_SCL      27
#define SMALL_DISPLAY_SDA0     4           // запасная шина: I2C0 (как у датчика солнца)
#define SMALL_DISPLAY_SCL0     5
#define SMALL_DISPLAY_PERIOD   500UL
#define SMALL_DISPLAY_RESCAN   60000UL     // нет экрана - искать раз в минуту

class SmallDisplay {
public:
  void update(const SystemState& st, unsigned long nowMs);
  bool present() const { return _ok; }
private:
  bool _ok = false, _wire = false, _bus0 = false;
  unsigned long _lastMs = 0, _lastProbeMs = 0;
  uint32_t _count = 0;
};
