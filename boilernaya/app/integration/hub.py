"""Ядро: поиск сущностей на ESPHome-устройствах и общие помощники."""
from __future__ import annotations

import logging
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, State
from homeassistant.helpers import device_registry as dr, entity_registry as er

from .const import (
    CONF_HEATING_DEVICE,
    CONF_SOFTENER_DEVICE,
    CONF_VENTILATION_DEVICE,
    CONF_WATER_DEVICE,
    DEFAULT_OPTIONS,
    DOMAIN,
)

_LOGGER = logging.getLogger(__name__)

# Внутренние ключи ESPHome не меняем: от них зависят unique_id, панели и OTA.
VENTILATION_ENTITY_NAMES = {
    "select/V02 Режим вентиляции": "Режим вентиляции",
    "number/V03 Свободное сечение воздуховода": "Свободное сечение воздуховода",
    "number/V04 Производительность вентилятора": "Производительность вентилятора",
    "number/V05 Самопроток выключенной вытяжки": "Самопроток выключенной вытяжки",
    "number/V06 Объём помещений": "Объём помещений",
    "number/V07 Длительность работы": "Длительность работы",
    "number/V08 Длительность паузы": "Длительность паузы",
    "number/V09 Начало расписания": "Начало расписания",
    "number/V10 Конец расписания": "Конец расписания",
    "binary_sensor/V11 Запрос вентиляции": "Запрос вентиляции",
    "sensor/V12 Расход вытяжки": "Расход вытяжки",
    "sensor/V13 Расчётная кратность воздухообмена": "Кратность воздухообмена",
    "sensor/V14 Теплопотери на вентиляцию": "Теплопотери на вентиляцию",
    "select/V18 Метод расчёта расхода": "Метод расчёта расхода",
    "number/V19 Порог влажности": "Порог влажности",
    "number/V20 Гистерезис влажности": "Гистерезис влажности",
}


def apply_ventilation_names(hass: HomeAssistant, device_id: str | None) -> None:
    """Дать сущностям понятные имена, сохранив их entity_id и unique_id."""
    if not device_id:
        return
    reg = er.async_get(hass)
    for ent in er.async_entries_for_device(reg, device_id, include_disabled_entities=True):
        name = VENTILATION_ENTITY_NAMES.get(esp_key(ent.unique_id))
        if name and ent.name != name:
            reg.async_update_entity(ent.entity_id, name=name)


def esp_key(unique_id: str | None) -> str | None:
    """unique_id ESPHome вида '<MAC>/0/<домен>/<имя>' -> '<домен>/<имя>'."""
    if not unique_id:
        return None
    parts = unique_id.split("/")
    if len(parts) < 4:
        return None
    return parts[2] + "/" + "/".join(parts[3:])


def device_entity_map(hass: HomeAssistant, device_id: str | None) -> dict[str, str]:
    """'<домен>/<имя на ESP>' -> entity_id для всех сущностей устройства."""
    if not device_id:
        return {}
    reg = er.async_get(hass)
    out: dict[str, str] = {}
    for ent in er.async_entries_for_device(reg, device_id, include_disabled_entities=False):
        key = esp_key(ent.unique_id)
        if key:
            out[key] = ent.entity_id
    return out


def find_device_with(hass: HomeAssistant, marker: str) -> str | None:
    """Найти ESPHome-устройство, у которого есть сущность с ключом marker."""
    reg = er.async_get(hass)
    for ent in reg.entities.values():
        if ent.platform == "esphome" and ent.device_id and esp_key(ent.unique_id) == marker:
            return ent.device_id
    return None


def device_name(hass: HomeAssistant, device_id: str | None) -> str:
    if not device_id:
        return ""
    dev = dr.async_get(hass).async_get(device_id)
    return (dev.name_by_user or dev.name) if dev else ""


class _Safe(dict):
    def __missing__(self, key):
        return "{" + key + "}"


_VAR_RE = __import__("re").compile(r"\{([^{}]*)\}")


def fill(template: str, vals: dict) -> str:
    """Подставить значения в шаблон. Сломать нельзя: неизвестные подстановки
    и одиночные скобки просто убираются."""
    out = _VAR_RE.sub(lambda m: str(vals.get(m.group(1).strip(), "")), str(template or ""))
    out = out.replace("{", "").replace("}", "")
    return " ".join(out.split()) if "\n" not in out else out.strip()


def fnum(state: State | None) -> float | None:
    """Число из состояния или None."""
    if state is None or state.state in ("unknown", "unavailable", ""):
        return None
    try:
        return float(state.state)
    except (TypeError, ValueError):
        return None


