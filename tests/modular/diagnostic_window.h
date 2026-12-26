#pragma once
#include <cassert>

// Both controller variants should start a new window when the input changes.
static void checkDiagnosticWindow() {
  SystemState st{};
  st.diagnosticsEnabled = true;
  st.zoneValveOn[0] = true;
  st.zoneAirTemp[0] = 21;
  st.zoneEffectiveMode[0] = ZONE_MODE_FLOOR;
  st.zoneControlTemp[0] = 30;
  const unsigned long window = ZONE_FAULT_CHECK_WINDOW_SEC * 1000UL;
  Diagnostics diag;
  diag.begin();
  diag.update(st, 0);
  st.zoneEffectiveMode[0] = ZONE_MODE_COMBO;
  st.zoneControlTemp[0] = 24;
  diag.update(st, window);
  assert(!(st.faultBits & FAULT_BIT_ZONE_BASE));
  st.zoneControlTemp[0] -= ZONE_FAULT_DROP_C + 1;
  diag.update(st, window * 2);
  assert(st.faultBits & FAULT_BIT_ZONE_BASE);
  st.zoneEffectiveMode[0] = ZONE_MODE_AIR;
  diag.update(st, window * 2 + 1);
  assert(!(st.faultBits & FAULT_BIT_ZONE_BASE));
}
