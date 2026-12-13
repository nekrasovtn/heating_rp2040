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

bool IoBoard::writeVerifiedChannel(uint8_t channel, bool on, bool critical) {
  if (!channel || channel > OUT_MAX_CHANNEL) return false;

  const uint32_t mask = 1ul << (channel - 1);
  bool ok = false;
  for (uint8_t attempt = 0; attempt < MODBUS_RETRY_COUNT && !ok; ++attempt)
    ok = writeChannelRaw(channel, on);
  if (!ok) {
    if (critical) markFailure(mask);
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
      if (critical) markFailure(mask);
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
  bool b[16] = {false};
  // обе платы (гальваноразвязки и реле Modbus) отдают входы как discrete inputs, вход N = DI N-1
  if (_modbus.readDiscreteInputs(HW.v().ioAddr, 0, b, 16) == 0) {
    uint16_t m = 0; for (uint8_t i = 0; i < 16; i++) if (b[i]) m |= 1u << i;
    _inMask = m; _inOk = true; _inFails = 0;
  } else if (++_inFails >= 3) { _inOk = false; _inFails = 3; }   // нет ответа - запросов нет (клапаны закрыты)
  // v7.3.6: зеркала 14-16 - необязательная функция. Не перезаписываем без нужды,
  // переподтверждаем раз в 30 с (самовосстановление после рестарта платы), после
  // 3 неудач подряд - пауза; отказ зеркал не роняет здоровье связи (critical=false).
  for (uint8_t channel = 14; channel <= 16; ++channel) {
    const uint8_t source = OUT.mirrorInput(channel);
    if (!source) continue;
    const bool want = _inOk && input(source);
    const uint8_t mi = channel - 14;
    const uint32_t mask = 1ul << (channel - 1);
    const bool knownOk = (_knownValid & mask) && getKnownState(channel) == want && isLinkHealthy();
    const bool reassert = millis() - _mirrorLastTryMs[mi] >= 30000UL;
    if (knownOk && !reassert) continue;
    if (writeVerifiedChannel(channel, want, false)) {
      _mirrorLastTryMs[mi] = millis();
      _mirrorFails[mi] = 0;
    } else if (++_mirrorFails[mi] >= 3) {
      ioLog("зеркало: запись не проходит - пауза 30 с", channel);
      _mirrorLastTryMs[mi] = millis();
      _mirrorFails[mi] = 0;
    }
  }
}
