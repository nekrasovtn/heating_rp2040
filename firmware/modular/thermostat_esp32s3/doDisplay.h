// =======================================================================
//  Дисплей 4" 480×480 (ST7701, параллельная шина RGB) + тач GT911 + LVGL 8.
//  Общий файл экрана схемы и термостата (функцию создания интерфейса BN_UI_INIT
//  задаёт скетч до #include "doDisplay.h").
//
//  v2.0 - ядро Arduino ESP32 3.x (ESP-IDF 5), драйвер esp_lcd напрямую (без GFX Library):
//   * ДВА полных кадра в PSRAM. LVGL рисует в «задний» кадр только изменённые области,
//     кадры меняются местами по сигналу кадровой развёртки экрана - картинка без разрывов;
//     изменённые области сразу переносятся и во второй кадр (режим direct_mode);
//   * промежуточные (bounce) буферы во внутренней памяти: экран читает кадр через них,
//     развёртка не «спорит» с отрисовкой за PSRAM и не сбивается;
//   * LVGL работает в своей задаче (ядро 1); код из loop(), который меняет интерфейс,
//     берёт BN_LV_LOCK() / BN_LV_UNLOCK().
//   Не хватило памяти на два кадра - один кадр и две полосы во внутренней памяти (как v1.1).
//
//  v2.1.1 - по умолчанию снова ОДИН кадр и развёртка прямо из PSRAM на 12 МГц, как в образце
//   (GFX Library), LVGL рисует полосами во внутренней памяти. На реальной плате режим двух кадров
//   с промежуточными буферами давал розовые цвета и мигание. Включить его: BN_DOUBLE_FB 1.
//  v2.1.2: убрана инверсия цветов (0x21 -> 0x20); развёртка через bounce-буферы во внутренней памяти
//   (экран не сбивается, когда WiFi и отрисовка нагружают PSRAM); память LVGL - во внутренней RAM.
//   При включении 2 с показываются цветные полосы (проверка проводов цвета, BN_COLOR_BARS 0 - убрать).
// =======================================================================
#pragma once
#include <freertos/FreeRTOS.h>
#include <freertos/semphr.h>
#include <esp_heap_caps.h>
#include <esp_lcd_panel_rgb.h>
#include <esp_lcd_panel_ops.h>
#include <esp_cache.h>
#include "bn_st7701.h"

#ifndef BN_UI_INIT
#define BN_UI_INIT ui_init
#endif
#define BN_W 480
#define BN_H 480
#define BN_BL_PIN 38
#ifndef BN_DOUBLE_FB
#define BN_DOUBLE_FB 0               // 1 - два кадра + bounce-буферы (экспериментально)
#endif
#ifndef BN_COLOR_BARS
#define BN_COLOR_BARS 0              // проверочные полосы при включении (выключены)
#endif
#define BN_PCLK_HZ (BN_DOUBLE_FB ? 11000000 : 12000000)
#define BN_BOUNCE_LINES 20           // 2 × 480×20×2 = 38 КБ внутренней памяти
#define BN_LV_LINES 40               // запасной вариант: полосы по 40 строк

#include "touch.h"

static esp_lcd_panel_handle_t bn_panel = nullptr;
static lv_disp_draw_buf_t draw_buf;
static lv_disp_drv_t disp_drv;
static SemaphoreHandle_t bn_lv_mutex = nullptr, bn_vsync = nullptr;
static bool bn_lv_task_on = false, bn_double_fb = false;
static void *bn_fb[2] = {nullptr, nullptr};
unsigned long currentTimes;

#define BN_LV_LOCK()   do { if (bn_lv_mutex) xSemaphoreTakeRecursive(bn_lv_mutex, portMAX_DELAY); } while (0)
#define BN_LV_UNLOCK() do { if (bn_lv_mutex) xSemaphoreGiveRecursive(bn_lv_mutex); } while (0)

// Яркость подсветки 0..255
void bn_backlight(uint8_t v) { ledcWrite(BN_BL_PIN, v); }

