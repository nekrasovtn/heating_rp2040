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
    auto entry = samples.find(address(rom));
    return entry == samples.end() ? DEVICE_DISCONNECTED_C : entry->second;
  }
};
