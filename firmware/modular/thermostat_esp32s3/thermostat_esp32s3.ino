// =======================================================================
//  Модульная система «Бойлерная»: ТЕРМОСТАТ КОМНАТЫ (ESP32-S3, 4" 480×480, ST7701 + GT911)
//  Та же плата, что у экрана схемы. Один термостат на зону.
//
//  * На шине RS-485 (Serial1: RX GPIO1, TX GPIO2, 9600) - модуль с адресом 79 + номер зоны
//    (зона 1 -> 80 … зона 7 -> 86). Зона выбирается на самом термостате: долгое нажатие
//    на название комнаты.
//  * Модуль логики раз в 2 с пишет термостату данные зоны и читает изменение уставки.
//    Уставка, изменённая на термостате, сразу применяется логикой и уходит в Home Assistant.
//  * Обновление - из приложения, как у экрана: по WiFi (если задан в secrets.h при первой
//    прошивке) или по шине.
//
//  Регистры (holding, пишет логика): 0 счётчик, 1 воздух ×10 (0x8000 нет), 2 пол ×10,
//    3 уставка ×10, 4 флаги (бит0 греет, бит1 лето, бит2 зона выключена), 5 улица ×10,
//    6 время (минут с полуночи, 0xFFFF нет), 7 номер зоны, 8..23 название (UTF-8, 32 байта).
//  Регистры (input, читает логика): 0 счётчик изменений, 1 новая уставка ×10, 2 номер зоны.
//
//  Arduino IDE: «ESP32S3 Dev Module», PSRAM: OPI PSRAM, Flash Size: 16MB,
//  Partition Scheme: «16M Flash (3MB APP/9.9MB FATFS)».
//  Библиотеки: lvgl 8.3.11 (+ lv_conf.h из папки экрана), GFX Library for Arduino 1.3.1,
//  TAMC_GT911, BnModule (firmware/modular/lib).
// =======================================================================
#define THERMO_FW_VERSION 100      // 1.0.0
#include <Arduino_GFX_Library.h>
#include <lvgl.h>
#include <Preferences.h>
#include <BnModule.h>
#include "src/thermo_ui.h"
#include "doDisplay.h"
#include "net_config.h"
#include "bn_ota.h"
#include <WiFi.h>

#define THERMO_BASE_ADDR  79       // адрес = 79 + номер зоны

static volatile uint16_t hr[24];   // данные от логики
static uint16_t chSeq = 0, chSp10 = 0;
static unsigned long lastWriteMs = 0;
static uint8_t zone = 1;

class ThermoRegs : public BnRegs {
public:
  bool readHolding(uint16_t a, uint16_t& v) override { if (a >= 24) return false; v = hr[a]; return true; }
  bool writeHolding(uint16_t a, uint16_t v) override { if (a >= 24) return false; hr[a] = v; lastWriteMs = millis(); return true; }
  bool readInput(uint16_t a, uint16_t& v) override {
    if (a == 0) { v = chSeq; return true; }
    if (a == 1) { v = chSp10; return true; }
    if (a == 2) { v = zone; return true; }
    return false;
  }
};
static ThermoRegs regs;
static BnSlave mb;

static float t10(uint16_t v) { return v == 0x8000 ? NAN : (int16_t)v / 10.0f; }

extern "C" void thermo_ui_on_setpoint(float sp) {
  chSp10 = (uint16_t)lroundf(sp * 10.0f);
  chSeq = chSeq + 1; if (!chSeq) chSeq = 1;
  hr[3] = chSp10;                   // показать сразу, логика подтвердит
}
extern "C" void thermo_ui_on_zone(int z) {
  Preferences p; p.begin("bn_thermo", false); p.putUChar("zone", (uint8_t)z); p.end();
  zone = z;
  mb.setAddress(THERMO_BASE_ADDR + z);
  for (int i = 0; i < 24; i++) hr[i] = 0;
  hr[1] = hr[2] = hr[3] = hr[5] = 0x8000; hr[6] = 0xFFFF;
}

void setup() {
  Serial.begin(115200);
  Preferences p; p.begin("bn_thermo", true); zone = p.getUChar("zone", 1); p.end();
  if (zone < 1 || zone > 7) zone = 1;
  for (int i = 0; i < 24; i++) hr[i] = 0;
  hr[1] = hr[2] = hr[3] = hr[5] = 0x8000; hr[6] = 0xFFFF;
  touch_init();
  setup_display();
  Serial1.begin(9600, SERIAL_8N1, 1, 2);
  mb.begin(Serial1, 9600, THERMO_BASE_ADDR + zone, &regs, BnModuleInfo{BN_TYPE_THERMOSTAT, THERMO_FW_VERSION, 1});
  mb.onFwStart = bnOtaStart;
  netConfigLoad();
  if (g_net.ssid.length()) { WiFi.mode(WIFI_STA); WiFi.begin(g_net.ssid.c_str(), g_net.pass.c_str()); }
}

void loop() {
  mb.poll();
  bnOtaLoop(mb);
  display_loop();
  static unsigned long lastUi = 0;
  if (millis() - lastUi >= 500) {
    lastUi = millis();
    thermo_view_t v{};
    for (int i = 0; i < 16; i++) { v.name[i * 2] = hr[8 + i] >> 8; v.name[i * 2 + 1] = hr[8 + i] & 0xFF; }
    v.name[32] = 0;
    v.air = t10(hr[1]); v.floor_t = t10(hr[2]); v.setpoint = t10(hr[3]); v.outdoor = t10(hr[5]);
    v.minute = hr[6] == 0xFFFF ? -1 : hr[6];
    v.heating = hr[4] & 1; v.summer = hr[4] & 2; v.inactive = hr[4] & 4;
    v.link = lastWriteMs && millis() - lastWriteMs < 10000;
    v.zone = zone;
    if (!v.name[0]) snprintf(v.name, sizeof v.name, "Зона %d", zone);
    thermo_ui_update(&v);
  }
}
