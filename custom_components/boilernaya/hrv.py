"""One-way telemetry. HA cannot operate the heater or override a local interlock."""
from __future__ import annotations

import asyncio
from datetime import timedelta
import logging
import math
import time

_LOGGER = logging.getLogger(__name__)
# R1, UTC, signed tenths. Order is the enum in ventilation::Hrv.
FIELDS = ("outside", "inlet", "supply", "extract", "discharge", "qs", "qe",
          "return", "permit", "frost", "contact", "filter_s", "filter_e")
UNITS = {**dict.fromkeys(("outside", "inlet", "supply", "extract", "discharge", "return"), ("°C", "℃")),
         **dict.fromkeys(("qs", "qe"), ("m³/h", "m³/ч", "m3/h", "м³/ч")),
         "filter_s": ("Pa", "Па"), "filter_e": ("Pa", "Па")}


def value(state, field, now):
    if state is None:
        return 999999
    reported = getattr(state, "last_reported", None) or state.last_updated
    if not -3 <= now - reported.timestamp() <= 300:
        return 999999
    if field not in UNITS:
        return {"on": 10, "off": 0}.get(state.state, 999999)
    if state.attributes.get("unit_of_measurement") not in UNITS[field]:
        return 999999
    try:
        n = float(state.state)
    except (ValueError, TypeError):
        return 999999
    low, high = (0, 5000) if field in ("qs", "qe", "filter_s", "filter_e") else (-60, 120)
    return round(n * 10) if math.isfinite(n) and low <= n <= high else 999999


def packet(hub, stamp):
    opts = hub.opts
    fields = [value(hub.state(opts.get(f"hrv_{k}_entity")), k, stamp) for k in FIELDS]
    # A configured but unavailable contact must not revert to temperature control.
    if opts.get("hrv_contact_entity") and fields[10] == 999999:
        fields[8] = 999999
    return ",".join(map(str, ["R1", stamp, *fields]))


class RecoveryBridge:
    def __init__(self, hub):
        self.hub = hub
        self.busy = False

    async def async_start(self):
        from homeassistant.helpers.event import async_track_time_interval
        self.hub.entry.async_on_unload(async_track_time_interval(
            self.hub.hass, self.run, timedelta(seconds=15)))

    async def run(self, _now=None):
        hub = self.hub
        mode = hub.state(hub.vent.get("select/R01 Преднагрев"))
        if self.busy or not mode or mode.state in ("Выключено", "unknown", "unavailable"):
            return
        self.busy = True
        try:
            now = int(time.time())
            dst = hub.vent.get("text/R08 Датчики установки")
            if dst:
                await self._send(dst, packet(hub, now))
            # R18 is the result of the previous ESP cycle. Forward only a live result.
            heat = hub.h("text/A13 Вентиляция: сигнал")
            if heat and hub.opts.get("hrv_share") and not hub.num(hub.h("number/A12 Вентиляция: адрес RTU")):
                eid = hub.vent.get("sensor/R18 Запрос тепла")
                signal, state = hub.num(eid), hub.state(eid)
                reported = getattr(state, "last_reported", None) or getattr(state, "last_updated", None)
                live = reported and -3 <= now - reported.timestamp() <= 20
                code = int(signal) if live and signal in (1, 2, 3) else 0
                await self._send(heat, f"V1,{now},{code}")
        except Exception:
            _LOGGER.warning("Нет подтверждения передачи данных рекуператора", exc_info=True)
        finally:
            self.busy = False

    async def _send(self, eid, payload):
        async with asyncio.timeout(5):
            await self.hub.hass.services.async_call(
                "text", "set_value", {"entity_id": eid, "value": payload}, blocking=True)
