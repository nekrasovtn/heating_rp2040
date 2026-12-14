#include "io_board.h"
#include "hw_config.h"
#include "out_map.h"

IoBoard::IoBoard(HeatingBus& modbus) : _modbus(modbus) {}

bool IoBoard::writeChannelRaw(uint8_t channel, bool on) {
  if (OUT.proto() == OUT_PROTO_COILS)                          // плата реле с катушками: coil = выход - 1
    return _modbus.writeSingleCoil(HW.v().ioAddr, channel - 1, on) == 0;
  uint16_t reg = channel;
  uint16_t value = on ? 0x0100 : 0x0200;
  uint8_t err = _modbus.writeSingleHoldingRegister(HW.v().ioAddr, reg, value);
  return (err == 0);
}

uint8_t IoBoard::readChannelRaw(uint8_t channel, bool& outOn) {
  if (OUT.proto() == OUT_PROTO_COILS)
    return _modbus.readCoils(HW.v().ioAddr, channel - 1, &outOn, 1);
  uint16_t value = 0;
  const uint8_t error = _modbus.readHoldingRegisters(HW.v().ioAddr, channel, &value, 1);
  if (!error) outOn = value == 0x0100 || value == 1;
  return error;
}

bool IoBoard::readbackUnsupported(uint8_t error) const {
  if (error != 9) return false;
  const uint8_t exception = _modbus.getExceptionResponse();
  return exception == 1 || exception == 2;
}

// v7.3.6: редкий лог проблем io (не чаще раза в 2 с), чтобы не забить сериал-порт
void IoBoard::ioLog(const char* msg, uint8_t channel, uint8_t err) {
  const unsigned long now = millis();
  if (now - _ioLastLogMs < 2000UL) return;
  _ioLastLogMs = now;
  Serial.print(F("[IO] "));
  Serial.print(msg);
  if (channel) { Serial.print(F(" ch=")); Serial.print(channel); }
  if (err) { Serial.print(F(" err=")); Serial.print(err); }
  Serial.println();
}

void IoBoard::markResponse() {
  _failCount = 0;
  _haveResponse = true;
  _lastOkMs = millis();
}

void IoBoard::markFailure(uint32_t mask) {
  _knownValid &= ~mask;
  if (_failCount < MODBUS_RETRY_COUNT) ++_failCount;
  if (!isLinkHealthy()) _knownValid = 0;
}

bool IoBoard::outputApplied(uint8_t func, bool on) const {
  const uint8_t channel = OUT.ch(func);
  if (!channel || channel > OUT_MAX_CHANNEL) return true;
  return isLinkHealthy() && (_knownValid & (1ul << (channel - 1))) && getKnownState(channel) == on;
}

bool IoBoard::setOutput(uint8_t func, bool on) {
  const uint8_t channel = OUT.ch(func);
  if (channel == 0 || channel > OUT_MAX_CHANNEL) return true;
  if (outputApplied(func, on)) return true;
  return writeVerifiedChannel(channel, on);
}

bool IoBoard::writeVerifiedChannel(uint8_t channel, bool on) {
  if (!channel || channel > OUT_MAX_CHANNEL) return false;

  const uint32_t mask = 1ul << (channel - 1);
  bool ok = false;
  for (uint8_t attempt = 0; attempt < MODBUS_RETRY_COUNT && !ok; ++attempt)
    ok = writeChannelRaw(channel, on);
  if (!ok) {
    markFailure(mask);
    ioLog("канал: запись не прошла", channel);
    return false;
  }

  if (IO_BOARD_SUPPORTS_READBACK && !(_withoutReadback & mask)) {
    bool observed = false;
    const uint8_t error = readChannelRaw(channel, observed);
    if (readbackUnsupported(error)) {
      _withoutReadback |= mask;
    } else if (error != 0 || observed != on) {
      // A write may have reached the board even if the response was lost.
      // v7.3.6: если плата стабильно не подтверждает сверку при прошедшей записи -
      // после 3 попыток отключаем сверку для канала, чтобы она не роняла связь.
      if (++_readFails[channel - 1] >= 3) {
        _withoutReadback |= mask;
        _readFails[channel - 1] = 0;
        ioLog("канал: сверка не подтверждается - отключена", channel, error);
      }
      markFailure(mask);
      return false;
    }
  }

  markResponse();
  _readFails[channel - 1] = 0;
  if (on) _knownMask |= mask;
  else _knownMask &= ~mask;
  _knownValid |= mask;
  return true;
}

