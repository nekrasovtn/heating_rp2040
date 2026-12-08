#include "out_map.h"
#include "io_board.h"
#include "config.h"
#include <LittleFS.h>

OutMap OUT;

static const char* OUT_FILE = "/outputs.dat";
struct OutFile { uint32_t magic; uint8_t ch[OUT_FUNC_COUNT]; uint8_t proto, valve, pad; uint32_t sum; };
static uint32_t outSum(const OutFile& f) { const uint8_t* p = (const uint8_t*)&f; uint32_t s = 0x0C7A; for (size_t i = 0; i < offsetof(OutFile, sum); i++) s = s * 31 + p[i]; return s; }

void OutMap::defaults() {
  // Заводская карта - функции на выходах с теми же номерами (config.h).
  for (uint8_t f = 1; f <= OUT_FUNC_COUNT; f++) _ch[f - 1] = f;
#ifdef OUT_DEFAULT_MAP
  static const uint8_t D[OUT_FUNC_COUNT] = OUT_DEFAULT_MAP;
  memcpy(_ch, D, OUT_FUNC_COUNT);
#endif
#ifdef OUT_DEFAULT_PROTO
  _proto = OUT_DEFAULT_PROTO;
#endif
#ifdef OUT_DEFAULT_VALVE
  _valve = OUT_DEFAULT_VALVE;
#endif
}

bool OutMap::load() {
  File fh = LittleFS.open(OUT_FILE, "r");
  if (!fh) return false;
  OutFile f{}; size_t n = fh.read((uint8_t*)&f, sizeof(f)); fh.close();
  if (n != sizeof(f) || f.magic != 0x4F555431UL || f.sum != outSum(f)) return false;
  memcpy(_ch, f.ch, OUT_FUNC_COUNT); _proto = f.proto; _valve = f.valve;
  return true;
}

bool OutMap::save() {
  OutFile f{}; f.magic = 0x4F555431UL;   // "OUT1"
  memcpy(f.ch, _ch, OUT_FUNC_COUNT); f.proto = _proto; f.valve = _valve; f.sum = outSum(f);
  File fh = LittleFS.open("/outputs.tmp", "w");
  if (!fh) return false;
  bool ok = fh.write((const uint8_t*)&f, sizeof(f)) == sizeof(f); fh.close();
  if (!ok) return false;
  LittleFS.remove(OUT_FILE);
  return LittleFS.rename("/outputs.tmp", OUT_FILE);
}

void OutMap::begin() {
  defaults();
  if (load()) Serial.println(F("[OUT] карта выходов загружена"));
}

void OutMap::poll(ModbusRTUMaster& mb, uint8_t espAddr, IoBoard& io) {
  uint16_t c[REG_OUTCMD_COUNT];
  if (mb.readHoldingRegisters(espAddr, REG_OUTCMD_BASE, c, REG_OUTCMD_COUNT) == 0) {
    if (_lastSeq == 0xFFFF) _lastSeq = c[0];                  // после загрузки старую команду не выполняем
    else if (c[0] != _lastSeq) {
      _lastSeq = c[0];
      uint8_t nc[OUT_FUNC_COUNT]; bool ok = c[14] <= 1 && c[15] <= 1;
      for (uint8_t i = 0; i < OUT_FUNC_COUNT && ok; i++) {
        if (c[1 + i] > OUT_MAX_CHANNEL) ok = false; else nc[i] = (uint8_t)c[1 + i];
      }
      for (uint8_t i = 0; i < OUT_FUNC_COUNT && ok; i++)
        for (uint8_t j = i + 1; j < OUT_FUNC_COUNT; j++)
          if (nc[i] && nc[i] == nc[j]) ok = false;           // один выход - на две функции
      if (!ok) _result = OUT_RES_INVALID;
      else if (memcmp(nc, _ch, OUT_FUNC_COUNT) == 0 && c[14] == _proto && c[15] == _valve) _result = OUT_RES_SAME;
      else {
        // Всё, что было включено по старой карте, выключаем; новая карта
        // применится на следующем шаге управления (IoBoard не помнит новые выходы включёнными).
        io.allOff();
        memcpy(_ch, nc, OUT_FUNC_COUNT); _proto = (uint8_t)c[14]; _valve = (uint8_t)c[15];
        _result = save() ? OUT_RES_APPLIED : OUT_RES_SAVE_FAIL;
        Serial.println(F("[OUT] новая карта выходов"));
      }
    }
  }
  uint16_t s[REG_OUTSTAT_COUNT];
  s[0] = OUT_MAGIC; s[1] = _result;
  for (uint8_t i = 0; i < OUT_FUNC_COUNT; i++) s[2 + i] = _ch[i];
  s[15] = _proto; s[16] = _valve;
  mb.writeMultipleHoldingRegisters(espAddr, REG_OUTSTAT_BASE, s, REG_OUTSTAT_COUNT);
}
