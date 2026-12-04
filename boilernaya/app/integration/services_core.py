"""Подсистемы: загрузка котла, счётчик энергии, прогноз для RP."""
from __future__ import annotations

from datetime import timedelta
import logging
import time
from typing import Any, Callable

from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers.event import (
    async_call_later,
    async_track_state_change_event,
    async_track_time_interval,
)
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import (
    CONF_AUTO_STAGE,
    CONF_BOILER_METERS,
    CONF_BOILER_POWER,
    CONF_ENERGY_ENTITY,
    CONF_ENERGY_SOURCE,
    CONF_FORECAST,
    CONF_HOUSE_METERS,
    CONF_HOUSE_POWER,
    CONF_TARIFF,
    CONF_WEATHER,
    DOMAIN,
    ENERGY_RP,
)
from .hub import Hub, fnum
from .logic import (
    MultiAccumulator,
    OnTimeWindow,
    PeriodBase,
    StageDetector,
    count_recent,
    forecast_inputs,
    heating_on,
)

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


def _kwh(state) -> float | None:
    """Показание счётчика в кВт·ч (Wh переводим)."""
    v = fnum(state)
    if v is not None and state is not None and \
            str(state.attributes.get("unit_of_measurement", "kWh")).lower() == "wh":
        v /= 1000
    return v


def _kw(state) -> float | None:
    """Мощность в кВт (W переводим)."""
    v = fnum(state)
    if v is not None and state is not None and \
            str(state.attributes.get("unit_of_measurement", "W")).lower() == "w":
        v /= 1000
    return v


def _listify(v) -> list[str]:
    if not v:
        return []
    return [v] if isinstance(v, str) else [x for x in v if x]


class EnergyCounter:
    """Энергия котла: отопление/ГВС. Косвенно с RP или по счётчикам из HA (фазы суммируются)."""

    def __init__(self, hub: Hub) -> None:
        self.hub = hub
        self.hass = hub.hass
        self.acc = MultiAccumulator(split=True)
        self.store = Store(hub.hass, 1, f"{DOMAIN}.{hub.entry.entry_id}.energy")
        self.listeners: list[Callable[[], None]] = []
        self.rub = {"heat": 0.0, "dhw": 0.0}      # накопленные расходы, ₽ (для графиков по дням)
        self._prev: tuple[float, float] | None = None

    @property
    def source(self) -> str:
        return self.hub.opts.get(CONF_ENERGY_SOURCE) or ENERGY_RP

    @property
    def meters(self) -> list[str]:
        o = self.hub.opts
        return _listify(o.get(CONF_BOILER_METERS)) or _listify(o.get(CONF_ENERGY_ENTITY))

    def values(self) -> tuple[float | None, float | None]:
        if self.source == ENERGY_RP:
            return self.hub.num(self.hub.h("energy_heat")), self.hub.num(self.hub.h("energy_dhw"))
        return round(self.acc.heat, 3), round(self.acc.dhw, 3)

    def stat_ids(self) -> list[str]:
        """Сущности, по статистике которых можно восстановить расход за сутки/месяц."""
        if self.source == ENERGY_RP:
            return [e for e in (self.hub.h("energy_heat"), self.hub.h("energy_dhw")) if e]
        return self.meters

    async def async_start(self) -> None:
        data = await self.store.async_load() or {}
        if "acc" in data:
            self.acc.load(data["acc"])
        else:   # данные 0.1: только суммы
            self.acc.heat = float(data.get("heat", 0.0))
            self.acc.dhw = float(data.get("dhw", 0.0))
        self.rub = {"heat": float((data.get("rub") or {}).get("heat", 0.0)),
                    "dhw": float((data.get("rub") or {}).get("dhw", 0.0))}
        ents = [self.hub.h("energy_heat"), self.hub.h("energy_dhw")]
        if self.source != ENERGY_RP:
            ents += self.meters
            for m in self.meters:            # базовые значения, чтобы не терять первое приращение
                if m not in self.acc.last and (v := _kwh(self.hass.states.get(m))) is not None:
                    self.acc.last[m] = v
        ents = [e for e in ents if e]
        h, d = self.values()
        self._prev = (h, d) if h is not None and d is not None else None
        if ents:
            self.hub.unsubs.append(async_track_state_change_event(self.hass, ents, self._on_change))
        self.hub.unsubs.append(async_track_time_interval(self.hass, self._save, timedelta(minutes=10)))

    def _tariff(self) -> float | None:
        t = float(self.hub.opts.get(CONF_TARIFF) or 0)
        if t > 0:
            return t
        p = self.hub.num(self.hub.h("price"))
        return p if p and p > 0 else None

    @callback
    def _on_change(self, ev: Event) -> None:
        eid = ev.data["entity_id"]
        if self.source != ENERGY_RP and eid in self.meters:
            c = self.hub.state(self.hub.h("dhw_charging"))
            self.acc.update(eid, _kwh(ev.data.get("new_state")), bool(c and c.state == "on"))
        h, d = self.values()
        if h is not None and d is not None:
            if self._prev is not None and (t := self._tariff()):
                for k, cur, old in (("heat", h, self._prev[0]), ("dhw", d, self._prev[1])):
                    delta = cur - old
                    if 0 < delta < 50:
                        self.rub[k] += delta * t
            self._prev = (h, d)
        for cb in self.listeners:
            cb()

    async def _save(self, _now=None) -> None:
        await self.store.async_save({"acc": self.acc.dump(), "rub": self.rub})

    async def async_stop(self) -> None:
        await self._save()


