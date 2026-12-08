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
#include "../../firmware/modular/temps_rp2040/temps_regs.h"

unsigned long g_nowUs = 1000000;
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
static TempRegs tempRegs;
static bool tempsOnline = true;
void g_pumpSlaves() { if (tempsOnline) tempsActive->poll(); else tempsPort.rx.clear(); other.poll(); }

static void setDevices(std::vector<std::vector<uint8_t>> roms, std::vector<float> t) {
  for (size_t i = 0; i < roms.size(); i++) { for (int b = 0; b < 8; b++) g_rom[i][b] = roms[i][b]; g_temp[i] = (int16_t)lroundf(t[i] * 100); g_line[i] = 0; }
  g_count = roms.size(); g_gen = g_gen + 1;
}
static std::vector<uint8_t> rom(uint8_t a, uint8_t b) {   // DS18B20 с правильной CRC
  uint8_t r[8] = {0x28, a, b, 0x11, 0x22, 0x33, 0x44, 0};
  uint8_t crc = 0; for (int k = 0; k < 7; k++) { uint8_t in = r[k]; for (int i = 8; i; i--) { uint8_t mix = (crc ^ in) & 1; crc >>= 1; if (mix) crc ^= 0x8C; in >>= 1; } }
  r[7] = crc; return std::vector<uint8_t>(r, r + 8);
}

int main() {
  masterPort.peers = {&tempsPort, &otherPort};
  tempsPort.peers = {&masterPort}; otherPort.peers = {&masterPort};
  temps.begin(tempsPort, 9600, 144, &tempRegs, BnModuleInfo{BN_TYPE_TEMPS, 100, 32});
  other.begin(otherPort, 9600, 56, nullptr, BnModuleInfo{BN_TYPE_OPENTHERM, 100, 0});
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
  // модуль пропал
  tempsOnline = false;
  for (int i = 0; i < 4; i++) { g_nowUs += 2000000; hub2.readAll(); }
  CHECK(!hub2.moduleOk(0) && !hub2.isSensorOk(9), "модуль молчит - датчики «нет данных»");
  tempsOnline = true;
  for (int i = 0; i < 3; i++) { g_nowUs += 2000000; hub2.readAll(); hub2.discoveryStep(millis()); }
  hub2.readAll();
  CHECK(hub2.moduleOk(0) && hub2.isSensorOk(9), "модуль вернулся - данные снова есть");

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

  printf("\n%s: %d ошибок\n", fails ? "ЕСТЬ ОШИБКИ" : "ВСЁ ХОРОШО", fails);
  return fails ? 1 : 0;
}
