"""Переключатели: какие уведомления слать, озвучка, прогноз, блокировка настроек на панелях."""
from __future__ import annotations

from datetime import timedelta

from homeassistant.components.switch import SwitchEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.event import async_call_later
from homeassistant.helpers.restore_state import RestoreEntity

from .const import (
    CONF_ALICE_VOICE, CONF_FORECAST, CONF_LOCK_MINUTES, CONF_NOTIFY_ALERTS, CONF_NOTIFY_FAULTS,
    CONF_NOTIFY_LOAD, CONF_NOTIFY_PHONES, CONF_NOTIFY_WATER,
)
from .hub import Hub
from .settings_base import OptionEntity


class OptionSwitch(OptionEntity, SwitchEntity):
    @property
    def is_on(self) -> bool:
        return bool(self.opt_value)

    async def async_turn_on(self, **kwargs) -> None:
        self.hub.set_option(self.option, True)

    async def async_turn_off(self, **kwargs) -> None:
        self.hub.set_option(self.option, False)


class LockSwitch(SwitchEntity, RestoreEntity):
    """Блокировка ползунков на панелях; снимается на время и включается снова сама."""

    _attr_has_entity_name = True
    _attr_should_poll = False
    _attr_name = "Блокировка настроек"
    _attr_icon = "mdi:lock"

    def __init__(self, hub: Hub) -> None:
        self.hub = hub
        self._attr_unique_id = f"{hub.entry.entry_id}_settings_lock"
        self._attr_device_info = hub.device_info("hub")
        self._on = True
        self._timer = None

    async def async_added_to_hass(self) -> None:
        last = await self.async_get_last_state()
        self._on = True if last is None else last.state != "off"
        if not self._on:
            self._arm()
        self.async_on_remove(self._cancel)

    def _cancel(self) -> None:
        if self._timer:
            self._timer()
            self._timer = None

    def _arm(self) -> None:
        self._cancel()
        minutes = int(self.hub.opts.get(CONF_LOCK_MINUTES) or 10)

        async def relock(_now) -> None:
            self._timer = None
            self._on = True
            self.async_write_ha_state()
        self._timer = async_call_later(self.hass, timedelta(minutes=minutes), relock)

    @property
    def is_on(self) -> bool:
        return self._on

    async def async_turn_on(self, **kwargs) -> None:
        self._cancel()
        self._on = True
        self.async_write_ha_state()

    async def async_turn_off(self, **kwargs) -> None:
        self._on = False
        self._arm()
        self.async_write_ha_state()


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, add: AddEntitiesCallback) -> None:
    from .screens import attach
    attach(entry, "switch", add)
    hub: Hub = entry.runtime_data
    ents = [LockSwitch(hub)]
    if hub.has_heating:
        ents += [
            OptionSwitch(hub, CONF_NOTIFY_FAULTS, "notify_faults", "Уведомления: неисправности и связь",
                         icon="mdi:alert-circle-outline"),
            OptionSwitch(hub, CONF_NOTIFY_ALERTS, "notify_alerts", "Уведомления: тревоги контроллера",
                         icon="mdi:alarm-light-outline"),
            OptionSwitch(hub, CONF_NOTIFY_LOAD, "notify_load", "Уведомление: пора увеличить мощность котла",
                         icon="mdi:fire-alert"),
            OptionSwitch(hub, "forecast_auto", "forecast_auto", "Прогноз погоды: горизонт по комнатам",
                         icon="mdi:home-clock-outline"),
            OptionSwitch(hub, CONF_FORECAST, "forecast_enabled", "Прогноз погоды: передача в контроллер",
                         icon="mdi:weather-partly-cloudy"),
        ]
    if hub.has_water:
        ents.append(OptionSwitch(hub, CONF_NOTIFY_WATER, "notify_water", "Уведомления: водоочистка",
                                 icon="mdi:water-alert"))
    ents.append(OptionSwitch(hub, CONF_NOTIFY_PHONES, "notify_phones", "Отправлять уведомления на телефоны",
                             icon="mdi:cellphone-message"))
    ents.append(OptionSwitch(hub, CONF_ALICE_VOICE, "alice_voice", "Озвучивать уведомления Алисой",
                             icon="mdi:account-voice"))
    add(ents)
