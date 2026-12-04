"""Подсистемы: загрузка котла, счётчик энергии, прогноз для RP."""
from __future__ import annotations

from datetime import timedelta
import logging
import time
from typing import Any, Callable

from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers.event import async_track_state_change_event, async_track_time_interval
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import (
    CONF_ENERGY_ENTITY,
    CONF_ENERGY_SOURCE,
    CONF_FORECAST,
    CONF_WEATHER,
    DOMAIN,
    ENERGY_RP,
)
from .hub import Hub, fnum
from .logic import EnergySplit, OnTimeWindow, forecast_inputs, heating_on

_LOGGER = logging.getLogger(__name__)


class LoadTracker:
    """Сколько времени за 24 ч котёл грел дом (запрос тепла без нагрева бойлера)."""

    def __init__(self, hub: Hub) -> None:
        self.hub = hub
        self.hass: HomeAssistant = hub.hass
        self.win = OnTimeWindow(timedelta(hours=24))
        self.store = Store(hub.hass, 1, f"{DOMAIN}.{hub.entry.entry_id}.load")
        self.started = time.time()
        self.listeners: list[Callable[[], None]] = []

    @property
    def value(self) -> float | None:
        if not self.win.intervals and time.time() - self.started < 600:
            return None
        return round(self.win.fraction(time.time()) * 100, 1)

    def _current(self) -> bool | None:
        d = self.hub.state(self.hub.h("demand"))
        c = self.hub.state(self.hub.h("dhw_charging"))
        if not d or d.state not in ("on", "off"):
            return None
        return heating_on(d.state == "on", bool(c and c.state == "on"))

    async def async_start(self) -> None:
        data = await self.store.async_load()
        if data and data.get("intervals"):
            self.win.load(data["intervals"])
        else:
            await self._bootstrap_from_recorder()
        cur = self._current()
        if cur is not None:
            self.win.set(time.time(), cur)
        ents = [e for e in (self.hub.h("demand"), self.hub.h("dhw_charging")) if e]
        if ents:
            self.hub.unsubs.append(async_track_state_change_event(self.hass, ents, self._on_change))
        self.hub.unsubs.append(async_track_time_interval(self.hass, self._tick, timedelta(minutes=5)))

    async def _bootstrap_from_recorder(self) -> None:
        """Первый запуск: восстановить последние 24 ч из истории HA."""
        d_id, c_id = self.hub.h("demand"), self.hub.h("dhw_charging")
        if not d_id:
            return
        try:
            from homeassistant.components.recorder import get_instance, history
            end = dt_util.utcnow()
            start = end - timedelta(hours=24)
            ids = [e for e in (d_id, c_id) if e]
            states = await get_instance(self.hass).async_add_executor_job(
                lambda: history.get_significant_states(
                    self.hass, start, end, ids, None, True, False, False, True))
        except Exception as err:  # noqa: BLE001
            _LOGGER.debug("История для загрузки котла недоступна: %s", err)
            return
        ev: list[tuple[float, str, str]] = []
        for eid, lst in states.items():
            for s in lst:
                st = s.state if hasattr(s, "state") else s.get("state")
                lu = s.last_updated if hasattr(s, "last_updated") else s.get("last_updated")
                ts = lu.timestamp() if hasattr(lu, "timestamp") else float(lu)
                ev.append((ts, eid, st))
        ev.sort()
        cur = {d_id: "off", c_id: "off"}
        for ts, eid, st in ev:
            if st not in ("on", "off"):
                continue
            cur[eid] = st
            self.win.set(ts, heating_on(cur.get(d_id) == "on", cur.get(c_id) == "on"))

    @callback
    def _on_change(self, _ev: Event) -> None:
        cur = self._current()
        if cur is not None:
            self.win.set(time.time(), cur)
        self._notify()

    async def _tick(self, _now) -> None:
        self.win.prune(time.time())
        await self.store.async_save({"intervals": self.win.dump()})
        self._notify()
        notifier = self.hub.services.get("notifier")
        if notifier:
            await notifier.check_load(self.value)

    def _notify(self) -> None:
        for cb in self.listeners:
            cb()

    async def async_stop(self) -> None:
        await self.store.async_save({"intervals": self.win.dump()})


