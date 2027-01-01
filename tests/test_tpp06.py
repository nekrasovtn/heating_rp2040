import ast
import asyncio
import base64
import json
import os
from pathlib import Path
import re
import shutil
from string import Template
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, Mock

import yaml


ROOT = Path(__file__).resolve().parents[1]
SERVER = ROOT / "boilernaya" / "app" / "server.py"
TREE = ast.parse(SERVER.read_text(encoding="utf-8"))
API_KEY = base64.b64encode(bytes(range(32))).decode()
MAC = "02:00:00:00:00:06"


class HAError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code
        self.message = message


def selected_nodes(functions=(), assignments=()):
    result = []
    for node in TREE.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name in functions:
            node = ast.parse(ast.unparse(node)).body[0]
            node.decorator_list.clear()
            result.append(node)
        elif isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id in assignments for t in node.targets):
            result.append(node)
    return result


class Tpp06Tests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.esp_dir = Path(self.tmp.name)
        self.channel = "developer"
        self.versions = AsyncMock(return_value={
            "tpp06": {"version": "0.2.0", "file": "tpp06/panel-base.yaml"},
            "files": [],
        })
        self.download = AsyncMock()
        self.registry = AsyncMock(return_value=[])
        self.info = {
            "maps": {
                "H": {
                    "climate/Z1 Гостиная": "climate.real_zone",
                    "sensor/Z1 Гостиная: мощность нагрева 20": "sensor.real_zone_power",
                    "sensor/Z1 Гостиная: температура воздуха": "sensor.real_zone_air",
                    "climate/Boiler Бойлер": "climate.real_boiler",
                },
                "B": {
                    "kwh_day": "sensor.real_energy",
                    "rub_day": "sensor.real_cost",
                    "problem": "binary_sensor.real_problem",
                    "water_ox_day": "sensor.real_water",
                    "septic_day": "sensor.real_septic",
                },
                "W": {}, "S": {}, "V": {},
            },
            "options": {"zone_names": {"1": "Новая гостиная"}},
            "states": {},
        }
        self.collect = AsyncMock(return_value=self.info)
        self.recovery_panel = SimpleNamespace(
            status=Mock(return_value={"running": False, "recoverable": True}),
            restore=Mock(return_value={"running": False, "phase": "reboot-requested"}),
        )
        self.recovery_args = []

        def recovery_factory(host, mac, journal_dir):
            self.recovery_args.append((host, mac, journal_dir))
            return self.recovery_panel

        scope = {
            "os": os, "re": re, "json": json, "shutil": shutil, "asyncio": asyncio,
            "tpp06_recovery": SimpleNamespace(Recovery=recovery_factory),
            "_tpp06_recovery_lock": asyncio.Lock(),
            "ESP_DIR": str(self.esp_dir),
            "PKG_DIR": str(ROOT / "esphome" / "boilernaya"),
            "PIN_KEYS": (), "ROLE_BOARD": {},
            "HAError": HAError,
            "update_channel": lambda: self.channel,
            "esp_versions": self.versions,
            "download_esp_package": self.download,
            "collect": self.collect,
            "ha": SimpleNamespace(call=self.registry),
            "_gen_pass": lambda: "test-ota-password",
        }
        functions = (
            "parse_wrapper", "role_boards", "esp_wrappers", "_old_value", "read_secrets", "set_secret",
            "add_secrets", "_tpp06_secret_value", "_tpp06_registry_mac", "tpp06_profile_text",
            "tpp06_wrapper_text", "tpp06_prepare", "tpp06_recovery_target", "tpp06_recovery_operation",
        )
        nodes = selected_nodes(functions, ("TPP06_METRIC_MAP",))
        exec(compile(ast.Module(body=nodes, type_ignores=[]), str(SERVER), "exec"), scope)
        self.scope = scope
        self.prepare = scope["tpp06_prepare"]

    def tearDown(self):
        self.tmp.cleanup()

    def write_old_panel(self, text=None):
        path = self.esp_dir / "old-panel.yaml"
        path.write_text(text or """substitutions:
  panel_name: old-panel
  panel_friendly_name: Старая панель
  panel_mac: !secret panel_mac
  panel_ip: !secret panel_ip
packages:
  core: !include panel-base.yaml
  devices: !include profiles/boilernaya.yaml
""", encoding="utf-8")
        return path

    def write_secrets(self, **extra):
        values = {"panel_api_key": API_KEY, "panel_mac": MAC, "panel_ip": "192.0.2.188", **extra}
        (self.esp_dir / "secrets.yaml").write_text(
            "".join(f"{key}: {json.dumps(value, ensure_ascii=False)}\n" for key, value in values.items()), encoding="utf-8")

    def test_wizard_package_resolves_the_downloaded_panel_component(self):
        package = ROOT / "esphome" / "boilernaya"
        manifest = json.loads((package / "versions.json").read_text(encoding="utf-8"))
        text = self.scope["tpp06_wrapper_text"]("test-panel", "Test Panel", "boilernaya/tpp06-runtime/test-panel.yaml")
        wrapper = yaml.load(text, Loader=yaml.BaseLoader)
        core = Path(wrapper["packages"]["core"]).relative_to("boilernaya")
        self.assertIn(core.as_posix(), manifest["files"])
        settings = yaml.load((package / core).read_text(encoding="utf-8"), Loader=yaml.BaseLoader)
        substitutions = {**settings.get("substitutions", {}), **wrapper["substitutions"]}
        component = next(entry for entry in settings["external_components"] if "boiler_panel" in entry["components"])
        component_dir = Path(Template(component["source"]["path"]).substitute(substitutions))
        self.assertTrue(component_dir.is_relative_to("boilernaya"), component_dir)
        module = component_dir.relative_to("boilernaya") / "boiler_panel" / "__init__.py"
        self.assertIn(module.as_posix(), manifest["files"])
        self.assertTrue((package / module).is_file())

    async def test_prepare_preserves_old_identity_without_exposing_secrets(self):
        path = self.write_old_panel()
        self.write_secrets(panel_ota_password="existing-ota")

        result = await self.prepare(path.name, "replacement-name", "Replacement", None)

        self.assertEqual(result, {
            "config": path.name, "device_name": "old-panel", "version": "0.2.0", "board": None, "existing": True,
        })
        self.assertNotIn("api_key", result)
        wrapper = path.read_text(encoding="utf-8")
        self.assertIn("panel_name: old-panel", wrapper)
        self.assertIn("panel_friendly_name: \"Старая панель\"", wrapper)
        self.assertIn("panel_mac: !secret panel_mac", wrapper)
        self.assertIn("panel_ip: !secret panel_ip", wrapper)
        self.assertIn("panel_components: \"boilernaya/tpp06/components\"", wrapper)
        self.assertIn("core: !include boilernaya/tpp06/panel-base.yaml", wrapper)
        self.assertIn("boiler_panel:\n  arm_toolchain: true\n", wrapper)
        self.assertNotIn(API_KEY, wrapper)
        self.assertNotIn(MAC, wrapper)
        self.assertNotIn("192.0.2.188", wrapper)
        self.assertNotIn("wifi", wrapper.lower())
        self.assertEqual(list(self.esp_dir.glob("old-panel.yaml.bak-*")), [next(self.esp_dir.glob("old-panel.yaml.bak-*"))])
        secrets = (self.esp_dir / "secrets.yaml").read_text(encoding="utf-8")
        self.assertIn(API_KEY, secrets)
        self.assertIn("existing-ota", secrets)
        self.assertNotIn("test-ota-password", secrets)
        self.download.assert_awaited_once()

        listed = self.scope["esp_wrappers"](self.versions.return_value)
        self.assertEqual(len(listed), 1)
        public = json.dumps(listed, ensure_ascii=False)
        self.assertNotIn(API_KEY, public)
        self.assertNotIn(MAC, public)
        self.assertNotIn("192.0.2.188", public)

    async def test_prepare_uses_registry_mac_and_inline_api_key(self):
        path = self.write_old_panel("""esphome:
  name: panel-from-registry
  friendly_name: Panel
api:
  encryption:
    key: "%s"
""" % API_KEY)
        self.registry.return_value = [{"id": "device-1", "connections": [["mac", "02-00-00-00-00-06"]]}]

        result = await self.prepare(path.name, None, None, "device-1")

        self.assertEqual(result["device_name"], "panel-from-registry")
        secrets = self.scope["read_secrets"]()
        self.assertEqual(secrets["panel_mac"], MAC)
        self.assertEqual(secrets["panel_api_key"], API_KEY)
        self.assertEqual(secrets["panel_ota_password"], "test-ota-password")
        self.registry.assert_awaited_once_with({"type": "config/device_registry/list"})

    async def test_non_developer_channel_is_rejected_before_changes(self):
        path = self.write_old_panel()
        self.write_secrets()
        before = path.read_text(encoding="utf-8")
        for channel in ("stable", "beta"):
            self.channel = channel
            with self.subTest(channel=channel), self.assertRaises(HAError) as caught:
                await self.prepare(path.name, None, None, None)
            self.assertEqual(caught.exception.code, "channel")
        self.assertEqual(path.read_text(encoding="utf-8"), before)
        self.versions.assert_not_awaited()
        self.download.assert_not_awaited()

    async def test_unsafe_or_foreign_configuration_is_rejected(self):
        path = self.write_old_panel()
        self.write_secrets()
        for config in ("../old-panel.yaml", "secrets.yaml", "missing.yaml", "bad_name.yaml"):
            with self.subTest(config=config), self.assertRaises(HAError) as caught:
                await self.prepare(config, None, None, None)
            self.assertEqual(caught.exception.code, "config")
        path.write_text("packages:\n  boilernaya: !include boilernaya/heating.yaml\n", encoding="utf-8")
        with self.assertRaises(HAError) as caught:
            await self.prepare(path.name, None, None, None)
        self.assertEqual(caught.exception.code, "config")
        self.download.assert_not_awaited()

    async def test_missing_or_invalid_api_key_does_not_create_a_new_identity(self):
        path = self.write_old_panel()
        self.write_secrets(panel_api_key="")
        with self.assertRaises(HAError) as caught:
            await self.prepare(path.name, None, None, None)
        self.assertEqual(caught.exception.code, "identity")
        self.assertFalse(self.scope["read_secrets"]().get("panel_api_key"))
        self.download.assert_not_awaited()

    async def test_profile_uses_real_entities_and_drops_unresolved_defaults(self):
        self.write_old_panel()
        self.write_secrets()
        self.info["maps"]["W"].update({"sensor/Septic today": "sensor.today", "sensor/Septic 24h": "sensor.rolling"})
        await self.prepare("old-panel.yaml", None, None, None)

        profile_path = self.esp_dir / "boilernaya" / "tpp06-runtime" / "old-panel.yaml"
        profile = yaml.safe_load(profile_path.read_text(encoding="utf-8"))["boiler_panel"]
        metrics = {item["key"]: item["entity"] for item in profile["metrics"]}
        self.assertEqual(metrics["energy"], "sensor.real_energy")
        self.assertEqual(metrics["cost"], "sensor.real_cost")
        self.assertEqual(metrics["fault"], "binary_sensor.real_problem")
        self.assertEqual(metrics["water_today"], "sensor.real_water")
        self.assertEqual(metrics["septic"], "sensor.today")
        self.assertNotIn("sensor.rolling", metrics.values())
        self.assertNotIn("outdoor", metrics)
        self.assertNotIn("vent_mode", metrics)
        self.assertNotIn("weather_condition", metrics)
        self.assertEqual([zone["name"] for zone in profile["zones"]], ["Новая гостиная", "Бойлер ГВС"])
        self.assertEqual(profile["zones"][0]["entity"], "climate.real_zone")
        self.assertEqual(profile["zones"][0]["power_entity"], "sensor.real_zone_power")
        self.assertEqual(profile["zones"][0]["floor_entity"], "")
        self.assertEqual(profile["zones"][1]["entity"], "climate.real_boiler")

    def test_profile_prefers_configured_weather_and_uses_available_weather_metrics(self):
        self.info["options"]["weather_entity"] = "weather.selected"
        self.info["states"]["weather.other"] = {}
        self.info["maps"]["B"]["wx_wind_now"] = "sensor.wind_mps"
        profile = yaml.safe_load(self.scope["tpp06_profile_text"](self.info))
        self.assertEqual(profile["substitutions"]["panel_weather_entity"], "weather.selected")
        metrics = {row["key"]: row for row in profile["boiler_panel"]["metrics"]}
        self.assertEqual(metrics["weather_condition"]["entity"], "weather.selected")
        self.assertEqual(metrics["humidity"], {"key": "humidity", "entity": "weather.selected", "attribute": "humidity"})
        self.assertEqual(metrics["wind"]["entity"], "sensor.wind_mps")
        self.info["options"].pop("weather_entity")
        profile = yaml.safe_load(self.scope["tpp06_profile_text"](self.info))
        self.assertEqual(profile["substitutions"]["panel_weather_entity"], "weather.other")

    def test_profile_resolves_panel_notification_feed(self):
        for custom in (False, True):
            entity_id = "sensor.custom_panel_feed" if custom else "sensor.boilernaya_panel_notices"
            if custom:
                self.info["maps"]["B"]["panel_notices"] = entity_id
            profile = yaml.safe_load(self.scope["tpp06_profile_text"](self.info))
            feed = next(row for row in profile["boiler_panel"]["metrics"] if row["key"] == "notices")
            self.assertEqual(feed, {"key": "notices", "entity": entity_id, "attribute": "feed"})

    def test_profile_includes_all_active_thermostats(self):
        self.info["options"]["inactive_zones"] = [1]
        self.info["maps"]["H"]["climate/Z3 Вторая спальня"] = "climate.bedroom"
        self.info["maps"]["H"]["climate/Z6 Гостевой санузел"] = "climate.guest_bath"
        profile = yaml.safe_load(self.scope["tpp06_profile_text"](self.info))
        zones = profile["boiler_panel"]["zones"]
        self.assertEqual([zone["entity"] for zone in zones], ["climate.bedroom", "climate.guest_bath", "climate.real_boiler"])
        self.assertEqual(zones[0]["name"], "Вторая спальня")

    async def test_generated_wrapper_can_be_prepared_again_without_identity_drift(self):
        path = self.write_old_panel()
        self.write_secrets(panel_ota_password="existing-ota")
        await self.prepare(path.name, None, None, None)
        first = path.read_text(encoding="utf-8")
        first_profile = (self.esp_dir / "boilernaya" / "tpp06-runtime" / "old-panel.yaml").read_text(encoding="utf-8")

        result = await self.prepare(path.name, "another-name", "Another name", None)

        self.assertEqual(result["device_name"], "old-panel")
        self.assertEqual(path.read_text(encoding="utf-8"), first)
        self.assertEqual((self.esp_dir / "boilernaya" / "tpp06-runtime" / "old-panel.yaml").read_text(encoding="utf-8"), first_profile)
        self.assertEqual(self.scope["read_secrets"]()["panel_ota_password"], "existing-ota")
        self.assertNotIn("api_key", result)

    def test_recovery_target_accepts_only_prepared_panel_without_exposing_secrets(self):
        path = self.write_old_panel()
        self.write_secrets()
        with self.assertRaises(HAError) as caught:
            self.scope["tpp06_recovery_target"](path.name)
        self.assertEqual(caught.exception.code, "config")

        path.write_text(self.scope["tpp06_wrapper_text"](
            "old-panel", "Старая панель", "boilernaya/tpp06-runtime/old-panel.yaml",
        ), encoding="utf-8")
        result = self.scope["tpp06_recovery_target"](path.name)
        self.assertEqual(result, (path.name, "192.0.2.188", MAC))
        public = json.dumps(result, ensure_ascii=False)
        self.assertNotIn(API_KEY, public)
        self.assertNotIn("test-ota-password", public)

        for config in ("../old-panel.yaml", "secrets.yaml", "missing.yaml", "bad_name.yaml"):
            with self.subTest(config=config), self.assertRaises(HAError) as caught:
                self.scope["tpp06_recovery_target"](config)
            self.assertEqual(caught.exception.code, "config")

    async def test_recovery_operation_is_developer_only_and_requires_confirmation(self):
        path = self.write_old_panel()
        self.write_secrets()
        path.write_text(self.scope["tpp06_wrapper_text"](
            "old-panel", "Старая панель", "boilernaya/tpp06-runtime/old-panel.yaml",
        ), encoding="utf-8")
        operation = self.scope["tpp06_recovery_operation"]

        self.channel = "stable"
        with self.assertRaises(HAError) as caught:
            await operation(path.name, False)
        self.assertEqual(caught.exception.code, "channel")
        self.channel = "developer"

        result = await operation(path.name, False)
        self.assertTrue(result["recoverable"])
        self.assertEqual(result["config"], path.name)
        self.recovery_panel.status.assert_called_once_with()
        self.recovery_panel.restore.assert_not_called()

        with self.assertRaises(HAError) as caught:
            await operation(path.name, True, "ДА")
        self.assertEqual(caught.exception.code, "confirmation")
        self.recovery_panel.restore.assert_not_called()

        result = await operation(path.name, True, "ESPHOME")
        self.assertEqual(result["phase"], "reboot-requested")
        self.recovery_panel.restore.assert_called_once_with()
        self.assertEqual(self.recovery_args, [
            ("192.0.2.188", MAC, "/data/tpp06-recovery"),
            ("192.0.2.188", MAC, "/data/tpp06-recovery"),
        ])
        public = json.dumps(result, ensure_ascii=False)
        self.assertNotIn(API_KEY, public)
        self.assertNotIn(MAC, public)

    async def test_recovery_route_forwards_action_and_rejects_unknown_action(self):
        operation = AsyncMock(return_value={"running": True})
        scope = {
            "tpp06_recovery_operation": operation, "HAError": HAError,
            "tpp06_recovery": SimpleNamespace(RecoveryError=RuntimeError),
            "panel_admin": AsyncMock(return_value="admin-user"),
            "ok": lambda value: value, "fail": lambda message, status=400: {"error": message, "status": status},
            "LOG": Mock(),
        }
        node = selected_nodes(("api_tpp06_recovery",))[0]
        exec(compile(ast.Module(body=[node], type_ignores=[]), str(SERVER), "exec"), scope)
        request = SimpleNamespace(method="POST", json=AsyncMock(return_value={
            "action": "restore", "config": "old-panel.yaml", "confirmation": "ESPHOME",
        }))
        self.assertEqual(await scope["api_tpp06_recovery"](request), {"running": True})
        operation.assert_awaited_once_with("old-panel.yaml", True, "ESPHOME")

        operation.reset_mock()
        request.json.return_value = {"action": "install", "config": "old-panel.yaml"}
        self.assertIn("error", await scope["api_tpp06_recovery"](request))
        operation.assert_not_awaited()

        scope["panel_admin"].return_value = None
        request.json.return_value = {"action": "restore", "config": "old-panel.yaml"}
        denied = await scope["api_tpp06_recovery"](request)
        self.assertEqual(denied["status"], 403)
        operation.assert_not_awaited()

    async def test_prepare_route_forwards_selected_device_id(self):
        prepare = AsyncMock(return_value={"config": "old-panel.yaml"})
        scope = {"esp_prepare": prepare, "ok": lambda value: value, "fail": lambda message: {"error": message}, "HAError": HAError}
        node = selected_nodes(("api_esp_prepare",))[0]
        exec(compile(ast.Module(body=[node], type_ignores=[]), str(SERVER), "exec"), scope)
        request = SimpleNamespace(json=AsyncMock(return_value={
            "role": "tpp06", "config": "old-panel.yaml", "device_id": "device-1",
        }))
        self.assertEqual(await scope["api_esp_prepare"](request), {"config": "old-panel.yaml"})
        self.assertEqual(prepare.await_args.args[-1], "device-1")

    async def test_blank_text_entity_can_be_assigned_on_the_selected_panel(self):
        call = AsyncMock()
        scope = {
            "re": re, "update_channel": lambda: "developer", "ha": SimpleNamespace(call=call),
            "HAError": HAError, "ok": lambda value: value, "fail": lambda message: {"error": message},
        }
        nodes = selected_nodes(("esp_key", "tpp06_entity_ids", "api_tpp06_entities"),
                               ("TPP06_ENTITY_FIELDS", "TPP06_TOGGLE_DOMAINS", "TPP06_SENSOR_DOMAINS"))
        exec(compile(ast.Module(body=nodes, type_ignores=[]), str(SERVER), "exec"), scope)
        row = {"platform": "esphome", "device_id": "panel", "entity_id": "text.renamed",
               "unique_id": "aabbccddeeff-text-old", "original_name": "Центр · сущность 1"}
        ids = scope["tpp06_entity_ids"]([{**row, "device_id": "other", "entity_id": "text.other"}, row], "panel")
        self.assertEqual(ids, {"quick1": "text.renamed"})
        info = {"tpp06_configurable": True, "tpp06_entities": ids, "states": {"text.renamed": {"state": "unknown"}},
                "candidates": {"vent_entities": [{"entity_id": "switch.pump"}]}}
        scope["collect"] = AsyncMock(return_value=info)
        request = SimpleNamespace(json=AsyncMock(return_value={"key": "quick1", "value": "switch.pump"}))
        self.assertEqual(await scope["api_tpp06_entities"](request), "ha:switch.pump")
        self.assertEqual(call.await_args.args[0]["target"], {"entity_id": "text.renamed"})
        info["states"]["text.renamed"]["state"] = "unavailable"
        self.assertIn("error", await scope["api_tpp06_entities"](request))
        self.assertEqual(call.await_count, 1)

        info["tpp06_entities"]["chart1"] = "text.chart"
        info["states"]["text.chart"] = {"state": "unknown"}
        info["candidates"]["tpp06_sensors"] = [{"entity_id": "sensor.air", "name": "Воздух", "unit": "°C"}]
        request.json.return_value = {"key": "chart1", "value": "sensor.air"}
        self.assertEqual(await scope["api_tpp06_entities"](request), "sensor.air|Воздух|°C")
        self.assertEqual(call.await_args.args[0]["target"], {"entity_id": "text.chart"})

        request.json.return_value["name"] = "Котёл | подача"
        self.assertEqual(await scope["api_tpp06_entities"](request), "sensor.air|Котёл подача|°C")
        info["states"]["text.chart"]["state"] = "sensor.air|Котёл подача|°C"
        info["candidates"]["tpp06_sensors"].clear()
        request.json.return_value["name"] = "Котёл"
        self.assertEqual(await scope["api_tpp06_entities"](request), "sensor.air|Котёл|°C")

        request.json.return_value["value"] = ""
        self.assertIn("error", await scope["api_tpp06_entities"](request))
        info["tpp06_builtin_chart_names"] = True
        self.assertEqual(await scope["api_tpp06_entities"](request), "|Котёл|")
        request.json.return_value["name"] = ""
        self.assertEqual(await scope["api_tpp06_entities"](request), "")


if __name__ == "__main__":
    unittest.main()
