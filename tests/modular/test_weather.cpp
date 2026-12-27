// Feed the ESP code generated from heating.yaml into the real HaLink and both
// controllers. Replaces only clocks, ESPHome UI state, RTU transport and sensors.
#include <cassert>
#include <array>
#include "Arduino.h"
#include "LittleFS.h"
#include "ha_link.h"
#include "climate.h"
#include "hw_config.h"

unsigned long g_nowUs = 1000000;
HardwareSerial Serial, Serial2;
Rp2040 rp2040;
FsData g_fs;
LittleFSClass LittleFS;
void g_pumpSlaves() {}

struct Number {
  float state = 0.3f;
  void publish_state(float x) { state = x; }
} wind_coef_number, ha_outdoor_number, forecast_delta_number, wind_now_number, wind_ahead_number;
struct Clock {
  uint32_t timestamp = 0;
  bool is_valid() const { return timestamp != 0; }
  Clock now() const { return *this; }
} ha_time;
std::array<uint32_t, 9> g_fc_frame{};
bool g_clim_valid = true, g_fc_have, g_wind_now_have, g_wind_ahead_have;
float g_fc_delta, g_wind_now, g_wind_ahead, g_ha_outdoor;
uint32_t g_fc_ms, g_wind_now_ms, g_wind_ahead_ms, g_ha_outdoor_ms;
#include "weather_bridge.h"

static bool legacy = false, fault = false;
static uint8_t gateway(uint16_t a, uint16_t* b, uint16_t count) {
  if (a == REG_CSET4_BASE || a >= 0x690) return 1; // keep user settings
  if (fault && a == REG_CSET5_BASE) return 1;
  for (int i = 0; i < count; ++i) {
    assert(!legacy || a+i < 0x55);  // older ESP must never see extended queries
    b[i] = legacy && a+i == REG_CSET_VALID ? 1 : reg(a+i);
  }
  return 0;
}
static HeatingBus bus(Serial);
static HaLink ha(bus);

static void frame(SystemState& s, uint32_t stamp, int h, double delta, int source = 9,
                  unsigned age = 0, unsigned issuedAge = 0, int wind = 30, int ahead = 40) {
  char text[100];
  snprintf(text, sizeof(text), "F1,%d,%d,%u,%u,%u,%u,%d,%d,65506", source, h, stamp-age,
           issuedAge ? stamp-issuedAge : 0, stamp, unsigned(uint16_t(lround(delta*10))), wind, ahead);
  ha_time.timestamp = stamp;
  acceptFrame(text);
  assert(g_fc_frame[4] == stamp && ha.pullClimate2(s));
}

static uint16_t config[4] = {0xA201,1,2,0}, status[39]{};
static bool wiredOk = true;
static void checkResponse() {
  SystemState s{};
  s.espSynced = true;
  HaLink link(bus);
  bus.gateway = [](uint16_t addr, uint16_t* words, uint16_t n) -> uint8_t {
    if (addr == 0x0710) {
      assert(n==2);
      words[0] = wiredOk ? 0xB701 : 0;
      words[1] = 3;
    } else {
      assert(addr==0x0700 && n==4);
      std::copy(config,config+4,words);
    }
    return 0;
  };
  bus.gatewayWrite = [](uint16_t a, uint16_t* b, uint16_t n) -> uint8_t {
    assert(a==0x0720 && n==39);
    std::copy(b,b+n,status);
    return 0;
  };
  auto &r = s.response;
  assert(!r.group && !r.recommended());
  for (int i=0; i<3; ++i) {
    BnRoom &zone = r.room[i];
    zone.quality = 85; zone.active = true;
    zone.lag = 30; zone.cool = zone.heat = 60+120*i;
  }
  assert(r.recommended()==2);
  s.zoneSensorBlocked[0]=true;
  s.zoneFloorLimited[1]=true;
  s.zoneFfPct[2]=30;
  r.weatherDelta[2]=2;
  link.response(s,UINT32_MAX-15000);
  assert(r.group && r.vent==2 && status[36]==2 && status[38]==2);
  assert(status[4]>>8==2 && status[9]>>8==3 && status[14]>>8==8);
  BoilerDemandController demand;
  demand.begin();
  s.heatingEnabled=true; s.valve3wPosition=0;
  demand.update(s,false,500);
  assert(!s.boilerDemandOn); // ventilation alone cannot start the boiler
  demand.update(s,true,10000);
  assert(s.boilerDemandOn && r.starts==1);
  demand.update(s,false,10001);
  assert(!s.boilerDemandOn);
  r.expire(16000);
  assert(!r.vent && r.group);
  r.expire(76000);
  assert(!r.group);
  config[3]=214;
  link.response(s,80000);
  assert(r.vent==3);
  wiredOk=false;
  link.response(s,85000);
  assert(!r.vent); // no fallback to Wi-Fi while a wired link is selected
  r.room[0].observe(25,-3,true,1,90000,false);
  assert(!r.room[0].horizon());
  BnRoom flat;
  for(unsigned i=1;i<=36000;i+=5) flat.observe(21,-5,false,5,i*1000,true);
  assert(!flat.horizon() && !flat.heat && !flat.cool);
  bus.gatewayWrite=nullptr;
  puts("Room identification guards / A1 / RTU / lost request / isolated heat demand OK");
}

