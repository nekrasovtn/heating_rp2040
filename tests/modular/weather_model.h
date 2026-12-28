// Closed loop, single room. Host clock steps by 5 s; DS18B20 is sampled
// on every step, a fresh F1 calculation arrives every 5 min. Synthetic data.
struct Result {
  double mae = 0, outside = 0, over = 0, under = 0, on = 0, shift = 0;
  unsigned starts = 0;
  int learned = 0, selected = 0, count = 0;
};

static double weather(double h) {
  // Daily cycle plus two cold fronts and a thaw.
  return -5 + 3.5 * sin((h-9)*M_PI/12) - 5*tanh((h-69)/5) +
         7*tanh((h-121)/6) - 4.5*tanh((h-175)/4);
}

static double breeze(double h) {
  return 3 + 1.5*sin(h*0.17) + 4*exp(-pow((h-69)/10, 2));
}

enum Input { Normal, Old, Reversed, Down, NoForecast };
struct House {
  const char* name;
  double capacity, lag;
};

struct NoGains {
  double watts(int, double, double) const { return 0; }
  double target(int) const { return 21; }
  double bias(int) const { return 0; }
  void track(int, double, bool, int, int) {}
};

template<class Profile = NoGains>
static Result simulate(House house, int mode, int horizon, Input input, bool seeded = true, bool automatic = false, bool group = false, Profile* gains = nullptr) {
  g_nowUs = 1000000;
  g_fs.files.clear();
  g_fc_frame = {};
  legacy = input == Old;
  DallasTemperature::samples.clear();
  HW.begin();
  SensorHub hub;
  hub.begin();
  ZoneConfig cfg = ZONES[0];
  cfg.floorSensorIdx = 8; // present in the test board ROM map
  auto set = [&](int slot, double t) {
    auto key = DallasTemperature::address(hub.slotAddress(slot));
    DallasTemperature::samples[key] = round(t*16)/16;
  };
  SystemState s{};
  s.espSynced = s.headsInstalled = s.heatingEnabled = true;
  s.valve3wPosition = 0;
  s.zoneModeRequested[0] = ZONE_MODE_AIR;
  s.zoneEffectiveSetpoint[0] = 21;
  for (int i = 1; i < ZONE_COUNT; ++i) s.zoneModeRequested[i] = ZONE_INACTIVE_BIT;
  ClimateManager climate;
  climate.begin(s, millis());
  s.climateMode = mode;
  s.response.group = group;
  ZoneLearn table{};
  // Same initial steady-state calibration for every warm-start run.
  const int bins[] = {-20,-14,-8,-3,2,7,12,17};
  if (seeded) for (int i = 0; i < CLIMATE_BASE_BINS; ++i) {
    table.base[i] = (21-bins[i]) * 50.f/30.f;
    table.nBase[i] = CLIMATE_BASE_FULL_N;
  }
  ZoneClimate zone;
  zone.begin(&table, millis());
  ZoneController controller;
  controller.begin(cfg);
  BoilerDemandController demand;
  demand.begin();
  Result out;
  double room = 21, power = 1.3;
  constexpr int step = 5, warm = 48*3600, total = warm + 168*3600;
  for (int t = 0; t < total; t += step) {
    double h = t / 3600., outside = weather(h), wind = breeze(h);
    double sun = fmax(0., sin((h-6)*M_PI/12)) * (0.65+0.25*cos(0.06*h));
    bool lost = input == Down && h >= 65 && h < 77;
    s.currentMinuteOfDay = t/60 % 1440;
    s.haSolarIdx = s.haSolarAheadIdx = sun*100;
    if (t % 300 == 0 && !lost) {
      if (automatic) {
        const int chosen = s.response.recommended();
        horizon = chosen ? chosen : 3;
        if (chosen) { ++out.learned; out.selected += chosen; }
        ++out.count;
      }
      double pred = weather(h+horizon)-outside + 0.6*sin(h*0.42);
      if (input == Reversed) pred = -pred;
      frame(s, 1800000000+t, horizon, pred, 9, t%1800, 0,
            lround(10*wind), lround(10*breeze(h+horizon)));
      if (input == NoForecast) s.haOutdoorDelta = s.haWindAheadMs = NAN;
    }
    if (lost && t % 30 == 0) ha.pullClimate2(s); // ESP alive, HA feed interrupted
    if (gains) s.zoneEffectiveSetpoint[0] = gains->target(t-warm);
    set(cfg.airSensorIdx, room + (gains ? gains->bias(t-warm) : 0));
    set(cfg.floorSensorIdx, room + 2.5*power);
    set(OUTDOOR_SENSOR_IDX, outside);
    hub.requestConversion();
    g_nowUs += 800000;
    hub.readAll();
    climate.update(s, hub, millis());
    controller.update(s, hub, 0, step, zone);
    bool prev = s.boilerDemandOn;
    demand.update(s, s.zoneValveOn[0], millis());
    s.boilerDemandApplied = s.boilerDemandOn;
    assert(isfinite(s.zoneControlTemp[0]) && s.outdoorSource == 1);
    assert(s.zoneDutyPct[0] >= 0 && s.zoneDutyPct[0] <= 100 && !s.zoneSensorBlocked[0]);
    assert(fabs(s.climateTeffShift) <= CLIMATE_TEFF_MAX_SHIFT_C);
    if (mode != CLIMATE_MODE_FULL) assert(!s.zoneFfPct[0]);
    if (lost && h >= 65.25) assert(!s.climateTeffShift && isnan(s.haOutdoorDelta));
    if (t >= warm) {
      if (gains) gains->track(t-warm, room, s.boilerDemandOn, s.zoneDutyPct[0], horizon);
      out.mae += fabs(room-s.zoneEffectiveSetpoint[0]);
      out.outside += fabs(room-21) > 0.5;
      out.over += fmax(0., room-21) * step / 3600.;
      out.under += fmax(0., 21-room) * step / 3600.;
      out.on += s.boilerDemandOn * step / 3600.;
      out.starts += !prev && s.boilerDemandOn;
      out.shift += fabs(s.climateTeffShift);
    }
    // UA 50 W/K. Heat capacity in kWh/K, emitter lag in seconds.
    power += ((s.boilerDemandOn ? 3.0 : 0.)-power)*step/house.lag;
    const double loss = 0.050*(room-outside+0.30*(wind-3.0));
    room += (power + 0.85*sun - loss + (gains ? gains->watts(t-warm,room,outside)/1000. : 0.))*step/(3600.*house.capacity);
    g_nowUs += (step*1000-800)*1000;
  }
  out.mae /= (total-warm)/step;
  out.outside *= 100.0/((total-warm)/step);
  out.shift /= (total-warm)/step;
  return out;
}

