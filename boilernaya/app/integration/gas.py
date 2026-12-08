"""Газовый котёл: настройки котла в RP (модульная прошивка 7.2+), поправка по счётчику газа.

Как считается газ:
  * RP2040 оценивает тепло, отданное котлом (кВт·ч), и делит его на отопление/ГВС по
    положению трёхходового клапана системы - это датчики «Энергия: отопление/ГВС».
    Газ, м³ = тепло / (теплота сгорания × КПД).
  * «По счётчику»: расход берётся из счётчика газа в HA (EnergyCounter, источник gasmeter),
    а RP по нему же каждые сутки получает поправку k - его оценка (и теплопотери дома) точная.
  * «OpenTherm» / «косвенный»: поправку k считаем по показаниям счётчика, которые вводит
    пользователь (два показания с расходом от 10 м³).

Настройки - в опциях интеграции; этот модуль сам отправляет их в RP через ESP
(«BOIL1 RP: котёл и учёт» + «BOIL2 RP: применить котёл») и следит, чтобы RP их держал.
"""
from __future__ import annotations

from datetime import timedelta
import logging
import time
from typing import Callable

from homeassistant.core import callback
from homeassistant.helpers.event import async_track_state_change_event, async_track_time_interval
from homeassistant.helpers.storage import Store

from .const import (
    CONF_BOILER_CTRL, CONF_BOILER_FUEL, CONF_GAS_EFF, CONF_GAS_KWH_M3, CONF_GAS_LOAD, CONF_GAS_METER,
    CONF_GAS_METHOD, CONF_GAS_PMAX, CONF_GAS_PMIN, DOMAIN,
)
from .hub import Hub, fnum

_LOGGER = logging.getLogger(__name__)

K_MIN, K_MAX = 0.5, 2.0
MANUAL_MIN_M3 = 10.0       # минимальный расход между показаниями для поправки
AUTO_MIN_M3 = 15.0         # «по счётчику»: окно до 14 суток, пока не наберётся столько
AUTO_DAYS = 14


def is_gas(opts: dict) -> bool:
    return opts.get(CONF_BOILER_FUEL) == "gas"


def kwh_per_m3(opts: dict) -> float:
    """Сколько тепла (кВт·ч) котёл отдаёт из 1 м³ газа."""
    q = float(opts.get(CONF_GAS_KWH_M3) or 9.3)
    eff = float(opts.get(CONF_GAS_EFF) or 90.5) / 100
    return max(1.0, q * min(max(eff, 0.5), 1.1))


def calc_k(points: list[tuple[float, float]], min_m3: float) -> float | None:
    """points - (показание счётчика, оценка без поправки), по времени. Самый длинный отрезок."""
    if len(points) < 2:
        return None
    (m0, r0), (m1, r1) = points[0], points[-1]
    dm, dr = m1 - m0, r1 - r0
    if dm < min_m3 or dr <= 0.1:
        return None
    return round(min(K_MAX, max(K_MIN, dm / dr)), 3)


def desired_cfg(opts: dict, k: float) -> list[int]:
    """7 чисел для RP: топливо, управление, учёт, Pmin×10, Pmax×10, загрузка %, k×1000."""
    gas = is_gas(opts)
    ctrl = 0 if opts.get(CONF_BOILER_CTRL) == "relay" else 1
    method = opts.get(CONF_GAS_METHOD) or "opentherm"
    # «по счётчику» RP считает по OpenTherm (если модуль есть) с поправкой от счётчика
    m = 0 if method == "indirect" or ctrl == 0 else 1
    pmin = float(opts.get(CONF_GAS_PMIN) or 6.8)
    pmax = float(opts.get(CONF_GAS_PMAX) or 20)
    pmin = min(pmin, pmax)
    load = int(round(float(opts.get(CONF_GAS_LOAD) or 50)))
    return [1 if gas else 0, ctrl, m, max(10, int(round(pmin * 10))), min(1000, int(round(pmax * 10))),
            min(100, max(5, load)), int(round((k if gas else 1.0) * 1000))]