static void checkProtocol() {
  SystemState s{};
  s.espSynced = true;
  bus.gateway = gateway;
  ha_time.timestamp = 1800000300;
  acceptFrame(fromHA);
  assert(reg(0x4b) == uint16_t(-60) && reg(0x46) == uint16_t(-120));
  assert(ha.pullClimate2(s));
  assert(s.forecast.horizonMin == 360 && s.forecast.received == 1800000000);
  assert(s.forecast.target == 1800021900 && s.forecast.ageAtSample == 300);
  assert(s.haOutdoorDelta == -6 && s.haWindNowMs == 3 && s.haWindAheadMs == 5);
  auto old = g_fc_frame;
  for (auto v : {"", "F2,1", "F1,9,7,1800000300,0,1800000300,0,0,0,0",
                 "F1,9,2,1800000400,0,1800000300,0,0,0,0",
                 "F1,9,2,1800000300,0,1800000300,201,0,0,0",
                 "F1,9,2,1800000300,0,1800000300,0,601,0,0",
                 "F1,9,2,1800000300,0,1800000300,0,0,0,0,",
                 "F1,4294967296,1,1800000300,0,1800000300,0,0,0,0"}) {
    acceptFrame(v);
    assert(old == g_fc_frame);
  }
  legacy = true;
  assert(ha.pullClimate2(s) && !s.forecast.extended());
  assert(s.forecast.horizonMin == 210 && s.haOutdoorDelta == -6 && s.haWindNowMs == 3);
  legacy = false;
  assert(ha.pullClimate2(s));
  fault = true;
  auto rx = s.haClim2RxMs;
  g_nowUs += 1000000;
  assert(ha.pullClimate2(s) && isnan(s.haOutdoorDelta) && isnan(s.haWindNowMs));
  assert(s.haClim2RxMs == rx);
  fault = false;
  assert(ha.pullClimate2(s));
  g_clim_valid = false;
  g_nowUs += (HA_INPUT_STALE_MS+1)*1000UL;
  ha.pullClimate2(s);
  ha.tick(s, millis());
  assert(isnan(s.haOutdoorDelta) && isnan(s.haWindNowMs));
  g_clim_valid = true;
  ha.pullClimate2(s);
  s.forecast.refresh(s, millis());
  assert(fabs(s.forecast.liveWeight - 0.5f) < 0.01f);
  g_nowUs += 300000000;
  ha.pullClimate2(s);
  assert(isnan(s.haOutdoorDelta) && reg(0x4b) == 0x7fff);
  frame(s, 1800001300, 3, 4, 9, 60, 9000);
  assert(s.forecast.forecastWeight == 0.5f);
  frame(s, 1800001600, 3, 4, 9, 60, 10800);
  assert(isnan(s.haOutdoorDelta) && isnan(s.haWindAheadMs) && s.haWindNowMs == 3);
  acceptFrame("F1,9,3,0,0,1800001600,32767,32767,32767,32767");
  assert(ha.pullClimate2(s) && isnan(s.haWindNowMs) && reg(0x46) == 0x7fff);
  frame(s, 1800001700, 1, 4);
  assert(s.haOutdoorDelta == 4 && s.forecast.liveWeight == 1);
  // A frozen reply cannot renew the time limit. Unknown local time, millis rollover.
  g_nowUs = (uint64_t(UINT32_MAX) - 1000)*1000;
  ha_time.timestamp = 0;
  acceptFrame("F1,9,3,1800001800,0,1800001800,20,0,0,0");
  assert(ha.pullClimate2(s) && s.haOutdoorDelta == 2);
  g_nowUs += 3000000;
  assert(ha.pullClimate2(s) && s.forecast.elapsed(millis()) == 3000);
  g_nowUs += 900000000;
  g_fc_frame[8] = millis();
  assert(ha.pullClimate2(s) && isnan(s.haOutdoorDelta));
  puts("F1 / legacy / corrupt / disabled / link loss / frozen / rollover OK");
}

