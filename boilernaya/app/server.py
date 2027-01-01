"""Приложение «Бойлерная»: веб-интерфейс в боковой панели Home Assistant.

Делает три вещи:
1. ставит и обновляет интеграцию «Бойлерная» (custom_components/boilernaya);
2. ведёт мастер первичной настройки и хранит настройки в самой интеграции;
3. собирает панели «Отопление», «Вентиляция» и «Вода» под найденные устройства.
Вся работа с HA - через Supervisor (токен приложения), без паролей пользователя.
"""
from __future__ import annotations

import asyncio
import base64
import filecmp
import hashlib
import io
import json
import logging
import os
import re
import runpy
import shutil
import uuid
import zipfile
from contextlib import suppress
from dataclasses import dataclass
from datetime import datetime, timezone

import aiohttp
from aiohttp import web

import generator
import tpp06 as panel_service
import tpp06_recovery
from tpp06_login import SavedLogins
import connect as connect_client

LOG = logging.getLogger("boilernaya")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

def _token() -> str:
    tok = os.environ.get("SUPERVISOR_TOKEN", "")
    if not tok:   # под s6-overlay окружение контейнера лежит в файлах
        try:
            with open("/run/s6/container_environment/SUPERVISOR_TOKEN", encoding="utf-8") as fh:
                tok = fh.read().strip()
        except OSError:
            pass
    return tok


TOKEN = _token()
CORE_API = "http://supervisor/core/api"
CORE_WS = "ws://supervisor/core/websocket"
HERE = os.path.dirname(os.path.abspath(__file__))
INTEG_SRC = os.path.join(HERE, "integration")
# On a fresh HA installation there may be no registered integration WS commands
# until the first entry exists. Load only the dependency-free planning module.
_compile_hydraulics = runpy.run_path(os.path.join(INTEG_SRC, "hydraulics.py"))["compile_plan"]
INTEG_DST = "/homeassistant/custom_components/boilernaya"
DATA = "/data/settings.json"
DOMAIN = "boilernaya"
DASHBOARDS = {
    "home": {"url_path": "boilernaya-home", "title": "Обзор дома", "icon": "mdi:home-variant-outline"},
    "ventilation": {"url_path": "boilernaya-ventilation", "title": "Вентиляция", "icon": "mdi:fan"},
    "heating": {"url_path": "boilernaya-heating", "title": "Отопление", "icon": "mdi:radiator"},
    "water": {"url_path": "boilernaya-water", "title": "Вода", "icon": "mdi:water"},
}
MARKERS = {"ventilation_device": "binary_sensor/V11 Запрос вентиляции", "heating_device": "climate/Boiler Бойлер", "water_device": "sensor/Salt level",
           "softener_device": "binary_sensor/Oxidizer board link"}
TPP06_DEVICE = "tpp06_device"
TPP06_MARKER = "binary_sensor/Экран в ожидании"
TPP06_NODE = "sensor/Узел TPP06"
TPP06_PHOTO_BYTES = 320 * 480 * 2
TPP06_PHOTO_CHUNK = 6144
_tpp06_photo_lock = asyncio.Lock()
_tpp06_recovery_lock = asyncio.Lock()
TPP06_ENTITY_FIELDS = {
    **{f"button{i}": (f"Кнопка {i} — сущность HA", "button") for i in range(1, 4)},
    **{f"quick{i}": (f"Центр · сущность {i}", "quick") for i in range(1, 7)},
    **{f"chart{i}": (f"График {i} · датчик HA", "chart") for i in range(1, 5)},
    "weather": ("Погода · источник прогноза", "weather"),
    "appearance": ("Внешний вид TPP06", "appearance"),
}
TPP06_TOGGLE_DOMAINS = {"switch", "light", "fan", "input_boolean", "button"}
TPP06_SENSOR_DOMAINS = {"sensor", "binary_sensor", "number", "input_number"}
VENT_PROXY_ENTITY_IDS = {
    "binary_sensor.boilernaya_ventilation_presence",
    "binary_sensor.boilernaya_ventilation_activity",
    "sensor.boilernaya_ventilation_indoor_temperature",
    "sensor.boilernaya_ventilation_outdoor_temperature",
    "sensor.boilernaya_ventilation_air_velocity",
    "sensor.boilernaya_ventilation_measured_flow",
    "sensor.boilernaya_ventilation_humidity",
}


# ------------------------------------------------------------------ HA connection
class HA:
    def __init__(self) -> None:
        self.session: aiohttp.ClientSession | None = None
        self.ws: aiohttp.ClientWebSocketResponse | None = None
        self.msg_id = 0
        self.pending: dict[int, asyncio.Future] = {}
        self.lock = asyncio.Lock()
        self.reader: asyncio.Task | None = None

    async def start(self) -> None:
        self.session = aiohttp.ClientSession()

    async def _connect(self) -> None:
        assert self.session
        ws = await self.session.ws_connect(CORE_WS, heartbeat=30, max_msg_size=64 * 1024 * 1024)
        msg = await ws.receive_json()
        if msg.get("type") != "auth_required":
            raise RuntimeError(f"unexpected {msg}")
        await ws.send_json({"type": "auth", "access_token": TOKEN})
        msg = await ws.receive_json()
        if msg.get("type") != "auth_ok":
            raise RuntimeError(f"auth failed: {msg}")
        self.ws = ws
        self.reader = asyncio.create_task(self._read(ws))

    async def _read(self, ws) -> None:
        try:
            async for m in ws:
                if m.type != aiohttp.WSMsgType.TEXT:
                    continue
                data = json.loads(m.data)
                fut = self.pending.pop(data.get("id"), None)
                if fut and not fut.done():
                    fut.set_result(data)
        finally:
            self.ws = None
            for fut in self.pending.values():
                if not fut.done():
                    fut.set_exception(ConnectionError("Home Assistant недоступен"))
            self.pending.clear()

    async def call(self, msg: dict, timeout: float = 60):
        async with self.lock:
            for attempt in (1, 2):
                if self.ws is None or self.ws.closed:
                    await self._connect()
                self.msg_id += 1
                mid = self.msg_id
                fut = asyncio.get_running_loop().create_future()
                self.pending[mid] = fut
                try:
                    await self.ws.send_json({**msg, "id": mid})
                    break
                except (ConnectionError, RuntimeError):   # HA перезапускался - переподключаемся
                    self.pending.pop(mid, None)
                    self.ws = None
                    if attempt == 2:
                        raise
        res = await asyncio.wait_for(fut, timeout)
        if not res.get("success", False):
            err = res.get("error") or {}
            raise HAError(err.get("code", "error"), err.get("message", str(res)))
        return res.get("result")

    async def rest(self, method: str, path: str, payload: dict | None = None):
        assert self.session
        async with self.session.request(method, CORE_API + path, json=payload,
                                        headers={"Authorization": f"Bearer {TOKEN}"}) as r:
            text = await r.text()
            if r.status >= 400:
                raise HAError(str(r.status), text[:500])
            return json.loads(text) if text else None


class HAError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


ha = HA()
connect_manager = connect_client.ConnectManager(ha)


# ------------------------------------------------------------------ helpers
def load_settings() -> dict:
    try:
        with open(DATA, encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return {}


def save_settings(s: dict) -> None:
    os.makedirs(os.path.dirname(DATA), exist_ok=True)
    tmp = DATA + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(s, fh, ensure_ascii=False, indent=1)
    os.replace(tmp, DATA)


def manifest_version(path: str) -> str | None:
    try:
        with open(os.path.join(path, "manifest.json"), encoding="utf-8") as fh:
            return json.load(fh).get("version")
    except (OSError, ValueError):
        return None


def integration_files_state() -> dict:
    bundled, installed = manifest_version(INTEG_SRC), manifest_version(INTEG_DST)
    same = installed is not None and _same_tree(INTEG_SRC, INTEG_DST)
    return {"bundled": bundled, "installed": installed, "up_to_date": same}


def _same_tree(a: str, b: str) -> bool:
    for root, _dirs, files in os.walk(a):
        rel = os.path.relpath(root, a)
        for f in files:
            if f.endswith(".pyc"):
                continue
            other = os.path.join(b, rel, f)
            if not os.path.exists(other) or not filecmp.cmp(os.path.join(root, f), other, shallow=False):
                return False
    return True


def _replace_integration(source: str) -> None:
    """Резервные копии находятся вне custom_components и не сканируются HA."""
    import tempfile
    with open(os.path.join(source, "manifest.json"), encoding="utf-8") as fh:
        if json.load(fh).get("domain") != DOMAIN:
            raise ValueError("Неверный domain интеграции")
    for root, _dirs, files in os.walk(source):
        for name in files:
            if name.endswith(".py"):
                path = os.path.join(root, name)
                with open(path, encoding="utf-8") as fh:
                    compile(fh.read(), path, "exec")
    parent = os.path.dirname(INTEG_DST)
    os.makedirs(parent, exist_ok=True)
    backup_root = os.path.join(os.path.dirname(parent), ".boilernaya-installs")
    os.makedirs(backup_root, exist_ok=True)
    work = tempfile.mkdtemp(prefix="install-", dir=backup_root)
    staged = os.path.join(work, "new")
    previous = os.path.join(work, "previous")
    shutil.copytree(source, staged, ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))
    for suffix in (".old", ".new"):
        legacy = INTEG_DST + suffix
        if os.path.exists(legacy):
            os.replace(legacy, os.path.join(work, "legacy" + suffix))
    had_previous = os.path.exists(INTEG_DST)
    if had_previous:
        os.replace(INTEG_DST, previous)
    try:
        os.replace(staged, INTEG_DST)
    except Exception:
        if had_previous:
            os.replace(previous, INTEG_DST)
        raise


def install_integration() -> None:
    _replace_integration(INTEG_SRC)
    LOG.info("Интеграция установлена: %s", manifest_version(INTEG_DST))


def esp_key(uid: str | None) -> str | None:
    if not uid:
        return None
    parts = uid.split("/")
    return parts[2] + "/" + "/".join(parts[3:]) if len(parts) >= 4 else None


def tpp06_entity_ids(registry: list, device_id: str | None) -> dict:
    if not device_id:
        return {}
    text_entries = [entry for entry in registry if entry.get("device_id") == device_id
                    and entry.get("platform") == "esphome" and entry.get("disabled_by") is None
                    and entry["entity_id"].startswith("text.")]
    ids = {}
    for key, (name, _) in TPP06_ENTITY_FIELDS.items():
        for entry in text_entries:
            original = entry.get("original_name") or ""
            uid = entry.get("unique_id") or ""
            if (esp_key(uid) == f"text/{name}" or original == name
                    or original.endswith(" " + name) or uid.endswith("-text-" + name)):
                ids[key] = entry["entity_id"]
                break
    return ids


async def collect() -> dict:
    """Всё, что нужно интерфейсу: устройства, сущности, запись интеграции, кандидаты."""
    ents, devs, states = await asyncio.gather(
        ha.call({"type": "config/entity_registry/list"}),
        ha.call({"type": "config/device_registry/list"}),
        ha.call({"type": "get_states"}))
    entries = await ha.call({"type": "config_entries/get", "domain": DOMAIN})
    entry = entries[0] if entries else None
    dev_name = {d["id"]: d.get("name_by_user") or d.get("name") for d in devs}
    dev_sw = {d["id"]: d.get("sw_version") for d in devs}
    dev_orig = {d["id"]: d.get("name") for d in devs}   # имя из прошивки (без переименования в HA)
    found: dict[str, str] = {}
    by_dev: dict[str, dict[str, str]] = {}
    esphome_devs: dict[str, str] = {}
    esphome_entries: dict[str, set[str]] = {}
    markers = dict(MARKERS)
    update_channel_value = update_channel()
    if update_channel_value == "developer":
        markers[TPP06_DEVICE] = TPP06_MARKER
    for e in ents:
        if e.get("platform") != "esphome" or not e.get("device_id"):
            continue
        esphome_devs[e["device_id"]] = dev_name.get(e["device_id"]) or e["device_id"]
        if update_channel_value == "developer" and e.get("config_entry_id"):
            esphome_entries.setdefault(e["device_id"], set()).add(e["config_entry_id"])
        k = esp_key(e.get("unique_id"))
        if not k:
            continue
        if e.get("disabled_by") is None:
            by_dev.setdefault(e["device_id"], {})[k] = e["entity_id"]
        for role, marker in markers.items():
            if k == marker:
                found.setdefault(role, e["device_id"])
    opts: dict = {}
    data: dict = {}
    info = None
    if entry and entry.get("state") == "loaded":
        try:
            info = await ha.call({"type": "boilernaya/info"})
            opts, data = info["options"], info["data"]
        except HAError:
            info = None
    devices = {role: data.get(role) or found.get(role) for role in markers}
    own: dict[str, str] = {}
    if entry:
        pre = entry["entry_id"] + "_"
        for e in ents:
            if e.get("platform") == DOMAIN and str(e.get("unique_id", "")).startswith(pre):
                own[e["unique_id"][len(pre):]] = e["entity_id"]
    vent_proxy_ids = VENT_PROXY_ENTITY_IDS | {
        entity_id for key, entity_id in own.items() if key.startswith("ventilation_")
    }
    st = {s["entity_id"]: s for s in states}
    scheme = load_settings().get("water_scheme", "two")
    maps = {"V": by_dev.get(devices.get("ventilation_device") or "", {}),
            "H": by_dev.get(devices.get("heating_device") or "", {}),
            "W": by_dev.get(devices.get("water_device") or "", {}),
            "S": by_dev.get(devices.get("softener_device") or "", {}), "B": own,
            "O": {"forecast_hours": str(opts.get("forecast_hours") or 3)}}   # настройки - для подписей на панелях
    if scheme != "two":   # один клапан: всё про умягчитель (а без соли - и про соль) на панелях не нужно
        drop = ("Softener",) + (() if scheme == "salt" else ("Salt", "salt", "Regenerations since salt"))
        maps["W"] = {k: v for k, v in maps["W"].items() if not any(d in k for d in drop)}
    sync_cards_entities(maps)
    inactive = {int(z) for z in (opts.get("inactive_zones") or []) if str(z).isdigit()}
    znames = {int(k): v for k, v in (opts.get("zone_names") or {}).items() if str(k).isdigit() and v}
    groups = {}
    for name, key in (("heating", "H"), ("water", "W")):
        if maps[key]:
            try:
                groups[name] = generator.build_all(name, maps, inactive, znames)[1]
                if name == "water":
                    groups[name] = salt_relabel(groups[name])
            except Exception:  # noqa: BLE001
                LOG.exception("settings groups %s", name)
    adaptive = [{"label": label, "entity_id": maps["H"][key]} for key, label in (
        ("switch/A11 Отопление: длинный цикл", "Объединять запросы · цикл 40 мин"),
        ("number/A12 Вентиляция: адрес RTU", "Адрес RTU · 214–216 или 0 для Wi-Fi"),
    ) if maps["H"].get(key)]
    if adaptive:
        groups.setdefault("heating", []).append({"title": "Цикл отопления и вентиляция", "items": adaptive})
    vent = build_vent_groups(maps.get("V") or {})   # у вентиляции нет шаблона Lovelace - группы строим по карте
    if vent:
        groups["vent"] = vent
    want = set(own.values()) | {i["entity_id"] for g in groups.values() for gr in g for i in gr["items"]}
    panel_entities = tpp06_entity_ids(ents, devices.get(TPP06_DEVICE))
    panel_version = re.match(r"^(\d+)\.(\d+)\.(\d+)(?:\s|$)", dev_sw.get(devices.get(TPP06_DEVICE)) or "")
    panel_version = tuple(map(int, panel_version.groups())) if panel_version else (0, 0, 0)
    panel_configurable = panel_version >= (0, 4, 0) or bool(panel_entities)
    panel_id = devices.get(TPP06_DEVICE)
    panel_node_entity = by_dev.get(panel_id or "", {}).get(TPP06_NODE)
    if panel_id and not panel_node_entity:
        panel_node_entity = next((e["entity_id"] for e in ents
                                 if e.get("device_id") == panel_id and e.get("platform") == "esphome"
                                 and e["entity_id"].startswith("sensor.") and e.get("disabled_by") is None
                                 and (e.get("original_name") or "").endswith("Узел TPP06")), None)
    if panel_node_entity:
        want.add(panel_node_entity)
    want.update(eid for eid in panel_entities.values() if eid)
    our_devs = {d for d in devices.values() if d}
    updates = [e["entity_id"] for e in ents if e["entity_id"].startswith("update.")
               and e.get("disabled_by") is None
               and (e.get("device_id") in our_devs or e.get("platform") == DOMAIN)]
    want |= set(updates)
    import re as _re
    want |= {e for k, e in maps["H"].items() if _re.search(r"/(K\d+ |Ветер|Прогноз|HA \d|HW\d+ |OUT\d+ |SN|SL\d+ |BOIL\d+ |MOD |FW\d+ )", k)}
    want |= {s["entity_id"] for s in states if s["entity_id"].startswith("weather.") or s["entity_id"] == "sun.sun"}
    for mk in ("H", "W", "S", "V"):   # для «Обзора»: все показания контроллеров
        want |= {e for k, e in maps[mk].items() if k.split("/", 1)[0] in ("sensor", "binary_sensor", "text_sensor", "climate")}
    ATTRS = ("через_часов", "по_комнатам", "friendly_name", "unit_of_measurement", "min", "max", "step", "mode", "options",
             "installed_version", "latest_version", "in_progress", "update_percentage", "title", "release_summary",
             "device_class", "release_url", "temperature", "humidity", "cloud_coverage", "wind_speed",
             "wind_speed_unit", "pressure", "pressure_unit", "temperature_unit", "elevation", "attribution",
             "current_temperature", "hvac_action", "target_temp_low", "supported_features")
    cand = {"energy": [], "power": [], "media_player": [], "weather": [],
            "temperature": [], "illuminance": [], "wind": [], "percent": [], "voltage": [], "current": [],
            "vent_presence": [], "vent_activity": [], "vent_flow": [], "vent_entities": [], "tpp06_sensors": []}
    for s in states:
        a = s.get("attributes", {})
        dom = s["entity_id"].split(".")[0]
        row = {"entity_id": s["entity_id"], "name": a.get("friendly_name", s["entity_id"]),
               "state": s.get("state"), "unit": a.get("unit_of_measurement")}
        if dom in TPP06_SENSOR_DOMAINS and update_channel_value == "developer":
            cand["tpp06_sensors"].append({**row, "device_class": a.get("device_class")})
        if s["entity_id"] in vent_proxy_ids:
            continue
        cand["vent_entities"].append(row)
        if dom in ("person", "device_tracker", "group"):
            cand["vent_presence"].append(row)
        if dom in ("binary_sensor", "input_boolean", "group"):
            cand["vent_activity"].append(row)
        if dom == "sensor" and row["unit"] in ("m³/h", "m³/ч", "m3/h"):
            cand["vent_flow"].append(row)
        if dom == "sensor" and (a.get("device_class") == "temperature" or row["unit"] in ("°C", "℃")):
            cand["temperature"].append(row)
        elif dom == "sensor" and a.get("device_class") in ("energy", "power", "illuminance", "voltage", "current"):
            cand[a["device_class"]].append(row)
        elif dom == "sensor" and (a.get("device_class") == "wind_speed"
                                  or a.get("unit_of_measurement") in ("m/s", "km/h", "mph")):
            cand["wind"].append(row)
        elif dom == "sensor" and a.get("unit_of_measurement") == "%" and a.get("device_class") in (None, ""):
            cand["percent"].append(row)
        elif dom in ("media_player", "weather"):
            cand[dom].append(row)
    services = await ha.call({"type": "get_services"})
    panel_node = st.get(panel_node_entity, {}).get("state") or ""
    photo_services = {}
    if re.fullmatch(r"[a-z0-9-]{1,63}", panel_node):
        actions = services.get("esphome", {})
        for screen, action in (("home", "panel_background"), ("lock", "panel_lock_background")):
            name = panel_node.replace("-", "_") + "_" + action
            if name in actions:
                photo_services[screen] = name
    appearance = st.get(panel_entities.get("appearance"), {}).get("state") or ""
    lock_appearance = bool(re.fullmatch(r"[0-9]+(?:,[0-9]+){18}", appearance))
    cand["notify"] = [{"entity_id": n, "name": n} for n in sorted(services.get("notify", {}))
                      if n not in ("notify", "persistent_notification", "send_message")]
    for k in cand:
        cand[k].sort(key=lambda r: r["name"].lower())
    return {
        "entry": entry, "info": info, "options": opts, "data": data,
        "devices": {r: ({"id": d, "name": esphome_devs.get(d, d)} if d else None) for r, d in devices.items()},
        "esphome_devices": [
            {"id": k, "name": v, **({"entry_id": next(iter(esphome_entries[k]))}
                                    if len(esphome_entries.get(k, ())) == 1 else {})}
            for k, v in sorted(esphome_devs.items(), key=lambda x: x[1])
        ],
        "maps": maps,
        "tpp06_entities": panel_entities,
        "tpp06_configurable": panel_configurable,
        "tpp06_photo_supported": panel_version >= (0, 5, 7) or bool(photo_services),
        "tpp06_lock_appearance": lock_appearance or panel_version >= (0, 5, 8) or "lock" in photo_services,
        "tpp06_photo_services": photo_services,
        "tpp06_builtin_chart_names": panel_version >= (0, 5, 2),
        "groups": groups,
        "esp": {role: {"device_id": d, "name": esphome_devs.get(d), "orig": dev_orig.get(d), "sw": dev_sw.get(d)}
                for role, d in devices.items() if d},
        "updates": updates,
        "states": {k: {"state": v["state"], "name": v["attributes"].get("friendly_name"),
                       "attr": {a: v["attributes"][a] for a in ATTRS if a in v["attributes"]}}
                   for k, v in st.items() if k in want},
        "candidates": cand,
    }


# ------------------------------------------------------------------ setup / options
FLOW_DEVICE_KEYS = ("ventilation_device", "heating_device", "water_device", "softener_device", TPP06_DEVICE)


async def create_entry(devices: dict) -> str:
    flow = await ha.rest("POST", "/config/config_entries/flow", {"handler": DOMAIN})
    fid = flow["flow_id"]
    step = await ha.rest("POST", f"/config/config_entries/flow/{fid}",
                         {k: v for k, v in devices.items() if k in FLOW_DEVICE_KEYS and v})
    for _ in range(5):
        if step.get("type") == "create_entry":
            return step["result"]["entry_id"] if isinstance(step.get("result"), dict) else step.get("result")
        if step.get("type") != "form":
            raise HAError("flow", json.dumps(step, ensure_ascii=False)[:400])
        if step.get("errors"):
            raise HAError("flow", json.dumps(step["errors"], ensure_ascii=False))
        payload = {"energy_source": "rp"} if step.get("step_id") == "energy" else {}
        step = await ha.rest("POST", f"/config/config_entries/flow/{fid}", payload)
    raise HAError("flow", "мастер интеграции не завершился")


async def apply_settings(body: dict) -> dict:
    devices = body.get("devices") or {}
    options = body.get("options") or {}
    entries = await ha.call({"type": "config_entries/get", "domain": DOMAIN})
    if not entries:
        await create_entry(devices)
        await asyncio.sleep(3)
    data = {k: v for k, v in devices.items() if k in FLOW_DEVICE_KEYS}
    for _ in range(10):
        try:
            return await ha.call({"type": "boilernaya/configure", "data": data, "options": options,
                                  **({"hydraulic_change": body["hydraulic_change"]} if "hydraulic_change" in body else {})})
        except HAError as err:
            if err.code != "unknown_command":
                raise
            await asyncio.sleep(2)
    raise HAError("not_loaded", "интеграция не загрузилась")


BACKUP_DIR = "/data/backups"
KEEP_BACKUPS = 10
_dashboard_lock = asyncio.Lock()


def _hash(cfg) -> str:
    import hashlib
    return hashlib.sha1(json.dumps(cfg, ensure_ascii=False, sort_keys=True).encode()).hexdigest()[:16]


def _backup_path(name: str) -> str:
    return os.path.join(BACKUP_DIR, name)


def list_backups(name: str) -> list[dict]:
    out = []
    d = _backup_path(name)
    if not os.path.isdir(d):
        return out
    for f in sorted(os.listdir(d), reverse=True):
        if not f.endswith(".json"):
            continue
        try:
            with open(os.path.join(d, f), encoding="utf-8") as fh:
                payload = json.load(fh)
                meta = payload.get("meta") if isinstance(payload, dict) else None
        except (OSError, ValueError):
            continue
        if isinstance(meta, dict):
            out.append({**meta, "id": f[:-5]})
    return out


def save_backup(name: str, cfg: dict, reason: str) -> None:
    d = _backup_path(name)
    os.makedirs(d, exist_ok=True)
    now = datetime.now().astimezone()
    path = os.path.join(d, now.strftime("%Y%m%d-%H%M%S-%f") + ".json")
    temp = path + ".tmp"
    with open(temp, "w", encoding="utf-8") as fh:
        json.dump({"meta": {"time": now.strftime("%d.%m.%Y %H:%M:%S"), "reason": reason}, "config": cfg},
                  fh, ensure_ascii=False)
    os.replace(temp, path)
    for old in list_backups(name)[KEEP_BACKUPS:]:
        with suppress(OSError):
            os.remove(os.path.join(d, old["id"] + ".json"))


def read_backup(name: str, backup_id: str) -> dict:
    if name not in {*DASHBOARDS, "native", "dom"} or not re.fullmatch(r"[0-9]{8}-[0-9]{6}(?:-[0-9]{6})?", backup_id or ""):
        raise ValueError("Неизвестная резервная копия")
    with open(os.path.join(_backup_path(name), backup_id + ".json"), encoding="utf-8") as fh:
        cfg = json.load(fh)["config"]
    if not isinstance(cfg, dict):
        raise ValueError("Резервная копия повреждена")
    return cfg


async def current_config(url: str) -> dict | None:
    try:
        return await ha.call({"type": "lovelace/config", "url_path": url, "force": True})
    except HAError as err:
        if err.code != "config_not_found":
            raise
        return None


SALT_WORDS = (("Обезжелезивание (Оксидайзер)", "Умягчитель"), ("Обезжелезивание", "Умягчитель"),
              ("оксидайзером", "умягчителем"), ("оксидайзера", "умягчителя"), ("оксидайзеру", "умягчителю"),
              ("Оксидайзера", "Умягчителя"), ("оксидайзер", "умягчитель"), ("Оксидайзер", "Умягчитель"))


