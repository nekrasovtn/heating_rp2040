"""Приём локального журнала вентиляции и выдача его графикам панели."""
from __future__ import annotations

import logging
import math
import time

from homeassistant.core import callback
from homeassistant.helpers.event import async_call_later
from homeassistant.helpers.storage import Store

from .const import CONF_VENTILATION_DEVICE, DOMAIN

_LOGGER = logging.getLogger(__name__)
EVENT = "esphome.boilernaya_vent_history"


def _number(value) -> float | None:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


class VentilationHistory:
    def __init__(self, hub) -> None:
        self.hub = hub
        self.rows: dict[int, dict[str, float]] = {}
        self.store = Store(hub.hass, 1, f"{DOMAIN}.{hub.entry.entry_id}.vent_history")
        self._unsub = None
        self._save_timer = None
        self._sync_timer = None

    async def async_start(self) -> None:
        saved = await self.store.async_load() or {}
        for hour, row in (saved.get("rows") or {}).items():
            try:
                clean = {key: value for key in ("flow", "ach", "loss", "run_seconds")
                         if (value := _number(row.get(key))) is not None}
                if clean:
                    self.rows[int(hour)] = clean
            except (TypeError, ValueError, AttributeError):
                continue
        self._unsub = self.hub.hass.bus.async_listen(EVENT, self._event)
        # ESPHome мог подключиться раньше этой интеграции: просим повторить выгрузку.
        self._sync_timer = async_call_later(self.hub.hass, 15, self.async_request_sync)

    async def async_request_sync(self, _now=None) -> None:
        self._sync_timer = None
        services = self.hub.hass.services.async_services().get("esphome", {})
        service = next((name for name in services if name.endswith("_vent_history_send")), None)
        if service:
            try:
                await self.hub.hass.services.async_call("esphome", service, {})
            except Exception as err:  # плата может быть временно недоступна
                _LOGGER.debug("Журнал вентиляции пока не запрошен: %s", err)

    async def async_stop(self) -> None:
        if self._unsub:
            self._unsub()
            self._unsub = None
        if self._save_timer:
            self._save_timer()
            self._save_timer = None
        if self._sync_timer:
            self._sync_timer()
            self._sync_timer = None
        await self._save()

    @callback
    def _event(self, event) -> None:
        data = event.data
        if data.get("device_id") != self.hub.entry.data.get(CONF_VENTILATION_DEVICE):
            return
        try:
            hour = int(int(data["hour"]) // 3600)
        except (KeyError, TypeError, ValueError):
            return
        row = {key: value for key in ("flow", "ach", "loss", "run_seconds")
               if (value := _number(data.get(key))) is not None}
        if not row:
            return
        self.rows[hour] = row
        cutoff = int(time.time() // 3600) - 720
        self.rows = {h: values for h, values in self.rows.items() if h >= cutoff}
        if self._save_timer is None:
            self._save_timer = async_call_later(self.hub.hass, 30, self._delayed_save)

    async def _delayed_save(self, _now=None) -> None:
        self._save_timer = None
        await self._save()

    async def _save(self) -> None:
        if self.rows:
            await self.store.async_save({"rows": {str(h): row for h, row in self.rows.items()}})

    def points(self, entity_id: str, hours: int) -> list[list[float]]:
        key = next((key for key, eid in self.hub.vent.items() if eid == entity_id), "")
        metric = "flow" if key.startswith("sensor/V12 ") else \
                 "ach" if key.startswith("sensor/V13 ") else \
                 "loss" if key.startswith("sensor/V14 ") else None
        own = getattr(self.hub, "own", {})
        if entity_id == own.get("ventilation_heat_loss"):
            metric = "loss"
        if not metric:
            return []
        oldest = int(time.time() // 3600) - max(1, min(int(hours), 720))
        return [[hour * 3600000, row[metric]] for hour, row in sorted(self.rows.items())
                if hour >= oldest and metric in row]
