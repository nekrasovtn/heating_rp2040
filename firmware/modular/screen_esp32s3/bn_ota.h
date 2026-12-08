#pragma once
// =======================================================================
//  Обновление прошивки экрана по WiFi из Home Assistant.
//  Команду «обновить» модуль получает по шине (как модули RP2040: HA -> ESP-шлюз -> модуль логики).
//  Если экран в WiFi, он сам скачивает файл, который интеграция положила в
//  http://<адрес HA>:8123/local/rp2040/m<адрес модуля>/firmware.bin.gz - секунды вместо
//  получаса по шине. Не вышло (нет WiFi / адреса / файла) - файл принимается по шине.
//  MD5 проверяется в обоих случаях; при ошибке экран остаётся на старой прошивке.
// =======================================================================
#include <WiFi.h>
#include <HTTPClient.h>
#include <Update.h>
#include <BnModule.h>
#include "net_config.h"

#ifndef BN_HA_PORT
#define BN_HA_PORT 8123
#endif

static volatile bool g_otaReq = false;
static uint32_t g_otaSize = 0;
static char g_otaMd5[33] = {0};

// вызывается библиотекой при команде «обновить»: true - качаем сами
bool bnOtaStart(uint32_t size, const char* md5) {
  if (WiFi.status() != WL_CONNECTED || !g_net.mqtt.length()) return false;
  g_otaSize = size; strncpy(g_otaMd5, md5, 32); g_otaReq = true;
  return true;
}

void bnOtaLoop(BnSlave& bus) {
  if (!g_otaReq) return;
  g_otaReq = false;
  String url = "http://" + g_net.mqtt + ":" + String(BN_HA_PORT) + "/local/rp2040/m" + String(bus.address()) + "/firmware.bin.gz";
  HTTPClient http;
  http.setTimeout(15000);
  if (!http.begin(url) || http.GET() != 200 || (uint32_t)http.getSize() != g_otaSize) {
    http.end(); bus.fwSelfDone(false, 0); return;            // по шине
  }
  if (!Update.begin(g_otaSize, U_FLASH)) { http.end(); bus.fwSelfDone(false, 1); return; }
  Update.setMD5(g_otaMd5);
  WiFiClient* st = http.getStreamPtr();
  uint8_t buf[2048]; uint32_t got = 0; unsigned long last = millis();
  while (got < g_otaSize && millis() - last < 15000) {
    size_t av = st->available();
    if (!av) { delay(2); bus.poll(); continue; }             // шину не бросаем - мастер видит прогресс
    int n = st->readBytes(buf, min(av, sizeof(buf)));
    if (n <= 0) continue;
    if (Update.write(buf, n) != (size_t)n) { Update.abort(); http.end(); bus.fwSelfDone(false, 2); return; }
    got += n; last = millis();
    bus.fwSelfProgress(got); bus.poll();
  }
  http.end();
  if (got < g_otaSize) { Update.abort(); bus.fwSelfDone(false, 3); return; }
  bus.fwSelfDone(Update.end(), 4);                           // MD5 не сошёлся - ошибка 4
}
