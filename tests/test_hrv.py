"""HA telemetry uses coherent snapshots and never writes an actuator."""
import asyncio
from datetime import datetime, timezone
import importlib.util
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

spec = importlib.util.spec_from_file_location("hrv", Path(__file__).parents[1] / "custom_components/boilernaya/hrv.py")
hrv = importlib.util.module_from_spec(spec)
spec.loader.exec_module(hrv)
NOW = 1800000000


def state(val, unit="", age=0):
    return SimpleNamespace(state=str(val), attributes={"unit_of_measurement": unit},
                           last_updated=datetime.fromtimestamp(NOW-age, timezone.utc))


def test_units_ages_and_nonfinite():
    for reading in [None, state("unknown"), state("nan", "°C"), state(7, "°F"),
                    state(10, "°C", 301), state(-80, "°C")]:
        assert hrv.value(reading, "outside", NOW) == 999999
    assert hrv.value(state(-14.6, "°C"), "outside", NOW) == -146
    assert hrv.value(state(150, "м³/ч"), "qs", NOW) == 1500
    assert hrv.value(state("off"), "frost", NOW) == 0


def test_link_and_unavailable_contact():
    opts = {"hrv_permit_entity": "ok", "hrv_contact_entity": "call", "hrv_share": True}
    values = {"ok": state("on"), "mode": state("Водяной с насосом"), "request": state(2)}
    api = AsyncMock()
    hub = SimpleNamespace(opts=opts, state=values.get, vent={"text/R08 Датчики установки": "text.r",
        "select/R01 Преднагрев": "mode", "sensor/R18 Запрос тепла": "request"},
        h={"text/A13 Вентиляция: сигнал": "text.h", "number/A12 Вентиляция: адрес RTU": "addr"}.get,
        num=lambda eid: float(values[eid].state) if eid in values else None,
        hass=SimpleNamespace(services=SimpleNamespace(async_call=api)))
    assert hrv.packet(hub, NOW).split(",")[10] == "999999"
    values["call"] = state("on")
    assert hrv.packet(hub, NOW).split(",")[10] == "10"
    bridge = hrv.RecoveryBridge(hub)
    with patch.object(hrv.time, "time", return_value=NOW):
        asyncio.run(bridge.run())
        assert api.await_count == 2
        assert api.await_args.args == ("text", "set_value", {"entity_id": "text.h", "value": "V1,1800000000,2"})
        values["request"] = state(2, age=25)
        asyncio.run(bridge.run())
        assert api.await_args.args[2]["value"] == "V1,1800000000,0"
        values["addr"] = state(214)
        asyncio.run(bridge.run())
        assert api.await_count == 5 and api.await_args.args[2]["entity_id"] == "text.r"
        values["mode"] = state("Выключено")
        asyncio.run(bridge.run())
        assert api.await_count == 5


def test_real_esp_mailbox(tmp_path):
    """Run the actual V1 parser, expiry and all 39 ESPHome write lambdas."""
    import re
    import subprocess
    from textwrap import dedent
    src = (Path(__file__).parents[1] / "esphome/boilernaya/heating.yaml").read_text()
    parser = src.split("    id: response_vent\n")[1].split("      - lambda: |-\n", 1)[1]
    parser = dedent(parser[:re.search(r"^\S|^ {1,9}\S", parser, re.M).start()])
    reg = src.split("      - address: 0x0702")[1].split("read_lambda: '")[1].split("'")[0]
    writes = []
    for i in range(39):
        part = src.split(f"      - address: 0x{0x720+i:04X}")[1]
        setter = part.split("write_lambda: '")[1].split("'")[0]
        writes.append(f"assert(([&](unsigned x){{{setter}}})({i+1}));")
        writes.append(f"assert(response_data[{i}]=={i+1} && response_ms=={123 if i==38 else 0});")
    test = """
#include <cassert>
#include <cstdint>
#include <string>
#define id(x) x
uint32_t t=123, vent_demand_ms=0, response_ms=0;
uint16_t response_data[39]{}, vent_demand=0;
uint32_t millis(){return t;}
struct Clock {
  int64_t timestamp=1800000000;
  bool is_valid(){return true;}
  Clock now(){return *this;}
} ha_time;
void receive(std::string x){ PARSER }
int state(){ READ }
int main(){
  WRITES
  for(auto s : {"V1,1800000000,4", "V1,1800000050,2","V1,1799999900,2","V1,18000X0000,2","V1,1,1"}){
    receive(s);
    assert(!state());
  }
  t=UINT32_MAX-2000;
  receive("V1,1800000000,2");
  assert(state()==2);
  t=500;
  assert(state()==2);
  t=33000;
  assert(!state());
}
""".replace("PARSER", parser).replace("READ", reg).replace("WRITES", "\n".join(writes))
    subprocess.run(["g++", "-std=c++17", "-x", "c++", "-", "-o", str(tmp_path / "test")],
                   input=test, text=True, check=True)
    subprocess.run([tmp_path / "test"], check=True)