// v7.3.6: подтверждённая сдача выхода перед сменой карты. Верифицированная запись,
// при отказе сверки/ответа - одна сырая доводка; false только когда шина не отвечает.
bool IoBoard::releaseChannel(uint8_t channel) {
  if (!channel || channel > OUT_MAX_CHANNEL) return true;
  if (writeVerifiedChannel(channel, false)) return true;
  const bool ok = writeChannelRaw(channel, false);
  if (ok) {
    markResponse();
    _knownMask &= ~(1ul << (channel - 1));
    _knownValid |= (1ul << (channel - 1));    // состояние известно: выключен
  } else {
    ioLog("канал: не подтвердить выключение", channel);
  }
  return ok;
}

void IoBoard::pollOutputs() {
  const unsigned long nowMs = millis();
  if (_haveResponse && nowMs - _lastOkMs > MODBUS_COMM_FAULT_TIMEOUT_MS) _knownValid = 0;
  if (nowMs - _lastOutputPollMs < 350UL) return;
  _lastOutputPollMs = nowMs;

  constexpr uint8_t outputs[] = {CH_BOILER_DEMAND, CH_PUMP_FLOOR, CH_PUMP_BOILER,
                                 CH_VALVE3W_OPEN, CH_VALVE3W_CLOSE};
  for (uint8_t i = 0; i < sizeof(outputs); ++i) {
    const uint8_t channel = OUT.ch(outputs[_polledOutput]);
    _polledOutput = (_polledOutput + 1) % sizeof(outputs);
    if (!channel || channel > OUT_MAX_CHANNEL) continue;

    const uint32_t mask = 1ul << (channel - 1);
    if ((_withoutReadback & mask) || !IO_BOARD_SUPPORTS_READBACK) {
      if (_knownValid & mask) {
        if (writeChannelRaw(channel, getKnownState(channel))) markResponse();
        else markFailure(mask);
      }
      return;
    }
    bool observed = false;
    const uint8_t error = readChannelRaw(channel, observed);
    if (error == 0) {
      markResponse();
      _readFails[channel - 1] = 0;
      if (getKnownState(channel) != observed) {
        // A board restart or changed valve relay invalidates the previous output.
        _knownValid &= ~mask;
      }
    } else if (readbackUnsupported(error)) {
      markResponse();
      _withoutReadback |= mask;
      _knownValid &= ~mask;
    } else {
      // v7.3.6: стабильно нечитаемый канал (при живых записях) - отключаем сверку
      if (++_readFails[channel - 1] >= 3) {
        _withoutReadback |= mask;
        _readFails[channel - 1] = 0;
        ioLog("канал: чтение состояния не проходит - сверка отключена", channel, error);
      }
      markFailure(mask);
    }
    return;
  }
}

void IoBoard::allOff() {
  // выключаем выходы текущей (старой) карты и всё, что по нашим данным включено
  for (uint8_t c = 1; c <= OUT_MAX_CHANNEL; c++) {
    bool mapped = false;
    for (uint8_t f = 1; f <= OUT_FUNC_COUNT; f++) if (OUT.ch(f) == c) mapped = true;
    if (mapped || getKnownState(c)) writeChannelRaw(c, false);
  }
  _knownMask = 0; _knownValid = 0; _withoutReadback = 0;                          // дальше всё отправится заново
}

// v6.9: проверка связи (повторяет известное состояние первого подключённого выхода - на реле не влияет)
bool IoBoard::probe() {
  uint8_t c = OUT.ch(CH_ZONE_1); if (!c) c = 1;
  bool ok = writeChannelRaw(c, getKnownState(c));
  if (ok) markResponse();
  return ok;
}

