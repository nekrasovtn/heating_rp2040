"""Свои панели «Бойлерной» на боковой панели HA (без Lovelace): «Отопление» и «Вода».

JS лежит в папке компонента (www/), отдаётся по /boilernaya_ui/ без кеша, поэтому новая
версия панели приходит вместе с обновлением компонента без перезапуска браузера.
Настройки вида (тема, фон) хранятся в .storage/boilernaya_ui и общие для всех устройств.
"""
from __future__ import annotations

import asyncio
import base64
import hashlib
import json
import logging
import os
import re
from typing import Any

import voluptuous as vol

from homeassistant.components import frontend, panel_custom, websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.storage import Store

from .const import DOMAIN, TEMPERATURE_SLOTS, ZONES
from .hub import device_entity_map, find_device_with

_LOGGER = logging.getLogger(__name__)
URL_BASE = "/boilernaya_ui"
WWW = os.path.join(os.path.dirname(__file__), "www")
PANEL_JS = "boilernaya-panel.js"
PANELS = {"ventilation": ("boilernaya-vent", "Вентиляция", "mdi:fan"),
          "heating": ("boilernaya-heat", "Отопление", "mdi:radiator"),
          "water": ("boilernaya-voda", "Водоочистка", "mdi:water-check")}
_KEY = f"{DOMAIN}_panels"
_STORE: Store | None = None
UI_DEFAULTS = {"theme": "auto", "bg": "mist", "bg_image": None, "blur": 18, "titles": {},
               "accent": "theme", "palette": "theme", "chart": "smooth", "anim": "full"}
_UI_KEY_RE = __import__("re").compile(r"^[a-z_]{2,20}$")
THEMES = ("auto", "warm", "nord", "graphite")


def _js_version() -> str:
    try:
        with open(os.path.join(WWW, PANEL_JS), "rb") as fh:
            return hashlib.md5(fh.read()).hexdigest()[:8]
    except OSError:
        return "0"


async def _store(hass: HomeAssistant) -> Store:
    global _STORE
    if _STORE is None:
        _STORE = Store(hass, 1, f"{DOMAIN}_ui")
    return _STORE


async def load_ui(hass: HomeAssistant) -> dict:
    data = await (await _store(hass)).async_load() or {}
    return {**UI_DEFAULTS, **data}


def ventilation_device(hass, entry):
    return entry.data.get("ventilation_device") or find_device_with(hass, "binary_sensor/V11 Запрос вентиляции")


async def ensure_ventilation_panel(hass, device_id):
    """ESP can first appear after the Boilernaya config entry has already loaded."""
    st = hass.data.get(_KEY)
    if not device_id or not st or not st["static"]:
        return
    async with st.setdefault("vent_lock", asyncio.Lock()):
        if PANELS["ventilation"][0] not in st["panels"]:
            await _register_panel(hass, st, "ventilation", await load_ui(hass), _js_version())


async def _register_panel(hass, st, kind, ui, ver):
    path, title, icon = PANELS[kind]
    side = ui.get(f"side_{kind}", True) is not False
    script = ui.get("panel_script") or ""
    module_url = f"{URL_BASE}/{PANEL_JS}?v={ver}"
    if script and re.fullmatch(r"[a-f0-9]{16}", script):
        module_url = f"/local/boilernaya/panel-{script}.js?v={script}"
    await panel_custom.async_register_panel(
        hass, frontend_url_path=path, webcomponent_name="boilernaya-panel",
        module_url=module_url,
        sidebar_title=((ui.get("titles") or {}).get(kind) or title) if side else None,
        sidebar_icon=icon if side else None, require_admin=False, config={"kind": kind}, embed_iframe=False)
    st["panels"].add(path)


