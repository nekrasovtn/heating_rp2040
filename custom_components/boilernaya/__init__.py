"""Бойлерная: отопление (RP2040 + ESP32) и водоочистка (Runxin + ESP32) в одной интеграции.

Вся логика регулирования живёт в контроллерах: RP2040 греет дом и без HA, «мозг»
водоочистки на ESP считает соль/картриджи/регенерации сам. Интеграция - это
настройка, уведомления, учёт энергии, прогноз для упреждения, Алиса и обновление
прошивки RP. Если HA пропадёт, отопление и вода продолжат работать.
"""
from __future__ import annotations

import logging

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.event import async_call_later

from .alice import AliceScenarios, AliceSkillView
from .api import async_register as async_register_api
from .const import DOMAIN, LIVE_OPTIONS, PLATFORMS
from .hub import Hub
from .notifier import Notifier
from .weather import WeatherFeeder
from .electric import ElectricFeeder
from .gas import GasCalib
from .services_core import (
    BoilerPower,
    EnergyCounter,
    HouseMeter,
    LoadTracker,
    PeriodTracker,
    RegenCounter,
    async_import_cost_history,
)
from .zones import async_apply_zones

_LOGGER = logging.getLogger(__name__)
_VIEW_KEY = f"{DOMAIN}_view"
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)


async def async_setup(hass: HomeAssistant, config) -> bool:
    async_register_api(hass)     # команды для приложения работают и до настройки
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    async_register_api(hass)
    hub = Hub(hass, entry)
    hub.refresh_maps()
    entry.runtime_data = hub
    hub.services["_opts"] = dict(entry.options)
    hub.services["_data"] = dict(entry.data)

    notifier = Notifier(hub)
    hub.services["notifier"] = notifier
    starts = []
    if hub.has_ventilation:
        from .hrv import RecoveryBridge
        hub.services["hrv"] = RecoveryBridge(hub)
        starts.append("hrv")
        from .vent_history import VentilationHistory
        hub.services["vent_history"] = VentilationHistory(hub)
        starts.append("vent_history")
    if hub.has_heating:
        energy = EnergyCounter(hub)
        hub.services.update({
            "load": LoadTracker(hub),
            "energy": energy,
            "costs": PeriodTracker(hub, "costs", lambda: _sum(energy.values()), energy.stat_ids,
                                   scale=energy.stat_scale()),
            "gas": GasCalib(hub),
            "forecast": WeatherFeeder(hub),
            "boiler_power": BoilerPower(hub),
            "electric": ElectricFeeder(hub),
        })
        house = HouseMeter(hub)
        hub.services["house"] = house
        hub.services["house_period"] = PeriodTracker(hub, "house", house.total, house.stat_ids)
        starts += ["load", "energy", "gas", "costs", "forecast", "boiler_power", "house", "house_period", "electric"]
    if hub.has_water:
        hub.services.update({
            "water_ox": PeriodTracker(hub, "water_ox", lambda: hub.num(hub.w("water_used")),
                                      lambda: [e for e in [hub.w("water_used")] if e], watch=True),
            "water_so": PeriodTracker(hub, "water_so", lambda: hub.num(hub.ws("water_used")),
                                      lambda: [e for e in [hub.ws("water_used")] if e], watch=True),
            "septic": PeriodTracker(hub, "septic", lambda: hub.num(hub.w("septic_total")),
                                    lambda: [e for e in [hub.w("septic_total")] if e], watch=True,
                                    repair=1),   # 05.12.2026: двойной сброс счётчика септика задвоил сутки/месяц
            "regen_ox": RegenCounter(hub, "regen_ox", lambda: hub.w("ox_regenerating")),
            "regen_so": RegenCounter(hub, "regen_so", lambda: hub.ws("regenerating")),
        })
        starts += ["water_ox", "water_so", "septic", "regen_ox", "regen_so"]
    for key in starts:
        try:
            await hub.services[key].async_start()
        except Exception:  # noqa: BLE001 - одна подсистема не должна ронять остальные
            _LOGGER.exception("Подсистема %s не запустилась", key)
    await notifier.async_load_water_data()
    notifier.start()
    AliceScenarios(hub).start()

    if not hass.data.get(_VIEW_KEY):
        hass.http.register_view(AliceSkillView(hass))
        hass.data[_VIEW_KEY] = True

    from .screens import Screens
    if entry == hass.config_entries.async_entries(DOMAIN)[0]:
        screens = Screens(hass, entry)
        await screens.start(entry)
        hub.services["moy_screens"] = screens
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)

    # после обновления прошивки ESP появляются новые сущности - сразу находим их (без перезапуска)
    from homeassistant.core import callback as _cb
    from homeassistant.helpers import entity_registry as _er

    @_cb
    def _entity_created(event) -> None:
        if event.data.get("action") == "create":
            hub.refresh_maps()
    entry.async_on_unload(hass.bus.async_listen(_er.EVENT_ENTITY_REGISTRY_UPDATED, _entity_created))
    entry.async_on_unload(entry.add_update_listener(_updated))
    if hub.has_heating:
        async def _import(_now=None) -> None:
            try:
                await async_import_cost_history(hub)
            except Exception:  # noqa: BLE001
                _LOGGER.exception("Не удалось восстановить историю расходов")
        entry.async_on_unload(async_call_later(hass, 60, _import))
    try:
        from .panel import async_setup_panels
        await async_setup_panels(hass, hub)
    except Exception:  # noqa: BLE001
        _LOGGER.exception("Не удалось зарегистрировать панели")
    try:
        await async_apply_zones(hub)
    except Exception:  # noqa: BLE001
        _LOGGER.exception("Не удалось применить неактивные зоны")
    _LOGGER.info("Бойлерная запущена: отопление %s, водоочистка %s", hub.has_heating, hub.has_water)
    return True


def _sum(vals) -> float | None:
    h, d = vals
    return None if h is None or d is None else h + d


async def _updated(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Опции изменились: мелочи (переключатели на панелях) применяем сразу, остальное - перезапуск."""
    hub: Hub = entry.runtime_data
    old_o, old_d = hub.services.get("_opts", {}), hub.services.get("_data", {})
    new_o = dict(entry.options)
    changed = {k for k in set(old_o) | set(new_o) if old_o.get(k) != new_o.get(k)}
    if dict(entry.data) == old_d and changed <= LIVE_OPTIONS:
        hub.services["_opts"] = new_o
        async_dispatcher_send(hass, hub.signal_options)
        return
    await hass.config_entries.async_reload(entry.entry_id)


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    hub: Hub = entry.runtime_data
    ok = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    from .panel import async_remove_panels
    async_remove_panels(hass)
    for unsub in hub.unsubs:
        unsub()
    hub.unsubs.clear()
    hub.services["notifier"].stop()
    for key, svc in hub.services.items():
        if not key.startswith("_") and hasattr(svc, "async_stop"):
            try:
                await svc.async_stop()
            except Exception:  # noqa: BLE001
                _LOGGER.exception("Подсистема %s не остановилась", key)
    return ok
