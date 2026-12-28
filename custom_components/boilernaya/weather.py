"""Погода для контроллера отопления.

Раз в 5 минут собирает погодные данные и передаёт их в ESP32 котельной (а он — в RP2040):
  * «HA 1: улица по погоде» — запасная уличная температура (если датчик на RP пропал);
  * «HA 2/3: солнце сейчас / через час» — индекс солнца 0..100 %;
  * «Прогноз dT улицы», «Ветер 1/2» — для упреждающего нагрева (с пересчётом каждые 5 минут
    и только если включена «Передача прогноза в контроллер»).

Откуда брать каждое значение, выбирается в приложении на вкладке «Погода» (опции ниже).
Все значения также публикуются собственными датчиками «Погода: …» (sensor.py).
"""
from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
import logging
import math
import time
from typing import Any, Callable

from homeassistant.core import callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.event import async_track_time_interval
from homeassistant.util import dt as dt_util

from .const import (
    CONF_FORECAST,
    CONF_FORECAST_HOURS,
    CONF_OUTDOOR_HA,
    CONF_SOLAR_LUX_FULL,
    CONF_SOLAR_SENSOR,
    CONF_SOLAR_SOURCE,
    CONF_WEATHER,
    CONF_WEATHER_INTERVAL,
    CONF_WIND_SENSOR,
)
from .hub import Hub
from .logic import (
    PRESSURE_TO_HPA,
    temperature_c,
    wind_ms,
    forecast_ahead,
    forecast_at,
    forecast_timestamp,
    forecast_frame,
    lux_index,
    solar_index,
    sun_elevation,
)

_LOGGER = logging.getLogger(__name__)

SOLAR_SOURCES = {"auto": "по высоте солнца и облачности", "lux": "датчик освещённости",
                 "percent": "готовый индекс солнца (%)", "off": "не передавать"}


MAX_AGE = 3 * 3600


def _finite(value) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def _option(value, default: int, low: int, high: int) -> int:
    try:
        return min(high, max(low, int(value)))
    except (TypeError, ValueError, OverflowError):
        return default


def _iso(ts: int) -> str | None:
    return datetime.fromtimestamp(ts, timezone.utc).isoformat() if ts else None