class EnergyCounter:
    """Энергия отопления/ГВС: косвенная с RP или по счётчику из HA (RS485/умный счётчик)."""

    def __init__(self, hub: Hub) -> None:
        self.hub = hub
        self.hass = hub.hass
        self.split = EnergySplit()
        self.store = Store(hub.hass, 1, f"{DOMAIN}.{hub.entry.entry_id}.energy")
        self.listeners: list[Callable[[], None]] = []

    @property
    def source(self) -> str:
        return self.hub.opts.get(CONF_ENERGY_SOURCE) or ENERGY_RP

    def values(self) -> tuple[float | None, float | None]:
        if self.source == ENERGY_RP:
            return self.hub.num(self.hub.h("energy_heat")), self.hub.num(self.hub.h("energy_dhw"))
        return round(self.split.heat, 3), round(self.split.dhw, 3)

    async def async_start(self) -> None:
        data = await self.store.async_load() or {}
        self.split.heat = float(data.get("heat", 0.0))
        self.split.dhw = float(data.get("dhw", 0.0))
        self.split.last_total = data.get("last_total")
        ents = [self.hub.h("energy_heat"), self.hub.h("energy_dhw")]
        meter = self.hub.opts.get(CONF_ENERGY_ENTITY)
        if self.source != ENERGY_RP and meter:
            ents.append(meter)
        ents = [e for e in ents if e]
        if ents:
            self.hub.unsubs.append(async_track_state_change_event(self.hass, ents, self._on_change))
        self.hub.unsubs.append(async_track_time_interval(self.hass, self._save, timedelta(minutes=10)))

    @callback
    def _on_change(self, ev: Event) -> None:
        meter = self.hub.opts.get(CONF_ENERGY_ENTITY)
        if self.source != ENERGY_RP and ev.data["entity_id"] == meter:
            st = ev.data.get("new_state")
            total = fnum(st)
            if total is not None and st is not None and \
                    str(st.attributes.get("unit_of_measurement", "kWh")).lower() == "wh":
                total /= 1000
            c = self.hub.state(self.hub.h("dhw_charging"))
            self.split.update(total, bool(c and c.state == "on"))
        for cb in self.listeners:
            cb()

    async def _save(self, _now=None) -> None:
        await self.store.async_save({"heat": self.split.heat, "dhw": self.split.dhw,
                                     "last_total": self.split.last_total})

    async def async_stop(self) -> None:
        await self._save()


class ForecastFeeder:
    """Раз в 30 минут передаёт на контроллер ожидаемое изменение улицы и ветер."""

    def __init__(self, hub: Hub) -> None:
        self.hub = hub
        self.hass = hub.hass
        self.last: dict[str, Any] = {}

    async def async_start(self) -> None:
        self.hub.unsubs.append(async_track_time_interval(self.hass, self.run, timedelta(minutes=30)))
        self.hass.async_create_task(self.run())

    async def run(self, _now=None) -> None:
        o = self.hub.opts
        weather = o.get(CONF_WEATHER)
        if not o.get(CONF_FORECAST) or not weather or not self.hass.states.get(weather):
            return
        try:
            resp = await self.hass.services.async_call(
                "weather", "get_forecasts", {"type": "hourly"},
                target={"entity_id": weather}, blocking=True, return_response=True)
        except Exception as err:  # noqa: BLE001
            _LOGGER.debug("Прогноз недоступен: %s", err)
            return
        fc = (resp or {}).get(weather, {}).get("forecast") or []
        unit = self.hass.states.get(weather).attributes.get("wind_speed_unit", "km/h")
        delta, wind_ahead = forecast_inputs(fc, dt_util.now(), unit)
        ws = self.hass.states.get(weather).attributes.get("wind_speed")
        from .logic import WIND_TO_MS
        wind_now = round(float(ws) * WIND_TO_MS.get(unit, 1.0), 1) if isinstance(ws, (int, float)) else None
        self.last = {"delta": delta, "wind_now": wind_now, "wind_ahead": wind_ahead}
        for key, val in (("fc_delta", delta), ("wind_now", wind_now), ("wind_ahead", wind_ahead)):
            eid = self.hub.h(key)
            if eid and val is not None:
                await self.hass.services.async_call("number", "set_value", {"entity_id": eid, "value": val})


