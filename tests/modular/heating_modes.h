#pragma once
#include <cassert>
#include "sterilize.h"
#include "energy_meter.h"

// Run against the independent monolithic and modular builds.
static void checkHeatingModes() {
  SystemState st{};
  st.recircMode = RECIRC_MODE_ALWAYS;
  st.boilerMode = BOILER_MODE_NORMAL;
  SystemModeController mode;
  RecircScheduler recirc;
  recirc.begin();
  for (auto system : {SYS_MODE_AWAY, SYS_MODE_VACATION, SYS_MODE_HOME}) {
    st.systemMode = system;
    mode.update(st, millis());
    recirc.update(st, 600, millis());
    assert(st.recircMode == RECIRC_MODE_ALWAYS && st.boilerMode == BOILER_MODE_NORMAL);
    assert(st.pumpRecircOn == (system != SYS_MODE_VACATION));
    assert(st.effectiveBoilerMode() == (system == SYS_MODE_HOME ? BOILER_MODE_NORMAL : BOILER_MODE_ECO));
  }
  st.systemMode = SYS_MODE_VACATION;
  st.espSynced = st.sterCmdValid = true;
  st.sterEnabled = false;
  st.boilerTemp = 50;
  uint32_t now = UINT32_MAX - 90000;
  SterilizationController cycle;
  cycle.begin(st, now);
  cycle.update(st, now);
  ++st.sterForceCtr;
  cycle.update(st, now);
  assert(st.sterilizationActive && st.effectiveBoilerMode() == BOILER_MODE_STERILIZE);
  auto advance = [&](uint32_t ms) { now += ms; cycle.update(st, now); };
  st.boilerTemp = BOILER_STERILIZE_MIN_HOLD_C;
  advance(5000);
  for (int i = 0; i < 719; ++i) advance(5000);
  assert(st.sterHoldMin == 59 && st.sterilizationActive);
  st.boilerTemp -= 0.1f;
  advance(5000);
  assert(st.sterPhase == STERIL_HEATING && !st.sterHoldMin);
  st.boilerTemp += 0.1f;
  advance(1000);
  for (int i = 0; i < 12; ++i) advance(5000);
  assert(st.sterHoldMin == 1 && st.sterilizationActive);
  advance(BnTemperatureSample::maxAgeMs);
  assert(st.sterHoldMin == 0);
  for (int i = 0; i < 720; ++i) advance(5000);
  assert(!st.sterilizationActive && st.sterLastResult == STERIL_RES_OK);
  assert(st.effectiveBoilerMode() == BOILER_MODE_ECO);
  ++st.sterForceCtr;
  advance(1000);
  ++st.sterForceCtr;
  ++st.sterCancelCtr;
  advance(1000);
  assert(!st.sterilizationActive && st.sterLastResult == STERIL_RES_CANCELLED);
  ++st.sterForceCtr;
  advance(1000);
  advance(BOILER_STERILIZE_TIMEOUT_MIN * 60000UL);
  assert(!st.sterilizationActive && st.sterLastResult == STERIL_RES_FAILED);

  EnergyMeter meter;
  meter.begin();
  meter.update(true, 0, 6, 1000);
  meter.update(true, 0, 6, 7000);
  meter.update(true, 2, 6, 8000);
  meter.update(true, 0, NAN, 9000);
  meter.update(true, 1, 6, 70000);
  meter.update(false, 1, 6, 71000);
  assert(fabs(meter.heatingKwh()-0.01f) < 1e-6f && meter.dhwKwh() == 0);
  puts("Vacation settings, continuous DHW hold, cancellation, timeout and energy passed");
}