static void checkLearning() {
  for (int h = 1; h <= 6; ++h) {
    BnForecastLearning learner;
    SystemState s{};
    s.espSynced = true;
    s.outdoorSource = 1;
    g_fc_frame = {};
    g_nowUs = (uint64_t(UINT32_MAX) - 200000)*1000;
    for (int m = 0; m <= h*60+30; m += 5) {
      frame(s, 1800000000 + m*60, h, h);
      s.outdoorTemp = m / 60.f;
      learner.update(s, millis(), true);
      assert(s.fcLearnN == (m < h*60 ? 0 : m < h*60+30 ? 1 : 2));
      g_nowUs += 300000000;
    }
    assert(s.fcTrust > FC_LEARN_PRIOR_TRUST);
    frame(s, 1800030000, h, 5, 10);
    learner.update(s, millis(), true);
    assert(!s.fcLearnN && s.fcTrust == FC_LEARN_PRIOR_TRUST);
    s.outdoorSource = 2;
    s.outdoorTemp += 20;
    learner.update(s, millis(), true);
    g_nowUs += 300000000;
    frame(s, 1800030300, h == 6 ? 1 : h+1, 5, 10);
    learner.update(s, millis(), true);
    assert(s.fcLearnN == 0);
  }
  // Do not match the first controller measurement to an HA observation or
  // a different forecast horizon, even when their temperature offsets are large.
  for (int change = 0; change < 4; ++change) {
    BnForecastLearning learner;
    SystemState s{};
    s.espSynced = true;
    g_fc_frame = {};
    g_nowUs = 1000000;
    for (int minute = 0; minute <= 60; minute += 5) {
      bool changed = minute >= 30;
      s.outdoorSource = change == 0 && changed ? 2 : 1;
      s.outdoorTemp = changed ? 15 : -5;
      frame(s, 1800000000 + minute*60, change == 1 && changed ? 2 : 1,
            1, change == 2 && changed ? 8 : 9);
      learner.update(s, millis(), change != 3 || minute < 60);
      assert(!s.fcLearnN);
      g_nowUs += 300000000;
    }
  }
  // With the horizon matched, a steady -1 C/h trend against +1 C/h predictions
  // must eventually reduce trust to zero. A repeated bus read is not a new sample.
  BnForecastLearning learner;
  SystemState s{};
  s.espSynced = true;
  s.outdoorSource = 1;
  g_fc_frame = {};
  for (int m = 0; m <= 360; m += 5) {
    s.outdoorTemp = -m / 60.f;
    frame(s, 1800000000 + m*60, 1, 1);
    for (int rep = 0; rep < 10; ++rep) learner.update(s, millis(), true);
    g_nowUs += 300000000;
  }
  assert(s.fcLearnN == 11 && s.fcTrust == 0);
  puts("Trust timing for horizons 1..6 h and source changes OK");
}