async def async_setup_panels(hass: HomeAssistant, hub) -> None:
    """Зарегистрировать статику и панели (вызывается при настройке записи)."""
    st = hass.data.setdefault(_KEY, {"static": False, "panels": set()})
    st["hub"] = hub
    if not st["static"]:
        try:
            from homeassistant.components.http import StaticPathConfig
            await hass.http.async_register_static_paths([StaticPathConfig(URL_BASE, WWW, False)])
        except ImportError:      # старый HA
            hass.http.register_static_path(URL_BASE, WWW, cache_headers=False)
        st["static"] = True
    ui = await load_ui(hass)
    want = {"ventilation": bool(ventilation_device(hass, hub.entry)), "heating": hub.has_heating, "water": hub.has_water}
    ver = _js_version()
    for kind, (path, title, icon) in PANELS.items():
        if path in st["panels"]:
            frontend.async_remove_panel(hass, path)
            st["panels"].discard(path)
        if not want.get(kind):
            continue
        if kind == "ventilation":
            await ensure_ventilation_panel(hass, True)
        else:
            await _register_panel(hass, st, kind, ui, ver)


@callback
def async_remove_panels(hass: HomeAssistant) -> None:
    st = hass.data.get(_KEY) or {}
    for path in list(st.get("panels", ())):
        frontend.async_remove_panel(hass, path)
        st["panels"].discard(path)


def _own_map(hass: HomeAssistant, entry) -> dict[str, str]:
    reg = er.async_get(hass)
    pre = entry.entry_id + "_"
    return {e.unique_id[len(pre):]: e.entity_id for e in er.async_entries_for_config_entry(reg, entry.entry_id)
            if e.unique_id.startswith(pre)}


@websocket_api.websocket_command({vol.Required("type"): "boilernaya/ui"})
@websocket_api.async_response
async def ws_ui(hass: HomeAssistant, connection, msg) -> None:
    """Всё, что нужно панели: сущности по ключам ESP, зоны, настройки вида."""
    entries = hass.config_entries.async_entries(DOMAIN)
    entry = entries[0] if entries else None
    hub = getattr(entry, "runtime_data", None) if entry else None
    if hub is None:
        connection.send_error(msg["id"], "not_ready", "Бойлерная не настроена")
        return
    from .hydraulics import snapshot
    opts = hub.opts
    inactive = {str(z) for z in (opts.get("inactive_zones") or [])}
    names = opts.get("zone_names") or {}
    zones = [{"n": i + 1, "code": code, "base": base, "name": names.get(str(i + 1)) or base,
              "inactive": str(i + 1) in inactive} for i, (code, base) in enumerate(ZONES)]
    connection.send_result(msg["id"], {
        "maps": {"V": device_entity_map(hass, ventilation_device(hass, entry)), "H": hub.heat, "W": hub.water, "S": hub.soft, "B": _own_map(hass, entry)},
        "hydraulics": snapshot(entry.data.get("heating_device"), opts),
        "zones": zones, "temperatureSlots": TEMPERATURE_SLOTS, "ui": await load_ui(hass), "admin": connection.user.is_admin,
        "forecast_hours": opts.get("forecast_hours") or 3,
        "weather": opts.get("weather_entity"),
    })


