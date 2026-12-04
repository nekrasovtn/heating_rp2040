"""Время: окно, в которое Алиса озвучивает уведомления."""
from __future__ import annotations

from datetime import time as dtime

from homeassistant.components.time import TimeEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import CONF_ALICE_FROM, CONF_ALICE_TO
from .hub import Hub
from .settings_base import OptionEntity


class OptionTime(OptionEntity, TimeEntity):
    @property
    def native_value(self) -> dtime | None:
        v = str(self.opt_value or "")
        try:
            hh, mm = v.split(":")[:2]
            return dtime(int(hh), int(mm))
        except ValueError:
            return None

    async def async_set_value(self, value: dtime) -> None:
        self.hub.set_option(self.option, value.strftime("%H:%M:00"))


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, add: AddEntitiesCallback) -> None:
    hub: Hub = entry.runtime_data
    add([OptionTime(hub, CONF_ALICE_FROM, "alice_from", "Алиса озвучивает с", icon="mdi:clock-start"),
         OptionTime(hub, CONF_ALICE_TO, "alice_to", "Алиса озвучивает до", icon="mdi:clock-end")])