def salt_relabel(obj):
    """Один клапан с солью (комбинированный фильтр): на панелях он «Умягчитель», а не «Оксидайзер»."""
    if load_settings().get("water_scheme") != "salt":
        return obj
    t = json.dumps(obj, ensure_ascii=False)
    for a, b in SALT_WORDS:
        t = t.replace(a, b)
    return json.loads(t)


def build_vent_groups(vmap: dict) -> list:
    """Настройки вентиляции для вкладки в приложении: режим, метод и параметры ESP."""
    mode, method, params, recovery = [], [], [], []
    for key, eid in vmap.items():
        dom, _, name = key.partition("/")
        label = _vent_label(name)
        if not label or not eid:
            continue
        item = {"entity_id": eid, "label": label}
        if name.startswith("R") and dom in ("number", "select"):
            recovery.append(item)
        elif dom == "select" and name.startswith("V18 "):
            method.append(item)
        elif dom in ("select", "switch"):
            mode.append(item)
        elif dom == "number":
            params.append(item)
    out = []
    if mode:
        out.append({"title": "Режим работы", "items": sorted(mode, key=lambda i: i["label"])})
    if recovery:
        out.append({"title": "Рекуператор · расчёт без управления реле", "items": sorted(recovery, key=lambda i: i["label"])})
    if method:
        out.append({"title": "Метод расчёта расхода", "items": sorted(method, key=lambda i: i["label"])})
    if params:
        out.append({"title": "Параметры вентиляции", "items": sorted(params, key=lambda i: i["label"])})
    return out


def _vent_label(name: str) -> str:
    """'V02 Режим вентиляции' -> 'Режим вентиляции'."""
    import re as _re
    return _re.sub(r"^V\d+\s*", "", name or "").strip()


async def generate_all(info: dict | None = None) -> dict[str, dict]:
    info = info or await collect()
    maps = info["maps"]
    inactive = {int(z) for z in (info["options"].get("inactive_zones") or []) if str(z).isdigit()}
    znames = {int(k): v for k, v in (info["options"].get("zone_names") or {}).items()
              if str(k).isdigit() and v}
    out = {}
    for name in DASHBOARDS:
        if name == "home":
            continue
        if name == "ventilation":
            if maps.get("V"):
                out[name] = {"views": [{"title": "Вентиляция", "path": "overview", "type": "panel",
                                       "cards": [{"type": "custom:boilernaya-ventilation-panel"}]}]}
            continue
        if (name == "heating" and not maps["H"]) or (name == "water" and not maps["W"]):
            continue
        out[name] = generator.build(name, maps, inactive, znames)[0]
        if name == "water":
            out[name] = salt_relabel(out[name])
    return out


def home_dashboard(maps: dict) -> dict:
    systems = [maps.get(kind, {}).get(key) for kind, key in (
        ("B", "wx_outdoor"), ("H", "sensor/K8 Дом: средняя температура"),
        ("H", "sensor/Boiler Бойлер: температура"), ("V", "sensor/V12 Расход вытяжки"),
        ("W", "sensor/Remaining volume"))]
    home = {"title": "Обзор дома", "views": [{"title": "Дом", "path": "overview", "type": "panel",
        "cards": [{"type": "custom:boilernaya-home", "dashboard": DASHBOARDS["home"]["url_path"],
                   "systems": list(dict.fromkeys(entity for entity in systems if entity))}]}]}
    return home


async def generate_managed_dashboards(info: dict | None = None) -> dict:
    info = info or await collect()
    return {"home": home_dashboard(info["maps"]), **await generate_all(info)}


def _home_card(cfg: dict | None) -> dict:
    for view in (cfg or {}).get("views", []):
        for card in view.get("cards", []):
            if card.get("type") == "custom:boilernaya-home" and card.get("dashboard") == DASHBOARDS["home"]["url_path"]:
                return card
    return {}


def _dash_revision(name: str, cfg: dict) -> str:
    if name != "home":
        return _hash(cfg)
    # Room layout belongs to the user. Compare the dashboard template independently.
    card = _home_card(cfg)
    return _hash({**cfg, "views": [
        {**view, "cards": [{k: v for k, v in item.items() if k != "layout"} if item is card else item
                           for item in view.get("cards", [])]} for view in cfg.get("views", [])]})


async def dashboards_plan(info: dict | None = None, dashboards: list | None = None) -> dict:
    gen = await generate_managed_dashboards(info)
    if dashboards is None:
        dashboards = await ha.call({"type": "lovelace/dashboards/list"})
    existing = {d["url_path"]: d for d in dashboards}
    plan = {}
    async with _dashboard_lock:
        recs = load_settings().get("dash", {})
        for name, meta in DASHBOARDS.items():
            exists = meta["url_path"] in existing
            backups = list_backups(name)
            cfg = gen.get(name)
            if cfg is None and not exists and not backups:
                continue
            rec = recs.get(name, {})
            g = _dash_revision(name, cfg) if cfg is not None else None
            try:
                cur = await current_config(meta["url_path"]) if exists else None
                if cur is not None and not backups:
                    save_backup(name, cur, "первая резервная копия")
                    backups = list_backups(name)
                ch = _dash_revision(name, cur) if cur is not None else None
                # Older releases recorded the current template as installed even when its configuration differed.
                applied = rec.get("applied")
                if not rec.get("verified") and ch != applied:
                    applied = ch
                update = exists and g is not None and g not in (applied, rec.get("declined")) and g != ch
                error = None
            except (HAError, OSError) as err:
                ch, update, error = None, False, getattr(err, "message", str(err))
            plan[name] = {**meta, "exists": exists, "can_build": cfg is not None, "revision": g,
                          "new": name == "home" and not rec.get("seen"),
                          "update": update, "modified": ch is not None and bool(rec.get("cur")) and ch != rec["cur"],
                          "backups": backups, "error": error}
        try:
            native = await native_panels_plan()
            if native:
                plan["native"] = native
        except (HAError, OSError) as err:
            LOG.warning("Встроенные панели: %s", err)
    return plan


async def ensure_home_dashboard(info: dict, dashboards: list) -> bool:
    """Install the bundled overview once on existing installs, as well as in the setup wizard."""
    if (info.get("entry") or {}).get("state") != "loaded":
        return False
    url = DASHBOARDS["home"]["url_path"]
    if load_settings().get("dash", {}).get("home", {}).get("verified") or any(d["url_path"] == url for d in dashboards):
        return False
    async with _dashboard_lock:
        if load_settings().get("dash", {}).get("home", {}).get("verified"):
            return False
        try:
            return bool(await apply_dashboards(["home"], []))
        except (HAError, OSError, TimeoutError, ConnectionError):
            LOG.warning("Обзор дома пока не установлен", exc_info=True)
            return False


async def _create_dashboard(meta: dict) -> None:
    await ha.call({"type": "lovelace/dashboards/create", "url_path": meta["url_path"],
                   "title": meta["title"], "icon": meta["icon"], "mode": "storage",
                   "show_in_sidebar": True, "require_admin": False})


async def _save_dash(name: str, cfg: dict) -> str:
    url = DASHBOARDS[name]["url_path"]
    await ha.call({"type": "lovelace/config/save", "url_path": url, "config": cfg})
    back = await current_config(url)
    return _dash_revision(name, back if back is not None else cfg)


async def apply_dashboards(names: list[str] | None, hide_old: list[str], *, home_only=False) -> dict:
    gen = {"home": home_dashboard({})} if home_only else await generate_managed_dashboards()
    existing = {d["url_path"]: d for d in await ha.call({"type": "lovelace/dashboards/list"})}
    report = {}
    for name, cfg in gen.items():
        if names is not None and name not in names:
            continue
        meta = DASHBOARDS[name]
        exists = meta["url_path"] in existing
        cur = await current_config(meta["url_path"]) if exists else None
        if home_only and cur is not None:
            if not _home_card(cur):
                raise ValueError("Адрес /boilernaya-home занят другой панелью. Измените её адрес в HA.")
            await install_home_resource()
            continue
        if cur is not None:
            save_backup(name, cur, "перед обновлением")
        if name == "home":
            await install_home_resource()
            layout = _home_card(cur).get("layout")
            if layout is not None:
                _home_card(cfg)["layout"] = layout
        if not exists:
            await _create_dashboard(meta)
        ch = await _save_dash(name, cfg)
        st = load_settings()
        rec = st.setdefault("dash", {}).get(name, {})
        st["dash"][name] = {**rec, "applied": _dash_revision(name, cfg), "cur": ch, "verified": True, "declined": None}
        save_settings(st)
        report[name] = {"url_path": meta["url_path"], "views": len(cfg["views"])}
    managed = {m["url_path"] for m in DASHBOARDS.values()}
    for url in hide_old or []:
        d = existing.get(url)
        if d and d.get("show_in_sidebar") and url not in managed:
            await ha.call({"type": "lovelace/dashboards/update", "dashboard_id": d["id"], "show_in_sidebar": False})
    return report


async def restore_dashboard(name: str, backup_id: str) -> None:
    cfg = read_backup(name, backup_id)
    meta = DASHBOARDS[name]
    existing = await ha.call({"type": "lovelace/dashboards/list"})
    if any(d["url_path"] == meta["url_path"] for d in existing):
        cur = await current_config(meta["url_path"])
        if cur is not None:
            save_backup(name, cur, "перед восстановлением")
    else:
        await _create_dashboard(meta)
    if name == "home":
        await install_home_resource()
    ch = await _save_dash(name, cfg)
    gen = await generate_managed_dashboards()
    st = load_settings()
    rec = st.setdefault("dash", {}).setdefault(name, {})
    rec.update(cur=ch, applied=ch, verified=True)
    if name in gen:
        rec["declined"] = _dash_revision(name, gen[name])
    save_settings(st)


def _panel_release(path: str) -> dict | None:
    try:
        with open(path, encoding="utf-8") as fh:
            script = fh.read()
    except FileNotFoundError:
        return None
    match = re.search(r'const BNP_VERSION = "([0-9.]+)"', script)
    return {"script": script, "revision": hashlib.sha256(script.encode()).hexdigest()[:16],
            "version": match[1] if match else "Без номера версии"}


async def active_native_panel() -> dict | None:
    info = await ha.call({"type": "boilernaya/ui"})
    override = (info.get("ui") or {}).get("panel_script") or ""
    if re.fullmatch(r"[a-f0-9]{16}", override):
        selected = _panel_release(os.path.join(CARDS_DIR, f"panel-{override}.js"))
        if selected:
            return selected
    return _panel_release(os.path.join(INTEG_DST, "www", PANEL_JS))


async def native_panels_plan() -> dict | None:
    active = await active_native_panel()
    bundled = _panel_release(os.path.join(INTEG_SRC, "www", PANEL_JS))
    if not active or not bundled:
        return None
    backups = list_backups("native")
    if not backups:
        releases = {active["revision"]}
        install_root = os.path.join(os.path.dirname(os.path.dirname(INTEG_DST)), ".boilernaya-installs")
        if os.path.isdir(install_root):
            older = []
            for folder in sorted(os.listdir(install_root), reverse=True):
                if not folder.startswith("install-"):
                    continue
                prev = _panel_release(os.path.join(install_root, folder, "previous", "www", PANEL_JS))
                if prev and prev["revision"] not in releases:
                    releases.add(prev["revision"])
                    older.append(prev)
                    if len(older) >= KEEP_BACKUPS - 1:
                        break
            for prev in reversed(older):
                save_backup("native", prev, "из архива установки · " + prev["version"])
        save_backup("native", active, "первая резервная копия · " + active["version"])
        backups = list_backups("native")
    declined = load_settings().get("dash", {}).get("native", {}).get("declined")
    revision = bundled["revision"]
    return {"title": "Встроенные панели", "version": active["version"], "exists": True, "can_build": True,
            "revision": revision, "update": revision not in (active["revision"], declined), "backups": backups}


async def switch_native_panel(release: dict) -> None:
    script = release.get("script")
    revision = release.get("revision")
    if not isinstance(script, str) or hashlib.sha256(script.encode()).hexdigest()[:16] != revision:
        raise ValueError("Резервная копия панели повреждена")
    os.makedirs(CARDS_DIR, exist_ok=True)
    path = os.path.join(CARDS_DIR, f"panel-{revision}.js")
    temp = path + ".tmp"
    with open(temp, "w", encoding="utf-8") as fh:
        fh.write(script)
    os.replace(temp, path)
    await ha.call({"type": "boilernaya/ui_set", "ui": {"panel_script": revision, "refresh": True}})
    await install_panel_resource()


# ------------------------------------------------------------------ прошивки ESP (ESPHome)
ESP_DIR = "/homeassistant/esphome"
PKG_DIR = ESP_DIR + "/boilernaya"
GH_REPO = "nekrasovtn/heating_rp2040"
ESP_REPO = f"https://raw.githubusercontent.com/{GH_REPO}/main/esphome/boilernaya/"
# Подписанные комплекты для всех трёх каналов. Старый каталог beta хранит также запуск из OTA.
BETA_DIR = "/data/beta"
RUNNING_BETA = os.path.abspath(HERE).startswith(BETA_DIR)
APP_RUN_ID = uuid.uuid4().hex
RUNNING_BETA_VERSION = None
if RUNNING_BETA:
    with suppress(OSError):
        with open(os.path.join(BETA_DIR, "version"), encoding="utf-8") as fh:
            RUNNING_BETA_VERSION = fh.read().strip() or None


_ota = runpy.run_path(os.path.join(INTEG_SRC, "ota_bundle.py"))["Bundle"]("/homeassistant/.storage")


def private_channel(ch: str | None = None) -> bool:
    return (ch or update_channel()) in ("developer", "stable", "beta")


async def ota_files(names, *, fresh=False):
    _, files = await asyncio.to_thread(_ota.files, names, fresh=fresh, channel=update_channel())
    return files


def update_channel() -> str:
    ch = load_settings().get("channel")
    return ch if ch in ("beta", "developer") else "stable"


_ota.identity = getattr(connect_manager, "ota_identity", None)
_ota.preference = update_channel
_select_lock = asyncio.Lock()


def ota_error(err):
    from urllib.error import HTTPError

    if isinstance(err, HTTPError):
        err.close()
        return {401: "Проверьте ключ устройства в Центре OTA.",
                403: "Доступ ограничен. Проверьте разрешённые каналы и ключ устройства в Центре OTA.",
                404: "В выбранном канале пока нет открытого выпуска.",
                409: "Выбор канала изменился. Повторите проверку."}.get(err.code, "Центр OTA пока недоступен.")
    if isinstance(err, PermissionError):
        return "Проверьте права на ключ устройства и регистрацию в Центре OTA."
    if type(err) is LookupError:
        return str(err)
    return "Проверьте связь с Центром OTA и подпись выпуска."


async def sync_channel_to_integration() -> bool:
    """Передать выбранный канал интеграции, которая проверяет прошивки RP и модулей."""
    try:
        ch = update_channel()
        entries = await ha.call({"type": "config_entries/get", "domain": DOMAIN})
        if not entries:
            return True
        info = await ha.call({"type": "boilernaya/info"})
        if ((info or {}).get("options") or {}).get("channel", "stable") == ch:
            return True
        await ha.call({"type": "boilernaya/configure", "data": {}, "options": {"channel": ch}})
        return True
    except Exception as err:  # noqa: BLE001
        LOG.debug("channel -> integration: %s", err)
        return False


def channel_branch(ch: str | None = None) -> str:
    return {"beta": "beta", "developer": "developer"}.get(ch or update_channel(), "main")
ROLE_KEYS = {"ventilation": "boilernaya_ventilation_api_key", "heating": "boilernaya_heating_api_key", "water-filter": "boilernaya_filter_api_key",
             "water-softener": "boilernaya_softener_api_key", "tpp06": "panel_api_key"}
ROLE_DEFAULTS = {"ventilation": ("boilernaya-vent", "Вентиляция"), "heating": ("boilernaya-heating", "Контроллер отопления"),
                 "water-filter": ("water-filter", "Обезжелезивание (Оксидайзер)"),
                 "water-softener": ("water-softener", "Умягчитель"), "tpp06": ("tpp06-panel", "Панель TPP06")}
# плата по умолчанию, если в versions.json нет раздела boards (старые версии)
ROLE_BOARD = {"ventilation": "esp32s3_n16r8", "heating": "esp32s3_supermini", "water-filter": "esp32dev", "water-softener": "d1_mini"}
DEVICE_ROLE = {"heating_device": "heating", "water_device": "water-filter", "softener_device": "water-softener", "ventilation_device": "ventilation",
               TPP06_DEVICE: "tpp06"}
_versions_cache: dict = {"t": 0, "data": None}


_SHA_CACHE: dict = {}


async def repo_rev(ch: str | None = None) -> str:
    """SHA последнего коммита ветки канала для raw-ссылок на файлы репозитория
    (или имя ветки, если SHA получить не удалось).

    SHA кешируется на 2 минуты: без ключа GitHub даёт 60 запросов в час, а одна проверка
    обновлений делает их несколько - раньше лимит кончался, и подтягивались устаревшие версии."""
    import time as _t
    br = channel_branch(ch)
    c = _SHA_CACHE.get(br)
    if c and _t.time() - c[0] < 120:
        return c[1]
    try:
        async with ha.session.get(f"https://api.github.com/repos/{GH_REPO}/commits/{br}",
                                  headers={"Accept": "application/vnd.github.sha"},
                                  timeout=aiohttp.ClientTimeout(total=10)) as r:
            if r.status == 200:
                sha = (await r.text()).strip()
                if len(sha) == 40:
                    _SHA_CACHE[br] = (_t.time(), sha)
                    return sha
            else:
                LOG.info("GitHub не отдал последний коммит ветки %s: HTTP %s", br, r.status)
    except Exception:  # noqa: BLE001
        pass
    if c and _t.time() - c[0] < 3600:      # лимит GitHub: берём последний известный коммит
        return c[1]
    return br


async def esp_repo_base(ch: str | None = None) -> str:
    """Адрес файлов на GitHub по последнему коммиту ветки канала (raw-кеш GitHub по ветке живёт ~5 минут).

    SHA кешируется на 2 минуты: без ключа GitHub даёт 60 запросов в час, а одна проверка обновлений
    делает их несколько - раньше лимит кончался, и подтягивались устаревшие версии («не с первого раза»)."""
    br = channel_branch(ch)
    rev = await repo_rev(ch)
    return ESP_REPO.replace("/main/", f"/{rev}/")


async def esp_versions(force: bool = False) -> dict | None:
    import time as _t
    ch = update_channel()
    if not force and _versions_cache["data"] and _versions_cache.get("ch") == ch and _t.time() - _versions_cache["t"] < 3600:
        return _versions_cache["data"]
    if private_channel(ch):
        try:
            path = "esphome/boilernaya/versions.json"
            data = json.loads((await ota_files([path]))[path])
            _versions_cache.update(t=_t.time(), data=data, ch=ch)
            return data
        except Exception as err:
            LOG.warning("OTA ESPHome недоступно (%s)", type(err).__name__)
            return None
    try:
        async with ha.session.get(f"{await esp_repo_base(ch)}versions.json", timeout=aiohttp.ClientTimeout(total=20)) as r:
            if r.status == 200:
                _versions_cache.update(t=_t.time(), data=json.loads(await r.text()), ch=ch)
    except Exception as err:  # noqa: BLE001
        LOG.debug("versions.json: %s", err)
    return _versions_cache["data"] if _versions_cache.get("ch") == ch else None


async def channel_info(ch: str) -> dict:
    """Что лежит в канале: версия приложения и прошивок (для «Обновлений» и уведомлений)."""
    import re as _re
    out: dict = {"app": None, "integration": None, "fw": {}}
    if private_channel(ch):
        if update_channel() != ch:
            return out
        app, integration, esp = "boilernaya/config.yaml", "custom_components/boilernaya/manifest.json", "esphome/boilernaya/versions.json"
        try:
            rid, files = await asyncio.to_thread(_ota.files, [app, integration, esp], channel=ch)
            out["ota_id"] = rid
            out["app"] = _re.search(rb'(?m)^version: *"?([0-9.]+)', files[app])[1].decode()
            out["integration"] = json.loads(files[integration])["version"]
            v = json.loads(files[esp])
            out["fw"] = {k: v[k]["version"] for k in ROLE_KEYS if isinstance(v.get(k), dict) and "version" in v[k]}
        except Exception as err:
            out["message"] = ota_error(err)
            LOG.warning("Версии OTA недоступны (%s)", type(err).__name__)
        return out
    base = await esp_repo_base(ch)
    try:
        async with ha.session.get(base.replace("esphome/boilernaya/", "boilernaya/config.yaml"),
                                  timeout=aiohttp.ClientTimeout(total=20)) as r:
            if r.status == 200:
                m = _re.search(r'(?m)^version:\s*"?([0-9][0-9.]*)"?', await r.text())
                out["app"] = m.group(1) if m else None
        async with ha.session.get(base.replace("esphome/boilernaya/", "custom_components/boilernaya/manifest.json"),
                                  timeout=aiohttp.ClientTimeout(total=20)) as r:
            if r.status == 200:
                out["integration"] = json.loads(await r.text()).get("version")
        async with ha.session.get(base + "versions.json", timeout=aiohttp.ClientTimeout(total=20)) as r:
            if r.status == 200:
                v = json.loads(await r.text())
                roles = ("heating", "water-filter", "water-softener", "ventilation") + (("tpp06",) if ch == "developer" else ())
                out["fw"] = {k: v[k].get("version") for k in roles if isinstance(v.get(k), dict)}
    except Exception as err:  # noqa: BLE001
        LOG.debug("channel %s: %s", ch, err)
    return out


def read_secrets() -> dict[str, str]:
    out = {}
    try:
        with open(ESP_DIR + "/secrets.yaml", encoding="utf-8") as fh:
            for line in fh:
                if ":" in line and not line.lstrip().startswith("#") and not line.startswith(" "):
                    k, v = line.split(":", 1)
                    out[k.strip()] = v.strip().strip('"').strip("'")
    except OSError:
        pass
    return out


def add_secrets(values: dict[str, str]) -> None:
    cur = read_secrets()
    new = {k: v for k, v in values.items() if v and k not in cur}
    if not new:
        return
    os.makedirs(ESP_DIR, exist_ok=True)
    with open(ESP_DIR + "/secrets.yaml", "a", encoding="utf-8") as fh:
        fh.write("\n# добавлено приложением «Бойлерная»\n")
        for k, v in new.items():
            fh.write(f"{k}: {json.dumps(v, ensure_ascii=False)}\n")


def set_secret(key: str, value: str) -> None:
    """Записать секрет, заменив старое значение (нужно при переносе ключа API из старого файла)."""
    import re
    path = ESP_DIR + "/secrets.yaml"
    try:
        with open(path, encoding="utf-8") as fh:
            txt = fh.read()
    except OSError:
        txt = ""
    line = f"{key}: {json.dumps(value, ensure_ascii=False)}"
    if re.search(rf"(?m)^{re.escape(key)}:", txt):
        txt = re.sub(rf"(?m)^{re.escape(key)}:.*$", lambda _m: line, txt)
    else:
        txt += f"\n{line}\n"
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(txt)


def _gen_key() -> str:
    import base64
    return base64.b64encode(os.urandom(32)).decode()


def _gen_pass() -> str:
    import secrets as _s
    return _s.token_urlsafe(9)


def _old_value(text: str, pattern: str) -> str | None:
    import re
    m = re.search(pattern, text)
    return m.group(1) if m else None


def role_boards(ver: dict, role: str) -> tuple[list[str], str]:
    """Какие платы подходят контроллеру и какая по умолчанию (из versions.json)."""
    if role == "tpp06":
        return [], ""
    r = ver.get(role, {})
    allowed = [b["id"] for b in r.get("boards", [])] or [ROLE_BOARD[role]]
    return allowed, r.get("board_default") or ROLE_BOARD[role]


# датчики солевого бака умягчителя: тип и выводы (пакеты boilernaya/brine/*.yaml)
BRINE_TYPE_KEYS = ("brine_salt", "brine_flow", "brine_inlet")
BRINE_VAL_KEYS = ("brine_inlet_entity", "brine_inlet_mul")   # счётчик из HA: сущность и литров в единице
BRINE_KEYS = BRINE_TYPE_KEYS + ("brine_salt_p1", "brine_salt_p2", "brine_flow_pin", "brine_inlet_pin") + BRINE_VAL_KEYS
# тип -> (файл, имена выводов, доп. переменные)
BRINE_PKG = {"hcsr04": ("hcsr04.yaml", ("trig", "echo"), {}), "a02yyuw": ("a02yyuw.yaml", ("rx",), {}),
             "vl53l0x": ("vl53l0x.yaml", ("sda", "scl"), {}), "tfluna": ("tfluna.yaml", ("rx",), {}),
             "sharp_a21": ("sharp.yaml", (), {"model": "a21"}), "sharp_a02": ("sharp.yaml", (), {"model": "a02"}),
             "sharp_a710": ("sharp.yaml", (), {"model": "a710"})}
BRINE_TYPES = {"brine_salt": ("none",) + tuple(BRINE_PKG), "brine_flow": ("none", "pulse"), "brine_inlet": ("none", "pulse", "reed", "ha")}
VENT_PROXY_ENTITIES = {
    "vent_presence": ("text_sensor", "binary_sensor.boilernaya_ventilation_presence"),
    "vent_activity": ("text_sensor", "binary_sensor.boilernaya_ventilation_activity"),
    "vent_inside": ("sensor", "sensor.boilernaya_ventilation_indoor_temperature"),
    "vent_outside": ("sensor", "sensor.boilernaya_ventilation_outdoor_temperature"),
    "vent_speed": ("sensor", "sensor.boilernaya_ventilation_air_velocity"),
    "vent_measured": ("sensor", "sensor.boilernaya_ventilation_measured_flow"),
    "vent_humidity": ("sensor", "sensor.boilernaya_ventilation_humidity"),
}
VENT_PROXY_KEYS = {
    "vent_presence": "ventilation_presence", "vent_activity": "ventilation_activity",
    "vent_inside": "ventilation_indoor_temperature", "vent_outside": "ventilation_outdoor_temperature",
    "vent_speed": "ventilation_air_velocity", "vent_measured": "ventilation_measured_flow",
    "vent_humidity": "ventilation_humidity",
}
VENT_KEYS = ("vent_pin", "vent_inverted", "vent_rtu", "vent_contact")
PIN_KEYS = VENT_KEYS + ("rs485_tx", "rs485_rx", "runxin_pin", "key_probe1", "key_probe2", "key_probe3", "valve_model") + BRINE_KEYS
D1_PINS = {"D0": 16, "D1": 5, "D2": 4, "D3": 0, "D4": 2, "D5": 14, "D6": 12, "D7": 13, "D8": 15, "RX": 3, "TX": 1}


