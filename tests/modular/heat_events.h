// Each pulse starts at 18:00 once or on six consecutive days. Day seven is undisturbed.
// Measure physical temperature separately from the value seen by the sensor.
#include <vector>
#include <cstdlib>
#include <string>

struct Event {
  const char* name;
  int duration, heat;
  double local;
  double extraUA = 0, setback = 0;
};
// Local time of day, in minutes. Includes offsets relative to the PWM cycle.
static int eventStart = 18*60;
struct Sample {
  double room;
  bool on;
  int duty, horizon;
};
struct Trace {
  Event event;
  std::vector<Sample> samples;
  int days = 6;
  bool active(int t) const {
    return t >= 0 && t < days*86400 && t%86400 >= eventStart*60 &&
           t%86400 < eventStart*60 + event.duration*60;
  }
  double watts(int t,double room,double outside) const {
    return active(t) ? event.heat-event.extraUA*(room-outside) : 0.;
  }
  double target(int t) const { return active(t) ? 21+event.setback : 21; }
  double bias(int t) const { return active(t) ? event.local : 0.; }
  void track(int t, double room, bool on, int duty, int horizon) {
    assert(t == int(samples.size())*5 && isfinite(room));
    samples.push_back({room, on, duty, horizon});
  }
};

static void simulateGains(bool chart) {
  if (!chart && getenv("BN_START")) eventStart = atoi(getenv("BN_START"));
  assert(eventStart >= 0 && eventStart <= 20*60);
  if (chart) puts("event,minute,room,reference,request,baseline");
  else puts("house,control,event,days,W,minutes,bias_C,MAE_C,peak_C,low_after_C,max_rise_vs_ref_C,max_dip_vs_ref_C,above_21.5_min,on_delta_min,requests_delta,mean_duty_delta_pp,horizon_diff_min,unsettled_12h,worst_settled_min,day7_MAE_C,day7_ref_MAE_C");
  for (House m : {House{"light",1.5,1800},House{"medium",3,5400},House{"heavy",6,10800}}) {
    if (getenv("BN_HOUSE") && std::string(m.name)!=getenv("BN_HOUSE")) continue;
    if (chart && m.capacity != 3) continue;
    for (int mode = 0; mode < 3; ++mode) {
      if (getenv("BN_MODE") && mode!=atoi(getenv("BN_MODE"))) continue;
      if (chart && mode != 1) continue;
      Trace ref{};
      Result base = simulate(m,2,3,Normal,true,mode!=0,mode==2,&ref);
      assert(ref.samples.size() == 7*86400/5);
      for (int days : {1,6}) for (Event event : {Event{"baseline",0,0,0},Event{"family",240,320,0},
                          Event{"guests",180,1000,0},Event{"cooking",90,1800,0},
                          Event{"dinner",90,2600,0},Event{"fireplace",180,3000,0},
                          Event{"heater",15,2000,0},Event{"sensor",10,0,4},
                          Event{"sun_on_probe",60,0,2},Event{"stove_near_probe",90,1800,3},
                          Event{"window",15,0,0,350},Event{"vent",45,0,0,150},
                          Event{"setpoint",120,0,0,0,1.5}}) {
        if (chart && days != 1) continue;
        if (getenv("BN_DAYS") && days!=atoi(getenv("BN_DAYS"))) continue;
        Trace trace{event,{},days};
        Result r = simulate(m,2,3,Normal,true,mode!=0,mode==2,&trace);
        assert(trace.samples.size() == ref.samples.size());
        if (chart) {
          for (int minute=17*60; minute<=31*60; ++minute) {
            Sample x = trace.samples[minute*12], y = ref.samples[minute*12];
            printf("%s,%d,%.5f,%.5f,%d,%d\n",event.name,minute,x.room,y.room,x.on,y.on);
          }
          continue;
        }
        double peak = -100, low = 100, rise = 0, dip = 0, duty = 0;
        double last = 0, lastRef = 0;
        int above = 0, changed = 0, count = 0, unsettled = 0, longest = 0;
        for (size_t i=0; i<trace.samples.size(); ++i) {
          Sample x = trace.samples[i], y = ref.samples[i];
          if (!event.duration) assert(x.room == y.room && x.on == y.on && x.duty == y.duty);
          if (i*5 >= 6*86400) { last += fabs(x.room-21); lastRef += fabs(y.room-21); }
          above += x.room > 21.5;
          changed += x.horizon != y.horizon;
          peak = fmax(peak,x.room);
          rise = fmax(rise,x.room-y.room);
          dip = fmax(dip,y.room-x.room);
          if (trace.active(i*5)) { duty += x.duty-y.duty; ++count; }
        }
        // Require the final uninterrupted interval inside +/-0.2 K of the
        // paired trace to last at least 30 min. Ignore transient crossings
        // during cooling before the post-event undershoot.
        for (int day=0; day<days; ++day) {
          int end = (day*1440+eventStart+event.duration)*12;
          int stable = 0;
          for (int j=0; j<720*12; ++j) {
            Sample x = trace.samples[end+j], y = ref.samples[end+j];
            low = fmin(low,x.room);
            stable = fabs(x.room-y.room) <= .2 ? stable+1 : 0;
          }
          if (stable < 360) ++unsettled;
          else longest = std::max(longest,720-stable/12);
        }
        assert(isfinite(r.mae) && count == days*12*event.duration);
        printf("%s,%s,%s,%d,%d,%d,%.1f,%.4f,%.3f,%.3f,%.3f,%.3f,%.1f,%.1f,%d,%.2f,%.1f,%d,%d,%.4f,%.4f\n",
               m.name,mode==0?"FULL":mode==1?"AUTO":"AUTO-group", event.name,days,
               event.heat,event.duration,event.local,r.mae,peak,low,rise,dip,above/12.,
               60*(r.on-base.on),int(r.starts)-int(base.starts),duty/std::max(count,1),
               changed/12.,unsettled,unsettled==days?-1:longest,last/17280,lastRef/17280);
      }
    }
  }
}
