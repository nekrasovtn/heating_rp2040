"""WebSocket-команды для приложения «Бойлерная» (боковая панель): сведения и настройка."""
from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant import loader
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er

from . import hydraulics
from .const import (
    ALICE_INTENTS, ALICE_VAR_LIST, ALICE_VARS, NOTIFY_VARS, WATER_ITEM_VARS, CONF_HEATING_DEVICE, CONF_SOFTENER_DEVICE,
    CONF_TPP06_DEVICE, CONF_WATER_DEVICE, DEFAULT_OPTIONS, DOMAIN, NOTIFY_TEXTS, ZONES,
)
from .hub import device_entity_map, device_name, find_device_with
from .logic import ALICE_DEFAULTS

_REGISTERED = f"{DOMAIN}_ws"


@callback
def async_register(hass: HomeAssistant) -> None:
    if hass.data.get(_REGISTERED):
        return
    hass.data[_REGISTERED] = True
    websocket_api.async_register_command(hass, ws_info)
    websocket_api.async_register_command(hass, ws_phone_ota)
    websocket_api.async_register_command(hass, ws_configure)
    websocket_api.async_register_command(hass, ws_hydraulics)
    websocket_api.async_register_command(hass, ws_alice_preview)
    websocket_api.async_register_command(hass, ws_notify)
    websocket_api.async_register_command(hass, ws_gas)
    from .panel import async_register_ws as _panel_ws
    _panel_ws(hass)
    from . import screens
    websocket_api.async_register_command(hass, screens.sync)
    websocket_api.async_register_command(hass, screens.manage)


def _entry(hass: HomeAssistant):
    entries = hass.config_entries.async_entries(DOMAIN)
    return entries[0] if entries else None


def _candidates(hass: HomeAssistant) -> dict[str, list[dict[str, Any]]]:
    out: dict[str, list[dict[str, Any]]] = {"energy": [], "power": [], "notify": [], "media_player": [],
                                            "weather": [], "gas": []}
    for st in hass.states.async_all("sensor"):
        dc = st.attributes.get("device_class")
        # счётчик газа: класс «газ» или растущий датчик в м³ (кроме воды и своих датчиков «Газ: …»)
        if (dc == "gas" or (st.attributes.get("unit_of_measurement") in ("m³", "m3") and dc != "water"
                            and st.attributes.get("state_class") in ("total", "total_increasing"))) \
                and not any(w in str(st.attributes.get("friendly_name", "")) for w in ("Газ:", "Газ за")):
            out["gas"].append({"entity_id": st.entity_id, "name": st.attributes.get("friendly_name", st.entity_id),
                               "state": st.state, "unit": st.attributes.get("unit_of_measurement")})
        if dc in ("energy", "power"):
            out[dc].append({"entity_id": st.entity_id, "name": st.attributes.get("friendly_name", st.entity_id),
                            "state": st.state, "unit": st.attributes.get("unit_of_measurement")})
    for st in hass.states.async_all(("media_player", "weather")):
        out[st.domain].append({"entity_id": st.entity_id,
                               "name": st.attributes.get("friendly_name", st.entity_id)})
    svcs = hass.services.async_services().get("notify", {})
    out["notify"] = [{"entity_id": s, "name": s} for s in sorted(svcs)
                     if s not in ("notify", "persistent_notification", "send_message")]
    return out


@websocket_api.websocket_command({
    vol.Required("type"): "boilernaya/mobile_ota",
    vol.Required("identity"): vol.All(str, vol.Match(r"^[0-9a-f]{64}$")),
})
@websocket_api.async_response
async def ws_phone_ota(hass: HomeAssistant, connection, msg) -> None:
    """Authenticated HA users can link their phone, without changing any settings."""
    from .ota_bundle import Bundle
    if not _entry(hass):
        connection.send_error(msg["id"], "not_ready", "Бойлерная ещё не настроена")
        return
    try:
        bundle = Bundle(hass.config.path(".storage"))
        linked = await hass.async_add_executor_job(bundle.link_phone, msg["identity"])
    except (OSError, ValueError):
        linked = False
    connection.send_result(msg["id"], {"linked": linked})


