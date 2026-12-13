"""Regression cases for optional ventilation hardware in an existing installation."""
import ast
import asyncio
import json
from pathlib import Path
from unittest import TestCase
from unittest.mock import Mock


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
        self.assertEqual([card["entities"] for card in cards], [["sensor.flow"], ["select.mode"]])

    def test_existing_heating_installation_keeps_original_generator(self):
        maps = {"H": {"sensor/test": "sensor.test"}, "W": {}}
        generator = Mock()
        generator.build.return_value = ({"views": []}, [])
        self.helpers["generator"] = generator
        result = asyncio.run(self.helpers["generate_all"]({"options": {}, "maps": maps}))
        self.assertEqual(set(result), {"heating"})
        generator.build.assert_called_once_with("heating", maps, set(), {})