static void checkTransient() {
  using Event = BnTransient;
  Event e;
  uint32_t t = UINT32_MAX-90000;
  auto minute = [&](float air, float sp=21.f, int look=30) {
    for (int j=0;j<4;++j) e.update(air,sp,15,t+=15000,true,look);
  };
  for (int i=0;i<20;++i) minute(21 + (i%2)*.0625f);
  assert(!e.paused() && !e.lead); // normal quantisation across millis rollover
  minute(21.1875f);
  assert(e.reason==Event::Gain && e.limitI(-.18f) && !e.limitI(.25f));
  ZonePid pid;
  pid.begin(1800);
  pid.setIntegralPct(40,1);
  pid.compute(21.2f,21,5,10,1,0,0,0,.3f,e.limitI(-.2f),21.2f);
  assert(pid.integralPct(1)==40);
  pid.compute(20.8f,21,5,10,1,0,0,0,.3f,e.limitI(.2f),20.8f);
  assert(pid.integralPct(1)>40);
  for(int m=0;m<8;++m) minute(21.375f);
  for(int m=0;m<15;++m) minute(21.375f);
  minute(21.1875f);
  assert(e.reason==Event::Cooling && e.lead>0 && e.lead<=.24f);
  minute(21.25f);
  assert(!e.lead); // trend reversed
  minute(21.125f,21,0);
  assert(!e.lead);
  minute(21,22);
  assert(!e.paused());
  minute(25,22);
  assert(e.reason==Event::Spike && e.limitI(-3));
  minute(20,22);
  assert(e.reason==Event::Drop && !e.limitI(2) && !e.lead);
  for(int i=0;i<32;++i) minute(20,22);
  assert(!e.paused());
  minute(25,22);
  assert(e.paused());
  e.update(25,22,1,t+=31000,true,30);
  assert(!e.paused() && e.count==1);
  e.update(NAN,22,1,t,true,30);
  assert(!e.paused() && !e.count);
  for(int i=0;i<20;++i) minute(21);
  minute(21.25f);
  assert(e.paused());
  for(int i=0;i<70;++i) minute(21.25f);
  assert(!e.paused()); // sustained bias must not hold I forever

  SystemState s{};
  s.heatingEnabled = s.zoneAirSensorOk[0] = true;
  s.climateMode = CLIMATE_MODE_FULL;
  s.zoneEffectiveMode[0] = s.zoneModeRequested[0] = ZONE_MODE_AIR;
  s.zoneEffectiveSetpoint[0] = 21;
  s.valve3wPosition = 0;
  s.climateLookaheadMin = 30;
  s.solarIdx = 0;
  s.currentMinuteOfDay = 60;
  s.outdoorTemp = -8;
  ZoneLearn table{};
  ZoneClimate zone;
  zone.begin(&table,0);
  uint32_t clock=0;
  auto step=[&](float air,int minutes=1) {
    s.zoneControlTemp[0] = s.zoneAirTemp[0] = air;
    ClimateOut out;
    for(int i=0;i<minutes*4;++i)
      out=zone.step(s,0,air,21,15,clock+=15000);
    return out;
  };
  auto &event=s.response.transient[0];
  auto &room=s.response.room[0];
  step(21,100);
  assert(table.nBase[2] && table.nAll[1] && room.weight>0 && !event.paused());
  float weight=room.weight;
  int sun=table.nAll[1], base=table.nBase[2];
  step(21.25f,40);
  assert(event.reason==Event::Gain && !s.response.transient[1].paused());
  assert(room.weight==weight && table.nBase[2]==base && table.nAll[1]==sun);
  uint16_t wire[39]{};
  s.response.encode(s,wire);
  assert((wire[4]>>8)==11);
  auto co=step(21.125f);
  assert(event.reason==Event::Cooling && co.predTemp>=21 && co.predTemp<21.125f);
  s.zoneFloorLimited[0]=true;
  s.response.encode(s,wire);
  assert((wire[4]>>8)==3);
  assert(step(21.125f).predTemp>=21.125f && !event.paused() && !room.active);
  s.zoneFloorLimited[0]=false;
  step(21,75);
  assert(table.nBase[2]>base && room.weight>weight);
  for(int i=0;i<6;++i) {
    step(21,15);
    step(24);
    assert(event.reason==Event::Spike);
    if(i==0)s.dhwBlocked=true;
    if(i==1)s.zoneEffectiveMode[0]=ZONE_MODE_COMBO;
    if(i==2)s.zoneEffectiveMode[0]=ZONE_MODE_FLOOR;
    if(i==3)s.zoneAirSensorOk[0]=false;
    if(i==4)s.climateMode=CLIMATE_MODE_PREDICT;
    if(i==5)s.valve3wPosition=1;
    step(24);
    assert(!event.paused() && !event.lead && !event.count);
    s.dhwBlocked=false;
    s.zoneEffectiveMode[0]=ZONE_MODE_AIR;
    s.zoneAirSensorOk[0]=true;
    s.climateMode=CLIMATE_MODE_FULL;
    s.valve3wPosition=0;
  }
  step(21,15);
  step(23);
  zone.idle(s,0);
  assert(!event.paused() && !event.count && !room.active);
  s.solarIdx=25;
  step(21,15);
  step(21.1875f);
  assert(!event.paused()); // expected gradual heating in sunlight
  step(23);
  assert(event.reason==Event::Spike && event.solarGain(s));
  s.solarActual=1;
  s.haSolarAheadIdx=25;
  s.solarIdx=0;
  assert(event.solarGain(s));
  s.solarActual=2;
  assert(!event.solarGain(s)); // no mixing HA forecast with a local lux sensor
  puts("Transients, PID, recovery, learning, interlocks and response register OK");
}