@websocket_api.websocket_command({vol.Required("type"): "boilernaya/info"})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_info(hass: HomeAssistant, connection, msg) -> None:
    entry = _entry(hass)
    found = {
        CONF_HEATING_DEVICE: find_device_with(hass, "climate/Boiler Бойлер"),
        CONF_WATER_DEVICE: find_device_with(hass, "sensor/Salt level"),
        "ventilation_device": find_device_with(hass, "binary_sensor/V11 Запрос вентиляции"),
        CONF_SOFTENER_DEVICE: find_device_with(hass, "binary_sensor/Oxidizer board link"),
        CONF_TPP06_DEVICE: find_device_with(hass, "binary_sensor/Экран в ожидании"),
    }
    data = dict(entry.data) if entry else {}
    devs = {k: data.get(k) or v for k, v in found.items()}
    from .panel import ensure_ventilation_panel
    await ensure_ventilation_panel(hass, devs["ventilation_device"])
    maps = {k: device_entity_map(hass, v) for k, v in devs.items()}
    own: dict[str, str] = {}
    if entry:
        prefix = entry.entry_id + "_"
        for ent in er.async_entries_for_config_entry(er.async_get(hass), entry.entry_id):
            if ent.unique_id.startswith(prefix):
                own[ent.unique_id[len(prefix):]] = ent.entity_id
    opts = {**DEFAULT_OPTIONS, **(entry.options if entry else {})}
    inactive = {str(z) for z in opts.get("inactive_zones") or []}
    integration = await loader.async_get_integration(hass, DOMAIN)
    connection.send_result(msg["id"], {
        "version": integration.manifest.get("version"),
        "configured": entry is not None,
        "entry_id": entry.entry_id if entry else None,
        "state": entry.state.value if entry else None,
        "data": {k: v for k, v in data.items() if k != "alice_secret"},
        "alice_url_path": f"/api/boilernaya/alice/{data.get('alice_secret', '')}" if entry else None,
        "external_url": hass.config.external_url,
        "options": {k: v for k, v in opts.items() if k != hydraulics.KEY},
        "hydraulics": hydraulics.snapshot(data.get(CONF_HEATING_DEVICE), opts),
        "devices": {k: {"id": v, "name": device_name(hass, v)} for k, v in devs.items()},
        "maps": {"V": maps["ventilation_device"], "H": maps[CONF_HEATING_DEVICE], "W": maps[CONF_WATER_DEVICE], "S": maps[CONF_SOFTENER_DEVICE],
                 "B": own},
        "zones": [{"n": i + 1, "code": c, "name": n,
                   "title": ((opts.get("zone_names") or {}).get(str(i + 1)) or n),
                   "active": str(i + 1) not in inactive}
                  for i, (c, n) in enumerate(ZONES)],
        "texts_default": NOTIFY_TEXTS,
        "water_titles": list((entry.runtime_data.services.get("_water_titles", [])
                              if entry and getattr(entry, "runtime_data", None) else [])),
        "alice_intents": [{"intent": i, "label": l, "scenario": sc, "default": ALICE_DEFAULTS.get(i, "")}
                          for i, l, sc in ALICE_INTENTS],
        "alice_vars": ALICE_VARS,
        "notify_vars": {k: [{"key": a, "label": b, "example": c} for a, b, c in v] for k, v in NOTIFY_VARS.items()},
        "water_item_vars": [{"key": a, "label": b, "example": c} for a, b, c in WATER_ITEM_VARS],
        "alice_var_list": [{"key": a, "label": b, "example": c, "group": d} for a, b, c, d in ALICE_VAR_LIST],
        "candidates": _candidates(hass),
    })


@websocket_api.websocket_command({
    vol.Required("type"): "boilernaya/hydraulics",
    vol.Required("action"): vol.In(["read", "preview", "save"]),
    vol.Optional("change"): dict,
    vol.Optional("setup"): dict,
})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_hydraulics(hass: HomeAssistant, connection, msg) -> None:
    """Preview is also available before the initial entry is created."""
    entry = _entry(hass)
    device = entry.data.get(CONF_HEATING_DEVICE) if entry else None
    opts = dict(entry.options) if entry else {}
    current = hydraulics.snapshot(device, opts)
    try:
        if msg["action"] == "preview":
            setup = msg.get("setup", {})
            preview = {**opts, **{k: setup[k] for k in ("system", "modules", "inactive_zones") if k in setup}}
            if not isinstance(preview.get("inactive_zones", []), list):
                raise ValueError("Проверьте список зон.")
            current = hydraulics.compile_plan(msg.get("change", {}).get("plan"), preview)
        elif msg["action"] == "save":
            if not entry or not device:
                raise ValueError("Сначала подключите контроллер отопления.")
            opts.update(hydraulics.change(device, opts, msg.get("change"), current))
            hass.config_entries.async_update_entry(entry, options=opts)
            current = hydraulics.snapshot(device, opts)
    except ValueError as exc:
        connection.send_error(msg["id"], "invalid_hydraulics", str(exc))
        return
    connection.send_result(msg["id"], current)


