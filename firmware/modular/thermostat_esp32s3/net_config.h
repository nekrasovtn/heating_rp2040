#pragma once
// =======================================================================
//  Сеть экрана (WiFi, MQTT) - не в исходниках, а в памяти модуля (NVS).
//  Если при сборке есть secrets.h с непустыми значениями - они записываются в NVS
//  (первая прошивка по USB из Arduino IDE). Прошивки из обновлений secrets.h не имеют
//  и берут сохранённое. Нет ни того, ни другого - экран работает без WiFi (только RS-485).
// =======================================================================
#include <Preferences.h>
#if __has_include("secrets.h")
  #include "secrets.h"
#else
  #define BN_WIFI_SSID      ""
  #define BN_WIFI_PASSWORD  ""
  #define BN_MQTT_SERVER    ""
  #define BN_MQTT_USER      ""
  #define BN_MQTT_PASSWORD  ""
#endif

struct NetCfg { String ssid, pass, mqtt, mqttUser, mqttPass; };
inline NetCfg g_net;

inline void netConfigLoad() {
  Preferences p;
  p.begin("bn_net", false);
  if (strlen(BN_WIFI_SSID)) {                    // собрано со своим secrets.h - запомнить
    p.putString("ssid", BN_WIFI_SSID); p.putString("pass", BN_WIFI_PASSWORD);
    p.putString("mqtt", BN_MQTT_SERVER); p.putString("muser", BN_MQTT_USER); p.putString("mpass", BN_MQTT_PASSWORD);
  }
  g_net.ssid = p.getString("ssid", ""); g_net.pass = p.getString("pass", "");
  g_net.mqtt = p.getString("mqtt", ""); g_net.mqttUser = p.getString("muser", ""); g_net.mqttPass = p.getString("mpass", "");
  p.end();
}
