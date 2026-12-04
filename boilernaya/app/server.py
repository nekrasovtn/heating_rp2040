"""Приложение «Бойлерная»: веб-интерфейс в боковой панели Home Assistant.

Делает три вещи:
1. ставит и обновляет интеграцию «Бойлерная» (custom_components/boilernaya);
2. ведёт мастер первичной настройки и хранит настройки в самой интеграции;
3. собирает панели «Отопление» и «Вода» под найденные устройства.
Вся работа с HA - через Supervisor (токен приложения), без паролей пользователя.
"""
from __future__ import annotations

import asyncio
import filecmp
import json
import logging
import os
import shutil

import aiohttp
from aiohttp import web

import generator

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
INTEG_DST = "/homeassistant/custom_components/boilernaya"
DATA = "/data/settings.json"
DOMAIN = "boilernaya"
DASHBOARDS = {
    "heating": {"url_path": "boilernaya-heating", "title": "Отопление", "icon": "mdi:radiator"},
    "water": {"url_path": "boilernaya-water", "title": "Вода", "icon": "mdi:water"},
}
MARKERS = {"heating_device": "climate/Boiler Бойлер", "water_device": "sensor/Salt level",
           "softener_device": "binary_sensor/Oxidizer board link"}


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


def install_integration() -> None:
    os.makedirs(os.path.dirname(INTEG_DST), exist_ok=True)
    tmp = INTEG_DST + ".new"
    shutil.rmtree(tmp, ignore_errors=True)
    shutil.copytree(INTEG_SRC, tmp, ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))
    old = INTEG_DST + ".old"
    shutil.rmtree(old, ignore_errors=True)
    if os.path.exists(INTEG_DST):
        os.replace(INTEG_DST, old)
    os.replace(tmp, INTEG_DST)
    shutil.rmtree(old, ignore_errors=True)
    LOG.info("Интеграция установлена: %s", manifest_version(INTEG_DST))


def esp_key(uid: str | None) -> str | None:
    if not uid:
        return None
    parts = uid.split("/")
    return parts[2] + "/" + "/".join(parts[3:]) if len(parts) >= 4 else None


async def collect() -> dict:
    """Всё, что нужно интерфейсу: устройства, сущности, запись интеграции, кандидаты."""
    ents, devs, states = await asyncio.gather(
        ha.call({"type": "config/entity_registry/list"}),
        ha.call({"type": "config/device_registry/list"}),
        ha.call({"type": "get_states"}))
    entries = await ha.call({"type": "config_entries/get", "domain": DOMAIN})
    entry = entries[0] if entries else None
    dev_name = {d["id"]: d.get("name_by_user") or d.get("name") for d in devs}
    found: dict[str, str] = {}
    by_dev: dict[str, dict[str, str]] = {}
    esphome_devs: dict[str, str] = {}
    for e in ents:
        if e.get("platform") != "esphome" or not e.get("device_id"):
            continue
        esphome_devs[e["device_id"]] = dev_name.get(e["device_id"]) or e["device_id"]
        k = esp_key(e.get("unique_id"))
        if not k:
            continue
        if e.get("disabled_by") is None:
            by_dev.setdefault(e["device_id"], {})[k] = e["entity_id"]
        for role, marker in MARKERS.items():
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
    devices = {role: data.get(role) or found.get(role) for role in MARKERS}
    own: dict[str, str] = {}
    if entry:
        pre = entry["entry_id"] + "_"
        for e in ents:
            if e.get("platform") == DOMAIN and str(e.get("unique_id", "")).startswith(pre):
                own[e["unique_id"][len(pre):]] = e["entity_id"]
    st = {s["entity_id"]: s for s in states}
    maps = {"H": by_dev.get(devices.get("heating_device") or "", {}),
            "W": by_dev.get(devices.get("water_device") or "", {}),
            "S": by_dev.get(devices.get("softener_device") or "", {}), "B": own}
    inactive = {int(z) for z in (opts.get("inactive_zones") or []) if str(z).isdigit()}
    znames = {int(k): v for k, v in (opts.get("zone_names") or {}).items() if str(k).isdigit() and v}
    groups = {}
    for name, key in (("heating", "H"), ("water", "W")):
        if maps[key]:
            try:
                groups[name] = generator.build_all(name, maps, inactive, znames)[1]
            except Exception:  # noqa: BLE001
                LOG.exception("settings groups %s", name)
    want = set(own.values()) | {i["entity_id"] for g in groups.values() for gr in g for i in gr["items"]}
    our_devs = {d for d in devices.values() if d}
    updates = [e["entity_id"] for e in ents if e["entity_id"].startswith("update.")
               and e.get("disabled_by") is None
               and (e.get("device_id") in our_devs or e.get("platform") == DOMAIN)]
    want |= set(updates)
    ATTRS = ("friendly_name", "unit_of_measurement", "min", "max", "step", "mode", "options",
             "installed_version", "latest_version", "in_progress", "update_percentage", "title",
             "device_class", "release_url")
    cand = {"energy": [], "power": [], "media_player": [], "weather": []}
    for s in states:
        a = s.get("attributes", {})
        dom = s["entity_id"].split(".")[0]
        row = {"entity_id": s["entity_id"], "name": a.get("friendly_name", s["entity_id"]),
               "state": s.get("state"), "unit": a.get("unit_of_measurement")}
        if dom == "sensor" and a.get("device_class") in ("energy", "power"):
            cand[a["device_class"]].append(row)
        elif dom in ("media_player", "weather"):
            cand[dom].append(row)
    services = await ha.call({"type": "get_services"})
    cand["notify"] = [{"entity_id": n, "name": n} for n in sorted(services.get("notify", {}))
                      if n not in ("notify", "persistent_notification", "send_message")]
    for k in cand:
        cand[k].sort(key=lambda r: r["name"].lower())
    return {
        "entry": entry, "info": info, "options": opts, "data": data,
        "devices": {r: ({"id": d, "name": esphome_devs.get(d, d)} if d else None) for r, d in devices.items()},
        "esphome_devices": [{"id": k, "name": v} for k, v in sorted(esphome_devs.items(), key=lambda x: x[1])],
        "maps": maps,
        "groups": groups,
        "updates": updates,
        "states": {k: {"state": v["state"], "name": v["attributes"].get("friendly_name"),
                       "attr": {a: v["attributes"][a] for a in ATTRS if a in v["attributes"]}}
                   for k, v in st.items() if k in want},
        "candidates": cand,
    }


