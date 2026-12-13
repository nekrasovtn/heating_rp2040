// =======================================================================
//  Модульная система «Бойлерная»: МОДУЛЬ OpenTherm (RP2040)
//
//  Замена прежней прошивки 250630_OT_SHLUZ_MODBUS_NEW_DISP с ТЕМИ ЖЕ регистрами
//  (логика работает с ним без изменений) и тем же экраном, плюс:
//    * паспорт модуля и ОБНОВЛЕНИЕ ПО ШИНЕ RS-485 (из приложения, как у модуля логики);
//    * больше данных котла: модуляция, обратка, ошибки (если котёл их отдаёт);
//    * уставка котла: Mizudo отдаёт её по своему ID - модуль сам находит рабочий
//      (57 «макс. уставка отопления», 1 «уставка», 56 «уставка ГВС»), можно задать из HA.
//
//  Ядро 0: Modbus + экран. Ядро 1: OpenTherm (EasyOpenTherm), обмен каждые 700 мс, как в примере.
//  Выводы - как в примере: OpenTherm RX GP12 / TX GP13, экран ST7735 160×80 (DC GP0, RST GP1,
//  SCLK GP2, MOSI GP3, подсветка GP5), RS-485 - Serial2 (GP8/GP9), адрес 56.
//
//  Плата: Raspberry Pi Pico, Flash Size: 2MB (Sketch: 1.5MB, FS: 512KB) - иначе не будет
//  обновления по шине (модуль сообщит об этом в паспорте).
//  Библиотеки: EasyOpenTherm (Jeroen88), Adafruit GFX, Adafruit ST7735, BnModule (в репозитории).
// =======================================================================
#include <LittleFS.h>
#include <SPI.h>
#include <Adafruit_GFX.h>
#include <Adafruit_ST7735.h>
#include <EasyOpenTherm.h>
#include <BnModule.h>
#include "ot_regs.h"
#include "ot_bitmaps.h"

#define FW_VERSION_CODE   101        // 1.0.1: разрешение нагрева снимается при молчании мастера
#define RS485_TX          8
#define RS485_RX          9
#define MODBUS_BAUD       9600
#define DEFAULT_ADDR      56
#define OT_RX_PIN         12
#define OT_TX_PIN         13
#define OT_PERIOD_MS      700
// Команда «разрешить нагрев» (coil 0) живёт ограниченное время: мастер
// повторяет её как минимум раз в 10 с (ot_link.cpp), при молчании мастера
// дольше OT_PERMIT_TIMEOUT_MS модуль снимает разрешение сам - иначе
// потеря мастера RS-485 оставляла бы котлу вечное PRIMARY_CH_ENABLE.
#define OT_PERMIT_TIMEOUT_MS 30000
#define LED_PIN           29
#define TFT_CS            -1
#define TFT_RST           1
#define TFT_DC            0
#define TFT_MOSI          3
#define TFT_SCLK          2
#define LED_PWM           5

struct Cfg { uint32_t magic; uint8_t addr; uint8_t setId; uint8_t pad[2]; uint32_t sum; };
static Cfg cfg;
static uint32_t cfgSum(const Cfg& c) { const uint8_t* p = (const uint8_t*)&c; uint32_t s = 0x0731; for (size_t i = 0; i < offsetof(Cfg, sum); i++) s = s * 31 + p[i]; return s; }
static void cfgLoad() {
  cfg = Cfg{}; cfg.magic = 0x4F543031; cfg.addr = DEFAULT_ADDR; cfg.setId = 0;
  File f = LittleFS.open("/ot.dat", "r"); if (!f) return;
  Cfg c{}; size_t n = f.read((uint8_t*)&c, sizeof(c)); f.close();
  if (n == sizeof(c) && c.magic == 0x4F543031 && c.sum == cfgSum(c) && c.addr >= 1 && c.addr <= 247) cfg = c;
}
static bool cfgSave() {
  cfg.sum = cfgSum(cfg);
  File f = LittleFS.open("/ot.tmp", "w"); if (!f) return false;
  bool ok = f.write((const uint8_t*)&cfg, sizeof(cfg)) == sizeof(cfg); f.close();
  if (!ok) return false;
  return LittleFS.rename("/ot.tmp", "/ot.dat");   // rename сам атомарно замещает файл
}

