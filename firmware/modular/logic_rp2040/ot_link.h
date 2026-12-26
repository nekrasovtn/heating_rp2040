#pragma once
// =======================================================================
//  Модульная система: котёл через модуль OpenTherm (адрес OPENTHERM_ADDR).
//  Регистры - как в рабочем модуле OpenTherm (пример 250630_OT_SHLUZ):
//    coil 0      - разрешение котлу греть (1 = можно)
//    DI 0        - пламя (горелка горит)
//    IR 0        - температура воды котла, °C
//    HR 0        - уставка температуры котла, °C (чтение)
//  «Запрос тепла» логики (state.boilerDemandOn) уходит в coil 0 - так же, как
//  в классической системе он уходит на реле «запрос тепла» (оно может работать
//  одновременно, если подключено в карте выходов).
// =======================================================================
#include <Arduino.h>
#include "heating_bus.h"
#include "control.h"

class OtLink {
public:
  explicit OtLink(HeatingBus& m) : _mb(m) {}
  // Каждый шаг управления: отправить разрешение при изменении (и повторять раз в 10 с),
  // раз в 5 с прочитать состояние котла.
  bool update(bool permitHeat, unsigned long nowMs);
  bool offConfirmed() const { return _sent && !_sentVal; }
  bool  linkOk() const { return _ok; }
  void  disable() { _ok = false; _sent = false; _flame = _flameValid = false; _temp = _set = NAN; }   // v7.2: котёл без модуля OpenTherm
  bool  flameKnown() const { return _ok && _flameValid && uint32_t(millis() - _lastReadMs) < 10000UL; }
  bool  flame() const { return flameKnown() && _flame; }
  float boilerTemp() const { return _temp; }
  float boilerSetpoint() const { return _set; }
private:
  HeatingBus& _mb;
  bool _sent = false, _sentVal = false, _ok = false, _flame = false, _flameValid = false;
  uint8_t _fails = 0;
  float _temp = NAN, _set = NAN;
  unsigned long _lastSendMs = 0, _lastReadMs = 0;
};