def gpio_num(v: str) -> int | None:
    v = (v or "").strip().upper()
    if v.startswith("GPIO") and v[4:].isdigit():
        return int(v[4:])
    return D1_PINS.get(v)


def brine_packages(pins: dict) -> list[str]:
    """Строки пакетов датчиков солевого бака для файла устройства умягчителя."""
    out = []
    t = pins.get("brine_salt") or "none"
    if t in BRINE_PKG:
        f, names, extra = BRINE_PKG[t]
        vals = [pins.get("brine_salt_p1"), pins.get("brine_salt_p2")]
        if all(vals[i] for i in range(len(names))):
            var = ", ".join(["kind: 1"] + [f"{n}: {vals[i]}" for i, n in enumerate(names)] + [f"{k}: {v}" for k, v in extra.items()])
            out.append(f"  brine_salt: !include {{file: boilernaya/brine/{f}, vars: {{{var}}}}}\n")
    if pins.get("brine_flow") == "pulse" and pins.get("brine_flow_pin"):
        out.append(f"  brine_flow: !include {{file: boilernaya/brine/flow.yaml, vars: {{pin: {pins['brine_flow_pin']}}}}}\n")
    if pins.get("brine_inlet") in ("pulse", "reed") and pins.get("brine_inlet_pin"):
        out.append(f"  brine_inlet: !include {{file: boilernaya/brine/inlet.yaml, vars: {{pin: {pins['brine_inlet_pin']}}}}}\n")
    if pins.get("brine_inlet") == "ha" and pins.get("brine_inlet_entity"):
        out.append(f"  brine_inlet: !include {{file: boilernaya/brine/inlet_ha.yaml, vars: {{entity: {pins['brine_inlet_entity']}, "
                   f"mul: '{pins.get('brine_inlet_mul') or 1000}'}}}}\n")
    return out


def check_brine(pins: dict, board: str) -> str | None:
    """Проверка датчиков солевого бака: типы, выводы, без повторов и без выводов клапана."""
    import re
    for k in BRINE_TYPE_KEYS:
        if pins.get(k) and pins[k] not in BRINE_TYPES[k]:
            return f"Неизвестный тип датчика: {pins[k]}"
    used = {}
    try:
        with open(os.path.join(PKG_DIR, "boards", f"{board}.yaml"), encoding="utf-8") as fh:
            btxt = fh.read()
        for k in ("runxin_pin", "key_out_pin"):
            m = re.search(rf"(?m)^\s+{k}:\s*(\w+)", btxt)
            if m and gpio_num(m.group(1)) is not None:
                used[gpio_num(pins.get(k) or m.group(1))] = "линия клапана" if k == "runxin_pin" else "выход кнопок клапана"
    except OSError:
        pass
    need = []
    t = pins.get("brine_salt") or "none"
    if t in BRINE_PKG:
        for i, n in enumerate(BRINE_PKG[t][1]):
            need.append((f"brine_salt_p{i + 1}", n))
    if pins.get("brine_flow") == "pulse":
        need.append(("brine_flow_pin", "проток"))
    if pins.get("brine_inlet") in ("pulse", "reed"):
        need.append(("brine_inlet_pin", "счётчик на входе"))
    if pins.get("brine_inlet") == "ha":
        if not re.fullmatch(r"sensor\.[a-z0-9_]+", pins.get("brine_inlet_entity") or ""):
            return "Выберите счётчик воды из Home Assistant"
        try:
            if float(pins.get("brine_inlet_mul") or 1000) <= 0:
                raise ValueError
        except ValueError:
            return "Непонятная единица счётчика"
    for k, n in need:
        g = gpio_num(pins.get(k) or "")
        if g is None:
            return f"Укажите вывод для датчика ({n})"
        if g in used:
            return f"Вывод {pins[k]} уже занят ({used[g]})"
        used[g] = n
    return None


def parse_wrapper(txt: str) -> dict:
    """Файл устройства (созданный приложением) -> роль-файл, плата, имена, свои выводы."""
    import re
    out: dict = {"pins": {}}
    m = re.search(r"boilernaya: !include boilernaya/([\w.-]+\.yaml)", txt)
    if not m:
        m = re.search(r"(?m)^\s+core:\s*!include\s+boilernaya/(tpp06/panel-base\.yaml)\s*$", txt)
    out["file_pkg"] = m.group(1) if m else None
    if not m and re.search(r"(?m)^\s+core:\s*!include\s+boilernaya/tpp06-runtime/tpp06-[a-f0-9]{12}-base\.yaml\s*$", txt):
        out["file_pkg"] = "tpp06/panel-base.yaml"
    m = re.search(r"boilernaya/boards/([\w-]+)\.yaml", txt)
    out["board"] = m.group(1) if m else None
    for k in ("device_name", "friendly_name", "rp_fw_url", "panel_name", "panel_friendly_name", "panel_mac", "panel_ip") + PIN_KEYS:
        m = re.search(rf"(?m)^\s+{k}:\s*(.+?)\s*$", txt)
        if m:
            v = m.group(1).split(" #")[0].strip()
            try:
                v = json.loads(v) if v.startswith('"') else v
            except ValueError:
                v = v.strip('"')
            (out["pins"] if k in PIN_KEYS else out)[k] = v
    return out


def esp_wrappers(ver: dict | None) -> list[dict]:
    """Все файлы устройств «Бойлерной» в папке ESPHome."""
    res = []
    if not ver or not os.path.isdir(ESP_DIR):
        return res
    file_role = {v["file"]: k for k, v in ver.items() if isinstance(v, dict) and v.get("file")}
    for f in sorted(os.listdir(ESP_DIR)):
        if not f.endswith(".yaml") or f == "secrets.yaml" or f.startswith(("zz-bn-test-", "zz-boilernaya-test-")):
            continue
        try:
            with open(os.path.join(ESP_DIR, f), encoding="utf-8") as fh:
                w = parse_wrapper(fh.read())
        except OSError:
            continue
        if w.get("file_pkg") in file_role:
            role = file_role[w["file_pkg"]]
            panel = role == "tpp06"
            res.append({"file": f, "role": role, "board": None if panel else w.get("board") or role_boards(ver, role)[1],
                        "device_name": w.get("panel_name") if panel else w.get("device_name"),
                        "friendly_name": w.get("panel_friendly_name") if panel else w.get("friendly_name"),
                        "panel_mac": w.get("panel_mac"), "panel_ip": w.get("panel_ip"),
                        "pins": w["pins"]})
    return res


def vent_inputs(pins: dict, proxy_entities: dict | None = None) -> str:
    lines = []
    entities = proxy_entities or VENT_PROXY_ENTITIES
    for group in ("sensor", "text_sensor"):
        inputs = []
        for key, (entity_group, entity_id) in entities.items():
            if entity_group != group:
                continue
            value = '(x == "on")' if group == "text_sensor" else "x"
            inputs.extend(["  - platform: homeassistant", f"    entity_id: {entity_id}",
                           f"    id: source_{key}", "    internal: true",
                           "    on_value:", f"      - lambda: id({key}) = {value};"])
        if inputs:
            lines.extend([group + ":", *inputs])
    return "\n".join(lines) + "\n" if lines else ""


def wrapper_text(role: str, ver: dict, device_name: str, friendly_name: str, board: str,
                 rp_url: str | None, pins: dict | None = None, proxy_entities: dict | None = None) -> str:
    return ("# Файл устройства создан приложением «Бойлерная». Сама прошивка - в папке boilernaya/\n"
            "# (обновляется с GitHub). Здесь только имя устройства, плата и адреса.\n"
            "substitutions:\n"
            f"  device_name: {device_name}\n"
            f"  friendly_name: {json.dumps(friendly_name, ensure_ascii=False)}\n"
            + (f"  rp_fw_url: {json.dumps(rp_url)}\n" if role == "heating" and rp_url else "")
            + "".join(f"  {k}: {v}   # " + ("модель клапана" if k == "valve_model" else "датчик солевого бака" if k in BRINE_KEYS
                                                else "свой вывод (вместо вывода платы по умолчанию)") + "\n"
                      for k, v in (pins or {}).items() if k in PIN_KEYS and v)
            + "packages:\n"
            f"  board: !include boilernaya/boards/{board}.yaml\n"
            f"  boilernaya: !include boilernaya/{ver[role]['file']}\n"
            + ("".join(brine_packages(pins or {})) if role == "water-softener" else "")
            + ("  hrv_rtu: !include {file: boilernaya/ventilation-rtu.yaml, vars: {hrv_tx: GPIO17, hrv_rx: GPIO18, hrv_slave: '"
               + pins["vent_rtu"] + "'}}\n" if role == "ventilation" and (pins or {}).get("vent_rtu") in ("214", "215", "216") else "")
            + ("  hrv_contact: !include boilernaya/ventilation-contact.yaml\n"
               if role == "ventilation" and (pins or {}).get("vent_contact") == "true" else "")
            + (vent_inputs(pins or {}, proxy_entities) if role == "ventilation" else ""))


def upgrade_wrappers(ver: dict) -> list[str]:
    """Файлы устройств старого вида (без платы) дополнить строкой платы по умолчанию,
    иначе после обновления пакета они перестанут собираться."""
    import re
    done = []
    file_role = {v["file"]: k for k, v in ver.items() if isinstance(v, dict) and v.get("file")}
    for f in sorted(os.listdir(ESP_DIR)):
        if not f.endswith(".yaml") or f == "secrets.yaml":
            continue
        path = os.path.join(ESP_DIR, f)
        try:
            with open(path, encoding="utf-8") as fh:
                txt = fh.read()
        except OSError:
            continue
        m = re.search(r"\n(\s+)boilernaya: !include boilernaya/([\w.-]+\.yaml)", txt)
        if not m or "boilernaya/boards/" in txt or m.group(2) not in file_role:
            continue
        board = role_boards(ver, file_role[m.group(2)])[1]
        txt = txt.replace(m.group(0), f"\n{m.group(1)}board: !include boilernaya/boards/{board}.yaml{m.group(0)}", 1)
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(txt)
        done.append(f)
    return done


TPP06_METRIC_MAP = {
    "outdoor": ("H", "sensor/K1 Улица: температура"),
    "outdoor_ahead": ("B", "wx_outdoor_ahead"),
    "wind": ("B", "wx_wind_now"),
    "humidity": ("B", "wx_humidity"),
    "indoor": ("H", "sensor/K8 Дом: средняя температура"),
    "dhw": ("H", "sensor/Boiler Бойлер: температура"),
    "loss": ("H", "sensor/K4 Дом: теряет сейчас"),
    "heat": ("H", "binary_sensor/Котёл: запрос тепла 6"),
    "heating_enabled": ("H", "switch/Отопление: общий выключатель"),
    "supply": ("H", "sensor/Подача (общая)"),
    "return": ("H", "sensor/Обратка (общая)"),
    "energy": ("B", "kwh_day"),
    "cost": ("B", "rub_day"),
    "fault": ("B", "problem"),
    "water_today": ("B", "water_ox_day"),
    "water_flow": ("W", "sensor/Flow rate"),
    "oxidizer": ("W", "sensor/Oxidizer resource"),
    "softener": ("W", "sensor/Softener resource"),
    "salt": ("S", "sensor/Salt level"),
    "filter_in": ("W", "sensor/BB20 in resource"),
    "filter_out": ("W", "sensor/BB20 out resource"),
    "septic": ("W", "sensor/Septic today"),
    "septic_limit": ("W", "number/Septic 24h maximum"),
    "ox_regen": ("W", "binary_sensor/Regenerating"),
    "so_regen": ("S", "binary_sensor/Regenerating"),
    "vent_mode": ("V", "select/V02 Режим вентиляции"),
    "vent_request": ("V", "binary_sensor/V11 Запрос вентиляции"),
    "vent_flow": ("V", "sensor/V12 Расход вытяжки"),
    "vent_exchange": ("V", "sensor/V13 Расчётная кратность воздухообмена"),
    "vent_loss": ("V", "sensor/V14 Теплопотери на вентиляцию"),
}


def tpp06_profile_text(info: dict) -> str:
    """Персональный профиль панели: реальные entity_id и названия из записи «Бойлерной»."""
    import yaml
    with open(os.path.join(PKG_DIR, "tpp06", "profiles", "boilernaya.yaml"), encoding="utf-8") as fh:
        profile = yaml.safe_load(fh)
    panel = profile["boiler_panel"]
    maps = info.get("maps") or {}
    options = info.get("options") or {}
    states = info.get("states") or {}
    candidates = [entity for entity in states if re.fullmatch(r"weather\.[a-z0-9_]+", entity)]
    hourly = next((entity for entity in candidates
                   if (states[entity].get("attr", {}).get("supported_features") or 0) & 2
                   and states[entity].get("state") not in {"unavailable", "unknown"}), "")
    configured = options.get("weather_entity")
    weather = configured if isinstance(configured, str) and re.fullmatch(r"weather\.[a-z0-9_]+", configured) else (
        hourly or next(iter(candidates), ""))
    profile.setdefault("substitutions", {})["panel_weather_entity"] = weather
    panel["metrics"] = [metric for metric in panel.get("metrics", []) if metric.get("key") != "weather_condition"]
    notice_feed = (maps.get("B") or {}).get("panel_notices")
    for metric in panel["metrics"]:
        if metric["key"] == "notices" and notice_feed:
            metric["entity"] = notice_feed
    if weather:
        panel["metrics"].append({"key": "weather_condition", "entity": weather})
    resolved = set()
    for metric in panel.get("metrics", []):
        target = TPP06_METRIC_MAP.get(metric.get("key"))
        if not target:
            continue
        group, key = target
        entity = (maps.get(group) or {}).get(key)
        if not entity and metric["key"] == "septic":
            entity = (maps.get("B") or {}).get("septic_day")
        if not entity and metric["key"] == "humidity" and weather:
            entity = weather
            metric["attribute"] = "humidity"
        if not entity and group == "S":   # в двухклапанной схеме общие данные живут на плате оксидайзера
            entity = (maps.get("W") or {}).get(key)
        if entity:
            metric["entity"] = entity
            resolved.add(metric["key"])
    panel["metrics"] = [metric for metric in panel.get("metrics", [])
                        if metric.get("key") not in TPP06_METRIC_MAP or metric.get("key") in resolved]
    heat = maps.get("H") or {}
    zone_names = options.get("zone_names") or {}
    inactive = {str(number) for number in options.get("inactive_zones") or []}
    zone_defaults = dict(zip((1, 2, 4, 5, 7), panel.get("zones", [])[:5]))
    zones = []
    for number in range(1, 8):
        if str(number) in inactive:
            continue
        prefix = f"Z{number} "
        climate = next((key for key in heat if key.startswith("climate/" + prefix)), None)
        if not climate:
            continue
        zone = dict(zone_defaults.get(number, {}))
        zone["entity"] = heat[climate]
        zone["name"] = (zone_names.get(str(number)) or zone.get("name") or climate.split(" ", 1)[1]).strip()
        for field, words in (("power_entity", "мощность нагрева"), ("air_entity", "температура воздуха"),
                             ("floor_entity", "температура пола")):
            key = next((key for key in heat if key.startswith("sensor/" + prefix) and words in key), None)
            zone[field] = heat[key] if key else ""
        zones.append(zone)
    if len(panel.get("zones", [])) > 5 and heat.get("climate/Boiler Бойлер"):
        boiler = panel["zones"][5]
        boiler["entity"] = heat["climate/Boiler Бойлер"]
        zones.append(boiler)
    if not zones:
        raise HAError("profile", "В Home Assistant не найдены зоны отопления или климат бойлера для профиля панели")
    panel["zones"] = zones
    salt_button = (maps.get("W") or {}).get("button/Salt filled") or (maps.get("S") or {}).get("button/Salt added")
    if salt_button:
        panel["salt_button"] = salt_button
    vent_select = (maps.get("V") or {}).get("select/V02 Режим вентиляции")
    vent_options = ((states.get(vent_select) or {}).get("attr") or {}).get("options")
    if vent_options:
        panel["vent_modes"] = vent_options
    return yaml.safe_dump(profile, allow_unicode=True, sort_keys=False)


def tpp06_wrapper_text(device_name: str, friendly_name: str, profile_rel: str) -> str:
    return ("# Файл создан приложением «Бойлерная». Секреты остаются в secrets.yaml.\n"
            "substitutions:\n"
            f"  panel_name: {device_name}\n"
            f"  panel_friendly_name: {json.dumps(friendly_name, ensure_ascii=False)}\n"
            "  panel_mac: !secret panel_mac\n"
            "  panel_ip: !secret panel_ip\n"
            "  panel_simulation: \"false\"\n"
            "  panel_api_port: \"6053\"\n"
            "  panel_ota_port: \"8082\"\n"
            "  panel_components: \"boilernaya/tpp06/components\"\n"
            "packages:\n"
            "  core: !include boilernaya/tpp06/panel-base.yaml\n"
            f"  devices: !include {profile_rel}\n"
            "boiler_panel:\n"
            "  arm_toolchain: true\n")


def _tpp06_secret_value(value: str | None, secrets_map: dict[str, str]) -> str | None:
    if value and value.startswith("!secret "):
        return secrets_map.get(value.split(None, 1)[1].strip())
    return value


async def _tpp06_registry_mac(device_id: str | None) -> str | None:
    if not device_id:
        return None
    devices = await ha.call({"type": "config/device_registry/list"})
    for device in devices:
        if device.get("id") != device_id:
            continue
        for kind, value in device.get("connections") or []:
            if kind == "mac":
                raw = re.sub(r"[^0-9A-Fa-f]", "", value)
                if len(raw) == 12:
                    return ":".join(raw.lower()[i:i + 2] for i in range(0, 12, 2))
    return None


async def tpp06_prepare(config: str | None, device_name: str | None, friendly_name: str | None,
                        device_id: str | None = None) -> dict:
    """Подготовить OTA существующей Linux-панели, не меняя её регистрацию и ключ API."""
    import base64
    import time as _t
    if update_channel() != "developer":
        raise HAError("channel", "Панель TPP06 доступна только в канале developer")
    ver = await esp_versions(force=True)
    if not ver or not isinstance(ver.get("tpp06"), dict):
        raise HAError("role", "В канале developer нет прошивки TPP06")
    config = config or ""
    if config != os.path.basename(config) or config == "secrets.yaml" or not re.fullmatch(r"[a-z0-9][a-z0-9-]*\.yaml", config):
        raise HAError("config", "Выберите существующий YAML-файл панели в ESPHome")
    path = os.path.join(ESP_DIR, config)
    if not os.path.isfile(path):
        raise HAError("config", "Файл панели не найден в ESPHome Device Builder")
    with open(path, encoding="utf-8") as fh:
        old = fh.read()
    parsed = parse_wrapper(old)
    if re.fullmatch(r"tpp06-[a-f0-9]{12}\.yaml", config) and "tpp06-runtime/" + config[:-5] + "-base.yaml" in old:
        hw = panel_service.mac(config[6:-5])
        sec = read_secrets()
        if not hw or panel_service.mac(_tpp06_secret_value(parsed.get("panel_mac"), sec)) != hw:
            raise HAError("identity", "MAC конфигурации не совпадает с именем файла.")
        try:
            return await panel_yaml(hw, _tpp06_secret_value(parsed.get("panel_ip"), sec), ver)
        except panel_service.PanelError as exc:
            raise HAError("identity", str(exc)) from None
    current = parsed.get("file_pkg") == "tpp06/panel-base.yaml"
    if parsed.get("file_pkg") and not current:
        raise HAError("config", "Выбран YAML другого контроллера, а не панели TPP06")
    sec = read_secrets()
    device_name = parsed.get("panel_name") or _old_value(
        old, r"(?m)^\s*device_name:\s*\"?([a-z0-9-]+)") or _old_value(
        old, r"(?m)^\s*name:\s*\"?([a-z0-9-]+)") or re.sub(
        r"[^a-z0-9-]", "-", (device_name or "tpp06-panel").lower()).strip("-") or "tpp06-panel"
    friendly_name = parsed.get("panel_friendly_name") or _old_value(
        old, r"(?m)^\s*friendly_name:\s*\"?([^\"\n]+)") or friendly_name or "Панель TPP06"
    mac = _tpp06_secret_value(parsed.get("panel_mac"), sec)
    mac = mac or _old_value(old, r"(?m)^\s*mac_address:\s*\"?([0-9A-Fa-f:-]+)") or await _tpp06_registry_mac(device_id)
    if mac and len(re.sub(r"[^0-9A-Fa-f]", "", mac)) == 12:
        raw_mac = re.sub(r"[^0-9A-Fa-f]", "", mac).lower()
        mac = ":".join(raw_mac[i:i + 2] for i in range(0, 12, 2))
    if not mac or not re.fullmatch(r"(?:[0-9a-f]{2}:){5}[0-9a-f]{2}", mac.lower()):
        raise HAError("identity", "Не удалось определить MAC панели; выберите её устройство ESPHome в мастере")
    mac = mac.lower()
    address = _tpp06_secret_value(parsed.get("panel_ip"), sec) or _old_value(
        old, r"(?m)^\s*(?:device_address|use_address):\s*\"?([A-Za-z0-9.-]+)") or f"{device_name}.local"
    key_ref = _old_value(old, r"(?m)^\s*api_encryption_key:\s*!secret\s+([\w-]+)")
    api_key = sec.get("panel_api_key") or (sec.get(key_ref) if key_ref else None) \
        or _old_value(old, r"encryption:\s*\n\s*key:\s*\"?([A-Za-z0-9+/=]{40,})") or sec.get("tpp06_api_encryption_key")
    try:
        if not api_key or len(base64.b64decode(api_key, validate=True)) != 32:
            raise ValueError
    except (ValueError, TypeError):
        raise HAError("identity", "Существующий ключ API панели не найден; новый ключ не создавался") from None
    info = await collect()
    await download_esp_package(ver)
    ts = _t.strftime("%Y%m%d-%H%M%S")
    shutil.copy2(path, f"{path}.bak-{ts}")
    set_secret("panel_api_key", api_key)
    set_secret("panel_mac", mac)
    set_secret("panel_ip", address)
    if not read_secrets().get("panel_ota_password"):
        add_secrets({"panel_ota_password": _gen_pass()})
    profile_rel = f"boilernaya/tpp06-runtime/{config[:-5]}.yaml"
    profile_path = os.path.join(ESP_DIR, profile_rel)
    os.makedirs(os.path.dirname(profile_path), exist_ok=True)
    with open(profile_path + ".tmp", "w", encoding="utf-8") as fh:
        fh.write(tpp06_profile_text(info))
    os.replace(profile_path + ".tmp", profile_path)
    with open(path + ".tmp", "w", encoding="utf-8") as fh:
        fh.write(tpp06_wrapper_text(device_name, friendly_name, profile_rel))
    os.replace(path + ".tmp", path)
    return {"config": config, "device_name": device_name, "version": ver["tpp06"]["version"],
            "board": None, "existing": True}


def tpp06_recovery_target(config: str | None) -> tuple[str, str, str]:
    """Resolve only an existing prepared panel; never create a new identity."""
    config = config or ""
    if config != os.path.basename(config) or not re.fullmatch(r"[a-z0-9][a-z0-9-]*\.yaml", config):
        raise HAError("config", "Выберите существующий YAML панели TPP06")
    path = os.path.join(ESP_DIR, config)
    if not os.path.isfile(path):
        raise HAError("config", "Файл панели не найден в ESPHome Device Builder")
    with open(path, encoding="utf-8") as fh:
        parsed = parse_wrapper(fh.read())
    if parsed.get("file_pkg") != "tpp06/panel-base.yaml":
        raise HAError("config", "Сначала подготовьте эту панель в мастере «Бойлерной»")
    secrets_map = read_secrets()
    host = _tpp06_secret_value(parsed.get("panel_ip"), secrets_map) or ""
    mac = (_tpp06_secret_value(parsed.get("panel_mac"), secrets_map) or "").lower()
    if not re.fullmatch(r"[A-Za-z0-9.-]+", host):
        raise HAError("identity", "В сохранённой конфигурации панели нет корректного адреса")
    if not re.fullmatch(r"(?:[0-9a-f]{2}:){5}[0-9a-f]{2}", mac):
        raise HAError("identity", "В сохранённой конфигурации панели нет корректного MAC")
    return config, host, mac


async def tpp06_recovery_operation(config: str | None, restore: bool, confirmation: str | None = None) -> dict:
    if update_channel() != "developer":
        raise HAError("channel", "Восстановление TPP06 доступно только в канале developer")
    config, host, mac = tpp06_recovery_target(config)
    if restore and confirmation != "ESPHOME":
        raise HAError("confirmation", "Подтвердите восстановление словом ESPHOME")
    if _tpp06_recovery_lock.locked():
        raise HAError("busy", "Другая операция восстановления TPP06 уже выполняется")
    async with _tpp06_recovery_lock:
        panel = tpp06_recovery.Recovery(host, mac, "/data/tpp06-recovery")
        operation = panel.restore if restore else panel.status
        result = await asyncio.get_running_loop().run_in_executor(None, operation)
        return {**result, "config": config, "adb": True}


