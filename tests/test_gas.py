"""Газ: поправка по счётчику и настройки котла для RP (без Home Assistant - заглушки)."""
import importlib.util, pathlib, sys, types

for name in ("homeassistant", "homeassistant.core", "homeassistant.helpers", "homeassistant.helpers.event",
             "homeassistant.helpers.storage"):
    sys.modules.setdefault(name, types.ModuleType(name))
sys.modules["homeassistant.core"].callback = lambda f: f
sys.modules["homeassistant.helpers.event"].async_track_state_change_event = None
sys.modules["homeassistant.helpers.event"].async_track_time_interval = None
sys.modules["homeassistant.helpers.storage"].Store = object
root = pathlib.Path(__file__).parents[1] / "custom_components/boilernaya"
pkg = types.ModuleType("bn"); pkg.__path__ = [str(root)]; sys.modules["bn"] = pkg
const = importlib.util.spec_from_file_location("bn.const", root / "const.py")
C = importlib.util.module_from_spec(const); sys.modules["bn.const"] = C; const.loader.exec_module(C)
hub = types.ModuleType("bn.hub"); hub.Hub = object; hub.fnum = lambda s: None; sys.modules["bn.hub"] = hub
spec = importlib.util.spec_from_file_location("bn.gas", root / "gas.py")
G = importlib.util.module_from_spec(spec); sys.modules["bn.gas"] = G; spec.loader.exec_module(G)


def test_kwh_per_m3():
    assert abs(G.kwh_per_m3({"gas_kwh_m3": 9.3, "gas_eff": 90.5}) - 8.4165) < 1e-6


def test_calc_k():
    assert G.calc_k([(100, 0), (105, 4)], 10) is None            # мало газа
    assert G.calc_k([(100, 0), (130, 25)], 10) == 1.2
    assert G.calc_k([(100, 0), (200, 10)], 10) == G.K_MAX       # ограничение
    assert G.calc_k([(100, 0)], 10) is None


def test_desired_cfg_m20th():
    o = {**C.DEFAULT_OPTIONS, "boiler_fuel": "gas"}
    assert G.desired_cfg(o, 1.0) == [1, 1, 1, 68, 200, 50, 1000]
    assert G.desired_cfg({**o, "gas_method": "indirect", "gas_load": 40}, 1.1) == [1, 1, 0, 68, 200, 40, 1100]
    # без модуля OpenTherm - только косвенно
    assert G.desired_cfg({**o, "boiler_ctrl": "relay"}, 1.0)[1:3] == [0, 0]
    # электрокотёл: поправка не применяется
    assert G.desired_cfg({**C.DEFAULT_OPTIONS}, 1.3)[0] == 0 and G.desired_cfg({**C.DEFAULT_OPTIONS}, 1.3)[6] == 1000
