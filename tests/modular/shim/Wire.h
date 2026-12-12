#pragma once

#include "Arduino.h"

// No local I2C device in the software test.
struct WireMock {
  void setSDA(int) {}
  void setSCL(int) {}
  void begin() {}
  void setClock(unsigned long) {}
  void beginTransmission(uint8_t) {}
  size_t write(uint8_t) { return 1; }
  uint8_t endTransmission(bool = true) { return 2; }
  size_t requestFrom(uint8_t, size_t) { return 0; }
  int available() { return 0; }
  int read() { return -1; }
};

inline WireMock Wire;