@websocket_api.websocket_command({
    vol.Required("type"): "boilernaya/configure",
    vol.Optional("data"): dict,
    vol.Optional("options"): dict,
    vol.Optional("hydraulic_change"): dict,
})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_configure(hass: HomeAssistant, connection, msg) -> None:
    entry = _entry(hass)
    options = dict(msg.get("options") or {})
    options.pop(hydraulics.KEY, None)
    if "hydraulic_change" in msg:
        before = hydraulics.snapshot(entry.data.get(CONF_HEATING_DEVICE) if entry else None,
                                     entry.options if entry else {})
        request = msg["hydraulic_change"]
        # The add-on creates a blank config entry before submitting first setup.
        if request.get("revision") == "initial" and before["status"] == "empty":
            request = {**request, "revision": before["revision"]}
        try:
            options.update(hydraulics.change((msg.get("data") or {}).get(CONF_HEATING_DEVICE),
                           {**(entry.options if entry else {}), **options}, request, before))
        except ValueError as exc:
            connection.send_error(msg["id"], "invalid_hydraulics", str(exc))
            return
    if entry is None:
        res = await hass.config_entries.flow.async_init(
            DOMAIN, context={"source": "import"},
            data={"data": msg.get("data") or {}, "options": options})
        if res.get("type") != "create_entry":
            connection.send_error(msg["id"], "setup_failed", str(res.get("reason") or res))
            return
        connection.send_result(msg["id"], {"entry_id": res["result"].entry_id, "created": True})
        return
    new_data = {**entry.data, **(msg.get("data") or {})}
    new_opts = {**entry.options, **options}
    hass.config_entries.async_update_entry(entry, data=new_data, options=new_opts)
    connection.send_result(msg["id"], {"entry_id": entry.entry_id, "created": False})


@websocket_api.websocket_command({
    vol.Required("type"): "boilernaya/alice_preview",
    vol.Required("intent"): str,
    vol.Optional("template", default=""): str,
})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_alice_preview(hass: HomeAssistant, connection, msg) -> None:
    """Что ответит Алиса сейчас - со своим шаблоном и стандартно."""
    from homeassistant.util import dt as dt_util
    from .alice import collect_facts
    from .logic import answer, custom_answer
    entry = _entry(hass)
    if not entry or not getattr(entry, "runtime_data", None):
        connection.send_error(msg["id"], "not_loaded", "Интеграция не запущена")
        return
    facts = collect_facts(entry.runtime_data)
    now = dt_util.now().replace(tzinfo=None)
    connection.send_result(msg["id"], {
        "standard": answer(msg["intent"], facts, now),
        "custom": custom_answer(msg["intent"], facts, now, {msg["intent"]: msg["template"]}),
    })


@websocket_api.websocket_command({vol.Required("type"): "boilernaya/notify", vol.Required("key"): str,
                                  vol.Optional("vals", default={}): dict})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_notify(hass: HomeAssistant, connection, msg) -> None:
    """Уведомление от приложения (например, о новых версиях) - теми же получателями и текстами."""
    entry = _entry(hass)
    rd = getattr(entry, "runtime_data", None) if entry else None
    notifier = rd.services.get("notifier") if rd else None
    if notifier is None:
        connection.send_error(msg["id"], "not_ready", "Интеграция не настроена")
        return
    title, message = rd.text(msg["key"], **{k: str(v) for k, v in msg["vals"].items()})
    await notifier.send(title, message, speak=False, event=msg["key"])
    connection.send_result(msg["id"], {"ok": True})


@websocket_api.websocket_command({vol.Required("type"): "boilernaya/gas",
                                  vol.Optional("action", default="info"): vol.In(["info", "reading", "clear"]),
                                  vol.Optional("m3"): vol.Coerce(float)})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_gas(hass: HomeAssistant, connection, msg) -> None:
    """Газ: поправка по счётчику, ввод показания, что сейчас в RP."""
    from .const import BOILER_MODELS
    entry = _entry(hass)
    rd = getattr(entry, "runtime_data", None) if entry else None
    gc = rd.services.get("gas") if rd else None
    if gc is None:
        connection.send_result(msg["id"], {"loaded": False, "models": BOILER_MODELS})
        return
    try:
        if msg["action"] == "reading":
            if msg.get("m3") is None or msg["m3"] < 0:
                raise ValueError("Введите показание счётчика, м³")
            gc.add_reading(msg["m3"])
        elif msg["action"] == "clear":
            gc.clear_readings()
    except ValueError as err:
        connection.send_error(msg["id"], "bad_value", str(err))
        return
    connection.send_result(msg["id"], {"loaded": True, "models": BOILER_MODELS, **gc.info()})
