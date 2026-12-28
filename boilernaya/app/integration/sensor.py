"""Датчики интеграции: загрузка котла, энергия и расходы (котёл, дом), вода и регенерации."""
from __future__ import annotations

from math import isfinite
from typing import Any, Callable

from homeassistant.components.sensor import SensorDeviceClass, SensorEntity, SensorStateClass
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import PERCENTAGE, UnitOfEnergy, UnitOfPower
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity import EntityCategory
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.event import async_track_state_change_event
from homeassistant.helpers import entity_registry as er

from .const import (
    CONF_VENT_HUMIDITY_ENTITY,
    CONF_VENT_INSIDE_ENTITY,
    CONF_VENT_MEASURED_ENTITY,
    CONF_VENT_OUTSIDE_ENTITY,
    CONF_VENT_SPEED_ENTITY,
)
from .gas import is_gas, kwh_per_m3
from .hub import Hub
from .logic import ventilation_heat_loss_w

E = SensorDeviceClass.ENERGY
KWH = UnitOfEnergy.KILO_WATT_HOUR


class VentilationSourceSensor(SensorEntity):
    _attr_has_entity_name = False
    _attr_should_poll = False
    _attr_entity_category = EntityCategory.DIAGNOSTIC
    _attr_state_class = SensorStateClass.MEASUREMENT

    def __init__(self, hub: Hub, key: str, name: str, option: str, unit: str,
                 device_class: SensorDeviceClass | None = None, precision: int = 1) -> None:
        self.hub = hub
        self.option = option
        self._source_unsub = None
        self._attr_unique_id = f"{hub.entry.entry_id}_{key}"
        self._attr_name = name
        self._attr_device_info = hub.device_info("ventilation")
        self._attr_native_unit_of_measurement = unit
        self._attr_device_class = device_class
        self._attr_suggested_display_precision = precision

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
    def native_value(self) -> float | None:
        entity_id = self.hub.opts.get(self.option)
        value = self.hub.num(entity_id)
        return value if value is not None and isfinite(value) else None

    @property
    def extra_state_attributes(self) -> dict:
        entity_id = self.hub.opts.get(self.option)
        state = self.hub.state(entity_id)
        return {
            "source_entity": entity_id or None,
            "source_state": state.state if state else None,
        }


class VentilationHeatLossSensor(SensorEntity):
    _attr_has_entity_name = False
    _attr_should_poll = False
    _attr_entity_category = EntityCategory.DIAGNOSTIC
    _attr_device_class = SensorDeviceClass.POWER
    _attr_native_unit_of_measurement = UnitOfPower.WATT
    _attr_state_class = SensorStateClass.MEASUREMENT
    _attr_suggested_display_precision = 0

    def __init__(self, hub: Hub) -> None:
        self.hub = hub
        self._flow_entity: str | None = None
        self._source_unsubs = []
        self._attr_unique_id = f"{hub.entry.entry_id}_ventilation_heat_loss"
        self._attr_name = "Теплопотери на вентиляцию"
        self._attr_device_info = hub.device_info("ventilation")

    async def async_added_to_hass(self) -> None:
        self._bind_sources()
        self.async_on_remove(async_dispatcher_connect(self.hass, self.hub.signal_options,
                                                      self._options_changed))
        self.async_on_remove(self.hass.bus.async_listen(
            er.EVENT_ENTITY_REGISTRY_UPDATED, self._entity_registry_updated))

    async def async_will_remove_from_hass(self) -> None:
        self._unbind_sources()

    def _unbind_sources(self) -> None:
        for unsub in self._source_unsubs:
            unsub()
        self._source_unsubs.clear()

    @callback
    def _bind_sources(self) -> None:
        self._unbind_sources()
        self._flow_entity = next(
            (entity_id for key, entity_id in self.hub.vent.items()
             if key.startswith("sensor/V12 ")), None)
        sources = (
            self._flow_entity,
            self.hub.opts.get(CONF_VENT_INSIDE_ENTITY),
            self.hub.opts.get(CONF_VENT_OUTSIDE_ENTITY),
        )
        for entity_id in sources:
            if not entity_id:
                continue
            self._source_unsubs.append(
                async_track_state_change_event(self.hass, [entity_id], self._source_changed))

    @callback
    def _source_changed(self, _event) -> None:
        self.async_write_ha_state()

    @callback
    def _options_changed(self) -> None:
        self._bind_sources()
        self.async_write_ha_state()

    @callback
    def _entity_registry_updated(self, event) -> None:
        if event.data.get("action") not in {"create", "remove", "update"}:
            return
        self.hub.refresh_maps()
        self._bind_sources()
        self.async_write_ha_state()

    @property
    def native_value(self) -> float | None:
        return ventilation_heat_loss_w(
            self.hub.num(self._flow_entity),
            self.hub.num(self.hub.opts.get(CONF_VENT_INSIDE_ENTITY)),
            self.hub.num(self.hub.opts.get(CONF_VENT_OUTSIDE_ENTITY)),
        )

    @property
    def extra_state_attributes(self) -> dict:
        return {
            "flow_entity": self._flow_entity,
            "indoor_temperature_entity": self.hub.opts.get(CONF_VENT_INSIDE_ENTITY) or None,
            "outdoor_temperature_entity": self.hub.opts.get(CONF_VENT_OUTSIDE_ENTITY) or None,
        }


