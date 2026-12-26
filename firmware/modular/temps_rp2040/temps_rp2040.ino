// =======================================================================
//  Модульная система «Бойлерная»: МОДУЛЬ ТЕМПЕРАТУР (RP2040, Raspberry Pi Pico)
//
//  Опрашивает датчики DS18B20 на 1-4 линиях 1-Wire и отдаёт их по RS-485.
//  Модуль НЕ знает, какой датчик где стоит: он просто сообщает адреса
//  (ROM) и температуры всех найденных датчиков. Какой датчик - «пол в зале»,
//  а какой - «бойлер», назначается в HA точно так же, как в классической
//  системе («Датчики» -> назначить на слот), и хранится в модуле логики.
//
//  Ядро 0: Modbus (отвечает сразу). Ядро 1: 1-Wire (медленный, не мешает шине).
//
//  Регистры (input):
//    0x0000..0x001F  температура датчика i, °C x100 (0x7FFF = нет ответа)
//    0x0040          сколько датчиков найдено
//    0x0041          версия таблицы ROM и линий (сравнивать на равенство)
//    0x0042          номер выборки (нечётный = запись не завершена)
//    0x0043          возраст от запроса, мс (0xFFFF = нет свежих данных)
//    0x0080..0x009F  номер линии датчика i (0..3)
//    0x0100..0x017F  адрес (ROM) датчика i: 4 регистра, старший байт первым
//  Служебные настройки (holding 0xFD00): 0 счётчик, 1 адрес на шине,
//    2..5 выводы линий 1-Wire (0xFF = линия не используется). Сохраняются во flash.
//  Паспорт и приём прошивки - общие (библиотека BnModule).
//
//  Плата: Raspberry Pi Pico (arduino-pico), Flash Size: 2MB (Sketch: 1.5MB, FS: 512KB).
// =======================================================================
#include <LittleFS.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <BnModule.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include "temps_regs.h"

#define FW_VERSION_CODE   111        // 1.1.1: стабильная таблица при повторном поиске
#define RS485_TX          8          // UART1 (Serial2) по умолчанию arduino-pico: TX GP8, RX GP9 - как в прежнем модуле
#define RS485_RX          9
#define RS485_DE          -1         // модуль RS-485 с автопереключением направления
#define MODBUS_BAUD       9600
#define DEFAULT_ADDR      144
#define MAX_LINES         4
#define MAX_DEV           32
#define LED_PIN           29         // светодиод платы прежнего модуля (GP29); на Pico ещё и GP25
#define LED_PIN2          25
static const uint8_t DEFAULT_PINS[MAX_LINES] = {4, 2, 14, 0xFF};   // как в прежнем модуле: трёхпроводные, бойлер, двухпроводные

// Экран 128×32 (SSD1306, Wire1, 0x3C) - как в прежнем модуле: бойлер, смесительный узел, улица,
// пол комнаты С. Какой датчик где - по адресам из прежней прошивки (модуль сам их не назначает,
// это только для экрана; назначение для логики - в HA).
static const uint8_t LEGACY_ROM[5][8] = {                 // каналы 1..5 прежней прошивки
  {0x28, 0x61, 0x64, 0x34, 0xD5, 0xD6, 0x00, 0x7C},       // 1 котельная
  {0x28, 0xC3, 0xA5, 0x57, 0x04, 0xE1, 0x3C, 0x55},       // 2 смесительный узел
  {0x28, 0x61, 0x64, 0x34, 0xD4, 0x66, 0x2B, 0xD6},       // 3
  {0x28, 0xFF, 0x64, 0x1E, 0xDF, 0xCD, 0x72, 0x54},       // 4 улица
  {0x28, 0x61, 0x64, 0x34, 0xD4, 0x7F, 0xF5, 0xC0},       // 5 пол комнаты С (двухпроводная линия)
};
#define LEGACY_BOILER_LINE 1                               // канал 0 (бойлер) - единственный датчик на линии GP2

struct Cfg { uint32_t magic; uint8_t addr; uint8_t pins[MAX_LINES]; uint8_t pad[3]; uint32_t sum; };
static Cfg cfg;

