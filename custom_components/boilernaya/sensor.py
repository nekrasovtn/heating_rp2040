"""Датчики интеграции: загрузка котла, энергия, расходы."""
from __future__ import annotations

from homeassistant.components.sensor import SensorDeviceClass, SensorEntity, SensorStateClass
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import PERCENTAGE, UnitOfEnergy
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .hub import Hub


class _Base(SensorEntity):
    _attr_has_entity_name = True
    _attr_should_poll = False

    def __init__(self, hub: Hub, key: str, name: str, kind: str = "heating") -> None:
        self.hub = hub
        self._attr_unique_id = f"{hub.entry.entry_id}_{key}"
        self._attr_name = name
        self._attr_device_info = hub.device_info(kind)

    @callback
    def _changed(self) -> None:
        self.async_write_ha_state()


class LoadSensor(_Base):
    _attr_native_unit_of_measurement = PERCENTAGE
    _attr_state_class = SensorStateClass.MEASUREMENT
    _attr_icon = "mdi:fire"
    _attr_suggested_display_precision = 0

    def __init__(self, hub: Hub) -> None:
        super().__init__(hub, "boiler_load_24h", "Загрузка котла на отопление за 24 ч")
        self.load = hub.services["load"]

    async def async_added_to_hass(self) -> None:
        self.load.listeners.append(self._changed)

    async def async_will_remove_from_hass(self) -> None:
        self.load.listeners.remove(self._changed)

    @property
    def native_value(self):
        return self.load.value

    @property
    def extra_state_attributes(self):
        v = self.load.value
        return {"запас_мощности_%": None if v is None else round(max(0.0, 100 - v), 1)}


class EnergySensor(_Base):
    _attr_device_class = SensorDeviceClass.ENERGY
    _attr_state_class = SensorStateClass.TOTAL_INCREASING
    _attr_native_unit_of_measurement = UnitOfEnergy.KILO_WATT_HOUR
    _attr_suggested_display_precision = 1

    def __init__(self, hub: Hub, which: str) -> None:
        name = "Энергия: отопление" if which == "heat" else "Энергия: горячая вода"
        super().__init__(hub, f"energy_{which}", name)
        self.which = which
        self.energy = hub.services["energy"]

    async def async_added_to_hass(self) -> None:
        self.energy.listeners.append(self._changed)

    async def async_will_remove_from_hass(self) -> None:
        self.energy.listeners.remove(self._changed)

    @property
    def native_value(self):
        h, d = self.energy.values()
        return h if self.which == "heat" else d

    @property
    def extra_state_attributes(self):
        return {"источник": {"rp": "косвенный (RP2040)", "ha": "счётчик из HA",
                             "rs485": "счётчик RS485"}.get(self.energy.source, self.energy.source)}


class PeriodSensor(_Base):
    """кВт·ч или ₽ за сегодня / месяц."""

    _attr_state_class = SensorStateClass.TOTAL
    _attr_suggested_display_precision = 0

    def __init__(self, hub: Hub, what: str, period: str) -> None:
        names = {("kwh", "day"): "Энергия за сегодня", ("kwh", "month"): "Энергия за месяц",
                 ("rub", "day"): "Расходы за сегодня", ("rub", "month"): "Расходы за месяц"}
        super().__init__(hub, f"{what}_{period}", names[(what, period)])
        self.what, self.period = what, period
        self.costs = hub.services["costs"]
        if what == "kwh":
            self._attr_device_class = SensorDeviceClass.ENERGY
            self._attr_native_unit_of_measurement = UnitOfEnergy.KILO_WATT_HOUR
            self._attr_suggested_display_precision = 1
        else:
            self._attr_device_class = SensorDeviceClass.MONETARY
            self._attr_native_unit_of_measurement = "RUB"
            self._attr_icon = "mdi:cash"

    async def async_added_to_hass(self) -> None:
        self.hub.services["energy"].listeners.append(self._changed)

    async def async_will_remove_from_hass(self) -> None:
        self.hub.services["energy"].listeners.remove(self._changed)

    @property
    def native_value(self):
        c = self.costs
        if self.what == "kwh":
            return c.kwh_today() if self.period == "day" else c.kwh_month()
        return c.today() if self.period == "day" else c.month()


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, add: AddEntitiesCallback) -> None:
    hub: Hub = entry.runtime_data
    if not hub.has_heating:
        return
    add([
        LoadSensor(hub),
        EnergySensor(hub, "heat"), EnergySensor(hub, "dhw"),
        PeriodSensor(hub, "kwh", "day"), PeriodSensor(hub, "kwh", "month"),
        PeriodSensor(hub, "rub", "day"), PeriodSensor(hub, "rub", "month"),
    ])
