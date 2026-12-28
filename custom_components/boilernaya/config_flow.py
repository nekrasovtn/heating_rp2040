"""Мастер первичной настройки и окно «Настроить»."""
from __future__ import annotations

import secrets
from typing import Any

import voluptuous as vol

from homeassistant import config_entries
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import selector as sel

from .const import (
    CONF_ALICE_FROM, CONF_ALICE_SECRET, CONF_ALICE_SKILL, CONF_ALICE_SPEAKER, CONF_ALICE_TO,
    CONF_ALICE_VOICE, CONF_ALICE_VOICE_MUTED, CONF_NOTIFY_PHONES, CONF_NOTIFY_PHONES_MUTED, NOTIFY_TEXTS,
    CONF_ENERGY_ENTITY, CONF_ENERGY_SOURCE, CONF_FORECAST, CONF_FW_URL, CONF_HEATING_DEVICE,
    CONF_LOAD_THRESHOLD, CONF_NOTIFY_ALERTS, CONF_NOTIFY_FAULTS, CONF_NOTIFY_LOAD,
    CONF_NOTIFY_PERSISTENT, CONF_NOTIFY_TARGETS, CONF_NOTIFY_WATER, CONF_SOFTENER_DEVICE,
    CONF_TARIFF, CONF_TPP06_DEVICE, CONF_WATER_DEVICE, CONF_WEATHER, DEFAULT_OPTIONS, DOMAIN, ENERGY_HA, ENERGY_RP,
    ENERGY_RS485, CONF_BOILER_METERS, CONF_BOILER_POWER, CONF_AUTO_STAGE, CONF_HOUSE_METERS,
    CONF_HOUSE_POWER, CONF_INACTIVE_ZONES, ZONES,
)
from .hub import find_device_with


def _notify_targets(hass: HomeAssistant) -> list[str]:
    svcs = hass.services.async_services().get("notify", {})
    return sorted(s for s in svcs if s not in ("notify", "persistent_notification", "send_message"))


def _opt(key: str, d: dict[str, Any]) -> Any:
    return d.get(key, DEFAULT_OPTIONS.get(key))


def _optional_entity(key: str, d: dict[str, Any]) -> vol.Optional:
    v = _opt(key, d)
    return vol.Optional(key, description={"suggested_value": v}) if v else vol.Optional(key)


def notify_schema(hass: HomeAssistant, d: dict[str, Any]) -> vol.Schema:
    def muted_events(*, voice: bool = False) -> sel.SelectSelector:
        items = [{"value": key, "label": item["label"]} for key, item in NOTIFY_TEXTS.items()
                 if not (voice and key == "app_update")]
        return sel.SelectSelector(sel.SelectSelectorConfig(
            options=items, multiple=True, mode=sel.SelectSelectorMode.DROPDOWN))

    return vol.Schema({
        vol.Optional(CONF_NOTIFY_PHONES, default=_opt(CONF_NOTIFY_PHONES, d)): sel.BooleanSelector(),
        vol.Optional(CONF_NOTIFY_TARGETS, default=_opt(CONF_NOTIFY_TARGETS, d)): sel.SelectSelector(
            sel.SelectSelectorConfig(options=_notify_targets(hass), multiple=True,
                                     mode=sel.SelectSelectorMode.LIST)),
        vol.Optional(CONF_NOTIFY_PHONES_MUTED, default=_opt(CONF_NOTIFY_PHONES_MUTED, d)): muted_events(),
        vol.Optional(CONF_NOTIFY_PERSISTENT, default=_opt(CONF_NOTIFY_PERSISTENT, d)): sel.BooleanSelector(),
        vol.Optional(CONF_ALICE_VOICE, default=_opt(CONF_ALICE_VOICE, d)): sel.BooleanSelector(),
        vol.Optional(CONF_ALICE_VOICE_MUTED, default=_opt(CONF_ALICE_VOICE_MUTED, d)): muted_events(voice=True),
        _optional_entity(CONF_ALICE_SPEAKER, d): sel.EntitySelector(sel.EntitySelectorConfig(domain="media_player")),
        vol.Optional(CONF_ALICE_FROM, default=_opt(CONF_ALICE_FROM, d)): sel.TimeSelector(),
        vol.Optional(CONF_ALICE_TO, default=_opt(CONF_ALICE_TO, d)): sel.TimeSelector(),
        vol.Optional(CONF_NOTIFY_FAULTS, default=_opt(CONF_NOTIFY_FAULTS, d)): sel.BooleanSelector(),
        vol.Optional(CONF_NOTIFY_ALERTS, default=_opt(CONF_NOTIFY_ALERTS, d)): sel.BooleanSelector(),
        vol.Optional(CONF_NOTIFY_WATER, default=_opt(CONF_NOTIFY_WATER, d)): sel.BooleanSelector(),
        vol.Optional(CONF_NOTIFY_LOAD, default=_opt(CONF_NOTIFY_LOAD, d)): sel.BooleanSelector(),
        vol.Optional(CONF_LOAD_THRESHOLD, default=_opt(CONF_LOAD_THRESHOLD, d)): sel.NumberSelector(
            sel.NumberSelectorConfig(min=30, max=100, step=5, unit_of_measurement="%",
                                     mode=sel.NumberSelectorMode.SLIDER)),
    })