async def download_esp_package(ver: dict) -> None:
    """Атомарно обновить файлы пакета выбранного канала, сохранив прежнюю копию."""
    import time as _t
    files = {}
    if private_channel():
        prefix = "esphome/boilernaya/"
        paths = ver.get("files", [])
        bundle = await ota_files([prefix + "versions.json", *(prefix + name for name in paths)], fresh=True)
        if json.loads(bundle[prefix + "versions.json"]) != ver:
            raise HAError("ota", "Комплект ESPHome изменился. Проверьте обновления заново.")
        files = {name: bundle[prefix + name] for name in paths}
    else:
        base = await esp_repo_base()
        for rel in ver.get("files", []):
            async with ha.session.get(f"{base}{rel}", timeout=aiohttp.ClientTimeout(total=60)) as r:
                if r.status != 200:
                    raise HAError("github", f"Не удалось скачать {rel} (HTTP {r.status})")
                files[rel] = await r.read()
    ts = _t.strftime("%Y%m%d-%H%M%S")

    def write_pkg() -> None:
        if os.path.isdir(PKG_DIR):
            bdir = os.path.join(ESP_DIR, ".boilernaya-backup", ts)
            os.makedirs(os.path.dirname(bdir), exist_ok=True)
            shutil.copytree(PKG_DIR, bdir, ignore=shutil.ignore_patterns("__pycache__"))
        for rel, data in files.items():
            dst = os.path.join(PKG_DIR, rel)
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            with open(dst + ".tmp", "wb") as fh:
                fh.write(data)
            os.replace(dst + ".tmp", dst)
    await asyncio.get_running_loop().run_in_executor(None, write_pkg)
    await asyncio.get_running_loop().run_in_executor(None, upgrade_wrappers, ver)


async def esp_prepare(role: str, config: str | None, device_name: str | None,
                      friendly_name: str | None, wifi: dict | None, board: str | None = None,
                      valve_model: str | None = None, ventilation: dict | None = None,
                      device_id: str | None = None) -> dict:
    """Скачать пакет с GitHub, подготовить секреты и файл устройства. Компиляцию запускает интерфейс."""
    import re
    if role == "tpp06":
        return await tpp06_prepare(config, device_name, friendly_name, device_id)
    if role not in ROLE_KEYS:
        raise HAError("role", "неизвестный контроллер")
    ver = await esp_versions(force=True)
    if not ver:
        raise HAError("github", "Не удалось получить описание прошивок из выбранного канала")
    if role not in ver:
        raise HAError("role", "В выбранном канале нет прошивки этого контроллера")
    await download_esp_package(ver)
    import time as _t
    ts = _t.strftime("%Y%m%d-%H%M%S")

    dn, fn = ROLE_DEFAULTS[role]
    device_name = re.sub(r"[^a-z0-9-]", "-", (device_name or dn).lower()).strip("-")[:31].strip("-") or dn
    friendly_name = friendly_name or fn
    config = os.path.basename(config or f"{device_name}.yaml")
    path = os.path.join(ESP_DIR, config)
    secrets_new = {"boilernaya_ap_password": _gen_pass(), "ota_password": _gen_pass()}
    if wifi and wifi.get("ssid"):
        secrets_new.update(wifi_ssid=wifi["ssid"], wifi_password=wifi.get("password", ""))
    old = ""
    if os.path.exists(path):
        with open(path, encoding="utf-8") as fh:
            old = fh.read()
    is_wrapper = "boilernaya/" in old and "packages:" in old
    allowed, board_def = role_boards(ver, role)
    if not board:
        board = _old_value(old, r"boilernaya/boards/([\w-]+)\.yaml") or board_def
    if board not in allowed:
        raise HAError("board", "Эта плата не подходит для выбранного контроллера")
    rp_url = None
    if old and not is_wrapper:
        # переход на пакет: ключ API и имя берём из старого файла - устройство останется тем же
        k = _old_value(old, r"encryption:\s*\n\s*key:\s*\"?([A-Za-z0-9+/=]{40,})")
        if k:   # ключ, с которым устройство уже работает в HA, важнее любого другого
            set_secret(ROLE_KEYS[role], k)
        device_name = _old_value(old, r"\n\s*name:\s*\"?([a-z0-9-]+)") or device_name
        friendly_name = _old_value(old, r"friendly_name:\s*\"?([^\"\n]+)") or friendly_name
        rp_url = _old_value(old, r"initial_value:\s*\"(http[^\"]+/rp2040/)\"")
        shutil.copy2(path, f"{path}.bak-{ts}")
    elif is_wrapper:
        device_name = _old_value(old, r"device_name:\s*\"?([a-z0-9-]+)") or device_name
        friendly_name = _old_value(old, r"friendly_name:\s*\"?([^\"\n]+)") or friendly_name
        rp_url = _old_value(old, r"rp_fw_url:\s*\"([^\"]+)\"")
    if role in ("water-filter", "water-softener") and "boilernaya_udp_key" not in read_secrets():
        # ключ обмена оксидайзер <-> умягчитель: одинаковый на обеих платах
        udp = None
        for f in ("voda/oksidaizer.yaml", "voda/umiagchitel.yaml"):
            try:
                with open(os.path.join(ESP_DIR, f), encoding="utf-8") as fh:
                    udp = _old_value(fh.read(), r"encryption:\s*\"([^\"]+)\"")
            except OSError:
                pass
            if udp:
                break
        secrets_new["boilernaya_udp_key"] = udp or _gen_pass() + _gen_pass()
    api_key = read_secrets().get(ROLE_KEYS[role]) or secrets_new.get(ROLE_KEYS[role]) or _gen_key()
    secrets_new[ROLE_KEYS[role]] = api_key
    add_secrets(secrets_new)
    sec = read_secrets()
    missing = [k for k in ("wifi_ssid", "wifi_password") if not sec.get(k)]
    if missing:
        raise HAError("wifi", "Укажите имя и пароль Wi-Fi - контроллер должен подключиться к сети")
    if role == "heating" and not rp_url:
        base = (await ha.rest("GET", "/config")).get("internal_url") or "http://homeassistant.local:8123"
        rp_url = base.rstrip("/") + "/local/rp2040/"
    pins = parse_wrapper(old)["pins"] if is_wrapper else {}
    if board != (_old_value(old, r"boilernaya/boards/([\w-]+)\.yaml") or board):
        pins = {k: v for k, v in pins.items() if k == "valve_model" or k in BRINE_TYPE_KEYS}   # другая плата - свои выводы старой платы не подходят
    if role == "ventilation" and ventilation is not None:
        if not isinstance(ventilation, dict):
            raise HAError("config", "Некорректные настройки вентиляции")
        for key, value in ventilation.items():
            if key not in VENT_KEYS or not isinstance(value, str):
                raise HAError("config", "Неизвестный параметр вентиляции")
            if key == "vent_rtu" and value not in ("0", "214", "215", "216"):
                raise HAError("config", "Проверьте адрес узла вентиляции")
            if key == "vent_contact" and value not in ("true", "false"):
                raise HAError("config", "Проверьте тип входа запроса")
            if key == "vent_pin" and value not in ("GPIO4", "GPIO5", "GPIO6", "GPIO7", "GPIO15", "GPIO16"):
                raise HAError("config", "Выберите свободный вывод ESP32")
            if key == "vent_inverted" and value not in ("true", "false"):
                raise HAError("config", "Выберите уровень управления реле")
            if value:
                pins[key] = value
            else:
                pins.pop(key, None)
    if valve_model and role in ("water-filter", "water-softener"):
        if valve_model not in [x.get("id") for x in ver.get("valves", [])]:
            raise HAError("valve", "Неизвестная модель клапана")
        pins["valve_model"] = valve_model
    proxy_entities = None
    if role == "ventilation":
        try:
            own = (await collect())["maps"]["B"]
            proxy_entities = {
                key: (group, own.get(VENT_PROXY_KEYS[key], fallback))
                for key, (group, fallback) in VENT_PROXY_ENTITIES.items()
            }
        except (HAError, KeyError, TypeError):
            LOG.warning("Не удалось получить фактические proxy-сущности вентиляции; используются стандартные ID")
    wrapper = wrapper_text(role, ver, device_name, friendly_name, board, rp_url, pins, proxy_entities)
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(wrapper)
    return {"config": config, "device_name": device_name, "version": ver[role]["version"],
            "api_key": api_key, "board": board}


async def esp_adopt(device_name: str, api_key: str, address: str | None = None) -> dict:
    """Добавить новый контроллер в HA (интеграция ESPHome) после первой прошивки."""
    flow = await ha.rest("POST", "/config/config_entries/flow", {"handler": "esphome"})
    step = await ha.rest("POST", f"/config/config_entries/flow/{flow['flow_id']}",
                         {"host": address or f"{device_name}.local", "port": 6053})
    for _ in range(3):
        if step.get("type") == "create_entry":
            return {"ok": True}
        if step.get("type") == "abort":
            return {"ok": step.get("reason") in ("already_configured", "already_in_progress"),
                    "reason": step.get("reason")}
        if step.get("step_id") == "encryption_key":
            step = await ha.rest("POST", f"/config/config_entries/flow/{flow['flow_id']}", {"noise_psk": api_key})
        else:
            break
    return {"ok": False, "reason": step.get("errors") or step.get("step_id")}


async def esphome_addon() -> dict | None:
    try:
        lst = (await supervisor("GET", "/addons")).get("addons", [])
    except Exception:  # noqa: BLE001
        return None
    for a in lst:
        if a.get("slug", "").endswith("esphome") or a.get("slug", "").endswith("esphome_dev"):
            info = await supervisor("GET", f"/addons/{a['slug']}/info")
            return {"slug": a["slug"], "state": info.get("state"), "ingress_url": info.get("ingress_url"),
                    "installed": True}
    return {"installed": False}


# ------------------------------------------------------------------ supervisor
async def supervisor(method: str, path: str, payload: dict | None = None):
    assert ha.session
    async with ha.session.request(method, "http://supervisor" + path, json=payload,
                                  headers={"Authorization": f"Bearer {TOKEN}"}) as r:
        data = await r.json(content_type=None)
        if r.status >= 400 or (isinstance(data, dict) and data.get("result") == "error"):
            raise HAError(str(r.status), str((data or {}).get("message", data)))
        return (data or {}).get("data", data)


async def app_info() -> dict | None:
    try:
        i = await supervisor("GET", "/addons/self/info")
        beta_ver = None
        try:
            with open(os.path.join(BETA_DIR, "version"), encoding="utf-8") as fh:
                beta_ver = fh.read().strip() or None
        except OSError:
            pass
        return {"slug": i.get("slug"), "version": i.get("version"), "latest": i.get("version_latest"),
                "update": bool(i.get("update_available")), "auto_update": bool(i.get("auto_update")),
                "channel": update_channel(), "running_beta": RUNNING_BETA,
                "beta_version": RUNNING_BETA_VERSION if RUNNING_BETA else beta_ver,
                "run_id": APP_RUN_ID,
                "ota_enabled": private_channel(),
                "ota_code": await ota_code() if private_channel() else None,
                "beta_failed": os.path.exists(os.path.join(BETA_DIR, "failed")),
                "rollback": os.path.exists(os.path.join(BETA_DIR, "rollback")),
                "channels": _chan_cache.get("data")}
    except Exception as err:  # noqa: BLE001
        LOG.debug("supervisor info: %s", err)
        return None


# ------------------------------------------------------------------ web
routes = web.RouteTableDef()


def ok(data=None):
    return web.json_response({"ok": True, "data": data}, dumps=lambda o: json.dumps(o, ensure_ascii=False))


def fail(msg: str, status: int = 400):
    return web.json_response({"ok": False, "error": msg}, status=status,
                             dumps=lambda o: json.dumps(o, ensure_ascii=False))


@routes.get("/")
async def index(_req):
    # без кеша: после обновления приложения браузер сразу берёт новый интерфейс
    return web.FileResponse(os.path.join(HERE, "static", "index.html"),
                            headers={"Cache-Control": "no-cache, no-store, must-revalidate"})


@routes.get("/api/state")
async def api_state(_req):
    files = integration_files_state()
    res = {"files": files, "dom": dom_status(), "settings": load_settings(), "ha": None, "error": None,
           "app": await app_info(), "connect": connect_manager.status()}
    try:
        res["ha"] = await collect()
        dashes = await ha.call({"type": "lovelace/dashboards/list"})
        if not _req.query.get("light") and await ensure_home_dashboard(res["ha"], dashes):
            dashes = await ha.call({"type": "lovelace/dashboards/list"})
        res["dashboards"] = [{"id": d["id"], "url_path": d["url_path"], "title": d.get("title"),
                              "show_in_sidebar": d.get("show_in_sidebar")} for d in dashes]
        st = res["settings"]
        loaded = ((res["ha"] or {}).get("info") or {}).get("version")
        if st.get("restart_needed") and loaded and loaded == files.get("installed"):
            st["restart_needed"] = False     # HA уже перезапущен (например, не из приложения)
            save_settings(st)
        if res["ha"].get("entry") and not _req.query.get("light"):
            res["plan"] = await dashboards_plan(res["ha"], dashes)
            asyncio.create_task(notify_panel_updates(res["plan"]))
            if st.get("water_scheme"):
                asyncio.create_task(apply_water_scheme(res["ha"]))
    except Exception as err:  # noqa: BLE001
        LOG.exception("collect")
        res["error"] = str(err)
    return ok(res)


@routes.post("/api/connect")
async def api_connect(req):
    try:
        body = await req.json()
        action = body.get("action")
        if action == "activate":
            result = await connect_manager.activate(str(body.get("activation", "")), str(body.get("server", "") or connect_client.DEFAULT_SERVER))
        elif action in ("messages", "offers", "support", "mobile", "reply_signals"):
            if req.content_type != "application/json":
                return fail("Ожидается JSON", 400)
            uid = req.headers.get("X-Remote-User-Id", "") if req.remote == "172.30.32.2" else ""
            if action == "mobile":
                response = ok(await connect_manager.register_phone(uid, body.get("installation")))
                response.headers["Cache-Control"] = "no-store"
                return response
            if action == "reply_signals":
                history = await connect_manager.support(uid)
                return ok({"answers": [{"id": row["id"], "updated_at": row["updated_at"]}
                                       for row in history.get("requests", []) if row.get("answer")]})
            if action == "support":
                result = await connect_manager.support(uid, body.get("kind"), body.get("text", ""))
            elif action == "offers":
                response=ok(await connect_manager.offers(uid,body))
                response.headers["Cache-Control"]="private, no-store"
                return response
            else:
                result = await connect_manager.sync_notices()
        elif action == "refresh":
            result = await connect_manager.refresh()
        elif action == "status":
            result = connect_manager.status()
        elif action == "disable":
            result = await connect_manager.disable()
        else:
            return fail("Неизвестное действие Connect")
        return ok(result)
    except connect_client.ConnectError as err:
        return fail(str(err), err.status)
    except (ValueError, KeyError, TypeError, json.JSONDecodeError) as err:
        LOG.info("Некорректный запрос Connect: %s", type(err).__name__)
        return fail("Некорректные параметры Connect")
    except Exception:
        LOG.exception("Операция Connect не выполнена")
        return fail("Операция Connect не выполнена. Подробности — в журнале приложения", 500)


async def refresh_panels() -> None:
    """Новые файлы панелей «Бойлерной» - перерегистрировать их с новым адресом скрипта (мимо кэша браузера, без перезапуска HA)."""
    try:
        await ha.call({"type": "boilernaya/ui_set", "ui": {"refresh": True}})
    except Exception:  # noqa: BLE001 - интеграция ещё старая или HA недоступен
        LOG.debug("Панели не перерегистрированы", exc_info=True)


@routes.post("/api/install")
async def api_install(_req):
    try:
        async with _dashboard_lock:
            installed = _panel_release(os.path.join(INTEG_DST, "www", PANEL_JS))
            bundled = _panel_release(os.path.join(INTEG_SRC, "www", PANEL_JS))
            if installed and bundled and installed["revision"] != bundled["revision"]:
                save_backup("native", installed, "перед обновлением интеграции · " + installed["version"])
                try:
                    current = await active_native_panel()
                    if current and current["revision"] == installed["revision"]:
                        await switch_native_panel(installed)
                except HAError:
                    LOG.debug("Не удалось закрепить текущую версию панелей", exc_info=True)
            await asyncio.get_running_loop().run_in_executor(None, install_integration)
    except (OSError, ValueError) as err:
        return fail(f"Не удалось скопировать файлы: {err}")
    s = load_settings()
    s["restart_needed"] = True
    save_settings(s)
    await refresh_panels()
    return ok(integration_files_state())


@routes.post("/api/reboot_ha")
async def api_restart(_req):
    cfg = await ha.rest("POST", "/config/core/check_config")
    if (cfg or {}).get("result") != "valid":
        return fail("Проверка конфигурации HA не прошла: " + str((cfg or {}).get("errors")))
    s = load_settings()
    s["restart_needed"] = False
    save_settings(s)
    connect_manager.mark_restarted()
    try:
        await ha.rest("POST", "/services/homeassistant/restart", {})
    except Exception:  # noqa: BLE001 - соединение рвётся при перезапуске
        pass
    return ok()


@routes.post("/api/hydraulics")
async def api_hydraulics(req):
    if req.content_type != "application/json":
        return fail("Ожидается JSON", 400)
    body = await req.json()
    if not isinstance(body, dict):
        return fail("Ожидаются параметры проекта.", 400)
    try:
        if body.get("action") == "preview" and "setup" in body:
            setup, change = body["setup"], body.get("change")
            if not isinstance(setup, dict) or not isinstance(change, dict):
                return fail("Проверьте параметры проекта.", 400)
            return ok(_compile_hydraulics(change.get("plan"), setup))
        result = await ha.call({"type": "boilernaya/hydraulics",
                                **{k: body[k] for k in ("action", "change", "setup") if k in body}})
    except ValueError as err:
        return fail(str(err))
    except HAError as err:
        return fail("Обновите компонент «Бойлерная» в HA." if err.code == "unknown_command" else err.message)
    return ok(result)


@routes.post("/api/settings")
async def api_settings(req):
    body = await req.json()
    try:
        res = await apply_settings(body)
    except HAError as err:
        return fail(err.message)
    s = load_settings()
    if "hide_old" in body:
        s["hide_old"] = body["hide_old"]
    if body.get("water_scheme") in WATER_SCHEMES:
        s["water_scheme"] = body["water_scheme"]
    save_settings(s)
    await apply_water_scheme()
    return ok(res)


VENT_SOURCE_OPTIONS = {
    "hrv_outside_entity": "vent_entities",
    "hrv_inlet_entity": "vent_entities",
    "hrv_supply_entity": "vent_entities",
    "hrv_extract_entity": "vent_entities",
    "hrv_discharge_entity": "vent_entities",
    "hrv_qs_entity": "vent_entities",
    "hrv_qe_entity": "vent_entities",
    "hrv_return_entity": "vent_entities",
    "hrv_permit_entity": "vent_entities",
    "hrv_frost_entity": "vent_entities",
    "hrv_contact_entity": "vent_entities",
    "hrv_filter_s_entity": "vent_entities",
    "hrv_filter_e_entity": "vent_entities",

    "vent_activity_entity": "vent_entities",
    "vent_presence_entity": "vent_entities",
    "vent_inside_entity": "vent_entities",
    "vent_outside_entity": "vent_entities",
    "vent_speed_entity": "vent_entities",
    "vent_measured_entity": "vent_entities",
    "vent_humidity_entity": "vent_entities",
}
VENT_SOURCE_UNITS = {
    "vent_inside_entity": ("°C", "℃"),
    "vent_outside_entity": ("°C", "℃"),
    "vent_speed_entity": ("m/s", "м/с"),
    "vent_measured_entity": ("m³/h", "m³/ч", "m3/h"),
}


def validate_vent_sources(sources: dict, candidates: dict) -> dict:
    if not isinstance(sources, dict) or not sources:
        raise ValueError("Не выбраны источники вентиляции")
    checked = {}
    for key, entity_id in sources.items():
        if key == "hrv_share" and isinstance(entity_id, bool):
            checked[key] = entity_id
            continue
        candidate_type = VENT_SOURCE_OPTIONS.get(key)
        if not candidate_type or not isinstance(entity_id, str):
            raise ValueError("Неизвестный источник вентиляции")
        entity_id = entity_id.strip()
        available = {item["entity_id"] for item in candidates.get(candidate_type, [])}
        if entity_id and entity_id not in available:
            raise ValueError("Выберите подходящую сущность Home Assistant")
        checked[key] = entity_id
    return checked


@routes.post("/api/ventilation/sources")
async def api_ventilation_sources(req):
    body = await req.json()
    try:
        info = await collect()
        sources = validate_vent_sources(body.get("sources"), info["candidates"])
        await ha.call({"type": "boilernaya/configure", "options": sources})
    except (HAError, ValueError) as err:
        return fail(getattr(err, "message", str(err)))
    return ok(sources)


def panel_configs():
    rows = esp_wrappers({"tpp06": {"file": "tpp06/panel-base.yaml"}})
    sec = read_secrets()
    for row in rows:
        hw = panel_service.mac(_tpp06_secret_value(row.get("panel_mac"), sec))
        if hw:
            yield hw, row, _tpp06_secret_value(row.get("panel_ip"), sec)


def panel_match(hw):
    rows = [row for key, row, _ in panel_configs() if key == hw]
    if len(rows) > 1:
        raise panel_service.PanelError("В ESPHome несколько конфигураций с этим MAC. Проверьте файлы панели.")
    return rows[0] if rows else None


async def panel_yaml(hw, ip, ver=None):
    """Keep the original ESPHome identity on recovery. Isolate keys on new installations."""
    from pathlib import Path
    hw = panel_service.mac(hw)
    if not hw:
        raise panel_service.PanelError("Не определён MAC панели.")
    short = hw.replace(":", "")
    node = "tpp06-" + short
    config = node + ".yaml"
    prefix = "bn_" + short + "_"
    existing = panel_match(hw)
    sec = read_secrets()
    if existing and existing["file"] != config:
        if existing["panel_mac"] != "!secret panel_mac" or existing["panel_ip"] != "!secret panel_ip":
            raise panel_service.PanelError("Нестандартный YAML. Используйте восстановление программы с панели.")
        result = await tpp06_prepare(existing["file"], None, None)
        set_secret("panel_ip", ip)
        return result
    directory = Path(ESP_DIR)
    path = directory / config
    if path.exists() and (not existing or existing["device_name"] != node
            or existing["panel_mac"] != "!secret " + prefix + "mac"):
        raise panel_service.PanelError("Имя файла уже занято. Чужой YAML не изменён.")
    if existing:
        try:
            if len(base64.b64decode(sec[prefix + "api_key"], validate=True)) != 32 or not sec[prefix + "ota_password"]:
                raise ValueError
        except (KeyError, ValueError):
            raise panel_service.PanelError("Ключи панели отсутствуют. Восстановите secrets.yaml из копии HA.") from None
    ver = ver or await esp_versions(force=True)
    if not ver or not isinstance(ver.get("tpp06"), dict):
        raise panel_service.PanelError("В этом канале нет пакета TPP06.")
    info = await collect()
    await download_esp_package(ver)
    profile = tpp06_profile_text(info)
    runtime = Path(PKG_DIR) / "tpp06-runtime"
    runtime.mkdir(exist_ok=True)
    core = (Path(PKG_DIR) / "tpp06/panel-base.yaml").read_text(encoding="utf-8")
    if any("!secret panel_" + key not in core for key in ("api_key", "ota_password")):
        raise panel_service.PanelError("Формат пакета панели изменился. Обновите приложение.")
    relative = "boilernaya/tpp06-runtime/" + node
    friendly = (existing or {}).get("friendly_name") or "Панель TPP06 " + short[-4:].upper()
    wrapper = tpp06_wrapper_text(node, friendly, relative + ".yaml")
    wrapper = wrapper.replace("boilernaya/tpp06/panel-base.yaml", relative + "-base.yaml")
    if not existing:
        add_secrets({prefix + "api_key": _gen_key(), prefix + "ota_password": _gen_pass(),
                     prefix + "mac": hw, prefix + "ip": ip})
    if panel_service.mac(read_secrets().get(prefix + "mac")) != hw:
        raise panel_service.PanelError("MAC в secrets.yaml не совпадает. Запись отменена.")
    if read_secrets().get(prefix + "ip") != ip:
        set_secret(prefix + "ip", ip)
    if existing:
        shutil.copy2(path, str(path) + ".bak-tpp06")
    for target, content in ((runtime / (node + ".yaml"), profile),
                            (runtime / (node + "-base.yaml"), core.replace("!secret panel_", "!secret " + prefix)),
                            (path, wrapper.replace("!secret panel_", "!secret " + prefix))):
        tmp = target.with_suffix(".tmp")
        tmp.write_text(content, encoding="utf-8")
        tmp.replace(target)
    return dict(config=config, device_name=node, version=ver["tpp06"]["version"], existing=bool(existing), board=None)


async def panel_admin(req):
    uid = req.headers.get("X-Remote-User-Id") if req.remote == "172.30.32.2" else None
    if not uid or update_channel() != "developer":
        return None
    users = await ha.call({"type": "config/auth/list"})
    if any(u.get("id") == uid and u.get("is_active") and
           (u.get("is_owner") or "system-admin" in (u.get("group_ids") or [])) for u in users):
        return uid
    return None


async def panel_status(actor, ip, expected, token=None, login=False, password=None, save_login=False):
    ps = panel_service
    ip = ps.address(ip)
    logins = SavedLogins(actor)
    if token:
        entry = ps.ticket(token, actor)
        if entry["ip"] != ip or login != (entry["state"] is None):
            raise ps.PanelError("Проверьте выбранную панель и запрос входа ещё раз.")
        expected = entry["expected"]
        panel = ps.detach(token)["panel"]
    else:
        if login:
            raise ps.PanelError("Панель не запрашивала пароль.")
        for key, session in list(ps.TICKETS.items()):
            if session["actor"] == actor and session["ip"] == ip:
                await ps.close_session(key)
        panel = ps.Panel(ip)
    try:
        if login:
            await panel.console.login(password)
        try:
            view = await panel_inventory(panel, expected)
        except ps.LoginRequired:
            saved = await logins.lookup(panel, expected)
            if not saved:
                return {"ip": ip, "login": True, "allowSave": bool(panel.transport),
                        "token": ps.remember(actor, ip, None, panel, expected)}
            hw, secret = saved
            del saved
            try:
                await panel.console.login(secret)
            except ps.LoginDenied:
                logins.forget(hw)
                raise ps.PanelError("Панель отклонила сохранённый пароль. Автовход отключён. Проверьте панель снова.") from None
            finally:
                del secret
            view = await panel_inventory(panel, hw)
            view["automatic"] = True
        if login and save_login:
            try:
                view["saveOK"] = await logins.enroll(panel, view, password)
            except (OSError, ValueError):
                view["saveOK"] = False
        del password
        view["saved"] = logins.saved()
        view["token"] = ps.remember(actor, ip, view.copy(), panel, view["mac"])
        return view
    except BaseException:
        await panel.close()
        raise


