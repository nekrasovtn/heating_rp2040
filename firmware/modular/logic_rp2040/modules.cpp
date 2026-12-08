#include "modules.h"
#include "config.h"
#include "fw_update.h"

ModuleTable MODULES;
extern uint8_t _FS_start;
extern uint8_t _FS_end;

void ModuleTable::setAddrs(const uint8_t* addrs, uint8_t n) {
  uint8_t m = 0;
  for (uint8_t i = 0; i < n && m < MODTAB_ROWS - 1; i++) {
    if (!addrs[i]) continue;
    bool dup = false;
    for (uint8_t k = 0; k < m; k++) if (_addr[k] == addrs[i]) dup = true;
    if (dup) continue;
    if (_addr[m] != addrs[i]) { _addr[m] = addrs[i]; _type[m] = 0; _ver[m] = 0; _flags[m] = 0; }
    m++;
  }
  for (uint8_t k = m; k < MODTAB_ROWS - 1; k++) _addr[k] = 0;
  _n = m;
  if (_next >= _n) _next = 0;
}

void ModuleTable::poll(ModbusRTUMaster& mb, uint8_t espAddr, bool fwBusy) {
  if (_n && !fwBusy) {                               // во время прошивки шину не нагружаем
    uint8_t i = _next; _next = (_next + 1) % _n;
    uint16_t p[8];
    uint8_t e = mb.readInputRegisters(_addr[i], MOD_REG_PASSPORT, p, 8);
    if (e == 0 && p[0] == MOD_MAGIC) { _type[i] = p[1]; _ver[i] = p[2]; _flags[i] = 1 | ((p[4] & MOD_ERR_SMALL_FS) ? 2 : 0); }
    else if (e == 9) { _type[i] = 0xFF; _ver[i] = 0; _flags[i] = 1; }   // отвечает, но паспорта нет - прошивка примера/чужая
    else { _flags[i] = 0; }                                             // не отвечает - тип и версию помним
  }
  uint16_t t[MODTAB_COUNT] = {0};
  bool smallFs = (uint32_t)(&_FS_end - &_FS_start) < 256UL * 1024UL;
  t[0] = 0; t[1] = 1; t[2] = FW_VERSION_CODE; t[3] = 1 | (smallFs ? 2 : 0);        // сам модуль логики
  for (uint8_t k = 0; k < _n; k++) { t[4 + k * 4] = _addr[k]; t[5 + k * 4] = _type[k]; t[6 + k * 4] = _ver[k]; t[7 + k * 4] = _flags[k]; }
  mb.writeMultipleHoldingRegisters(espAddr, REG_MODTAB_BASE, t, MODTAB_COUNT);
}
