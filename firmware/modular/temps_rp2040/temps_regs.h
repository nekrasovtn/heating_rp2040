#pragma once
// Регистры модуля температур (вынесены отдельно - их же использует тест на компьютере).
#include <BnModule.h>
#include <atomic>
#include <BnTemperatureSample.h>
#ifndef MAX_DEV
#define MAX_DEV 32
#endif
// --- данные, общие для двух ядер ---
inline std::atomic<int16_t> g_temp[MAX_DEV]{};
inline std::atomic<uint8_t> g_line[MAX_DEV]{};
inline std::atomic<uint8_t> g_rom[MAX_DEV][8]{};
inline std::atomic<uint8_t> g_count{0};
inline std::atomic<uint16_t> g_gen{0};
inline volatile bool     g_cfgChanged = false;

// Один писатель (1-Wire). Нечётный номер закрывает чтение при замене
// выборки. Время берётся от запроса преобразования, не от ответа Modbus.
inline std::atomic<uint32_t> g_sampleSeq{0}, g_sampleAt{0};
inline void publishConversion(const int16_t* values, uint32_t requestedAt) {
  const uint32_t writing = g_sampleSeq.load() | 1U;
  g_sampleSeq.store(writing);
  for (uint8_t i = 0; i < g_count; ++i) g_temp[i].store(values[i]);
  g_sampleAt.store(requestedAt);
  g_sampleSeq.store(writing == UINT32_MAX ? 2 : writing + 1);
}

// Идентичный проход не прерывает выдачу температур. При изменении таблицы
// до окончания публикации старые индексы недоступны мастеру.
inline void publishDevices(const uint8_t rom[][8], const uint8_t* line, uint8_t n, uint16_t generation) {
  bool same = n == g_count;
  for (uint8_t i = 0; same && i < n; ++i) {
    same = line[i] == g_line[i];
    for (uint8_t b = 0; same && b < 8; ++b) same = rom[i][b] == g_rom[i][b];
  }
  if (same) return;
  g_sampleSeq.store(g_sampleSeq.load() | 1U);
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
  uint32_t _expiredSeq = 0;
  uint16_t age(uint32_t seq) {
    if ((seq & 1U) || seq == _expiredSeq) return UINT16_MAX;
    uint32_t elapsed = uint32_t(millis() - g_sampleAt.load());
    if (elapsed >= BnTemperatureSample::maxAgeMs) {
      _expiredSeq = seq;
      return UINT16_MAX;
    }
    return uint16_t(elapsed);
  }
public:
  bool readInput(uint16_t a, uint16_t& v) override {
    if (a < MAX_DEV) {
      const auto seq = g_sampleSeq.load();
      v = a < g_count && age(seq) != UINT16_MAX ? uint16_t(g_temp[a].load()) : 0x7FFF;
      if (seq != g_sampleSeq.load()) v = 0x7FFF;
      return true;
    }
    if (a == 0x42) { v = uint16_t(g_sampleSeq.load()); return true; }
    if (a == 0x43) { v = age(g_sampleSeq.load()); return true; }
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