class CostTracker:
    """Расход и стоимость за сегодня и за месяц (по выбранному счётчику энергии)."""

    def __init__(self, hub: Hub, energy: EnergyCounter) -> None:
        self.hub = hub
        self.energy = energy
        self.store = Store(hub.hass, 1, f"{DOMAIN}.{hub.entry.entry_id}.costs")
        self.base: dict[str, Any] = {}

    def tariff(self) -> float | None:
        from .const import CONF_TARIFF
        t = float(self.hub.opts.get(CONF_TARIFF) or 0)
        if t > 0:
            return t
        p = self.hub.num(self.hub.h("price"))
        return p if p and p > 0 else None

    def _total(self) -> float | None:
        h, d = self.energy.values()
        return None if h is None or d is None else h + d

    def _roll(self) -> None:
        now = dt_util.now()
        tot = self._total()
        if tot is None:
            return
        b = self.base
        day, month = now.strftime("%Y-%m-%d"), now.strftime("%Y-%m")
        last = b.get("last_total")
        if last is not None:
            if b.get("reset_from") and tot >= 0.9 * b["reset_from"]:
                # «сброс» оказался сбоем: счётчик вернулся к прежнему значению
                for k in ("day_total", "month_total"):
                    if k in b:
                        b[k] += b["reset_from"]
                b.pop("reset_from", None)
            elif last > 1 and tot < 0.5 * last:
                # счётчик обнулили (кнопка «сбросить»): счёт пошёл с нуля, накопленное сохраняем
                for k in ("day_total", "month_total"):
                    if k in b:
                        b[k] -= last
                b["reset_from"] = last
            # небольшой откат после перезагрузки RP (не успел сохранить) - не сброс, игнорируем
        if b.get("day") != day:
            b["day"], b["day_total"] = day, tot
            b.pop("reset_from", None)
        if b.get("month") != month:
            b["month"], b["month_total"] = month, tot
        b["last_total"] = tot

    def kwh_today(self) -> float | None:
        self._roll()
        tot = self._total()
        return None if tot is None or "day_total" not in self.base else round(tot - self.base["day_total"], 2)

    def kwh_month(self) -> float | None:
        self._roll()
        tot = self._total()
        return None if tot is None or "month_total" not in self.base else round(tot - self.base["month_total"], 2)

    def today(self) -> float | None:
        k, t = self.kwh_today(), self.tariff()
        return None if k is None or t is None else round(k * t, 0)

    def month(self) -> float | None:
        k, t = self.kwh_month(), self.tariff()
        return None if k is None or t is None else round(k * t, 0)

    async def async_start(self) -> None:
        self.base = await self.store.async_load() or {}
        if not self.base.get("hist3") and self.energy.source == ENERGY_RP:
            await self._bootstrap_from_recorder()
        self._roll()
        self.hub.unsubs.append(async_track_time_interval(self.hub.hass, self._save, timedelta(minutes=10)))

    async def _change_since(self, start) -> float | None:
        """Сколько кВт·ч набежало с момента start (статистика HA, сбросы счётчика учтены)."""
        ids = [e for e in (self.hub.h("energy_heat"), self.hub.h("energy_dhw")) if e]
        if len(ids) != 2:
            return None
        from homeassistant.components.recorder import get_instance
        from homeassistant.components.recorder.statistics import statistic_during_period
        hass = self.hub.hass
        tot = 0.0
        for eid in ids:
            res = await get_instance(hass).async_add_executor_job(
                statistic_during_period, hass, start, None, eid, {"change"}, None)
            ch = (res or {}).get("change")
            if ch is None:
                return None
            tot += float(ch)
        return tot

    async def _bootstrap_from_recorder(self) -> None:
        """Первый запуск: восстановить расход с начала суток и месяца по статистике HA."""
        now = dt_util.now()
        cur = self._total()
        if cur is None:
            return
        day0 = dt_util.start_of_local_day(now)
        month0 = dt_util.start_of_local_day(now.replace(day=1))
        try:
            d = await self._change_since(day0)
            m = await self._change_since(month0)
        except Exception as err:  # noqa: BLE001
            _LOGGER.debug("Статистика энергии недоступна: %s", err)
            return
        if d is not None and 0 <= d:
            self.base["day"], self.base["day_total"] = now.strftime("%Y-%m-%d"), cur - d
        if m is not None and 0 <= m:
            self.base["month"], self.base["month_total"] = now.strftime("%Y-%m"), cur - m
        self.base["hist3"] = True

    async def _save(self, _now=None) -> None:
        self._roll()
        await self.store.async_save(self.base)

    async def async_stop(self) -> None:
        await self._save()
