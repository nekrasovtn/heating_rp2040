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

#ifndef SMALL_DISPLAY_ENABLED
#define SMALL_DISPLAY_ENABLED 1
#endif
// v7.2.2: цветной экран ST7735 80×160 (8 проводов), подключён как в тестовой прошивке 251105_LCD_DISP_TEST:
// DC GP0, RST GP1, SCLK GP2, MOSI(SDA) GP3, CS - на GND, подсветка (BLK) GP5 (ШИМ).
// Такой экран не «ищется» - он просто рисуется (подключён или нет - контроллеру всё равно).
// Пока выбран локальный I2C-датчик солнца (GP4/GP5), подсветкой GP5 не управляем.
#ifndef SMALL_DISPLAY_ST7735
#define SMALL_DISPLAY_ST7735 1
#endif
#define ST7735_DC     0
#define ST7735_RST    1
#define ST7735_SCLK   2
#define ST7735_MOSI   3
#define ST7735_BL     5
#define ST7735_BRIGHT 255      // яркость подсветки 0..255 (как в тестовой прошивке экрана)
#define SMALL_DISPLAY_ADDR     0x3C
#define SMALL_DISPLAY_SDA      26
#define SMALL_DISPLAY_SCL      27
#define SMALL_DISPLAY_NO_WIRE0               // GP4/GP5 заняты (датчик солнца, подсветка ST7735)
#define SMALL_DISPLAY_PERIOD   500UL
#define SMALL_DISPLAY_RESCAN   60000UL     // нет экрана - искать раз в минуту

class SmallDisplay {
public:
  void update(const SystemState& st, unsigned long nowMs);
  bool present() const { return _ok; }
private:
  bool _ok = false, _wire = false, _bus0 = false;
  bool _tftInit = false;
  void drawTft(const SystemState& st);
  unsigned long _lastMs = 0, _lastProbeMs = 0;
  uint32_t _count = 0;
};