// ---------- ST7701: команды по 3-проводному SPI (9 бит: D/C + байт), CS 39, SCK 48, SDA 47 ----------
#define ST_CS 39
#define ST_SCK 48
#define ST_SDA 47
static void st_bit(bool b) { digitalWrite(ST_SDA, b); delayMicroseconds(1); digitalWrite(ST_SCK, HIGH); delayMicroseconds(1); digitalWrite(ST_SCK, LOW); }
static void st_word(bool data, uint8_t v) { st_bit(data); for (int i = 7; i >= 0; i--) st_bit((v >> i) & 1); }
static void st_cmd(uint8_t c) { digitalWrite(ST_CS, LOW); st_word(false, c); digitalWrite(ST_CS, HIGH); }
static void st_run(const uint8_t* op, size_t len) {
  for (size_t i = 0; i < len; i++) {
    uint8_t l = 0;
    switch (op[i]) {
      case BEGIN_WRITE: digitalWrite(ST_CS, LOW); break;
      case WRITE_C8_D16: l++;   /* fall through */
      case WRITE_C8_D8: l++;    /* fall through */
      case WRITE_COMMAND_8: st_word(false, op[++i]); break;
      case WRITE_C16_D16: l = 2; /* fall through */
      case WRITE_COMMAND_16: st_word(false, op[i + 1]); st_word(false, op[i + 2]); i += 2; break;
      case WRITE_DATA_8: l = 1; break;
      case WRITE_DATA_16: l = 2; break;
      case WRITE_BYTES: l = op[++i]; break;
      case END_WRITE: digitalWrite(ST_CS, HIGH); break;
      case DELAY: delay(op[++i]); break;
    }
    while (l--) st_word(true, op[++i]);
  }
}
static void st7701_init() {
  pinMode(ST_CS, OUTPUT); pinMode(ST_SCK, OUTPUT); pinMode(ST_SDA, OUTPUT);
  digitalWrite(ST_CS, HIGH); digitalWrite(ST_SCK, LOW); digitalWrite(ST_SDA, LOW);
  st_cmd(0x01); delay(120);                                  // программный сброс
  st_run(bn_st7701_init, sizeof(bn_st7701_init));
  st_cmd(0x20);                                              // v2.1.2: БЕЗ инверсии (с 0x21 цвета были негативом - розовые)
  static const uint8_t rot0[] = {BEGIN_WRITE, WRITE_COMMAND_8, 0xFF, WRITE_BYTES, 5, 0x77, 0x01, 0x00, 0x00, 0x10,
    WRITE_C8_D8, 0xC7, 0x00, WRITE_COMMAND_8, 0xFF, WRITE_BYTES, 5, 0x77, 0x01, 0x00, 0x00, 0x00,
    WRITE_C8_D8, 0x36, 0x00, END_WRITE};
  st_run(rot0, sizeof(rot0));
}

// ---------- развёртка ----------
static bool IRAM_ATTR bn_on_vsync(esp_lcd_panel_handle_t, const esp_lcd_rgb_panel_event_data_t*, void*) {
  BaseType_t w = pdFALSE;
  if (bn_vsync) xSemaphoreGiveFromISR(bn_vsync, &w);
  return w == pdTRUE;
}

static bool bn_panel_create(int nfb) {
  esp_lcd_rgb_panel_config_t c = {};
  c.clk_src = LCD_CLK_SRC_DEFAULT;
  c.timings.pclk_hz = BN_PCLK_HZ;
  c.timings.h_res = BN_W; c.timings.v_res = BN_H;
  c.timings.hsync_pulse_width = 8; c.timings.hsync_back_porch = 50; c.timings.hsync_front_porch = 10;
  c.timings.vsync_pulse_width = 8; c.timings.vsync_back_porch = 20; c.timings.vsync_front_porch = 10;
  c.timings.flags.hsync_idle_low = 0; c.timings.flags.vsync_idle_low = 0;
  c.timings.flags.de_idle_high = 0; c.timings.flags.pclk_active_neg = 0; c.timings.flags.pclk_idle_high = 0;
  c.data_width = 16; c.bits_per_pixel = 16;
  c.num_fbs = nfb;
  c.bounce_buffer_size_px = BN_W * BN_BOUNCE_LINES;   // экран читает кадр через буферы во внутренней памяти
  c.dma_burst_size = 64;
  c.hsync_gpio_num = 16; c.vsync_gpio_num = 17; c.de_gpio_num = 18; c.pclk_gpio_num = 21; c.disp_gpio_num = -1;
  const int pins[16] = {4, 5, 6, 7, 15, 8, 20, 3, 46, 9, 10, 11, 12, 13, 14, 0};   // B0..B4, G0..G5, R0..R4
  for (int i = 0; i < 16; i++) c.data_gpio_nums[i] = pins[i];
  c.flags.fb_in_psram = 1;
  if (esp_lcd_new_rgb_panel(&c, &bn_panel) != ESP_OK) { bn_panel = nullptr; return false; }
  esp_lcd_rgb_panel_event_callbacks_t cb = {};
  cb.on_vsync = bn_on_vsync;
  esp_lcd_rgb_panel_register_event_callbacks(bn_panel, &cb, nullptr);
  esp_lcd_panel_reset(bn_panel);
  esp_lcd_panel_init(bn_panel);
  return true;
}

