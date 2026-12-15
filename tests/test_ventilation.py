"""Regression cases for optional ventilation hardware in an existing installation."""
import ast
import asyncio
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from unittest import TestCase
from unittest.mock import AsyncMock, Mock


ROOT = Path(__file__).resolve().parents[1]
SERVER = ROOT / "boilernaya/app/server.py"


def load_server_helpers():
    tree = ast.parse(SERVER.read_text(encoding="utf-8"))
    functions = {"vent_inputs", "wrapper_text", "parse_wrapper", "generate_all",
                 "validate_vent_sources", "build_vent_groups", "_vent_label"}
    constants = {"VENT_PROXY_ENTITIES", "VENT_SOURCE_OPTIONS", "VENT_SOURCE_UNITS",
                 "VENT_KEYS", "PIN_KEYS", "BRINE_TYPE_KEYS", "BRINE_VAL_KEYS",
                 "BRINE_KEYS", "DASHBOARDS"}
    tree.body = [
        node for node in tree.body
        if getattr(node, "name", None) in functions or (
            isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Name)
            and node.targets[0].id in constants
        )
    ]
    namespace = {"json": json}
    exec(compile(tree, str(SERVER), "exec"), namespace)
    return namespace


class VentilationTests(TestCase):
    def setUp(self):
        self.helpers = load_server_helpers()
        self.versions = json.loads((ROOT / "esphome/boilernaya/versions.json").read_text(encoding="utf-8"))

    def test_flow_sensor_uses_explicit_method_dispatch(self):
        config = (ROOT / "esphome/boilernaya/ventilation.yaml").read_text(encoding="utf-8")
        self.assertIn('"V18 Метод расчёта расхода"', config)
        self.assertIn('"Не выбран"', config)
        for method in ("По расходомеру HA", "По скорости и сечению",
                       "По производительности вентилятора"):
            self.assertIn(f'"{method}"', config)
        self.assertIn("ventilation::airflow_for_method(", config)
        self.assertIn("id(vent_flow_method).current_option()", config)

    def test_optional_inputs_survive_wrapper_rebuild(self):
        pins = {"vent_activity": "binary_sensor.phone", "vent_inside": "sensor.room",
                "vent_pin": "GPIO16", "vent_inverted": "true"}
        text = self.helpers["wrapper_text"]("ventilation", self.versions, "vent", "Vent",
                                            "esp32s3_n16r8", None, pins)
        self.assertEqual(self.helpers["parse_wrapper"](text)["pins"],
                         {"vent_pin": "GPIO16", "vent_inverted": "true"})
        self.assertIn("entity_id: binary_sensor.boilernaya_ventilation_activity", text)
        self.assertIn("entity_id: sensor.boilernaya_ventilation_indoor_temperature", text)
        self.assertNotIn("binary_sensor.phone", text)
        self.assertNotIn("sensor.room", text)
        self.assertIn("source_vent_outside", self.helpers["vent_inputs"]({}))

    def test_runtime_source_selection_accepts_only_matching_ha_candidates(self):
        candidates = {
            "vent_activity": [{"entity_id": "binary_sensor.fan_request"}],
            "temperature": [{"entity_id": "sensor.room", "unit": "°C"},
                            {"entity_id": "sensor.room_f", "unit": "°F"}],
            "wind": [{"entity_id": "sensor.duct_speed", "unit": "m/s"}],
            "vent_flow": [{"entity_id": "sensor.airflow", "unit": "m³/h"}],
        }
        selected = self.helpers["validate_vent_sources"]({
            "vent_activity_entity": "binary_sensor.fan_request",
            "vent_inside_entity": "sensor.room",
            "vent_speed_entity": "sensor.duct_speed",
        }, candidates)
        self.assertEqual(selected, {
            "vent_activity_entity": "binary_sensor.fan_request",
            "vent_inside_entity": "sensor.room",
            "vent_speed_entity": "sensor.duct_speed",
        })
        with self.assertRaises(ValueError):
            self.helpers["validate_vent_sources"](
                {"vent_inside_entity": "sensor.room_f"}, candidates)
        with self.assertRaises(ValueError):
            self.helpers["validate_vent_sources"](
                {"vent_activity_entity": "sensor.airflow"}, candidates)

    def test_application_groups_flow_method_separately_from_mode(self):
        groups = self.helpers["build_vent_groups"]({
            "select/V02 Режим вентиляции": "select.mode",
            "select/V18 Метод расчёта расхода": "select.method",
            "number/V03 Свободное сечение воздуховода": "number.area",
            "number/V06 Объём помещений": "number.volume",
        })
        self.assertEqual([group["title"] for group in groups],
                         ["Режим работы", "Метод расчёта расхода", "Параметры вентиляции"])
        self.assertEqual(groups[0]["items"][0]["entity_id"], "select.mode")
        self.assertEqual(groups[1]["items"][0]["entity_id"], "select.method")

    def test_manual_temperature_inputs_are_removed_from_firmware(self):
        config = (ROOT / "esphome/boilernaya/ventilation.yaml").read_text(encoding="utf-8")
        self.assertNotIn("V15", config)
        self.assertNotIn("V16", config)
        self.assertNotIn("V17", config)
        self.assertIn("ventilation::heating_loss_w(id(vent_design_flow).state,", config)
        self.assertIn("id(vent_inside), id(vent_outside)", config)

    def test_time_controls_and_derived_loss_graph_math(self):
        node = shutil.which("node")
        if not node:
            self.skipTest("Node.js not available")
        def run_node(code):
            # Windows .CMD-обёртки могут обрезать многострочный аргумент -e.
            return subprocess.run([node, "-e", " ".join(code.splitlines())],
                                  check=True, capture_output=True, text=True)

        html = (ROOT / "boilernaya/app/static/index.html").read_text(encoding="utf-8")
        time_start = html.index("function ventClockValue(")
        time_end = html.index("const VENT_CONTROL_HINTS", time_start)
        time_code = html[time_start:time_end]
        result = run_node(time_code + """
              console.log(JSON.stringify([
                ventClockValue(485), ventClockToMinutes("08:05"),
                ventClockToMinutes("24:00")
              ]));
            """)
        self.assertEqual(json.loads(result.stdout), ["08:05", 485, None])

        panel = (ROOT / "frontend/panel/45-panel.js").read_text(encoding="utf-8")
        math_start = panel.index("function ventilationAverageSeries(")
        math_end = panel.index("\nclass BoilernayaPanel", math_start)
        math_code = panel[math_start:math_end]
        result = run_node(math_code + """
              const step = 15 * 60 * 1000, now = Math.floor(Date.now() / step) * step;
              const average = ventilationAverageSeries([
                [now - 3 * step, 10], [now - 2 * step, 20],
                [now - step, 30], [now, 40]
              ]);
              const share = ventilationShareSeries([[now, 200]], [[now - 1000, 1000], [now, 0]]);
              console.log(JSON.stringify({average: average[average.length - 1][1], share}));
            """)
        values = json.loads(result.stdout)
        self.assertEqual(values["average"], 25)
        self.assertEqual(values["share"][-1][1], 20)
        self.assertTrue(all(point[1] >= 0 for point in values["share"]))

    def test_dashboard_can_be_installed_alone(self):
        maps = {"H": {}, "W": {}, "V": {"sensor/V12": "sensor.flow", "select/V01": "select.mode"}}
        result = asyncio.run(self.helpers["generate_all"]({"options": {}, "maps": maps}))
        self.assertEqual(set(result), {"ventilation"})
        cards = result["ventilation"]["views"][0]["cards"]
        self.assertEqual(cards, [{"type": "custom:boilernaya-ventilation-panel"}])

    def test_existing_heating_installation_keeps_original_generator(self):
        maps = {"H": {"sensor/test": "sensor.test"}, "W": {}}
        generator = Mock()
        generator.build.return_value = ({"views": []}, [])
        self.helpers["generator"] = generator
        result = asyncio.run(self.helpers["generate_all"]({"options": {}, "maps": maps}))
        self.assertEqual(set(result), {"heating"})
        generator.build.assert_called_once_with("heating", maps, set(), {})

    def test_sidebar_registers_late_discovered_device_once(self):
        path = ROOT / "custom_components/boilernaya/panel.py"
        tree = ast.parse(path.read_text(encoding="utf-8"))
        names = {"ventilation_device", "ensure_ventilation_panel", "_register_panel"}
        tree.body = [node for node in tree.body if getattr(node, "name", "") in names]
        register = AsyncMock()
        ns = dict(asyncio=asyncio, _KEY="panels", PANELS={"ventilation": ("boilernaya-vent", "Вентиляция", "mdi:fan")},
                  URL_BASE="/boilernaya_ui", PANEL_JS="panel.js", _js_version=lambda: "v1",
                  load_ui=AsyncMock(return_value={}), panel_custom=Mock(async_register_panel=register),
                  find_device_with=Mock(return_value="found-vent"))
        exec(compile(tree, str(path), "exec"), ns)
        hass = Mock(data={"panels": {"static": True, "panels": set()}})
        device = ns["ventilation_device"](hass, Mock(data={}))
        self.assertEqual(device, "found-vent")
        self.assertEqual(ns["ventilation_device"](hass, Mock(data={"ventilation_device": "selected"})), "selected")
        async def open_twice():
            await asyncio.gather(*(ns["ensure_ventilation_panel"](hass, device) for _ in range(2)))
        asyncio.run(open_twice())
        register.assert_awaited_once()
        self.assertEqual(register.await_args.kwargs["frontend_url_path"], "boilernaya-vent")
        self.assertEqual(register.await_args.kwargs["sidebar_title"], "Вентиляция")

    def test_hub_discovers_ventilation_for_entry_without_device_id(self):
        import importlib.util
        import sys
        import types
        from types import SimpleNamespace

        names = ("homeassistant", "homeassistant.config_entries", "homeassistant.core",
                 "homeassistant.helpers", "homeassistant.helpers.device_registry",
                 "homeassistant.helpers.entity_registry")
        for name in names:
            sys.modules.setdefault(name, types.ModuleType(name))
        sys.modules["homeassistant.config_entries"].ConfigEntry = object
        sys.modules["homeassistant.core"].HomeAssistant = object
        sys.modules["homeassistant.core"].State = object
        helpers = sys.modules["homeassistant.helpers"]
        helpers.device_registry = sys.modules["homeassistant.helpers.device_registry"]
        helpers.entity_registry = sys.modules["homeassistant.helpers.entity_registry"]

        component = ROOT / "custom_components/boilernaya"
        pkg = types.ModuleType("bn_vent_hub")
        pkg.__path__ = [str(component)]
        sys.modules["bn_vent_hub"] = pkg

        def load(name, path):
            spec = importlib.util.spec_from_file_location(name, path)
            module = importlib.util.module_from_spec(spec)
            sys.modules[name] = module
            spec.loader.exec_module(module)
            return module

        load("bn_vent_hub.const", component / "const.py")
        hub_module = load("bn_vent_hub.hub", component / "hub.py")
        entity = SimpleNamespace(
            platform="esphome", device_id="vent-auto",
            unique_id="AA/0/binary_sensor/V11 Запрос вентиляции",
            entity_id="binary_sensor.ventilation_request",
        )
        registry = SimpleNamespace(entities={entity.entity_id: entity})
        helpers.entity_registry.async_get = lambda _hass: registry
        helpers.entity_registry.async_entries_for_device = (
            lambda _registry, device_id, include_disabled_entities=False:
            [item for item in registry.entities.values() if item.device_id == device_id]
        )

        entry = SimpleNamespace(data={}, options={}, entry_id="entry")
        hub = hub_module.Hub(SimpleNamespace(), entry)
        hub.refresh_maps()

        self.assertEqual(hub.vent, {
            "binary_sensor/V11 Запрос вентиляции": "binary_sensor.ventilation_request",
        })
        self.assertTrue(hub.has_ventilation)

    def test_airflow_math_helpers_and_method_selection(self):
        compiler = shutil.which("g++") or shutil.which("c++")
        if not compiler:
            self.skipTest("C++ compiler not available")
        with tempfile.TemporaryDirectory() as temp_dir:
            binary = Path(temp_dir) / ("ventilation_math.exe" if os.name == "nt" else "ventilation_math")
            subprocess.run(
                [compiler, "-std=c++17", "-Wall", "-Wextra", "-Werror",
                 str(ROOT / "tests/ventilation_math.cpp"), "-o", str(binary)],
                check=True, capture_output=True, text=True,
            )
            subprocess.run([str(binary)], check=True, capture_output=True, text=True)