async def panel_inventory(panel, expected):
    ps = panel_service
    state = await panel.inspect()
    hw = state["mac"]
    if expected and ps.mac(expected) != hw:
        raise ps.PanelError("На этом IP другая панель. Найдите устройство заново.")
    view = ps.summary(panel.ip, state)
    await ps.confirm_boot(panel, view)
    rows = [row for key, row, _ in panel_configs() if key == hw]
    if len(rows) == 1:
        view["config"] = rows[0]["file"]
        view["node"] = rows[0]["device_name"]
    if state.get("api") == "yes":
        try:
            devices, entries, states = await asyncio.gather(
                ha.call({"type": "config/device_registry/list"}), ha.call({"type": "config/entity_registry/list"}),
                ha.call({"type": "get_states"}))
            view["linked"] = ps.linked(hw, devices, entries, states, view.get("node"))
        except HAError:
            view["linked"] = None
    return view


async def panel_action(actor, data, req):
    ps = panel_service
    action = data.get("action")
    if action == "list":
        devs, states = await asyncio.gather(ha.call({"type": "config/device_registry/list"}),
                                            ha.call({"type": "get_states"}))
        known = {hw: (row["friendly_name"] or row["device_name"], ip) for hw, row, ip in panel_configs()}
        return dict(devices=ps.discover(devs, states, known), adb=bool(shutil.which("adb")),
                    saved=SavedLogins(actor).saved())
    if ps.LOCK.locked():
        raise ps.PanelError("Идёт обслуживание панели. Дождитесь окончания операции.")
    async with ps.LOCK:
        if action == "tools":
            return await ps.install_tools()
        if action == "forget":
            logins = SavedLogins(actor)
            hw = ps.mac(data.get("mac"))
            logins.forget(hw)
            for key, entry in list(ps.TICKETS.items()):
                if entry["actor"] == actor and (entry["state"] or {}).get("mac") == hw:
                    await ps.close_session(key)
            return {"saved": logins.saved()}
        token = data.get("token")
        if action in ("inspect", "login"):
            return await panel_status(actor, data.get("ip"), data.get("expected"), token,
                                      action == "login", data.pop("password", None), data.get("saveLogin") is True)
        entry = ps.ticket(token, actor)
        if action == "close":
            await ps.close_session(token)
            return {"closed": True}
        panel, state = await ps.same_device(entry, reboot=action == "reboot")
        hw = state["mac"]
        if action == "reboot":
            try:
                return await panel.reboot(state)
            finally:
                await ps.close_session(token)
        if action == "adopt":
            row = panel_match(hw)
            if not row or state.get("api") != "yes" or state["kind"] != "ours":
                raise ps.PanelError("Дождитесь запуска программы панели и проверьте её YAML.")
            prefix = "bn_" + hw.replace(":", "") + "_" if row["file"] == "tpp06-" + hw.replace(":", "") + ".yaml" else "panel_"
            key = read_secrets().get(prefix + "api_key")
            if not key:
                raise ps.PanelError("Не найден ключ API в secrets.yaml.")
            result = await esp_adopt(row["device_name"], key, panel.ip)
            if not result.get("ok"):
                raise ps.PanelError("HA не подключился. Проверьте доступность ESPHome и сохранённый ключ API.")
            return {"requested": True}
        choices = ps.summary(panel.ip, state)["actions"]
        if action == "prepare" and "install" in choices:
            result = await panel_yaml(hw, panel.ip)
            entry["node"] = result["device_name"]
            return result
        if action == "recover" and data.get("source") in ("original", "working", "program") and data["source"] in choices:
            entry["consumed"] = True
            return await panel.stage(state, data["source"])
        if action == "install" and "install" in choices and entry.get("node"):
            blob = await ps.upload(req, entry["node"])
            entry["consumed"] = True
            return await panel.stage(state, "install", blob, entry["node"])
        raise ps.PanelError("Проверьте устройство ещё раз перед установкой.")


@routes.post("/api/tpp06/program")
@routes.post("/api/tpp06/service")
async def api_tpp06_panel(req):
    try:
        actor = await panel_admin(req)
        if not actor:
            return fail("Откройте канал Developer через Home Assistant с правами администратора.", 403)
        if req.path.endswith("/program"):
            body = {"action": "install", "token": req.headers.get("X-TPP06-Session")}
        elif req.content_type == "application/json":
            body = await req.json()
            if not isinstance(body, dict) or body.get("action") == "install":
                return fail("Неверная команда панели.")
        else:
            return fail("Ожидается запрос мастера.")
        return ok(await panel_action(actor, body, req))
    except panel_service.PanelError as exc:
        return fail(str(exc))
    except HAError as exc:
        return fail(exc.message if exc.code in ("profile", "role", "config", "identity") else
                    "Проверьте доступ к Home Assistant и пакету ESPHome.")
    except (OSError, ValueError, asyncio.TimeoutError, aiohttp.ClientError):
        return fail("Операция прервана. Проверьте состояние панели и свободное место перед повтором.")


@routes.get("/api/tpp06/recovery")
@routes.post("/api/tpp06/recovery")
async def api_tpp06_recovery(req):
    try:
        if not await panel_admin(req):
            return fail("Восстановление TPP06 доступно администратору Home Assistant в канале Developer.", 403)
        body = await req.json() if req.method == "POST" else req.query
        restore = req.method == "POST" and body.get("action") == "restore"
        if req.method == "POST" and body.get("action") not in ("check", "restore"):
            return fail("Неизвестная операция восстановления TPP06")
        return ok(await tpp06_recovery_operation(body.get("config"), restore, body.get("confirmation")))
    except HAError as err:
        return fail(err.message)
    except tpp06_recovery.RecoveryError as err:
        return fail(str(err), 409)
    except Exception as err:  # noqa: BLE001
        LOG.exception("Восстановление TPP06")
        return fail(f"Ошибка восстановления TPP06: {type(err).__name__}", 500)


@routes.post("/api/tpp06/entities")
async def api_tpp06_entities(req):
    if update_channel() != "developer":
        return fail("Настройки TPP06 доступны в канале для разработчиков")
    body = await req.json()
    key, value = body.get("key"), body.get("value")
    if not isinstance(key, str) or key not in TPP06_ENTITY_FIELDS or not isinstance(value, str):
        return fail("Неизвестная настройка панели")
    try:
        info = await collect()
        if not info["tpp06_configurable"]:
            return fail("Обновите прошивку TPP06 до 0.4.0 или новее")
        entity_id = info["tpp06_entities"].get(key)
        if not entity_id or info["states"].get(entity_id, {}).get("state", "unavailable") == "unavailable":
            return fail("Настройка панели недоступна")
        if key == "appearance" and body.get("device_id") and body["device_id"] != (info["devices"][TPP06_DEVICE] or {}).get("id"):
            return fail("Выбранная панель изменилась. Откройте настройки заново", 409)
        kind = TPP06_ENTITY_FIELDS[key][1]
        if kind == "appearance":
            if not re.fullmatch(r"[0-9]{1,4}(?:,[0-9]{1,4}){15}(?:(?:,[0-9]{1,4}){3})?", value):
                return fail("Проверьте параметры оформления")
            parts = [int(part) for part in value.split(",")]
            if len(parts) == 19 and not info.get("tpp06_lock_appearance"):
                return fail("Для настройки заставки обновите TPP06 до 0.5.8")
            limits = (1, 3 if info["tpp06_photo_supported"] else 2, 2, 2, 1, 1, 8, 8, 8, 8, 6, 7,
                      100, 100, 1800, 1, 4, 100, 100)
            if (any(part > limit for part, limit in zip(parts, limits)) or parts[12] < 15
                    or not 1 <= parts[13] <= parts[12] or parts[14] not in {0, 15, 30, 60, 120, 300, 600, 900, 1800}):
                return fail("Проверьте параметры оформления")
        domains = {"weather"} if kind == "weather" else TPP06_TOGGLE_DOMAINS
        if kind == "button":
            domains = domains | {"cover", "scene", "script"}
        local = kind in {"button", "quick"} and value in {"off", "relay:1", "relay:2", "relay:3"}
        if kind == "chart":
            name = body.get("name", "")
            if not isinstance(name, str):
                return fail("Проверьте название графика")
            name = " ".join(name.replace("|", " ").split()).encode()[:96].decode(errors="ignore")
            if value:
                row = next((row for row in info["candidates"]["tpp06_sensors"] if row["entity_id"] == value), None)
                previous = info["states"][entity_id]["state"].split("|")
                if not row and len(previous) == 3 and previous[0] == value:
                    row = {"name": value, "unit": previous[2]}
                if (not row or len(value) > 100 or not re.fullmatch(r"[a-z_]+\.[a-z0-9_]+", value)
                        or value.split(".", 1)[0] not in TPP06_SENSOR_DOMAINS):
                    return fail("Выберите датчик Home Assistant")
                name = name or (row["name"] or value).replace("|", " ").encode()[:96].decode(errors="ignore")
                unit = (row["unit"] or "").replace("|", " ").encode()[:32].decode(errors="ignore")
                value = f"{value}|{name}|{unit}"
            elif name:
                if not info.get("tpp06_builtin_chart_names"):
                    return fail("Для названий встроенных графиков нужна прошивка TPP06 0.5.2 или новее")
                value = f"|{name}|"
        elif kind not in {"appearance", "chart"} and value and not local:
            if (len(value) > 97 or not re.fullmatch(r"[a-z_]+\.[a-z0-9_]+", value)
                    or value.split(".", 1)[0] not in domains
                    or not any(row["entity_id"] == value for row in info["candidates"]["vent_entities"])):
                return fail("Выберите подходящую сущность Home Assistant")
            if kind != "weather":
                value = "ha:" + value
        await ha.call({"type": "call_service", "domain": "text", "service": "set_value",
                       "target": {"entity_id": entity_id}, "service_data": {"value": value}})
    except HAError as err:
        return fail(err.message)
    return ok(value)


@routes.get("/api/tpp06/background")
@routes.post("/api/tpp06/background")
async def api_tpp06_background(req):
    if update_channel() != "developer":
        return fail("Настройки TPP06 доступны в канале для разработчиков", 404)
    device_id = req.query.get("device_id", "")
    if not re.fullmatch(r"[a-f0-9]{32}", device_id):
        return fail("Панель не выбрана")
    screen = req.query.get("screen", "home")
    if screen not in {"home", "lock"}:
        return fail("Неизвестный экран")
    suffix = "-lock" if screen == "lock" else ""
    path = f"/data/tpp06-background-{device_id}{suffix}.rgb565"
    try:
        info = await collect()
        if (info["devices"].get(TPP06_DEVICE) or {}).get("id") != device_id:
            return fail("Выбранная панель изменилась. Откройте настройки заново", 409)
        if req.method == "GET":
            if not os.path.isfile(path):
                return fail("Фото пока не загружено", 404)
            return web.FileResponse(path, headers={"Cache-Control": "no-store"})
        payload = await req.read()
        if len(payload) != TPP06_PHOTO_BYTES:
            return fail("Проверьте размер изображения")
        service = info["tpp06_photo_services"].get(screen)
        if not service:
            return fail("Проверьте прошивку и подключение TPP06 в ESPHome. Для фото заставки нужна версия 0.5.8", 409)
        async with _tpp06_photo_lock:
            for offset in range(0, len(payload), TPP06_PHOTO_CHUNK):
                chunk = payload[offset:offset + TPP06_PHOTO_CHUNK]
                await ha.call({"type": "call_service", "domain": "esphome", "service": service,
                               "service_data": {"offset": offset, "data": base64.b64encode(chunk).decode("ascii")}},
                              timeout=15)
            temp = path + ".tmp"
            with open(temp, "wb") as file:
                file.write(payload)
            os.replace(temp, path)
        return ok()
    except (HAError, OSError, TimeoutError) as err:
        return fail(getattr(err, "message", str(err)) or "Панель не ответила при загрузке фото", 502)


WATER_SCHEMES = {"two": "Два клапана", "salt": "Один клапан с солью", "plain": "Один клапан без соли"}


async def apply_water_scheme(info: dict | None = None) -> None:
    """Передать схему водоочистки в плату оксидайзера (настройка «Water scheme», прошивка 1.2.0+)."""
    try:
        info = info or await collect()
        eid = (info["maps"].get("W") or {}).get("select/Water scheme")
        want = WATER_SCHEMES[load_settings().get("water_scheme", "two")]
        if eid and (await ha.rest("GET", f"/states/{eid}") or {}).get("state") not in (want, "unavailable", "unknown", None):
            await ha.call({"type": "call_service", "domain": "select", "service": "select_option",
                           "target": {"entity_id": eid}, "service_data": {"option": want}})
    except Exception as err:  # noqa: BLE001
        LOG.debug("water scheme: %s", err)


@routes.post("/api/dashboards")
async def api_dashboards(req):
    """action: apply (names) / decline (name) / restore (name, backup) / hide (hide_old)."""
    body = await req.json()
    action, name = body.get("action", "apply"), body.get("name")
    names = body.get("names")
    if names is not None and (not isinstance(names, list) or not all(isinstance(n, str) and n in DASHBOARDS for n in names)):
        return fail("Неизвестная панель")
    if action in ("decline", "restore", "backup") and (not isinstance(name, str) or name not in {*DASHBOARDS, "native"}):
        return fail("Неизвестная панель")
    try:
        async with _dashboard_lock:
            st = load_settings()
            if "hide_old" in body:
                st["hide_old"] = body["hide_old"]
                save_settings(st)
            res = None
            if action == "apply":
                res = await apply_dashboards(names, st.get("hide_old", []))
            elif action == "native_apply" or (name == "native" and action == "restore"):
                bundled = _panel_release(os.path.join(INTEG_SRC, "www", PANEL_JS))
                release = bundled if action == "native_apply" else read_backup(name, body["backup"])
                current = await active_native_panel()
                if not current or not release:
                    return fail("Версия встроенных панелей недоступна")
                if current["revision"] != release["revision"]:
                    save_backup("native", current, "перед заменой · " + current["version"])
                    await switch_native_panel(release)
                st = load_settings()
                st.setdefault("dash", {})["native"] = {"declined": bundled["revision"] if action == "restore" and bundled else None}
                save_settings(st)
            elif action == "backup":
                cfg = await (active_native_panel() if name == "native" else current_config(DASHBOARDS[name]["url_path"]))
                if cfg is None:
                    return fail("Панель недоступна для копирования")
                save_backup(name, cfg, "ручная копия" + (" · " + cfg["version"] if name == "native" else ""))
            elif action == "decline":
                if name == "native":
                    bundled = _panel_release(os.path.join(INTEG_SRC, "www", PANEL_JS))
                    rev = bundled["revision"] if bundled else None
                else:
                    cfg = (await generate_managed_dashboards()).get(name)
                    rev = _dash_revision(name, cfg) if cfg else None
                st = load_settings()
                rec = st.setdefault("dash", {}).setdefault(name, {})
                rec["declined"] = rev
                if name == "home":
                    rec["seen"] = True
                save_settings(st)
            elif action == "restore":
                await restore_dashboard(name, body["backup"])
            elif action == "sidebar":
                dashes = {d["url_path"]: d for d in await ha.call({"type": "lovelace/dashboards/list"})}
                d = dashes[body["url"]]
                await ha.call({"type": "lovelace/dashboards/update", "dashboard_id": d["id"],
                               "show_in_sidebar": bool(body.get("show"))})
                st = load_settings()
                hide = set(st.get("hide_old", []))
                (hide.discard if body.get("show") else hide.add)(body["url"])
                st["hide_old"] = sorted(hide)
                save_settings(st)
            elif action == "hide":
                res = await apply_dashboards([], st.get("hide_old", []))
            else:
                return fail("Неизвестное действие")
        return ok(res)
    except (HAError, OSError, KeyError, ValueError) as err:
        return fail(getattr(err, "message", str(err)))


_changelog_cache: dict = {"t": 0, "data": None}


async def changelog(force: bool = False) -> dict:
    """changelog.json из корня репозитория: что нового в каждой версии (для вкладки «Обновления»)."""
    import time as _t
    ch = update_channel()
    if not force and _changelog_cache.get("ch") == ch and _changelog_cache["data"] is not None and _t.time() - _changelog_cache["t"] < 3600:
        return _changelog_cache["data"]
    if private_channel(ch):
        try:
            data = json.loads((await ota_files(["changelog.json"]))["changelog.json"])
            _changelog_cache.update(t=_t.time(), ch=ch, data=data)
            return data
        except Exception as err:
            LOG.warning("История OTA недоступна (%s)", type(err).__name__)
            return {}
    try:
        base = (await esp_repo_base(ch)).replace("esphome/boilernaya/", "")
        async with ha.session.get(base + "changelog.json", timeout=aiohttp.ClientTimeout(total=20)) as r:
            if r.status == 200:
                _changelog_cache.update(t=_t.time(), ch=ch, data=json.loads(await r.text()))
    except Exception as err:  # noqa: BLE001
        LOG.debug("changelog: %s", err)
    return (_changelog_cache["data"] or {}) if _changelog_cache.get("ch") == ch else {}


@routes.get("/api/daily")
async def api_daily(req):
    """Расход по дням (долгосрочная статистика HA) для графиков на «Обзоре»."""
    ids = [i for i in req.query.get("ids", "").split(",") if i.startswith("sensor.")][:6]
    start, today = req.query.get("start"), req.query.get("today")
    if not ids or not start or not today:
        return fail("ids/start/today")
    try:
        base = {"type": "recorder/statistics_during_period", "statistic_ids": ids, "types": ["change"], "units": {"volume": "m³"}}
        days = await ha.call({**base, "start_time": start, "period": "day"}) or {}
        hours = await ha.call({**base, "start_time": today, "period": "hour"}) or {}
    except Exception as err:  # noqa: BLE001
        return fail(str(err))
    out = {}
    for i in ids:
        rows = [{"t": r["start"], "v": round(r.get("change") or 0, 3)} for r in days.get(i, [])]
        tod = sum((r.get("change") or 0) for r in hours.get(i, []))
        out[i] = {"days": rows, "today": round(tod, 3)}
    return ok(out)


@routes.get("/api/changelog")
async def api_changelog(_req):
    return ok(await changelog())


@routes.get("/api/esp")
async def api_esp(_req):
    ver = await esp_versions()
    return ok({"versions": ver, "addon": await esphome_addon(), "wrappers": esp_wrappers(ver),
               "tpp06_recovery_available": update_channel() == "developer" and tpp06_recovery.available(),
               "wifi_ok": bool(read_secrets().get("wifi_ssid")), "wifi_ssid": read_secrets().get("wifi_ssid", ""),
               "uf2": "api/rp/uf2/classic",
               "uf2_modular": "api/rp/uf2/logic",
               "uf2_temps": "api/rp/uf2/temps",
               "uf2_ot": "api/rp/uf2/ot",
               "rp_modules": RP_MODULES})


# ---------------------------------------------------------------- первая прошивка RP2040 (USB)
RP_MODULES = {   # модуль -> (файл в репозитории, название)
    "classic": ("ota/firmware.uf2", "Контроллер RP2040 (классическая система)"),
    "logic": ("ota/modular/firmware.uf2", "Модуль логики"),
    "temps": ("ota/modular/temps/firmware.uf2", "Модуль температур"),
    "ot": ("ota/modular/ot/firmware.uf2", "Модуль OpenTherm"),
}
ESP_MODULES = {   # ESP32-S3: части для первой прошивки (адрес -> файл в папке модуля); NVS (настройки) не трогаем
    "screen": "ota/modular/screen/",
    "thermo": "ota/modular/thermostat/",
}
ESP_PARTS = {"bootloader.bin": 0x0, "partitions.bin": 0x8000, "boot_app0.bin": 0xE000, "firmware.bin.gz": 0x10000}
_uf2_cache: dict[str, tuple[float, bytes]] = {}


async def rp_uf2(module: str, backup_id: str | None = None) -> bytes:
    import time as _t
    if backup_id:
        return await firmware_from_backup(backup_id, module, "firmware.uf2")
    if module not in RP_MODULES:
        raise HAError("bad_module", "Неизвестный модуль")
    if private_channel():
        path = RP_MODULES[module][0]
        return (await ota_files([path], fresh=True))[path]
    # Ревизия (SHA ветки канала) - часть ключа и URL: после смены канала или
    # нового коммита кеш не отдаёт прошивку прежней ветки/ревизии.
    rev = await repo_rev()
    key = f"{rev}/{module}"
    hit = _uf2_cache.get(key)
    if hit and _t.time() - hit[0] < 600:
        return hit[1]
    url = f"https://raw.githubusercontent.com/{GH_REPO}/{rev}/{RP_MODULES[module][0]}"
    async with ha.session.get(url, timeout=aiohttp.ClientTimeout(total=60)) as r:
        if r.status != 200:
            raise HAError(str(r.status), f"Файл прошивки недоступен (HTTP {r.status})")
        data = await r.read()
    _uf2_cache[key] = (_t.time(), data)
    return data


async def esp_part(module: str, name: str, backup_id: str | None = None) -> bytes:
    import time as _t
    if backup_id:
        return await firmware_from_backup(backup_id, module, name)
    if module not in ESP_MODULES or name not in ESP_PARTS:
        raise HAError("bad_module", "Неизвестный файл")
    if private_channel():
        path = ESP_MODULES[module] + name
        return (await ota_files([path], fresh=True))[path]
    rev = await repo_rev()
    key = f"{rev}/{module}/{name}"
    hit = _uf2_cache.get(key)
    if hit and _t.time() - hit[0] < 600:
        return hit[1]
    url = f"https://raw.githubusercontent.com/{GH_REPO}/{rev}/{ESP_MODULES[module]}{name}"
    async with ha.session.get(url, timeout=aiohttp.ClientTimeout(total=120)) as r:
        if r.status != 200:
            raise HAError(str(r.status), f"Файл прошивки недоступен (HTTP {r.status})")
        data = await r.read()
    _uf2_cache[key] = (_t.time(), data)
    return data


# ---------------------------------------------------------------- архивы отката прошивок из GitHub Releases
FW_COMPONENTS = {
    "classic": {"kind": "rp", "title": "Контроллер RP2040 (классический)", "files": ["firmware.uf2"]},
    "logic": {"kind": "rp", "title": "Модуль логики RP2040", "files": ["firmware.uf2"]},
    "temps": {"kind": "rp", "title": "Модуль температур RP2040", "files": ["firmware.uf2"]},
    "ot": {"kind": "rp", "title": "Модуль OpenTherm RP2040", "files": ["firmware.uf2"]},
    "screen": {"kind": "s3", "title": "Экран схемы ESP32-S3", "files": list(ESP_PARTS)},
    "thermo": {"kind": "s3", "title": "Комнатный термостат ESP32-S3", "files": list(ESP_PARTS)},
}
FW_RELEASES_URL = "https://api.github.com/repos/" + GH_REPO + "/releases?per_page=100"
FW_BACKUP_ASSETS: dict[str, str] = {}
FW_BACKUP_MANIFESTS: dict[str, dict] = {}
_FW_BACKUP_BLOBS: dict[str, bytes] = {}
_FW_BACKUPS_CACHE: dict = {"time": 0.0, "items": []}
_FW_BACKUP_CACHE_SECONDS = 3600
_FW_BACKUP_MAX_BYTES = 64 * 1024 * 1024


async def list_firmware_backups(force: bool = False) -> list[dict]:
    """Список неизменяемых архивов предыдущих версий из опубликованных GitHub Releases."""
    if private_channel():
        return []
    import time as _time
    if not force and _time.monotonic() - _FW_BACKUPS_CACHE["time"] < _FW_BACKUP_CACHE_SECONDS:
        return _FW_BACKUPS_CACHE["items"]
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "Boilernaya"}
    async with ha.session.get(FW_RELEASES_URL, headers=headers,
                              timeout=aiohttp.ClientTimeout(total=20)) as r:
        if r.status != 200:
            raise HAError("github", f"GitHub Releases недоступны (HTTP {r.status})")
        releases = await r.json()
    items, assets_by_id, manifests_by_id = [], {}, {}
    for release in releases if isinstance(releases, list) else []:
        if release.get("draft") or release.get("prerelease"):
            continue
        assets = release.get("assets") or []
        archive = next((a for a in assets if re.fullmatch(
            r"boilernaya-rollback-[A-Za-z0-9._-]+\.zip", a.get("name", ""))), None)
        manifest_asset = next((a for a in assets if re.fullmatch(
            r"boilernaya-rollback-[A-Za-z0-9._-]+\.manifest\.json", a.get("name", ""))), None)
        if not archive or not manifest_asset:
            continue
        manifest_url = manifest_asset.get("browser_download_url", "")
        archive_url = archive.get("browser_download_url", "")
        if not manifest_url.startswith("https://github.com/" + GH_REPO + "/releases/download/"):
            continue
        if not archive_url.startswith("https://github.com/" + GH_REPO + "/releases/download/"):
            continue
        try:
            async with ha.session.get(manifest_url, headers=headers,
                                      timeout=aiohttp.ClientTimeout(total=20)) as mr:
                if mr.status != 200:
                    continue
                manifest = await mr.json()
            backup_id = manifest.get("id", "")
            if (manifest.get("format") != "boilernaya-release-backup"
                    or manifest.get("version") != 1
                    or not re.fullmatch(r"[A-Za-z0-9._-]{1,80}", backup_id)
                    or not isinstance(manifest.get("components"), dict)):
                continue
            valid = True
            for component, item in manifest["components"].items():
                if component not in FW_COMPONENTS or not isinstance(item, dict):
                    valid = False
                    break
                files = item.get("files", {})
                if not isinstance(files, dict) or set(files) != set(FW_COMPONENTS[component]["files"]):
                    valid = False
                    break
                for filename, meta in files.items():
                    if (not isinstance(meta, dict) or not isinstance(meta.get("size"), int)
                            or not 0 < meta["size"] <= 16 * 1024 * 1024
                            or not re.fullmatch(r"[a-f0-9]{64}", str(meta.get("sha256", "")))):
                        valid = False
                        break
                if not valid:
                    break
            application = manifest.get("application")
            application_files = application.get("files") if isinstance(application, dict) else None
            if not isinstance(application_files, dict) or not application_files or "server.py" not in application_files or len(application_files) > 200:
                valid = False
            if valid:
                for relative_path, meta in application_files.items():
                    parts = relative_path.split("/") if isinstance(relative_path, str) else []
                    if (not parts or relative_path.startswith("/") or "\\" in relative_path
                            or any(part in ("", ".", "..") for part in parts)
                            or not isinstance(meta, dict) or not isinstance(meta.get("size"), int)
                            or not 0 <= meta["size"] <= 16 * 1024 * 1024
                            or not re.fullmatch(r"[a-f0-9]{64}", str(meta.get("sha256", "")))):
                        valid = False
                        break
            if not valid or not manifest["components"]:
                continue
            assets_by_id[backup_id] = archive_url
            manifests_by_id[backup_id] = manifest
            items.append({
                "id": backup_id,
                "app_version": str(manifest.get("app_version") or backup_id),
                "source_ref": str(manifest.get("source_ref") or ""),
                "source_commit": str(manifest.get("source_commit") or ""),
                "created": manifest.get("created") or release.get("published_at"),
                "components": manifest["components"],
                "application_available": True,
                "application_file_count": len(application_files),
                "release_tag": release.get("tag_name"),
                "release_url": release.get("html_url"),
            })
        except (aiohttp.ClientError, asyncio.TimeoutError, ValueError, TypeError):
            LOG.warning("Не удалось прочитать manifest архива отката из GitHub")
    items.sort(key=lambda x: str(x.get("created") or ""), reverse=True)
    FW_BACKUP_ASSETS.clear()
    FW_BACKUP_ASSETS.update(assets_by_id)
    FW_BACKUP_MANIFESTS.clear()
    FW_BACKUP_MANIFESTS.update(manifests_by_id)
    _FW_BACKUPS_CACHE.update(time=_time.monotonic(), items=items)
    return items


