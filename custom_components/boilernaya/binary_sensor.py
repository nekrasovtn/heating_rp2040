"""Общий датчик «Есть проблемы» (отопление и вода) и связь с контроллером."""
from __future__ import annotations

from homeassistant.components.binary_sensor import BinarySensorDeviceClass, BinarySensorEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity import EntityCategory
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.event import async_track_state_change_event

from .alice import collect_facts
from .const import CONF_VENT_ACTIVITY_ENTITY, CONF_VENT_PRESENCE_ENTITY
from .hub import Hub


class VentilationSourceBinarySensor(BinarySensorEntity):
    _attr_has_entity_name = False
    _attr_should_poll = False
    _attr_entity_category = EntityCategory.DIAGNOSTIC

    def __init__(self, hub: Hub, key: str, name: str, option: str) -> None:
        self.hub = hub
        self.option = option
        self._source_unsub = None
        self._attr_unique_id = f"{hub.entry.entry_id}_{key}"
        self._attr_name = name
        self._attr_device_info = hub.device_info("ventilation")

    async def async_added_to_hass(self) -> None:
        self._bind_source()
        self.async_on_remove(async_dispatcher_connect(self.hass, self.hub.signal_options,
                                                      self._options_changed))

    async def async_will_remove_from_hass(self) -> None:
        if self._source_unsub:
            self._source_unsub()
            self._source_unsub = None

    @callback
    def _bind_source(self) -> None:
        if self._source_unsub:
            self._source_unsub()
            self._source_unsub = None
        if entity_id := self.hub.opts.get(self.option):
            self._source_unsub = async_track_state_change_event(
                self.hass, [entity_id], self._source_changed)

    @callback
    def _source_changed(self, _event) -> None:
        self.async_write_ha_state()

    @callback
    def _options_changed(self) -> None:
        self._bind_source()
        self.async_write_ha_state()

    @property
    def is_on(self) -> bool | None:
        entity_id = self.hub.opts.get(self.option)
        state = self.hub.state(entity_id)
        if not state or state.state in ("unknown", "unavailable", ""):
            return None
        return state.state in ("on", "home")

    @property
    def extra_state_attributes(self) -> dict:
        entity_id = self.hub.opts.get(self.option)
        state = self.hub.state(entity_id)
        return {
            "source_entity": entity_id or None,
            "source_state": state.state if state else None,
        }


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
        ids = [h.heat.get(k) for k in h.active_faults()] + [h.h("alert_water"), h.h("alert_house"), h.h("link_rp")]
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
    if hub.has_ventilation:
        add([
            VentilationSourceBinarySensor(hub, "ventilation_presence", "Boilernaya ventilation presence",
                                          CONF_VENT_PRESENCE_ENTITY),
            VentilationSourceBinarySensor(hub, "ventilation_activity", "Boilernaya ventilation activity",
                                          CONF_VENT_ACTIVITY_ENTITY),
        ])
    if hub.has_heating:
        add([ProblemSensor(hub)])
