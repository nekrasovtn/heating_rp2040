#pragma once
// ============================================================================
//  Сканер кнопок клапана (мастер обучения).
//  Пока идёт «захват» (несколько секунд), записываем, что происходит:
//   * на линии DATA (основная плата -> дисплей): какие адреса/байты меняются,
//     и кадры, которые не похожи на обычные (кнопки могут идти по той же линии);
//   * на дополнительных входах K1..K3 (свободные провода шлейфа через делитель):
//     сколько фронтов, доля LOW, длительности импульсов и «байты» по тем же правилам,
//     что и протокол дисплея (бит = длительность LOW, LSB первым).
//  Шаг "idle" (ничего не нажато) запоминается как эталон, остальные шаги
//  выводят только отличия от него. HA (приложение «Бойлерная») говорит, что нажать.
// ============================================================================
#include <cstdint>
#include <string>
#include "esphome/core/hal.h"

namespace esphome {
namespace runxin {

static const uint8_t KS_PROBES = 3;
static const uint16_t KS_BUF = 600;

struct KeyProbe {
  InternalGPIOPin *pin{nullptr};
  ISRInternalGPIOPin isr;
  volatile uint32_t last_us{0};
  volatile bool lvl{false};
  volatile uint32_t edges{0};
  volatile uint32_t low_us{0}, high_us{0};
  volatile uint16_t n{0};
  uint16_t d[KS_BUF];  // длительность участка, мкс (до 32767); бит 15 = это был HIGH
  bool attached{false};
  std::string base;    // эталон (idle) - описание
  static void IRAM_ATTR intr(KeyProbe *p) {
    uint32_t now = micros();
    bool l = p->isr.digital_read();
    if (l == p->lvl) return;
    uint32_t d = now - p->last_us;
    p->last_us = now;
    if (p->lvl) p->high_us += d; else p->low_us += d;
    if (p->n < KS_BUF) p->d[p->n++] = (uint16_t) (d > 32767 ? 32767 : d) | (p->lvl ? 0x8000 : 0);
    p->lvl = l;
    p->edges++;
  }
};

// необычный кадр на линии DATA
struct OddFrame {
  uint8_t fh, n;
  uint32_t bits;
  uint16_t count;
};

}  // namespace runxin
}  // namespace esphome