async def _firmware_backup_blob(backup_id: str) -> tuple[bytes, dict]:
    if private_channel():
        raise HAError("ota", "Для возврата версии нужен новый подписанный выпуск в Центре OTA")
    if not re.fullmatch(r"[A-Za-z0-9._-]{1,80}", str(backup_id or "")):
        raise HAError("backup", "Некорректный идентификатор архива")
    if backup_id not in FW_BACKUP_ASSETS:
        await list_firmware_backups()
    url = FW_BACKUP_ASSETS.get(backup_id)
    expected_manifest = FW_BACKUP_MANIFESTS.get(backup_id)
    if not url or not expected_manifest:
        raise HAError("backup", "Архив этой версии не найден в опубликованных GitHub Releases")
    blob = _FW_BACKUP_BLOBS.get(backup_id)
    if blob is None:
        try:
            async with ha.session.get(url, headers={"Accept": "application/octet-stream"},
                                      timeout=aiohttp.ClientTimeout(total=120)) as r:
                if r.status != 200:
                    raise HAError("backup", f"Не удалось скачать архив с GitHub (HTTP {r.status})")
                if r.content_length and r.content_length > _FW_BACKUP_MAX_BYTES:
                    raise HAError("backup", "Архив отката превышает допустимый размер")
                blob = await r.read()
            if len(blob) > _FW_BACKUP_MAX_BYTES:
                raise HAError("backup", "Архив отката превышает допустимый размер")
        except HAError:
            raise
        except (aiohttp.ClientError, asyncio.TimeoutError) as err:
            raise HAError("backup", "Не удалось скачать архив отката с GitHub") from err
        _FW_BACKUP_BLOBS[backup_id] = blob
        while len(_FW_BACKUP_BLOBS) > 2:
            _FW_BACKUP_BLOBS.pop(next(iter(_FW_BACKUP_BLOBS)))
    return blob, expected_manifest


async def firmware_from_backup(backup_id: str, component: str, filename: str) -> bytes:
    if component not in FW_COMPONENTS or filename not in FW_COMPONENTS[component]["files"]:
        raise HAError("backup", "Компонент или файл отсутствует в архиве")
    blob, expected_manifest = await _firmware_backup_blob(backup_id)
    try:
        with zipfile.ZipFile(io.BytesIO(blob), "r") as z:
            infos = z.infolist()
            names = [x.filename for x in infos]
            if len(names) > 256 or len(names) != len(set(names)) or "manifest.json" not in names:
                raise HAError("backup", "Некорректная структура архива")
            manifest = json.loads(z.read("manifest.json"))
            if manifest != expected_manifest or manifest.get("id") != backup_id:
                raise HAError("backup", "Manifest архива не совпадает с опубликованным описанием")
            item = manifest.get("components", {}).get(component)
            if not item or filename not in item.get("files", {}):
                raise HAError("backup", "В выбранной версии нет этого компонента")
            expected_members = {"manifest.json"}
            for component_key, component_item in manifest["components"].items():
                for file_key, file_meta in component_item["files"].items():
                    member_name = "firmware/" + component_key + "/" + file_key
                    expected_members.add(member_name)
                    info = z.getinfo(member_name)
                    if info.file_size != file_meta["size"] or info.file_size > 16 * 1024 * 1024:
                        raise HAError("backup", "Размер файла прошивки в архиве не совпадает с manifest")
            app_files = manifest.get("application", {}).get("files", {})
            for relative_path, file_meta in app_files.items():
                member_name = "application/" + relative_path
                expected_members.add(member_name)
                info = z.getinfo(member_name)
                if info.file_size != file_meta["size"] or info.file_size > 16 * 1024 * 1024:
                    raise HAError("backup", "Размер файла приложения в архиве не совпадает с manifest")
            if set(names) != expected_members:
                raise HAError("backup", "В архиве есть лишние или отсутствующие файлы")
            member = "firmware/" + component + "/" + filename
            meta = item["files"][filename]
            data = z.read(member)
            if len(data) != meta["size"] or hashlib.sha256(data).hexdigest() != meta["sha256"]:
                raise HAError("backup", "Размер или контрольная сумма прошивки не совпадает")
            return data
    except HAError:
        raise
    except (OSError, KeyError, ValueError, zipfile.BadZipFile) as err:
        raise HAError("backup", "Не удалось проверить архив отката с GitHub") from err


@routes.get("/api/firmware-backups")
async def api_firmware_backups(req):
    try:
        force = req.query.get("refresh") == "1"
        return ok({"backups": await list_firmware_backups(force=force), "components": FW_COMPONENTS})
    except HAError as err:
        return fail(err.message)
    except Exception as err:  # noqa: BLE001
        LOG.exception("Список архивов отката GitHub")
        return fail(f"Не удалось получить архивы отката: {err}")


@routes.post("/api/app/rollback")
async def api_app_rollback(req):
    """Восстановить исходники приложения из GitHub-архива и запустить их через защищённый beta-slot."""
    body = await req.json()
    backup_id = body.get("backup_id", "")
    tmp = os.path.join(BETA_DIR, "app.rollback.new")
    app_dir = os.path.join(BETA_DIR, "app")
    old_dir = os.path.join(BETA_DIR, "app.rollback.old")
    moved_old = False
    try:
        # Общая проверка ZIP, manifest, точного состава и размеров всех файлов.
        await firmware_from_backup(backup_id, "classic", "firmware.uf2")
        blob, expected_manifest = await _firmware_backup_blob(backup_id)
        app_files = expected_manifest.get("application", {}).get("files", {})
        if not app_files or "server.py" not in app_files:
            raise HAError("backup", "В архиве нет исходников приложения")
        shutil.rmtree(tmp, ignore_errors=True)
        os.makedirs(tmp, exist_ok=True)
        with zipfile.ZipFile(io.BytesIO(blob), "r") as z:
            manifest = json.loads(z.read("manifest.json"))
            if manifest != expected_manifest:
                raise HAError("backup", "Manifest приложения не совпадает с GitHub")
            for relative_path, meta in app_files.items():
                parts = relative_path.split("/") if isinstance(relative_path, str) else []
                if (not parts or relative_path.startswith("/") or "\\" in relative_path
                        or any(part in ("", ".", "..") for part in parts)):
                    raise HAError("backup", "В manifest найден небезопасный путь приложения")
                member = "application/" + relative_path
                info = z.getinfo(member)
                if info.file_size != meta["size"] or info.file_size > 16 * 1024 * 1024:
                    raise HAError("backup", "Размер файла приложения не совпадает с manifest")
                data = z.read(member)
                if len(data) != meta["size"] or hashlib.sha256(data).hexdigest() != meta["sha256"]:
                    raise HAError("backup", "Контрольная сумма файла приложения не совпадает")
                target = os.path.join(tmp, *parts)
                os.makedirs(os.path.dirname(target), exist_ok=True)
                with open(target, "wb") as fh:
                    fh.write(data)
        server_path = os.path.join(tmp, "server.py")
        if not os.path.isfile(server_path):
            raise HAError("backup", "В архиве отсутствует server.py")
        # В старых версиях приложения проверка beta-version могла отменить откат,
        # потому что версия из пакета новее. Добавляем совместимый guard в восстановленный код.
        server_source = open(server_path, encoding="utf-8").read()
        beta_check = server_source.find("async def _beta_outdated_check")
        if beta_check >= 0:
            check_tail = server_source[beta_check:]
            guard = '    if os.path.exists(os.path.join(BETA_DIR, "rollback")):\n        return\n'
            if guard not in check_tail:
                needle = "    await asyncio.sleep(5)\n    try:"
                if needle not in check_tail:
                    raise HAError("backup", "Не удалось безопасно подготовить запуск старой версии приложения")
                check_tail = check_tail.replace(needle, "    await asyncio.sleep(5)\n" + guard + "    try:", 1)
                server_source = server_source[:beta_check] + check_tail
                with open(server_path, "w", encoding="utf-8") as fh:
                    fh.write(server_source)
        compile(server_source, server_path, "exec")
        os.makedirs(BETA_DIR, exist_ok=True)
        shutil.rmtree(old_dir, ignore_errors=True)
        if os.path.exists(app_dir):
            os.replace(app_dir, old_dir)
            moved_old = True
        try:
            os.replace(tmp, app_dir)
        except Exception:
            if moved_old and not os.path.exists(app_dir):
                os.replace(old_dir, app_dir)
            raise
        shutil.rmtree(old_dir, ignore_errors=True)
        version = str(expected_manifest.get("app_version") or "unknown")
        version_tmp = os.path.join(BETA_DIR, "version.tmp")
        with open(version_tmp, "w", encoding="utf-8") as fh:
            fh.write(version)
        os.replace(version_tmp, os.path.join(BETA_DIR, "version"))
        try:
            with open("/app/VERSION", encoding="utf-8") as fh:
                store_version = fh.read().strip()
        except OSError:
            store_version = ""
        with open(os.path.join(BETA_DIR, "rollback_store_version"), "w", encoding="utf-8") as fh:
            fh.write(store_version)
        with open(os.path.join(BETA_DIR, "rollback"), "w", encoding="utf-8"):
            pass
        # Включаем откат последним: run.sh не увидит частично подготовленный слот.
        with open(os.path.join(BETA_DIR, "enabled"), "w", encoding="utf-8"):
            pass
        try:
            os.remove(os.path.join(BETA_DIR, "failed"))
        except OSError:
            pass
        LOG.warning("Подготовлен откат приложения «Бойлерная» на версию %s из %s", version, backup_id)
        asyncio.get_running_loop().create_task(restart_self())
        return ok({"version": version, "restart": True})
    except HAError as err:
        shutil.rmtree(tmp, ignore_errors=True)
        return fail(err.message)
    except Exception as err:  # noqa: BLE001
        shutil.rmtree(tmp, ignore_errors=True)
        LOG.exception("Откат приложения «Бойлерная»")
        return fail(f"Не удалось восстановить приложение: {err}")


@routes.get("/api/esp32/{module}/{name}")
async def api_esp32_part(req):
    """Части прошивки модуля ESP32-S3 (экран, термостат) для записи из браузера или скачивания."""
    m, n = req.match_info["module"], req.match_info["name"]
    try:
        data = await esp_part(m, n, req.query.get("backup"))
    except HAError as err:
        return fail(err.message)
    fname = f"{m}_app_0x10000.bin" if n == "firmware.bin.gz" else f"{m}_{n.replace('.bin', '')}_0x{ESP_PARTS[n]:X}.bin"
    return web.Response(body=data, content_type="application/octet-stream",
                        headers={"Content-Disposition": f'attachment; filename="{fname}"'})


@routes.get("/api/rp/uf2/{module}")
async def api_rp_uf2(req):
    try:
        data = await rp_uf2(req.match_info["module"], req.query.get("backup"))
    except HAError as err:
        return fail(err.message)
    return web.Response(body=data, content_type="application/octet-stream",
                        headers={"Content-Disposition": f'attachment; filename="{req.match_info["module"]}_firmware.uf2"'})


# ---------- ESP32-S3 (экран, термостаты) через USB компьютера с HA ----------
ESPJOB: dict = {"state": "idle", "text": "", "pct": 0, "module": ""}


@routes.post("/api/esp32/ports")
async def api_esp32_ports(_req):
    import espflash
    if not espflash.available():
        return fail("В приложении нет программы прошивки (esptool). Обновите приложение «Бойлерная» "
                    "(она ставится при сборке) или прошейте из браузера / файлами.")
    ports = await asyncio.get_running_loop().run_in_executor(None, espflash.find_ports)
    return ok({"ports": ports})


async def _espjob(module: str, port: str, net: dict, backup_id: str | None = None) -> None:
    import espflash
    loop = asyncio.get_running_loop()

    def progress(text: str, pct: int) -> None:
        ESPJOB.update(text=text, pct=pct)
    try:
        ESPJOB.update(state="run", text="скачиваю прошивку…", pct=0)
        if private_channel() and not backup_id:
            base = ESP_MODULES[module]
            files = await ota_files([base + name for name in ESP_PARTS], fresh=True)
            parts = [(addr, files[base + name]) for name, addr in ESP_PARTS.items()]
        else:
            parts = [(addr, await esp_part(module, name, backup_id)) for name, addr in ESP_PARTS.items()]
        await loop.run_in_executor(None, espflash.flash, parts, port, progress)
        if net.get("ssid"):
            ESPJOB.update(text="передаю WiFi на плату…", pct=100)
            await asyncio.sleep(1.5)
            okn = await loop.run_in_executor(None, espflash.provision, port, net.get("ssid"), net.get("password", ""), net.get("host", ""))
            ESPJOB.update(state="done", text="готово — прошито, WiFi передан" if okn else
                          "прошито; WiFi не передан — нажмите RESET на плате и «Передать WiFi»")
        else:
            ESPJOB.update(state="done", text="готово — прошито (WiFi не задан)")
        LOG.info("ESP32 %s прошит по USB HA (%s)", module, port)
    except (HAError, espflash.FlashError) as err:
        ESPJOB.update(state="error", text="ошибка: " + getattr(err, "message", str(err)))
    except Exception as err:  # noqa: BLE001
        LOG.exception("Прошивка ESP32 по USB HA")
        ESPJOB.update(state="error", text=f"ошибка: {err}")


@routes.post("/api/esp32/flash")
async def api_esp32_flash(req):
    """Прошить экран/термостат, подключённый по USB к компьютеру с HA; ход - /api/esp32/flash_status."""
    b = await req.json()
    if ESPJOB.get("state") == "run":
        return fail("Уже идёт прошивка")
    if b.get("module") not in ESP_MODULES or not b.get("port"):
        return fail("Не выбрана плата")
    net = b.get("net") or {}
    if net.get("host") is not None:
        s = load_settings(); s["screen_host"] = net.get("host") or ""; save_settings(s)
    ESPJOB.update(state="run", text="начинаю…", pct=0, module=b["module"])
    asyncio.get_running_loop().create_task(_espjob(b["module"], b["port"], net, b.get("backup_id")))
    return ok({})


@routes.post("/api/esp32/provision")
async def api_esp32_provision(req):
    import espflash
    b = await req.json()
    net = b.get("net") or {}
    okn = await asyncio.get_running_loop().run_in_executor(None, espflash.provision, b.get("port", ""), net.get("ssid", ""),
                                                          net.get("password", ""), net.get("host", ""))
    return ok({"ok": okn})


@routes.get("/api/esp32/flash_status")
async def api_esp32_flash_status(_req):
    return ok(ESPJOB)


@routes.post("/api/rp/scan")
async def api_rp_scan(_req):
    import rpflash
    try:
        return ok({"boards": await asyncio.get_running_loop().run_in_executor(None, rpflash.find_boards)})
    except rpflash.FlashError as err:
        return fail(str(err))


@routes.post("/api/rp/flash")
async def api_rp_flash(req):
    """Прошить плату RP2040 в режиме BOOT, подключённую к компьютеру с HA."""
    import rpflash
    b = await req.json()
    try:
        data = await rp_uf2(b.get("module", ""), b.get("backup_id"))
        res = await asyncio.get_running_loop().run_in_executor(None, rpflash.flash_uf2, data, b.get("board") or None)
    except HAError as err:
        return fail(err.message)
    except rpflash.FlashError as err:
        return fail(str(err))
    except Exception as err:  # noqa: BLE001 - ошибки USB
        LOG.exception("Прошивка RP2040 по USB")
        return fail(f"Ошибка USB: {err}")
    LOG.info("RP2040 %s прошит по USB: %s", b.get("module"), res)
    return ok(res)


# ---------------------------------------------------------------- сканер кнопок клапана
KS_KEYS = ("status", "DATA", "K1", "K2", "K3", "high", "low", "odd", "analog", "trace 1", "trace 2")


async def _ks_device(dev: str):
    info = await collect()
    mk = {"water_device": "W", "softener_device": "S"}.get(dev)
    m = (info["maps"].get(mk) or {}) if mk else {}
    ents = {k: m.get(f"text_sensor/Key scan {k}") for k in KS_KEYS}
    ents["display"] = m.get("text_sensor/Display")
    return info, ents


@routes.post("/api/keyscan")
async def api_keyscan_start(req):
    """Запустить запись на плате клапана (действие ESPHome key_scan)."""
    b = await req.json()
    dev = b.get("dev")
    info, ents = await _ks_device(dev)
    if not ents["status"]:
        return fail("Нужна прошивка водоочистки со сканером кнопок (оксидайзер 1.3.0 / умягчитель 1.2.0) — обновите на вкладке «Обновления»")
    ver = await esp_versions()
    role = {"water_device": "water-filter", "softener_device": "water-softener", "ventilation_device": "ventilation"}[dev]
    names = [w.get("device_name") for w in esp_wrappers(ver) if w.get("role") == role and w.get("device_name")]
    try:
        svcs = (await ha.call({"type": "get_services"})).get("esphome", {})
    except HAError as err:
        return fail(err.message)
    cand = [n.replace("-", "_") + "_key_scan" for n in names]
    svc = next((c for c in cand if c in svcs), None)
    if not svc:
        allks = [k for k in svcs if k.endswith("_key_scan")]
        svc = allks[0] if len(allks) == 1 else None
    if not svc:
        return fail("Не нашёл действие key_scan у этой платы в Home Assistant")
    try:
        await ha.call({"type": "call_service", "domain": "esphome", "service": svc,
                       "service_data": {"step": str(b.get("step") or "idle"), "seconds": float(b.get("seconds") or 5)}})
    except HAError as err:
        return fail(err.message)
    return ok({"service": svc})


@routes.get("/api/keyscan")
async def api_keyscan_read(req):
    _info, ents = await _ks_device(req.query.get("dev", ""))
    out = {}
    for k, eid in ents.items():
        if eid:
            try:
                out[k] = (await ha.rest("GET", f"/states/{eid}") or {}).get("state")
            except HAError:
                out[k] = None
    return ok(out)


@routes.post("/api/keyscan/save")
async def api_keyscan_save(req):
    b = await req.json()
    s = load_settings()
    s.setdefault("keyscan", {})[b.get("dev") or "?"] = {"time": b.get("time"), "results": b.get("results")}
    save_settings(s)
    return ok()


@routes.post("/api/esp/wifi")
async def api_esp_wifi(req):
    """Сеть Wi-Fi для контроллеров (secrets.yaml ESPHome). Действует при следующей прошивке."""
    b = await req.json()
    ssid = (b.get("ssid") or "").strip()
    if not ssid:
        return fail("Укажите имя сети")
    try:
        set_secret("wifi_ssid", ssid)
        if b.get("password") is not None and (b.get("password") or not read_secrets().get("wifi_password")):
            set_secret("wifi_password", b.get("password") or "")
    except OSError as err:
        return fail(f"Не удалось записать: {err}")
    return ok({"ssid": ssid})


ROLE_GUESS = (("heating_device", ("termo", "heat", "otop", "boiler", "kotel")),
              ("softener_device", ("soft", "umiag", "umyag")),
              ("water_device", ("water", "fero", "filter", "oks", "oxid", "voda")))


def guess_role(name: str) -> str:
    n = (name or "").lower()
    for role, keys in ROLE_GUESS:
        if any(k in n for k in keys):
            return role
    return ""


@routes.get("/api/esp/discover")
async def api_esp_discover(_req):
    """Контроллеры ESPHome, которые HA видит в сети, но ещё не добавил (например, после переустановки HA)."""
    try:
        flows = await ha.call({"type": "config_entries/flow/progress"}) or []
    except HAError as err:
        return fail(err.message)
    out = []
    for f in flows:
        if f.get("handler") != "esphome":
            continue
        ctx = f.get("context") or {}
        name = (ctx.get("title_placeholders") or {}).get("name") or ctx.get("unique_id") or "ESPHome"
        out.append({"flow_id": f["flow_id"], "name": name, "step": f.get("step_id"), "role": guess_role(name)})
    return ok(out)


@routes.post("/api/esp/connect")
async def api_esp_connect(req):
    """Подключить найденный контроллер: ключ API пробуем из secrets.yaml, иначе - тот, что ввёл пользователь."""
    b = await req.json()
    fid = b.get("flow_id")
    keys = [b["key"].strip()] if b.get("key") else []
    sec = read_secrets()
    keys += [sec[k] for k in ROLE_KEYS.values() if sec.get(k)]
    try:
        step = await ha.rest("GET", f"/config/config_entries/flow/{fid}")
        for _ in range(6):
            t, sid = step.get("type"), step.get("step_id")
            if t == "create_entry":
                return ok({"ok": True})
            if t == "abort":
                return ok({"ok": step.get("reason") == "already_configured", "reason": step.get("reason")})
            if sid in ("encryption_key", "reauth_confirm") or "noise_psk" in json.dumps(step.get("data_schema") or []):
                if not keys:
                    return ok({"ok": False, "need_key": True})
                step = await ha.rest("POST", f"/config/config_entries/flow/{fid}", {"noise_psk": keys.pop(0)})
            else:
                step = await ha.rest("POST", f"/config/config_entries/flow/{fid}", {})
    except HAError as err:
        return fail(err.message)
    return ok({"ok": False, "need_key": True, "reason": step.get("errors")})


TEST_PREFIX = "zz-bn-test-"
_SHORT = {"ventilation": "vent", "esp32s3_n16r8": "s3n16", "heating": "h", "water-filter": "wf", "water-softener": "ws", "esp32dev": "dev",
          "esp32s3_supermini": "s3", "esp32c3_supermini": "c3", "d1_mini": "d1"}


@routes.post("/api/esp/selftest")
async def api_esp_selftest(req):
    """Служебное: файл устройства для проверки сборки на другой плате (без прошивки)."""
    b = await req.json()
    ver = await esp_versions()
    role, board = b.get("role"), b.get("board")
    if not ver or role not in ROLE_KEYS or board not in role_boards(ver, role)[0]:
        return fail("неизвестная роль или плата")
    name = f"{TEST_PREFIX}{_SHORT.get(role, role)}-{_SHORT.get(board, board)}"   # имя в сети - не длиннее 31
    with open(os.path.join(ESP_DIR, name + ".yaml"), "w", encoding="utf-8") as fh:
        fh.write(wrapper_text(role, ver, name, "Тест " + role, board, "http://homeassistant.local:8123/local/rp2040/"))
    return ok({"config": name + ".yaml"})


@routes.post("/api/esp/selftest_cleanup")
async def api_esp_selftest_cleanup(req):
    gone = []
    for f in os.listdir(ESP_DIR):
        if f.startswith((TEST_PREFIX, "zz-boilernaya-test-")) and f.endswith(".yaml"):
            os.remove(os.path.join(ESP_DIR, f))
            gone.append(f)
    return ok(gone)


@routes.post("/api/esp/pins")
async def api_esp_pins(req):
    """Поменять плату и/или выводы в файле устройства (потом интерфейс перепрошивает ESP)."""
    import re
    b = await req.json()
    ver = await esp_versions()
    f = os.path.basename(b.get("file") or "")
    w = next((x for x in esp_wrappers(ver) if x["file"] == f), None)
    if not w:
        return fail("Файл устройства не найден")
    if w["role"] == "ventilation":
        return fail("Вывод реле задаётся в мастере прошивки, источники HA — в настройках вентиляции")
    board = b.get("board") or w["board"]
    if board not in role_boards(ver, w["role"])[0]:
        return fail("Эта плата не подходит для контроллера")
    pins = {}
    for k, v in (b.get("pins") or {}).items():
        v = str(v or "").strip()
        if k not in PIN_KEYS or k in VENT_KEYS or not v:
            continue
        if k in BRINE_TYPE_KEYS or k in BRINE_VAL_KEYS or k == "valve_model":
            if v != "none":
                pins[k] = v
            continue
        v = v.upper()
        if not re.fullmatch(r"GPIO\d{1,2}|D\d|RX|TX", v):
            return fail(f"Вывод «{v}» записан непонятно: нужно, например, GPIO5 (или D5 для D1 mini)")
        pins[k] = v
    if w["role"] == "water-softener":
        if pins.get("brine_inlet") != "ha":
            for x in BRINE_VAL_KEYS:
                pins.pop(x, None)
        own = {"brine_salt": ("brine_salt_p1", "brine_salt_p2"), "brine_flow": ("brine_flow_pin",),
               "brine_inlet": ("brine_inlet_pin",)}
        for k, kk in own.items():   # выводы невыбранных датчиков не храним
            n = len(BRINE_PKG[pins[k]][1]) if k == "brine_salt" and pins.get(k) in BRINE_PKG else (1 if pins.get(k) in ("pulse", "reed") else 0)
            for i, x in enumerate(kk):
                if i >= n:
                    pins.pop(x, None)
        err = check_brine(pins, board)
        if err:
            return fail(err)
    else:
        pins = {k: v for k, v in pins.items() if k not in BRINE_KEYS}
    path = os.path.join(ESP_DIR, f)
    with open(path, encoding="utf-8") as fh:
        old = fh.read()
    shutil.copy2(path, f"{path}.bak-pins")
    rp_url = parse_wrapper(old).get("rp_fw_url")
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(wrapper_text(w["role"], ver, w["device_name"] or ROLE_DEFAULTS[w["role"]][0],
                              w["friendly_name"] or ROLE_DEFAULTS[w["role"]][1], board, rp_url, pins))
    return ok({"file": f, "board": board, "pins": pins})