class ValueSensor(SensorEntity):
    """Датчик, значение которого считает одна из подсистем интеграции."""

    _attr_has_entity_name = True
    _attr_should_poll = False

    def __init__(self, hub: Hub, key: str, name: str, kind: str, fn: Callable[[], Any],
                 sources: list[list[Callable[[], None]]], *, unit: str | None = None,
                 device_class: SensorDeviceClass | None = None,
                 state_class: SensorStateClass | None = SensorStateClass.MEASUREMENT,
                 precision: int | None = None, icon: str | None = None,
                 unit_fn: Callable[[], str | None] | None = None,
                 attrs_fn: Callable[[], dict] | None = None, fixed_unit: bool = False) -> None:
        self.hub = hub
        self._fixed_unit = fixed_unit
        self._fn = fn
        self._sources = sources
        self._unit_fn = unit_fn
        self._attrs_fn = attrs_fn
        self._attr_unique_id = f"{hub.entry.entry_id}_{key}"
        self._attr_name = name
        self._attr_device_info = hub.device_info(kind)
        self._attr_native_unit_of_measurement = unit
        self._attr_device_class = device_class
        self._attr_state_class = state_class
        if precision is not None:
            self._attr_suggested_display_precision = precision
        if icon:
            self._attr_icon = icon

    async def async_added_to_hass(self) -> None:
        for lst in self._sources:
            lst.append(self._changed)
        if self._fixed_unit and self.entity_id:
            # HA пересчитывает скорость ветра в единицы системы (км/ч, мили/ч); нам нужны м/с
            from homeassistant.helpers import entity_registry as er
            reg = er.async_get(self.hass)
            ent = reg.async_get(self.entity_id)
            want = self._attr_native_unit_of_measurement
            if ent and (ent.options.get("sensor") or {}).get("unit_of_measurement") != want:
                reg.async_update_entity_options(self.entity_id, "sensor",
                                                {**(ent.options.get("sensor") or {}), "unit_of_measurement": want})

    async def async_will_remove_from_hass(self) -> None:
        for lst in self._sources:
            if self._changed in lst:
                lst.remove(self._changed)

    @callback
    def _changed(self) -> None:
        self.async_write_ha_state()

    @property
    def native_value(self):
        return self._fn()

    @property
    def native_unit_of_measurement(self):
        if self._unit_fn:
            return self._unit_fn() or self._attr_native_unit_of_measurement
        return self._attr_native_unit_of_measurement

    @property
    def extra_state_attributes(self):
        return self._attrs_fn() if self._attrs_fn else None


def _rub(kwh: float | None, tariff: float | None) -> float | None:
    return None if kwh is None or tariff is None else round(kwh * tariff, 0)


