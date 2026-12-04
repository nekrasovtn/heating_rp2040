"""Бойлерная: отопление (RP2040 + ESP32) и водоочистка (Runxin + ESP32) в одной интеграции.

Вся логика регулирования живёт в контроллерах: RP2040 греет дом и без HA, «мозг»
водоочистки на ESP считает соль/картриджи/регенерации сам. Интеграция - это
настройка, уведомления, учёт энергии, прогноз для упреждения, Алиса и обновление
прошивки RP. Если HA пропадёт, отопление и вода продолжат работать.
"""
from __future__ import annotations

import logging

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant

from .alice import AliceScenarios, AliceSkillView
from .const import DOMAIN, PLATFORMS
from .hub import Hub
from .notifier import Notifier
from .services_core import CostTracker, EnergyCounter, ForecastFeeder, LoadTracker

_LOGGER = logging.getLogger(__name__)
_VIEW_KEY = f"{DOMAIN}_view"


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    hub = Hub(hass, entry)
    hub.refresh_maps()
    entry.runtime_data = hub

    notifier = Notifier(hub)
    hub.services["notifier"] = notifier
    if hub.has_heating:
        hub.services["load"] = LoadTracker(hub)
        hub.services["energy"] = EnergyCounter(hub)
        hub.services["costs"] = CostTracker(hub, hub.services["energy"])
        hub.services["forecast"] = ForecastFeeder(hub)
        await hub.services["load"].async_start()
        await hub.services["energy"].async_start()
        await hub.services["costs"].async_start()
        await hub.services["forecast"].async_start()
    notifier.start()
    AliceScenarios(hub).start()

    if not hass.data.get(_VIEW_KEY):
        hass.http.register_view(AliceSkillView(hass))
        hass.data[_VIEW_KEY] = True

    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    entry.async_on_unload(entry.add_update_listener(_reload))
    _LOGGER.info("Бойлерная запущена: отопление %s, водоочистка %s", hub.has_heating, hub.has_water)
    return True


async def _reload(hass: HomeAssistant, entry: ConfigEntry) -> None:
    await hass.config_entries.async_reload(entry.entry_id)


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    hub: Hub = entry.runtime_data
    ok = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    for unsub in hub.unsubs:
        unsub()
    hub.unsubs.clear()
    hub.services["notifier"].stop()
    for key in ("load", "energy", "costs"):
        if key in hub.services:
            await hub.services[key].async_stop()
    return ok
