"""Общая основа для настроек-сущностей (переключатели, числа, время на панелях)."""
from __future__ import annotations

from homeassistant.core import callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity import Entity, EntityCategory

from .hub import Hub


class OptionEntity(Entity):
    """Сущность, отображающая одну опцию интеграции."""

    _attr_has_entity_name = True
    _attr_should_poll = False
    _attr_entity_category = EntityCategory.CONFIG

    def __init__(self, hub: Hub, option: str, key: str, name: str, kind: str = "hub",
                 icon: str | None = None) -> None:
        self.hub = hub
        self.option = option
        self._attr_unique_id = f"{hub.entry.entry_id}_{key}"
        self._attr_name = name
        self._attr_device_info = hub.device_info(kind)
        if icon:
            self._attr_icon = icon

    @property
    def opt_value(self):
        return self.hub.opts.get(self.option)

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(async_dispatcher_connect(self.hass, self.hub.signal_options, self._refresh))

    @callback
    def _refresh(self) -> None:
        self.async_write_ha_state()
