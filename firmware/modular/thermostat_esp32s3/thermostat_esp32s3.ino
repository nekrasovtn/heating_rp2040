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
//  v1.1: holding 24..31 (логика 7.7+): котёл, погода, мощность зоны - для вида «Продвинутый»
//    (24 флаги: пламя, запрос тепла, насос пола, бойлер, связь OpenTherm; 25 подача; 26 бойлер;
//    27 вода котла; 28 мощность зоны %; 29 прогноз улицы (изменение); 30 действующая уставка; 31 общая мощность).
//  Регистры (input, читает логика): 0 счётчик изменений, 1 новая уставка ×10, 2 номер зоны.
//  Вид термостата («Обычный» / «Продвинутый») - в том же окне, что и выбор зоны; хранится в памяти.
//  v1.1: отрисовка в отдельной задаче (плавные анимации), см. doDisplay.h.
//  v1.2: WiFi - по USB сразу после прошивки из приложения или в окне зоны на самом термостате.
//
//  v2.0: ЯДРО Arduino ESP32 3.x (ESP-IDF 5) - дисплей через esp_lcd: два кадра без разрывов,
//  промежуточные буферы во внутренней памяти (doDisplay.h); GFX Library больше не нужна.
//  Arduino IDE (ядро esp32 3.3.x): «ESP32S3 Dev Module», PSRAM: OPI PSRAM, Flash Size: 16MB,
//  Partition Scheme: «16M Flash (3MB APP/9.9MB FATFS)».
//  Библиотеки: lvgl 8.3.11 (+ lv_conf.h из папки экрана),
//  TAMC_GT911, BnModule (firmware/modular/lib).
// =======================================================================
#define THERMO_FW_VERSION 213      // 2.1.3: правильные цвета - флаг MDT экрана выключен (0xCD 0x00), без проверочных полос
                                   // 2.1.2: цвета без инверсии, bounce-буферы, память LVGL во внутренней RAM
                                   // 2.1.1: экран как в образце (один кадр, 12 МГц), без USB-CDC на GPIO19/20, WiFi без записи во флеш
#include <lvgl.h>
#include <Preferences.h>
#include <BnModule.h>
#include "src/thermo_ui.h"
#include "src/bn_netedit.h"
#define BN_UI_INIT thermo_ui_init
#include "doDisplay.h"
#include "net_config.h"
#include "bn_ota.h"
#include <WiFi.h>

#define THERMO_BASE_ADDR  79       // адрес = 79 + номер зоны

#define THERMO_HR 32
static volatile uint16_t hr[THERMO_HR];   // данные от логики (24..31 - с логики 7.7)
static unsigned long lastExtMs = 0;
static uint16_t chSeq = 0, chSp10 = 0;
static unsigned long lastWriteMs = 0;
static uint8_t zone = 1;

class ThermoRegs : public BnRegs {
public:
  bool readHolding(uint16_t a, uint16_t& v) override { if (a >= THERMO_HR) return false; v = hr[a]; return true; }
  bool writeHolding(uint16_t a, uint16_t v) override { if (a >= THERMO_HR) return false; hr[a] = v; if (a >= 24) lastExtMs = millis(); else lastWriteMs = millis(); return true; }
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
// Вызывается из задачи интерфейса - сама смена адреса делается в loop() (там же работает шина)
static volatile int pendingZone = 0;
extern "C" void thermo_ui_on_zone(int z) { pendingZone = z; }
static void applyZone(int z) {
  Preferences p; p.begin("bn_thermo", false); p.putUChar("zone", (uint8_t)z); p.end();
  zone = z;
  mb.setAddress(THERMO_BASE_ADDR + z);
  for (int i = 0; i < THERMO_HR; i++) hr[i] = 0;
  hr[1] = hr[2] = hr[3] = hr[5] = 0x8000; hr[6] = 0xFFFF;
  lastExtMs = 0;
}
// Сеть, введённая на термостате (окно зоны -> «WiFi…»). Пароль пустой - оставить прежний.
extern "C" void bn_netedit_on_save(const char* ssid, const char* pass, const char* host) {
  netConfigSave(String(ssid), strlen(pass) ? String(pass) : g_net.pass, String(host));
}
extern "C" void thermo_ui_on_style(int s) {
  Preferences p; p.begin("bn_thermo", false); p.putUChar("style", (uint8_t)s); p.end();
}

void setup() {
  Serial.begin(115200);
  Preferences p; p.begin("bn_thermo", true); zone = p.getUChar("zone", 1); uint8_t style = p.getUChar("style", 0); p.end();
  if (zone < 1 || zone > 7) zone = 1;
  for (int i = 0; i < THERMO_HR; i++) hr[i] = 0;
  hr[1] = hr[2] = hr[3] = hr[5] = 0x8000; hr[6] = 0xFFFF;
  touch_init();
  setup_display();
  BN_LV_LOCK(); thermo_ui_set_style(style); BN_LV_UNLOCK();
  Serial1.begin(9600, SERIAL_8N1, 1, 2);
  mb.begin(Serial1, 9600, THERMO_BASE_ADDR + zone, &regs, BnModuleInfo{BN_TYPE_THERMOSTAT, THERMO_FW_VERSION, 1});
  mb.onFwStart = bnOtaStart;
  netConfigLoad();
  WiFi.persistent(false);          // v2.1.1: настройки WiFi не пишутся во флеш при каждом подключении
  WiFi.setAutoReconnect(true);
  if (g_net.ssid.length()) { WiFi.mode(WIFI_STA); WiFi.begin(g_net.ssid.c_str(), g_net.pass.c_str()); }
}

void loop() {
  if (pendingZone) { applyZone(pendingZone); pendingZone = 0; }
  netSerialPoll();                 // v1.2: WiFi по USB из приложения
  netApplyIfChanged();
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
    v.ext = lastExtMs && millis() - lastExtMs < 15000;
    v.flame = hr[24] & 1; v.demand = hr[24] & 2; v.floor_pump = hr[24] & 4; v.dhw = hr[24] & 8; v.ot_link = hr[24] & 16;
    v.supply = t10(hr[25]); v.dhw_t = t10(hr[26]); v.kotel = t10(hr[27]);
    v.duty = v.ext ? (int)hr[28] : -1; v.fc_delta = t10(hr[29]);
    BN_LV_LOCK();
    thermo_ui_set_net(g_net.ssid.c_str(), g_net.host.c_str(), WiFi.status() == WL_CONNECTED);
    thermo_ui_update(&v);
    BN_LV_UNLOCK();
  }
}