static OtRegs regs;
static BnSlave bus;
static unsigned long rebootAt = 0;
static volatile uint8_t g_wantSetId = 0;     // ID уставки из настроек (0 = авто), читает ядро 1

static void onService(const uint16_t* r, uint8_t n) {
  (void)n;
  static uint16_t lastSeq = 0xFFFF;
  if (lastSeq == 0xFFFF) { lastSeq = r[0]; return; }
  if (r[0] == lastSeq) return;
  lastSeq = r[0];
  Cfg nc = cfg;
  if (r[1] >= 1 && r[1] <= 247) nc.addr = r[1];
  if (r[2] <= 255) nc.setId = (uint8_t)r[2];
  if (memcmp(&nc, &cfg, offsetof(Cfg, sum)) == 0) { bus.svcStat[2] = 3; return; }
  bool addrChanged = nc.addr != cfg.addr;
  cfg = nc;
  bus.svcStat[2] = cfgSave() ? 1 : 2;
  g_wantSetId = cfg.setId;
  if (addrChanged) rebootAt = millis() + 1500;
}

// ---------------- экран (как в примере) ----------------
static Adafruit_ST7735 tft(TFT_CS, TFT_DC, TFT_MOSI, TFT_SCLK, TFT_RST);
static int prevWater = -999, prevSet = -999;
static bool prevErr = false, firstDraw = true;

static void displayBegin() {
  pinMode(LED_PWM, OUTPUT);
  analogWriteFreq(500); analogWriteRange(255); analogWrite(LED_PWM, 55);
  tft.initR(INITR_MINI160x80_PLUGIN);
  tft.initR(INITR_BLACKTAB);
  tft.invertDisplay(true);
  tft.setTextWrap(false);
  tft.fillScreen(ST77XX_BLACK);
  tft.setTextColor(ST77XX_WHITE); tft.setTextSize(1);
  tft.setCursor(5, 10); tft.printf("CurT");
  tft.setCursor(5, 60); tft.printf("SetT");
}

static void drawDisplay() {
  static uint8_t frame = 0;
  int water = OtRegs::whole(g_water10), set = OtRegs::whole(g_set10);
  bool err = !g_link;
  if (water != prevWater || firstDraw) {
    tft.fillRect(5, 26, 40, 16, ST77XX_BLACK); tft.setCursor(5, 26); tft.setTextSize(2); tft.setTextColor(ST77XX_WHITE);
    tft.printf("%dC", water); prevWater = water;
  }
  if (set != prevSet || firstDraw) {
    tft.fillRect(5, 76, 40, 16, ST77XX_BLACK); tft.setCursor(5, 76); tft.setTextSize(2); tft.setTextColor(ST77XX_WHITE);
    tft.printf("%dC", set); prevSet = set;
  }
  if (err != prevErr || firstDraw) {        // черта - нет связи с котлом
    tft.fillRect(5, 100, 40, 8, ST77XX_BLACK);
    if (err) { tft.setCursor(5, 100); tft.setTextSize(1); tft.setTextColor(ST77XX_WHITE); tft.printf("_____________"); }
    prevErr = err;
  }
  firstDraw = false;
  tft.fillRect(5, 140, 16, 16, ST77XX_BLACK);
  tft.drawBitmap(5, 140, g_permit ? pump_frames[frame] : pump_off, 16, 16, ST77XX_WHITE);
  tft.fillRect(80 - 16 - 5, 140, 16, 16, ST77XX_BLACK);
  tft.drawBitmap(80 - 16 - 5, 140, g_flame ? flame_frames[frame] : flame_off, 16, 16, ST77XX_WHITE);
  frame = (frame + 1) % 4;
}

void setup() {
  Serial.begin(115200);
  LittleFS.begin();
  cfgLoad();
  g_wantSetId = cfg.setId;
  pinMode(LED_PIN, OUTPUT);
  pinMode(10, INPUT_PULLUP);                  // кнопка платы (как в примере, не используется)
  Serial2.setTX(RS485_TX); Serial2.setRX(RS485_RX);
  Serial2.begin(MODBUS_BAUD);
  BnModuleInfo info{BN_TYPE_OPENTHERM, FW_VERSION_CODE, 1};
  bus.begin(Serial2, MODBUS_BAUD, cfg.addr, &regs, info);
  bus.onService = onService;
  bus.settingsCrc = (uint16_t)cfg.sum;
  displayBegin();
}