@routes.post("/api/esp/prepare")
async def api_esp_prepare(req):
    b = await req.json()
    try:
        return ok(await esp_prepare(b.get("role"), b.get("config"), b.get("device_name"),
                                    b.get("friendly_name"), b.get("wifi"), b.get("board"), b.get("valve_model"),
                                    b.get("ventilation"), b.get("device_id")))
    except HAError as err:
        return fail(err.message)
    except OSError as err:
        return fail(f"Не удалось записать файлы: {err}")


@routes.post("/api/esp/adopt")
async def api_esp_adopt(req):
    b = await req.json()
    try:
        return ok(await esp_adopt(b["device_name"], b["api_key"]))
    except (HAError, KeyError) as err:
        return fail(getattr(err, "message", str(err)))


@routes.post("/api/alice_preview")
async def api_alice_preview(req):
    body = await req.json()
    try:
        return ok(await ha.call({"type": "boilernaya/alice_preview", "intent": body.get("intent", ""),
                                 "template": body.get("template", "")}))
    except HAError as err:
        return fail(err.message)


SET_SERVICES = {"number": ("set_value", "value"), "select": ("select_option", "option"),
                "time": ("set_value", "time"), "text": ("set_value", "value")}


@routes.post("/api/set")
async def api_set(req):
    """Изменить настройку контроллера (только сущности наших устройств)."""
    body = await req.json()
    eid, value = body.get("entity_id", ""), body.get("value")
    info = await collect()
    allowed = {e for m in info["maps"].values() for e in m.values()}
    if eid not in allowed:
        return fail("Эта сущность не относится к устройствам Бойлерной")
    dom = eid.split(".")[0]
    try:
        if dom in ("switch", "input_boolean"):
            await ha.call({"type": "call_service", "domain": dom, "service": "turn_on" if value else "turn_off",
                           "target": {"entity_id": eid}})
        elif dom == "button":
            await ha.call({"type": "call_service", "domain": "button", "service": "press",
                           "target": {"entity_id": eid}})
        elif dom in SET_SERVICES:
            svc, field = SET_SERVICES[dom]
            if dom == "time" and value and len(str(value)) == 5:
                value = f"{value}:00"
            await ha.call({"type": "call_service", "domain": dom, "service": svc,
                           "target": {"entity_id": eid}, "service_data": {field: value}})
        else:
            return fail("Эту сущность нельзя менять")
    except HAError as err:
        return fail(err.message)
    return ok()


async def refresh_ha_updates():
    info = await collect()
    for eid in info["updates"]:
        try:
            await ha.call({"type": "call_service", "domain": "homeassistant", "service": "update_entity",
                           "target": {"entity_id": eid}}, timeout=60)
        except HAError:
            pass


async def ota_code():
    try:
        return await asyncio.to_thread(_ota.code)
    except (OSError, ValueError) as err:
        LOG.warning("Ключ OTA недоступен (%s)", type(err).__name__)
        return None


@routes.post("/api/ota/source")
async def api_ota_source(req):
    if any(not job.task.done() for job in _component_jobs.values()):
        return fail("Дождитесь завершения установки")
    _chan_cache.update(t=0, data=None)
    _versions_cache.update(t=0, data=None)
    _changelog_cache.update(t=0, data=None)
    code = await ota_code()
    if not code:
        return fail("Проверьте доступ к ключу в .storage/boilernaya-ota")
    try:
        await asyncio.to_thread(_ota.snapshot, fresh=True, channel=update_channel())
        await channels_state(force=True)
        release = (_chan_cache["data"] or {}).get(update_channel()) or {}
        if not release.get("app"):
            raise ValueError("Нет описания выпуска")
        return ok({"code": code, "ready": True, "message":
                   f"Подпись проверена. Доступна «Бойлерная» {release['app']}. Выберите компоненты для установки."})
    except Exception as err:
        message = ota_error(err)
    return ok({"code": code, "message": message, "ready": False})


@routes.post("/api/check_updates")
async def api_check_updates(_req):
    if not await sync_channel_to_integration():
        return fail("Не удалось передать канал обновлений в Home Assistant")
    if private_channel():
        try:
            await asyncio.to_thread(_ota.snapshot, fresh=True, channel=update_channel())
        except Exception as err:
            _chan_cache.update(t=0, data=None)
            return fail(ota_error(err))
    _SHA_CACHE.pop(channel_branch(), None)
    await refresh_ha_updates()
    await esp_versions(force=True)
    await changelog(force=True)
    try:
        await channels_state(force=True)
    except Exception:  # noqa: BLE001
        pass
    if private_channel():
        return ok(await app_info())
    try:
        await supervisor("POST", "/store/reload")
        await asyncio.sleep(2)      # магазин перечитывается не мгновенно - иначе новую версию видно только со второго раза
    except Exception as err:  # noqa: BLE001
        LOG.debug("store reload: %s", err)
    return ok(await app_info())


_chan_cache: dict = {"t": 0, "data": None}


async def channels_state(force: bool = False) -> dict:
    import time as _t
    ch = update_channel()
    if force or not _chan_cache["data"] or _chan_cache.get("ch") != ch or _t.time() - _chan_cache["t"] > 3600:
        data = {"stable": {}, "beta": {}, "developer": {}}
        data[ch] = await channel_info(ch)
        if update_channel() == ch:
            _chan_cache.update(t=_t.time(), data=data, ch=ch)
    return _chan_cache["data"]


def _extract_beta(blob: bytes, release_id: str | None = None) -> str:
    """Распаковать boilernaya/app из архива ветки beta в /data/beta/app; вернуть версию."""
    import io
    import re as _re
    import tarfile
    tmp = os.path.join(BETA_DIR, "app.new")
    shutil.rmtree(tmp, ignore_errors=True)
    os.makedirs(tmp, exist_ok=True)
    ver = None
    with tarfile.open(fileobj=io.BytesIO(blob), mode="r:gz") as tf:
        for m in tf.getmembers():
            parts = m.name.split("/", 1)
            if len(parts) < 2:
                continue
            rel = parts[1]
            if rel == "boilernaya/config.yaml":
                mm = _re.search(r'(?m)^version:\s*"?([0-9][0-9.]*)"?', tf.extractfile(m).read().decode("utf-8", "replace"))
                ver = mm.group(1) if mm else None
                continue
            if not rel.startswith("boilernaya/app/"):
                continue
            name = rel[len("boilernaya/app/"):].rstrip("/")
            if not name and m.isdir():
                continue
            if any(part in ("", ".", "..") for part in name.split("/")) or "\\" in name:
                raise ValueError("Недопустимый путь в архиве")
            dst = os.path.join(tmp, name)
            if m.isdir():
                os.makedirs(dst, exist_ok=True)
            elif m.isfile():
                os.makedirs(os.path.dirname(dst), exist_ok=True)
                with tf.extractfile(m) as src, open(dst, "wb") as out:
                    shutil.copyfileobj(src, out)
    if not os.path.exists(os.path.join(tmp, "server.py")) or not ver:
        raise ValueError("в ветке beta нет приложения")
    if release_id:
        for folder, _, names in os.walk(tmp):
            for name in names:
                if name.endswith(".py"):
                    path = os.path.join(folder, name)
                    with open(path, "rb") as source:
                        compile(source.read(), path, "exec")
        with open(os.path.join(tmp, ".ota-pending"), "x", encoding="ascii") as fh:
            json.dump([release_id, ver], fh)
    dst = os.path.join(BETA_DIR, "app")
    shutil.rmtree(dst + ".old", ignore_errors=True)
    if os.path.exists(dst):
        os.replace(dst, dst + ".old")
    try:
        os.replace(tmp, dst)
    except OSError:
        if os.path.isdir(dst + ".old"):
            os.replace(dst + ".old", dst)
        raise
    if not release_id:
        shutil.rmtree(dst + ".old", ignore_errors=True)
    with open(os.path.join(BETA_DIR, "version"), "w", encoding="utf-8") as fh:
        fh.write(ver)
    open(os.path.join(BETA_DIR, "enabled"), "w").close()
    for marker in ("rollback", "rollback_store_version"):
        try:
            os.remove(os.path.join(BETA_DIR, marker))
        except OSError:
            pass
    try:
        os.remove(os.path.join(BETA_DIR, "failed"))
    except OSError:
        pass
    return ver


