#include "BnHydraulics.h"
#include <cassert>
#include <cstdio>
#include <cstring>
using namespace bn_hydro;

static Input good() {
  Input in{};
  in.safe = in.flow = in.pumpReady = in.heatPosition = true;
  in.floorSafe = in.floorIsolated = in.secondaryFlow = in.tankSafe = true;
  in.floorDeciC = 300;
  in.healthy = 127;
  return in;
}

// Replay every 7-bit demand against each topology compiled by HA.
static void replay(Config c) {
  assert(c.valid());
  for (int mask = 0; mask <= 127; ++mask) {
    Router r(c);
    auto in = good();
    in.demand = mask;
    in.open = mask & (c.floor | c.radiators);
    in.ventilation = true;
    const uint32_t t = UINT32_MAX-1;
    auto d = r.step(t,in);
    assert(!d.source && d.ventPending);
    d = r.step(t+2,in);
    assert(!d.source);
    d = r.step(t+c.restartSec,in);
    assert(d.source == (in.open!=0) && d.zones == in.open);
    assert(!d.tankPump && !d.valveToTank);
    assert(d.floorPump == (c.mixed() && (in.open & c.floor)));
    assert(d.heatPump == (c.external && in.open!=0));
    if (in.open) {
      in.demand = 0;
      d = r.step(t+c.restartSec+1,in);
      assert(!d.source && d.phase == Phase::Post && d.zones == in.open);
      d = r.step(t+c.restartSec+c.postSec+1,in);
      assert(d.phase == Phase::Idle && !d.source && !d.heatPump && !d.floorPump);
    }
    Router rejected(c);
    in.demand = mask;
    in.healthy = 0;
    assert(rejected.step(0,in).phase == Phase::Idle);
    assert(!rejected.step(999,in).source);
  }
  Router r(c);
  auto in = good();
  in.demand = in.open = c.radiators | c.floor;
  r.step(0,in);
  assert(r.step(180,in).source);
  in.charge = true;
  auto d = r.step(181,in);
  if (!c.tank()) {
    assert(d.source && d.route == Route::Heat);
    return;
  }
  assert(!d.source && d.phase == Phase::Post && !d.valveToTank && !d.tankPump);
  assert(r.step(270,in).phase == Phase::Post);
  in.open = 0;
  d = r.step(271,in);
  if (c.dhw == Dhw::Valve) {
    assert(d.valveToTank && d.phase == Phase::Align && !d.heatPump);
    in.tankPosition = true;
    assert(r.step(272,in).phase == Phase::Align);  // both switches true
    in.heatPosition = false;
  }
  d = r.step(273,in);
  assert(!d.source && !(d.heatPump && d.tankPump));
  assert(r.step(360,in).phase == Phase::Hold);
  d = r.step(361,in);
  assert(d.source && d.route == Route::Tank && !d.zones && !d.floorPump);
  assert(d.tankPump == (c.dhw == Dhw::Pumps));
  assert(d.valveToTank == (c.dhw == Dhw::Valve));
  Router unsafe = r;
  in.tankSafe = false;
  assert(unsafe.step(362,in).fault == Fault::Tank);
  in.tankSafe = true;
  Router back = r;
  assert(r.step(271+c.prioritySec,in).fault == Fault::Priority);
  in.charge = false;
  assert(back.step(362,in).phase == Phase::Post);
  assert(back.step(451,in).route == Route::Tank);
  in.heatPosition = true;
  in.tankPosition = false;
  in.open = in.demand;
  assert(back.step(452,in).phase == Phase::Prime);
  d = back.step(542,in);
  assert(d.source && d.route == Route::Heat && !d.valveToTank && !d.tankPump);
}

static void failures() {
  Config c{1, 2, 40, true, Dhw::Valve, 90, 180, 1800};
  auto in = good();
  in.demand = 3;
  Router a(c);
  assert(a.step(0,in).phase == Phase::Align);
  assert(a.step(300,in).fault == Fault::Position);
  in.open = 3;
  assert(!a.step(999,in).source);
  Router b(c);
  in.secondaryFlow = false;
  assert(b.step(0,in).floorPump);
  assert(b.step(30,in).fault == Fault::Flow);
  in.secondaryFlow = true;
  Router r(c);
  r.step(0,in);
  assert(r.step(180,in).source);
  for (int i=0; i<8; ++i) {
    auto x = in;
    Router trial = r;
    switch(i) {
      case 0: x.floorDeciC = 400; break;
      case 1: x.floorSafe = false; break;
      case 2: x.pumpReady = false; break;
      case 3: x.flow = false; break;
      case 4: x.open = 1; break;
      case 5: x.safe = false; break;
      case 6: x.heatPosition = false; break;
      case 7: x.secondaryFlow = false; break;
    }
    auto d = trial.step(181,x);
    assert(!d.source && d.phase == Phase::Fault && !d.heatPump && !d.tankPump);
    assert(trial.step(900,in).phase == Phase::Fault);
  }
  in.demand = in.open = 1;
  in.floorIsolated = false;
  Router isolated(c);
  assert(isolated.step(0,in).phase == Phase::Align);
  assert(isolated.step(300,in).fault == Fault::Position);
  Config direct{7,0,0,false,Dhw::None,90,180,0};
  Router overlap(direct);
  in.demand = in.open = 3;
  overlap.step(0,in);
  assert(overlap.step(180,in).source);
  in.demand = in.open = 2;
  assert(overlap.step(181,in).source);
  in.demand = 4;
  assert(overlap.step(182,in).phase == Phase::Post);
  c.floor = 1;
  assert(Router(c).step(0,in).fault == Fault::Config);
}

int main() {
  failures();
  unsigned rad, floor, maxC, external, post, restart, priority, count = 0;
  char dhw[10];
  while (scanf("%u %u %u %u %9s %u %u %u",&rad,&floor,&maxC,&external,dhw,&post,&restart,&priority)==8) {
    assert(!strcmp(dhw,"valve") || !strcmp(dhw,"combi") || !strcmp(dhw,"none") || !strcmp(dhw,"pumps"));
    replay(Config{uint8_t(rad),uint8_t(floor),uint8_t(maxC),bool(external),
      !strcmp(dhw,"valve")?Dhw::Valve:!strcmp(dhw,"pumps")?Dhw::Pumps:
      !strcmp(dhw,"combi")?Dhw::Combi:Dhw::None,uint16_t(post),uint16_t(restart),uint16_t(priority)});
    ++count;
  }
  printf("%u configurations, %u demand combinations\n",count,128*count);
  assert(count);
}
