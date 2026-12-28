#include <new>
#include <atomic>
// Тест модульной системы на компьютере: настоящий код модуля логики (SensorHub)
// и настоящий код модулей (BnSlave + регистры модуля температур) обмениваются
// пакетами Modbus RTU по имитации шины RS-485.
#include "Arduino.h"
#include "LittleFS.h"
#include "Updater.h"
#include "ModbusRTUMaster.h"
#include "BnModule.h"
#include "sensors.h"
#include "hw_config.h"
#include "io_board.h"
#include "out_map.h"
#include "ot_link.h"
#include "boiler_cfg.h"
#include "fw_update.h"
#include "modules.h"
#include "thermostats.h"
#include "legacy_screen.h"
#include "control.h"
#include "diagnostic_window.h"
#include "heating_modes.h"
#include "sterilize.h"
#include "climate.h"
#include "../../firmware/modular/temps_rp2040/temps_regs.h"
namespace newot {
#include "../../firmware/modular/ot_rp2040/ot_regs.h"
}

unsigned long g_nowUs = 1000000;
uint8_t g_fsArea[600 * 1024];      // «область FS» прошивки - 600 КБ (для проверки размера FS)
asm(".globl _FS_start\n _FS_start = g_fsArea\n .globl _FS_end\n _FS_end = g_fsArea + 614400");
HardwareSerial Serial, Serial2;
Rp2040 rp2040;
FsData g_fs; LittleFSClass LittleFS; UpdaterClass Update;

static std::string md5hex(const std::vector<uint8_t>& d) {
  FILE* f = fopen("/tmp/bn_md5.bin", "wb"); fwrite(d.data(), 1, d.size(), f); fclose(f);
  FILE* p = popen("md5sum /tmp/bn_md5.bin", "r"); char buf[64] = {0}; fread(buf, 1, 32, p); pclose(p);
  return std::string(buf, 32);
}
bool UpdaterClass::end(bool) { active = false; ends++; return data.size() == size && md5hex(data) == md5; }

static int fails = 0;
#define CHECK(c, msg) do { if (!(c)) { printf("  ОШИБКА: %s\n", msg); fails++; } else printf("  ок: %s\n", msg); } while (0)

// --- шина: мастер (логика) и модули ---
static HardwareSerial masterPort, tempsPort, otherPort;
static BnSlave temps, other;
static BnSlave* tempsActive = &temps;
static bool freezeTemps = false, oldProtocol = false;
static void completeConversion() {
  int16_t readings[MAX_DEV];
  for (int i = 0; i < g_count; ++i) readings[i] = g_temp[i].load();
  publishConversion(readings, millis() - 800);
}
struct SimTempRegs : TempRegs {
  bool changeDuringRead = false;
  bool readInput(uint16_t a, uint16_t& v) override {
    if (oldProtocol && (a == 0x42 || a == 0x43)) return false;
    if (!freezeTemps && a == 0x40 && uint32_t(millis() - g_sampleAt.load()) >= 1800)
      completeConversion();
    if (changeDuringRead && a == 3) {
      changeDuringRead = false;
      g_temp[2] = 4700;
      completeConversion();
    }
    return TempRegs::readInput(a, v);
  }
};
static SimTempRegs tempRegs;
static bool tempsOnline = true;
// плата реле с катушками (адрес 1) и ESP-шлюз (адрес 16) с регистрами-«почтовым ящиком»
struct RelayRegs : BnRegs { bool c[16] = {}; bool di[16] = {}; int writes = 0;
  bool holdingReadSupported = true;
  bool holdingOutputChanges = true;
  bool bitmapSupported = true;
  int mirrorWrites = 0;
  bool individualInputs = true;
  int inputMaskReads = 0;
  bool inputMaskSupported = true;
  bool mirrorOutputsSupported = true;   // false: плата не принимает выходы 14-16
  bool readDiscrete(uint16_t a, bool& v) override { if (a >= 16) return false; v = di[a]; return true; }
  bool readCoil(uint16_t a, bool& v) override { if (a >= 16) return false; v = c[a]; return true; }
  bool writeCoil(uint16_t a, bool v) override { if (a >= 16) return false; c[a] = v; writes++; return true; }
  bool readHolding(uint16_t a, uint16_t& v) override {
    if (a >= 0x0081 && a <= 0x0090) { v = di[a - 0x0081]; return individualInputs; }
    if (a == 0x0070) {
      v = 0;
      for (int i = 0; i < 16; ++i) if (c[i]) v |= 1u << i;
      return bitmapSupported;
    }
    if (a == 0x00C0) {
      ++inputMaskReads;
      if (!inputMaskSupported) return false;
      v = 0;
      for (uint8_t i = 0; i < 16; ++i) if (di[i]) v |= uint16_t(1u << i);
      return true;
    }
    if (!holdingReadSupported || a < 1 || a > 16) return false;
    if (!mirrorOutputsSupported && a >= 14) return false;
    v = c[a - 1] ? 1 : 0;
    return true;
  }
  bool writeHolding(uint16_t a, uint16_t v) override {
    if (a >= 14 && a <= 16) ++mirrorWrites;
    if (a < 1 || a > 16 || (v != 0x0100 && v != 0x0200)) return false;
    if (!mirrorOutputsSupported && a >= 14) return false;
    if (holdingOutputChanges) c[a - 1] = v == 0x0100;
    ++writes;
    return true;
  }
};
struct EspRegs : BnRegs { std::map<uint16_t, uint16_t> h;
  bool readHolding(uint16_t a, uint16_t& v) override { v = h.count(a) ? h[a] : 0; return true; }
  bool writeHolding(uint16_t a, uint16_t v) override { h[a] = v; return true; } };
struct OtRegs : BnRegs { bool permit = false, flame = true, flameReadable = true; uint16_t temp = 61, set = 65;
  bool readCoil(uint16_t a, bool& v) override { if (a) return false; v = permit; return true; }
  bool writeCoil(uint16_t a, bool v) override { if (a) return false; permit = v; return true; }
  bool readDiscrete(uint16_t a, bool& v) override { if (a || !flameReadable) return false; v = flame; return true; }
  bool readInput(uint16_t a, uint16_t& v) override { if (a) return false; v = temp; return true; }
  bool readHolding(uint16_t a, uint16_t& v) override { if (a) return false; v = set; return true; } };
static OtRegs otRegs;
// модуль температур ПРЕЖНЕЙ прошивки: только IR 0..19 (как в примере)
struct LegacyTempRegs : BnRegs { uint16_t ir[20] = {0};
  bool readInput(uint16_t a, uint16_t& v) override { if (a >= 20) return false; v = ir[a]; return true; } };
static LegacyTempRegs legacyTemps;
// экран прежней прошивки: HR 0..17, coils 0..8, IR 0..7, DI 0
// (ext = true - экран «Бойлерной» 1.1: ещё HR 100..233 и «почтовый ящик» IR 100..102)
struct ScreenRegs : BnRegs { uint16_t hr[18] = {0}, ir[8] = {0, 50, 45, 30, 22, 0, 0, 40}; bool co[9] = {}, di = false;
  bool ext = false; uint16_t x[134] = {0}; uint16_t mseq = 0, mid = 0, mval = 0;
  bool readHolding(uint16_t a, uint16_t& v) override { if (ext && a >= 100 && a < 234) { v = x[a - 100]; return true; } if (a >= 18) return false; v = hr[a]; return true; }
  bool writeHolding(uint16_t a, uint16_t v) override { if (ext && a >= 100 && a < 234) { x[a - 100] = v; return true; } if (a >= 18) return false; hr[a] = v; return true; }
  bool readCoil(uint16_t a, bool& v) override { if (a >= 9) return false; v = co[a]; return true; }
  bool writeCoil(uint16_t a, bool v) override { if (a >= 9) return false; co[a] = v; return true; }
  bool readInput(uint16_t a, uint16_t& v) override {
    if (ext && a == 100) { v = mseq; return true; } if (ext && a == 101) { v = mid; return true; } if (ext && a == 102) { v = mval; return true; }
    if (a >= 8) return false; v = ir[a]; return true; }
  bool readDiscrete(uint16_t a, bool& v) override { if (a) return false; v = di; return true; } };
static ScreenRegs screenRegs; static HardwareSerial screenPort; static BnSlave screenSl;
struct ThermoRegsT : BnRegs { uint16_t hr[32] = {0}; uint16_t seq = 0, sp = 0; int n = 24;   // n = 32 - термостат 1.1
  bool readHolding(uint16_t a, uint16_t& v) override { if (a >= n) return false; v = hr[a]; return true; }
  bool writeHolding(uint16_t a, uint16_t v) override { if (a >= n) return false; hr[a] = v; return true; }
  bool readInput(uint16_t a, uint16_t& v) override { if (a == 0) { v = seq; return true; } if (a == 1) { v = sp; return true; } if (a == 2) { v = 1; return true; } return false; } };
static ThermoRegsT thermoRegs; static HardwareSerial thermoPort; static BnSlave thermoSl;
static HardwareSerial relayPort, espPort; static BnSlave relay, esp; static RelayRegs relayRegs; static EspRegs espRegs;
void g_pumpSlaves() { if (tempsOnline) tempsActive->poll(); else tempsPort.rx.clear(); other.poll(); relay.poll(); esp.poll(); screenSl.poll(); thermoSl.poll(); }

static void setDevices(std::vector<std::vector<uint8_t>> roms, std::vector<float> t) {
  for (size_t i = 0; i < roms.size(); i++) { for (int b = 0; b < 8; b++) g_rom[i][b] = roms[i][b]; g_temp[i] = (int16_t)lroundf(t[i] * 100); g_line[i] = 0; }
  g_count = roms.size(); g_gen = g_gen + 1; completeConversion();
}
static std::vector<uint8_t> rom(uint8_t a, uint8_t b) {   // DS18B20 с правильной CRC
  uint8_t r[8] = {0x28, a, b, 0x11, 0x22, 0x33, 0x44, 0};
  uint8_t crc = 0; for (int k = 0; k < 7; k++) { uint8_t in = r[k]; for (int i = 8; i; i--) { uint8_t mix = (crc ^ in) & 1; crc >>= 1; if (mix) crc ^= 0x8C; in >>= 1; } }
  r[7] = crc; return std::vector<uint8_t>(r, r + 8);
}

