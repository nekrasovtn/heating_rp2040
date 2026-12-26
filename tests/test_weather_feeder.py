"""Simulate provider changes and loss of forecast without a running Home Assistant."""
import asyncio
import importlib
from datetime import datetime, timezone
from pathlib import Path
import sys
from types import ModuleType, SimpleNamespace
from unittest.mock import AsyncMock, patch


def test_forecast_does_not_follow_previous_source():
    now = datetime(2026, 12, 4, 10, tzinfo=timezone.utc)
    package = ModuleType("_weather_test")
    package.__path__ = [str(Path(__file__).resolve().parents[1] / "custom_components/boilernaya")]
    fake = {
        "_weather_test": package,
        "_weather_test.hub": SimpleNamespace(Hub=object),
        "homeassistant.core": SimpleNamespace(callback=lambda f: f),
        "homeassistant.helpers.dispatcher": SimpleNamespace(async_dispatcher_connect=None),
        "homeassistant.helpers.event": SimpleNamespace(async_track_time_interval=None),
        "homeassistant.util": SimpleNamespace(dt=SimpleNamespace(now=lambda: now)),
    }
    with patch.dict(sys.modules, fake):
        weather = importlib.import_module("_weather_test.weather")
    a = SimpleNamespace(state="sunny", attributes={"temperature": 50, "temperature_unit": "°F"})
    b = SimpleNamespace(state="cloudy", attributes={"temperature": 7, "temperature_unit": "°C"})
    aux = SimpleNamespace(state="68", attributes={"unit_of_measurement": "°F"})
    states = {"weather.a": a, "weather.b": b, "sensor.out": aux, "number.delta": object()}
    forecast = [{"datetime": "2026-12-04T10:00:00Z", "temperature": 50},
                {"datetime": "2026-12-04T13:00:00Z", "temperature": 32}]
    calls = AsyncMock(side_effect=[{"weather.a": {"forecast": forecast}}, None, TimeoutError()])
    hass = SimpleNamespace(states=states, services=SimpleNamespace(async_call=calls),
                           config=SimpleNamespace(latitude=55, longitude=37))
    opts = {"weather_entity": "weather.a", "forecast_enabled": True, "solar_source": "off"}
    hub = SimpleNamespace(hass=hass, opts=opts, state=states.get, num=lambda eid: float(states[eid].state),
                          h=lambda key: "number.delta" if key == "fc_delta" else None)
    feeder = weather.WeatherFeeder(hub)
    asyncio.run(feeder.run())
    assert feeder.v["outdoor"] == 10 and feeder.v["outdoor_ahead"] == 0
    assert calls.await_args.args[2] == {"entity_id": "number.delta", "value": -10}
    opts["weather_entity"] = "weather.b"
    asyncio.run(feeder.run())
    assert calls.await_count == 3 and feeder.v["outdoor"] == 7
    assert feeder.v["delta"] is None and feeder.v["outdoor_ahead"] is None
    opts.update(weather_entity="", outdoor_ha_sensor="sensor.out")
    asyncio.run(feeder.run())
    assert calls.await_count == 3 and feeder.v["outdoor"] == 20 and feeder.v["delta"] is None