async def download_channel_archive(ch: str, report, expected=None) -> tuple[str | None, bytes]:
    stage = "Скачиваю архив выбранного канала"
    report(stage)
    if private_channel(ch):
        report("Проверяю подписанный комплект в Центре OTA")
        rid, data = await asyncio.to_thread(_ota.snapshot, fresh=True, channel=ch)
        if ch != update_channel() or (expected and rid != expected):
            raise ValueError("Выпуск изменился. Обновите список версий и выберите пакет заново.")
        return rid, data
    if expected:
        raise ValueError("Источник изменился. Повторите проверку обновлений.")
    url = f"https://codeload.github.com/{GH_REPO}/tar.gz/refs/heads/{channel_branch(ch)}"
    async with ha.session.get(url, timeout=aiohttp.ClientTimeout(total=120)) as response:
        response.raise_for_status()
        size = response.content_length if not response.headers.get("Content-Encoding") else None
        chunks = []
        downloaded = 0
        async for chunk in response.content.iter_chunked(256 * 1024):
            chunks.append(chunk)
            downloaded += len(chunk)
            if size:
                report(stage, min(100, downloaded * 100 // size))
    return None, b"".join(chunks)


async def install_beta(ch: str, report, expected=None) -> str:
    rid, blob = await download_channel_archive(ch, report, expected)
    report("Распаковываю и устанавливаю приложение")
    try:
        ver = await asyncio.to_thread(_extract_beta, blob, rid)
    except Exception:
        if rid:
            with suppress(Exception):
                await asyncio.to_thread(_ota.report, rid, "failed")
        raise
    with open(os.path.join(BETA_DIR, "channel"), "w", encoding="utf-8") as fh:
        fh.write(ch)
    return ver


async def restart_self(delay: float = 1.5) -> None:
    await asyncio.sleep(delay)
    try:
        await supervisor("POST", "/addons/self/restart")
    except Exception as err:  # noqa: BLE001
        LOG.warning("Перезапуск приложения: %s", err)


async def refresh_ha_channel() -> bool:
    if not await sync_channel_to_integration():
        return False
    try:
        await refresh_ha_updates()
        return True
    except Exception as err:  # noqa: BLE001
        LOG.debug("refresh channel in HA: %s", err)
        return False


@routes.post("/api/channel")
async def api_channel(req):
    """Сохранить выбор и проверить версии выбранного канала."""
    b = await req.json()
    ch = b.get("channel")
    if ch not in (None, "stable", "beta", "developer"):
        return fail("Неизвестный канал")
    if ch is not None and any(not job.task.done() for job in _component_jobs.values()):
        return fail("Дождитесь завершения установки прошивки")
    if ch is not None:
        if _select_lock.locked():
            return fail("Выбор канала уже меняется", 409)
        async with _select_lock:
            try:
                await asyncio.to_thread(_ota.select, ch)
            except Exception as err:
                return fail(ota_error(err))
            s = load_settings()
            s["channel"] = ch
            save_settings(s)
            for cache in (_chan_cache, _versions_cache, _changelog_cache):
                cache.update(t=0, data=None)
    s = load_settings()
    if "notify_updates" in b:
        s["notify_updates"] = bool(b["notify_updates"])
    if "notify_beta" in b:
        s["notify_beta"] = bool(b["notify_beta"])
    if "notify_updates" in b or "notify_beta" in b:
        save_settings(s)
    if ch is None:
        return ok({"restart": False, "channel": update_channel()})

    info = await channel_info(ch)
    if ch != update_channel():
        return fail("Канал изменён в другом окне", 409)
    _chan_cache.update(ch=ch, t=0, data={"stable": {}, "beta": {}, "developer": {}, ch: info})
    ready = False
    release_notes = {}
    if info.get("app"):
        esphome, release_notes, ha_ready = await asyncio.gather(
            esp_versions(force=True), changelog(force=True), refresh_ha_channel()
        )
        ready = bool(info["integration"] and esphome and ha_ready)
    else:
        await sync_channel_to_integration()
    if ch != update_channel():
        return fail("Канал изменён в другом окне", 409)
    return ok({"restart": False, "channel": ch, "app": await app_info(),
               "message": info.get("message"), "ready": ready, "changelog": release_notes})



async def _beta_outdated_check() -> None:
    """Бета уступает версии магазина; явный откат приложения не отменяется этой проверкой."""
    await asyncio.sleep(5)
    if private_channel() or os.path.exists(os.path.join(BETA_DIR, "rollback")):
        return
    try:
        info = await app_info() or {}
        beta, store = info.get("beta_version"), info.get("version")
        if beta and store and _vt(store) >= _vt(beta):
            LOG.info("Версия из магазина %s не старее беты %s - переключаюсь на неё", store, beta)
            try:
                os.remove(os.path.join(BETA_DIR, "enabled"))
            except OSError:
                pass
            await restart_self(0)
    except Exception:  # noqa: BLE001
        LOG.exception("Проверка беты")


_panel_notification_lock = asyncio.Lock()


async def notify_panel_updates(plan: dict) -> None:
    async with _panel_notification_lock:
        try:
            st = load_settings()
            if st.get("notify_updates", True) is False:
                return
            versions = {name: panel["revision"] for name, panel in plan.items() if panel.get("update") or panel.get("new")}
            last = st.get("panel_notification", {})
            new = [name for name, version in versions.items() if last.get(name) != version]
            if new:
                labels = ", ".join(plan[name]["title"] for name in new)
                await ha.call({"type": "call_service", "domain": "persistent_notification", "service": "create",
                               "service_data": {"notification_id": "boilernaya_panel_updates", "title": "Бойлерная · панели",
                                                "message": f"Доступны панели: {labels}. Откройте «Бойлерная» → «Панели»."}})
                st = load_settings()
                st["panel_notification"] = {**last, **versions}
                st["panel_notification_active"] = True
                save_settings(st)
            elif not versions and st.get("panel_notification_active"):
                await ha.call({"type": "call_service", "domain": "persistent_notification", "service": "dismiss",
                               "service_data": {"notification_id": "boilernaya_panel_updates"}})
                st = load_settings()
                st["panel_notification_active"] = False
                save_settings(st)
        except (HAError, OSError, TimeoutError, ConnectionError):
            LOG.debug("Уведомление о панелях", exc_info=True)


async def notify_updates_loop() -> None:
    """Раз в 6 часов: есть ли новые версии в стабильном и бета-канале - уведомление (один раз на версию)."""
    await asyncio.sleep(20)
    try:
        await channels_state(force=True)
    except Exception:  # noqa: BLE001
        pass
    await asyncio.sleep(280)
    n = 0
    while True:
        # раз в час: перечитать магазин приложений (Supervisor сам делает это редко - новую версию
        # приложения не видно часами) и проверить прошивки (manifest.txt) у сущностей обновлений
        try:
            if not private_channel():
                await supervisor("POST", "/store/reload")
        except Exception as err:  # noqa: BLE001
            LOG.debug("store reload: %s", err)
        info = None
        try:
            info = await collect()
            for eid in info.get("updates", []):
                try:
                    await ha.call({"type": "call_service", "domain": "homeassistant", "service": "update_entity",
                                   "target": {"entity_id": eid}}, timeout=60)
                except HAError:
                    pass
        except Exception:  # noqa: BLE001
            LOG.debug("update_entity", exc_info=True)
        try:
            if info and info.get("entry"):
                dashboards = await ha.call({"type": "lovelace/dashboards/list"})
                if await ensure_home_dashboard(info, dashboards):
                    dashboards = await ha.call({"type": "lovelace/dashboards/list"})
                await notify_panel_updates(await dashboards_plan(info, dashboards))
        except (HAError, OSError, ConnectionError, TimeoutError):
            LOG.debug("Проверка панелей", exc_info=True)
        if n % 6 == 0:
            try:
                await check_and_notify_updates()
            except Exception:  # noqa: BLE001
                LOG.exception("Проверка новых версий")
        n += 1
        await asyncio.sleep(3600)


def _vt(v: str | None) -> tuple:
    try:
        return tuple(int(x) for x in str(v).split("."))
    except ValueError:
        return ()


async def check_and_notify_updates() -> None:
    s = load_settings()
    if s.get("notify_updates", True) is False:
        return
    chans = await channels_state(force=True)
    info = await app_info() or {}
    cur_app = info.get("beta_version") if RUNNING_BETA else info.get("version")
    esp = {}
    try:
        esp = (await collect()).get("esp") or {}
    except Exception:  # noqa: BLE001
        pass
    role_of = DEVICE_ROLE
    names = {"ventilation": "вентиляция", "heating": "отопление", "water-filter": "оксидайзер", "water-softener": "умягчитель",
             "tpp06": "панель TPP06"}
    cur_fw = {}
    for k, d in esp.items():
        m = re.match(r"^([0-9][0-9.]*) \(ESPHome", str((d or {}).get("sw") or ""))
        if role_of.get(k) and m:
            cur_fw[role_of[k]] = m.group(1)
    sent = s.setdefault("notified_versions", {})
    lines = []
    sources = ((update_channel(), "Центр OTA"),)
    for ch, title in sources:
        c = (chans or {}).get(ch) or {}
        if c.get("app") and _vt(c["app"]) > _vt(cur_app) and sent.get(f"app-{ch}") != c["app"]:
            lines.append(f"приложение {c['app']} ({title})")
            sent[f"app-{ch}"] = c["app"]
        for role, v in (c.get("fw") or {}).items():
            if role in cur_fw and v and _vt(v) > _vt(cur_fw[role]) and sent.get(f"{role}-{ch}") != v:
                lines.append(f"прошивка: {names[role]} {v} ({title})")
                sent[f"{role}-{ch}"] = v
    if not lines:
        return
    save_settings({**load_settings(), "notified_versions": sent})
    msg = "Доступны новые версии: " + "; ".join(lines) + ". Обновить можно в приложении «Бойлерная» → «Обновления»."
    try:
        await ha.call({"type": "boilernaya/notify", "key": "app_update", "vals": {"message": msg}})
    except Exception:  # noqa: BLE001
        await ha.call({"type": "call_service", "domain": "persistent_notification", "service": "create",
                       "service_data": {"title": "⬆️ Бойлерная: новые версии", "message": msg}})


@routes.get("/api/channels")
async def api_channels(req):
    return ok(await channels_state(force=req.query.get("force") == "1"))


@routes.get("/api/water_meters")
async def api_water_meters(_req):
    """Счётчики воды из HA для расчёта медленной промывки (литров в единице измерения)."""
    mul = {"m³": 1000, "m3": 1000, "L": 1, "l": 1, "gal": 3.785, "ft³": 28.317, "CCF": 2831.7}
    out = []
    for st in await ha.call({"type": "get_states"}):
        eid, a = st["entity_id"], st.get("attributes") or {}
        u = a.get("unit_of_measurement")
        if not eid.startswith("sensor.") or u not in mul or a.get("state_class") not in ("total", "total_increasing"):
            continue
        out.append({"entity_id": eid, "name": a.get("friendly_name") or eid, "unit": u, "mul": mul[u], "state": st.get("state")})
    out.sort(key=lambda x: x["name"])
    return ok(out)


@routes.post("/api/app/apply-channel")
async def api_apply_channel(req):
    body = await req.json() if req.can_read_body else {}
    background = body.get("background", False)
    channel = update_channel()
    expected = body.get("ota_id")
    if private_channel(channel) and not expected:
        return fail("Заново проверьте версии в Центре OTA")

    async def install(report):
        ver = await install_beta(channel, report, expected)
        open(os.path.join(BETA_DIR, "rollback"), "w").close()
        info = await app_info() or {}
        with open(os.path.join(BETA_DIR, "rollback_store_version"), "w", encoding="utf-8") as fh:
            fh.write(info.get("version") or "")
        asyncio.create_task(restart_self(4 if background else 1.5))
        return {"version": ver, "restart": True}

    return await start_channel_install(install, background)


@routes.post("/api/integration/apply-channel")
async def api_integration_channel(req):
    import tarfile
    import tempfile

    body = await req.json() if req.can_read_body else {}
    background = body.get("background", False)
    channel = update_channel()
    expected = body.get("ota_id")
    if private_channel(channel) and not expected:
        return fail("Заново проверьте версии в Центре OTA")

    async def install(report):
        _, blob = await download_channel_archive(channel, report, expected)
        report("Проверяю и устанавливаю компонент")

        def replace_integration():
            with tempfile.TemporaryDirectory() as tmp:
                with tarfile.open(fileobj=io.BytesIO(blob), mode="r:gz") as tf:
                    for m in tf:
                        rel = m.name.split("/", 1)[-1]
                        prefix = "custom_components/boilernaya/"
                        if not rel.startswith(prefix) or not m.isfile():
                            continue
                        rel = rel[len(prefix):]
                        if not rel or any(p in ("", ".", "..") for p in rel.split("/")):
                            raise ValueError("Некорректный путь интеграции")
                        dst = os.path.join(tmp, rel)
                        os.makedirs(os.path.dirname(dst), exist_ok=True)
                        with tf.extractfile(m) as src, open(dst, "wb") as out:
                            shutil.copyfileobj(src, out)
                if not os.path.isfile(os.path.join(tmp, "manifest.json")):
                    raise ValueError("В канале нет интеграции")
                _replace_integration(tmp)

        await asyncio.get_running_loop().run_in_executor(None, replace_integration)
        settings = load_settings()
        settings["restart_needed"] = True
        save_settings(settings)
        return {"version": manifest_version(INTEG_DST)}

    return await start_channel_install(install, background)


@routes.post("/api/app")
async def api_app(req):
    body = await req.json()
    info = await app_info()
    if not info:
        return fail("Нет доступа к Supervisor")
    try:
        if "auto_update" in body:
            await supervisor("POST", "/addons/self/options", {"auto_update": bool(body["auto_update"])})
        if body.get("update"):
            # Supervisor не даёт приложению обновить само себя - просим HA (сущность обновления приложения)
            eid = await app_update_entity(info["slug"])
            if eid:
                t = asyncio.get_running_loop().create_task(
                    ha.call({"type": "call_service", "domain": "update", "service": "install", "target": {"entity_id": eid}}, timeout=600))
                t.add_done_callback(lambda x: x.cancelled() or x.exception())
            else:
                return fail("Не нашёл обновление приложения в Home Assistant — обновите его в Настройки → Приложения")
    except HAError as err:
        return fail(err.message)
    return ok(await app_info())


async def app_update_entity(slug: str) -> str | None:
    """Сущность update.* этого приложения (интеграция Supervisor)."""
    try:
        ents = await ha.call({"type": "config/entity_registry/list"})
    except HAError:
        return None
    for e in ents:
        if e.get("platform") == "hassio" and str(e.get("entity_id", "")).startswith("update.") and slug in str(e.get("unique_id", "")):
            return e["entity_id"]
    return None


@dataclass
class ComponentJob:
    task: asyncio.Task
    progress: dict
    entity_id: str | None = None


_component_jobs: dict[str, ComponentJob] = {}


def start_component_job(operation, entity_id: str | None = None):
    progress = {"stage": "Запускаю установку", "percent": None}

    def report(stage, percent=None):
        progress.update(stage=stage, percent=percent)

    for job_id in list(_component_jobs)[:-20]:
        if _component_jobs[job_id].task.done():
            del _component_jobs[job_id]
    job_id = uuid.uuid4().hex
    task = asyncio.create_task(operation(report))
    _component_jobs[job_id] = ComponentJob(task, progress, entity_id)
    task.add_done_callback(lambda t: t.cancelled() or t.exception())
    return job_id, task


async def start_channel_install(install, background):
    if any(not job.task.done() for job in _component_jobs.values()):
        return fail("Дождитесь завершения текущего обновления")
    job_id, task = start_component_job(install)
    if background:
        return ok({"job": job_id})
    try:
        return ok(await task)
    except Exception as err:
        return fail(str(err))


@routes.get("/api/component-job/{job}")
async def api_component_job(req):
    job = _component_jobs.get(req.match_info["job"])
    if job is None:
        return fail("Задача не найдена", 404)
    task = job.task
    if task.cancelled():
        return ok({"state": "error", "error": "Установка отменена"})
    if task.done():
        err = task.exception()
        if err:
            return ok({"state": "error", "error": str(err)})
        return ok({"state": "done", "result": task.result()})
    progress = dict(job.progress)
    if job.entity_id:
        with suppress(HAError, TimeoutError, aiohttp.ClientError):
            entity = await asyncio.wait_for(ha.rest("GET", f"/states/{job.entity_id}"), timeout=3)
            attrs = (entity or {}).get("attributes", {})
            progress["percent"] = attrs.get("update_percentage")
            if attrs.get("in_progress"):
                progress["stage"] = "Устанавливаю прошивку"
    return ok({"state": "running", **progress})


@routes.post("/api/press")
async def api_press(req):
    body = await req.json()
    eid = body.get("entity_id", "")
    dom = eid.split(".")[0]
    if dom not in ("button", "update"):
        return fail("нельзя")
    svc = "press" if dom == "button" else "install"
    msg = {"type": "call_service", "domain": dom, "service": svc, "target": {"entity_id": eid}}
    if dom == "update":
        # update.install ждёт завершения прошивки, поэтому запускаем его отдельной задачей.
        async def install(report):
            path = f"/states/{eid}"
            before = await ha.rest("GET", path)
            target = (before.get("attributes") or {}).get("latest_version")
            if not target or before.get("state") in ("unknown", "unavailable"):
                raise ValueError("Home Assistant не сообщил доступную версию прошивки")
            await ha.call(msg, timeout=7200)
            report(f"Ожидаю подтверждения версии {target} от контроллера")
            clock = asyncio.get_running_loop().time
            deadline = clock() + 7200
            last_active = clock()
            while clock() < deadline:
                try:
                    state = await asyncio.wait_for(ha.rest("GET", path), timeout=10)
                except (HAError, TimeoutError, aiohttp.ClientError):
                    state = {}
                attrs = state.get("attributes") or {}
                online = state.get("state") in ("on", "off")
                if online and attrs.get("installed_version") == target:
                    return {"version": target}
                if online and attrs.get("in_progress"):
                    last_active = clock()
                elif clock() - last_active >= 180:
                    break
                await asyncio.sleep(3)
            raise ValueError(f"Контроллер не подтвердил установку версии {target}")

        job_id, task = start_component_job(install, entity_id=eid)
        await asyncio.sleep(3)
        if task.done() and not task.cancelled() and task.exception():
            return fail(str(task.exception()))
        return ok({"job": job_id})
    try:
        await ha.call(msg, timeout=30)
    except HAError as err:
        return fail(err.message)
    return ok()


# ---------- карточки водоочистки (custom:boilernaya-valve-card) ----------
CARDS_DIR = "/homeassistant/www/boilernaya"
CARDS_JS = "boilernaya-cards.js"
CARD_STYLES = ("ring", "tile", "thermostat")


def cards_version() -> str:
    import hashlib
    with open(os.path.join(HERE, "www", CARDS_JS), "rb") as fh:
        return hashlib.md5(fh.read()).hexdigest()[:8]


def cards_style() -> str:
    try:
        with open(os.path.join(CARDS_DIR, "cards.json"), encoding="utf-8") as fh:
            st = json.load(fh).get("style")
        return "thermostat" if st == "list" else st if st in CARD_STYLES else "ring"
    except (OSError, ValueError):
        return "ring"


def _cards_file() -> dict:
    try:
        with open(os.path.join(CARDS_DIR, "cards.json"), encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return {}


def _write_cards_file(data: dict) -> None:
    os.makedirs(CARDS_DIR, exist_ok=True)
    with open(os.path.join(CARDS_DIR, "cards.json"), "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False)


def set_cards_style(style: str) -> None:
    d = _cards_file()
    d["style"] = style
    _write_cards_file(d)


VALVE_KEYS = {
    "oxidizer": ("W", "Обезжелезивание", {
        "resource": ("W", "sensor/Oxidizer resource"), "capacity": ("W", "sensor/Oxidizer capacity"),
        "days": ("W", "sensor/Oxidizer days to regeneration"), "next": ("W", "text_sensor/Oxidizer next regeneration"),
        "flow": ("W", "sensor/Flow rate"), "used24": ("W", "sensor/Oxidizer used 24h"),
        "regenerating": ("W", "binary_sensor/Regenerating"), "stage": ("W", "text_sensor/Regeneration stage"),
        "stage_left": ("W", "sensor/Stage remaining"), "regen_progress": ("W", "sensor/Oxidizer regeneration progress"),
        "regen_left": ("W", "sensor/Oxidizer regeneration left"), "link": ("W", "binary_sensor/Valve link"),
        "bb_in": ("W", "sensor/BB20 in resource"), "bb_in_days": ("W", "sensor/BB20 in days left"),
        "bb_out": ("W", "sensor/BB20 out resource"), "bb_out_days": ("W", "sensor/BB20 out days left")}),
    "softener": ("S", "Умягчитель", {
        "resource": ("W", "sensor/Softener resource"), "capacity": ("W", "sensor/Softener capacity"),
        "days": ("W", "sensor/Softener days to regeneration"), "next": ("W", "text_sensor/Softener next regeneration"),
        "flow": ("S", "sensor/Flow rate"), "used24": ("W", "sensor/Softener used 24h"),
        "regenerating": ("S", "binary_sensor/Regenerating"), "stage": ("S", "text_sensor/Regeneration stage"),
        "stage_left": ("S", "sensor/Stage remaining"), "regen_progress": ("W", "sensor/Softener regeneration progress"),
        "regen_left": ("W", "sensor/Softener regeneration left"), "link": ("S", "binary_sensor/Valve link"),
        "salt": ("W", "sensor/Salt level"), "salt_kg": ("W", "sensor/Salt in tank"), "salt_enough": ("W", "sensor/Salt enough for")}),
}


def sync_cards_entities(maps: dict) -> None:
    """Записать в cards.json, какие сущности показывать карточкам (чтобы их можно было добавить без кода)."""
    ents = {}
    if load_settings().get("water_scheme") == "salt":   # один клапан с солью - это «умягчитель» на основной плате
        w = maps.get("W") or {}
        if w.get("sensor/Remaining volume"):
            opt = dict(VALVE_KEYS["oxidizer"][2])
            opt.update({k: v for k, v in VALVE_KEYS["softener"][2].items() if k.startswith("salt")})
            ents["softener"] = {"title": "Умягчитель", "entity": w["sensor/Remaining volume"],
                                "optional": {k: w[key] for k, (_m, key) in opt.items() if w.get(key)}}
    for kind, (mk, title, opt) in (() if ents else VALVE_KEYS.items()):
        main = (maps.get(mk) or {}).get("sensor/Remaining volume")
        if not main:
            continue
        ents[kind] = {"title": title, "entity": main,
                      "optional": {k: maps[m][key] for k, (m, key) in opt.items() if (maps.get(m) or {}).get(key)}}
    d = _cards_file()
    if d.get("entities") != ents:
        d["entities"] = ents
        d.setdefault("style", "ring")
        try:
            _write_cards_file(d)
        except OSError:
            LOG.warning("Не удалось записать cards.json")


async def install_cards() -> str:
    """Скопировать JS карточек в /config/www/boilernaya и зарегистрировать как ресурс панелей."""
    ver = cards_version()
    os.makedirs(CARDS_DIR, exist_ok=True)
    shutil.copy2(os.path.join(HERE, "www", CARDS_JS), os.path.join(CARDS_DIR, CARDS_JS))
    if not os.path.exists(os.path.join(CARDS_DIR, "cards.json")):
        set_cards_style("ring")
    url = f"/local/boilernaya/{CARDS_JS}?v={ver}"
    try:
        res = await ha.call({"type": "lovelace/resources"})
        mine = [r for r in res if f"/boilernaya/{CARDS_JS}" in r.get("url", "")]
        if not mine:
            await ha.call({"type": "lovelace/resources/create", "res_type": "module", "url": url})
        elif mine[0]["url"] != url:
            await ha.call({"type": "lovelace/resources/update", "resource_id": mine[0]["id"],
                           "res_type": "module", "url": url})
    except HAError as err:
        LOG.warning("Не удалось зарегистрировать карточки: %s", err.message)
    return url


PANEL_JS = "boilernaya-panel.js"


HOME_JS = "boilernaya-home.js"


async def _install_resource(url: str, prefix: str) -> None:
    resources = await ha.call({"type": "lovelace/resources"})
    registered = next((r for r in resources if r.get("url", "").startswith(prefix)), None)
    if not registered:
        await ha.call({"type": "lovelace/resources/create", "res_type": "module", "url": url})
    elif registered["url"] != url:
        await ha.call({"type": "lovelace/resources/update", "resource_id": registered["id"],
                       "res_type": "module", "url": url})


DOM_DIR = os.path.join(HERE, "dom")
DOM_KEY = "boilernaya_dom"
LI9_IMAGES = ("li9-pearl.png", "li9-satin.png", "li9-gloss.png", "li9-cabin.png",
              "li9-battery.png", "li9-wheel.jpg", *(f"li9-look-{i}.webp" for i in range(9)))
DOM_PUBLIC = ("BOILERNAYA-NOTICE.txt", "haws.js", "HAWS-LICENSE.md", "inter.woff2", "INTER-LICENSE.txt", "THIRD-PARTY.txt",
              "mark.svg", "icon-192.png", "icon-512.png", "manifest.webmanifest", "connect.js",
              "worker.js", "index.html")


def _dom_file(name: str) -> bytes:
    with open(os.path.join(DOM_DIR, name), "rb") as fh:
        return fh.read()


def _li9_urls(*, embedded=False) -> dict[str, str]:
    # The Lovelace document URL points at a dashboard, not the resource directory.
    prefix = "/local/boilernaya/dom/li9/" if embedded else "li9/"
    return {name: prefix + name + "?v=" + hashlib.sha256(_dom_file("li9/assets/" + name)).hexdigest()[:16]
            for name in LI9_IMAGES}


def _deploy_li9_assets() -> None:
    # A dashboard can be installed without the standalone app or its index.html.
    folder = os.path.join(CARDS_DIR, "dom")
    os.makedirs(os.path.join(folder, "li9"), exist_ok=True)

    def publish(source, target):
        src = os.path.join(DOM_DIR, source)
        dest = os.path.join(folder, target)
        if not os.path.isfile(dest) or not filecmp.cmp(src, dest, shallow=False):
            shutil.copyfile(src, dest + ".tmp")
            os.replace(dest + ".tmp", dest)

    for name in LI9_IMAGES:
        publish("li9/assets/" + name, "li9/" + name)
    for name in ("inter.woff2", "INTER-LICENSE.txt"):
        publish(name, name)


def dom_bundle(*, embedded=False, linked=False, android=False) -> bytes:
    # One UI, two entry points. The phone build contains no dashboard adapter.
    with open(os.path.join(HERE, "static", "appearance.js"), "rb") as fh:
        source = [b"(() => {", fh.read()]
    with open(os.path.join(HERE, "static", "hydraulics.js"), "rb") as fh:
        source.append(fh.read())
    css = _dom_file("house.css")
    css += b"\n" + _dom_file("android-plant.css")
    source.append(b"const STYLE = " + json.dumps(css.decode()).encode() + b";")
    source.append(_dom_file("android-plant.js"))
    # Reuse the shipped heating/water views in a private scope, without registering HA cards.
    with open(os.path.join(HERE, "integration", "www", "boilernaya-panel.js"), "rb") as fh:
        views, registration, _ = fh.read().partition(b'if (!customElements.get("boilernaya-panel"))')
    if not registration:
        raise ValueError("Missing panel registration boundary")
    source.extend([b"(() => {", views.replace(b"import.meta.url", b"location.href"),
                   _dom_file("mobile-panel.js"), b"})();"])
    source.extend(_dom_file(name) for name in ("art.js", "family.js", "equipment.js", "vacuum-maps.js", "vacuum.js", "systems.js", "devices.js", "service.js", "app.js"))
    if android:
        source.append(_dom_file("android-widgets.js"))
    images = {} if android else _li9_urls(embedded=embedded)
    source.append(b"const LI9_IMAGES = " + json.dumps(images).encode() + b";")
    source.append(b"const LI9_STYLE = " + json.dumps(_dom_file("li9/card.css").decode(), ensure_ascii=False).encode() + b";")
    source.extend((_dom_file("li9/vehicle.js"), _dom_file("li9/card.js")))
    if embedded:
        source.append(b"const standaloneInstalled = " + (b"true;" if linked else b"false;"))
        with open(os.path.join(HERE, "www", HOME_JS), "rb") as fh:
            source.append(fh.read())
    source.append(b"})();")
    return b"\n".join(source)


ANDROID_APK = os.path.join(HERE, "android", "moy-dom.apk")
ANDROID_VERSION = "0.6.36"
ANDROID_SHA256 = "3edaf8845774de0103d405ada741231e5b44e755a568ca3ee520139f51229837"


@routes.get("/api/android/apk")
async def android_download(_req):
    """Serve the bundled, verified APK through HA ingress even before Connect setup."""
    if not os.path.isfile(ANDROID_APK):
        raise web.HTTPNotFound()
    with open(ANDROID_APK, "rb") as stream:
        package = stream.read()
    if hashlib.sha256(package).hexdigest() != ANDROID_SHA256:
        raise web.HTTPServiceUnavailable(text="Контрольная сумма APK не совпадает. Обновите Бойлерную.")
    return web.Response(body=package, content_type="application/vnd.android.package-archive", headers={
        "Content-Disposition": f'attachment; filename="moy-dom-{ANDROID_VERSION}.apk"',
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
    })


def dom_status() -> dict:
    folder = os.path.join(CARDS_DIR, "dom")
    android = None
    if os.path.isfile(ANDROID_APK):
        android = {"version": ANDROID_VERSION, "sha256": ANDROID_SHA256}
    # Older installs predate the bundled notice. Keep their live dashboard linked.
    required = (f for f in (*DOM_PUBLIC, "house.js") if f != "BOILERNAYA-NOTICE.txt")
    return {"android": android, "installed": all(os.path.isfile(os.path.join(folder, f)) for f in required),
            "url": "/local/boilernaya/dom/index.html", "backups": list_backups("dom")}


def deploy_dom() -> None:
    folder = os.path.join(CARDS_DIR, "dom")
    _deploy_li9_assets()
    files = {"house.js": dom_bundle(), **{name: _dom_file(name) for name in DOM_PUBLIC}}
    files["worker.js"] = files["worker.js"].replace(b"/*__LI9_IMAGES__*/[]", json.dumps(list(_li9_urls().values())).encode())
    revision = hashlib.sha256(b"".join(files.values())).hexdigest()[:16].encode()
    for name, data in files.items():
        dest = os.path.join(folder, name)
        if name in ("index.html", "worker.js"):
            data = data.replace(b"__VERSION__", revision)
        temp = dest + ".tmp"
        with open(temp, "wb") as fh:
            fh.write(data)
        os.replace(temp, dest)


async def dom_data() -> dict | None:
    return (await ha.call({"type": "frontend/get_system_data", "key": DOM_KEY})).get("value")


@routes.post("/api/dom")
async def api_dom(req):
    body = await req.json()
    action = body.get("action")
    try:
        async with _dashboard_lock:
            data = await dom_data()
            if action in ("install", "home_only"):
                standalone = action == "home_only"
                url = DASHBOARDS["home"]["url_path"]
                if standalone:
                    exists = any(d["url_path"] == url for d in await ha.call({"type": "lovelace/dashboards/list"}))
                    existing = await current_config(url) if exists else None
                    if existing is not None and not _home_card(existing):
                        return fail("Адрес /boilernaya-home занят другой панелью. Измените её адрес в HA.")
                if data is None:
                    # Only seed once. The existing dashboard and its backups stay intact.
                    home = _home_card(existing if standalone else await current_config(url))
                    data = {k: home[k] for k in ("layout", "systems") if k in home}
                    await ha.call({"type": "frontend/set_system_data", "key": DOM_KEY, "value": data})
                deploy_dom()
                if standalone:
                    await apply_dashboards(["home"], [], home_only=True)
                    st = load_settings()
                    st["home_only"] = True
                    save_settings(st)
                    return ok(dom_status())
                try:
                    await install_home_resource()
                except HAError:
                    LOG.warning("Мой дом установлен отдельно, ресурс панели HA пока недоступен")
            elif action == "backup" and data is not None:
                save_backup("dom", data, "ручная копия")
            elif action == "restore" and data is not None:
                previous = read_backup("dom", body.get("backup"))
                save_backup("dom", data, "перед восстановлением")
                await ha.call({"type": "frontend/set_system_data", "key": DOM_KEY, "value": previous})
            else:
                return fail("Приложение не установлено или действие неизвестно")
        return ok(dom_status())
    except (HAError, OSError, ValueError, TimeoutError) as err:
        return fail(str(err))


async def install_home_resource() -> None:
    _deploy_li9_assets()
    data = dom_bundle(embedded=True, linked=dom_status()["installed"])
    os.makedirs(CARDS_DIR, exist_ok=True)
    file = os.path.join(CARDS_DIR, HOME_JS)
    temp = file + ".tmp"
    with open(temp, "wb") as fh:
        fh.write(data)
    os.replace(temp, file)
    prefix = f"/local/boilernaya/{HOME_JS}"
    await _install_resource(f"{prefix}?v={hashlib.sha256(data).hexdigest()[:16]}", prefix)


async def install_panel_resource() -> None:
    """Обновить ресурс схем и вентиляции вместе с версией встроенных панелей."""
    prefix = f"/boilernaya_ui/{PANEL_JS}"
    try:
        ui = (await ha.call({"type": "boilernaya/ui"})).get("ui") or {}
    except HAError:
        ui = {}
    selected = ui.get("panel_script") or ""
    if re.fullmatch(r"[a-f0-9]{16}", selected) and os.path.isfile(os.path.join(CARDS_DIR, f"panel-{selected}.js")):
        url = f"/local/boilernaya/panel-{selected}.js?v={selected}"
    else:
        path = os.path.join(INTEG_DST, "www", PANEL_JS)
        if not os.path.isfile(path):
            return
        with open(path, "rb") as fh:
            ver = hashlib.md5(fh.read()).hexdigest()[:8]
        url = f"{prefix}?v={ver}"
    resources = await ha.call({"type": "lovelace/resources"})
    old = next((r for r in resources if r.get("url", "").startswith((prefix, "/local/boilernaya/panel-"))), None)
    if old is None:
        await ha.call({"type": "lovelace/resources/create", "res_type": "module", "url": url})
    elif old["url"] != url:
        await ha.call({"type": "lovelace/resources/update", "resource_id": old["id"], "res_type": "module", "url": url})


@routes.get("/api/ui")
async def api_ui_get(_req):
    """Оформление (тема, фон) - общее с панелями «Бойлерной»."""
    try:
        r = await ha.call({"type": "boilernaya/ui"})
        return ok(r.get("ui") or {})
    except HAError:
        return ok({})


@routes.post("/api/ui")
async def api_ui_set(req):
    b = await req.json()
    try:
        return ok(await ha.call({"type": "boilernaya/ui_set", "ui": b}))
    except HAError as err:
        return fail(err.message)


@routes.post("/api/gas")
async def api_gas(req):
    """Газ: поправка по счётчику (сведения, ввод показания, сброс) - через интеграцию."""
    b = await req.json()
    msg = {"type": "boilernaya/gas", "action": b.get("action", "info")}
    if b.get("m3") is not None:
        try:
            msg["m3"] = float(str(b["m3"]).replace(",", "."))
        except ValueError:
            return fail("Введите показание счётчика числом, м³")
    try:
        return ok(await ha.call(msg, timeout=20))
    except HAError as err:
        if err.code == "unknown_command":
            return fail("Обновите компонент «Бойлерная» (перезапустите приложение и Home Assistant)")
        return fail(err.message)


@routes.get("/api/cards")
async def api_cards_get(_req):
    return ok({"style": cards_style(), "url": f"/local/boilernaya/{CARDS_JS}?v={cards_version()}"})


@routes.post("/api/cards")
async def api_cards_set(req):
    b = await req.json()
    if b.get("style") not in CARD_STYLES:
        return fail("Неизвестный стиль")
    set_cards_style(b["style"])
    return ok({"style": b["style"]})


# v0.27: программа прошивки ESP32 для браузера (esptool-js) - скачивается один раз, пока у HA есть
# интернет, и дальше отдаётся ноутбуку из приложения: прошивать можно без интернета на ноутбуке.
ESPTOOL_VER = "0.5.4"
ESPTOOL_FILE = f"/data/esptool-js-{ESPTOOL_VER}.js"
ESPTOOL_URLS = [f"https://unpkg.com/esptool-js@{ESPTOOL_VER}/bundle.js",
                f"https://cdn.jsdelivr.net/npm/esptool-js@{ESPTOOL_VER}/bundle.js"]


async def esptool_js() -> bytes | None:
    if os.path.exists(ESPTOOL_FILE):
        with open(ESPTOOL_FILE, "rb") as fh:
            return fh.read()
    for url in ESPTOOL_URLS:
        try:
            async with ha.session.get(url, timeout=aiohttp.ClientTimeout(total=60)) as r:
                if r.status != 200:
                    continue
                data = await r.read()
            if len(data) > 50000 and b"ESPLoader" in data:
                tmp = ESPTOOL_FILE + ".tmp"
                with open(tmp, "wb") as fh:
                    fh.write(data)
                os.replace(tmp, ESPTOOL_FILE)
                LOG.info("esptool-js %s сохранён (%d байт)", ESPTOOL_VER, len(data))
                return data
        except Exception as err:  # noqa: BLE001
            LOG.debug("esptool-js %s: %s", url, err)
    return None


async def ha_lan_host() -> str:
    """IP Home Assistant в домашней сети - экран и термостаты берут с него обновления по WiFi."""
    try:
        info = await supervisor("GET", "/network/info")
        for itf in info.get("interfaces", []):
            if itf.get("primary") and itf.get("ipv4", {}).get("address"):
                return itf["ipv4"]["address"][0].split("/")[0]
    except Exception as err:  # noqa: BLE001
        LOG.debug("network/info: %s", err)
    return ""


@routes.post("/api/screens")
async def api_screens(req):
    # This bridge operates with Supervisor credentials. Carry the actual Ingress actor.
    actor = req.headers.get("X-Remote-User-Id") if req.remote == "172.30.32.2" else None
    if not actor or req.content_type != "application/json":
        return fail("Откройте «Бойлерную» в Home Assistant от имени администратора", 403)
    body = await req.json()
    if not isinstance(body, dict) or set(body) - {"action", "uid", "value", "name", "pin"}:
        return fail("Проверьте параметры экрана")
    try:
        return ok(await ha.call({"type": "boilernaya/screens", "actor": actor, **body}, timeout=10))
    except HAError as exc:
        if exc.code in ("invalid", "unauthorized"):
            return fail(exc.message)
        return fail("Обновите компонент «Бойлерная» до 0.13.34 или новее и перезапустите HA", 409)
    except (TimeoutError, ConnectionError):
        return fail("Нет связи с Home Assistant", 503)


@routes.get("/api/screen/netcfg")
async def api_screen_netcfg(_req):
    """Сеть для экрана схемы и термостатов (передаётся им по USB после прошивки)."""
    sec, s = read_secrets(), load_settings()
    return ok({"ssid": sec.get("wifi_ssid", ""), "password": sec.get("wifi_password", ""),
               "host": s.get("screen_host") or await ha_lan_host()})


@routes.post("/api/screen/netcfg")
async def api_screen_netcfg_save(req):
    b = await req.json()
    s = load_settings()
    for k, v in (("screen_host", "host"),):
        if v in b:
            s[k] = str(b[v] or "")
    save_settings(s)
    return ok({})


@routes.get("/api/esptool.js")
async def api_esptool(_req):
    data = await esptool_js()
    if not data:
        return web.Response(status=404, text="esptool-js недоступен")
    return web.Response(body=data, content_type="application/javascript",
                        headers={"Cache-Control": "max-age=86400"})


async def _profile_connection(reader, writer):
    # This listener is a private Unix socket, never routed through HTTP ingress.
    try:
        data=json.loads(await asyncio.wait_for(reader.readline(),3))
        result=await connect_manager.offers(data["uid"],data)
        writer.write(json.dumps(result,ensure_ascii=False).encode()+b"\n")
        await writer.drain()
    except (ValueError, KeyError, TypeError, OSError, asyncio.TimeoutError):
        pass
    finally:
        writer.close()


async def report_ota_start():
    # A cached archive alone is not proof of installation. Only acknowledge
    # a receipt in the directory from which this process has started.
    if not RUNNING_BETA or not RUNNING_BETA_VERSION:
        return
    pending = os.path.join(HERE, ".ota-pending")
    installed = os.path.join(HERE, ".ota-installed")
    path = pending if os.path.isfile(pending) else installed
    if not os.path.isfile(path):
        return
    try:
        def receipt():
            with open(path, encoding="ascii") as fh:
                return json.load(fh)

        rid, version = receipt()
        if version != RUNNING_BETA_VERSION or not isinstance(rid, str) or not re.fullmatch("[a-f0-9]{64}", rid):
            return
        delay = 8
        while True:
            await asyncio.sleep(delay)
            if receipt() != [rid, version]:
                return
            try:
                if await asyncio.to_thread(_ota.report, rid, "installed"):
                    if path == pending and receipt() == [rid, version]:
                        os.replace(pending, installed)
                    return
            except Exception as err:
                LOG.warning("Подтверждение установки OTA временно недоступно (%s)", type(err).__name__)
            delay = min(3600, max(60, delay * 5))
    except (OSError, ValueError, TypeError):
        LOG.warning("Не удалось прочитать состояние установки OTA")


async def on_startup(_app) -> None:
    await ha.start()
    await connect_manager.start()
    try:
        path="/homeassistant/.storage/.boilernaya-offers.sock"
        listener=await asyncio.start_unix_server(_profile_connection,path,limit=2048,start_serving=False)
        os.chmod(path,0o600)
        await listener.start_serving()
        _app["offers_listener"]=listener
    except OSError:
        LOG.warning("Личные предложения через компонент HA недоступны")
    asyncio.get_running_loop().create_task(esptool_js())      # заранее, пока есть интернет
    asyncio.get_running_loop().call_later(60, lambda: asyncio.ensure_future(sync_channel_to_integration()))
    asyncio.get_running_loop().create_task(notify_updates_loop())
    if RUNNING_BETA:
        LOG.info("Работает бета-версия приложения")
        # Выбор канала не меняет запущенную версию.
    try:
        await install_cards()
    except Exception:  # noqa: BLE001
        LOG.exception("Карточки водоочистки не установлены")
    try:
        await install_panel_resource()
    except Exception:  # noqa: BLE001
        LOG.exception("Карточка схемы не зарегистрирована")
    try:
        if os.path.isfile(os.path.join(CARDS_DIR, "dom", "index.html")):
            deploy_dom()
        await install_home_resource()
    except Exception:  # noqa: BLE001
        LOG.exception("Обзор дома не зарегистрирован")


    _app["ota_report"] = asyncio.create_task(report_ota_start())


async def on_cleanup(_app) -> None:
    if task := _app.get("ota_report"):
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task
    if listener:=_app.get("offers_listener"):
        listener.close()
        await listener.wait_closed()
    await connect_manager.stop()
    if ha.session:
        await ha.session.close()


def main() -> None:
    app = web.Application(client_max_size=4 * 1024 * 1024)
    app.add_routes(routes)
    app.router.add_static("/static/", os.path.join(HERE, "static"))
    app.on_startup.append(on_startup)
    app.on_cleanup.append(on_cleanup)
    web.run_app(app, host="0.0.0.0", port=8099, access_log=None)


if __name__ == "__main__":
    main()






