class HouseMeter:
    """Счётчик на вводе в дом (фазы суммируются) и мощность сейчас."""

    def __init__(self, hub: Hub) -> None:
        self.hub = hub
        self.hass = hub.hass
        self.acc = MultiAccumulator()
        self.rub = 0.0
        self.store = Store(hub.hass, 1, f"{DOMAIN}.{hub.entry.entry_id}.house")
        self.listeners: list[Callable[[], None]] = []

    @property
    def meters(self) -> list[str]:
        return _listify(self.hub.opts.get(CONF_HOUSE_METERS))

    @property
    def configured(self) -> bool:
        return bool(self.meters)

    def total(self) -> float | None:
        return round(self.acc.total, 3) if self.configured else None

    def power(self) -> float | None:
        vals = [_kw(self.hass.states.get(e)) for e in _listify(self.hub.opts.get(CONF_HOUSE_POWER))]
        vals = [v for v in vals if v is not None]
        return round(sum(vals), 2) if vals else None

    def stat_ids(self) -> list[str]:
        return self.meters

    async def async_start(self) -> None:
        data = await self.store.async_load() or {}
        self.acc.load(data.get("acc"))
        self.rub = float(data.get("rub", 0.0))
        for m in self.meters:
            if m not in self.acc.last and (v := _kwh(self.hass.states.get(m))) is not None:
                self.acc.last[m] = v
        ents = self.meters + _listify(self.hub.opts.get(CONF_HOUSE_POWER))
        if ents:
            self.hub.unsubs.append(async_track_state_change_event(self.hass, ents, self._on_change))
        self.hub.unsubs.append(async_track_time_interval(self.hass, self._save, timedelta(minutes=10)))

    @callback
    def _on_change(self, ev: Event) -> None:
        eid = ev.data["entity_id"]
        if eid in self.meters:
            d = self.acc.update(eid, _kwh(ev.data.get("new_state")))
            t = self.hub.services["energy"]._tariff() if "energy" in self.hub.services else None
            if d and t:
                self.rub += d * t
        for cb in self.listeners:
            cb()

    async def _save(self, _now=None) -> None:
        await self.store.async_save({"acc": self.acc.dump(), "rub": self.rub})

    async def async_stop(self) -> None:
        await self._save()


class BoilerPower:
    """Мощность котла по фазам и автоматическая ступень (3/6/9 кВт) для косвенного учёта."""

    def __init__(self, hub: Hub) -> None:
        self.hub = hub
        self.hass = hub.hass
        self.det = StageDetector()
        self.listeners: list[Callable[[], None]] = []

    @property
    def entities(self) -> list[str]:
        return _listify(self.hub.opts.get(CONF_BOILER_POWER))

    def phases(self) -> list[float | None]:
        return [_kw(self.hass.states.get(e)) for e in self.entities]

    def power(self) -> float | None:
        vals = [v for v in self.phases() if v is not None]
        return round(sum(vals), 2) if vals else None

    async def async_start(self) -> None:
        if not self.entities:
            return
        self.hub.unsubs.append(async_track_state_change_event(self.hass, self.entities, self._on_change))
        self.hub.unsubs.append(async_track_time_interval(self.hass, self._tick, timedelta(minutes=1)))

    @callback
    def _on_change(self, _ev) -> None:
        for cb in self.listeners:
            cb()

    async def _tick(self, _now=None) -> None:
        if not self.hub.opts.get(CONF_AUTO_STAGE):
            return
        d = self.hub.state(self.hub.h("demand"))
        c = self.hub.state(self.hub.h("dhw_charging"))
        heating = bool((d and d.state == "on") or (c and c.state == "on"))
        kw = self.det.sample(self.phases(), heating)
        sel = self.hub.h("power_level")
        st = self.hub.state(sel)
        if kw is None or not st:
            return
        want = next((o for o in st.attributes.get("options", []) if o.split(" ")[0] == str(kw)), None)
        if want and st.state != want:
            _LOGGER.info("Ступень котла по счётчикам: %s (было %s)", want, st.state)
            await self.hass.services.async_call("select", "select_option",
                                                {"entity_id": sel, "option": want})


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


