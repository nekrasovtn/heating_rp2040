#include "small_display.h"
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

static Adafruit_SSD1306 oled(128, 32, &Wire1, -1);

static void line(float t) {
  if (isnan(t)) { oled.println("--"); return; }
  oled.print((int)lroundf(t)); oled.println(" *C");
}

void SmallDisplay::update(const SystemState& st, unsigned long nowMs) {
#if SMALL_DISPLAY_ENABLED
  bool adcBusy = st.solarSource == 2;          // GP26 - аналоговый датчик солнца
  if (adcBusy) {
    if (_wire) { Wire1.end(); _wire = false; _ok = false; }
    return;
  }
  if (!_ok) {
    if (_lastProbeMs && nowMs - _lastProbeMs < SMALL_DISPLAY_RESCAN) return;
    _lastProbeMs = nowMs;
    if (!_wire) { Wire1.setSDA(SMALL_DISPLAY_SDA); Wire1.setSCL(SMALL_DISPLAY_SCL); Wire1.begin(); Wire1.setClock(400000); _wire = true; }
    Wire1.beginTransmission(SMALL_DISPLAY_ADDR);
    if (Wire1.endTransmission() != 0) return;  // экрана нет
    _ok = oled.begin(SSD1306_SWITCHCAPVCC, SMALL_DISPLAY_ADDR, false, false);
    if (!_ok) return;
    Serial.println(F("[OLED] маленький экран найден"));
  }
  if (nowMs - _lastMs < SMALL_DISPLAY_PERIOD) return;
  _lastMs = nowMs;
  _count++;
  oled.clearDisplay();
  oled.setTextSize(1); oled.setTextColor(SSD1306_WHITE); oled.setRotation(1); oled.setCursor(0, 0);
  line(st.boilerTemp);
  line(st.supplyTemp);
  line(st.outdoorTemp);
  line(st.houseIndoorAvg);
  oled.println("----");
  char s[8] = {0}; uint8_t n = 0;
  if (st.boilerDemandOn) s[n++] = 'K';
  if (st.valve3wPosition == 1) s[n++] = 'B';
  uint8_t faults = 0; for (uint8_t b = 0; b < 32; b++) if (st.faultBits & (1UL << b)) faults++;
  if (faults && n < 5) { s[n++] = '!'; s[n++] = faults > 9 ? '9' : '0' + faults; }
  oled.println(n ? s : "ok");
  oled.println(_count / 2);
  oled.display();
#else
  (void)st; (void)nowMs;
#endif
}
