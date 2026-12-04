"""Кнопки: проверка уведомлений."""
from __future__ import annotations

from homeassistant.components.button import ButtonEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity import EntityCategory
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .hub import Hub


class TestNotifyButton(ButtonEntity):
    _attr_has_entity_name = True
    _attr_name = "Проверить уведомления"
    _attr_icon = "mdi:bell-ring-outline"
    _attr_entity_category = EntityCategory.CONFIG

    def __init__(self, hub: Hub) -> None:
        self.hub = hub
        self._attr_unique_id = f"{hub.entry.entry_id}_test_notify"
        self._attr_device_info = hub.device_info("hub")

    async def async_press(self) -> None:
        await self.hub.services["notifier"].send(
            "Бойлерная: проверка", "Уведомления работают. Это тестовое сообщение.")


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, add: AddEntitiesCallback) -> None:
    add([TestNotifyButton(entry.runtime_data)])
