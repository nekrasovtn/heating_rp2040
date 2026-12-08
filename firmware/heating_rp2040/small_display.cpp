#include "small_display.h"
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#if SMALL_DISPLAY_ST7735
#include <Adafruit_ST7735.h>
#include "small_display_icons.h"
static Adafruit_ST7735 tft(-1, ST7735_DC, ST7735_MOSI, ST7735_SCLK, ST7735_RST);   // как в примере (CS на GND)
#endif

static Adafruit_SSD1306* oled = nullptr;

static void line(float t) {
  if (isnan(t)) { oled->println("--"); return; }
  oled->print((int)lroundf(t)); oled->println(" *C");
}

// Экран ищется на двух шинах: I2C1 (GP26/GP27 - как на платах модулей примера) и I2C0 (GP4/GP5 -
// шина датчика солнца), адреса 0x3C и 0x3D.
static bool probe(TwoWire& w, uint8_t& addr) {
  for (uint8_t a : {(uint8_t)0x3C, (uint8_t)0x3D}) {
    w.beginTransmission(a);
    if (w.endTransmission() == 0) { addr = a; return true; }
  }
  return false;
}

#if SMALL_DISPLAY_ST7735
// Цветной экран 80×160: подписи и крупные значения, внизу насос и пламя (анимация - как в модуле OpenTherm)
static int16_t prevT[4] = {-999, -999, -999, -999};
static uint8_t prevFlags = 0xFF;
void SmallDisplay::drawTft(const SystemState& st) {
  static uint8_t frame = 0;
  const char* cap[4] = {"BOIL", "POD", "UL", "DOM"};
  const float val[4] = {st.boilerTemp, st.supplyTemp, st.outdoorTemp, st.houseIndoorAvg};
  for (uint8_t i = 0; i < 4; i++) {
    int16_t v = isnan(val[i]) ? -998 : (int16_t)lroundf(val[i]);
    if (v == prevT[i]) continue;
    prevT[i] = v;
    int y = 4 + i * 32;
    tft.fillRect(5, y, 75, 28, ST77XX_BLACK);
    tft.setTextSize(1); tft.setTextColor(0xAD55); tft.setCursor(5, y); tft.print(cap[i]);
    tft.setTextSize(2); tft.setTextColor(ST77XX_WHITE); tft.setCursor(5, y + 10);
    if (v == -998) tft.print("--"); else tft.printf("%dC", v);
  }
  uint8_t faults = 0; for (uint8_t b = 0; b < 32; b++) if (st.faultBits & (1UL << b)) faults++;
  uint8_t flags = (faults ? 1 : 0) | (st.valve3wPosition == 1 ? 2 : 0);
  if (flags != prevFlags) {
    prevFlags = flags;
    tft.fillRect(5, 132, 75, 8, ST77XX_BLACK);
    tft.setTextSize(1); tft.setCursor(5, 132);
    if (faults) { tft.setTextColor(ST77XX_RED); tft.printf("! %u", faults); }
    else if (st.valve3wPosition == 1) { tft.setTextColor(ST77XX_CYAN); tft.print("BOILER"); }
  }
  tft.fillRect(5, 142, 16, 16, ST77XX_BLACK);
  tft.drawBitmap(5, 142, st.pumpFloorOn ? pump_frames[frame] : pump_off, 16, 16, ST77XX_WHITE);
  tft.fillRect(80 - 16 - 5, 142, 16, 16, ST77XX_BLACK);
  tft.drawBitmap(80 - 16 - 5, 142, st.boilerDemandOn ? flame_frames[frame] : flame_off, 16, 16, ST77XX_WHITE);
  frame = (frame + 1) % 4;
}
#endif

void SmallDisplay::update(const SystemState& st, unsigned long nowMs) {
#if SMALL_DISPLAY_ENABLED
#if SMALL_DISPLAY_ST7735
  if (!_tftInit) {                               // инициализация - как в прошивке модуля OpenTherm
    _tftInit = true;
    tft.initR(INITR_MINI160x80_PLUGIN);
    tft.initR(INITR_BLACKTAB);
    tft.invertDisplay(true);
    tft.setTextWrap(false);
    tft.fillScreen(ST77XX_BLACK);
  }
  if (st.solarSource != 1) {                     // GP5 не занят шиной датчика солнца - подсветка
    static bool bl = false;
    if (!bl) { pinMode(ST7735_BL, OUTPUT); analogWriteFreq(500); analogWriteRange(255); analogWrite(ST7735_BL, ST7735_BRIGHT); bl = true; }
  }
  static unsigned long lastTft = 0;
  if (nowMs - lastTft >= 300) { lastTft = nowMs; drawTft(st); }
#endif
  if (!_ok) {
    if (_lastProbeMs && nowMs - _lastProbeMs < SMALL_DISPLAY_RESCAN) return;
    _lastProbeMs = nowMs;
    uint8_t addr = 0; TwoWire* bus = nullptr;
    if (st.solarSource != 2) {                  // GP26 не занят аналоговым датчиком солнца
      if (!_wire) { Wire1.setSDA(SMALL_DISPLAY_SDA); Wire1.setSCL(SMALL_DISPLAY_SCL); Wire1.begin(); Wire1.setClock(400000); _wire = true; }
      if (probe(Wire1, addr)) bus = &Wire1;
    }
#ifndef SMALL_DISPLAY_NO_WIRE0
    if (!bus) {
      static bool w0 = false;
      if (!w0) { Wire.setSDA(SMALL_DISPLAY_SDA0); Wire.setSCL(SMALL_DISPLAY_SCL0); Wire.begin(); w0 = true; }
      if (probe(Wire, addr)) bus = &Wire;
    }
#endif
    if (!bus) return;                           // экрана нет
    if (!oled) oled = new Adafruit_SSD1306(128, 32, bus, -1);
    _ok = oled->begin(SSD1306_SWITCHCAPVCC, addr, false, false);
    _bus0 = bus == &Wire;
    Serial.printf("[OLED] маленький экран: %s, адрес 0x%02X\n", _bus0 ? "I2C0 GP4/GP5" : "I2C1 GP26/GP27", addr);
    if (!_ok) return;
  }
  if (!_bus0 && st.solarSource == 2) { Wire1.end(); _wire = false; _ok = false; return; }   // GP26 отдали датчику солнца
  if (nowMs - _lastMs < SMALL_DISPLAY_PERIOD) return;
  _lastMs = nowMs;
  _count++;
  oled->clearDisplay();
  oled->setTextSize(1); oled->setTextColor(SSD1306_WHITE); oled->setRotation(1); oled->setCursor(0, 0);
  line(st.boilerTemp);
  line(st.supplyTemp);
  line(st.outdoorTemp);
  line(st.houseIndoorAvg);
  oled->println("----");
  char s[8] = {0}; uint8_t n = 0;
  if (st.boilerDemandOn) s[n++] = 'K';
  if (st.valve3wPosition == 1) s[n++] = 'B';
  uint8_t faults = 0; for (uint8_t b = 0; b < 32; b++) if (st.faultBits & (1UL << b)) faults++;
  if (faults && n < 5) { s[n++] = '!'; s[n++] = faults > 9 ? '9' : '0' + faults; }
  oled->println(n ? s : "ok");
  oled->println(_count / 2);
  oled->display();
#else
  (void)st; (void)nowMs;
#endif
}
