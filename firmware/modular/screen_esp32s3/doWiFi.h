#include "net_config.h"   // имя и пароль сети - из памяти модуля (см. net_config.h)

byte tries = 3;
//unsigned long currentTimes;

void setup_wifi(void) {

////////////////////////////////////////////////////////////////////////////////////////////////////////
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
    if (g_net.ssid.length()) WiFi.begin(g_net.ssid.c_str(), g_net.pass.c_str());
  }
else
  {

    lv_obj_set_style_bg_opa(ui_btWiFist, 255, LV_PART_MAIN | LV_STATE_DEFAULT);

  }
}