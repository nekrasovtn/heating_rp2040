#pragma once
#include "OneWire.h"
#include <algorithm>
#include <array>
#include <map>

using DeviceAddress = uint8_t[8];
constexpr float DEVICE_DISCONNECTED_C = -127.0f;

struct DallasTemperature {
  using Address = std::array<uint8_t, 8>;
  inline static std::map<Address, float> samples;
  inline static std::map<Address, float> next;
  inline static std::map<Address, unsigned> reads;
  explicit DallasTemperature(OneWire*) {}
  void begin() {}
  void setWaitForConversion(bool) {}
  void requestTemperatures() {}
  static Address address(const uint8_t* rom) {
    Address a{};
    std::copy_n(rom, a.size(), a.begin());
    return a;
  }
  float getTempC(const uint8_t* rom) const {
    const auto key = address(rom);
    ++reads[key];
    auto once = next.find(key);
    if (once != next.end()) {
      const auto t = once->second;
      next.erase(once);
      return t;
    }
    auto entry = samples.find(key);
    return entry == samples.end() ? DEVICE_DISCONNECTED_C : entry->second;
  }
};