class GasCalib:
    """Поправка k, показания счётчика, синхронизация настроек котла с RP."""

    def __init__(self, hub: Hub) -> None:
        self.hub = hub
        self.hass = hub.hass
        self.store = Store(hub.hass, 1, f"{DOMAIN}.{hub.entry.entry_id}.gas")
        self.k = 1.0
        self.raw = 0.0                     # оценка RP без поправки, м³ (накопленная)
        self.readings: list[dict] = []     # ручные показания {t, m3, raw}
        self.auto: list[dict] = []         # «по счётчику»: {t, m3, raw} раз в час
        self.listeners: list[Callable[[], None]] = []
        self._prev_kwh: float | None = None
        self._last_push = 0.0
        self.status = ""

    @property
    def opts(self) -> dict:
        return self.hub.opts

    @property
    def gas(self) -> bool:
        return is_gas(self.opts)

    def rp_cfg(self) -> list[int] | None:
        st = self.hub.state(self.hub.h("boil_cur"))
        if not st or not st.state or st.state in ("unknown", "unavailable"):
            return None
        try:
            v = [int(x) for x in st.state.split(",")]
        except ValueError:
            return None
        return v if len(v) == 7 else None

    def rp_k(self) -> float:
        v = self.rp_cfg()
        return v[6] / 1000 if v and v[6] > 0 else self.k

    def _rp_kwh(self) -> float | None:
        a, b = self.hub.num(self.hub.h("energy_heat")), self.hub.num(self.hub.h("energy_dhw"))
        return None if a is None or b is None else a + b

    # --- показания и расчёт ---
    def estimate_reading(self) -> float | None:
        """Сколько сейчас должно быть на счётчике (по последнему введённому показанию)."""
        src = self.readings[-1] if self.readings else None
        if self.opts.get(CONF_GAS_METHOD) == "meter" and (m := self._meter()) is not None:
            return round(m, 2)
        if not src:
            return None
        return round(src["m3"] + (self.raw - src["raw"]) * self.k, 2)

    def _meter(self) -> float | None:
        eid = self.opts.get(CONF_GAS_METER)
        return fnum(self.hass.states.get(eid)) if eid else None

    def add_reading(self, m3: float) -> dict:
        if self.readings and m3 < self.readings[-1]["m3"] - 0.01:
            raise ValueError("Показание меньше предыдущего - проверьте цифры")
        self.readings.append({"t": time.time(), "m3": float(m3), "raw": self.raw})
        self.readings = [r for r in self.readings if r["t"] > time.time() - 400 * 86400][-24:]
        self._recalc_manual()
        self.hass.async_create_task(self._save())
        for cb in self.listeners:
            cb()
        return self.info()

    def clear_readings(self) -> None:
        self.readings = []
        self.k = 1.0
        self.hass.async_create_task(self._save())

    def _recalc_manual(self) -> None:
        if self.opts.get(CONF_GAS_METHOD) == "meter":
            return
        # самый длинный отрезок в пределах 120 суток с расходом от 10 м³
        pts = [(r["m3"], r["raw"]) for r in self.readings if r["t"] > time.time() - 120 * 86400]
        if (k := calc_k(pts, MANUAL_MIN_M3)) is not None:
            self.k = k
            self.status = f"поправка {k:.2f} по показаниям счётчика"
        elif self.readings:
            self.status = "нужно ещё одно показание (расход от 10 м³ между ними)"

    def info(self) -> dict:
        return {"k": self.k, "rp_k": self.rp_k(), "raw": round(self.raw, 2), "status": self.status,
                "estimate": self.estimate_reading(), "readings": self.readings[-6:],
                "rp_cfg": self.rp_cfg(), "want_cfg": desired_cfg(self.opts, self.k),
                "kwh_per_m3": round(kwh_per_m3(self.opts), 3)}

    # --- жизненный цикл ---
    async def async_start(self) -> None:
        d = await self.store.async_load() or {}
        self.k = float(d.get("k", 1.0))
        self.raw = float(d.get("raw", 0.0))
        self.readings = list(d.get("readings", []))
        self.auto = list(d.get("auto", []))
        if not self.gas:
            self.k = self.k or 1.0
        ents = [e for e in (self.hub.h("energy_heat"), self.hub.h("energy_dhw")) if e]
        if ents:
            self.hub.unsubs.append(async_track_state_change_event(self.hass, ents, self._on_energy))
        self._prev_kwh = self._rp_kwh()
        self.hub.unsubs.append(async_track_time_interval(self.hass, self._tick, timedelta(minutes=1)))
        self.hub.unsubs.append(async_track_time_interval(self.hass, self._hourly, timedelta(hours=1)))
        self.hub.unsubs.append(async_track_time_interval(self.hass, self._save, timedelta(minutes=10)))

    @callback
    def _on_energy(self, _ev) -> None:
        cur = self._rp_kwh()
        if cur is None:
            return
        if self._prev_kwh is not None and self.gas:
            d = cur - self._prev_kwh
            if 0 < d < 50:          # сброс счётчика / выбросы не считаем
                self.raw += d / kwh_per_m3(self.opts) / max(self.rp_k(), 0.1)
        self._prev_kwh = cur
        for cb in self.listeners:
            cb()

    async def _hourly(self, _now=None) -> None:
        if not self.gas or self.opts.get(CONF_GAS_METHOD) != "meter":
            return
        m = self._meter()
        if m is None:
            return
        now = time.time()
        self.auto.append({"t": now, "m3": m, "raw": self.raw})
        self.auto = [a for a in self.auto if a["t"] > now - AUTO_DAYS * 86400]
        # окно с конца, пока не наберётся AUTO_MIN_M3
        last = self.auto[-1]
        pts = None
        for a in reversed(self.auto[:-1]):
            if last["m3"] - a["m3"] >= AUTO_MIN_M3:
                pts = [(a["m3"], a["raw"]), (last["m3"], last["raw"])]
                break
        if pts and (k := calc_k(pts, AUTO_MIN_M3)) is not None:
            self.k = k
            self.status = f"поправка {k:.2f} по счётчику газа (авто)"
        elif len(self.auto) > 1:
            self.status = f"набирается расход для поправки ({AUTO_MIN_M3:.0f} м³)"

    async def _tick(self, _now=None) -> None:
        """Настройки котла из опций -> в RP (если RP их держит иначе)."""
        cur = self.rp_cfg()
        if cur is None:
            return                                    # не модульная прошивка или нет связи
        want = desired_cfg(self.opts, self.k)
        same = cur[:6] == want[:6] and abs(cur[6] - want[6]) <= max(10, want[6] * 0.02)
        if same or time.time() - self._last_push < 60:
            return
        txt, btn = self.hub.h("boil_new"), self.hub.h("boil_apply")
        if not txt or not btn:
            return
        self._last_push = time.time()
        _LOGGER.info("Котёл: отправляю настройки в RP %s (было %s)", want, cur)
        try:
            await self.hass.services.async_call("text", "set_value",
                                                {"entity_id": txt, "value": ",".join(map(str, want))}, blocking=True)
            await self.hass.services.async_call("button", "press", {"entity_id": btn}, blocking=True)
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("Не удалось отправить настройки котла: %s", err)

    async def _save(self, _now=None) -> None:
        await self.store.async_save({"k": self.k, "raw": self.raw, "readings": self.readings, "auto": self.auto})

    async def async_stop(self) -> None:
        await self._save()
