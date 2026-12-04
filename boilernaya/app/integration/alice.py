"""Алиса: ответы через сценарии Яндекс.Станции и через собственный навык Яндекс.Диалогов."""
from __future__ import annotations

import asyncio
import logging
from typing import Any

from aiohttp import web

from homeassistant.components.http import HomeAssistantView
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.util import dt as dt_util

from .const import CONF_ALICE_SECRET, CONF_ALICE_SKILL, CONF_ALICE_SPEAKER, CONF_TARIFF, DOMAIN, FAULTS, ZONES
from .hub import Hub, fnum
from .logic import custom_answer, match_intent

_LOGGER = logging.getLogger(__name__)

# Названия сценариев в «Доме с Алисой» -> намерение (сценарий: фраза -> колонка «ничего не делай»)
SCENARIOS = {
    "когда промывка": "water_regen", "сколько соли": "salt", "как фильтры": "filters",
    "как вода": "water_all", "как отопление": "heating", "температура в доме": "temps",
    "запас мощности": "load", "сколько потратили": "costs", "есть проблемы": "alerts",
}


def collect_facts(hub: Hub) -> dict[str, Any]:
    """Собрать факты для ответов из текущих состояний."""
    hass = hub.hass
    f: dict[str, Any] = {"has_water": hub.has_water}
    if hub.has_heating:
        f["outdoor"] = hub.num(hub.h("outdoor"))
        f["boiler"] = hub.num(hub.h("boiler_temp"))
        zones: dict[str, float | None] = {}
        for n, (code, name) in enumerate(ZONES, start=1):
            if not hub.zone_active(n):
                continue
            label = hub.zone_name(n)
            t = None
            for kind in ("воздуха", "пола"):
                eid = hub.heat.get(f"sensor/{code} {name}: температура {kind}")
                t = hub.num(eid)
                if t is not None:
                    break
            if t is not None:
                zones[label] = t
        f["zones"] = zones
        load = hub.services.get("load")
        f["load"] = load.value if load else None
        alerts = []
        for key, name in hub.active_faults().items():
            st = hub.state(hub.heat.get(key))
            if st and st.state == "on":
                alerts.append(name)
        for key, name in (("alert_water", "нет горячей воды"), ("alert_house", "дом не прогревается")):
            st = hub.state(hub.h(key))
            if st and st.state == "on":
                alerts.append(name)
        if (ln := hub.state(hub.h("link_rp"))) and ln.state == "unavailable":
            alerts.append("контроллер не на связи")
        f["alerts"] = alerts
        costs, energy = hub.services.get("costs"), hub.services.get("energy")
        if costs and energy and (t := energy._tariff()):
            kd, km = costs.today(), costs.month()
            f["cost_today"] = None if kd is None else round(kd * t)
            f["cost_month"] = None if km is None else round(km * t)
    if hub.has_water:
        f["salt_level"] = hub.num(hub.w("salt_level"))
        f["salt_kg"] = hub.num(hub.w("salt_kg"))
        f["salt_enough"] = hub.num(hub.w("salt_enough"))
        for k in ("bb20_in_res", "bb20_in_days", "bb20_out_res", "bb20_out_days"):
            f[k] = hub.num(hub.w(k))
        for k, key in (("ox_next", "ox_next"), ("so_next", "so_next")):
            st = hub.state(hub.w(key))
            dt = dt_util.parse_datetime(st.state) if st and st.state not in ("unknown", "unavailable") else None
            f[k] = dt_util.as_local(dt).replace(tzinfo=None) if dt else None
        r = hub.state(hub.w("regenerating"))
        f["ox_regen_now"] = bool(r and r.state == "on")
        rs = hub.state(hub.soft.get("binary_sensor/Regenerating"))
        f["so_regen_now"] = bool(rs and rs.state == "on")
    return f


def _phrases(hub: Hub) -> dict[str, list[str]]:
    return {k: [p for p in v if p] for k, v in (hub.opts.get("alice_phrases") or {}).items()}


def reply(hub: Hub, text: str, intent: str | None = None) -> str:
    intent = intent or match_intent(text, _phrases(hub))
    return custom_answer(intent, collect_facts(hub), dt_util.now().replace(tzinfo=None),
                         hub.opts.get("alice_answers") or {})


class AliceScenarios:
    """Ответ голосом на сценарии Яндекс.Станции (интеграция Yandex.Station)."""

    def __init__(self, hub: Hub) -> None:
        self.hub = hub

    def start(self) -> None:
        hass = self.hub.hass
        for ev in ("yandex_scenario", "yandex_speaker"):
            self.hub.unsubs.append(hass.bus.async_listen(ev, self._on_event))

    @callback
    def _on_event(self, ev: Event) -> None:
        name = str(ev.data.get("scenario_name") or ev.data.get("value") or "").strip().lower()
        own = _phrases(self.hub)
        intent = next((k for k, v in own.items() if name in [p.lower().strip() for p in v]), None)
        intent = intent or SCENARIOS.get(name)
        if not intent and ev.event_type == "yandex_scenario" and name:
            intent = match_intent(name, own)   # своё название сценария: ищем по ключевым словам
        speaker = ev.data.get("entity_id") or self.hub.opts.get(CONF_ALICE_SPEAKER)
        if not intent or not speaker:
            return
        text = reply(self.hub, name, intent)

        async def say() -> None:
            await asyncio.sleep(1)   # дать колонке закончить свой ответ на фразу
            await self.hub.hass.services.async_call(
                "media_player", "play_media",
                {"entity_id": speaker, "media_content_type": "text", "media_content_id": text})
        self.hub.hass.async_create_task(say())


class AliceSkillView(HomeAssistantView):
    """Вебхук навыка Яндекс.Диалогов: https://<внешний адрес HA>/api/boilernaya/alice/<секрет>."""

    url = "/api/boilernaya/alice/{secret}"
    name = "api:boilernaya:alice"
    requires_auth = False

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass

    async def post(self, request: web.Request, secret: str) -> web.Response:
        hub = None
        for entry in self.hass.config_entries.async_entries(DOMAIN):
            h = getattr(entry, "runtime_data", None)
            if h and h.opts.get(CONF_ALICE_SKILL) and entry.data.get(CONF_ALICE_SECRET) == secret:
                hub = h
                break
        if hub is None:
            return web.Response(status=404)
        try:
            body = await request.json()
        except ValueError:
            return web.Response(status=400)
        req = body.get("request") or {}
        text = req.get("original_utterance") or req.get("command") or ""
        if (body.get("session") or {}).get("new") and not text:
            out = "Здравствуйте! Я расскажу про отопление и воду. Спросите, например, какая температура в доме."
        else:
            out = reply(hub, text)
        return self.json({"version": body.get("version", "1.0"),
                          "response": {"text": out[:1000], "end_session": False}})