static void simulateWeather() {
  puts("house,mode,horizon_h,MAE_C,outside_0.5_pct,over_Kh,under_Kh,requests,on_h,mean_abs_shift_C");
  for (House model : {House{"light", 1.5, 1800}, House{"medium", 3, 5400}, House{"heavy", 6, 10800}}) {
    auto report = [&](const char* name, int hours, Result v) {
      printf("%s,%s,%d,%.4f,%.2f,%.2f,%.2f,%u,%.2f,%.3f\n", model.name, name,hours,
             v.mae,v.outside,v.over,v.under,v.starts,v.on,v.shift);
    };
    for (int mode : {CLIMATE_MODE_OFF, CLIMATE_MODE_PREDICT}) {
      Result r = simulate(model, mode, 3, Normal);
      report(mode ? "PREDICT" : "OFF", 3, r);
      auto wrong = simulate(model, mode, 3, Reversed);
      assert(wrong.mae == r.mae && wrong.starts == r.starts);
    }
    report("FULL-legacy210", 3, simulate(model, 2, 3, Old));
    report("FULL-current-only", 3, simulate(model, 2, 3, NoForecast));
    for (int h = 1; h <= 6; ++h) report("FULL", h, simulate(model, 2, h, Normal));
    report("FULL-reversed", 3, simulate(model, 2, 3, Reversed));
    report("FULL-outage", 3, simulate(model, 2, 3, Down));
    report("FULL-cold", 3, simulate(model, 2, 3, Normal, false));
    const auto ref = simulate(model, 2, 3, Normal);
    for (bool grouped : {false,true}) {
      Result r = simulate(model, 2, 3, Normal, true, true, grouped);
      assert(r.learned > r.count/2);
      assert(r.mae <= ref.mae+0.02 && r.outside <= ref.outside+1.0);
      if (grouped) assert(r.starts <= 0.85*ref.starts);
      report(grouped ? "AUTO-group" : "AUTO", 0, r);
      fprintf(stderr,"%s group=%d learned=%d/%d mean horizon=%.2f\n", model.name, grouped, r.learned, r.count, double(r.selected)/std::max(1,r.learned));
    }
    report("AUTO-outage",0,simulate(model,2,3,Down,true,true,true));
    report("AUTO-wrong",0,simulate(model,2,3,Reversed,true,true,true));
    report("AUTO-cold",0,simulate(model,2,3,Normal,false,true,true));
  }
}
