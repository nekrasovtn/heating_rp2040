"""Regression coverage for retained ESPHome water alerts after Home Assistant restarts."""
from __future__ import annotations

import __future__
import ast
import asyncio
from datetime import datetime, timedelta, timezone
import logging
import runpy
from pathlib import Path
import sys
from types import ModuleType, SimpleNamespace
import unittest
from unittest.mock import patch


PRIMARY = "sensor.oxidizer_alert"
SOFTENER = "sensor.softener_alert"
RETAINED = "13950|Скорость регенерации вне нормы|Поток 5,6 м/ч"


class AlertStore:
    def __init__(self, hass, version, key, *, atomic_writes):
        self.data = hass.storage
        self.key = key

    async def async_load(self):
        return self.data.get(self.key)

    async def async_save(self, payload):
        self.data[self.key] = payload


def track_state_changes(hass, entity_ids, callback):
    hass.callbacks.update(dict.fromkeys(entity_ids, callback))
    return lambda: None


def load_notifier():
    source = Path(__file__).parents[1] / "custom_components/boilernaya/notifier.py"
    tree = ast.parse(source.read_bytes(), filename=str(source))
    names = {"Notifier", "_water_event_parts"}
    definitions = [n for n in tree.body if getattr(n, "name", None) in names]
    const = runpy.run_path(str(source.with_name("const.py")))
    logic = runpy.run_path(str(source.with_name("logic.py")))
    env = {
        **{key: value for key, value in const.items() if key.startswith("CONF_")},
        "parse_water_alert": logic["parse_water_alert"],
        "in_window": logic["in_window"],
        "Store": AlertStore,
        "callback": lambda fn: fn,
        "DOMAIN": "boilernaya",
        "timedelta": timedelta,
        "dt_util": SimpleNamespace(utcnow=lambda: datetime.now(timezone.utc),
                                    now=lambda: datetime(2026, 12, 19, 7, 42, tzinfo=timezone.utc)),
        "_LOGGER": logging.getLogger(__name__),
        "async_track_state_change_event": track_state_changes,
    }
    compile_flags = __future__.annotations.compiler_flag
    exec(compile(ast.Module(body=definitions, type_ignores=[]), str(source), "exec", flags=compile_flags), env)
    return env["Notifier"]


class WaterAlertReconnectTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.storage = {}
        self.sent = []
        self.notifier_type = load_notifier()

    async def test_recent_panel_notifications_without_external_receivers(self):
        hass = SimpleNamespace(storage={})
        notifier = self.notifier_type(SimpleNamespace(hass=hass, entry=SimpleNamespace(entry_id="test"), opts={}))
        pushed = []
        notifier.panel_updates.append(lambda: pushed.append(tuple(notifier.panel_notices)))
        for i in range(6):
            await notifier.send(f"Тревога {i}", "Подробности")
        await notifier.send("Тревога 5", "Повтор")
        self.assertEqual(len(pushed), 6)
        self.assertEqual(pushed[-1], tuple(f"07:42 · Тревога {i}" for i in range(5, 0, -1)))

    async def start(self):
        tasks = []
        callbacks = {}
        hass = SimpleNamespace(states={}, storage=self.storage, callbacks=callbacks,
                               async_create_task=lambda coro: tasks.append(asyncio.create_task(coro)))
        hub = SimpleNamespace(
            hass=hass, entry=SimpleNamespace(entry_id="test"), has_heating=False,
            has_water=True, soft=True, unsubs=[], services={},
            w=lambda key: PRIMARY if key == "alert" else None,
            ws=lambda key: SOFTENER if key == "alert" else None,
            opts={"notify_water": True}, text=lambda key, **values: (key, values),
        )
        notifier = self.notifier_type(hub)

        async def send(title, message, *, event):
            self.assertEqual(event, title)
            self.sent.append((title, message))

        notifier.send = send
        await notifier.async_load_water_data()
        notifier.start()

        async def notify(entity_id, value, old_state="unavailable"):
            callbacks[entity_id](SimpleNamespace(data={
                "entity_id": entity_id,
                "old_state": SimpleNamespace(state=old_state),
                "new_state": SimpleNamespace(state=value),
            }))
            await asyncio.gather(*tasks)
            tasks.clear()

        return notify, hub

    async def test_retained_alert_is_ignored_after_restart(self):
        notify, _ = await self.start()
        await notify(SOFTENER, RETAINED)
        await notify(PRIMARY, "1|Порог септика|Текст")
        self.assertEqual(len(self.sent), 2)

        notify, hub = await self.start()
        await notify(SOFTENER, RETAINED)
        await notify(PRIMARY, "1|Порог септика|Текст")
        self.assertEqual(len(self.sent), 2)
        self.assertEqual(hub.services["_water_titles"], ["Порог септика"])

        await notify(SOFTENER, "13950|Скорость регенерации вне нормы|Поток 5,8 м/ч")
        await notify(PRIMARY, "2|Порог септика|Текст")
        self.assertEqual(len(self.sent), 4)

    async def test_existing_install_recovers_last_valid_alert_from_history(self):
        self.storage["boilernaya.test.water_titles"] = {"titles": ["Порог септика"]}
        recorder = ModuleType("homeassistant.components.recorder")
        recorder.history = SimpleNamespace(state_changes_during_period=lambda *args: {
            SOFTENER: [SimpleNamespace(state=RETAINED), SimpleNamespace(state="unavailable")]
        })

        async def executor(func, *args):
            return func(*args)

        recorder.get_instance = lambda hass: SimpleNamespace(async_add_executor_job=executor)
        with patch.dict(sys.modules, {"homeassistant.components.recorder": recorder}):
            notify, _ = await self.start()
        await notify(SOFTENER, RETAINED)
        self.assertEqual(self.sent, [])
        self.assertEqual(self.storage["boilernaya.test.water_titles"]["last_events"][SOFTENER], RETAINED)


if __name__ == "__main__":
    unittest.main()
