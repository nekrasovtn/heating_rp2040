#include "small_display.h"
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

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

void SmallDisplay::update(const SystemState& st, unsigned long nowMs) {
#if SMALL_DISPLAY_ENABLED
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