void loop() {
  bus.poll();
  unsigned long now = millis();
  bus.svcStat[0] = cfg.addr;
  bus.svcStat[3] = cfg.setId;
  bus.svcStat[4] = g_setId;
  bus.svcStat[5] = g_link;
  static unsigned long lastDraw = 0;
  if (!bus.fwBusy() && now - lastDraw >= 300) { lastDraw = now; drawDisplay(); }
  // Срок действия команды: мастер молчит дольше OT_PERMIT_TIMEOUT_MS -
  // снимаем разрешение нагрева (после восстановления мастер перепишет coil).
  if (g_permit && bus.lastRequestMs() && now - bus.lastRequestMs() >= OT_PERMIT_TIMEOUT_MS)
    g_permit = false;
  bool talk = bus.lastRequestMs() && now - bus.lastRequestMs() < 3000;
  digitalWrite(LED_PIN, ((now / (talk ? 150 : 1000)) & 1));
  if (rebootAt && (long)(now - rebootAt) >= 0) rp2040.reboot();
}

// ---------------- OpenTherm на втором ядре ----------------
static OpenTherm* ot = nullptr;

static bool readF(uint8_t id, float& v) {
  return ot->read(static_cast<OpenTherm::READ_DATA_ID>(id), v) && ot->error() == OpenTherm::ERROR_CODES::OK;
}
static int16_t to10(float v) { return (int16_t)lroundf(v * 10.0f); }

void setup1() {
  delay(300);
  ot = new OpenTherm(OT_RX_PIN, OT_TX_PIN);
}

void loop1() {
  static unsigned long last = 0;
  static uint8_t rot = 0, autoIdx = 0, setFails = 0;
  static const uint8_t AUTO_IDS[3] = {57, 1, 56};
  unsigned long now = millis();
  if (now - last < OT_PERIOD_MS) { delay(2); return; }
  last = now;
  uint8_t primary = g_permit ? uint8_t(OpenTherm::STATUS_FLAGS::PRIMARY_CH_ENABLE) : 0;   // ГВС котла не используется
  uint8_t sec = 0;
  if (!ot->status(primary, sec)) { g_link = false; g_flame = false; g_errCnt = g_errCnt + 1; return; }
  g_link = true; g_okCnt = g_okCnt + 1;
  g_status = sec;
  g_flame = sec & uint8_t(OpenTherm::STATUS_FLAGS::SECONDARY_FLAME_STATUS);
  float v;
  if (readF(25, v)) g_water10 = to10(v);
  // уставка котла: заданный ID или автоопределение (первый ID, ответивший правдоподобным числом)
  uint8_t id = g_wantSetId ? g_wantSetId : AUTO_IDS[autoIdx];
  if (readF(id, v) && v >= 20.0f && v <= 95.0f) { g_set10 = to10(v); g_setId = id; setFails = 0; }
  else if (!g_wantSetId && ++setFails >= 3) { setFails = 0; autoIdx = (autoIdx + 1) % 3; }
  // по очереди - остальное (если котёл не поддерживает - просто «нет»)
  switch (rot++ % 4) {
    case 0: if (readF(17, v)) g_mod10 = (uint16_t)to10(v); else g_mod10 = 0xFFFF; break;
    case 1: if (readF(28, v)) g_ret10 = to10(v); break;
    case 2: { uint8_t f = 0, c = 0; if (ot->read(OpenTherm::READ_DATA_ID::FAULT_FLAGS, f, c)) g_fault = ((uint16_t)f << 8) | c; break; }
    case 3: { uint8_t kw = 0, mn = 0; if (ot->read(OpenTherm::READ_DATA_ID::MAX_BOILER_CAPACITY_MIN_MOD_LEV, kw, mn)) g_cap = ((uint16_t)kw << 8) | mn; break; }
  }
}
