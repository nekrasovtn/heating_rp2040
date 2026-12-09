#pragma once
// =======================================================================
//  Сеть экрана / термостата: WiFi и адрес Home Assistant - в памяти модуля (NVS «bn_net»).
//  Адрес HA нужен для обновления по WiFi (файл прошивки берётся из HA). MQTT не используется
//  (v2.1): все данные идут по RS-485 через модуль логики и ESP-шлюз.
//  Как задать:
//   * по USB - приложение «Бойлерная» сразу после прошивки шлёт строку
//     «BNCFG<TAB>сеть<TAB>пароль<TAB>адрес HA», модуль отвечает «BNCFG OK»;
//   * на самом экране - в настройках (экранная клавиатура);
//   * при сборке в Arduino IDE - secrets.h (BN_WIFI_SSID, BN_WIFI_PASSWORD, BN_HA_HOST).
//  Без сети модуль работает (только RS-485), обновляется по шине.
// =======================================================================
#include <Preferences.h>
#include <WiFi.h>
#if __has_include("secrets.h")
  #include "secrets.h"
#endif
#ifndef BN_WIFI_SSID
  #define BN_WIFI_SSID      ""
  #define BN_WIFI_PASSWORD  ""
#endif
#ifndef BN_HA_HOST
  #ifdef BN_MQTT_SERVER                 // прежний secrets.h: адрес MQTT был адресом HA
    #define BN_HA_HOST BN_MQTT_SERVER
  #else
    #define BN_HA_HOST ""
  #endif
#endif

struct NetCfg { String ssid, pass, host; };
inline NetCfg g_net;
inline volatile bool g_net_changed = false;     // сеть сменили - переподключиться

// ключ «mqtt» оставлен прежним: там же хранился адрес HA у прошивок 1.x
inline void netConfigSave(const String& ssid, const String& pass, const String& host) {
  Preferences p;
  p.begin("bn_net", false);
  p.putString("ssid", ssid); p.putString("pass", pass); p.putString("mqtt", host);
  p.remove("muser"); p.remove("mpass");
  p.end();
  g_net.ssid = ssid; g_net.pass = pass; g_net.host = host;
  g_net_changed = true;
}

// Приём настроек сети по USB (из loop()). Пароли в журнал не пишем.
inline void netSerialLine(Stream& s, String& buf) {
  while (s.available()) {
    char c = (char)s.read();
    if (c == '\r') continue;
    if (c != '\n') { if (buf.length() < 300) buf += c; continue; }
    if (buf.startsWith("BNCFG\t")) {
      String f[3]; int from = 6;
      for (int i = 0; i < 3; i++) {
        int t = buf.indexOf('\t', from);
        f[i] = t < 0 ? buf.substring(from) : buf.substring(from, t);
        from = t < 0 ? buf.length() : t + 1;
      }
      if (f[0].length()) { netConfigSave(f[0], f[1], f[2]); s.println("BNCFG OK"); }
      else s.println("BNCFG ERR");
    }
    buf = "";
  }
}
inline void netSerialPoll() {
  static String b1;
  netSerialLine(Serial, b1);
  // v2.1.1: встроенный USB (HWCDC) больше не слушаем - на этой плате его выводы GPIO19/20
  // заняты тачем (SDA) и цветом экрана (G1); кабель для прошивки и WiFi - порт с CH340.
}
// Сеть сменили - переподключиться (из loop()).
inline void netApplyIfChanged() {
  if (!g_net_changed) return;
  g_net_changed = false;
  WiFi.disconnect();
  if (g_net.ssid.length()) { WiFi.persistent(false); WiFi.mode(WIFI_STA); WiFi.begin(g_net.ssid.c_str(), g_net.pass.c_str()); }
}

inline void netConfigLoad() {
  Preferences p;
  p.begin("bn_net", false);
  if (strlen(BN_WIFI_SSID)) {                    // собрано со своим secrets.h - запомнить
    p.putString("ssid", BN_WIFI_SSID); p.putString("pass", BN_WIFI_PASSWORD); p.putString("mqtt", BN_HA_HOST);
  }
  g_net.ssid = p.getString("ssid", ""); g_net.pass = p.getString("pass", ""); g_net.host = p.getString("mqtt", "");
  p.end();
}
