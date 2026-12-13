#include "out_map.h"
#include "io_board.h"
#include "config.h"
#include "control.h"
#include <LittleFS.h>

OutMap OUT;

static const char* OUT_FILE = "/outputs.dat";
struct OutFile { uint32_t magic; uint8_t ch[OUT_FUNC_COUNT]; uint8_t proto, valve, pad; uint8_t in[ZONE_INPUTS]; uint8_t pad2; uint32_t sum; };
static uint32_t outSum(const OutFile& f) { const uint8_t* p = (const uint8_t*)&f; uint32_t s = 0x0C7A; for (size_t i = 0; i < offsetof(OutFile, sum); i++) s = s * 31 + p[i]; return s; }

void OutMap::defaults() {
  // Заводская карта - функции на выходах с теми же номерами (config.h).
  for (uint8_t f = 1; f <= OUT_FUNC_COUNT; f++) _ch[f - 1] = f;
#ifdef OUT_DEFAULT_MAP
  static const uint8_t D[OUT_FUNC_COUNT] = OUT_DEFAULT_MAP;
  memcpy(_ch, D, OUT_FUNC_COUNT);
#endif
#ifdef OUT_DEFAULT_INPUTS
  static const uint8_t DI[ZONE_INPUTS] = OUT_DEFAULT_INPUTS;
  memcpy(_in, DI, ZONE_INPUTS);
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
  if (n != sizeof(f) || f.magic != 0x4F555432UL || f.sum != outSum(f)) return false;
  _mirrors = f.pad & 63;  // zero in existing OUT2 files
  memcpy(_ch, f.ch, OUT_FUNC_COUNT); _proto = f.proto; _valve = f.valve; memcpy(_in, f.in, ZONE_INPUTS);
  return true;
}

bool OutMap::save() {
  OutFile f{}; f.magic = 0x4F555432UL;   // "OUT2"
  memcpy(f.ch, _ch, OUT_FUNC_COUNT); f.pad = _mirrors; f.proto = _proto; f.valve = _valve; memcpy(f.in, _in, ZONE_INPUTS); f.sum = outSum(f);
  File fh = LittleFS.open("/outputs.tmp", "w");
  if (!fh) return false;
  bool ok = fh.write((const uint8_t*)&f, sizeof(f)) == sizeof(f); fh.close();
  if (!ok) return false;
  return LittleFS.rename("/outputs.tmp", OUT_FILE);
}

void OutMap::begin() {
  defaults();
  if (load()) Serial.println(F("[OUT] карта выходов загружена"));
}