class PeriodTracker:
    """Расход за сутки и за месяц по растущему счётчику (энергия котла, дом, вода)."""

    def __init__(self, hub: Hub, store_key: str, total_fn: Callable[[], float | None],
                 stat_ids_fn: Callable[[], list[str]], scale: float = 1.0, watch: bool = False) -> None:
        self.hub = hub
        self.total_fn = total_fn
        self.stat_ids_fn = stat_ids_fn
        self.scale = scale            # множитель статистики
        self.watch = watch            # сам следит за исходными сущностями и оповещает датчики
        self.p = PeriodBase()
        self.store = Store(hub.hass, 1, f"{DOMAIN}.{hub.entry.entry_id}.{store_key}")
        self.listeners: list[Callable[[], None]] = []

    def _keys(self) -> tuple[str, str]:
        now = dt_util.now()
        return now.strftime("%Y-%m-%d"), now.strftime("%Y-%m")

    def today(self) -> float | None:
        tot = self.total_fn()
        self.p.roll(tot, *self._keys())
        return self.p.today(tot)

    def month(self) -> float | None:
        tot = self.total_fn()
        self.p.roll(tot, *self._keys())
        return self.p.month(tot)

    async def async_start(self) -> None:
        self.p.b = await self.store.async_load() or {}
        if not self.p.b.get("hist3"):
            if self.total_fn() is None:
                # после перезапуска HA устройство ещё не на связи - ждём первое значение
                self._tries = 0
                self.hub.unsubs.append(async_call_later(self.hub.hass, 20, self._retry))
            else:
                await self._bootstrap()
        if self.p.b.get("hist3") or self.total_fn() is not None:
            self.p.roll(self.total_fn(), *self._keys())
        self.hub.unsubs.append(async_track_time_interval(self.hub.hass, self._save, timedelta(minutes=10)))
        if self.watch and (ids := self.stat_ids_fn()):
            self.hub.unsubs.append(async_track_state_change_event(self.hub.hass, ids, self._on_change))

    async def _retry(self, _now=None) -> None:
        if self.total_fn() is None and self._tries < 30:
            self._tries += 1
            self.hub.unsubs.append(async_call_later(self.hub.hass, 20, self._retry))
            return
        await self._bootstrap()
        self.p.roll(self.total_fn(), *self._keys())
        for cb in self.listeners:
            cb()

    @callback
    def _on_change(self, _ev) -> None:
        for cb in self.listeners:
            cb()

    async def _change_since(self, start) -> float | None:
        ids = self.stat_ids_fn()
        if not ids:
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
        return tot * self.scale

    async def _bootstrap(self) -> None:
        tot = self.total_fn()
        if tot is None:
            return
        now = dt_util.now()
        day0 = dt_util.start_of_local_day(now)
        month0 = dt_util.start_of_local_day(now.replace(day=1))
        try:
            d = await self._change_since(day0)
            m = await self._change_since(month0)
        except Exception as err:  # noqa: BLE001
            _LOGGER.debug("Статистика недоступна: %s", err)
            return
        self.p.seed(tot, *self._keys(), d, m)
        self.p.b["hist3"] = True

    async def _save(self, _now=None) -> None:
        self.p.roll(self.total_fn(), *self._keys())
        await self.store.async_save(self.p.b)

    async def async_stop(self) -> None:
        await self._save()


