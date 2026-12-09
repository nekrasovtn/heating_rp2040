#include "net_config.h"   // имя и пароль сети - из памяти модуля (см. net_config.h)

byte tries = 3;
//unsigned long currentTimes;

void setup_wifi(void) {

////////////////////////////////////////////////////////////////////////////////////////////////////////
// v2.1.1: без записи настроек WiFi во флеш (каждая запись - сбой развёртки экрана)
WiFi.persistent(false);
WiFi.mode(WIFI_STA);
WiFi.setAutoReconnect(true);
if (g_net.ssid.length()) WiFi.begin(g_net.ssid.c_str(), g_net.pass.c_str());

 while (--tries && WiFi.status() != WL_CONNECTED) {
  delay(500);
  }

}

void wifi_loop_status()
{
if (WiFi.status() != WL_CONNECTED)
  {
    lv_obj_set_style_bg_opa(ui_btWiFist, 0, LV_PART_MAIN | LV_STATE_DEFAULT);
    //Serial.println("Non Connecting to WiFi..");
    // v2.1.1: не чаще раза в 30 с (раньше - каждые 2 с, подключение не успевало завершиться)
    static unsigned long lastTry = 0;
    if (g_net.ssid.length() && millis() - lastTry > 30000) { lastTry = millis(); WiFi.begin(g_net.ssid.c_str(), g_net.pass.c_str()); }
  }
else
  {

    lv_obj_set_style_bg_opa(ui_btWiFist, 255, LV_PART_MAIN | LV_STATE_DEFAULT);

  }
}