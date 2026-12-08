// =======================================================================
//  Модульная система «Бойлерная»: ЭКРАН СХЕМЫ (ESP32-S3, 4" 480×480, ST7701 + GT911)
//
//  Прошивка-пример 250706_Ekran_bez_mozgov без изменений в работе (интерфейс, регистры
//  Modbus на адресе 66, MQTT, время по NTP), плюс:
//    * паспорт модуля и ОБНОВЛЕНИЕ ИЗ ПРИЛОЖЕНИЯ: по WiFi из Home Assistant (секунды),
//      без WiFi - по шине RS-485 через модуль логики (около получаса);
//    * имя/пароль WiFi и MQTT не в исходниках, а в памяти модуля (см. net_config.h, secrets_example.h).
//
//  Arduino IDE: плата «ESP32S3 Dev Module», PSRAM: OPI PSRAM, Flash Size: 16MB,
//  Partition Scheme: «16M Flash (3MB APP/9.9MB FATFS)» - ДВЕ области приложения, иначе
//  обновление невозможно (экран сообщит «мала область» в приложении).
//  Библиотеки: lvgl 8.3.11 (+ lv_conf.h), GFX Library for Arduino 1.3.1, TAMC_GT911,
//  PubSubClient, GParser, GyverNTP, BnModule (firmware/modular/lib).
// =======================================================================
#define SCREEN_FW_VERSION 100      // 1.0.0
#include <Arduino_GFX_Library.h>
#include <lvgl.h>
#include "src/ui/ui.h"
#include <WiFi.h>
#include <PubSubClient.h>
#include <GParser.h>
#include <EEPROM.h>
#include "doSetData.h"
#include "doGetData.h"
#include "doMbSlave.h"
#include "doMqtt.h"          // MQTT модуль
#include "doWiFi.h"
#include "doDisplay.h"
#include <GyverNTP.h>

#include "doMbDataManage.h"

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
  Serial.begin(9600);
  Serial1.begin(9600, SERIAL_8N1, 1, 2);

  // Инициализация сетевых компонентов
  netConfigLoad();    // имя/пароль сети и MQTT - из памяти модуля
  setup_wifi();
  mqttSetup();        // Инициализация MQTT
  NTP.begin(3);       // Запуск NTP клиента

  // Инициализация Modbus и дисплея
  MBsetup();

  // Инициализация времени
  lastTimeUpdate = millis();
  lastDataUpdate = millis();
}

void loop() {
  unsigned long currentMillis = millis();

  // Обязательные частые вызовы
  //mqttLoop();         // Обслуживание MQTT
  display_loop();     // Обслуживание дисплея
  MBloop();           // Обслуживание Modbus

  // Обновление времени каждую секунду
  if (currentMillis - lastTimeUpdate >= TIME_UPDATE_INTERVAL) {
    lastTimeUpdate = currentMillis;
    
    // Форматирование и установка времени
    int hours = NTP.hour();
    int minutes = NTP.minute();
    char timeStr[6];
    snprintf(timeStr, sizeof(timeStr), "%02d:%02d", hours, minutes);
    lv_label_set_text(ui_LbTime, timeStr);
    
    // Обновление NTP
    NTP.tick();
  }

  // Обновление данных каждые 2 секунды
  if (currentMillis - lastDataUpdate >= DATA_UPDATE_INTERVAL) {
    lastDataUpdate = currentMillis;
    mqttLoop();
    // Проверка и восстановление WiFi
    wifi_loop_status();
    
    // Обновление данных на дисплее
    DMloop();
    
    // При необходимости обновить NTP
    if (NTP.statusChanged() && NTP.online()) {
      NTP.updateNow();
    }
  }
}