# ------------------------------------------------------------------ setup / options
FLOW_DEVICE_KEYS = ("heating_device", "water_device", "softener_device")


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
            return await ha.call({"type": "boilernaya/configure", "data": data, "options": options})
        except HAError as err:
            if err.code != "unknown_command":
                raise
            await asyncio.sleep(2)
    raise HAError("not_loaded", "интеграция не загрузилась")


BACKUP_DIR = "/data/backups"
KEEP_BACKUPS = 10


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
                meta = json.load(fh).get("meta", {})
        except (OSError, ValueError):
            continue
        out.append({"id": f[:-5], **meta})
    return out


def save_backup(name: str, cfg: dict, reason: str) -> None:
    import time as _t
    d = _backup_path(name)
    os.makedirs(d, exist_ok=True)
    ts = _t.strftime("%Y%m%d-%H%M%S")
    with open(os.path.join(d, ts + ".json"), "w", encoding="utf-8") as fh:
        json.dump({"meta": {"time": _t.strftime("%d.%m.%Y %H:%M"), "reason": reason}, "config": cfg},
                  fh, ensure_ascii=False)
    for old in list_backups(name)[KEEP_BACKUPS:]:
        try:
            os.remove(os.path.join(d, old["id"] + ".json"))
        except OSError:
            pass


async def current_config(url: str) -> dict | None:
    try:
        return await ha.call({"type": "lovelace/config", "url_path": url, "force": True})
    except HAError:
        return None


async def generate_all(info: dict | None = None) -> dict[str, dict]:
    info = info or await collect()
    maps = info["maps"]
    inactive = {int(z) for z in (info["options"].get("inactive_zones") or []) if str(z).isdigit()}
    znames = {int(k): v for k, v in (info["options"].get("zone_names") or {}).items()
              if str(k).isdigit() and v}
    out = {}
    for name in DASHBOARDS:
        if (name == "heating" and not maps["H"]) or (name == "water" and not maps["W"]):
            continue
        out[name] = generator.build(name, maps, inactive, znames)[0]
    return out


