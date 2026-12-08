#include "io_board.h"
#include "hw_config.h"
#include "out_map.h"

IoBoard::IoBoard(ModbusRTUMaster& modbus) : _modbus(modbus) {}

bool IoBoard::writeChannelRaw(uint8_t channel, bool on) {
  if (OUT.proto() == OUT_PROTO_COILS)                          // плата реле с катушками: coil = выход - 1
    return _modbus.writeSingleCoil(HW.v().ioAddr, channel - 1, on) == 0;
  uint16_t reg = channel;
  uint16_t value = on ? 0x0100 : 0x0200;
  uint8_t err = _modbus.writeSingleHoldingRegister(HW.v().ioAddr, reg, value);
  return (err == 0);
}

bool IoBoard::readChannelRaw(uint8_t channel, bool& outOn) {
#if IO_BOARD_SUPPORTS_READBACK
  if (OUT.proto() == OUT_PROTO_COILS) {
    bool v = false;
    if (_modbus.readCoils(HW.v().ioAddr, channel - 1, &v, 1) != 0) return false;
    outOn = v; return true;
  }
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

bool IoBoard::setOutput(uint8_t func, bool on) {
  uint8_t channel = OUT.ch(func);
  if (channel == 0 || channel > OUT_MAX_CHANNEL) return true;   // функция не подключена
  // ОПТИМИЗАЦИЯ: не шлём команду, если состояние не изменилось.
  // Убирает 90%+ транзакций Modbus в установившемся режиме.
  if ((_knownValid & (1ul << (channel - 1))) && getKnownState(channel) == on) return true;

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
  if (on) _knownMask |=  (1ul << (channel - 1));
  else    _knownMask &= ~(1ul << (channel - 1));
  _knownValid |= (1ul << (channel - 1));
  return true;
}

void IoBoard::allOff() {
  // выключаем выходы текущей (старой) карты и всё, что по нашим данным включено
  for (uint8_t c = 1; c <= OUT_MAX_CHANNEL; c++) {
    bool mapped = false;
    for (uint8_t f = 1; f <= OUT_FUNC_COUNT; f++) if (OUT.ch(f) == c) mapped = true;
    if (mapped || getKnownState(c)) writeChannelRaw(c, false);
  }
  _knownMask = 0; _knownValid = 0;                          // дальше всё отправится заново
}

// v6.9: проверка связи (повторяет известное состояние первого подключённого выхода - на реле не влияет)
bool IoBoard::probe() {
  uint8_t c = OUT.ch(CH_ZONE_1); if (!c) c = 1;
  bool ok = writeChannelRaw(c, getKnownState(c));
  if (ok) _lastOkMs = millis();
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
}
