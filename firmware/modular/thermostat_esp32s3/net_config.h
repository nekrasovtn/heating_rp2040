#pragma once
// =======================================================================
//  Сеть экрана (WiFi, MQTT) - не в исходниках, а в памяти модуля (NVS).
//  Если при сборке есть secrets.h с непустыми значениями - они записываются в NVS
//  (первая прошивка по USB из Arduino IDE). Прошивки из обновлений secrets.h не имеют
//  и берут сохранённое. Нет ни того, ни другого - экран работает без WiFi (только RS-485).
//  v1.2: WiFi и MQTT можно передать и без Arduino IDE:
//   * по USB - приложение «Бойлерная» сразу после прошивки шлёт строку
//     «BNCFG<TAB>сеть<TAB>пароль<TAB>адрес HA/MQTT<TAB>логин MQTT<TAB>пароль MQTT», модуль отвечает «BNCFG OK»;
//   * на самом экране - в настройках (экранная клавиатура).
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

#include <WiFi.h>
struct NetCfg { String ssid, pass, mqtt, mqttUser, mqttPass; };
inline NetCfg g_net;
inline volatile bool g_net_changed = false;     // сеть сменили - переподключиться

inline void netConfigSave(const String& ssid, const String& pass, const String& mqtt, const String& mu, const String& mp) {
  Preferences p;
  p.begin("bn_net", false);
  p.putString("ssid", ssid); p.putString("pass", pass);
  p.putString("mqtt", mqtt); p.putString("muser", mu); p.putString("mpass", mp);
  p.end();
  g_net.ssid = ssid; g_net.pass = pass; g_net.mqtt = mqtt; g_net.mqttUser = mu; g_net.mqttPass = mp;
  g_net_changed = true;
}

// Приём настроек сети по USB (из loop()). Пароли в журнал не пишем.
inline void netSerialLine(Stream& s, String& buf) {
  while (s.available()) {
    char c = (char)s.read();
    if (c == '\r') continue;
    if (c != '\n') { if (buf.length() < 300) buf += c; continue; }
    if (buf.startsWith("BNCFG\t")) {
      String f[5]; int from = 6;
      for (int i = 0; i < 5; i++) {
        int t = buf.indexOf('\t', from);
        f[i] = t < 0 ? buf.substring(from) : buf.substring(from, t);
        from = t < 0 ? buf.length() : t + 1;
      }
      if (f[0].length()) { netConfigSave(f[0], f[1], f[2], f[3], f[4]); s.println("BNCFG OK"); }
      else s.println("BNCFG ERR");
    }
    buf = "";
  }
}
inline void netSerialPoll() {
  static String b1;
  netSerialLine(Serial, b1);
#if defined(ARDUINO_USB_MODE) && ARDUINO_USB_MODE && !ARDUINO_USB_CDC_ON_BOOT
  // встроенный USB платы (если кабель подключён к нему, а не к переходнику CH340)
#if ESP_ARDUINO_VERSION_MAJOR >= 3
  static HWCDC BN_HWCDC;                       // в ядре 3.x своего объекта нет, если Serial - это UART0
#else
  #define BN_HWCDC USBSerial
#endif
  static bool hw = false; static String b2;
  if (!hw) { BN_HWCDC.begin(); hw = true; }
  netSerialLine(BN_HWCDC, b2);
#endif
}
// Сеть сменили - переподключиться (из loop()).
inline void netApplyIfChanged() {
  if (!g_net_changed) return;
  g_net_changed = false;
  WiFi.disconnect();
  if (g_net.ssid.length()) { WiFi.mode(WIFI_STA); WiFi.begin(g_net.ssid.c_str(), g_net.pass.c_str()); }
}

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