@websocket_api.websocket_command({vol.Required("type"): "boilernaya/ui_set", vol.Required("ui"): dict})
@websocket_api.async_response
async def ws_ui_set(hass: HomeAssistant, connection, msg) -> None:
    """Тема, фон, своя картинка фона (data:image/...;base64 - сохраняется в папку www)."""
    cur = await load_ui(hass)
    new = msg["ui"]
    if "panel_script" in new:
        if not connection.user.is_admin:
            connection.send_error(msg["id"], "unauthorized", "Для замены панелей нужен администратор")
            return
        revision = new["panel_script"]
        if not isinstance(revision, str) or not re.fullmatch(r"[a-f0-9]{16}", revision):
            connection.send_error(msg["id"], "invalid_format", "Неверная версия панелей")
            return
        script = hass.config.path("www", "boilernaya", f"panel-{revision}.js")
        if not await hass.async_add_executor_job(os.path.isfile, script):
            connection.send_error(msg["id"], "not_found", "Версия панели не найдена")
            return
    if new.get("theme") in THEMES:
        cur["theme"] = new["theme"]
    if isinstance(new.get("bg"), str) and len(new["bg"]) < 40:
        cur["bg"] = new["bg"]
    if isinstance(new.get("blur"), (int, float)):
        cur["blur"] = max(0, min(40, int(new["blur"])))
    # прочие простые настройки вида (акцент, палитра графиков, анимации...) - короткие строки
    for k, v in new.items():
        if k in ("theme", "bg", "blur", "bg_image_data", "bg_image", "titles") or not _UI_KEY_RE.match(str(k)):
            continue
        if isinstance(v, (bool, int, float)) or (isinstance(v, str) and len(v) <= 40):
            cur[k] = v
    img = new.get("bg_image_data")
    if isinstance(img, str) and img.startswith("data:image/"):
        head, _, b64 = img.partition(",")
        ext = "png" if "png" in head else "webp" if "webp" in head else "jpg"
        raw = base64.b64decode(b64)
        if len(raw) > 6_000_000:
            connection.send_error(msg["id"], "too_big", "Картинка больше 6 МБ")
            return
        folder = hass.config.path("www", "boilernaya")
        name = f"bg-{hashlib.md5(raw).hexdigest()[:10]}.{ext}"

        def _write() -> None:
            os.makedirs(folder, exist_ok=True)
            for f in os.listdir(folder):
                if f.startswith("bg-") and f != name:
                    try:
                        os.remove(os.path.join(folder, f))
                    except OSError:
                        pass
            with open(os.path.join(folder, name), "wb") as fh:
                fh.write(raw)
        await hass.async_add_executor_job(_write)
        cur["bg_image"] = f"/local/boilernaya/{name}"
        cur["bg"] = "image"
    cur.pop("refresh", None)
    await (await _store(hass)).async_save(cur)
    # видимость в боковом меню или обновлённые файлы панели (refresh - новый адрес скрипта, мимо кэша браузера)
    if new.get("refresh") or "panel_script" in new or any(k.startswith("side_") for k in new):
        st = hass.data.get(_KEY) or {}
        if st.get("hub") is not None:
            await async_setup_panels(hass, st["hub"])
    hass.bus.async_fire(f"{DOMAIN}_ui_updated", {})
    connection.send_result(msg["id"], cur)


@websocket_api.websocket_command({vol.Required("type"): "boilernaya/ventilation_history",
                                 vol.Required("entity_id"): str, vol.Required("hours"): int})
@websocket_api.async_response
async def ws_ventilation_history(hass: HomeAssistant, connection, msg) -> None:
    """Почасовые точки из журнала ESP: дополняют историю HA после перерыва связи."""
    entries = hass.config_entries.async_entries(DOMAIN)
    hub = getattr(entries[0], "runtime_data", None) if entries else None
    journal = hub.services.get("vent_history") if hub else None
    if journal is None:
        connection.send_error(msg["id"], "not_ready", "Журнал вентиляции не настроен")
        return
    connection.send_result(msg["id"], {"points": journal.points(msg["entity_id"], msg["hours"])})


@websocket_api.websocket_command({
    vol.Required("type"): "boilernaya/offers",
    vol.Required("op"): vol.In(["check", "inbox", "claim", "allow", "revoke"]),
    vol.Optional("terms"): vol.All(str, vol.Length(max=36)),
    vol.Optional("prompt_id"): vol.All(str, vol.Length(max=36)),
})
@websocket_api.async_response
async def ws_offers(hass: HomeAssistant, connection, msg) -> None:
    """Pass the authenticated HA identity only over the local add-on socket."""
    try:
        async with asyncio.timeout(16):
            reader, writer = await asyncio.open_unix_connection(
                hass.config.path(".storage", ".boilernaya-offers.sock"), limit=262144)
            try:
                payload = {k: msg[k] for k in ("op", "terms", "prompt_id") if k in msg}
                payload["uid"] = connection.user.id
                writer.write(json.dumps(payload).encode() + b"\n")
                await writer.drain()
                result = json.loads(await reader.readline())
            finally:
                writer.close()
    except (OSError, ValueError, TimeoutError):
        connection.send_error(msg["id"], "offers_unavailable", "Проверьте доступ к Бойлерной и Connect")
        return
    connection.send_result(msg["id"], result)


@callback
def async_register_ws(hass: HomeAssistant) -> None:
    websocket_api.async_register_command(hass, ws_offers)
    websocket_api.async_register_command(hass, ws_ui)
    websocket_api.async_register_command(hass, ws_ui_set)
    websocket_api.async_register_command(hass, ws_ventilation_history)