#if BN_COLOR_BARS
// Проверка проводов цвета (4 с при включении). Слева направо 16 полос - по одной на линию данных
// (0-4 синий B0..B4, 5-10 зелёный G0..G5, 11-15 красный R0..R4), белые черты - границы цветов.
//  верхняя треть:  горит ТОЛЬКО эта линия (видно её цвет и «вес»: старший разряд - ярко);
//  средняя треть:  горят ВСЕ линии, КРОМЕ этой (белый с оттенком);
//  нижняя треть:   плавные шкалы красного, зелёного, синего и серого (по 40 строк).
static void bn_color_bars() {
  void* fb = nullptr;
  if (esp_lcd_rgb_panel_get_frame_buffer(bn_panel, 1, &fb) != ESP_OK || !fb) return;
  uint16_t* p = (uint16_t*)fb;
  for (int y = 0; y < BN_H; y++)
    for (int x = 0; x < BN_W; x++) {
      uint16_t c;
      int line = x / 30;
      if (y < 320) {
        c = (y < 160) ? (uint16_t)(1u << line) : (uint16_t)(0xFFFF ^ (1u << line));
        if (x == 150 || x == 151 || x == 330 || x == 331) c = 0xFFFF;     // границы B|G|R
      } else {
        int r = x * 32 / BN_W, g = x * 64 / BN_W;
        switch ((y - 320) / 40) { case 0: c = r << 11; break; case 1: c = g << 5; break; case 2: c = r; break;
                                  default: c = (r << 11) | (g << 5) | r; }
      }
      p[y * BN_W + x] = c;
    }
  esp_cache_msync(fb, BN_W * BN_H * 2, ESP_CACHE_MSYNC_FLAG_DIR_C2M | ESP_CACHE_MSYNC_FLAG_UNALIGNED);
  delay(4000);
}
#endif

// Два кадра: перенести изменённые области только что показанного кадра в другой
static void bn_sync_other(lv_color_t* shown) {
  lv_disp_t* d = _lv_refr_get_disp_refreshing();
  lv_color_t* other = (shown == (lv_color_t*)bn_fb[0]) ? (lv_color_t*)bn_fb[1] : (lv_color_t*)bn_fb[0];
  for (int i = 0; i < d->inv_p; i++) {
    if (d->inv_area_joined[i]) continue;
    const lv_area_t& a = d->inv_areas[i];
    int w = lv_area_get_width(&a) * sizeof(lv_color_t);
    for (int y = a.y1; y <= a.y2; y++) memcpy(other + y * BN_W + a.x1, shown + y * BN_W + a.x1, w);
  }
}

void my_disp_flush(lv_disp_drv_t* drv, const lv_area_t* area, lv_color_t* color_p) {
  if (bn_double_fb) {
    if (lv_disp_flush_is_last(drv)) {
      xSemaphoreTake(bn_vsync, 0);                               // сбросить старый сигнал
      esp_lcd_panel_draw_bitmap(bn_panel, 0, 0, BN_W, BN_H, color_p);   // это наш кадр - драйвер лишь переключит
      xSemaphoreTake(bn_vsync, pdMS_TO_TICKS(60));               // дождаться, пока экран начнёт показывать его
      bn_sync_other(color_p);
    }
  } else {
    esp_lcd_panel_draw_bitmap(bn_panel, area->x1, area->y1, area->x2 + 1, area->y2 + 1, color_p);
  }
  lv_disp_flush_ready(drv);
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
    if (wait > 10) wait = 10;
    vTaskDelay(pdMS_TO_TICKS(wait));
  }
}

void setup_display() {
  st7701_init();
  ledcAttach(BN_BL_PIN, 600, 8);
  ledcWrite(BN_BL_PIN, 150);
  bn_vsync = xSemaphoreCreateBinary();

  lv_init();
  if (BN_DOUBLE_FB && bn_panel_create(2) && esp_lcd_rgb_panel_get_frame_buffer(bn_panel, 2, &bn_fb[0], &bn_fb[1]) == ESP_OK) {
    bn_double_fb = true;
    memset(bn_fb[0], 0, BN_W * BN_H * 2); memset(bn_fb[1], 0, BN_W * BN_H * 2);
    lv_disp_draw_buf_init(&draw_buf, bn_fb[0], bn_fb[1], BN_W * BN_H);
  } else {
    if (bn_panel) { esp_lcd_panel_del(bn_panel); bn_panel = nullptr; }
    if (!bn_panel_create(1)) return;
#if BN_COLOR_BARS
    bn_color_bars();
#endif
    size_t px = BN_W * BN_LV_LINES;
    lv_color_t* b1 = (lv_color_t*)heap_caps_malloc(px * sizeof(lv_color_t), MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
    lv_color_t* b2 = (lv_color_t*)heap_caps_malloc(px * sizeof(lv_color_t), MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
    if (!b1 || !b2) return;
    lv_disp_draw_buf_init(&draw_buf, b1, b2, px);
  }
  lv_disp_drv_init(&disp_drv);
  disp_drv.hor_res = BN_W;
  disp_drv.ver_res = BN_H;
  disp_drv.flush_cb = my_disp_flush;
  disp_drv.draw_buf = &draw_buf;
  disp_drv.direct_mode = bn_double_fb ? 1 : 0;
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

// Если задача LVGL не запустилась - отрисовка из loop()
void display_loop() {
  if (bn_lv_task_on) return;
  if (millis() - currentTimes >= 5) {
    currentTimes = millis();
    lv_timer_handler();
  }
}
