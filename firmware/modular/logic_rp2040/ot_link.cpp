#include "ot_link.h"
#include "config.h"

bool OtLink::update(bool want, unsigned long nowMs) {
  if (!_sent || want != _sentVal || nowMs - _lastSendMs >= 10000UL) {
    if (_mb.writeSingleCoil(OPENTHERM_ADDR, 0, want) == 0) { _sent = true; _sentVal = want; _fails = 0; _ok = true; }
    else {
      _sent = false;  // A lost reply leaves the permission at the module unknown.
      if (++_fails >= 3) { _ok = false; _fails = 3; }
    }
    _lastSendMs = nowMs;
  }
  if (nowMs - _lastReadMs >= 5000UL) {
    _lastReadMs = nowMs;
    uint16_t t = 0, sp = 0; bool di[1] = {false};
    bool ok = _mb.readInputRegisters(OPENTHERM_ADDR, 0, &t, 1) == 0;
    if (ok) { _temp = (int16_t)t; _ok = true; }
    // Ответ на запись разрешения не подтверждает наличие пламени.
    _flameValid = _mb.readDiscreteInputs(OPENTHERM_ADDR, 0, di, 1) == 0;
    _flame = _flameValid && di[0];
    if (_mb.readHoldingRegisters(OPENTHERM_ADDR, 0, &sp, 1) == 0) _set = (int16_t)sp;
  }
  return _sent && _sentVal == want;
}
