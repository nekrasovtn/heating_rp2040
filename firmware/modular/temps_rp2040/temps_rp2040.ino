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
//    0x0041          номер прохода поиска (растёт после каждого поиска)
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
#include "temps_regs.h"

#define FW_VERSION_CODE   100        // 1.0.0
#define RS485_TX          8          // UART1 (Serial2) по умолчанию arduino-pico: TX GP8, RX GP9 - как в прежнем модуле
#define RS485_RX          9
#define RS485_DE          -1         // модуль RS-485 с автопереключением направления
#define MODBUS_BAUD       9600
#define DEFAULT_ADDR      144
#define MAX_LINES         4
#define MAX_DEV           32
#define LED_PIN           25
static const uint8_t DEFAULT_PINS[MAX_LINES] = {4, 2, 14, 0xFF};   // как в прежнем модуле: трёхпроводные, бойлер, двухпроводные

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
  LittleFS.remove("/temps.dat"); return LittleFS.rename("/temps.tmp", "/temps.dat");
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
  pinMode(LED_PIN, OUTPUT);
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
  if (rebootAt && (long)(now - rebootAt) >= 0) rp2040.reboot();
}

// ---------------- 1-Wire на втором ядре ----------------
static OneWire* ow[MAX_LINES];
static DallasTemperature* ds[MAX_LINES];

void setup1() {
  delay(200);                                                 // дождаться cfgLoad() на ядре 0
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
  // Порядок не важен (логика ищет по адресу), но меняем список целиком, чтобы
  // мастер не прочитал полуобновлённые адреса: номер прохода растёт ПОСЛЕ замены.
  for (uint8_t i = 0; i < n; i++) { for (uint8_t b = 0; b < 8; b++) g_rom[i][b] = tmpRom[i][b]; g_line[i] = tmpLine[i]; g_temp[i] = 0x7FFF; }
  g_count = n;
  g_gen = g_gen + 1;
}

void loop1() {
  static unsigned long lastScan = 0, convAt = 0;
  static bool converting = false, first = true;
  unsigned long now = millis();
  if (first || now - lastScan > 30000UL) {                    // новые/пропавшие датчики - раз в 30 с
    first = false; lastScan = now; scan();
  }
  if (!converting) {
    for (uint8_t l = 0; l < MAX_LINES; l++) if (ds[l]) ds[l]->requestTemperatures();
    converting = true; convAt = now;
  } else if (now - convAt >= 800) {                           // 12 бит - 750 мс
    for (uint8_t i = 0; i < g_count; i++) {
      uint8_t a[8]; for (uint8_t b = 0; b < 8; b++) a[b] = g_rom[i][b];
      uint8_t l = g_line[i];
      float t = ds[l] ? ds[l]->getTempC(a) : DEVICE_DISCONNECTED_C;
      g_temp[i] = (t == DEVICE_DISCONNECTED_C || t < -55.0f || t > 125.0f || t == 85.0f) ? (int16_t)0x7FFF : (int16_t)lroundf(t * 100.0f);
    }
    converting = false;
  }
  delay(5);
}