void OutMap::poll(HeatingBus& mb, uint8_t espAddr, IoBoard& io) {
  uint16_t c[REG_OUTCMD_COUNT], zi[ZONE_INPUTS] = {0};
  if (mb.readHoldingRegisters(espAddr, REG_OUTCMD_BASE, c, REG_OUTCMD_COUNT) == 0 &&
      mb.readHoldingRegisters(espAddr, REG_ZONEIN_BASE, zi, ZONE_INPUTS) == 0) {
    if (_lastSeq == 0xFFFF || c[0] == 0) _lastSeq = c[0];    // первое чтение или ESP только загрузился
    else if (c[0] != _lastSeq) {
      _lastSeq = c[0];
      // Extended protocol byte: bit 7 marks an explicit mirror configuration.
      // Legacy commands keep the current mirror assignments.
      const uint8_t proto = c[14] & 1;
      const uint8_t mirrors = (c[14] & 128) ? ((c[14] >> 1) & 63) : _mirrors;
      uint8_t nc[OUT_FUNC_COUNT];
      bool ok = (c[14] <= 1 || (c[14] >= 128 && c[14] <= 255)) &&
                c[15] <= 1 && (!mirrors || proto == OUT_PROTO_GALVANIC);
      for (uint8_t i = 0; i < OUT_FUNC_COUNT && ok; i++) {
        if (c[1 + i] > OUT_MAX_CHANNEL) ok = false; else nc[i] = (uint8_t)c[1 + i];
      }
      for (uint8_t i = 0; i < OUT_FUNC_COUNT && ok; i++)
        for (uint8_t j = i + 1; j < OUT_FUNC_COUNT; j++)
          if (nc[i] && nc[i] == nc[j]) ok = false;           // один выход - на две функции
      uint8_t ni[ZONE_INPUTS];
      for (uint8_t i = 0; i < ZONE_INPUTS && ok; i++) { if (zi[i] > OUT_MAX_CHANNEL) ok = false; else ni[i] = (uint8_t)zi[i]; }
      for (uint8_t i = 0; i < OUT_FUNC_COUNT && ok; ++i)
        if (nc[i] >= 14 && ((mirrors >> (2 * (nc[i] - 14))) & 3)) ok = false;
      const bool mapChanged = ok && (memcmp(nc, _ch, OUT_FUNC_COUNT) != 0 ||
          proto != _proto || c[15] != _valve || memcmp(ni, _in, ZONE_INPUTS) != 0);
      if (!ok) {
        _result = OUT_RES_INVALID;
        Serial.println(F("[OUT] карта отклонена: недопустимая конфигурация"));
      }
      else if (!mapChanged && mirrors == _mirrors) _result = OUT_RES_SAME;
      else {
        // Всё, что было включено по старой карте, выключаем ПОДТВЕРЖДЁННО
        // (запись + сверка, при отказе сверки - сырая доводка): потерянная запись
        // шины не должна оставить старое реле включённым после перехода на новую
        // карту. Новая карта не применяется только если шина совсем не отвечает.
        bool released = true;
        for (uint8_t c = 14; c <= 16; ++c)
          if (mirrorInput(c) && (((mirrors ^ _mirrors) >> (2 * (c - 14))) & 3))
            released &= io.writeMirror(c, false);
        if (mapChanged) {
          for (uint8_t f = 0; f < OUT_FUNC_COUNT; ++f)
            if (_ch[f] && _ch[f] != nc[f]) released &= io.releaseChannel(_ch[f]);
        }
        if (!released) {
          // Статус с OUT_RES_INVALID уйдёт в ESP ниже (без раннего return) -
          // команду можно повторить с новым счётчиком.
          _result = OUT_RES_INVALID;
          Serial.println(F("[OUT] карта отклонена: шина не подтверждает выключение старых выходов"));
        } else {
          if (mapChanged) io.allOff();
          const OutMap previous = *this;
          _mirrors = mirrors;
          memcpy(_ch, nc, OUT_FUNC_COUNT); _proto = proto; _valve = (uint8_t)c[15]; memcpy(_in, ni, ZONE_INPUTS);
          if (save()) _result = OUT_RES_APPLIED;
          else { *this = previous; _result = OUT_RES_SAVE_FAIL; }
          Serial.println(F("[OUT] новая карта выходов"));
        }
      }
    }
  }
  uint16_t s[REG_OUTSTAT_COUNT];
  s[0] = OUT_MAGIC; s[1] = _result;
  for (uint8_t i = 0; i < OUT_FUNC_COUNT; i++) s[2 + i] = _ch[i];
  s[15] = _proto | (uint16_t(_mirrors) << 1); s[16] = _valve;
  for (uint8_t i = 0; i < ZONE_INPUTS; i++) s[17 + i] = _in[i];
  mb.writeMultipleHoldingRegisters(espAddr, REG_OUTSTAT_BASE, s, REG_OUTSTAT_COUNT);
}

// Зоны от комнатных термостатов: клапан открыт, пока на входе платы есть запрос.
// Вызывать после ZoneController::update (перекрывает его решение только для таких зон).
void applyZoneInputs(SystemState& st, IoBoard& io) {
  for (uint8_t z = 0; z < ZONE_INPUTS && z < ZONE_COUNT; z++) {
    uint8_t in = OUT.zoneInput(z);
    if (!in) continue;
      // Предел температуры пола (zoneFloorLimited - от ZoneController) важнее
      // запроса термостата: перегретый пол не открываем даже «по термостату».
      bool allowed = st.heatingEnabled && !st.floorHeatingBlocked &&
                     !(st.zoneModeRequested[z] & ZONE_INACTIVE_BIT) && !st.zoneFloorLimited[z];
    bool req = io.inputKnown(in) && io.input(in);
    bool on = allowed && req;
    st.zoneValveOn[z] = on;
    st.zoneDutyPct[z] = on ? 100.0f : 0.0f;
    st.zoneDutyRawPct[z] = st.zoneDutyPct[z];
    st.zoneNextOnSec[z] = 65535;
  }
}