class RegenCounter:
    """Сколько регенераций было за 30 дней (по включениям датчика «идёт регенерация»)."""

    def __init__(self, hub: Hub, store_key: str, entity_fn: Callable[[], str | None]) -> None:
        self.hub = hub
        self.entity_fn = entity_fn
        self.times: list[float] = []
        self.store = Store(hub.hass, 1, f"{DOMAIN}.{hub.entry.entry_id}.{store_key}")
        self.listeners: list[Callable[[], None]] = []

    @property
    def value(self) -> int:
        return count_recent(self.times, time.time(), 30)

    async def async_start(self) -> None:
        eid = self.entity_fn()
        if not eid:
            return
        data = await self.store.async_load()
        if data is not None:
            self.times = [float(t) for t in data.get("times", [])]
        else:
            await self._bootstrap(eid)
        self.hub.unsubs.append(async_track_state_change_event(self.hub.hass, [eid], self._on_change))
        self.hub.unsubs.append(async_track_time_interval(self.hub.hass, self._save, timedelta(hours=1)))

    async def _bootstrap(self, eid: str) -> None:
        try:
            from homeassistant.components.recorder import get_instance, history
            end = dt_util.utcnow()
            start = end - timedelta(days=30)
            states = await get_instance(self.hub.hass).async_add_executor_job(
                lambda: history.state_changes_during_period(
                    self.hub.hass, start, end, eid, True, False, 100000, True))
        except Exception as err:  # noqa: BLE001
            _LOGGER.debug("История регенераций недоступна: %s", err)
            return
        prev = None
        for s in states.get(eid, []):
            st = s.state if hasattr(s, "state") else s.get("state")
            lc = s.last_changed if hasattr(s, "last_changed") else s.get("last_changed")
            ts = lc.timestamp() if hasattr(lc, "timestamp") else float(lc)
            if st == "on" and prev == "off":
                self.times.append(ts)
            if st in ("on", "off"):
                prev = st

    @callback
    def _on_change(self, ev: Event) -> None:
        old, new = ev.data.get("old_state"), ev.data.get("new_state")
        if new and new.state == "on" and old and old.state == "off":
            self.times.append(time.time())
            self.times = [t for t in self.times if t > time.time() - 31 * 86400]
            for cb in self.listeners:
                cb()

    async def _save(self, _now=None) -> None:
        await self.store.async_save({"times": self.times})

    async def async_stop(self) -> None:
        await self._save()


async def async_import_cost_history(hub: Hub) -> None:
    """Один раз: восстановить историю «Расходы: отопление/ГВС» по статистике счётчиков.

    Почасовой расход энергии (из долгосрочной статистики HA) умножается на текущий тариф
    и записывается как статистика датчиков расходов - графики «₽ по дням» сразу полные.
    Текущие значения датчиков продолжают накопленную сумму.
    """
    store = Store(hub.hass, 1, f"{DOMAIN}.{hub.entry.entry_id}.cost_import")
    if (await store.async_load() or {}).get("done"):
        return
    energy: EnergyCounter = hub.services.get("energy")
    if not energy or energy.source != ENERGY_RP:
        await store.async_save({"done": True})
        return
    t = energy._tariff()
    if not t:
        return                       # тариф ещё неизвестен - попробуем при следующем запуске
    from homeassistant.components.recorder import get_instance
    from homeassistant.components.recorder.models import StatisticData
    from homeassistant.components.recorder.statistics import (
        async_import_statistics,
        statistics_during_period,
    )
    from homeassistant.helpers import entity_registry as er
    hass = hub.hass
    reg = er.async_get(hass)
    end = dt_util.utcnow().replace(minute=0, second=0, microsecond=0)
    start = end - timedelta(days=62)
    for key, src_key in (("heat", "energy_heat"), ("dhw", "energy_dhw")):
        src = hub.h(src_key)
        dst = reg.async_get_entity_id("sensor", DOMAIN, f"{hub.entry.entry_id}_cost_{key}_total")
        if not src or not dst:
            continue
        stats = await get_instance(hass).async_add_executor_job(
            statistics_during_period, hass, start, end, {src}, "hour", None, {"change"})
        rows = stats.get(src, [])
        total, out = 0.0, []
        for r in rows:
            ch = r.get("change")
            if ch is None or ch < 0 or ch > 50:
                continue
            total += ch * t
            st = r["start"]
            st = dt_util.utc_from_timestamp(st) if isinstance(st, (int, float)) else st
            out.append(StatisticData(start=st, state=round(total, 2), sum=round(total, 2)))
        if not out:
            continue
        meta = {"has_mean": False, "has_sum": True, "name": None, "source": "recorder",
                "statistic_id": dst, "unit_of_measurement": "RUB", "unit_class": None}
        try:
            from homeassistant.components.recorder.models import StatisticMeanType
            meta["mean_type"] = StatisticMeanType.NONE
        except ImportError:
            pass
        async_import_statistics(hass, meta, out)
        energy.rub[key] = round(total, 2)          # датчик продолжает накопленную сумму
        _LOGGER.info("История расходов %s восстановлена: %s ч, %.0f ₽", key, len(out), total)
    await energy._save()
    await store.async_save({"done": True})
    for cb in energy.listeners:
        cb()
