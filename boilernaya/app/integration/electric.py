"""Фазы электросети для экрана схемы (модульная система).

Пользователь выбирает в приложении («Энергия» → «Фазы на экране схемы») датчики напряжения и
тока трёх фаз. Компонент передаёт их в ESP отопления (числа «EL1..EL6», прошивка ESP 3.19+),
модуль логики забирает их с шины и отдаёт экрану схемы (вкладка «Котельная» и продвинутый вид).
Значение старше 15 минут ESP считает устаревшим - на экране будет «—».
"""
from __future__ import annotations

from datetime import timedelta
import logging

from homeassistant.core import callback
from homeassistant.helpers.event import async_track_state_change_event, async_track_time_interval

_LOGGER = logging.getLogger(__name__)

# опция -> ключ числа в ESP (const.H)
EL_OPTS = [("el_v1", "el_v1"), ("el_v2", "el_v2"), ("el_v3", "el_v3"),
           ("el_a1", "el_a1"), ("el_a2", "el_a2"), ("el_a3", "el_a3")]


class ElectricFeeder:
    def __init__(self, hub) -> None:
        self.hub = hub
        self.hass = hub.hass
        self._unsub = None

    def _src(self) -> dict[str, str]:
        o = self.hub.opts
        return {k: o.get(k) for k, _ in EL_OPTS if o.get(k)}

    async def async_start(self) -> None:
        self.hub.unsubs.append(async_track_time_interval(self.hass, self.run, timedelta(seconds=60)))
        self._watch()
        self.hass.async_create_task(self.run())

    def _watch(self) -> None:
        if self._unsub:
            self._unsub()
            self._unsub = None
        ids = list(self._src().values())
        if ids:
            @callback
            def _ch(_ev) -> None:
                self.hass.async_create_task(self.run())
            self._unsub = async_track_state_change_event(self.hass, ids, _ch)
            self.hub.unsubs.append(lambda: self._unsub and self._unsub())

    async def run(self, _now=None) -> None:
        src = self._src()
        for opt, key in EL_OPTS:
            eid_src, eid_dst = src.get(opt), self.hub.h(key)
            if not eid_src or not eid_dst or self.hass.states.get(eid_dst) is None:
                continue
            st = self.hass.states.get(eid_src)
            try:
                val = float(st.state) if st else None
            except (TypeError, ValueError):
                val = None
            if val is None:
                continue
            unit = (st.attributes.get("unit_of_measurement") or "").lower()
            if unit == "kv":
                val *= 1000
            elif unit == "ma":
                val /= 1000
            cur = self.hass.states.get(eid_dst)
            try:
                if cur and abs(float(cur.state) - val) < (0.5 if opt.startswith("el_v") else 0.05):
                    continue
            except (TypeError, ValueError):
                pass
            try:
                await self.hass.services.async_call("number", "set_value", {"entity_id": eid_dst, "value": round(val, 1)})
            except Exception as err:  # noqa: BLE001
                _LOGGER.debug("Фаза %s не передана: %s", opt, err)
