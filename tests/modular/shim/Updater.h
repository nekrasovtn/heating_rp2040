#pragma once
#include "Arduino.h"
#define U_FLASH 0
// Приём файла: копим байты, в конце сверяем MD5 (через md5sum).
struct UpdaterClass {
  std::vector<uint8_t> data; size_t size = 0; std::string md5; bool active = false; int ends = 0;
  bool begin(size_t s, int) { data.clear(); size = s; active = true; return true; }
  void setMD5(const char* m) { md5 = m; }
  size_t write(const uint8_t* b, size_t n) { data.insert(data.end(), b, b + n); return n; }
  bool end(bool evenIfRemaining = false);
};
extern UpdaterClass Update;
