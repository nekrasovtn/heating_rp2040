#pragma once
#include <cstdint>

// No discovery in this test. Use the existing factory slot assignments.
struct OneWire {
  void begin(uint8_t) {}
  bool search(uint8_t*) { return false; }
  void reset_search() {}
  static uint8_t crc8(const uint8_t*, uint8_t) { return 0; }
};