def _heating_sensors(hub: Hub) -> list[SensorEntity]:
    s = hub.services
    load, energy, costs = s["load"], s["energy"], s["costs"]
    src_names = {"rp": "косвенный (RP2040)", "ha": "счётчики из HA", "rs485": "счётчик RS485",
                 "gasmeter": "счётчик газа из HA"}
    if is_gas(hub.opts):
        src_names["rp"] = {"meter": "RP2040 (поправка по счётчику газа)", "indirect": "косвенный (RP2040)"}.get(
            hub.opts.get("gas_method"), "OpenTherm (RP2040)")

    def energy_attrs(index: int) -> dict:
        return {
            "источник": src_names.get(energy.source, energy.source),
            "cost_at_current_tariff": _rub(energy.values()[index], energy._tariff()),
        }

    out: list[SensorEntity] = [
        ValueSensor(hub, "boiler_load_24h", "Загрузка котла на отопление за 24 ч", "heating",
                    lambda: load.value, [load.listeners], unit=PERCENTAGE, precision=0, icon="mdi:fire",
                    attrs_fn=lambda: {"запас_мощности_%": None if load.value is None
                                      else round(max(0.0, 100 - load.value), 1)}),
        ValueSensor(hub, "energy_heat", "Энергия: отопление", "heating", lambda: energy.values()[0],
                    [energy.listeners], unit=KWH, device_class=E,
                    state_class=SensorStateClass.TOTAL_INCREASING, precision=1,
                    attrs_fn=lambda: energy_attrs(0)),
        ValueSensor(hub, "energy_dhw", "Энергия: горячая вода", "heating", lambda: energy.values()[1],
                    [energy.listeners], unit=KWH, device_class=E,
                    state_class=SensorStateClass.TOTAL_INCREASING, precision=1,
                    attrs_fn=lambda: energy_attrs(1)),
        ValueSensor(hub, "kwh_day", "Энергия за сегодня", "heating", costs.today, [energy.listeners],
                    unit=KWH, device_class=E, state_class=SensorStateClass.TOTAL, precision=1),
        ValueSensor(hub, "kwh_month", "Энергия за месяц", "heating", costs.month, [energy.listeners],
                    unit=KWH, device_class=E, state_class=SensorStateClass.TOTAL, precision=1),
        ValueSensor(hub, "rub_day", "Расходы за сегодня", "heating",
                    lambda: _rub(costs.today(), energy._tariff()), [energy.listeners], unit="RUB",
                    device_class=SensorDeviceClass.MONETARY, state_class=SensorStateClass.TOTAL,
                    precision=0, icon="mdi:cash"),
        ValueSensor(hub, "rub_month", "Расходы за месяц", "heating",
                    lambda: _rub(costs.month(), energy._tariff()), [energy.listeners], unit="RUB",
                    device_class=SensorDeviceClass.MONETARY, state_class=SensorStateClass.TOTAL,
                    precision=0, icon="mdi:cash"),
        ValueSensor(hub, "cost_heat_total", "Расходы: отопление", "heating",
                    lambda: round(energy.rub["heat"], 2), [energy.listeners], unit="RUB",
                    device_class=SensorDeviceClass.MONETARY, state_class=SensorStateClass.TOTAL,
                    precision=0, icon="mdi:cash"),
        ValueSensor(hub, "cost_dhw_total", "Расходы: горячая вода", "heating",
                    lambda: round(energy.rub["dhw"], 2), [energy.listeners], unit="RUB",
                    device_class=SensorDeviceClass.MONETARY, state_class=SensorStateClass.TOTAL,
                    precision=0, icon="mdi:cash"),
    ]
    wf = s.get("forecast")
    if wf is not None:
        T = SensorDeviceClass.TEMPERATURE
        for key, name, unit, dc, icon, prec in (
            ("outdoor", "Погода: улица (для контроллера)", "°C", T, None, 1),
            ("outdoor_ahead", "Погода: улица по прогнозу", "°C", T, "mdi:thermometer-auto", 1),
            ("delta", "Погода: изменение улицы по прогнозу", "°C", None, "mdi:thermometer-chevron-down", 1),
            ("wind_now", "Погода: ветер сейчас", "m/s", SensorDeviceClass.WIND_SPEED, None, 1),
            ("wind_ahead", "Погода: ветер по прогнозу", "m/s", SensorDeviceClass.WIND_SPEED, None, 1),
            ("cloud", "Погода: облачность", PERCENTAGE, None, "mdi:weather-cloudy", 0),
            ("humidity", "Погода: влажность", PERCENTAGE, SensorDeviceClass.HUMIDITY, None, 0),
            ("pressure", "Погода: давление", "hPa", SensorDeviceClass.ATMOSPHERIC_PRESSURE, None, 0),
            ("solar", "Погода: солнце сейчас", PERCENTAGE, None, "mdi:white-balance-sunny", 0),
            ("solar_ahead", "Погода: солнце через час", PERCENTAGE, None, "mdi:weather-sunset-up", 0),
            ("sun_elevation", "Погода: высота солнца", "°", None, "mdi:angle-acute", 1),
        ):
            out.append(ValueSensor(hub, f"wx_{key}", name, "heating", lambda k=key: wf.v.get(k),
                                   [wf.listeners], unit=unit, device_class=dc, precision=prec, icon=icon,
                                   attrs_fn=(lambda: {"обновлено": wf.v.get("updated"),
                                                      "погода": wf.v.get("condition")}) if key == "outdoor" else
                                   (lambda: {"через_часов": wf.v.get("hours"),
                                             "по_комнатам": wf.v.get("automatic"),
                                             "получен": wf.v.get("received"), "выпущен": wf.v.get("issued"),
                                             "на_момент": wf.v.get("valid_at"), "возраст_с": wf.v.get("age_sec")}) if key in ("outdoor_ahead", "delta", "wind_ahead")
                                   else None,
                                   fixed_unit=key.startswith("wind")))
    gc = s.get("gas")
    if gc is not None and is_gas(hub.opts):
        q = lambda: kwh_per_m3(hub.opts)                                  # noqa: E731
        m3 = lambda v: None if v is None else round(v / q(), 3)           # noqa: E731
        G = SensorDeviceClass.GAS
        out += [
            ValueSensor(hub, "gas_heat", "Газ: отопление", "heating", lambda: m3(energy.values()[0]),
                        [energy.listeners], unit="m³", device_class=G,
                        state_class=SensorStateClass.TOTAL_INCREASING, precision=2, icon="mdi:fire"),
            ValueSensor(hub, "gas_dhw", "Газ: горячая вода", "heating", lambda: m3(energy.values()[1]),
                        [energy.listeners], unit="m³", device_class=G,
                        state_class=SensorStateClass.TOTAL_INCREASING, precision=2, icon="mdi:fire"),
            ValueSensor(hub, "gas_day", "Газ за сегодня", "heating", lambda: m3(costs.today()),
                        [energy.listeners], unit="m³", device_class=G,
                        state_class=SensorStateClass.TOTAL, precision=2, icon="mdi:fire"),
            ValueSensor(hub, "gas_month", "Газ за месяц", "heating", lambda: m3(costs.month()),
                        [energy.listeners], unit="m³", device_class=G,
                        state_class=SensorStateClass.TOTAL, precision=1, icon="mdi:fire"),
            ValueSensor(hub, "gas_reading", "Газ: показание счётчика (расчёт)", "heating",
                        gc.estimate_reading, [energy.listeners, gc.listeners], unit="m³",
                        device_class=G, state_class=SensorStateClass.TOTAL_INCREASING, precision=2,
                        icon="mdi:meter-gas",
                        attrs_fn=lambda: {"поправка": gc.k, "поправка_в_RP": gc.rp_k(), "статус": gc.status}),
        ]
    bp = s.get("boiler_power")
    if bp and bp.entities:
        out.append(ValueSensor(hub, "boiler_power", "Котёл: мощность сейчас", "heating", bp.power,
                               [bp.listeners], unit=UnitOfPower.KILO_WATT,
                               device_class=SensorDeviceClass.POWER, precision=1,
                               attrs_fn=lambda: {"фазы_кВт": bp.phases()}))
    house, hp = s.get("house"), s.get("house_period")
    if house and house.configured:
        t = energy.elec_tariff
        out += [
            ValueSensor(hub, "house_energy", "Дом: энергия", "hub", house.total, [house.listeners],
                        unit=KWH, device_class=E, state_class=SensorStateClass.TOTAL_INCREASING, precision=1),
            ValueSensor(hub, "house_kwh_day", "Дом: энергия за сегодня", "hub", hp.today, [house.listeners],
                        unit=KWH, device_class=E, state_class=SensorStateClass.TOTAL, precision=1),
            ValueSensor(hub, "house_kwh_month", "Дом: энергия за месяц", "hub", hp.month, [house.listeners],
                        unit=KWH, device_class=E, state_class=SensorStateClass.TOTAL, precision=1),
            ValueSensor(hub, "house_rub_day", "Дом: расходы за сегодня", "hub",
                        lambda: _rub(hp.today(), t()), [house.listeners], unit="RUB",
                        device_class=SensorDeviceClass.MONETARY, state_class=SensorStateClass.TOTAL,
                        precision=0, icon="mdi:cash"),
            ValueSensor(hub, "house_rub_month", "Дом: расходы за месяц", "hub",
                        lambda: _rub(hp.month(), t()), [house.listeners], unit="RUB",
                        device_class=SensorDeviceClass.MONETARY, state_class=SensorStateClass.TOTAL,
                        precision=0, icon="mdi:cash"),
            ValueSensor(hub, "house_cost_total", "Дом: расходы", "hub", lambda: round(house.rub, 2),
                        [house.listeners], unit="RUB", device_class=SensorDeviceClass.MONETARY,
                        state_class=SensorStateClass.TOTAL, precision=0, icon="mdi:cash"),
            ValueSensor(hub, "other_kwh_day", "Дом без котла: энергия за сегодня", "hub",
                        lambda: None if hp.today() is None or costs.today() is None
                        else round(max(0.0, hp.today() - costs.today()), 2),
                        [house.listeners, energy.listeners], unit=KWH, device_class=E,
                        state_class=SensorStateClass.TOTAL, precision=1),
        ]
        if house.power() is not None or hub.opts.get("house_power"):
            out.append(ValueSensor(hub, "house_power", "Дом: мощность сейчас", "hub", house.power,
                                   [house.listeners], unit=UnitOfPower.KILO_WATT,
                                   device_class=SensorDeviceClass.POWER, precision=1))
    return out


