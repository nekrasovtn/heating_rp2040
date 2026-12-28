#pragma once
// Регистры модуля OpenTherm (отдельно - их же использует тест на компьютере).
//
// СОВМЕСТИМО с прежней прошивкой модуля (250630_OT_SHLUZ_MODBUS_NEW_DISP), логика 7.x её и читает:
//   coil 0   - разрешение котлу греть (1 = можно; после включения - 0, пока мастер не разрешит)
//   DI 0     - пламя, DI 1..3 - 0 (как в примере)
//   IR 0     - температура воды котла, °C (целое)
//   HR 0     - уставка котла (читается у котла), °C (целое)
// НОВОЕ (input):
//   0x10 вода ×10, 0x11 уставка ×10, 0x12 модуляция ×10 % (0xFFFF - котёл не отдаёт),
//   0x13 обратка ×10 (0x8000 - нет), 0x14 флаги состояния котла (ID0, младший байт),
//   0x15 ошибки котла: флаги<<8 | OEM-код (ID5), 0x16 связь с котлом (1/0),
//   0x17 номер ID, по которому читается уставка, 0x18 макс. мощность кВт<<8 | мин. модуляция % (ID15),
//   0x19 удачных обменов (по кругу), 0x1A неудачных
// Служебные (holding 0xFD00): 0 счётчик, 1 адрес на шине, 2 ID уставки (0 = автоопределение)
#include <BnModule.h>
#include <atomic>

inline volatile int16_t  g_water10 = (int16_t)0x8000, g_set10 = (int16_t)0x8000, g_ret10 = (int16_t)0x8000;
inline volatile uint16_t g_mod10 = 0xFFFF, g_fault = 0, g_cap = 0, g_okCnt = 0, g_errCnt = 0;
inline volatile uint8_t  g_status = 0, g_setId = 0;
inline volatile bool     g_link = false, g_flame = false;

// Only core 0 writes the permit. Core 1 checks its age independently
// before every OpenTherm status frame, even when the bus task is busy.
constexpr uint32_t OT_PERMIT_TIMEOUT_MS = 30000;
inline std::atomic<uint32_t> permitSince{0};
inline std::atomic<bool> permitGranted{false};

inline bool permitActive() {
  if (!permitGranted.load()) return false;
  const uint32_t since = permitSince.load();
  return uint32_t(millis() - since) < OT_PERMIT_TIMEOUT_MS;
}

inline void expirePermit() {
  // Latch expiry on the writer core so clock wrap cannot revive an old grant.
  if (!permitActive()) permitGranted.store(false);
}

class OtRegs : public BnRegs {
public:
  static uint16_t whole(int16_t v10) { return v10 == (int16_t)0x8000 ? 0 : (uint16_t)(int16_t)(v10 / 10); }
  bool readInput(uint16_t a, uint16_t& v) override {
    switch (a) {
      case 0x00: v = whole(g_water10); return true;
      case 0x10: v = (uint16_t)g_water10; return true;
      case 0x11: v = (uint16_t)g_set10; return true;
      case 0x12: v = g_mod10; return true;
      case 0x13: v = (uint16_t)g_ret10; return true;
      case 0x14: v = g_status; return true;
      case 0x15: v = g_fault; return true;
      case 0x16: v = g_link; return true;
      case 0x17: v = g_setId; return true;
      case 0x18: v = g_cap; return true;
      case 0x19: v = g_okCnt; return true;
      case 0x1A: v = g_errCnt; return true;
    }
    return false;
  }
  bool readHolding(uint16_t a, uint16_t& v) override {
    if (a == 0) { v = whole(g_set10); return true; }
    return false;
  }
  bool writeHolding(uint16_t a, uint16_t v) override { (void)v; return a == 0; }   // как в примере: запись принимается, но уставку задаёт котёл
  bool readCoil(uint16_t a, bool& v) override { if (a == 0) { v = permitActive(); return true; } return false; }
  bool writeCoil(uint16_t a, bool v) override {
    if (a != 0) return false;
    if (v) permitSince.store(millis());
    permitGranted.store(v);
    return true;
  }
  bool readDiscrete(uint16_t a, bool& v) override {
    if (a == 0) { v = g_flame; return true; }
    if (a < 4) { v = false; return true; }
    return false;
  }
};