class Hub:
    """Общее состояние записи интеграции."""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        self.hass = hass
        self.entry = entry
        self.heat: dict[str, str] = {}
        self.vent: dict[str, str] = {}
        self.water: dict[str, str] = {}
        self.soft: dict[str, str] = {}
        self.own: dict[str, str] = {}
        self.unsubs: list[Any] = []
        self.services: dict[str, Any] = {}   # подсистемы (notifier, load, energy, ...)
        self.live_update = False             # опции меняет переключатель на панели: без перезапуска

    @property
    def opts(self) -> dict[str, Any]:
        return {**DEFAULT_OPTIONS, **self.entry.options}

    def refresh_maps(self) -> None:
        d = self.entry.data
        apply_ventilation_names(self.hass, d.get(CONF_VENTILATION_DEVICE))
        self.heat = device_entity_map(self.hass, d.get(CONF_HEATING_DEVICE))
        self.vent = device_entity_map(self.hass, d.get(CONF_VENTILATION_DEVICE))
        self.water = device_entity_map(self.hass, d.get(CONF_WATER_DEVICE))
        self.soft = device_entity_map(self.hass, d.get(CONF_SOFTENER_DEVICE))
        reg = er.async_get(self.hass)
        prefix = self.entry.entry_id + "_"
        self.own = {ent.unique_id[len(prefix):]: ent.entity_id
                    for ent in er.async_entries_for_config_entry(reg, self.entry.entry_id)
                    if ent.unique_id.startswith(prefix)}
        _LOGGER.debug("Найдено сущностей: отопление %s, вода %s, умягчитель %s",
                      len(self.heat), len(self.water), len(self.soft))

    def h(self, key_or_esp: str) -> str | None:
        """entity_id сущности контроллера отопления по ключу из const.H или по '<домен>/<имя>'."""
        from .const import H
        return self.heat.get(H.get(key_or_esp, key_or_esp))

    def w(self, key_or_esp: str) -> str | None:
        from .const import W
        return self.water.get(W.get(key_or_esp, key_or_esp))

    @property
    def signal_options(self) -> str:
        return f"{DOMAIN}_{self.entry.entry_id}_options"

    def set_option(self, key: str, value: Any) -> None:
        """Изменить одну опцию (переключатель на панели). Перезапуска не будет - см. LIVE_OPTIONS."""
        opts = {**self.entry.options, key: value}
        self.hass.config_entries.async_update_entry(self.entry, options=opts)

    def ws(self, key_or_esp: str) -> str | None:
        """Сущность платы умягчителя."""
        from .const import WS
        return self.soft.get(WS.get(key_or_esp, key_or_esp))

    @property
    def inactive_zones(self) -> set[int]:
        from .const import CONF_INACTIVE_ZONES
        out = set()
        for z in self.opts.get(CONF_INACTIVE_ZONES) or []:
            try:
                out.add(int(z))
            except (TypeError, ValueError):
                continue
        return out

    def zone_active(self, n: int) -> bool:
        return n not in self.inactive_zones

    def zone_name(self, n: int) -> str:
        from .const import ZONES
        names = self.opts.get("zone_names") or {}
        return (names.get(str(n)) or "").strip() or ZONES[n - 1][1]

    def active_faults(self) -> dict[str, str]:
        """Неисправности без неактивных зон: ключ ESP -> имя (с учётом своих названий зон)."""
        from .const import FAULTS, ZONE_OF_FAULT
        off = self.inactive_zones
        out = {}
        for k, v in FAULTS.items():
            z = ZONE_OF_FAULT.get(k)
            if z in off:
                continue
            out[k] = f"{self.zone_name(z)}: неисправность зоны" if z else v
        return out

    def text(self, key: str, **vals) -> tuple[str, str]:
        """Заголовок и текст уведомления: свой шаблон из настроек или стандартный."""
        from .const import NOTIFY_TEXTS
        base = NOTIFY_TEXTS.get(key) or NOTIFY_TEXTS["water"]
        own = (self.opts.get("texts") or {}).get(key) or {}
        title = (own.get("title") or "").strip() or base["title"]
        message = (own.get("message") or "").strip() or base["message"]
        return fill(title, vals), fill(message, vals)

    def water_text(self, title: str, message: str) -> tuple[str, str]:
        """Сообщение платы водоочистки: определить вид события и взять свой или заводской текст."""
        from .logic import parse_water_alert
        key, vals = parse_water_alert(title, message)
        return self.text(key, **vals)

    def state(self, entity_id: str | None) -> State | None:
        return self.hass.states.get(entity_id) if entity_id else None

    def num(self, entity_id: str | None) -> float | None:
        return fnum(self.state(entity_id))

    @property
    def has_heating(self) -> bool:
        return bool(self.entry.data.get(CONF_HEATING_DEVICE))

    @property
    def has_water(self) -> bool:
        return bool(self.entry.data.get(CONF_WATER_DEVICE))

    @property
    def has_ventilation(self) -> bool:
        return bool(self.entry.data.get(CONF_VENTILATION_DEVICE))

    def device_info(self, kind: str) -> dict[str, Any]:
        names = {"heating": "Отопление", "water": "Водоочистка", "ventilation": "Вентиляция",
                 "hub": "Бойлерная"}
        return {
            "identifiers": {(DOMAIN, f"{self.entry.entry_id}_{kind}")},
            "name": names.get(kind, kind),
            "manufacturer": "Бойлерная (DIY)",
            "model": {"heating": "RP2040 + ESP32", "water": "Runxin F63P3 + ESP32",
                      "ventilation": "ESPHome + Home Assistant"}.get(kind, "Hub"),
        }