async def dashboards_plan(info: dict | None = None) -> dict:
    """Состояние панелей: есть ли новая версия, меняли ли её вручную, резервные копии."""
    gen = await generate_all(info)
    existing = {d["url_path"]: d for d in await ha.call({"type": "lovelace/dashboards/list"})}
    st = load_settings()
    recs = st.setdefault("dash", {})
    changed = False
    plan = {}
    for name, cfg in gen.items():
        meta = DASHBOARDS[name]
        g = _hash(cfg)
        exists = meta["url_path"] in existing
        cur = await current_config(meta["url_path"]) if exists else None
        ch = _hash(cur) if cur else None
        rec = recs.get(name)
        if exists and not rec:                      # панель была до этой версии приложения
            rec = recs[name] = {"applied": g, "cur": ch}
            changed = True
        rec = rec or {}
        plan[name] = {
            "url_path": meta["url_path"], "title": meta["title"], "exists": exists,
            "update": exists and g != rec.get("applied") and g != rec.get("declined"),
            "modified": exists and ch is not None and ch != rec.get("cur"),
            "backups": list_backups(name),
        }
    if changed:
        save_settings(st)
    return plan


async def _save_dash(name: str, cfg: dict) -> str:
    meta = DASHBOARDS[name]
    await ha.call({"type": "lovelace/config/save", "url_path": meta["url_path"], "config": cfg})
    back = await current_config(meta["url_path"])
    return _hash(back) if back else _hash(cfg)


async def apply_dashboards(names: list[str] | None, hide_old: list[str]) -> dict:
    """Собрать панели. Текущую панель перед заменой сохраняем в резервную копию."""
    await asyncio.sleep(1)
    gen = await generate_all()
    existing = {d["url_path"]: d for d in await ha.call({"type": "lovelace/dashboards/list"})}
    st = load_settings()
    recs = st.setdefault("dash", {})
    report = {}
    for name, cfg in gen.items():
        if names is not None and name not in names:
            continue
        meta = DASHBOARDS[name]
        if meta["url_path"] not in existing:
            await ha.call({"type": "lovelace/dashboards/create", "url_path": meta["url_path"],
                           "title": meta["title"], "icon": meta["icon"], "mode": "storage",
                           "show_in_sidebar": True, "require_admin": False})
        else:
            cur = await current_config(meta["url_path"])
            if cur:
                save_backup(name, cur, "перед обновлением панели")
        ch = await _save_dash(name, cfg)
        recs[name] = {"applied": _hash(cfg), "cur": ch}
        report[name] = {"url_path": meta["url_path"], "views": len(cfg["views"])}
    save_settings(st)
    for url in hide_old or []:
        d = existing.get(url)
        if d and d.get("show_in_sidebar") and url not in [m["url_path"] for m in DASHBOARDS.values()]:
            await ha.call({"type": "lovelace/dashboards/update", "dashboard_id": d["id"],
                           "show_in_sidebar": False})
    return report


async def decline_dashboard(name: str) -> None:
    gen = await generate_all()
    if name in gen:
        st = load_settings()
        st.setdefault("dash", {}).setdefault(name, {})["declined"] = _hash(gen[name])
        save_settings(st)


async def restore_dashboard(name: str, backup_id: str) -> None:
    path = os.path.join(_backup_path(name), os.path.basename(backup_id) + ".json")
    with open(path, encoding="utf-8") as fh:
        cfg = json.load(fh)["config"]
    meta = DASHBOARDS[name]
    cur = await current_config(meta["url_path"])
    if cur:
        save_backup(name, cur, "перед возвратом старой панели")
    ch = await _save_dash(name, cfg)
    gen = await generate_all()
    st = load_settings()
    rec = st.setdefault("dash", {}).setdefault(name, {})
    rec["cur"] = ch
    if name in gen:
        rec["declined"] = _hash(gen[name])     # не предлагать снова ту же версию
    save_settings(st)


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
        return {"slug": i.get("slug"), "version": i.get("version"), "latest": i.get("version_latest"),
                "update": bool(i.get("update_available")), "auto_update": bool(i.get("auto_update"))}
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
    return web.FileResponse(os.path.join(HERE, "static", "index.html"))


@routes.get("/api/state")
async def api_state(_req):
    files = integration_files_state()
    res = {"files": files, "settings": load_settings(), "ha": None, "error": None, "app": await app_info()}
    try:
        res["ha"] = await collect()
        dashes = await ha.call({"type": "lovelace/dashboards/list"})
        res["dashboards"] = [{"id": d["id"], "url_path": d["url_path"], "title": d.get("title"),
                              "show_in_sidebar": d.get("show_in_sidebar")} for d in dashes]
        if res["ha"].get("entry") and not _req.query.get("light"):
            res["plan"] = await dashboards_plan(res["ha"])
    except Exception as err:  # noqa: BLE001
        LOG.exception("collect")
        res["error"] = str(err)
    return ok(res)


