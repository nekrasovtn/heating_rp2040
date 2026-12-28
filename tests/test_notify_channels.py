"""Test actual dispatch decisions with local HA service doubles only."""
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock

from test_water_alerts import load_notifier


class NotificationChannels(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.opts = {
            "notify_targets": ["mobile_app_one", "notify.mobile_app_two"],
            "alice_speaker": "media_player.test", "alice_from": "07:00", "alice_to": "22:00",
            "notify_persistent": True,
        }
        self.calls = AsyncMock()
        hass = SimpleNamespace(storage={}, services=SimpleNamespace(async_call=self.calls),
                               states={"media_player.test": object()})
        hub = SimpleNamespace(hass=hass, entry=SimpleNamespace(entry_id="test"), opts=self.opts,
                              services={}, text=lambda key, **kw: ("Свой заголовок", "Свой текст"))
        self.notifier = load_notifier()(hub)

    def deliveries(self):
        result = [call.args[:2] for call in self.calls.await_args_list]
        self.calls.reset_mock()
        return result

    async def test_old_settings_and_all_channel_combinations(self):
        phones = [("notify", "mobile_app_one"), ("notify", "mobile_app_two")]
        panel = [("persistent_notification", "create")]
        speaker = [("media_player", "play_media")]
        await self.notifier.send_event("test")
        self.assertEqual(self.deliveries(), phones + panel + speaker)
        for a, p in ((False, True), (True, False), (False, False), (True, True)):
            self.opts.update(alice_voice=a, notify_phones=p)
            await self.notifier.send_event("temperature_fault")
            self.assertEqual(self.deliveries(), (phones if p else []) + panel + (speaker if a else []))
        self.assertEqual(self.opts["notify_targets"], ["mobile_app_one", "notify.mobile_app_two"])
        self.assertEqual(self.notifier.panel_notices, ["07:42 · Свой заголовок"])

    async def test_temperature_and_recovery_with_identical_custom_titles(self):
        self.opts.update(notify_persistent=False, alice_voice_muted=["temperature_fault"],
                         notify_phones_muted=["temperature_ok"])
        await self.notifier.send_event("temperature_fault")
        self.assertEqual(self.deliveries(), [("notify", "mobile_app_one"), ("notify", "mobile_app_two")])
        await self.notifier.send_event("temperature_ok")
        self.assertEqual(self.deliveries(), [("media_player", "play_media")])
        await self.notifier.send_event("fault")
        self.assertEqual(len(self.deliveries()), 3)
        self.opts.update(notify_phones=False, alice_voice=False)
        await self.notifier.send_event("fault")
        self.assertEqual(self.deliveries(), [])
        self.opts.update(notify_phones=True, alice_voice=True)
        await self.notifier.send_event("temperature_ok")
        self.assertEqual(self.deliveries(), [("media_player", "play_media")])

    async def test_quiet_hours_and_app_updates(self):
        self.opts.update(alice_from="08:00", notify_persistent=False)
        await self.notifier.send_event("house_cold")
        self.assertEqual([domain for domain, _ in self.deliveries()], ["notify", "notify"])
        self.opts.update(alice_from="22:00", alice_to="08:00")
        await self.notifier.send_event("no_hot_water")
        self.assertEqual(self.deliveries()[-1], ("media_player", "play_media"))
        await self.notifier.send("Версия", "Обновление", speak=False, event="app_update")
        self.assertEqual([domain for domain, _ in self.deliveries()], ["notify", "notify"])
        self.opts["notify_phones_muted"] = ["app_update"]
        await self.notifier.send("Версия", "Обновление", speak=False, event="app_update")
        self.assertFalse(self.deliveries())

    async def test_water_alert_and_recipients_are_independent(self):
        self.opts.update(notify_persistent=False, notify_phones_muted=["water_salt_low"])
        await self.notifier._finish_water_event("Мало соли", "Осталось ≈15 %", True)
        self.assertEqual(self.deliveries(), [("media_player", "play_media")])
        await self.notifier._finish_water_event("КРИТИЧЕСКИ мало соли", "Осталось ≈8 %", True)
        self.assertEqual(len(self.deliveries()), 3)
        await self.notifier._finish_water_event("Мало соли", "Осталось ≈15 %", False)
        self.assertFalse(self.deliveries())

    async def test_unavailable_recipient_and_ha_do_not_silence_speaker(self):
        self.calls.side_effect = [RuntimeError(), None, RuntimeError(), None]
        with self.assertLogs("test_water_alerts", level="WARNING"):
            await self.notifier.send_event("test")
        self.assertEqual(self.deliveries()[-1], ("media_player", "play_media"))
