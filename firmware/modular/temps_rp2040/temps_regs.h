#pragma once
// Регистры модуля температур (вынесены отдельно - их же использует тест на компьютере).
#include <BnModule.h>
#ifndef MAX_DEV
#define MAX_DEV 32
#endif
// --- данные, общие для двух ядер ---
inline volatile int16_t  g_temp[MAX_DEV];
inline volatile uint8_t  g_line[MAX_DEV];
inline volatile uint8_t  g_rom[MAX_DEV][8];
inline volatile uint8_t  g_count = 0;
inline volatile uint16_t g_gen = 0;
inline volatile bool     g_cfgChanged = false;

// Идентичный проход не прерывает выдачу температур. При изменении таблицы
// до окончания публикации старые индексы недоступны мастеру.
inline void publishDevices(const uint8_t rom[][8], const uint8_t* line, uint8_t n, uint16_t generation) {
  bool same = n == g_count;
  for (uint8_t i = 0; same && i < n; ++i) {
    same = line[i] == g_line[i];
    for (uint8_t b = 0; same && b < 8; ++b) same = rom[i][b] == g_rom[i][b];
  }
  if (same) return;
  g_count = 0;
  for (uint8_t i = 0; i < n; ++i) {
    for (uint8_t b = 0; b < 8; ++b) g_rom[i][b] = rom[i][b];
    g_line[i] = line[i];
    g_temp[i] = 0x7FFF;
  }
  if (generation == g_gen) ++generation;
  g_gen = generation;
  g_count = n;
}

// ---------------- Modbus ----------------
class TempRegs : public BnRegs {
public:
  bool readInput(uint16_t a, uint16_t& v) override {
    if (a < MAX_DEV) { v = a < g_count ? (uint16_t)g_temp[a] : 0x7FFF; return true; }
    if (a == 0x40) { v = g_count; return true; }
    if (a == 0x41) { v = g_gen; return true; }
    if (a >= 0x80 && a < 0x80 + MAX_DEV) { v = g_line[a - 0x80]; return true; }
    if (a >= 0x100 && a < 0x100 + MAX_DEV * 4) {
      uint8_t i = (a - 0x100) / 4, w = (a - 0x100) % 4;
      v = i < g_count ? ((uint16_t)g_rom[i][w * 2] << 8) | g_rom[i][w * 2 + 1] : 0;
      return true;
    }
    return false;
  }
};
