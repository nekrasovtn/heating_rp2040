"""Числа: порог загрузки котла для уведомления."""
from __future__ import annotations

from homeassistant.components.number import NumberEntity, NumberMode
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import PERCENTAGE
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import CONF_LOAD_THRESHOLD
from .hub import Hub
from .settings_base import OptionEntity


class OptionNumber(OptionEntity, NumberEntity):
    _attr_mode = NumberMode.SLIDER

    def __init__(self, hub: Hub, option: str, key: str, name: str, lo: float, hi: float, step: float,
                 unit: str | None, icon: str | None = None, kind: str = "hub") -> None:
        super().__init__(hub, option, key, name, kind, icon)
        self._attr_native_min_value = lo
        self._attr_native_max_value = hi
        self._attr_native_step = step
        self._attr_native_unit_of_measurement = unit

    @property
    def native_value(self) -> float | None:
        v = self.opt_value
        return None if v is None else float(v)

    async def async_set_native_value(self, value: float) -> None:
        self.hub.set_option(self.option, value)


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, add: AddEntitiesCallback) -> None:
    from .screens import attach
    attach(entry, "number", add)
    hub: Hub = entry.runtime_data
    if hub.has_heating:
        add([OptionNumber(hub, CONF_LOAD_THRESHOLD, "load_threshold", "Порог уведомления: загрузка котла",
                          30, 100, 5, PERCENTAGE, "mdi:gauge", "heating")])
