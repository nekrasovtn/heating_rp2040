"""Общий датчик «Есть проблемы» (отопление и вода) и связь с контроллером."""
from __future__ import annotations

from homeassistant.components.binary_sensor import BinarySensorDeviceClass, BinarySensorEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.event import async_track_state_change_event

from .alice import collect_facts
from .const import FAULTS
from .hub import Hub


class ProblemSensor(BinarySensorEntity):
    _attr_has_entity_name = True
    _attr_should_poll = False
    _attr_device_class = BinarySensorDeviceClass.PROBLEM
    _attr_name = "Есть проблемы"

    def __init__(self, hub: Hub) -> None:
        self.hub = hub
        self._attr_unique_id = f"{hub.entry.entry_id}_problem"
        self._attr_device_info = hub.device_info("hub")

    def _watched(self) -> list[str]:
        h = self.hub
        ids = [h.heat.get(k) for k in FAULTS] + [h.h("alert_water"), h.h("alert_house"), h.h("link_rp")]
        return [i for i in ids if i]

    async def async_added_to_hass(self) -> None:
        if ids := self._watched():
            self.async_on_remove(async_track_state_change_event(self.hass, ids, self._ch))

    @callback
    def _ch(self, _ev) -> None:
        self.async_write_ha_state()

    @property
    def is_on(self) -> bool:
        return bool(collect_facts(self.hub).get("alerts"))

    @property
    def extra_state_attributes(self):
        return {"список": collect_facts(self.hub).get("alerts") or []}


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, add: AddEntitiesCallback) -> None:
    hub: Hub = entry.runtime_data
    if hub.has_heating:
        add([ProblemSensor(hub)])
