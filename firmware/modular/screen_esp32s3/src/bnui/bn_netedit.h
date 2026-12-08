#pragma once
// Окно «Сеть WiFi» с экранной клавиатурой (экран схемы и термостат).
#ifdef __cplusplus
extern "C" {
#endif
#include <stdbool.h>
#include "lvgl.h"
void bn_netedit_open(const char* ssid, const char* host, bool dark);
// Реализует прошивка: pass пустой - оставить прежний пароль.
void bn_netedit_on_save(const char* ssid, const char* pass, const char* host);
#ifdef __cplusplus
}
#endif
