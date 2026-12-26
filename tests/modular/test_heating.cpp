// Exercise the monolithic firmware with the Dallas bus and flash in memory.
#include <cassert>
#include "Arduino.h"
#include "LittleFS.h"
#include "control.h"
#include "diagnostic_window.h"
#include "heating_modes.h"
#include "climate.h"
#include "hw_config.h"
#include "sterilize.h"

unsigned long g_nowUs = 1000000;
HardwareSerial Serial, Serial2;
Rp2040 rp2040;
FsData g_fs;
LittleFSClass LittleFS;
void g_pumpSlaves() {}

int main() {
  BnTemperatureSample wrap;
  wrap.accept(20, 1, UINT32_MAX-900, UINT32_MAX-100);
  assert(wrap.temperature(10) == 20);
  wrap.accept(20, 1, 2000, 2000);
  assert(wrap.state(5100) == SampleState::Expired);
  wrap.accept(20, 2, 5100, 5100);
  assert(wrap.state(5100) == SampleState::Recovering);
  wrap.accept(20, 2, 5200, 5200);
  assert(isnan(wrap.temperature(5200)));
  wrap.accept(20, 3, 6000, 6000);
  assert(wrap.temperature(6000) == 20);
  checkDiagnosticWindow();
  checkHeatingModes();
  HW.begin();
  SensorHub hub;
  hub.begin();
  auto put = [&](int slot, float t) {
    DallasTemperature::samples[DallasTemperature::address(hub.slotAddress(slot))] = t;
  };
  SystemState st{};
  st.heatingEnabled = true;
  st.boilerSetpoint = 55;
  st.boilerHysteresis = 3;
  st.valve3wPosition = 1;
  st.diagnosticsEnabled = false;
  BoilerController tank;
  BoilerDemandController demand;
  tank.begin();
  demand.begin();
  auto measure = [&]() {
    hub.requestConversion();
    g_nowUs += 800000;
    hub.readAll();
  };
  auto tick = [&]() {
    measure();
    tank.update(st, hub, 0.1f);
    demand.update(st, false, millis());
  };
  put(BOILER_SENSOR_IDX, 46);
  tick();
  assert(st.boilerHeating && st.boilerDemandOn);
  put(BOILER_SENSOR_IDX, DEVICE_DISCONNECTED_C);
  g_nowUs += 100000;
  tick();
  assert(isnan(st.boilerTemp) && !st.boilerHeating && !st.boilerPriority && !st.boilerDemandOn);
  assert(st.faultBits & FAULT_BIT_BOILER_SENSOR);
  put(BOILER_SENSOR_IDX, 46);
  tick();
  assert(!st.boilerHeating);  // respect minimum off time after a fault
  g_nowUs += 181000000;
  tick();
  assert(!st.boilerHeating && hub.sampleState(BOILER_SENSOR_IDX) == SampleState::Recovering);
  hub.readAll();  // second read of the same conversion
  assert(!hub.isSensorOk(BOILER_SENSOR_IDX));
  tick();
  assert(st.boilerHeating && st.boilerDemandOn);
  assert(!(st.faultBits & FAULT_BIT_BOILER_SENSOR));
  put(BOILER_SENSOR_IDX, NAN);
  tick();
  assert(!st.boilerHeating && !hub.isSensorOk(BOILER_SENSOR_IDX));

  ZoneConfig cfg = ZONES[0];
  cfg.airSensorIdx = 0;
  cfg.floorSensorIdx = 8;  // second assigned factory slot
  ZoneController zone;
  ZoneClimate climate;
  ZoneLearn learn{};
  climate.begin(&learn, millis());
  zone.begin(cfg);
  st.zoneModeRequested[0] = ZONE_MODE_AIR;
  st.zoneEffectiveSetpoint[0] = 23;
  st.zoneFollowDutyPct = 100;
  auto update = [&]() {
    measure();
    zone.update(st, hub, 0, 1.0f, climate);
  };
  put(0, 15);
  put(8, 34);
  update();
  update();
  assert(st.zoneFloorLimited[0] && !st.zoneValveOn[0]);
  put(8, DEVICE_DISCONNECTED_C);
  update();
  assert(st.zoneSensorBlocked[0] && !st.zoneValveOn[0] && st.zoneDutyPct[0] == 0);
  put(0, DEVICE_DISCONNECTED_C);
  update();
  assert(st.zoneSensorBlocked[0] && !st.zoneValveOn[0] && isnan(st.zoneControlTemp[0]));
  put(0, 19);
  put(8, 26);
  update();
  assert(st.zoneSensorBlocked[0]);
  update();
  assert(!st.zoneSensorBlocked[0] && !st.zoneFloorLimited[0] && st.zoneControlTemp[0] == 19);
  st.heatingEnabled = false;
  put(0, 20);
  update();
  assert(st.zoneControlTemp[0] == 20 && !st.zoneValveOn[0]);
  st.heatingEnabled = true;
  hub.requestConversion();
  g_nowUs += 6000000;
  hub.readAll();
  assert(hub.sampleState(0) == SampleState::Expired && isnan(hub.getTemp(0)));
  assert(hub.sampleState(-1) == SampleState::Unassigned);
  cfg.airSensorIdx = 2;
  cfg.floorSensorIdx = 1;
  zone.begin(cfg);
  update();
  assert(!st.zoneSensorBlocked[0] && st.zoneDutyPct[0] == 100);
  ClimateManager weather;
  weather.begin(st, millis());
  auto outdoor = [&](float t) {
    put(OUTDOOR_SENSOR_IDX, t);
    measure();
    weather.update(st, hub, millis());
  };
  outdoor(5);
  outdoor(5);
  assert(st.outdoorSource == 1 && st.outdoorTemp == 5);
  outdoor(20);
  for (int i = 0; i < 100; ++i) {
    g_nowUs += 1000;
    weather.update(st, hub, millis());
  }
  assert(st.outdoorTemp == 5);
  for (int i = 0; i < 4; ++i) outdoor(20);
  assert(st.outdoorTemp == 5);
  outdoor(20);
  assert(st.outdoorTemp > 5 && st.outdoorTemp < 20);
  st.haOutdoorTemp = -3;
  g_nowUs += (OUTDOOR_SENSOR_LOST_MS + 1) * 1000UL;
  weather.update(st, hub, millis());
  assert(st.outdoorSource == 2 && st.outdoorTemp == -3);
  puts("Weather: distinct measurements, jump filter and HA fallback passed");
  puts("Monoblock: tank cutoff, restart delay, floor limits and unassigned slots passed");
}
