#pragma once
#include <stdint.h>

// V1 planning model for the host bench. Not connected to GPIO, Modbus or boiler
// commands. Adapter must supply fresh independent proofs, never relay setpoints.
namespace bn_hydro {
enum class Dhw : uint8_t { None, Combi, Valve, Pumps };
enum class Route : uint8_t { Idle, Heat, Tank };
enum class Phase : uint8_t { Idle, Align, Prime, Hold, Run, Post, Fault };
enum class Fault : uint8_t { None, Config, Safety, Position, Flow, Floor, Tank, Priority };

struct Config {
  uint8_t radiators, floor, maxC;
  bool external;
  Dhw dhw;
  uint16_t postSec, restartSec, prioritySec;
  bool tank() const { return dhw == Dhw::Valve || dhw == Dhw::Pumps; }
  bool mixed() const { return floor && radiators; }
  bool valid() const {
    return (radiators || floor) && (radiators | floor) < 128 && !(radiators & floor)
        && (floor ? maxC >= 25 && maxC <= 50 : !maxC)
        && (dhw == Dhw::None || dhw == Dhw::Combi || tank())
        && (dhw != Dhw::Pumps || external) && postSec <= 900 && restartSec <= 3600
        && (tank() ? prioritySec >= 60 && prioritySec <= 7200 : !prioritySec);
  }
};

struct Input {
  uint8_t demand = 0, healthy = 0, open = 0;
  bool safe = false;           // independent guards, fresh telemetry and source available
  bool heatPosition = false, tankPosition = false;
  bool charge = false, tankSafe = false;
  bool flow = false, pumpReady = false, secondaryFlow = false;
  bool floorSafe = false, floorIsolated = false;
  int16_t floorDeciC = 0;
  bool ventilation = false;   // observation only, no proven water circuit yet
};

struct Decision {
  Phase phase = Phase::Idle;
  Route route = Route::Idle;
  Fault fault = Fault::None;
  uint8_t zones = 0;
  bool source = false, heatPump = false, tankPump = false, floorPump = false;
  bool valveToTank = false, ventPending = false;
};

class Router {
 public:
  explicit Router(const Config& config) : c(config) {}
  // Monotonic seconds, called at least once per second. Restart only after
  // service inspection on a latched fault. All elapsed times tolerate wrap.
  Decision step(uint32_t now, const Input& in) {
    if (!started) { stopped = now; started = true; }
    d.ventPending = in.ventilation;
    if (d.phase == Phase::Fault) return d;
    if (!c.valid()) return fail(Fault::Config);
    if (!in.safe) return fail(Fault::Safety);
    const uint8_t zones = in.demand & in.healthy & (c.floor | c.radiators);
    const Route target = c.tank() && in.charge ? Route::Tank : zones ? Route::Heat : Route::Idle;
    if (d.phase == Phase::Post && now - stopped >= c.postSec) idle();
    // Closing one zone in a proven group must not cycle the source if another
    // remains open. A different pump set or an unproven path requires run-on.
    if (d.route == Route::Heat && target == Route::Heat && d.phase == Phase::Run
        && (d.zones & zones & in.open) && (zones & in.open) == zones
        && bool(d.zones & c.floor) == bool(zones & c.floor)
        && bool(d.zones & c.radiators) == bool(zones & c.radiators)) {
      d.zones = zones;
    }
    if (d.phase != Phase::Idle && d.phase != Phase::Post &&
        (d.route != target || (target == Route::Heat && d.zones != zones))) {
      // Hold the OLD flow path through pump run-on; no hot changeover.
      if (d.source) {
        stopped = now;
        d.source = false;
        if (c.postSec) d.phase = Phase::Post;
        else idle();
      } else idle();
    }
    if (d.phase == Phase::Idle) {
      if (target == Route::Idle) return d;
      d.phase = Phase::Align;
      d.route = target;
      d.zones = target == Route::Heat ? zones : 0;
      d.valveToTank = c.dhw == Dhw::Valve && target == Route::Tank;
      since = now;
    }
    const bool tank = d.route == Route::Tank;
    const bool floor = d.zones & c.floor;
    if (tank && !in.tankSafe) return fail(Fault::Tank);
    if (tank && d.phase != Phase::Post && now - since >= c.prioritySec)
      return fail(Fault::Priority);
    if (floor && (!in.floorSafe || in.floorDeciC < 0 || in.floorDeciC >= c.maxC*10))
      return fail(Fault::Floor);
    const bool position = c.dhw != Dhw::Valve ||
        (in.tankPosition == tank && in.heatPosition != tank);
    const bool aligned = position && (!c.floor || floor || in.floorIsolated)
        && (in.open & d.zones) == d.zones;
    if (!aligned) {
      if (d.phase != Phase::Align || now - since >= 300) return fail(Fault::Position);
      return d;
    }
    if (d.phase == Phase::Align) {
      d.heatPump = c.external && !(tank && c.dhw == Dhw::Pumps);
      d.tankPump = tank && c.dhw == Dhw::Pumps;
      d.floorPump = c.mixed() && floor;
      d.phase = Phase::Prime;
      pumpAt = now;
      proving = false;
    }
    const bool ready = in.flow && in.pumpReady && (!d.floorPump || in.secondaryFlow);
    if (!ready) {
      if (d.phase != Phase::Prime || now - pumpAt >= 30) return fail(Fault::Flow);
      proving = false;
      return d;
    }
    if (d.phase == Phase::Post) return d;
    if (!proving) { proofAt = now; proving = true; }
    if (now - proofAt < 2) return d;
    d.source = now - stopped >= c.restartSec;
    d.phase = d.source ? Phase::Run : Phase::Hold;
    return d;
  }
 private:
  const Config c;
  Decision d;
  bool started = false, proving = false;
  uint32_t since = 0, pumpAt = 0, proofAt = 0, stopped = 0;
  void idle() {
    const bool vent = d.ventPending;
    d = Decision{};
    d.ventPending = vent;
  }
  Decision fail(Fault reason) {
    idle();
    d.phase = Phase::Fault;
    d.fault = reason;
    return d;
  }
};
}  // namespace bn_hydro