def _multi(key: str, d: dict[str, Any], dc: str) -> dict:
    v = _opt(key, d) or []
    if isinstance(v, str):
        v = [v]
    return {vol.Optional(key, description={"suggested_value": v} if v else None): sel.EntitySelector(
        sel.EntitySelectorConfig(domain="sensor", device_class=dc, multiple=True))}


def energy_schema(d: dict[str, Any]) -> vol.Schema:
    legacy = _opt(CONF_ENERGY_ENTITY, d)
    if legacy and not _opt(CONF_BOILER_METERS, d):
        d = {**d, CONF_BOILER_METERS: [legacy]}
    return vol.Schema({
        vol.Required(CONF_ENERGY_SOURCE, default=_opt(CONF_ENERGY_SOURCE, d)): sel.SelectSelector(
            sel.SelectSelectorConfig(options=[ENERGY_RP, ENERGY_HA, ENERGY_RS485],
                                     translation_key="energy_source", mode=sel.SelectSelectorMode.LIST)),
        **_multi(CONF_BOILER_METERS, d, "energy"),
        **_multi(CONF_BOILER_POWER, d, "power"),
        vol.Optional(CONF_AUTO_STAGE, default=_opt(CONF_AUTO_STAGE, d)): sel.BooleanSelector(),
        **_multi(CONF_HOUSE_METERS, d, "energy"),
        **_multi(CONF_HOUSE_POWER, d, "power"),
        vol.Optional(CONF_TARIFF, default=_opt(CONF_TARIFF, d)): sel.NumberSelector(
            sel.NumberSelectorConfig(min=0, max=100, step=0.01, unit_of_measurement="₽/кВт·ч",
                                     mode=sel.NumberSelectorMode.BOX)),
    })


def extras_schema(d: dict[str, Any]) -> vol.Schema:
    return vol.Schema({
        _optional_entity(CONF_WEATHER, d): sel.EntitySelector(sel.EntitySelectorConfig(domain="weather")),
        vol.Optional(CONF_FORECAST, default=_opt(CONF_FORECAST, d)): sel.BooleanSelector(),
        vol.Optional(CONF_ALICE_SKILL, default=_opt(CONF_ALICE_SKILL, d)): sel.BooleanSelector(),
        vol.Optional(CONF_FW_URL, default=_opt(CONF_FW_URL, d)): sel.TextSelector(),
    })


def _validate_energy(d: dict[str, Any]) -> dict[str, str]:
    if d.get(CONF_ENERGY_SOURCE) in (ENERGY_HA, ENERGY_RS485) and not d.get(CONF_BOILER_METERS):
        return {CONF_BOILER_METERS: "meter_required"}
    return {}


def zones_schema(d: dict[str, Any]) -> vol.Schema:
    return vol.Schema({
        vol.Optional(CONF_INACTIVE_ZONES, default=[str(z) for z in _opt(CONF_INACTIVE_ZONES, d) or []]):
            sel.SelectSelector(sel.SelectSelectorConfig(
                options=[sel.SelectOptionDict(value=str(i + 1), label=f"{i + 1}. {n}")
                         for i, (_c, n) in enumerate(ZONES)],
                multiple=True, mode=sel.SelectSelectorMode.LIST)),
    })


class BoilernayaConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    VERSION = 1

    def __init__(self) -> None:
        self._data: dict[str, Any] = {}
        self._opts: dict[str, Any] = {}

    async def async_step_import(self, import_data: dict[str, Any]):
        """Создание из приложения «Бойлерная» (боковая панель)."""
        await self.async_set_unique_id(DOMAIN)
        self._abort_if_unique_id_configured()
        data = {k: v for k, v in (import_data.get("data") or {}).items() if v}
        if not any(data.get(k) for k in (CONF_HEATING_DEVICE, CONF_WATER_DEVICE, "ventilation_device", CONF_TPP06_DEVICE)):
            return self.async_abort(reason="nothing_selected")
        data[CONF_ALICE_SECRET] = secrets.token_urlsafe(16)
        return self.async_create_entry(title="Бойлерная", data=data,
                                       options={**DEFAULT_OPTIONS, **(import_data.get("options") or {})})

    async def async_step_user(self, user_input: dict[str, Any] | None = None):
        await self.async_set_unique_id(DOMAIN)
        self._abort_if_unique_id_configured()
        errors: dict[str, str] = {}
        if user_input is not None:
            if not any(user_input.get(k) for k in (CONF_HEATING_DEVICE, CONF_WATER_DEVICE, "ventilation_device", CONF_TPP06_DEVICE)):
                errors["base"] = "nothing_selected"
            else:
                self._data = {k: v for k, v in user_input.items() if v}
                self._data[CONF_ALICE_SECRET] = secrets.token_urlsafe(16)
                return await self.async_step_notify()
        heat = find_device_with(self.hass, "climate/Boiler Бойлер")
        water = find_device_with(self.hass, "sensor/Salt level")
        soft = find_device_with(self.hass, "binary_sensor/Oxidizer board link")
        panel = find_device_with(self.hass, "binary_sensor/Экран в ожидании")
        dev = lambda: sel.DeviceSelector(sel.DeviceSelectorConfig(integration="esphome"))  # noqa: E731
        sch = {}
        for key, found in ((CONF_HEATING_DEVICE, heat), (CONF_WATER_DEVICE, water), (CONF_SOFTENER_DEVICE, soft),
                           ("ventilation_device", find_device_with(self.hass, "binary_sensor/V11 Запрос вентиляции")),
                           (CONF_TPP06_DEVICE, panel)):
            sch[vol.Optional(key, description={"suggested_value": found}) if found else vol.Optional(key)] = dev()
        return self.async_show_form(step_id="user", data_schema=vol.Schema(sch), errors=errors)

    async def async_step_notify(self, user_input: dict[str, Any] | None = None):
        if user_input is not None:
            self._opts.update(user_input)
            return await self.async_step_energy()
        return self.async_show_form(step_id="notify", data_schema=notify_schema(self.hass, {}))

    async def async_step_energy(self, user_input: dict[str, Any] | None = None):
        errors: dict[str, str] = {}
        if user_input is not None:
            errors = _validate_energy(user_input)
            if not errors:
                self._opts.update(user_input)
                return await self.async_step_extras()
        if not self._data.get(CONF_HEATING_DEVICE):
            return await self.async_step_extras()
        return self.async_show_form(step_id="energy", data_schema=energy_schema(user_input or {}), errors=errors)

    async def async_step_extras(self, user_input: dict[str, Any] | None = None):
        if user_input is not None:
            self._opts.update(user_input)
            return self.async_create_entry(title="Бойлерная", data=self._data,
                                           options={**DEFAULT_OPTIONS, **self._opts})
        weather = next(iter(sorted(self.hass.states.async_entity_ids("weather"))), "")
        return self.async_show_form(step_id="extras", data_schema=extras_schema({CONF_WEATHER: weather}),
                                    description_placeholders={"secret": self._data.get(CONF_ALICE_SECRET, "")})

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: config_entries.ConfigEntry):
        return BoilernayaOptionsFlow()


class BoilernayaOptionsFlow(config_entries.OptionsFlow):
    """«Настроить»: меню разделов."""

    def __init__(self) -> None:
        self._new: dict[str, Any] = {}

    @property
    def _cur(self) -> dict[str, Any]:
        return {**DEFAULT_OPTIONS, **self.config_entry.options, **self._new}

    async def async_step_init(self, user_input: dict[str, Any] | None = None):
        return self.async_show_menu(step_id="init", menu_options=["notify", "energy", "zones", "extras", "save"])

    async def async_step_zones(self, user_input: dict[str, Any] | None = None):
        if user_input is not None:
            self._new.update(user_input)
            return await self.async_step_init()
        return self.async_show_form(step_id="zones", data_schema=zones_schema(self._cur))

    async def async_step_notify(self, user_input: dict[str, Any] | None = None):
        if user_input is not None:
            self._new.update(user_input)
            return await self.async_step_init()
        return self.async_show_form(step_id="notify", data_schema=notify_schema(self.hass, self._cur))

    async def async_step_energy(self, user_input: dict[str, Any] | None = None):
        errors: dict[str, str] = {}
        if user_input is not None:
            errors = _validate_energy(user_input)
            if not errors:
                self._new.update(user_input)
                return await self.async_step_init()
        return self.async_show_form(step_id="energy", data_schema=energy_schema(user_input or self._cur),
                                    errors=errors)

    async def async_step_extras(self, user_input: dict[str, Any] | None = None):
        if user_input is not None:
            self._new.update(user_input)
            return await self.async_step_init()
        base = self.hass.config.external_url or "https://<внешний адрес HA>"
        url = f"{base}/api/boilernaya/alice/{self.config_entry.data.get(CONF_ALICE_SECRET, '')}"
        return self.async_show_form(step_id="extras", data_schema=extras_schema(self._cur),
                                    description_placeholders={"skill_url": url})

    async def async_step_save(self, user_input: dict[str, Any] | None = None):
        return self.async_create_entry(title="", data={**self.config_entry.options, **self._new})
