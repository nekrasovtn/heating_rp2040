// Exercise the monolithic firmware with the Dallas bus and flash in memory.
#include <cassert>
#include "Arduino.h"
#include "LittleFS.h"
#include "control.h"
#include "ha_link.h"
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

static void checkSensorHealth();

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
  checkSensorHealth();
  puts("Weather: distinct measurements, jump filter and HA fallback passed");
  puts("Monoblock: tank cutoff, restart delay, floor limits and unassigned slots passed");
}

static void checkSensorHealth() {
  using Bus = DallasTemperature;
  SensorHub hub;
  hub.begin();
  const auto floor = Bus::address(hub.slotAddress(8));
  const auto other = Bus::address(hub.slotAddress(0));
  Bus::reads.clear();
  Bus::samples[other] = 18;
  Bus::samples[floor] = 25.5f;
  SystemState st{};
  st.heatingEnabled = true;
  st.zoneModeRequested[6] = ZONE_MODE_FLOOR;
  st.zoneEffectiveSetpoint[6] = 29;
  ZoneController zone;
  ZoneClimate climate;
  ZoneLearn learn{};
  climate.begin(&learn, millis());
  zone.begin(ZONES[6]);
  auto update = [&]() {
    hub.requestConversion();
    g_nowUs += 800000;
    hub.readAll();
    zone.update(st, hub, 6, 0.8f, climate);
  };

  assert(hub.health(8) == SensorHealth::Waiting && isnan(hub.displayTemp(8)));
  assert(hub.health(7) == SensorHealth::Unassigned && isnan(hub.displayTemp(-1)));
  update();
  assert(hub.health(8) == SensorHealth::Good && Bus::reads[floor] == 1);
  Bus::next[floor] = DEVICE_DISCONNECTED_C;
  Bus::samples[floor] = 32;  // the retry must trip the limiter, even at exactly 32°C
  update();
  assert(hub.getTemp(8) == 32 && st.zoneFloorLimited[6] && !st.zoneValveOn[6]);
  assert(hub.health(8) == SensorHealth::Occasional && hub.stats(8).retriesOk == 1);
  assert(Bus::reads[floor] == 3 && Bus::reads[other] == 2 && !hub.stats(0).recentErrors());
  Bus::next[floor] = 85;  // a valid hot reading may not be retried away
  Bus::samples[floor] = 25.5f;
  update();
  assert(hub.getTemp(8) == 85 && st.zoneFloorLimited[6] && Bus::reads[floor] == 4);
  for (float problem : {NAN, -56.0f, 126.0f}) {
    Bus::next[floor] = problem;
    update();
    assert(hub.getTemp(8) == 25.5f && !st.zoneSensorBlocked[6]);
  }
  assert(hub.health(8) == SensorHealth::Unstable && hub.stats(8).recentErrors() == 4);
  for (int i = 0; i < 32; ++i) update();
  assert(hub.health(8) == SensorHealth::Good && hub.stats(8).retriesOk == 4);

  const auto goodAt = g_nowUs - 800000;
  Bus::samples[floor] = DEVICE_DISCONNECTED_C;
  const auto reads = Bus::reads[floor];
  update();
  assert(Bus::reads[floor] == reads + 2 && hub.stats(8).failed == 1);
  assert(hub.health(8) == SensorHealth::Held && hub.displayTemp(8) == 25.5f);
  assert(isnan(hub.getTemp(8)) && isnan(st.zoneFloorTemp[6]) && isnan(st.zoneControlTemp[6]));
  assert(st.zoneSensorBlocked[6] && !st.zoneValveOn[6] && !st.zoneDutyPct[6]);

  HeatingBus bus(Serial2);
  HaLink link(bus);
  static std::vector<uint16_t> status, health;
  static unsigned probes = 0;
  static bool supported = false;
  bus.gateway = [](uint16_t reg, uint16_t* data, uint16_t n) -> uint8_t {
    assert(reg == 0x0750 && n == 1);
    ++probes;
    *data = supported ? 0xD501 : 0;
    return 0;
  };
  bus.gatewayWrite = [](uint16_t reg, uint16_t* data, uint16_t n) -> uint8_t {
    assert((reg == 0x0100 && n == REG_STAT_COUNT) || (reg == 0x0760 && n == 108));
    (reg == 0x0100 ? status : health).assign(data, data + n);
    return 0;
  };
  assert(link.pushStatus(st, hub));
  assert(status[7 + 6] == 255 && status[0x19 + 6] == TEMP_NAN_CODE && !(status[0x21] & 0x4000));
  link.pushSensorHealth(hub, 100);
  link.pushSensorHealth(hub, 60099);
  assert(health.empty() && probes == 1 && link.isLinkHealthy());
  supported = true;
  link.pushSensorHealth(hub, 60100);
  assert(probes == 2 && health.size() == 108);
  const auto q = &health[6 * 8];
  assert(q[0] == ((5 << 12) | (32 << 6) | 1) && q[1] == 1);
  assert(q[2] == 0 && q[3] == 4 && q[4] == 0 && q[5] == 1 && !health[6 * 7]);

  // A single valid conversion is not enough to recover or extend the hold.
  Bus::samples[floor] = 26;
  Bus::next[floor] = NAN;
  update();
  hub.readAll();
  assert(hub.health(8) == SensorHealth::Recovering && st.zoneSensorBlocked[6]);
  assert(hub.displayTemp(8) == 25.5f && !hub.stats(8).consecutive);
  Bus::samples[floor] = NAN;
  update();
  update();
  assert(hub.stats(8).consecutive == 2 && hub.stats(8).failed == 3);
  g_nowUs = goodAt + 5999000;
  assert(hub.displayTemp(8) == 25.5f);
  g_nowUs += 1000;
  assert(isnan(hub.displayTemp(8)) && hub.health(8) == SensorHealth::Failed);
  assert(link.pushStatus(st, hub) && status[7 + 6] == TEMP_NAN_CODE);
  Bus::samples[floor] = 26;
  update();
  assert(st.zoneSensorBlocked[6] && isnan(hub.displayTemp(8)));
  update();
  assert(!st.zoneSensorBlocked[6] && hub.displayTemp(8) == 26 && hub.getTemp(8) == 26);

  g_nowUs = (uint64_t(UINT32_MAX) - 1800) * 1000;
  update();
  update();
  Bus::samples[floor] = NAN;
  update();
  assert(hub.health(8) == SensorHealth::Held);
  g_nowUs += 4400000;
  assert(hub.health(8) == SensorHealth::Failed && isnan(hub.displayTemp(8)));

  // Changing ROM, moving it and clearing a slot must never transfer history.
  DeviceAddress replacement{0x28,1,2,3,4,5,6,0};  // shim CRC = 0
  hub.handleCommand(1, 1, 8, replacement, millis());
  assert(hub.handleCommand(2, 1, 8, replacement, millis()) == SENSCMD_ASSIGNED);
  assert(hub.health(8) == SensorHealth::Waiting && !hub.stats(8).failed && !hub.stats(8).retriesOk);
  Bus::samples[Bus::address(replacement)] = 19;
  update();
  assert(hub.displayTemp(8) == 19);
  g_nowUs += 1000000;
  assert(hub.handleCommand(3, 1, 7, replacement, millis()) == SENSCMD_ASSIGNED);
  assert(hub.health(8) == SensorHealth::Unassigned && isnan(hub.displayTemp(8)) && !hub.stats(8).window);
  assert(hub.health(7) == SensorHealth::Waiting && isnan(hub.displayTemp(7)));
  update();
  g_nowUs += 1000000;
  assert(hub.handleCommand(4, 2, 7, replacement, millis()) == SENSCMD_CLEARED);
  assert(isnan(hub.displayTemp(7)) && !hub.stats(7).window);
  puts("Monoblock: retry, hot retry, held display, strict safety, Modbus, rollover and reassignment passed");
}
