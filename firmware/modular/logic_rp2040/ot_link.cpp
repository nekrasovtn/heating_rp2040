#include "ot_link.h"
#include "config.h"

void OtLink::update(const SystemState& st, unsigned long nowMs) {
  bool want = st.boilerDemandOn;
  if (!_sent || want != _sentVal || nowMs - _lastSendMs >= 10000UL) {
    if (_mb.writeSingleCoil(OPENTHERM_ADDR, 0, want) == 0) { _sent = true; _sentVal = want; _fails = 0; _ok = true; }
    else if (++_fails >= 3) { _ok = false; _fails = 3; }
    _lastSendMs = nowMs;
  }
  if (nowMs - _lastReadMs >= 5000UL) {
    _lastReadMs = nowMs;
    uint16_t t = 0, sp = 0; bool di[1] = {false};
    bool ok = _mb.readInputRegisters(OPENTHERM_ADDR, 0, &t, 1) == 0;
    if (ok) { _temp = (int16_t)t; _ok = true; }
    if (_mb.readDiscreteInputs(OPENTHERM_ADDR, 0, di, 1) == 0) _flame = di[0];
    if (_mb.readHoldingRegisters(OPENTHERM_ADDR, 0, &sp, 1) == 0) _set = (int16_t)sp;
  }
}
