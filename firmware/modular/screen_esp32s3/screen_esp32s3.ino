// =======================================================================
//  Модульная система «Бойлерная»: ЭКРАН СХЕМЫ (ESP32-S3, 4" 480×480, ST7701 + GT911)
//
//  Прошивка-пример 250706_Ekran_bez_mozgov без изменений в работе (интерфейс, регистры
//  Modbus на адресе 66, время по NTP), плюс:
//    * паспорт модуля и ОБНОВЛЕНИЕ ИЗ ПРИЛОЖЕНИЯ: по WiFi из Home Assistant (секунды),
//      без WiFi - по шине RS-485 через модуль логики (около получаса);
//    * имя/пароль WiFi и MQTT не в исходниках, а в памяти модуля (см. net_config.h, secrets_example.h).
//  v1.1:
//    * три вида: «Пример» (как было), «Новый» (карточки и вкладки), «Продвинутый» (анимированная
//      схема) - см. screen_views.h; на «Примере» вид меняется долгим нажатием на часы;
//    * отрисовка в отдельной задаче, быстрые буферы (doDisplay.h) - анимации плавные;
//    * с модулем логики 7.7: все зоны с названиями, котёл, фазы сети, уставки всех зон с экрана.
//  v1.2: WiFi - по USB сразу после прошивки из приложения или в настройках на экране;
//    время вида «Пример» без интернета - от модуля логики.
//
//  v2.0: ЯДРО Arduino ESP32 3.x (ESP-IDF 5) - дисплей через esp_lcd: два кадра без разрывов,
//  промежуточные буферы во внутренней памяти (doDisplay.h); GFX Library больше не нужна.
//  Arduino IDE (ядро esp32 3.3.x): плата «ESP32S3 Dev Module», PSRAM: OPI PSRAM, Flash Size: 16MB,
//  Partition Scheme: «16M Flash (3MB APP/9.9MB FATFS)» - ДВЕ области приложения, иначе
//  обновление невозможно (экран сообщит «мала область» в приложении).
//  Библиотеки: lvgl 8.3.11 (+ lv_conf.h), TAMC_GT911,
//  GParser, GyverNTP, BnModule (firmware/modular/lib).
// =======================================================================
#define SCREEN_FW_VERSION 221      // 2.2.1: понятные надписи состояния (нагрев, ожидание, нагрет, всё прогрето)
                                   // 2.2.0: новый дизайн в стиле приложения - темы «Графит»/«Тёплая»/по расписанию, «Пример» в новом оформлении, «Новый» (схема из карточек), «Продвинутый» (живая схема), четвёртый вид «Обзор»
                                   // 2.1.4: 2.1.4: правильные цвета - флаг MDT экрана выключен (0xCD 0x00), без проверочных полос
                                   // 2.1.3: настройки, вид и яркость пишутся во флеш через 30 с после последнего изменения (меньше мигания)
                                   // 2.1.2: цвета без инверсии, bounce-буферы, память LVGL во внутренней RAM
                                   // 2.1.1: экран как в образце (один кадр, 12 МГц), без USB-CDC на GPIO19/20, WiFi без записи во флеш
                                   // 2.1.0: без MQTT (данные идут в HA через модуль логики и ESP-шлюз)
#include <lvgl.h>
#include "src/ui/ui.h"
#include <WiFi.h>
#include <GParser.h>
#include <EEPROM.h>
#include "doSetData.h"
#include "doGetData.h"
#include "doMbSlave.h"
#include "doWiFi.h"
#include "doDisplay.h"
#include <GyverNTP.h>

#include "doMbDataManage.h"
#include "screen_views.h"

// Константы для интервалов
const unsigned long TIME_UPDATE_INTERVAL = 1000;     // 1 сек
const unsigned long DATA_UPDATE_INTERVAL = 2000;     // 2 сек

// Переменные для хранения времени
unsigned long lastTimeUpdate = 0;
unsigned long lastDataUpdate = 0;

void setup() {
  // Инициализация периферии
  touch_init();
  setup_display();
  Serial.begin(115200);   // v1.2: 115200 - на этой скорости приложение передаёт WiFi после прошивки
  Serial1.begin(9600, SERIAL_8N1, 1, 2);

  // Инициализация сетевых компонентов
  netConfigLoad();    // сеть и адрес HA - из памяти модуля
  setup_wifi();
  NTP.begin(3);       // Запуск NTP клиента

  // Инициализация Modbus и дисплея
  MBsetup();
  viewsSetup();       // вид экрана и яркость из памяти

  // Инициализация времени
  lastTimeUpdate = millis();
  lastDataUpdate = millis();
}

void loop() {
  unsigned long currentMillis = millis();

  // Обязательные частые вызовы
  display_loop();     // Обслуживание дисплея (если задача отрисовки не запустилась)
  MBloop();           // Обслуживание Modbus
  viewsLoop();        // новые виды экрана: данные раз в секунду
  netSerialPoll();    // WiFi и адрес HA по USB из приложения
  netApplyIfChanged();

  // Обновление времени каждую секунду
  if (currentMillis - lastTimeUpdate >= TIME_UPDATE_INTERVAL) {
    lastTimeUpdate = currentMillis;
    
    // Форматирование и установка времени
    int hours = NTP.hour();
    int minutes = NTP.minute();
    // v1.2: нет интернета (NTP) - время от модуля логики 7.7 (оно приходит из HA через шлюз)
    if (!NTP.online() && extFresh() && extHr[11] != 0xFFFF && extHr[11] < 1440) { hours = extHr[11] / 60; minutes = extHr[11] % 60; }
    char timeStr[6];
    snprintf(timeStr, sizeof(timeStr), "%02d:%02d", hours, minutes);
    BN_LV_LOCK();
    lv_label_set_text(ui_LbTime, timeStr);
    BN_LV_UNLOCK();
    
    // Обновление NTP
    NTP.tick();
  }

  // Обновление данных каждые 2 секунды
  if (currentMillis - lastDataUpdate >= DATA_UPDATE_INTERVAL) {
    lastDataUpdate = currentMillis;
    // Проверка и восстановление WiFi
    BN_LV_LOCK();
    wifi_loop_status();
    // Обновление данных на дисплее
    DMloop();
    BN_LV_UNLOCK();
    
    // При необходимости обновить NTP
    if (NTP.statusChanged() && NTP.online()) {
      NTP.updateNow();
    }
  }
}