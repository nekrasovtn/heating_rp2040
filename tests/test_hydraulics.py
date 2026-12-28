"""Contract tests from the HA wizard to the isolated RP2040 routing model."""
import ast
import asyncio
from copy import deepcopy
import importlib.util
import itertools
from pathlib import Path
import subprocess
from types import SimpleNamespace
from unittest.mock import Mock

import pytest

ROOT = Path(__file__).resolve().parents[1]
COMP = ROOT / "custom_components/boilernaya"
spec = importlib.util.spec_from_file_location("hydraulics", COMP / "hydraulics.py")
hydro = importlib.util.module_from_spec(spec)
spec.loader.exec_module(hydro)

PLAN = dict(v=1, layout="mixed", source="gas", pump="external", control="contact", dhw="valve",
            mixer="three_point", stroke=120, floor=[2, 4], floorMax=40, priority=30,
            post=90, restart=180, coil="separate", link="modbus")


def test_compiler_to_router(tmp_path):
    exe = tmp_path / "hydraulics"
    subprocess.run(["g++", "-std=c++17", "-Wall", "-Wextra", "-Werror", "-O2",
                    "-I", ROOT / "firmware/libraries/BoilernayaSensors/src",
                    ROOT / "tests/modular/test_hydraulics.cpp", "-o", exe], check=True)
    records = []
    for layout, pump, dhw in itertools.product(("radiators", "floor", "mixed"),
                                                ("internal", "external"), hydro.FIELDS["dhw"]):
        if pump == "internal" and dhw == "pumps":
            continue
        plan = dict(PLAN, layout=layout, pump=pump, dhw=dhw, priority=30 if dhw in ("valve", "pumps") else 0)
        if layout != "mixed":
            plan.update(mixer="none", stroke=0, floor=list(range(1, 8)) if layout == "floor" else [],
                        floorMax=40 if layout == "floor" else 0)
        graph = hydro.compile_plan(plan, {})
        assert graph["simulationOnly"]
        m = graph["model"]
        assert m["floor"] | m["radiators"] == 127
        assert m["floor"] & m["radiators"] == 0
        records.append(f"{m['radiators']} {m['floor']} {m['maxC']} {int(m['external'])} {m['dhw']} "
                       f"{m['postSec']} {m['restartSec']} {m['prioritySec']}")
    out = subprocess.check_output([exe], input="\n".join(records), text=True)
    assert out.strip() == "21 configurations, 2688 demand combinations"


@pytest.mark.parametrize("bad", [
    {"v": True}, {"floor": [True]}, {"floor": [2, 2]}, {"floor": [8]}, {"floor": []},
    {"floor": ["3"]}, {"floor": [1, 2, 3, 4, 5, 6, 7]}, {"priority": 0}, {"stroke": 999},
    {"floorMax": 65}, {"floorMax": 38.1}, {"post": -1}, {"restart": False}, {"control": "ot"},
    {"pump": "internal", "dhw": "pumps"}, {"mixer": "none"}, {"coil": "none"}, {"layout": "floor"},
    {"source": "cascade"}, {"output": 7}, {"link": "none"}, {"coil": {}}, {"v": 2},
])
def test_bad_plan(bad):
    with pytest.raises(ValueError):
        hydro.compile_plan(dict(PLAN, **bad), {})


def test_device_change_conflict_and_active_zones():
    opts = {"inactive_zones": ["7"], "modules": {"ot": {"on": True}}, "system": "modular"}
    before = hydro.snapshot("A", opts)
    req = dict(revision=before["revision"], plan=dict(PLAN, control="ot"))
    opts.update(hydro.change("A", opts, req, before))
    current = hydro.snapshot("A", opts)
    assert current["graph"]["model"]["radiators"] == 53
    assert hydro.snapshot("A", dict(opts, inactive_zones=[]))["status"] == "stale"
    assert hydro.snapshot("B", opts)["status"] == "stale"
    assert hydro.snapshot("A", dict(opts, system="classic"))["status"] == "stale"
    assert hydro.snapshot("A", dict(opts, inactive_zones=["2"]))["status"] == "stale"
    with pytest.raises(ValueError):
        hydro.change("A", opts, req, current)
    opts.update(hydro.change("A", opts, dict(revision=current["revision"], plan=None), current))
    assert hydro.snapshot("A", opts)["status"] == "empty"


def test_ws_setup_preview_and_save():
    tree = ast.parse((COMP / "api.py").read_text())
    tree.body = [f for f in tree.body if getattr(f, "name", "") in ("ws_configure", "ws_hydraulics")]
    for f in tree.body:
        assert "websocket_api.require_admin" in map(ast.unparse, f.decorator_list)
        f.decorator_list = []
    entry = SimpleNamespace(entry_id="x", data={"heating_device": "A"}, options={"forecast_auto": False})
    env = dict(hydraulics=hydro, CONF_HEATING_DEVICE="heating_device", _entry=lambda hass: entry,
               HomeAssistant=object)
    exec(compile(tree, "api.py", "exec"), env)
    conn, hass = Mock(), Mock()
    def call(command, **msg):
        conn.reset_mock()
        hass.reset_mock()
        asyncio.run(env[command](hass, conn, dict(id=1, **msg)))
    call("ws_hydraulics", action="preview", change={"plan": PLAN}, setup={"inactive_zones": ["4"]})
    conn.send_error.assert_called_once()
    hass.config_entries.async_update_entry.assert_not_called()
    call("ws_hydraulics", action="preview", change={"plan": PLAN})
    assert conn.send_result.call_args.args[1] == hydro.compile_plan(PLAN, {})
    hass.config_entries.async_update_entry.assert_not_called()
    call("ws_configure", data=entry.data, options={"inactive_zones": ["7"]},
         hydraulic_change={"revision": "initial", "plan": PLAN})
    entry.options = hass.config_entries.async_update_entry.call_args.kwargs["options"]
    assert entry.options["forecast_auto"] is False
    current = hydro.snapshot("A", entry.options)
    old = deepcopy(entry.options)
    call("ws_configure", options={hydro.KEY: None})
    assert hass.config_entries.async_update_entry.call_args.kwargs["options"] == old
    call("ws_hydraulics", action="save", change={"revision": "initial", "plan": PLAN})
    conn.send_error.assert_called_once()
    hass.config_entries.async_update_entry.assert_not_called()
    call("ws_hydraulics", action="save", change={"revision": current["revision"], "plan": dict(PLAN, post=30)})
    updated = hass.config_entries.async_update_entry.call_args.kwargs
    assert set(updated) == {"options"}
    assert updated["options"] == dict(old, hydraulic_project=dict(device="A", context=hydro.context(old), plan=dict(PLAN, post=30)))
    assert entry.options == old
    hass.services.async_call.assert_not_called()