def _water_sensors(hub: Hub) -> list[SensorEntity]:
    s = hub.services
    out: list[SensorEntity] = []

    def unit_of(eid_fn):
        return lambda: (st.attributes.get("unit_of_measurement")
                        if (st := hub.state(eid_fn())) else None)

    for key, name, tracker, src in (
        ("water_ox", "Вода через оксидайзер", "water_ox", lambda: hub.w("water_used")),
        ("water_so", "Вода через умягчитель", "water_so", lambda: hub.ws("water_used")),
        ("septic", "Септик: сброс", "septic", lambda: hub.w("septic_total")),
    ):
        tr = s.get(tracker)
        if not tr or not src():
            continue
        out += [
            ValueSensor(hub, f"{key}_day", f"{name} за сегодня", "water", tr.today, [tr.listeners],
                        unit="m³", unit_fn=unit_of(src), device_class=SensorDeviceClass.WATER,
                        state_class=SensorStateClass.TOTAL, precision=2),
            ValueSensor(hub, f"{key}_month", f"{name} за месяц", "water", tr.month, [tr.listeners],
                        unit="m³", unit_fn=unit_of(src), device_class=SensorDeviceClass.WATER,
                        state_class=SensorStateClass.TOTAL, precision=2),
        ]
    for key, name, svc in (("regen_ox_30d", "Оксидайзер: регенераций за 30 дней", "regen_ox"),
                           ("regen_so_30d", "Умягчитель: регенераций за 30 дней", "regen_so")):
        rc = s.get(svc)
        if rc and rc.entity_fn():
            out.append(ValueSensor(hub, key, name, "water", lambda rc=rc: rc.value, [rc.listeners],
                                   unit="раз", precision=0, icon="mdi:autorenew"))
    return out


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, add: AddEntitiesCallback) -> None:
    from .screens import attach
    attach(entry, "sensor", add)
    hub: Hub = entry.runtime_data
    notifier = hub.services["notifier"]
    panel_notices = ValueSensor(
        hub, "panel_notices", "Уведомления TPP06", "hub",
        lambda: len(notifier.panel_notices), [notifier.panel_updates],
        state_class=None, attrs_fn=lambda: {"feed": "\n".join(notifier.panel_notices)},
    )
    panel_notices.entity_id = "sensor.boilernaya_panel_notices"
    ents: list[SensorEntity] = [panel_notices]
    if hub.has_ventilation:
        T = SensorDeviceClass.TEMPERATURE
        W = SensorDeviceClass.WIND_SPEED
        ents.extend([
            VentilationHeatLossSensor(hub),
            VentilationSourceSensor(hub, "ventilation_indoor_temperature",
                                    "Температура в помещении для вентиляции",
                                    CONF_VENT_INSIDE_ENTITY, "°C", T),
            VentilationSourceSensor(hub, "ventilation_outdoor_temperature",
                                    "Уличная температура для вентиляции",
                                    CONF_VENT_OUTSIDE_ENTITY, "°C", T),
            VentilationSourceSensor(hub, "ventilation_air_velocity",
                                    "Скорость воздуха в воздуховоде",
                                    CONF_VENT_SPEED_ENTITY, "m/s", W),
            VentilationSourceSensor(hub, "ventilation_measured_flow",
                                    "Измеренный расход воздуха",
                                    CONF_VENT_MEASURED_ENTITY, "m³/h", precision=1),
            VentilationSourceSensor(hub, "ventilation_humidity",
                                    "Влажность для вентиляции",
                                    CONF_VENT_HUMIDITY_ENTITY, PERCENTAGE,
                                    SensorDeviceClass.HUMIDITY, precision=1),
        ])
    if hub.has_heating:
        ents += _heating_sensors(hub)
    if hub.has_water:
        ents += _water_sensors(hub)
    add(ents)