static uint32_t cfgSum(const Cfg& c) { const uint8_t* p = (const uint8_t*)&c; uint32_t s = 0x7E3; for (size_t i = 0; i < offsetof(Cfg, sum); i++) s = s * 31 + p[i]; return s; }
static void cfgFix() {
  // вывод линии не может совпадать с выводами RS-485
  for (uint8_t i = 0; i < MAX_LINES; i++)
    if (cfg.pins[i] == RS485_TX || cfg.pins[i] == RS485_RX || cfg.pins[i] > 28) cfg.pins[i] = 0xFF;
}
static void cfgDefaults() {
  cfg = Cfg{}; cfg.magic = 0x544D5031; cfg.addr = DEFAULT_ADDR;
  for (uint8_t i = 0; i < MAX_LINES; i++) cfg.pins[i] = DEFAULT_PINS[i];
}
static void cfgLoad() {
  cfgDefaults();
  File f = LittleFS.open("/temps.dat", "r");
  if (!f) return;
  Cfg c{}; size_t n = f.read((uint8_t*)&c, sizeof(c)); f.close();
  if (n == sizeof(c) && c.magic == 0x544D5031 && c.sum == cfgSum(c) && c.addr >= 1 && c.addr <= 247) cfg = c;
}
static bool cfgSave() {
  cfg.sum = cfgSum(cfg);
  File f = LittleFS.open("/temps.tmp", "w"); if (!f) return false;
  bool ok = f.write((const uint8_t*)&cfg, sizeof(cfg)) == sizeof(cfg); f.close();
  if (!ok) return false;
  return LittleFS.rename("/temps.tmp", "/temps.dat");   // rename сам атомарно замещает файл
}

static TempRegs regs;
static BnSlave bus;
static unsigned long rebootAt = 0;

static void onService(const uint16_t* r, uint8_t n) {
  (void)n;
  static uint16_t lastSeq = 0xFFFF;
  if (lastSeq == 0xFFFF) { lastSeq = r[0]; }                 // первое значение после загрузки - только запомнить
  if (r[0] == lastSeq) return;
  lastSeq = r[0];
  Cfg nc = cfg;
  if (r[1] >= 1 && r[1] <= 247) nc.addr = r[1];
  for (uint8_t i = 0; i < MAX_LINES; i++) nc.pins[i] = (r[2 + i] <= 28) ? r[2 + i] : 0xFF;
  Cfg old = cfg; cfg = nc; cfgFix();
  if (memcmp(&old, &cfg, offsetof(Cfg, sum)) == 0) { bus.svcStat[2] = 3; return; }   // ничего не изменилось
  bus.svcStat[2] = cfgSave() ? 1 : 2;
  rebootAt = millis() + 1500;                                 // мастер успеет прочитать результат
}

void setup() {
  Serial.begin(115200);
  LittleFS.begin();
  cfgLoad(); cfgFix();
  pinMode(LED_PIN, OUTPUT); pinMode(LED_PIN2, OUTPUT);
  Serial2.setTX(RS485_TX); Serial2.setRX(RS485_RX);
  Serial2.begin(MODBUS_BAUD);
  BnModuleInfo info{BN_TYPE_TEMPS, FW_VERSION_CODE, MAX_DEV};
  bus.begin(Serial2, MODBUS_BAUD, cfg.addr, &regs, info, RS485_DE);
  bus.onService = onService;
  bus.settingsCrc = (uint16_t)cfg.sum;
  for (uint8_t i = 0; i < MAX_DEV; i++) g_temp[i] = 0x7FFF;
}

void loop() {
  bus.poll();
  unsigned long now = millis();
  bus.svcStat[0] = cfg.addr;
  for (uint8_t i = 0; i < MAX_LINES && 3 + i < BN_SVCSTAT_COUNT; i++) bus.svcStat[3 + i] = cfg.pins[i];
  bus.svcStat[7] = g_count;
  // мигание: часто - мастер нас опрашивает, редко - тишина на шине
  bool talk = bus.lastRequestMs() && now - bus.lastRequestMs() < 3000;
  digitalWrite(LED_PIN, ((now / (talk ? 150 : 1000)) & 1));
  digitalWrite(LED_PIN2, ((now / (talk ? 150 : 1000)) & 1));
  if (rebootAt && (long)(now - rebootAt) >= 0) rp2040.reboot();
}

// ---------------- 1-Wire и экран на втором ядре ----------------
static OneWire* ow[MAX_LINES];
static DallasTemperature* ds[MAX_LINES];
static Adafruit_SSD1306 oled(128, 32, &Wire1, -1);
static bool oledOk = false;

