"""HA notification delays use the real notifier and a monotonic test clock."""
from pathlib import Path
import runpy
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock

from test_water_alerts import load_notifier


class TemperatureAlerts(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        const = runpy.run_path(str(Path(__file__).parents[1] / "custom_components/boilernaya/const.py"))
        notifier = load_notifier()
        env = notifier._check_temperatures.__globals__
        env.update(time=SimpleNamespace(monotonic=lambda: self.clock),
                   CONF_NOTIFY_FAULTS=const["CONF_NOTIFY_FAULTS"],
                   TEMPERATURE_SLOTS=const["TEMPERATURE_SLOTS"])

        def render(key, **values):
            template = const["NOTIFY_TEXTS"][key]
            return tuple(template[field].format(**values) for field in ("title", "message"))

        self.values = {}
        hub = SimpleNamespace(hass=SimpleNamespace(storage={}), entry=SimpleNamespace(entry_id="test"),
                              opts={"notify_faults": True}, h=lambda key: key,
                              state=lambda key: self.values.get(key), text=render,
                              zone_name=lambda n: "Коридор" if n == 7 else f"Комната {n}",
                              zone_active=lambda n: n != 1)
        self.n = notifier(hub)
        self.n.send = AsyncMock()

    async def tick(self, t, level, slot=8):
        self.clock = t
        self.values[f"text_sensor/SN Диагностика {slot}"] = SimpleNamespace(state=level)
        await self.n._check_temperatures(None)

    async def test_loss_recovery_and_link_gaps(self):
        await self.tick(0, "Нет показаний · сбои 13/32 · подряд 8")
        await self.tick(50, "Нет показаний · сбои 32/32 · подряд 50")
        self.n.send.assert_not_awaited()
        await self.tick(60, "Нет показаний · сбои 32/32 · подряд 60")
        await self.tick(130, "Нет показаний · сбои 32/32 · подряд 120")
        self.n.send.assert_awaited_once()
        title, detail = self.n.send.await_args.args
        self.assertIn("Коридор · пол (SL8)", title)
        self.assertIn("подряд 60", detail)
        await self.tick(140, "Норма")
        await self.tick(150, "unavailable")
        await self.tick(190, "Нет диагностики RP")
        await self.tick(200, "Восстановление")
        await self.tick(210, "Норма · сбои 0/32")
        await self.tick(230, "Норма")
        self.n.send.assert_awaited_once()
        await self.tick(240, "Норма")
        await self.tick(300, "Норма")
        self.assertEqual(self.n.send.await_count, 2)
        self.assertIn("связь восстановлена", self.n.send.await_args.args[0])

    async def test_warning_escalation_and_suppression(self):
        await self.tick(0, "Редкие сбои")
        await self.tick(30, "Последнее значение")
        await self.tick(35, "Нет показаний")
        await self.tick(50, "Восстановление")
        await self.tick(60, "Нестабильно · сбои 6/32")
        await self.tick(120, "Нет показаний")
        await self.tick(150, "Нестабильно · Восстановление · сбои 15/32")
        self.n.send.assert_not_awaited()
        await self.tick(180, "Нестабильно · сбои 10/32")
        self.n.send.assert_awaited_once()
        await self.tick(200, "Нет показаний")
        await self.tick(260, "Нет показаний")
        self.assertEqual(self.n.send.await_count, 2)
        await self.tick(270, "Не назначен")
        await self.tick(280, "Норма")
        await self.tick(330, "Норма")
        self.assertEqual(self.n.send.await_count, 2)

    async def test_inactive_zone_muting_and_per_sensor_timers(self):
        await self.tick(0, "Нет показаний", 0)
        await self.tick(0, "Нет показаний", 10)
        await self.tick(30, "Нет показаний", 11)
        await self.tick(60, "Нет показаний", 0)
        self.n.send.assert_awaited_once()
        self.assertIn("Подача (SL10)", self.n.send.await_args.args[0])
        self.n.hub.opts["notify_faults"] = False
        await self.tick(90, "Нет показаний", 11)
        self.n.send.assert_awaited_once()
        self.assertFalse(self.n._sensor_sent)