static void checkFeedForward() {
  SystemState s{};
  s.climateMode = CLIMATE_MODE_FULL;
  s.outdoorTemp = -8;
  s.ffWeightPct = 100;
  ZoneLearn table{};
  ZoneClimate zone;
  zone.begin(&table, 0);
  auto ff = [&](float shift) {
    s.climateTeffShift = shift;
    return zone.step(s, 0, 20, 21, 1, 1000).ffPct;
  };
  table.nBase[3] = table.nBase[1] = CLIMATE_BASE_FULL_N;
  table.base[3] = 45;
  table.base[1] = 65;
  assert(ff(5) == 0); // insufficient calibration at actual temperature
  table.base[2] = 50;
  table.nBase[2] = CLIMATE_BASE_MIN_N;
  float baseline = ff(0);
  assert(ff(5) < baseline && ff(-6) > baseline);
  table.base[3] = 60;
  table.base[1] = 40;
  assert(ff(5) == baseline && ff(-6) == baseline); // inverted table
  table.nBase[3] = 0;
  assert(ff(5) == ff(0));  // compare with the same sparse table
  // A warm steady room during DHW or a floor limit must not teach zero heating.
  unsigned minute = 0;
  auto run = [&] {
    for (unsigned m = 1; m <= 120; ++m)
      zone.step(s, 0, 21, 21, 60.f, ++minute * 60000U);
  };
  s.dhwBlocked = true;
  run();
  assert(table.nBase[2] == CLIMATE_BASE_MIN_N);
  s.dhwBlocked = false;
  s.zoneFloorLimited[0] = true;
  run();
  assert(table.nBase[2] == CLIMATE_BASE_MIN_N);
  s.zoneFloorLimited[0] = false;
  run();
  assert(table.nBase[2] > CLIMATE_BASE_MIN_N);
  puts("Feed-forward sign, confidence, floor limit and DHW learning guards OK");
}

#ifndef MODULAR_SYSTEM
#define MODULAR_SYSTEM 0
#endif
#if !MODULAR_SYSTEM
#include "weather_model.h"
#endif
#ifdef TEST_GAINS
#include "heat_events.h"
#endif
int main() {
#ifdef TEST_GAINS
  bus.gateway = gateway;
  simulateGains(TEST_GAINS == 2);
#else
  checkResponse();
  checkProtocol();
  checkLearning();
  checkFeedForward();
  checkTransient();
#if !MODULAR_SYSTEM
  simulateWeather();
#endif
#endif
}