// температура прежнего канала ch (0..5), °C; NAN - нет
static float legacyTemp(uint8_t ch) {
  for (uint8_t i = 0; i < g_count; i++) {
    bool hit;
    if (ch == 0) hit = g_line[i] == LEGACY_BOILER_LINE;
    else { hit = true; for (uint8_t b = 0; b < 8; b++) if (g_rom[i][b] != LEGACY_ROM[ch - 1][b]) { hit = false; break; } }
    if (hit) return g_temp[i] == 0x7FFF ? NAN : g_temp[i] / 100.0f;
  }
  return NAN;
}

static void drawOled() {
  if (!oledOk) return;
  static uint32_t count = 0;
  count++;
  oled.clearDisplay(); oled.setTextSize(1); oled.setTextColor(SSD1306_WHITE); oled.setCursor(0, 0); oled.setRotation(1);
  const uint8_t ch[4] = {0, 2, 4, 5};                         // бойлер, смесительный, улица, комната С
  for (uint8_t k = 0; k < 4; k++) {
    float t = legacyTemp(ch[k]);
    if (isnan(t)) oled.println("-- *C"); else { oled.print((int)lroundf(t)); oled.println(" *C"); }
  }
  oled.println("----"); oled.println(); oled.println(count / 2);
  oled.display();
}

void setup1() {
  delay(200);                                                 // дождаться cfgLoad() на ядре 0
  Wire1.begin();
  oledOk = oled.begin(SSD1306_SWITCHCAPVCC, 0x3C);            // нет экрана - модуль просто работает без него
  for (uint8_t l = 0; l < MAX_LINES; l++) {
    ow[l] = nullptr; ds[l] = nullptr;
    if (cfg.pins[l] == 0xFF) continue;
    ow[l] = new OneWire(cfg.pins[l]);
    ds[l] = new DallasTemperature(ow[l]);
    ds[l]->begin();
    ds[l]->setWaitForConversion(false);
    ds[l]->setResolution(12);
  }
}

static void scan() {
  uint8_t tmpRom[MAX_DEV][8], tmpLine[MAX_DEV], n = 0;
  for (uint8_t l = 0; l < MAX_LINES && n < MAX_DEV; l++) {
    if (!ow[l]) continue;
    uint8_t a[8];
    ow[l]->reset_search();
    while (n < MAX_DEV && ow[l]->search(a)) {
      if (OneWire::crc8(a, 7) != a[7] || (a[0] != 0x28 && a[0] != 0x10 && a[0] != 0x22)) continue;
      memcpy(tmpRom[n], a, 8); tmpLine[n] = l; n++;
    }
  }
  // После перезапуска другой набор датчиков тоже должен сменить версию.
  uint16_t generation = OneWire::crc16(tmpLine, n);
  for (uint8_t i = 0; i < n; ++i) generation = OneWire::crc16(tmpRom[i], 8, generation);
  publishDevices(tmpRom, tmpLine, n, generation);
}

void loop1() {
  static unsigned long lastScan = 0, convAt = 0;
  static bool converting = false, first = true;
  unsigned long now = millis();
  if (!converting && (first || now - lastScan > 30000UL)) {                    // новые/пропавшие датчики - раз в 30 с
    first = false; lastScan = now; scan();
  }
  if (!converting) {
    for (uint8_t l = 0; l < MAX_LINES; l++) if (ds[l]) ds[l]->requestTemperatures();
    converting = true; convAt = millis();
  } else if (now - convAt >= 800) {                           // 12 бит - 750 мс
    int16_t values[MAX_DEV];
    for (uint8_t i = 0; i < g_count; i++) {
      uint8_t a[8]; for (uint8_t b = 0; b < 8; b++) a[b] = g_rom[i][b];
      uint8_t l = g_line[i];
      float t = ds[l] ? ds[l]->getTempC(a) : DEVICE_DISCONNECTED_C;
      values[i] = (!isfinite(t) || t == DEVICE_DISCONNECTED_C || t < -55.0f || t > 125.0f || t == 85.0f) ? (int16_t)0x7FFF : (int16_t)lroundf(t * 100.0f);
    }
    publishConversion(values, convAt);
    converting = false;
  }
  static unsigned long lastOled = 0;
  if (now - lastOled >= 500) { lastOled = now; drawOled(); }   // экран - на этом ядре, шина не ждёт I2C
  delay(5);
}