int main() {
  masterPort.peers = {&tempsPort, &otherPort, &relayPort, &espPort, &screenPort, &thermoPort};
  thermoPort.peers = {&masterPort};
  thermoSl.begin(thermoPort, 9600, 80, &thermoRegs, BnModuleInfo{BN_TYPE_THERMOSTAT, 100, 1});
  screenPort.peers = {&masterPort};
  screenSl.begin(screenPort, 9600, 66, &screenRegs, BnModuleInfo{BN_TYPE_SCREEN, 100, 0});
  tempsPort.peers = {&masterPort}; otherPort.peers = {&masterPort}; relayPort.peers = {&masterPort}; espPort.peers = {&masterPort};
  relay.begin(relayPort, 9600, 1, &relayRegs, BnModuleInfo{BN_TYPE_RELAY, 100, 16});
  esp.begin(espPort, 9600, 16, &espRegs, BnModuleInfo{BN_TYPE_GATEWAY, 100, 0});
  temps.begin(tempsPort, 9600, 144, &tempRegs, BnModuleInfo{BN_TYPE_TEMPS, 100, 32});
  other.begin(otherPort, 9600, 56, &otRegs, BnModuleInfo{BN_TYPE_OPENTHERM, 100, 0});
  ModbusRTUMaster mb(masterPort);
  HW.begin();

  printf("1. Паспорт модуля\n");
  uint16_t p[8];
  CHECK(mb.readInputRegisters(144, 0xFF00, p, 8) == 0 && p[0] == 0x424E && p[1] == BN_TYPE_TEMPS && p[2] == 100 && p[6] == 144, "паспорт модуля температур читается");
  CHECK(mb.readInputRegisters(56, 0xFF00, p, 8) == 0 && p[1] == BN_TYPE_OPENTHERM, "второй модуль на той же шине отвечает своим паспортом");
  CHECK(mb.readInputRegisters(57, 0xFF00, p, 8) == 4, "несуществующий адрес - нет ответа (таймаут)");
  CHECK(mb.readInputRegisters(144, 0x5555, p, 1) == 9 && mb.getExceptionResponse() == 2, "неизвестный регистр - ошибка 02");

  printf("2. Датчики через модуль температур\n");
  auto A = rom(1, 1), B = rom(2, 2), C = rom(3, 3);
  setDevices({A, B, C}, {21.5f, 45.25f, -7.0f});
  SensorHub hub; hub.attach(&mb); hub.begin();
  for (int i = 0; i < 6; i++) { hub.requestConversion(); g_nowUs += 2000000; hub.readAll(); hub.discoveryStep(millis()); hub.readAll(); }
  CHECK(hub.moduleOk(0), "модуль температур на связи");
  CHECK(hub.foundTotal() == 3 && hub.newCount() == 3, "найдено 3 датчика, все неназначенные");
  CHECK(fabs(hub.newTemp(2) - (-7.0f)) < 0.01 || fabs(hub.newTemp(0) - (-7.0f)) < 0.01 || fabs(hub.newTemp(1) - (-7.0f)) < 0.01, "отрицательная температура передаётся");
  // назначить B на слот бойлера (9), как кнопкой из HA
  hub.handleCommand(1, 0, 0, B.data(), millis());            // первое значение - база
  g_nowUs += 2000000;
  uint8_t r = hub.handleCommand(2, 1, 9, B.data(), millis());
  CHECK(r == SENSCMD_ASSIGNED, "назначение датчика на слот 9 (бойлер)");
  hub.readAll();
  CHECK(hub.isSensorOk(9) && fabs(hub.getTemp(9) - 45.25f) < 0.01, "слот 9 показывает 45,25°");
  CHECK(hub.newCount() == 2, "в «новых» осталось 2");
  // новый датчик на модуле
  auto D = rom(4, 4);
  setDevices({D, A, B, C}, {30.0f, 21.5f, 46.0f, -7.0f});
  for (int i = 0; i < 3; i++) { g_nowUs += 2000000; hub.readAll(); hub.discoveryStep(millis()); }
  hub.readAll();
  CHECK(hub.foundTotal() == 4 && hub.newCount() == 3, "добавленный датчик появился в «новых»");
  CHECK(fabs(hub.getTemp(9) - 46.0f) < 0.01, "назначенный датчик найден по адресу, хотя сменил позицию");
  // перезагрузка логики: таблица из «флеша»
  SensorHub hub2; hub2.attach(&mb); hub2.begin();
  for (int i = 0; i < 4; i++) { g_nowUs += 2000000; hub2.readAll(); hub2.discoveryStep(millis()); }
  hub2.readAll();
  CHECK(hub2.isSensorOk(9) && fabs(hub2.getTemp(9) - 46.0f) < 0.01, "после перезагрузки логики назначение сохранилось");
  {
    uint8_t list[4][8], lines[4] = {};
    for (int i = 0; i < 4; ++i) for (int j = 0; j < 8; ++j) list[i][j] = g_rom[i][j];
    const uint16_t gen = g_gen;
    publishDevices(list, lines, 4, gen + 1);
    CHECK(g_gen == gen && g_temp[2] == 4600, "unchanged scan preserves current conversion");
    g_gen = gen + 1;    // previous module firmware
    hub2.readAll();
    CHECK(hub2.getTemp(9) == 46, "same addresses with new generation stay available");
    lines[2] = 1;
    publishDevices(list, lines, 4, gen + 1);
    hub2.readAll();
    CHECK(g_gen != gen + 1 && g_temp[2] == 0x7FFF && isnan(hub2.getTemp(9)), "line change invalidates old reading");
    setDevices({D, A, B, C}, {30.0f, 21.5f, 46.0f, -7.0f});
    for (int i = 0; i < 3; ++i) { g_nowUs += 2000000; hub2.readAll(); hub2.discoveryStep(millis()); }
  }
  {
    oldProtocol = true;
    SensorHub older; older.attach(&mb); older.begin();
    for (int i = 0; i < 4; ++i) { g_nowUs += 2000000; older.readAll(); older.discoveryStep(millis()); }
    CHECK(older.getTemp(9) == 46, "previous ROM module without sample clock still works");
    oldProtocol = false;
    hub2.readAll();
    CHECK(hub2.sampleState(9) == SampleState::Recovering, "long local pause needs a second sample");
    g_nowUs += 1000000;
    completeConversion();
    freezeTemps = true;
    hub2.readAll();
    g_nowUs += 2000000;
    hub2.readAll();
    CHECK(hub2.getTemp(9) == 46, "unchanged fresh sample remains usable");
    g_nowUs += 4000000;
    CHECK(hub2.sampleState(9) == SampleState::Expired, "local expiry without any poll");
    hub2.readAll();
    CHECK(hub2.moduleOk(0) && hub2.sampleState(9) == SampleState::Expired &&
          isnan(hub2.getTemp(9)), "responding module cannot renew frozen conversion");
    uint16_t stale = 0;
    CHECK(mb.readInputRegisters(144, 2, &stale, 1) == 0 && stale == 0x7FFF,
          "old masters also receive invalid value on stalled conversion");
    completeConversion();
    hub2.readAll();
    hub2.readAll();
    CHECK(hub2.sampleState(9) == SampleState::Recovering, "duplicate response cannot confirm recovery");
    g_nowUs += 1000000;
    completeConversion();
    hub2.readAll();
    CHECK(hub2.getTemp(9) == 46, "two different conversions at the same temperature restore the slot");
    tempRegs.changeDuringRead = true;
    hub2.readAll();
    CHECK(hub2.getTemp(9) == 47, "conversion changed mid-frame, master read the whole batch again");
    g_temp[2] = 4600;
    completeConversion();
    hub2.readAll();
    freezeTemps = false;
  }
  checkDiagnosticWindow();
  checkHeatingModes();
  SystemState tank{};
  tank.diagnosticsEnabled = true;
  tank.boilerSetpoint = 55;
  tank.boilerHysteresis = 3;
  tank.valve3wPosition = 1;
  BoilerController dhw;
  BoilerDemandController demand;
  dhw.begin();
  demand.begin();
  dhw.update(tank, hub2, 1);
  demand.update(tank, false, millis());
  CHECK(tank.boilerHeating && tank.boilerDemandOn, "cold tank requests heat before loss");
  // модуль пропал
  tempsOnline = false;
  hub2.readAll();
  CHECK(!hub2.isSensorOk(9) && hub2.moduleOk(0), "failed read invalidates sample before module timeout");
  for (int i = 0; i < 3; i++) { g_nowUs += 2000000; hub2.readAll(); }
  CHECK(!hub2.moduleOk(0) && !hub2.isSensorOk(9), "модуль молчит - датчики «нет данных»");
  dhw.update(tank, hub2, 1);
  demand.update(tank, false, millis());
  CHECK(isnan(hub2.getTemp(9)) && isnan(tank.boilerTemp) && !tank.boilerHeating &&
        !tank.boilerPriority && !tank.boilerDemandOn && (tank.faultBits & FAULT_BIT_BOILER_SENSOR),
        "lost tank blocks priority and demand immediately, despite 46 C cache");
  tank.diagnosticsEnabled = false;
  dhw.update(tank, hub2, 1);
  CHECK(!tank.boilerHeating && (tank.faultBits & FAULT_BIT_BOILER_SENSOR),
        "turning off diagnostics does not hide a missing configured DHW sensor");
  for (int i = 0; i < 200; ++i) {
    g_nowUs += 2000000;
    hub2.readAll();
    dhw.update(tank, hub2, 2);
  }
  CHECK(!tank.boilerHeating && !tank.boilerPriority, "400 s without sensors cannot restart DHW");
  {
    SystemState st{};
    SterilizationController steril;
    steril.begin(st, millis());
    st.espSynced = st.sterCmdValid = true;
    st.boilerTemp = 65;
    steril.update(st, millis());
    ++st.sterForceCtr;
    steril.update(st, millis());
    CHECK(st.sterilizationActive, "forced sterilization starts with valid temperature");
    st.boilerTemp = NAN;
    steril.update(st, millis() + 1000);
    CHECK(!st.sterilizationActive && st.sterLastResult == STERIL_RES_FAILED,
          "loss of tank sensor fails sanitation cycle");
  }
  tempsOnline = true;
  for (int i = 0; i < 3; i++) { g_nowUs += 2000000; hub2.readAll(); hub2.discoveryStep(millis()); }
  hub2.readAll();
  CHECK(hub2.moduleOk(0) && hub2.isSensorOk(9), "модуль вернулся - данные снова есть");
  dhw.update(tank, hub2, 1);
  CHECK(tank.boilerHeating && !(tank.faultBits & FAULT_BIT_BOILER_SENSOR), "DHW recovers with a fresh sample after lockout");

  printf("3. Прошивка модуля по шине\n");
  std::vector<uint8_t> fw(30000); for (size_t i = 0; i < fw.size(); i++) fw[i] = (uint8_t)(i * 7 + 3);
  std::string m = md5hex(fw);
  uint16_t ctl[12] = {1, 77, (uint16_t)(fw.size() >> 16), (uint16_t)(fw.size() & 0xFFFF)};
  for (int i = 0; i < 16; i++) { unsigned v; sscanf(m.substr(i * 2, 2).c_str(), "%x", &v); ctl[4 + i / 2] |= (i & 1) ? v : (v << 8); }
  CHECK(mb.writeMultipleHoldingRegisters(144, 0xFE00, ctl, 12) == 0, "команда «начать» принята");
  temps.poll();
  size_t off = 0; int guard = 0;
  while (guard++ < 5000) {
    uint16_t st[7]; if (mb.readInputRegisters(144, 0xFE80, st, 7) != 0) continue;
    if (st[2] != BN_FW_RECV) break;
    off = ((size_t)st[0] << 16) | st[1];
    uint16_t ch[68] = {77, (uint16_t)(off >> 16), (uint16_t)(off & 0xFFFF), 0};
    size_t len = std::min<size_t>(128, fw.size() - off); ch[3] = len;
    for (size_t i = 0; i < len; i++) ch[4 + i / 2] |= (i & 1) ? fw[off + i] : (fw[off + i] << 8);
    if (guard % 50 == 0) mb.writeMultipleHoldingRegisters(144, 0xFE10, ch, 68);   // повтор куска - должен проигнорироваться
    mb.writeMultipleHoldingRegisters(144, 0xFE10, ch, 68);
  }
  uint16_t st[7]; mb.readInputRegisters(144, 0xFE80, st, 7);
  CHECK(st[2] == BN_FW_REBOOT && Update.data == fw, "файл принят целиком, MD5 сошёлся, модуль готов перезагрузиться");
  g_nowUs += 2000000; temps.poll();
  CHECK(rp2040.rebooted, "модуль перезагрузился в новую прошивку");
  // битый файл: MD5 не сходится - модуль остаётся на старой прошивке
  rp2040.rebooted = false; tempsPort.rx.clear();
  BnSlave t2; t2.begin(tempsPort, 9600, 144, &tempRegs, BnModuleInfo{BN_TYPE_TEMPS, 100, 32}); tempsActive = &t2;
  ctl[1] = 78; ctl[4] ^= 0x0101;
  mb.writeMultipleHoldingRegisters(144, 0xFE00, ctl, 12);
  guard = 0;
  while (guard++ < 5000) {
    uint16_t s2[7]; if (mb.readInputRegisters(144, 0xFE80, s2, 7) != 0) continue;
    if (s2[2] != BN_FW_RECV) break;
    off = ((size_t)s2[0] << 16) | s2[1];
    uint16_t ch[68] = {78, (uint16_t)(off >> 16), (uint16_t)(off & 0xFFFF), 0};
    size_t len = std::min<size_t>(128, fw.size() - off); ch[3] = len;
    for (size_t i = 0; i < len; i++) ch[4 + i / 2] |= (i & 1) ? fw[off + i] : (fw[off + i] << 8);
    mb.writeMultipleHoldingRegisters(144, 0xFE10, ch, 68);
  }
  mb.readInputRegisters(144, 0xFE80, st, 7);
  g_nowUs += 3000000; t2.poll();
  CHECK(st[2] == BN_FW_ERROR && st[3] == 4 && !rp2040.rebooted, "битый файл (MD5) отклонён, модуль не перезагрузился");
  // отмена посреди передачи
  ctl[1] = 79; ctl[4] ^= 0x0101;
  mb.writeMultipleHoldingRegisters(144, 0xFE00, ctl, 12); t2.poll();
  uint16_t cancel = 2; mb.writeMultipleHoldingRegisters(144, 0xFE00, &cancel, 1);
  mb.readInputRegisters(144, 0xFE80, st, 7);
  CHECK(st[2] == BN_FW_ERROR && st[3] == 5, "отмена из HA прерывает передачу");

  printf("4. Выходы платы реле\n");
  OUT.begin();
  IoBoard io(mb);
  CHECK(OUT.proto() == OUT_PROTO_COILS && OUT.ch(CH_PUMP_RECIRC) == 9 && OUT.ch(CH_ZONE_7) == 0, "заводская карта модульной системы: катушки, рециркуляция на выходе 9, зоны 7 нет");
  io.setOutput(CH_ZONE_1, true); io.setOutput(CH_PUMP_RECIRC, true); io.setOutput(CH_ZONE_7, true);
  CHECK(relayRegs.c[0] && relayRegs.c[8] && relayRegs.writes == 2, "зона 1 -> катушка 0, рециркуляция -> катушка 8, неподключённая зона 7 не шлётся");
  int w = relayRegs.writes; io.setOutput(CH_ZONE_1, true);
  CHECK(relayRegs.writes == w, "повторная команда без изменений не отправляется");
  // из приложения: зону 1 перенести на выход 12, рециркуляцию на 10
  OUT.poll(mb, 16, io);                                       // первое чтение - только база
  uint16_t cmd[16] = {5, 12, 2, 3, 4, 5, 6, 0, 7, 0, 10, 0, 8, 0, 1, 1};
  for (int i = 0; i < 16; i++) espRegs.h[0x05C0 + i] = cmd[i];
  OUT.poll(mb, 16, io);
  CHECK(espRegs.h[0x05D0] == OUT_MAGIC && espRegs.h[0x05D1] == OUT_RES_APPLIED && espRegs.h[0x05D2] == 12, "новая карта принята, ответ в шлюзе");
  CHECK(!relayRegs.c[0] && !relayRegs.c[8], "старые выходы выключены при смене карты");
  io.setOutput(CH_ZONE_1, true); io.setOutput(CH_PUMP_RECIRC, true);
  CHECK(relayRegs.c[11] && relayRegs.c[9], "зона 1 теперь на выходе 12, рециркуляция на 10");
  espRegs.h[0x05C0] = 6; espRegs.h[0x05C2] = 12;               // два раза выход 12
  OUT.poll(mb, 16, io);
  CHECK(espRegs.h[0x05D1] == OUT_RES_INVALID && OUT.ch(CH_ZONE_2) == 2, "один выход на две функции - отклонено, карта прежняя");
  OutMap fresh; fresh.begin();
  CHECK(fresh.ch(CH_ZONE_1) == 12, "карта выходов сохранилась во flash");
  w = relayRegs.writes;
  for (uint16_t i = 0; i < REG_OUTCMD_COUNT; i++) espRegs.h[REG_OUTCMD_BASE + i] = 0;
  OUT.poll(mb, 16, io);
  CHECK(OUT.ch(CH_ZONE_1) == 12 && relayRegs.c[11] && relayRegs.writes == w,
        "перезапуск ESP после изменения карты не выключает реле");
  OutMap afterEspReset; afterEspReset.begin();
  CHECK(afterEspReset.ch(CH_ZONE_1) == 12, "перезапуск ESP не перезаписывает карту во flash");
  cmd[0] = 1;                                                // первая настоящая команда после старта ESP
  for (uint16_t i = 0; i < REG_OUTCMD_COUNT; i++) espRegs.h[REG_OUTCMD_BASE + i] = cmd[i];
  OUT.poll(mb, 16, io);
  CHECK(espRegs.h[REG_OUTSTAT_BASE + 1] == OUT_RES_SAME, "первая команда после перезапуска ESP обработана");
  relayPort.peers.clear();  // устройство применяет записи, но RP не получает ответы
  CHECK(!io.setOutput(CH_ZONE_1, false) && !relayRegs.c[11] && !io.outputApplied(CH_ZONE_1, true),
        "при потерянном ответе прежнее состояние выхода считается неизвестным");
  relayPort.peers = {&masterPort};
  CHECK(io.setOutput(CH_ZONE_1, true) && relayRegs.c[11] && io.outputApplied(CH_ZONE_1, true),
        "после восстановления связь с реле проверяется повторной записью и чтением");
  // смена карты при молчании платы реле: пока старые выходы не подтверждённо
  // выключены, новая карта не применяется (иначе старое реле осталось бы включённым)
  {
    std::vector<HardwareSerial*> noRelay;
    for (auto* p : masterPort.peers) if (p != &relayPort) noRelay.push_back(p);
    masterPort.peers = noRelay;
    cmd[0] = 7; cmd[1] = 13;                                   // зону 1 -> выход 13, плата реле не отвечает
    for (int i = 0; i < 16; i++) espRegs.h[REG_OUTCMD_BASE + i] = cmd[i];
    OUT.poll(mb, 16, io);
    CHECK(espRegs.h[REG_OUTSTAT_BASE + 1] == OUT_RES_INVALID && OUT.ch(CH_ZONE_1) == 12 && relayRegs.c[11],
          "при молчании платы реле смена карты отклонена, старое реле в прежнем состоянии");
    masterPort.peers = {&tempsPort, &otherPort, &relayPort, &espPort, &screenPort, &thermoPort};
    cmd[0] = 8;                                                // та же команда после восстановления связи
    for (int i = 0; i < 16; i++) espRegs.h[REG_OUTCMD_BASE + i] = cmd[i];
    OUT.poll(mb, 16, io);
    CHECK(espRegs.h[REG_OUTSTAT_BASE + 1] == OUT_RES_APPLIED && OUT.ch(CH_ZONE_1) == 13 && !relayRegs.c[11],
          "после восстановления связи карта применена, старый выход подтверждённо выключен");
  }

  printf("5. Котёл через модуль OpenTherm\n");
  { OtLink ot(mb); SystemState st{}; st.boilerDemandOn = true;
    ot.update(st.boilerDemandOn, millis());
    CHECK(otRegs.permit && ot.linkOk(), "запрос тепла -> разрешение котлу (катушка 0 модуля 56)");
    CHECK(ot.flame() && fabs(ot.boilerTemp() - 61) < 0.1 && fabs(ot.boilerSetpoint() - 65) < 0.1, "читаются пламя, температура и уставка котла");
    st.boilerDemandOn = false; g_nowUs += 100000; ot.update(st.boilerDemandOn, millis());
    CHECK(!otRegs.permit, "запрос снят - котлу запрещено");
    otRegs.permit = true; g_nowUs += 11000000; ot.update(st.boilerDemandOn, millis());
    CHECK(!otRegs.permit, "если модуль OpenTherm перезагрузился - команда повторяется (раз в 10 с)"); }

  printf("6. Переход с примера: модуль температур прежней прошивки\n");
  { BnSlave lt; tempsPort.rx.clear(); lt.begin(tempsPort, 9600, 144, &legacyTemps, BnModuleInfo{BN_TYPE_TEMPS, 0, 0}); tempsActive = &lt;
    g_fs.files.erase("/sensors.dat");
    legacyTemps.ir[0] = 523; legacyTemps.ir[2] = 384; legacyTemps.ir[4] = 1070; legacyTemps.ir[5] = 271;   // как GetTemp() примера
    SensorHub h3; h3.attach(&mb); h3.begin();
    for (int i = 0; i < 4; i++) { g_nowUs += 2000000; h3.readAll(); h3.discoveryStep(millis()); }
    h3.readAll();
    CHECK(h3.moduleOk(0), "модуль прежней прошивки распознан (без списка адресов)");
    CHECK(h3.isSensorOk(9) && fabs(h3.getTemp(9) - 52.3f) < 0.01, "бойлер (канал 0) - сразу в своём слоте: 52,3°");
    CHECK(fabs(h3.getTemp(10) - 38.4f) < 0.01, "подача / смесительный узел (канал 2): 38,4°");
    CHECK(fabs(h3.getTemp(12) - (-7.0f)) < 0.01, "улица (канал 4), отрицательная: -7°");
    CHECK(fabs(h3.getTemp(5) - 27.1f) < 0.01, "пол комнаты Саши (канал 5) - зона 5: 27,1°");
    CHECK(h3.newCount() == 2, "каналы 1 и 3 (котельная и ещё один) - в «новых», можно назначить");
    legacyTemps.ir[0] = 0; for (int i = 0; i < 2; i++) { g_nowUs += 2000000; h3.readAll(); }
    CHECK(!h3.isSensorOk(9), "датчик бойлера не ответил (0 в примере) - «нет данных», а не 0°");
    tempsActive = &temps; }

  printf("7. Зоны от комнатных термостатов (входы платы реле)\n");
  { OutMap om; g_fs.files.erase("/outputs.dat"); OUT.begin();
    IoBoard io2(mb); SystemState st{}; st.heatingEnabled = true;
    CHECK(OUT.zoneInput(0) == 1 && OUT.zoneInput(4) == 0 && OUT.zoneInput(5) == 6, "заводские входы: зоны 1-4 и 6 - термостаты, зона 5 - датчик");
    relayRegs.di[0] = true; relayRegs.di[5] = true; relayRegs.di[3] = false;
    io2.pollInputs(); applyZoneInputs(st, io2);
    CHECK(st.zoneValveOn[0] && st.zoneValveOn[5] && !st.zoneValveOn[3], "кухня и коридор просят тепла - клапаны открыты, Тихон - закрыт");
    st.floorHeatingBlocked = true; applyZoneInputs(st, io2);
    CHECK(!st.zoneValveOn[0], "летом (отопление пола заблокировано) запросы термостатов не открывают клапаны");
    st.floorHeatingBlocked = false; st.zoneModeRequested[0] |= ZONE_INACTIVE_BIT; applyZoneInputs(st, io2);
    CHECK(!st.zoneValveOn[0] && st.zoneValveOn[5], "выключенная в приложении зона не греет");
    st.zoneModeRequested[0] &= ~ZONE_INACTIVE_BIT;    // предел пола против запроса термостата
    st.zoneFloorLimited[0] = true; applyZoneInputs(st, io2);
    CHECK(!st.zoneValveOn[0] && st.zoneValveOn[5], "предел температуры пола важнее термостата: клапан закрыт, остальные зоны работают");
    st.zoneFloorLimited[0] = false;
    st.zoneSensorBlocked[0] = true; applyZoneInputs(st, io2);
    CHECK(!st.zoneValveOn[0] && st.zoneValveOn[5], "thermostat cannot override a sensor fault");
    st.zoneSensorBlocked[0] = false; applyZoneInputs(st, io2);
    CHECK(st.zoneValveOn[0], "пол остыл (предел снят) - термостат снова открывает клапан"); }

  printf("8. Экран схемы прежней прошивки (адрес 66)\n");
  { SystemState st{}; OtLink ot(mb); st.boilerTemp = 52.4f; st.outdoorTemp = -7.2f; st.supplyTemp = 38.0f; st.zoneFloorTemp[4] = 27.1f;
    st.pumpFloorOn = true; st.zoneValveOn[4] = true; st.boilerSetpoint = 55;
    LegacyScreen scr(mb);
    g_nowUs += 3000000; scr.update(st, ot, millis());
    CHECK(screenRegs.hr[1] == 52 && screenRegs.hr[3] == 107 && screenRegs.hr[8] == 38 && screenRegs.hr[10] == 27, "температуры на экране в его формате (улица -7 -> 107)");
    CHECK(screenRegs.co[1] && screenRegs.co[4] && !screenRegs.co[2], "состояния: насос смесителя и зона Саши горят, рециркуляция нет");
    CHECK(st.boilerSetpoint == 55, "первое чтение настроек экрана - только запоминается");
    screenRegs.ir[1] = 48; screenRegs.ir[4] = 23; g_nowUs += 3000000;
    bool ch = scr.update(st, ot, millis());
    CHECK(ch && st.boilerSetpoint == 48 && st.zoneSetpoint[4] == 23, "уставки, изменённые на экране, применяются");
    screenRegs.di = true; g_nowUs += 3000000; scr.update(st, ot, millis());
    CHECK(st.systemMode == SYS_MODE_SUMMER && scr.pendingId == SUG_SYSTEM_MODE, "«лето» на экране -> режим «Лето» и передаётся в HA"); }

  printf("9. Первый запуск после перехода - настройки берутся с экрана\n");
  { SystemState st{}; OtLink ot(mb); LegacyScreen scr(mb); scr.adoptFirst = true;
    screenRegs.ir[1] = 52; screenRegs.ir[3] = 25; screenRegs.ir[4] = 21; screenRegs.di = true;
    g_nowUs += 3000000; scr.update(st, ot, millis());
    CHECK(st.boilerSetpoint == 52 && st.recircPulsePeriodMin == 25 && st.zoneSetpoint[4] == 21 && st.systemMode == SYS_MODE_SUMMER,
          "бойлер 52°, рециркуляция 25 мин, Саша 21°, «лето» - как стояло на экране"); }

  printf("10. Котёл Mizudo M20TH: учёт газа по OpenTherm, без модуля OpenTherm\n");
  { g_fs.files.erase("/boiler.dat"); BoilerCfg b; b.begin();
    CHECK(b.otEnabled() && b.s().fuel == 1 && b.s().pmin10 == 68 && b.s().pmax10 == 200, "по умолчанию: газ, модуль OpenTherm, 6,8–20 кВт");
    OtLink ot(mb); SystemState st{}; st.boilerDemandOn = true; st.valve3wPosition = 0;
    otRegs.temp = 61; otRegs.set = 65; otRegs.flame = true; g_nowUs += 6000000; ot.update(st.boilerDemandOn, millis());
    float kw = b.update(st, ot, 3.0f, millis());
    CHECK(b.heating() && fabs(kw - (6.8f + 13.2f * 0.4f)) < 0.01, "пламя, вода 61° при уставке 65° -> модуляция 40 %, 12,1 кВт");
    otRegs.temp = 40; g_nowUs += 6000000; ot.update(st.boilerDemandOn, millis());
    CHECK(fabs(b.update(st, ot, 3.0f, millis()) - 20.0f) < 0.01, "вода далеко ниже уставки - полная мощность 20 кВт");
    otRegs.flame = false; g_nowUs += 6000000; ot.update(st.boilerDemandOn, millis());
    CHECK(b.update(st, ot, 3.0f, millis()) == 0.0f && !b.heating(), "запрос есть, но пламени нет (котёл добрал до уставки) - газ не идёт");
    otRegs.flame = true; st.valve3wPosition = 1; g_nowUs += 6000000; ot.update(st.boilerDemandOn, millis()); b.update(st, ot, 3, millis());
    for (int i = 0; i < 5; ++i) {
      g_nowUs += 6000000;
      ot.update(st.boilerDemandOn, millis());
      b.update(st, ot, 3, millis());
    }
    b.poll(mb, 16, ot);
    uint32_t dhw = espRegs.h[0x0618 + 17] | (uint32_t)espRegs.h[0x0618 + 18] << 16;
    CHECK(espRegs.h[0x0618] == BOIL_MAGIC && espRegs.h[0x0618 + 9] == 1 && espRegs.h[0x0618 + 10] == 1, "в шлюзе: связь с OpenTherm, пламя");
    CHECK(dhw >= 29 && dhw <= 31, "наработка горелки на ГВС (по НАШЕМУ 3-ходовому клапану) - 30 с");
    const auto starts = espRegs.h[0x0618 + 19];
    CHECK(starts == 1, "only an observed flame transition counts as ignition");
    st.boilerDemandApplied = true;
    otRegs.flameReadable = false;
    g_nowUs += 6000000;
    ot.update(true, millis());
    CHECK(ot.linkOk() && !ot.flame() && b.update(st, ot, 3, millis()) == 0,
          "missing flame reply stops OT accounting even if command succeeded");
    otRegs.flameReadable = true;
    g_nowUs += 6000000;
    ot.update(true, millis());
    b.update(st, ot, 3, millis());
    b.poll(mb, 16, ot);
    CHECK(ot.flame() && espRegs.h[0x0618 + 19] == starts, "return of flame data is not another ignition");
    ot.disable();
    CHECK(b.update(st, ot, 3, millis()) == 0, "missing OT cannot silently switch to estimated consumption");
    // приложение: без модуля OpenTherm, косвенный учёт, поправка 1,2
    uint16_t c[8] = {0, 1, 0, 0, 68, 200, 50, 1200};
    for (int i = 0; i < 8; i++) espRegs.h[0x0610 + i] = c[i];
    b.poll(mb, 16, ot);                                   // первое чтение - только запомнить
    espRegs.h[0x0610] = 1; b.poll(mb, 16, ot);
    CHECK(espRegs.h[0x0619] == BOIL_RES_APPLIED && !b.otEnabled() && b.s().k1000 == 1200, "настройки из HA применены: реле вместо OpenTherm, k=1,2");
    otRegs.permit = false; ot.disable(); st.valve3wPosition = 0; st.boilerDemandOn = st.boilerDemandApplied = true;
    kw = b.update(st, ot, 3, millis());
    CHECK(fabs(kw - 20.0f * 0.5f * 1.2f) < 0.01 && b.heating(), "косвенно: запрос тепла × 20 кВт × 50 % × 1,2 = 12 кВт");
    b.poll(mb, 16, ot);
    CHECK(espRegs.h[0x0618 + 9] == 2, "в шлюзе: модуль OpenTherm не используется");
    st.boilerDemandApplied = false;
    b.update(st, ot, 3, millis());
    b.poll(mb, 16, ot);
    auto runBefore = espRegs.h[0x0618 + 15];
    g_nowUs += 6000000;
    b.update(st, ot, 3, millis());
    b.poll(mb, 16, ot);
    CHECK(espRegs.h[0x0618 + 15] == runBefore, "blocked relay does not add boiler runtime");
    espRegs.h[0x0610] = 2; espRegs.h[0x0616] = 0; b.poll(mb, 16, ot);
    CHECK(espRegs.h[0x0619] == BOIL_RES_INVALID && b.s().load == 50, "загрузка 0 % - отклонено, настройки прежние");
    BoilerCfg b2; b2.begin();
    CHECK(!b2.otEnabled() && b2.s().k1000 == 1200, "настройки котла сохранились во flash");
    st.boilerDemandOn = st.boilerDemandApplied = true; c[1] = 0;
    BoilerCfg el; g_fs.files.erase("/boiler.dat"); el.begin();
    espRegs.h[0x0610] = 3; for (int i = 1; i < 8; i++) espRegs.h[0x0610 + i] = (uint16_t[]){0, 0, 1, 0, 68, 200, 50, 1000}[i];
    el.poll(mb, 16, ot); espRegs.h[0x0610] = 4; el.poll(mb, 16, ot);
    CHECK(el.s().fuel == 0 && fabs(el.update(st, ot, 6.0f, millis()) - 6.0f) < 0.01, "электрокотёл: ступень 6 кВт, как раньше"); }

  printf("11. Обновление модуля по шине из HA: ESP -> логика -> модуль температур\n");
  { static BnSlave t2; tempsPort.rx.clear(); t2.begin(tempsPort, 9600, 144, &tempRegs, BnModuleInfo{BN_TYPE_TEMPS, 100, 32});
    tempsActive = &t2; tempsOnline = true; rp2040.rebooted = false;
    FwUpdate fu(mb); SystemState st{};
    std::vector<uint8_t> f2(9000); for (size_t i = 0; i < f2.size(); i++) f2[i] = (uint8_t)(i * 13 + 1);
    std::string m2 = md5hex(f2);
    auto setCtl = [&](uint16_t cmd, uint16_t ses, uint16_t tgt) {
      espRegs.h[0x0580] = cmd; espRegs.h[0x0581] = ses; espRegs.h[0x0582] = f2.size() >> 16; espRegs.h[0x0583] = f2.size() & 0xFFFF;
      for (int i = 0; i < 8; i++) espRegs.h[0x0584 + i] = 0;
      for (int i = 0; i < 16; i++) { unsigned v; sscanf(m2.substr(i * 2, 2).c_str(), "%x", &v); espRegs.h[0x0584 + i / 2] |= (i & 1) ? v : (v << 8); }
      espRegs.h[0x058C] = tgt; };
    setCtl(0, 5, 144); fu.poll(st, millis());                 // первое чтение - только запомнить
    setCtl(1, 6, 144); fu.poll(st, millis());
    CHECK(fu.busy() && fu.target() == 144, "логика начала передачу модулю 144");
    int guard = 0;
    while (guard++ < 20000 && (fu.busy() || espRegs.h[0x0592] == FW_REBOOT)) {
      // ESP: отдаёт кусок по нужному смещению из статуса логики
      uint32_t off = ((uint32_t)espRegs.h[0x0590] << 16) | espRegs.h[0x0591];
      if (off < f2.size()) {
        uint16_t len = std::min<size_t>(128, f2.size() - off);
        espRegs.h[0x0500] = 6; espRegs.h[0x0501] = off >> 16; espRegs.h[0x0502] = off & 0xFFFF; espRegs.h[0x0503] = len;
        for (int i = 0; i < 64; i++) espRegs.h[0x0504 + i] = 0;
        for (size_t i = 0; i < len; i++) espRegs.h[0x0504 + i / 2] |= (i & 1) ? f2[off + i] : (f2[off + i] << 8);
      }
      g_nowUs += 30000; fu.step(millis()); t2.poll();
      if (rp2040.rebooted) {                                   // модуль «перезагрузился» в новую прошивку
        rp2040.rebooted = false; tempsPort.rx.clear(); g_nowUs += 2000000;
        t2.~BnSlave(); new (&t2) BnSlave();
        t2.begin(tempsPort, 9600, 144, &tempRegs, BnModuleInfo{BN_TYPE_TEMPS, 110, 32});
        g_nowUs -= 2000000;
      }
      if (!fu.busy() && espRegs.h[0x0592] == FW_IDLE && espRegs.h[0x0596] == 110) break;
    }
    CHECK(Update.data == f2, "модуль получил файл целиком через логику, MD5 сошёлся");
    CHECK(!fu.busy() && espRegs.h[0x0596] == 110, "модуль вернулся после перезагрузки, в HA - его новая версия 1.1");
    // модуль прежней прошивки (без паспорта) - ошибка 7, логика не зависает
    setCtl(1, 7, 99); fu.poll(st, millis());
    CHECK(!fu.busy() && espRegs.h[0x0592] == FW_ERROR && espRegs.h[0x0593] == 7, "модуль не отвечает / без паспорта: ошибка 7 «нужна первая прошивка по USB», логика не зависла"); }

  printf("12. Модуль температур перепрошили новой прошивкой - назначения сами переходят на настоящие адреса\n");
  { BnSlave lt; tempsPort.rx.clear(); lt.begin(tempsPort, 9600, 144, &legacyTemps, BnModuleInfo{BN_TYPE_TEMPS, 0, 0}); tempsActive = &lt;
    g_fs.files.erase("/sensors.dat");
    legacyTemps.ir[0] = 523; legacyTemps.ir[2] = 384; legacyTemps.ir[4] = 1070; legacyTemps.ir[5] = 271;
    SensorHub h4; h4.attach(&mb); h4.begin();
    for (int i = 0; i < 3; i++) { g_nowUs += 2000000; h4.readAll(); h4.discoveryStep(millis()); }
    CHECK(h4.isSensorOk(9) && h4.isSensorOk(12), "прежняя прошивка: бойлер и улица по каналам");
    // теперь модуль - новая прошивка, датчики с настоящими адресами (как в примере)
    const uint8_t R2[8] = {0x28, 0xC3, 0xA5, 0x57, 0x04, 0xE1, 0x3C, 0x55}, R4[8] = {0x28, 0xFF, 0x64, 0x1E, 0xDF, 0xCD, 0x72, 0x54},
                  R5[8] = {0x28, 0x61, 0x64, 0x34, 0xD4, 0x7F, 0xF5, 0xC0};
    std::vector<uint8_t> boilerRom = rom(0x77, 0x01);
    setDevices({std::vector<uint8_t>(R2, R2 + 8), std::vector<uint8_t>(R4, R4 + 8), boilerRom, std::vector<uint8_t>(R5, R5 + 8)}, {38.5f, -7.25f, 52.5f, 27.0f});
    g_line[2] = 1;                                             // бойлер - на линии GP2
    tempsActive = &temps; tempsPort.rx.clear();
    for (int i = 0; i < 6; i++) { g_nowUs += 2000000; h4.readAll(); h4.discoveryStep(millis()); }
    h4.readAll();
    CHECK(h4.isSensorOk(9) && fabs(h4.getTemp(9) - 52.5f) < 0.01, "бойлер: найден по линии GP2 - 52,5°");
    CHECK(fabs(h4.getTemp(10) - 38.5f) < 0.01 && fabs(h4.getTemp(12) - (-7.25f)) < 0.01 && fabs(h4.getTemp(5) - 27.0f) < 0.01,
          "подача, улица (теперь с дробной частью -7,25°) и пол комнаты Саши - на своих местах");
    SensorHub h5; h5.attach(&mb); h5.begin();
    CHECK(memcmp(h5.slotAddress(9), boilerRom.data(), 8) == 0, "новые адреса сохранены во flash"); }

  printf("13. Таблица модулей для HA\n");
  { uint8_t a[4] = {144, 56, 66, 99}; MODULES.setAddrs(a, 4);
    for (int i = 0; i < 4; i++) { g_nowUs += 100000; MODULES.poll(mb, 16, false); }
    auto row = [&](int r, int k) { return espRegs.h[0x0640 + r * 4 + k]; };
    CHECK(row(0, 1) == 1 && row(0, 2) == FW_VERSION_CODE, "строка 0 - сам модуль логики и его версия");
    CHECK(row(1, 0) == 144 && row(1, 1) == BN_TYPE_TEMPS && row(1, 2) == 100 && row(1, 3) == 1, "модуль температур: тип, версия, на связи, FS в порядке");
    CHECK(row(2, 0) == 56 && row(2, 1) == BN_TYPE_OPENTHERM, "модуль OpenTherm в таблице");
    CHECK(row(4, 0) == 99 && row(4, 3) == 0, "несуществующий адрес - «нет связи»"); }

  printf("14. Новая прошивка модуля OpenTherm - те же регистры, что у примера\n");
  { static newot::OtRegs nr; other.~BnSlave(); new (&other) BnSlave(); otherPort.rx.clear();
    other.begin(otherPort, 9600, 56, &nr, BnModuleInfo{BN_TYPE_OPENTHERM, 100, 1});
    newot::g_water10 = 587; newot::g_set10 = 650; newot::g_flame = true; newot::g_link = true;
    OtLink ot(mb); SystemState st{}; st.boilerDemandOn = true; g_nowUs += 6000000; ot.update(st.boilerDemandOn, millis());
    bool enabled = false;
    CHECK(nr.readCoil(0, enabled) && enabled && ot.linkOk(), "запрос тепла -> разрешение (катушка 0), как с прежней прошивкой");
    CHECK(ot.flame() && fabs(ot.boilerTemp() - 58) < 0.1 && fabs(ot.boilerSetpoint() - 65) < 0.1, "пламя, вода 58° (целое, как в примере), уставка 65°");
    uint16_t p[8]; CHECK(mb.readInputRegisters(56, 0xFF00, p, 8) == 0 && p[1] == BN_TYPE_OPENTHERM, "есть паспорт - модуль обновляется по шине");
    uint16_t x[2]; CHECK(mb.readInputRegisters(56, 0x10, x, 2) == 0 && x[0] == 587 && x[1] == 650, "новые регистры: вода и уставка с десятыми"); }

  {
    bool enabled = false;
    uint16_t water;
    bool ok = true;
    for (int i = 0; i < 7; ++i) {
      g_nowUs += 5000000;
      ok &= mb.readInputRegisters(56, 0, &water, 1) == 0;
    }
    CHECK(ok && mb.readCoils(56, 0, &enabled, 1) == 0 && !enabled, "OT: reads cannot renew the 30 s permit");
    bool coils[2] = {true, false};
    CHECK(mb.writeMultipleCoils(56, 0, coils, 2) != 0 &&
          mb.readCoils(56, 0, &enabled, 1) == 0 && !enabled, "OT: rejected command cannot partially enable heat");
    newot::OtRegs regs;
    const auto saved = g_nowUs;
    for (unsigned long start : {0UL, 0xfffff000UL, 0x100000000UL - 30000UL}) {
      g_nowUs = start * 1000UL;
      regs.writeCoil(0, true);
      g_nowUs += 29999000;
      CHECK(regs.readCoil(0, enabled) && enabled, "OT: valid before expiry including timer wrap");
      g_nowUs += 1000;
      CHECK(regs.readCoil(0, enabled) && !enabled, "OT: expired at deadline");
      regs.writeCoil(0, true);
      g_nowUs += 20000000;
      regs.writeCoil(0, true);
      g_nowUs += 20000000;
      CHECK(regs.readCoil(0, enabled) && enabled, "OT: repeated enable renews permit");
      regs.writeCoil(0, false);
      CHECK(regs.readCoil(0, enabled) && !enabled, "OT: explicit off is immediate");
    }
    g_nowUs = saved;
  }

  printf("15. Термостат комнаты (зона 1, адрес 80)\n");
  { Thermostats th(mb); OtLink ot(mb); SystemState st{}; st.zoneAirSensorOk[0] = true; st.zoneAirTemp[0] = 21.4f; st.zoneSetpoint[0] = 22.0f;
    st.zoneValveOn[0] = true; st.outdoorTemp = -7.2f; st.currentMinuteOfDay = 14 * 60 + 37;
    for (int i = 0; i < 40; i++) { g_nowUs += 400000; th.update(st, ot, millis()); }
    CHECK(th.present(0) && !th.present(1), "термостат зоны 1 найден, зоны 2 - нет");
    CHECK(thermoRegs.hr[1] == 214 && thermoRegs.hr[3] == 220 && (thermoRegs.hr[4] & 1) && (int16_t)thermoRegs.hr[5] == -72 && thermoRegs.hr[6] == 877,
          "на термостате: воздух 21,4°, уставка 22°, греет, улица −7,2°, 14:37");
    char nm[33] = {0}; for (int k = 0; k < 16; k++) { nm[k * 2] = thermoRegs.hr[8 + k] >> 8; nm[k * 2 + 1] = thermoRegs.hr[8 + k] & 0xFF; }
    CHECK(strcmp(nm, "Кухня") == 0, "название зоны - «Кухня» (UTF-8, без пробела)");
    thermoRegs.seq = 5; thermoRegs.sp = 235; bool ch = false;
    for (int i = 0; i < 40 && !ch; i++) { g_nowUs += 400000; ch = th.update(st, ot, millis()); }
    CHECK(ch && fabs(st.zoneSetpoint[0] - 23.5f) < 0.01 && th.pendingId == 3 && th.pendingVal == 235, "уставку 23,5° с термостата логика применила и передаёт в HA"); }

  printf("16. Таблица датчиков прежнего формата (16 мест) читается, новые места (воздух у всех зон) пустые\n");
  { struct V1 { uint32_t magic; uint16_t version; uint8_t count, res; uint8_t addr[16][8]; uint16_t crc; } v{};
    v.magic = 0x53454E31UL; v.version = 1; v.count = 13;
    const uint8_t R[8] = {0x28, 0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77}; memcpy(v.addr[9], R, 8);
    uint16_t c = 0xFFFF; const uint8_t* d = (const uint8_t*)&v;
    for (size_t i = 0; i < offsetof(V1, crc); i++) { c ^= d[i]; for (int b = 0; b < 8; b++) c = (c & 1) ? (c >> 1) ^ 0xA001 : c >> 1; }
    v.crc = c;
    File f = LittleFS.open("/sensors.dat", "w"); f.write((const uint8_t*)&v, sizeof(v)); f.close();
    SensorHub h6; h6.attach(&mb); h6.begin();
    CHECK(memcmp(h6.slotAddress(9), R, 8) == 0, "назначение бойлера из старого файла сохранилось");
    bool empty = true; for (int s = 13; s < SENSOR_COUNT; s++) for (int b = 0; b < 8; b++) if (h6.slotAddress(s)[b]) empty = false;
    CHECK(SENSOR_COUNT == 19 && empty && ZONES[0].airSensorIdx == 13 && ZONES[5].airSensorIdx == 18, "новые места «воздух» зон 1–6 (слоты 13–18) пустые - зоны работают как раньше"); }

  printf("17. Термостат 1.1: котёл, погода и мощность зоны (прежний 1.0 - не мешают)\n");
  { thermoRegs.n = 32; Thermostats th(mb); OtLink ot(mb); SystemState st{};
    st.zoneAirSensorOk[0] = true; st.zoneAirTemp[0] = 21.0f; st.zoneSetpoint[0] = 22.0f; st.zoneDutyPct[0] = 37.4f;
    st.supplyTemp = 38.2f; st.boilerTemp = 51.0f; st.haOutdoorDelta = -2.5f; st.pumpFloorOn = true; st.boilerDemandOn = true; st.totalDutyPct = 30;
    otRegs.flame = true; otRegs.temp = 61; g_nowUs += 6000000; ot.update(st.boilerDemandOn, millis());
    for (int i = 0; i < 40; i++) { g_nowUs += 400000; ot.update(st.boilerDemandOn, millis()); th.update(st, ot, millis()); }
    CHECK(th.present(0) && (thermoRegs.hr[24] & 1) && (thermoRegs.hr[24] & 2) && (thermoRegs.hr[24] & 4), "флаги: пламя, запрос тепла, насос пола");
    CHECK(thermoRegs.hr[25] == 382 && thermoRegs.hr[26] == 510 && thermoRegs.hr[27] == (uint16_t)lroundf(ot.boilerTemp() * 10) && thermoRegs.hr[28] == 37 && (int16_t)thermoRegs.hr[29] == -25 && thermoRegs.hr[31] == 30,
          "подача 38,2°, бойлер 51°, вода котла (с OpenTherm), мощность зоны 37 %, прогноз −2,5°, дом 30 %");
    for (int i = 0; i < 40; ++i) { g_nowUs += 400000; th.update(st, ot, millis()); }
    CHECK(!(thermoRegs.hr[24] & 1) && (thermoRegs.hr[24] & 2),
          "no more OT polls: thermostat shows request but clears stale flame");
    thermoRegs.n = 24; }

  printf("18. Экран «Бойлерной» 1.1: расширенный блок и уставки всех зон с экрана\n");
  { screenRegs.ext = true; SystemState st{}; OtLink ot(mb); LegacyScreen scr(mb);
    st.boilerTemp = 52.4f; st.boilerSetpoint = 55; st.supplyTemp = 38.0f; st.outdoorTemp = -7.2f; st.recircPulsePeriodMin = 30;
    st.zoneAirSensorOk[1] = true; st.zoneAirTemp[1] = 23.4f; st.zoneSetpoint[1] = 22.0f; st.zoneValveOn[1] = true;
    st.zoneModeRequested[6] |= ZONE_INACTIVE_BIT; st.phaseV[0] = 228; st.phaseA[0] = 4.2f; st.pumpFloorOn = true;
    g_nowUs += 3000000; scr.update(st, ot, millis());
    CHECK(scr.extOk() && screenRegs.x[2] == 524 && screenRegs.x[3] == 550 && (int16_t)screenRegs.x[8] == -72 && screenRegs.x[14] == 30,
          "бойлер 52,4°, уставка 55°, улица −7,2°, рециркуляция 30 мин - с десятыми");
    CHECK(screenRegs.x[22] == 234 && screenRegs.x[36] == 220 && (screenRegs.x[13] & 2) && !(screenRegs.x[12] & 64) && (screenRegs.x[1] & 4),
          "зона 2: воздух 23,4°, уставка 22°, греет; зона 7 выключена; насос пола");
    CHECK(screenRegs.x[15] == 228 && screenRegs.x[18] == 42 && screenRegs.x[16] == 0x7FFF, "фаза 1: 228 В, 4,2 А; фазы 2 - нет данных");
    char nm[25] = {0}; for (int k = 0; k < 12; k++) { nm[k * 2] = screenRegs.x[50 + 12 + k] >> 8; nm[k * 2 + 1] = screenRegs.x[50 + 12 + k] & 0xFF; }
    CHECK(strcmp(nm, ZONES[1].name) == 0 || strncmp(nm, ZONES[1].name, strlen(nm)) == 0, "названия зон переданы");
    screenRegs.mseq = 1; screenRegs.mid = SUG_ZONE_SETPOINT_1 + 1; screenRegs.mval = 235;     // первое чтение - только запомнить
    g_nowUs += 3000000; scr.update(st, ot, millis());
    screenRegs.mseq = 2; g_nowUs += 3000000; bool ch = scr.update(st, ot, millis());
    CHECK(ch && fabs(st.zoneSetpoint[1] - 23.5f) < 0.01 && scr.pendingId == SUG_ZONE_SETPOINT_1 + 1 && scr.pendingVal == 235, "уставка зоны 2 с экрана: 23,5° применена и уходит в HA");
    screenRegs.mseq = 3; screenRegs.mid = SUG_SYSTEM_MODE; screenRegs.mval = 3; g_nowUs += 3000000; ch = scr.update(st, ot, millis());
    CHECK(ch && st.systemMode == SYS_MODE_SUMMER, "«лето» с нового вида экрана");
    screenRegs.ext = false; }

  printf("19. Клапан, насосы и пропущенные ответы платы реле\n");
  {
    const uint16_t relayMap[] = {2, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, OUT_PROTO_COILS, OUT_VALVE_TWO_WIRE};
    for (uint16_t i = 0; i < REG_OUTCMD_COUNT; i++) espRegs.h[REG_OUTCMD_BASE + i] = relayMap[i];
    OUT.poll(mb, 16, io);
    auto verifyOff = [&]() {
      return io.setOutput(CH_BOILER_DEMAND, false) && io.setOutput(CH_PUMP_FLOOR, false) &&
             io.setOutput(CH_PUMP_BOILER, false);
    };
    auto pass = [&](Valve3Way& valve, SystemState& state, bool dhw, int ms) {
      g_nowUs += 1000UL * ms;
      io.pollOutputs();
      valve.update(state, io, dhw, millis());
    };
    SystemState st{};
    st.valve3wPosition = 2;
    Valve3Way valve;
    valve.begin();
    CHECK(verifyOff(), "запрос котла и оба насоса подтверждены как выключенные");

    relayPort.peers.clear();
    valve.update(st, io, true, millis());
    CHECK(st.valve3wPosition == 2, "при потере ответа позиция клапана неопределённа");
    pass(valve, st, true, VALVE3W_TRAVEL_TIME_MS + VALVE3W_OVERRUN_MS + 200);
    CHECK(st.valve3wPosition == 2, "само истечение таймера не подтверждает переключение");

    relayPort.peers = {&masterPort};
    CHECK(verifyOff(), "после восстановления подтверждена безопасная последовательность выхода");
    pass(valve, st, true, 10);
    CHECK(st.valve3wPosition == 2 && relayRegs.c[11] && !relayRegs.c[12], "начался ход на бойлер с выключенным обратным направлением");
    for (int i = 0; i < 13; ++i) pass(valve, st, true, 500);
    CHECK(st.valve3wPosition == 1 && !relayRegs.c[11] && !relayRegs.c[12], "после подтверждённого хода оба выхода привода выключены");

    CHECK(io.setOutput(CH_PUMP_BOILER, true), "выход насоса бойлера включён");
    st.pumpBoilerOn = false;  // вычисленное состояние ещё не применено платой
    pass(valve, st, false, 500);
    CHECK(st.valve3wPosition == 1 && !relayRegs.c[12], "до выключения реле насоса клапан остаётся на бойлере");
    CHECK(io.setOutput(CH_PUMP_BOILER, false), "выход насоса бойлера выключен");
    pass(valve, st, false, 10);
    CHECK(st.valve3wPosition == 2 && !relayRegs.c[11] && relayRegs.c[12], "переход на пол начался после выключения насоса");
    for (int i = 0; i < 13; ++i) pass(valve, st, false, 500);
    CHECK(st.valve3wPosition == 0 && !relayRegs.c[11] && !relayRegs.c[12], "переход с бойлера на пол завершён");

    st.boilerDemandOn = st.pumpFloorOn = st.zoneValveOn[0] = true;
    applyHeatingOutputs(st, io);
    CHECK(relayRegs.c[0] && relayRegs.c[7] && !relayRegs.c[8] && relayRegs.c[10], "зона и насос пола подтверждены до запроса котлу");

    st.boilerDemandOn = st.pumpFloorOn = st.zoneValveOn[0] = false;
    relayPort.peers.clear();
    applyHeatingOutputs(st, io);
    CHECK(!relayRegs.c[10] && relayRegs.c[0] && relayRegs.c[7], "при потере ответа об отключении котла зона и насос ещё открыты");
    relayPort.peers = {&masterPort};
    applyHeatingOutputs(st, io);
    CHECK(!relayRegs.c[10] && !relayRegs.c[0] && !relayRegs.c[7], "после подтверждения отключения котла зона и насос выключены");

    st.valve3wPosition = 2;
    st.boilerDemandOn = st.pumpFloorOn = st.pumpBoilerOn = true;
    applyHeatingOutputs(st, io);
    CHECK(!relayRegs.c[10] && !relayRegs.c[7] && !relayRegs.c[8], "при неизвестной позиции клапана запрос и оба насоса выключены");

    // канал насоса пола не назначен (0): котёл не включается даже при
    // взведённом запросе - и на релейном котле тоже
    const uint16_t oldPump = espRegs.h[REG_OUTCMD_BASE + CH_PUMP_FLOOR];
    espRegs.h[REG_OUTCMD_BASE + CH_PUMP_FLOOR] = 0;
    ++espRegs.h[REG_OUTCMD_BASE];
    OUT.poll(mb, 16, io);
    CHECK(espRegs.h[REG_OUTSTAT_BASE + 1] == OUT_RES_APPLIED && OUT.ch(CH_PUMP_FLOOR) == 0,
          "насос пола снят с назначения (0 = не подключён)");
    st.valve3wPosition = 0;
    st.boilerDemandOn = st.pumpFloorOn = st.zoneValveOn[0] = true;
    applyHeatingOutputs(st, io);
    CHECK(!relayRegs.c[10] && !relayRegs.c[7], "канал насоса 0 - запрос котлу не выдаётся");
    st.boilerDemandOn = st.pumpFloorOn = st.zoneValveOn[0] = false;
    espRegs.h[REG_OUTCMD_BASE + CH_PUMP_FLOOR] = oldPump;
    ++espRegs.h[REG_OUTCMD_BASE];
    OUT.poll(mb, 16, io);
    CHECK(espRegs.h[REG_OUTSTAT_BASE + 1] == OUT_RES_APPLIED && OUT.ch(CH_PUMP_FLOOR) == oldPump,
          "карта насосов восстановлена");
  }

  {
    // «Лето» (запрет отопления пола) не должен гасить запрос котлу на ГВС:
    // иначе бак и стерилизация не греются никогда
    BoilerDemandController dem; dem.begin();
    SystemState st{};
    st.floorHeatingBlocked = true;                    // режим «Лето»
    st.valve3wPosition = 1; st.boilerHeating = true;  // клапан на ГВС, бак просит зарядку
    dem.update(st, false, millis());
    CHECK(st.boilerDemandOn, "лето: запрос котлу на ГВС сохраняется");
    st.valve3wPosition = 0; st.boilerHeating = false;
    g_nowUs += 2000000UL;                             // минимальный цикл переключения запроса
    dem.update(st, true, millis());
    CHECK(!st.boilerDemandOn, "лето: запрос на отопление пола по-прежнему подавлен");
    st.valve3wPosition = 1; st.boilerHeating = true;
    g_nowUs += 2000000UL;
    dem.update(st, false, millis());
    CHECK(st.boilerDemandOn, "лето: после возврата клапана на ГВС зарядка бака возобновляется");
  }

  {
    IoBoard cold(mb);
    Valve3Way valve;
    valve.begin();
    SystemState st{};
    st.valve3wPosition = 2;
    for (int i=0; i<180; ++i) {
      g_nowUs += 50000;
      valve.update(st, cold, false, millis());
      applyHeatingOutputs(st, cold);
    }
    CHECK(st.valve3wPosition == 0, "COLD BOOT: floor position after 180 valve + outputs cycles");
    CHECK(cold.outputApplied(CH_BOILER_DEMAND, false), "COLD BOOT: fresh OFF acknowledgement retained");
  }
  {
    IoBoard clean(mb);
    Valve3Way valve;
    valve.begin();
    SystemState st{};
    st.valve3wPosition = 2;
    clean.setOutput(CH_BOILER_DEMAND, false);
    clean.setOutput(CH_PUMP_FLOOR, false);
    clean.setOutput(CH_PUMP_BOILER, false);
    valve.update(st, clean, true, millis());
    const unsigned long start = millis();
    g_nowUs += 2500000;
    relayRegs.c[11] = false;
    for (int i=0; i<5; ++i) {
      g_nowUs+=350000; clean.pollOutputs();
    }
    CHECK(!clean.outputApplied(CH_VALVE3W_OPEN, true), "drive interruption detected");
    valve.update(st, clean, true, millis());
    const unsigned long restart = millis();
    while (millis()-start < VALVE3W_TRAVEL_TIME_MS+VALVE3W_OVERRUN_MS+300) {
      g_nowUs+=50000;
      clean.pollOutputs();
      valve.update(st, clean, true, millis());
    }
    CHECK(millis()-restart < VALVE3W_TRAVEL_TIME_MS+VALVE3W_OVERRUN_MS && st.valve3wPosition == 2,
      "interrupted drive must receive a full new travel interval");
  }
  printf("20. Регистры платы гальванической развязки\n");
  {
    espRegs.h[REG_OUTCMD_BASE] = 3;
    espRegs.h[REG_OUTCMD_BASE + 14] = OUT_PROTO_GALVANIC;
    OUT.poll(mb, 16, io);
    CHECK(io.setOutput(CH_PUMP_FLOOR, true) && relayRegs.c[7], "запись 0x0100 и чтение состояния реле насоса");
    relayRegs.holdingOutputChanges = false;
    CHECK(!io.setOutput(CH_PUMP_FLOOR, false) && !io.outputApplied(CH_PUMP_FLOOR, false),
          "ответ записи не подтверждает выключение, если чтение показывает включённое реле");
    other.begin(otherPort, 9600, 56, &otRegs, BnModuleInfo{BN_TYPE_OPENTHERM, 100, 0});
    OtLink guardedOt(mb);
    SystemState requested{};
    requested.valve3wPosition = 1;
    requested.boilerDemandOn = requested.pumpBoilerOn = true;
    applyHeatingOutputs(requested, io, &guardedOt);
    CHECK(!otRegs.permit, "OpenTherm stays off when pump readback disagrees");
    bool blocked = true;
    for (int i = 0; i < 24; ++i) {
      g_nowUs += 250000;
      applyHeatingOutputs(requested, io, &guardedOt);
      blocked &= !otRegs.permit && !requested.boilerDemandApplied && relayRegs.c[7] && !relayRegs.c[8];
    }
    CHECK(blocked, "a stuck pump never degrades to write-only confirmation");
    relayRegs.holdingReadSupported = false;
    applyHeatingOutputs(requested, io, &guardedOt);
    CHECK(!otRegs.permit, "loss of previous readback support cannot clear a mismatch");
    relayRegs.holdingReadSupported = true;
    relayRegs.holdingOutputChanges = true;
    applyHeatingOutputs(requested, io, &guardedOt);
    CHECK(otRegs.permit && relayRegs.c[8] && !relayRegs.c[7], "OpenTherm enabled with confirmed DHW circulation");
    requested.boilerDemandOn = requested.pumpBoilerOn = false;
    otherPort.peers.clear();
    applyHeatingOutputs(requested, io, &guardedOt);
    CHECK(relayRegs.c[8] && !guardedOt.offConfirmed(), "pump held on lost OpenTherm disable acknowledgement");
    otherPort.peers = {&masterPort};
    applyHeatingOutputs(requested, io, &guardedOt);
    CHECK(!otRegs.permit && !relayRegs.c[8], "OpenTherm off before circulation stops");
    CHECK(io.setOutput(CH_PUMP_FLOOR, false) && !relayRegs.c[7], "повторное выключение подтверждено чтением");
    relayRegs.holdingReadSupported = false;
    IoBoard legacy(mb);
    CHECK(legacy.setOutput(CH_PUMP_FLOOR, true) && relayRegs.c[7], "плата с явным отказом чтения допускает подтверждение записи");
    CHECK(legacy.setOutput(CH_PUMP_FLOOR, false) && !relayRegs.c[7], "выключение на плате без чтения подтверждено записью");
  }

  {
    // Configure the three auxiliary outputs without disturbing the heating map.
    relayRegs.holdingReadSupported = true;
    const unsigned mapping = 1 | (2 << 2) | (3 << 4);
    espRegs.h[REG_OUTCMD_BASE + 14] = 128 | (mapping << 1);
    ++espRegs.h[REG_OUTCMD_BASE];
    const int writes = relayRegs.writes;
    OUT.poll(mb, 16, io);
    CHECK(OUT.mirrorInput(14) == 14 && OUT.mirrorInput(15) == 15 && OUT.mirrorInput(16) == 16 &&
          relayRegs.writes == writes, "configuring mirrors leaves heating relays alone");
    OutMap rebooted;
    rebooted.begin();
    CHECK(rebooted.mirrorInput(16) == 16, "mirror configuration survives reboot");
    const int readsBefore = relayRegs.inputMaskReads;
    for (unsigned bits = 0; bits < 8; ++bits) {
      for (unsigned i = 0; i < 3; ++i) relayRegs.di[13+i] = bits & (1u << i);
      io.pollInputs();
      for (int tick = 0; tick < 3; ++tick) io.serviceMirror();
      CHECK(relayRegs.c[13] == relayRegs.di[13] && relayRegs.c[14] == relayRegs.di[14] &&
            relayRegs.c[15] == relayRegs.di[15], "input combination reproduced on outputs 14-16");
    }
    CHECK(relayRegs.inputMaskReads == readsBefore + 8, "one FC03 input-mask read per sample");
    relayRegs.inputMaskSupported = false;
    io.pollInputs(); // mask unsupported; use the individual DI register range next poll
    const int maskAttempts = relayRegs.inputMaskReads;
    for (int level = 0; level <= 1; ++level) {
      for (int cycle = 0; cycle < 70; ++cycle) {
        for (int i = 13; i < 16; ++i) relayRegs.di[i] = level;
        g_nowUs += 1000000;
        io.pollOutputs();
        io.pollInputs();
        io.serviceMirror(); // only one output gets a turn before the next sample
        if (cycle >= 2)
          CHECK(relayRegs.c[13] == level && relayRegs.c[14] == level && relayRegs.c[15] == level,
                "held DI reproduced across slow polls on all three outputs");
      }
    }
    CHECK(relayRegs.inputMaskReads == maskAttempts, "working fallback remains selected");
    relayRegs.individualInputs = false;
    for (int tick = 0; tick < 3; ++tick) {
      io.pollInputs();
      for (int channel = 0; channel < 3; ++channel) io.serviceMirror();
    }
    CHECK(!io.inputKnown(14) && !relayRegs.c[13] && !relayRegs.c[14] && !relayRegs.c[15],
          "three failed input reads release the mirrors");
    relayRegs.inputMaskSupported = true;
    io.pollInputs();
    for (int channel = 0; channel < 3; ++channel) io.serviceMirror();
    CHECK(io.inputKnown(14) && relayRegs.c[13], "valid sample restores mirror after input loss");
    relayRegs.bitmapSupported = false;
    relayRegs.individualInputs = true;
    CHECK(io.writeMirror(16, false) && !relayRegs.c[15], "fallback verifies DO16 OFF");
    CHECK(io.writeMirror(16, true) && relayRegs.c[15], "fallback verifies DO16 ON");
    relayRegs.bitmapSupported = true;
    const uint16_t oldPump = espRegs.h[REG_OUTCMD_BASE + CH_PUMP_FLOOR];
    espRegs.h[REG_OUTCMD_BASE + CH_PUMP_FLOOR] = 14;
    ++espRegs.h[REG_OUTCMD_BASE];
    OUT.poll(mb, 16, io);
    CHECK(OUT.ch(CH_PUMP_FLOOR) == oldPump && espRegs.h[REG_OUTSTAT_BASE + 1] == OUT_RES_INVALID,
          "reject mirror and heating relay overlap");
    espRegs.h[REG_OUTCMD_BASE + CH_PUMP_FLOOR] = oldPump;
    espRegs.h[REG_OUTCMD_BASE + 14] = 128;
    ++espRegs.h[REG_OUTCMD_BASE];
    OUT.poll(mb, 16, io);
    CHECK(!OUT.hasMirrors() && !relayRegs.c[13] && !relayRegs.c[14] && !relayRegs.c[15],
          "disabled mirrors release their outputs");
  }

  {
    // v7.3.6: плата не принимает выходы 14-16 - конфиг зеркал применяется, записи
    // зеркал не проходят, но связь здорова и отопление не блокируется
    // (регрессия 7.3.5 на реальной системе)
    relayRegs.mirrorOutputsSupported = false;
    espRegs.h[REG_OUTCMD_BASE + 14] = 128 | (1 << 1);          // выход 14 <- DI 14
    ++espRegs.h[REG_OUTCMD_BASE];
    OUT.poll(mb, 16, io);
    CHECK(espRegs.h[REG_OUTSTAT_BASE + 1] == OUT_RES_APPLIED && OUT.mirrorInput(14) == 14,
          "конфиг зеркал применяется, даже если плату не удалось подтвердить");
    const int before = relayRegs.mirrorWrites;
    for (int tick = 0; tick < 8; ++tick) {
      g_nowUs += 1000000;
      io.pollOutputs();   // real heating heartbeat
      io.pollInputs();
      io.serviceMirror();
    }
    CHECK(relayRegs.mirrorWrites == before + 3, "three failures start a real per-output pause");
    CHECK(io.isLinkHealthy(), "неудачи зеркал не роняют связь с платой");
    SystemState st{};
    st.valve3wPosition = 0;
    st.boilerDemandOn = st.pumpFloorOn = st.zoneValveOn[0] = true;
    applyHeatingOutputs(st, io);
    CHECK(relayRegs.c[10] && relayRegs.c[7] && !(st.faultBits & FAULT_BIT_IO_BOARD_COMM),
          "при отказе зеркал насос и котёл работают, флаг связи не встаёт");
    relayRegs.mirrorOutputsSupported = true;
    relayRegs.di[13] = false;
    io.pollInputs();
    io.serviceMirror();
    CHECK(relayRegs.mirrorWrites == before + 4 && !relayRegs.c[13], "OFF bypasses failed ON pause");
    relayRegs.di[13] = true;
    g_nowUs += 30000000;
    io.pollOutputs();
    io.pollInputs();
    io.serviceMirror();
    CHECK(relayRegs.c[13], "mirror recovers after retry delay");
  }

  {
    // Не переносим активный выход, пока его выключение не подтверждено.
    espRegs.h[REG_OUTCMD_BASE + 14] = 128;                     // выключить зеркала (выход 14 свободен)
    ++espRegs.h[REG_OUTCMD_BASE];
    OUT.poll(mb, 16, io);
    CHECK(espRegs.h[REG_OUTSTAT_BASE + 1] == OUT_RES_APPLIED && !OUT.hasMirrors(),
          "зеркала выключены перед сменой карты");
    relayRegs.holdingOutputChanges = false;                    // запись проходит, состояние не меняется
    relayRegs.c[0] = true;                                     // старый выход включён - сверка «не сойдётся»
    espRegs.h[REG_OUTCMD_BASE + 1] = 14;                       // зону 1 -> выход 14
    ++espRegs.h[REG_OUTCMD_BASE];
    OUT.poll(mb, 16, io);
    CHECK(espRegs.h[REG_OUTSTAT_BASE + 1] == OUT_RES_INVALID && OUT.ch(CH_ZONE_1) == 1,
          "remapping refused while old output remains active");
    relayRegs.holdingOutputChanges = true;
    ++espRegs.h[REG_OUTCMD_BASE];
    OUT.poll(mb, 16, io);
    CHECK(espRegs.h[REG_OUTSTAT_BASE + 1] == OUT_RES_APPLIED && OUT.ch(CH_ZONE_1) == 14 && !relayRegs.c[0],
          "remapping succeeds after verified release");
    espRegs.h[REG_OUTCMD_BASE + 1] = 1;                        // вернуть зону 1 на выход 1
    ++espRegs.h[REG_OUTCMD_BASE];
    OUT.poll(mb, 16, io);
    CHECK(espRegs.h[REG_OUTSTAT_BASE + 1] == OUT_RES_APPLIED && OUT.ch(CH_ZONE_1) == 1,
          "карта выходов восстановлена");
  }
  printf("\n%s: %d ошибок\n", fails ? "ЕСТЬ ОШИБКИ" : "ВСЁ ХОРОШО", fails);
  return fails ? 1 : 0;
}
