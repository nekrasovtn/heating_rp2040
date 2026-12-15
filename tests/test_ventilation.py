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
    functions = {"vent_inputs", "wrapper_text", "parse_wrapper", "generate_all"}
    constants = {"VENT_SOURCES", "VENT_KEYS", "PIN_KEYS", "BRINE_TYPE_KEYS",
                 "BRINE_VAL_KEYS", "BRINE_KEYS", "DASHBOARDS"}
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
        self.assertEqual(self.helpers["parse_wrapper"](text)["pins"], pins)
        self.assertIn("entity_id: binary_sensor.phone", text)
        self.assertIn("entity_id: sensor.room", text)
        self.assertNotIn("source_vent_outside", text)
        self.assertEqual(self.helpers["vent_inputs"]({}), "")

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
