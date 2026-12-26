"""Погода для контроллера отопления.

Раз в 5 минут собирает погодные данные и передаёт их в ESP32 котельной (а он — в RP2040):
  * «HA 1: улица по погоде» — запасная уличная температура (если датчик на RP пропал);
  * «HA 2/3: солнце сейчас / через час» — индекс солнца 0..100 %;
  * «Прогноз dT улицы», «Ветер 1/2» — для упреждающего нагрева (раз в weather_interval минут
    и только если включена «Передача прогноза в контроллер»).

Откуда брать каждое значение, выбирается в приложении на вкладке «Погода» (опции ниже).
Все значения также публикуются собственными датчиками «Погода: …» (sensor.py).
"""
from __future__ import annotations

from datetime import timedelta
import logging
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
    lux_index,
    solar_index,
    sun_elevation,
)

_LOGGER = logging.getLogger(__name__)

SOLAR_SOURCES = {"auto": "по высоте солнца и облачности", "lux": "датчик освещённости",
                 "percent": "готовый индекс солнца (%)", "off": "не передавать"}


class WeatherFeeder:
    """Собирает погоду и передаёт её в контроллер. Ключевые значения — в self.v."""

    def __init__(self, hub: Hub) -> None:
        self.hub = hub
        self.hass = hub.hass
        self.v: dict[str, Any] = {}          # последние значения для датчиков «Погода: …»
        self.listeners: list[Callable[[], None]] = []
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
            self._fc_at = 0.0
            self.hass.async_create_task(self.run())
        self.hub.unsubs.append(async_dispatcher_connect(self.hass, self.hub.signal_options, _opts_changed))
        self.hass.async_create_task(self.run())

    # ---------------------------------------------------------------- источники
    def _num(self, eid: str | None) -> float | None:
        return self.hub.num(eid) if eid else None

    async def _forecast(self, weather: str, key: tuple) -> list[dict]:
        o = self.hub.opts
        every = max(10, int(o.get(CONF_WEATHER_INTERVAL) or 30)) * 60
        if key == self._fc_key and self._fc and self._fc_at and time.monotonic() - self._fc_at < every:
            return self._fc
        try:
            resp = await self.hass.services.async_call(
                "weather", "get_forecasts", {"type": "hourly"},
                target={"entity_id": weather}, blocking=True, return_response=True)
            rows = (resp or {}).get(weather, {}).get("forecast")
            self._fc = rows if isinstance(rows, list) else []
            self._fc_key = key
            self._fc_at = time.monotonic()
            return self._fc
        except Exception as err:  # noqa: BLE001
            _LOGGER.debug("Прогноз недоступен: %s", err)
            # Never refresh the controller's TTL with the previous provider's data.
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
        o = self.hub.opts
        weather = o.get(CONF_WEATHER)
        wst = self.hass.states.get(weather) if weather else None
        if wst and wst.state in ("unknown", "unavailable"):
            wst = None
        a = wst.attributes if wst else {}
        unit = a.get("wind_speed_unit", "km/h")
        temp_unit = a.get("temperature_unit", "°C")
        fc = await self._forecast(weather, (weather, unit, temp_unit)) if wst else []
        if weather != self.hub.opts.get(CONF_WEATHER):
            return  # the selection changed while the provider was responding
        now = dt_util.now()
        cloud_now = a.get("cloud_coverage") if isinstance(a.get("cloud_coverage"), (int, float)) else \
            forecast_at(fc, now, 0, "cloud_coverage")
        cloud_1h = forecast_at(fc, now, 1, "cloud_coverage")
        cloud_1h = cloud_now if cloud_1h is None else cloud_1h
        hours = max(1, min(6, int(o.get(CONF_FORECAST_HOURS) or 3)))
        t_ahead, delta, wind_ahead = forecast_ahead(fc, now, hours, unit, temp_unit) if fc else (None, None, None)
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
            "outdoor_ahead": t_ahead, "hours": hours,
            "cloud": None if cloud_now is None else round(float(cloud_now)),
            "humidity": a.get("humidity") if isinstance(a.get("humidity"), (int, float)) else None,
            "pressure": round(float(p) * PRESSURE_TO_HPA.get(a.get("pressure_unit", "hPa"), 1.0))
            if isinstance(p, (int, float)) else None,
            "solar": solar, "solar_ahead": solar_1h,
            "sun_elevation": round(sun_elevation(self.hass.config.latitude, self.hass.config.longitude, now), 1),
            "condition": wst.state if wst else None,
            "updated": now.isoformat(timespec="minutes"),
        }
        sends = [("ha_outdoor", self.v["outdoor"]), ("ha_solar", solar), ("ha_solar_ahead", solar_1h)]
        if o.get(CONF_FORECAST):
            sends += [("fc_delta", delta), ("wind_now", self.v["wind_now"]), ("wind_ahead", wind_ahead)]
        for key, val in sends:
            eid = self.hub.h(key)
            if eid and val is not None and self.hass.states.get(eid) is not None:
                try:
                    await self.hass.services.async_call("number", "set_value", {"entity_id": eid, "value": val})
                except Exception as err:  # noqa: BLE001
                    _LOGGER.debug("Не удалось передать %s: %s", key, err)
        for cb in list(self.listeners):
            cb()
