// =======================================================================
//  Дисплей 4" 480×480 (ST7701, параллельная шина RGB) + тач GT911 + LVGL 8.
//  Общий файл экрана схемы и термостата (отличается только функция создания интерфейса
//  BN_UI_INIT, её задаёт скетч до #include "doDisplay.h").
//
//  v1.1 - ускорение:
//   * LVGL работает в своей задаче (ядро 1, каждые 2-10 мс), а не раз в 100 мс из loop():
//     анимации плавные, Modbus/WiFi/MQTT не задерживают отрисовку и наоборот;
//   * два небольших буфера отрисовки (по 40 строк) во ВНУТРЕННЕЙ памяти вместо одного
//     на весь экран в PSRAM: LVGL рисует в быструю память, пока предыдущая полоса
//     копируется в кадр экрана;
//   * код, который из loop() меняет интерфейс, берёт блокировку: BN_LV_LOCK() / BN_LV_UNLOCK().
// =======================================================================
#pragma once
#include <freertos/FreeRTOS.h>
#include <freertos/semphr.h>
#include <esp_heap_caps.h>

#ifndef BN_UI_INIT
#define BN_UI_INIT ui_init
#endif
#define GFX_BL 38
#define BN_LV_LINES 40               // высота полосы отрисовки (2 × 480×40×2 = 75 КБ внутренней памяти)

Arduino_ESP32RGBPanel* bus = new Arduino_ESP32RGBPanel(
    39 /* CS */, 48 /* SCK */, 47 /* SDA */,
    18 /* DE */, 17 /* VSYNC */, 16 /* HSYNC */, 21 /* PCLK */,
    11 /* R0 */, 12 /* R1 */, 13 /* R2 */, 14 /* R3 */, 0 /* R4 */,
    8 /* G0 */, 20 /* G1 */, 3 /* G2 */, 46 /* G3 */, 9 /* G4 */, 10 /* G5 */,
    4 /* B0 */, 5 /* B1 */, 6 /* B2 */, 7 /* B3 */, 15 /* B4 */
);
Arduino_ST7701_RGBPanel* gfx = new Arduino_ST7701_RGBPanel(
    bus, GFX_NOT_DEFINED /* RST */, 0 /* rotation */,
    true /* IPS */, 480 /* width */, 480 /* height */,
    st7701_type1_init_operations, sizeof(st7701_type1_init_operations), true /* BGR */,
    10 /* hsync_front_porch */, 8 /* hsync_pulse_width */, 50 /* hsync_back_porch */,
    10 /* vsync_front_porch */, 8 /* vsync_pulse_width */, 20 /* vsync_back_porch */);

#include "touch.h"

static uint32_t screenWidth;
static uint32_t screenHeight;
static lv_disp_draw_buf_t draw_buf;
static lv_disp_drv_t disp_drv;
static SemaphoreHandle_t bn_lv_mutex = nullptr;
static bool bn_lv_task_on = false;
unsigned long currentTimes;

#define BN_LV_LOCK()   do { if (bn_lv_mutex) xSemaphoreTakeRecursive(bn_lv_mutex, portMAX_DELAY); } while (0)
#define BN_LV_UNLOCK() do { if (bn_lv_mutex) xSemaphoreGiveRecursive(bn_lv_mutex); } while (0)

// Яркость подсветки 0..255
void bn_backlight(uint8_t v) { ledcWrite(0, v); }

void my_disp_flush(lv_disp_drv_t* disp, const lv_area_t* area, lv_color_t* color_p) {
    uint32_t w = (area->x2 - area->x1 + 1);
    uint32_t h = (area->y2 - area->y1 + 1);
    gfx->draw16bitRGBBitmap(area->x1, area->y1, (uint16_t*)&color_p->full, w, h);
    lv_disp_flush_ready(disp);
}

void my_touchpad_read(lv_indev_drv_t* indev_driver, lv_indev_data_t* data) {
    if (touch_has_signal()) {
        if (touch_touched()) {
            data->state = LV_INDEV_STATE_PR;
            data->point.x = touch_last_x;
            data->point.y = touch_last_y;
        } else if (touch_released()) {
            data->state = LV_INDEV_STATE_REL;
        }
    } else {
        data->state = LV_INDEV_STATE_REL;
    }
}

static void bn_lv_task(void*) {
    for (;;) {
        BN_LV_LOCK();
        uint32_t wait = lv_timer_handler();
        BN_LV_UNLOCK();
        if (wait < 2) wait = 2;
        if (wait > 10) wait = 10;          // тач опрашивается не реже, чем раз в 10 мс
        vTaskDelay(pdMS_TO_TICKS(wait));
    }
}

void setup_display() {
    gfx->begin(11000000);
    gfx->fillScreen(BLACK);
#ifdef GFX_BL
    ledcSetup(0, 600, 8);
    ledcAttachPin(GFX_BL, 0);
    ledcWrite(0, 150);
#endif
    lv_init();
    screenWidth = gfx->width();
    screenHeight = gfx->height();

    // Два буфера-полосы во внутренней памяти; если её не хватило - один большой в PSRAM (как раньше)
    size_t px = screenWidth * BN_LV_LINES;
    lv_color_t* b1 = (lv_color_t*)heap_caps_malloc(px * sizeof(lv_color_t), MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
    lv_color_t* b2 = (lv_color_t*)heap_caps_malloc(px * sizeof(lv_color_t), MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
    if (b1 && b2) {
        lv_disp_draw_buf_init(&draw_buf, b1, b2, px);
    } else {
        if (b1) heap_caps_free(b1);
        if (b2) heap_caps_free(b2);
        px = screenWidth * screenHeight;
        b1 = (lv_color_t*)heap_caps_malloc(px * sizeof(lv_color_t), MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
        if (!b1) return;
        lv_disp_draw_buf_init(&draw_buf, b1, NULL, px);
    }
    lv_disp_drv_init(&disp_drv);
    disp_drv.hor_res = screenWidth;
    disp_drv.ver_res = screenHeight;
    disp_drv.flush_cb = my_disp_flush;
    disp_drv.draw_buf = &draw_buf;
    lv_disp_drv_register(&disp_drv);

    static lv_indev_drv_t indev_drv;
    lv_indev_drv_init(&indev_drv);
    indev_drv.type = LV_INDEV_TYPE_POINTER;
    indev_drv.read_cb = my_touchpad_read;
    lv_indev_drv_register(&indev_drv);
    BN_UI_INIT();
    lv_timer_handler();

    bn_lv_mutex = xSemaphoreCreateRecursiveMutex();
    if (bn_lv_mutex && xTaskCreatePinnedToCore(bn_lv_task, "lvgl", 8192, nullptr, 2, nullptr, 1) == pdPASS)
        bn_lv_task_on = true;
}

// Если задача LVGL не запустилась - отрисовка из loop(), как раньше (но чаще: раз в 5 мс)
void display_loop() {
    if (bn_lv_task_on) return;
    if (millis() - currentTimes >= 5) {
        currentTimes = millis();
        lv_timer_handler();
    }
}