class WeatherFeeder:
    """Собирает погоду и передаёт её в контроллер. Ключевые значения — в self.v."""

    def __init__(self, hub: Hub) -> None:
        self.hub = hub
        self.hass = hub.hass
        self.v: dict[str, Any] = {}          # последние значения для датчиков «Погода: …»
        self.listeners: list[Callable[[], None]] = []
        self._revision = 0
        self._fc_received = self._fc_issued = 0
        self._fc_key = None
        self._fc: list[dict] = []            # почасовой прогноз
        self._fc_at = 0.0                    # когда запрашивали прогноз (time.monotonic)

    # совместимость со старым именем подсистемы (alice/api читают .last)
    @property
    def last(self) -> dict[str, Any]:
        return {"delta": self.v.get("delta"), "wind_now": self.v.get("wind_now"),
                "wind_ahead": self.v.get("wind_ahead")}

    async def async_start(self) -> None:
        self.hub.unsubs.append(async_track_time_interval(self.hass, self.run, timedelta(minutes=5)))
        # настройки погоды поменяли в приложении - сразу пересчитать и запросить прогноз заново
        @callback
        def _opts_changed() -> None:
            self._revision += 1
            self._fc_at = 0.0
            self.hass.async_create_task(self.run())
        self.hub.unsubs.append(async_dispatcher_connect(self.hass, self.hub.signal_options, _opts_changed))
        self.hass.async_create_task(self.run())

    # ---------------------------------------------------------------- источники
    def _num(self, eid: str | None) -> float | None:
        return self.hub.num(eid) if eid else None

    async def _forecast(self, weather: str, key: tuple, revision: int) -> list[dict]:
        every = _option(self.hub.opts.get(CONF_WEATHER_INTERVAL), 30, 10, 120) * 60
        if key == self._fc_key and self._fc and self._fc_at:
            elapsed = time.monotonic() - self._fc_at
            age = int(dt_util.now().timestamp()) - self._fc_received
            if 0 <= elapsed < every and age >= 0 and abs(age - elapsed) < 5:
                return self._fc
        self._fc = []
        try:
            async with asyncio.timeout(30):
                resp = await self.hass.services.async_call(
                    "weather", "get_forecasts", {"type": "hourly"},
                    target={"entity_id": weather}, blocking=True, return_response=True)
            if revision != self._revision:
                return []
            result = (resp or {}).get(weather, {})
            rows = result.get("forecast")
            received = int(dt_util.now().timestamp())
            # Standard HA supplies only validity times. Never invent issue time
            # from row.datetime, entity.last_updated, or the time of this call.
            issued = 0
            if result.get("issued_at") is not None:
                issued = forecast_timestamp(result["issued_at"])
                if issued is None or not 0 <= received - issued < MAX_AGE:
                    return []
            if not isinstance(rows, list) or not rows:
                return []
            self._fc = rows
            self._fc_received, self._fc_issued = received, issued
            self._fc_key = key
            self._fc_at = time.monotonic()
            return rows
        except Exception as err:  # noqa: BLE001
            _LOGGER.debug("Прогноз недоступен: %s", err)
            return []

    def _wind_now(self, wst, unit: str) -> float | None:
        sensor = self.hub.opts.get(CONF_WIND_SENSOR)
        if sensor and (st := self.hub.state(sensor)) and self.hub.num(sensor) is not None:
            u = st.attributes.get("unit_of_measurement") or "m/s"
            return wind_ms(self.hub.num(sensor), u)
        ws = wst.attributes.get("wind_speed") if wst else None
        return wind_ms(ws, unit)

    def _solar(self, now, cloud_now: float | None, cloud_1h: float | None) -> tuple[float | None, float | None]:
        o = self.hub.opts
        src = o.get(CONF_SOLAR_SOURCE) or "auto"
        if src == "off":
            return None, None
        if src in ("lux", "percent"):
            val = self._num(o.get(CONF_SOLAR_SENSOR))
            if val is None:
                return None, None
            idx = lux_index(val, o.get(CONF_SOLAR_LUX_FULL) or 60000) if src == "lux" else max(0.0, min(100.0, val))
            # через час: датчик не знает будущего - берём расчёт по солнцу, масштабированный к датчику
            lat, lon = self.hass.config.latitude, self.hass.config.longitude
            a_now = solar_index(sun_elevation(lat, lon, now), cloud_now)
            a_1h = solar_index(sun_elevation(lat, lon, now + timedelta(hours=1)), cloud_1h)
            ahead = idx if a_now < 1 else round(max(0.0, min(100.0, idx * a_1h / a_now)), 1)
            return round(idx, 1), ahead
        lat, lon = self.hass.config.latitude, self.hass.config.longitude
        return (solar_index(sun_elevation(lat, lon, now), cloud_now),
                solar_index(sun_elevation(lat, lon, now + timedelta(hours=1)), cloud_1h))

    # ---------------------------------------------------------------- основной шаг
    async def run(self, _now=None) -> None:
        self._revision += 1
        revision = self._revision
        o = dict(self.hub.opts)
        weather = o.get(CONF_WEATHER)
        wst = self.hass.states.get(weather) if weather else None
        if wst and wst.state in ("unknown", "unavailable"):
            wst = None
        a = wst.attributes if wst else {}
        unit = a.get("wind_speed_unit", "km/h")
        temp_unit = a.get("temperature_unit", "°C")
        key = (weather, unit, temp_unit)
        if not wst:
            self._fc = []
        fc = await self._forecast(weather, key, revision) if wst else []
        if revision != self._revision or weather != self.hub.opts.get(CONF_WEATHER):
            return  # the selection changed while the provider was responding
        # A provider may go offline while the service call is pending.
        if wst:
            wst = self.hass.states.get(weather)
            if wst is None or wst.state in ("unknown", "unavailable"):
                wst = None
                a = {}
                fc = self._fc = []
            else:
                a = wst.attributes
                unit = a.get("wind_speed_unit", "km/h")
                temp_unit = a.get("temperature_unit", "°C")
                if key != (weather, unit, temp_unit):
                    fc = self._fc = []
                    key = (weather, unit, temp_unit)
        now = dt_util.now()
        stamp = int(now.timestamp())
        if fc and not 0 <= stamp - (self._fc_issued or self._fc_received) < MAX_AGE:
            fc = self._fc = []
        received, issued = (self._fc_received, self._fc_issued) if fc else (0, 0)
        cloud_now = a.get("cloud_coverage") if _finite(a.get("cloud_coverage")) else \
            forecast_at(fc, now, 0, "cloud_coverage")
        cloud_1h = forecast_at(fc, now, 1, "cloud_coverage")
        cloud_1h = cloud_now if cloud_1h is None else cloud_1h
        hours = _option(o.get(CONF_FORECAST_HOURS), 3, 1, 6)
        model_hours = self.hub.num(self.hub.h("sensor/A8 Горизонт по комнатам")) if o.get("forecast_auto") else None
        auto = model_hours in (1, 2, 3, 4, 5, 6)
        if auto:
            hours = int(model_hours)
        t_ahead, delta, wind_ahead = forecast_ahead(fc, now, hours, unit, temp_unit, a.get("temperature"))
        outdoor_src = o.get(CONF_OUTDOOR_HA)
        if outdoor_src:
            source = self.hub.state(outdoor_src)
            outdoor = temperature_c(self._num(outdoor_src), source.attributes.get("unit_of_measurement")) if source else None
        else:
            outdoor = temperature_c(a.get("temperature"), temp_unit)
        p = a.get("pressure")
        solar, solar_1h = self._solar(now, cloud_now, cloud_1h)
        self.v = {
            "outdoor": None if outdoor is None else round(outdoor, 1),
            "delta": delta, "wind_now": self._wind_now(wst, unit), "wind_ahead": wind_ahead,
            "outdoor_ahead": t_ahead, "hours": hours, "automatic": auto,
            "received": _iso(received), "issued": _iso(issued),
            "valid_at": _iso(stamp + hours * 3600) if fc else None,
            "age_sec": stamp - (issued or received) if fc else None,
            "cloud": None if cloud_now is None else round(float(cloud_now)),
            "humidity": a.get("humidity") if _finite(a.get("humidity")) else None,
            "pressure": round(float(p) * PRESSURE_TO_HPA.get(a.get("pressure_unit", "hPa"), 1.0))
            if _finite(p) else None,
            "solar": solar, "solar_ahead": solar_1h,
            "sun_elevation": round(sun_elevation(self.hass.config.latitude, self.hass.config.longitude, now), 1),
            "condition": wst.state if wst else None,
            "updated": now.isoformat(timespec="minutes"),
        }
        sends = [("ha_solar", solar), ("ha_solar_ahead", solar_1h)]
        enabled = o.get(CONF_FORECAST)
        frame = self.hub.h("fc_frame")
        # ESPHome may have left an unavailable registry entry after a downgrade.
        if frame:
            endpoint = self.hass.states.get(frame)
            if endpoint is None or getattr(endpoint, "state", None) == "unavailable":
                frame = None
        if frame:
            # Even an empty frame matters: OFF and provider loss revoke stale inputs.
            source = (*key, outdoor_src, o.get(CONF_WIND_SENSOR))
            value = forecast_frame(source, hours, received if enabled else 0, issued if enabled else 0,
                                   stamp, delta if enabled else None, self.v["wind_now"] if enabled else None,
                                   wind_ahead if enabled else None, self.v["outdoor"])
            sends.insert(0, ("fc_frame", value))
        else:
            sends.insert(0, ("ha_outdoor", self.v["outdoor"]))
            if enabled:
                # Older ESPs only expose independent numbers. Never mix both transports.
                sends += [("fc_delta", delta), ("wind_now", self.v["wind_now"]), ("wind_ahead", wind_ahead)]
        for name, val in sends:
            if revision != self._revision:
                return
            eid = self.hub.h(name)
            if eid and val is not None and self.hass.states.get(eid) is not None:
                try:
                    domain = "text" if name == "fc_frame" else "number"
                    async with asyncio.timeout(10):
                        await self.hass.services.async_call(domain, "set_value", {"entity_id": eid, "value": val},
                                                            blocking=True)
                except Exception as err:  # noqa: BLE001
                    _LOGGER.debug("Не удалось передать %s: %s", name, err)
        for cb in list(self.listeners):
            cb()
