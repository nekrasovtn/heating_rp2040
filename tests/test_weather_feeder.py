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


def _fixture():
    clock = SimpleNamespace(utc=1800000000, mono=1000)
    now = lambda: datetime.fromtimestamp(clock.utc, timezone.utc)
    package = ModuleType("_frame_test")
    package.__path__ = [str(Path(__file__).resolve().parents[1] / "custom_components/boilernaya")]
    fake = {
        "_frame_test": package,
        "_frame_test.hub": SimpleNamespace(Hub=object),
        "homeassistant.core": SimpleNamespace(callback=lambda f: f),
        "homeassistant.helpers.dispatcher": SimpleNamespace(async_dispatcher_connect=None),
        "homeassistant.helpers.event": SimpleNamespace(async_track_time_interval=None),
        "homeassistant.util": SimpleNamespace(dt=SimpleNamespace(now=now)),
    }
    with patch.dict(sys.modules, fake):
        weather = importlib.import_module("_frame_test.weather")
    weather.time = SimpleNamespace(monotonic=lambda: clock.mono)
    wst = SimpleNamespace(state="cloudy", attributes={"temperature": -3, "wind_speed": 18})
    states = {"weather.a": wst, "weather.b": wst, "text.fc": object(), "number.old": object()}
    rows = [{"datetime": datetime.fromtimestamp(clock.utc + i*3600, timezone.utc).isoformat(),
             "temperature": -3-i, "wind_speed": 36} for i in range(10)]
    result = {"forecast": rows}
    frames, reads = [], []

    async def call(domain, action, data, **kw):
        if domain == "weather":
            reads.append(clock.utc)
            return {kw["target"]["entity_id"]: result}
        assert (domain, action, data["entity_id"], kw["blocking"]) == ("text", "set_value", "text.fc", True)
        version, *values = data["value"].split(",")
        assert version == "F1" and len(values) == 9
        frames.append(list(map(int, values)))

    hass = SimpleNamespace(states=states, services=SimpleNamespace(async_call=call),
                           config=SimpleNamespace(latitude=55, longitude=37))
    opts = {"weather_entity": "weather.a", "forecast_enabled": True, "solar_source": "off"}
    hub = SimpleNamespace(hass=hass, opts=opts, state=states.get,
                          h={"fc_frame": "text.fc", "fc_delta": "number.old"}.get)
    return weather.WeatherFeeder(hub), clock, result, reads, frames


def test_frame_cache_horizon_and_explicit_revoke():
    feeder, clock, result, reads, frames = _fixture()
    asyncio.run(feeder.run())
    assert frames[-1][1:] == [3, clock.utc, 0, clock.utc, 65506, 50, 100, 65506]
    assert feeder.v["issued"] is None
    clock.utc += 300
    clock.mono += 300
    feeder.hub.opts["forecast_hours"] = 6
    asyncio.run(feeder.run())
    assert len(reads) == 1 and feeder.v["age_sec"] == 300
    assert frames[-1][1:6] == [6, clock.utc - 300, 0, clock.utc, 65476]
    feeder.hub.opts["forecast_enabled"] = False
    asyncio.run(feeder.run())
    assert frames[-1][2:] == [0, 0, clock.utc, 32767, 32767, 32767, 65506]
    feeder.hub.opts.update(forecast_enabled=True, weather_entity="weather.b")
    result.clear()
    asyncio.run(feeder.run())
    assert frames[-1][0] != frames[0][0]
    assert frames[-1][5:8] == [32767, 50, 32767] and feeder.v["received"] is None
    feeder.hass.states["weather.b"].state = "unavailable"
    asyncio.run(feeder.run())
    assert frames[-1][5:] == [32767] * 4


def test_timestamp_validation_expiry_and_recovery():
    feeder, clock, result, reads, frames = _fixture()
    for issued in ["broken", "2026-10-25T02:30:00", "2030-01-01T00:00Z", "2000-01-01T00:00Z"]:
        result["issued_at"] = issued
        asyncio.run(feeder.run())
        assert frames[-1][2] == 0
    issued = clock.utc - 10700
    result["issued_at"] = datetime.fromtimestamp(issued, timezone.utc).isoformat()
    asyncio.run(feeder.run())
    assert frames[-1][3] == issued and feeder.v["age_sec"] == 10700
    clock.utc += 100
    clock.mono += 100
    asyncio.run(feeder.run())
    assert frames[-1][2] == 0 and feeder.v["delta"] is None
    result.pop("issued_at")
    asyncio.run(feeder.run())
    assert frames[-1][2] == clock.utc and feeder.v["delta"] == -3
    clock.utc -= 30  # a clock discontinuity forces a new fetch
    asyncio.run(feeder.run())
    assert reads[-1] == clock.utc


def test_late_provider_cannot_overwrite_new_choice():
    feeder, _, _, _, frames = _fixture()
    call = feeder.hass.services.async_call

    async def switch(domain, *args, **kw):
        if domain == "weather" and kw["target"]["entity_id"] == "weather.a":
            feeder.hub.opts.update(weather_entity="weather.b", forecast_hours=1)
            await feeder.run()
        return await call(domain, *args, **kw)

    feeder.hass.services.async_call = switch
    asyncio.run(feeder.run())
    assert len(frames) == 1 and frames[0][1] == 1 and feeder._fc_key[0] == "weather.b"


def test_provider_lost_during_request_or_malformed_options():
    feeder, _, _, _, frames = _fixture()
    call = feeder.hass.services.async_call
    feeder.hub.opts.update(forecast_hours="wrong", weather_interval=float("nan"))

    async def lost(domain, *args, **kw):
        if domain == "weather":
            feeder.hass.states["weather.a"].state = "unavailable"
        return await call(domain, *args, **kw)

    feeder.hass.services.async_call = lost
    asyncio.run(feeder.run())
    assert frames[0][1] == 3 and frames[0][5:] == [32767] * 4


def test_downgrade_and_failed_frame_never_mix_transports():
    feeder, _, _, _, _ = _fixture()
    call = feeder.hass.services.async_call
    writes = []

    async def failed(domain, *args, **kw):
        if domain == "weather":
            return await call(domain, *args, **kw)
        writes.append(domain)
        if domain == "text":
            raise TimeoutError()

    feeder.hass.services.async_call = failed
    asyncio.run(feeder.run())
    assert writes == ["text"]
    feeder.hass.states["text.fc"] = SimpleNamespace(state="unavailable")
    asyncio.run(feeder.run())
    assert writes == ["text", "number"]


def test_auto_horizon_uses_only_valid_controller_estimates():
    feeder, _, _, _, frames = _fixture()
    feeder.hub.opts.update(forecast_hours=4, forecast_auto=True)
    old = feeder.hub.h
    feeder.hub.h = lambda k: "sensor.room_hours" if k.startswith("sensor/A8 ") else old(k)
    for value, expected in [(None, 4), (0, 4), (2, 2), (6, 6), (7, 4), (2.5, 4), (float("nan"), 4)]:
        feeder.hub.num = lambda eid: value
        asyncio.run(feeder.run())
        assert frames[-1][1] == expected
        assert feeder.v["automatic"] == (value in (2, 6))
    feeder.hub.opts["forecast_auto"] = False
    feeder.hub.num = lambda eid: 2
    asyncio.run(feeder.run())
    assert frames[-1][1] == 4
