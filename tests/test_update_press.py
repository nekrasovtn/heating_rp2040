import ast
import asyncio
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, Mock


SERVER = Path(__file__).resolve().parents[1] / "boilernaya" / "app" / "server.py"


class PressTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        tree = ast.parse(SERVER.read_text(encoding="utf-8"))
        handler = next(node for node in tree.body if isinstance(node, ast.AsyncFunctionDef) and node.name == "api_press")
        handler.decorator_list.clear()

        self.call_ha = AsyncMock()
        self.state = AsyncMock()
        self.clock = Mock(return_value=0)
        self.tasks = []

        def start_job(operation, entity_id):
            self.job_entity = entity_id
            task = asyncio.create_task(operation(lambda *_: None))
            self.tasks.append(task)
            return "job-id", task

        scope = {
            "asyncio": SimpleNamespace(sleep=AsyncMock(), wait_for=asyncio.wait_for,
                                       get_running_loop=lambda: SimpleNamespace(time=self.clock)),
            "aiohttp": SimpleNamespace(ClientError=OSError),
            "ha": SimpleNamespace(call=self.call_ha, rest=self.state),
            "start_component_job": start_job,
            "ok": lambda payload=None: payload,
            "fail": self.fail,
            "HAError": RuntimeError,
        }
        exec(compile(ast.Module(body=[handler], type_ignores=[]), str(SERVER), "exec"), scope)
        self.api_press = scope["api_press"]

    async def test_firmware_install_uses_supported_service_payload(self):
        self.state.side_effect = [
            {"state": "on", "attributes": {"latest_version": "7.3.3", "installed_version": "7.3.1"}},
            {"state": "on", "attributes": {"installed_version": "7.3.1", "in_progress": True}},
            {"state": "unavailable", "attributes": {"installed_version": "7.3.3"}},
            {"state": "off", "attributes": {"installed_version": "7.3.3"}},
        ]
        entity_id = "update.rp2040_firmware"
        request = SimpleNamespace(json=AsyncMock(return_value={"entity_id": entity_id}))

        self.assertEqual(await self.api_press(request), {"job": "job-id"})
        self.assertEqual(self.job_entity, entity_id)
        self.assertEqual(await self.tasks[0], {"version": "7.3.3"})
        self.assertEqual(self.state.await_count, 4)
        self.call_ha.assert_awaited_once_with({
            "type": "call_service",
            "domain": "update",
            "service": "install",
            "target": {"entity_id": entity_id},
        }, timeout=7200)

    async def test_old_version_after_install_is_not_success(self):
        self.state.return_value = {"state": "on", "attributes": {"latest_version": "7.3.1", "installed_version": "7.3.3"}}
        self.clock.side_effect = [0, 0, 1, 181]
        request = SimpleNamespace(json=AsyncMock(return_value={"entity_id": "update.rp2040_firmware"}))
        await self.api_press(request)
        with self.assertRaisesRegex(ValueError, "не подтвердил"):
            await self.tasks[0]

    async def test_regular_button_still_calls_press(self):
        entity_id = "button.boilernaya_test"
        request = SimpleNamespace(json=AsyncMock(return_value={"entity_id": entity_id}))

        await self.api_press(request)
        self.assertFalse(self.tasks)
        self.call_ha.assert_awaited_once_with({
            "type": "call_service",
            "domain": "button",
            "service": "press",
            "target": {"entity_id": entity_id},
        }, timeout=30)