bool IoBoard::getKnownState(uint8_t channel) const {
  return _knownMask & (1ul << (channel - 1));
}
void IoBoard::pollInputs() {
  _pendingMirrors = OUT.hasMirrors() ? 7 : 0;
  uint16_t bits = 0;
  uint16_t reg = 0x00C0;
  uint8_t error;
  if (OUT.proto() == OUT_PROTO_GALVANIC) {
    if (_useInputRegisters) {
      uint16_t inputs[16] = {};
      uint8_t first = 17, last = 0;
      auto include = [&](uint8_t ch) {
        if (ch && ch <= 16) {
          if (ch < first) first = ch;
          if (ch > last) last = ch;
        }
      };
      for (uint8_t zone = 0; zone < ZONE_INPUTS; ++zone) include(OUT.zoneInput(zone));
      for (uint8_t ch = 14; ch <= 16; ++ch) include(OUT.mirrorInput(ch));
      if (!last) return;
      reg = 0x0080 + first;
      error = _modbus.readAuxInputs(HW.v().ioAddr, reg, inputs, last - first + 1);
      if (!error)
        for (uint8_t ch = first; ch <= last; ++ch) if (inputs[ch - first] == 1) bits |= uint16_t(1u << (ch - 1));
    } else {
      error = _modbus.readAuxInputs(HW.v().ioAddr, 0x00C0, &bits, 1);
    }
    if (error) {
      ioLog(_useInputRegisters ? "input registers: read failed" : "inputs 00C0: read failed", 0, error);
      if (error != 16 && error != 17) _useInputRegisters = !_useInputRegisters;
    }
  } else {
    bool inputs[16] = {};
    error = _modbus.readDiscreteInputs(HW.v().ioAddr, 0, inputs, 16);
    if (!error)
      for (uint8_t i = 0; i < 16; ++i) if (inputs[i]) bits |= uint16_t(1u << i);
  }
  if (!error) {
    if (OUT.hasMirrors() && (!_inOk || _inMask != bits)) {
      Serial.print(F("[IO] inputs mask=0x"));
      Serial.print(bits, HEX);
      Serial.print(F(" reg=0x"));
      Serial.println(reg, HEX);
    }
    _inMask = bits;
    _inOk = true;
    _inFails = 0;
  } else {
    if (OUT.proto() != OUT_PROTO_GALVANIC) ioLog("inputs: read failed", 0, error);
    if (_inFails < 3) ++_inFails;
    if (_inFails >= 3) _inOk = false;
  }
}

bool IoBoard::writeMirror(uint8_t channel, bool on) {
  if (channel < 14 || channel > 16 || OUT.proto() != OUT_PROTO_GALVANIC) return false;
  const uint32_t mask = 1ul << (channel - 1);
  const uint8_t error = _modbus.writeAuxHolding(HW.v().ioAddr, channel, on ? 0x0100 : 0x0200);
  if (error) {
    _knownValid &= ~mask;
    ioLog("mirror: write failed", channel, error);
    return false;
  }
  // FC06 has already acknowledged the write. Read the output bitmap first.
  // A three-word fallback has a different reply length from a delayed bitmap.
  uint16_t bitmap = 0;
  uint8_t status = _modbus.readAuxHolding(HW.v().ioAddr, 0x0070, bitmap);
  bool observed = (bitmap & mask) != 0;
  if (status || observed != on) {
    uint16_t states[3] = {};
    status = _modbus.readAuxInputs(HW.v().ioAddr, 14, states, 3);
    const uint16_t state = states[channel - 14];
    observed = state == 1 || state == 0x0100;
    if (status || observed != on || (!observed && state != 0 && state != 0x0200)) {
      _knownValid &= ~mask;
      ioLog("mirror: readback failed", channel, status);
      return false;
    }
  }
  if (!(_knownValid & mask) || getKnownState(channel) != on) {
    Serial.print(F("[IO] mirror DO"));
    Serial.print(channel);
    Serial.println(on ? " ON" : " OFF");
  }
  if (on) _knownMask |= mask;
  else _knownMask &= ~mask;
  _knownValid |= mask;
  _mirrorFails[channel - 14] = 0;
  _mirrorLastTryMs[channel - 14] = millis();
  return true;
}

void IoBoard::serviceMirror() {
  if (!_inOk && _inFails < 3) return;
  while (_pendingMirrors) {
    const uint8_t channel = _nextMirror;
    _nextMirror = channel == 16 ? 14 : channel + 1;
    const uint8_t bit = 1u << (channel - 14);
    if (!(_pendingMirrors & bit)) continue;
    _pendingMirrors &= ~bit;
    const uint8_t source = OUT.mirrorInput(channel);
    if (!source) continue;
    const bool want = _inOk && input(source);
    const uint8_t i = channel - 14;
    const uint32_t elapsed = millis() - _mirrorLastTryMs[i];
    // A changed request (especially OFF) must bypass the old request's pause.
    if (_lastMirrorTarget[i] != want) {
      _lastMirrorTarget[i] = want;
      _mirrorFails[i] = 0;
    }
    if (_mirrorFails[i] >= 3 && elapsed < 30000UL) continue;
    const bool known = (_knownValid & (1ul << (channel - 1))) && getKnownState(channel) == want;
    if (known && elapsed < 30000UL) continue;
    if (!writeMirror(channel, want)) {
      _mirrorLastTryMs[i] = millis();
      if (_mirrorFails[i] < 3) ++_mirrorFails[i];
    }
    return;  // Service heating again before trying the next mirror.
  }
}
