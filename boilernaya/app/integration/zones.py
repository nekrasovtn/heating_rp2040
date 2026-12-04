"""Неактивные зоны: выключить зону на контроллере и спрятать её сущности."""
from __future__ import annotations

import logging

from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.storage import Store

from .const import DOMAIN, ZONES, zone_entity_keys
from .hub import Hub

_LOGGER = logging.getLogger(__name__)


async def async_apply_zones(hub: Hub) -> None:
    """Привести контроллер и реестр сущностей к списку неактивных зон из настроек.

    Зону, ставшую неактивной, выключаем (climate -> off: RP 6.8+ закрывает клапан и
    исключает её из расчётов) и прячем её сущности. Зону, снова ставшую активной,
    включаем и показываем. Сущности, спрятанные пользователем вручную, не трогаем.
    """
    if not hub.has_heating:
        return
    hass = hub.hass
    store = Store(hass, 1, f"{DOMAIN}.{hub.entry.entry_id}.zones")
    data = await store.async_load() or {}
    applied = set(data.get("inactive", []))
    want = hub.inactive_zones
    reg = er.async_get(hass)
    for n in range(1, len(ZONES) + 1):
        keys = zone_entity_keys(hub.heat.keys(), n)
        inactive = n in want
        for k in keys:
            ent = reg.async_get(hub.heat[k])
            if not ent:
                continue
            if inactive and ent.hidden_by is None:
                reg.async_update_entity(ent.entity_id, hidden_by=er.RegistryEntryHider.INTEGRATION)
            elif not inactive and ent.hidden_by == er.RegistryEntryHider.INTEGRATION:
                reg.async_update_entity(ent.entity_id, hidden_by=None)
        clim = hub.heat.get(f"climate/{ZONES[n - 1][0]} {ZONES[n - 1][1]}")
        if clim and (ent := reg.async_get(clim)):
            own = hub.zone_name(n)
            want_name = None if own == ZONES[n - 1][1] else own
            if ent.name != want_name and (ent.name is None or ent.name in (data.get("names") or {}).values()
                                          or want_name is not None):
                reg.async_update_entity(clim, name=want_name)
        st = hass.states.get(clim) if clim else None
        if not st:
            continue
        try:
            if inactive and st.state != "off":
                await hass.services.async_call("climate", "set_hvac_mode",
                                               {"entity_id": clim, "hvac_mode": "off"}, blocking=True)
            elif not inactive and n in applied and st.state == "off":
                await hass.services.async_call("climate", "set_hvac_mode",
                                               {"entity_id": clim, "hvac_mode": "heat"}, blocking=True)
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("Не удалось переключить зону %s: %s", n, err)
    await store.async_save({"inactive": sorted(want),
                            "names": {str(n): hub.zone_name(n) for n in range(1, len(ZONES) + 1)}})