@routes.post("/api/install")
async def api_install(_req):
    try:
        await asyncio.get_running_loop().run_in_executor(None, install_integration)
    except OSError as err:
        return fail(f"Не удалось скопировать файлы: {err}")
    s = load_settings()
    s["restart_needed"] = True
    save_settings(s)
    return ok(integration_files_state())


@routes.post("/api/restart")
async def api_restart(_req):
    cfg = await ha.rest("POST", "/config/core/check_config")
    if (cfg or {}).get("result") != "valid":
        return fail("Проверка конфигурации HA не прошла: " + str((cfg or {}).get("errors")))
    s = load_settings()
    s["restart_needed"] = False
    save_settings(s)
    try:
        await ha.rest("POST", "/services/homeassistant/restart", {})
    except Exception:  # noqa: BLE001 - соединение рвётся при перезапуске
        pass
    return ok()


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
    save_settings(s)
    return ok(res)


@routes.post("/api/dashboards")
async def api_dashboards(req):
    """action: apply (names) / decline (name) / restore (name, backup) / hide (hide_old)."""
    body = await req.json()
    s = load_settings()
    if "hide_old" in body:
        s["hide_old"] = body["hide_old"]
        save_settings(s)
    action = body.get("action", "apply")
    try:
        if action == "apply":
            res = await apply_dashboards(body.get("names"), s.get("hide_old", []))
        elif action == "decline":
            res = await decline_dashboard(body["name"])
        elif action == "restore":
            res = await restore_dashboard(body["name"], body["backup"])
        elif action == "sidebar":
            dashes = {d["url_path"]: d for d in await ha.call({"type": "lovelace/dashboards/list"})}
            d = dashes[body["url"]]
            await ha.call({"type": "lovelace/dashboards/update", "dashboard_id": d["id"],
                           "show_in_sidebar": bool(body.get("show"))})
            hide = set(s.get("hide_old", []))
            (hide.discard if body.get("show") else hide.add)(body["url"])
            s["hide_old"] = sorted(hide)
            save_settings(s)
            res = None
        else:
            res = await apply_dashboards([], s.get("hide_old", []))
        return ok(res)
    except (HAError, OSError, KeyError) as err:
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


@routes.post("/api/check_updates")
async def api_check_updates(_req):
    info = await collect()
    for eid in info["updates"]:
        try:
            await ha.call({"type": "call_service", "domain": "homeassistant", "service": "update_entity",
                           "target": {"entity_id": eid}}, timeout=60)
        except HAError:
            pass
    try:
        await supervisor("POST", "/store/reload")
    except Exception as err:  # noqa: BLE001
        LOG.debug("store reload: %s", err)
    return ok(await app_info())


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
            asyncio.get_running_loop().create_task(supervisor("POST", f"/store/addons/{info['slug']}/update"))
    except HAError as err:
        return fail(err.message)
    return ok(await app_info())


@routes.post("/api/press")
async def api_press(req):
    body = await req.json()
    eid = body.get("entity_id", "")
    dom = eid.split(".")[0]
    if dom not in ("button", "update"):
        return fail("нельзя")
    svc = "press" if dom == "button" else "install"
    try:
        await ha.call({"type": "call_service", "domain": dom, "service": svc,
                       "target": {"entity_id": eid}}, timeout=30)
    except HAError as err:
        return fail(err.message)
    return ok()


async def on_startup(_app) -> None:
    await ha.start()
    files = integration_files_state()
    if files["installed"] and not files["up_to_date"]:
        # уже установлена, но устарела: обновляем файлы, перезапуск - кнопкой в интерфейсе
        try:
            install_integration()
            s = load_settings()
            s["restart_needed"] = True
            save_settings(s)
        except OSError:
            LOG.exception("Не удалось обновить интеграцию")


def main() -> None:
    app = web.Application(client_max_size=4 * 1024 * 1024)
    app.add_routes(routes)
    app.router.add_static("/static/", os.path.join(HERE, "static"))
    app.on_startup.append(on_startup)
    web.run_app(app, host="0.0.0.0", port=8099, access_log=None)


if __name__ == "__main__":
    main()
