#include "io_board.h"
#include "hw_config.h"

IoBoard::IoBoard(ModbusRTUMaster& modbus) : _modbus(modbus) {}

bool IoBoard::writeChannelRaw(uint8_t channel, bool on) {
  uint16_t reg = channel;
  uint16_t value = on ? 0x0100 : 0x0200;
  uint8_t err = _modbus.writeSingleHoldingRegister(HW.v().ioAddr, reg, value);
  return (err == 0);
}

bool IoBoard::readChannelRaw(uint8_t channel, bool& outOn) {
#if IO_BOARD_SUPPORTS_READBACK
  uint16_t reg = channel;
  uint16_t value = 0;
  uint8_t err = _modbus.readHoldingRegisters(HW.v().ioAddr, reg, &value, 1);
  if (err != 0) return false;
  outOn = (value == 0x0100) || (value == 1);
  return true;
#else
  (void)channel; (void)outOn;
  return false;
#endif
}

bool IoBoard::setOutput(uint8_t channel, bool on) {
  // ОПТИМИЗАЦИЯ: не шлём команду, если состояние не изменилось.
  // Убирает 90%+ транзакций Modbus в установившемся режиме.
  if (getKnownState(channel) == on) return true;

  bool ok = false;
  for (uint8_t attempt = 0; attempt < MODBUS_RETRY_COUNT && !ok; attempt++) {
    ok = writeChannelRaw(channel, on);
    // delay(20) УБРАН
  }
  if (!ok) { _failCount++; return false; }

#if IO_BOARD_SUPPORTS_READBACK
  bool readBack = on;
  bool haveReadback = false;
  for (uint8_t attempt = 0; attempt < MODBUS_RETRY_COUNT; attempt++) {
    if (readChannelRaw(channel, readBack)) { haveReadback = true; break; }
    // delay(20) УБРАН
  }
  if (haveReadback && readBack != on) {
    _failCount++;
    return false;
  }
#endif

  _failCount = 0;
  _lastOkMs = millis();
  if (on) _knownMask |=  (1u << (channel - 1));
  else    _knownMask &= ~(1u << (channel - 1));
  return true;
}

// v6.9: проверка связи (повторяет известное состояние канала 1 - на реле не влияет)
bool IoBoard::probe() {
  bool ok = writeChannelRaw(1, getKnownState(1));
  if (ok) _lastOkMs = millis();
  return ok;
}

bool IoBoard::getKnownState(uint8_t channel) const {
  return _knownMask & (1u << (channel - 1));
}