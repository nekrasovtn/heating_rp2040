// Exercise the monolithic firmware with the Dallas bus and flash in memory.
#include <cassert>
#include "Arduino.h"
#include "LittleFS.h"
#include "control.h"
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
  auto tick = [&]() {
    hub.readAll();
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
    hub.readAll();
    zone.update(st, hub, 0, 1.0f, climate);
  };
  put(0, 15);
  put(8, 34);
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
  assert(!st.zoneSensorBlocked[0] && !st.zoneFloorLimited[0] && st.zoneControlTemp[0] == 19);
  cfg.airSensorIdx = 2;
  cfg.floorSensorIdx = 1;
  zone.begin(cfg);
  update();
  assert(!st.zoneSensorBlocked[0] && st.zoneDutyPct[0] == 100);
  puts("Monoblock: tank cutoff, restart delay, floor limits and unassigned slots passed");
}
