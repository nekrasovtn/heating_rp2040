"""Обновление прошивки RP2040 по воздуху: штатная сущность «Обновление» в HA.

Файл берётся из папки ota/ репозитория (manifest.txt: '<размер> <md5> <версия>'),
кладётся в /config/www/rp2040, после чего ESP по кнопке скачивает его из HA и
передаёт RP. RP проверяет MD5 и перезагружается; при ошибке остаётся старая прошивка.
"""
from __future__ import annotations

import asyncio
from datetime import timedelta
import time
import hashlib
import logging
import os

from homeassistant.components.update import UpdateEntity, UpdateEntityFeature
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.event import async_track_state_change_event, async_track_time_interval

from .const import CONF_FW_URL, DEFAULT_FW_URL
from .hub import Hub
from .ota_bundle import Bundle

_LOGGER = logging.getLogger(__name__)


def code_to_version(code: int) -> str:
    major, minor, patch = code // 100, (code // 10) % 10, code % 10
    return f"{major}.{minor}.{patch}" if patch else f"{major}.{minor}"


class RpFirmwareUpdate(UpdateEntity):
    _attr_has_entity_name = True
    _attr_name = "Прошивка RP2040"
    _attr_should_poll = False
    _attr_supported_features = UpdateEntityFeature.INSTALL | UpdateEntityFeature.PROGRESS
    _attr_title = "Контроллер отопления RP2040"

    def __init__(self, hub: Hub) -> None:
        self.hub = hub
        self._attr_unique_id = f"{hub.entry.entry_id}_rp_firmware"
        self._attr_device_info = hub.device_info("heating")
        self._ota_id: str | None = None
        self._manifest: tuple[int, str, int] | None = None
        self._installing = False
        self._retried = False
        self._t0 = 0.0             # когда нажата кнопка обновления
        self._t_act = 0.0          # когда последний раз была видна передача/проверка
        self._seen = False         # передача хоть раз была видна
        self._ver0: str | None = None

    def _done(self) -> None:
        self._installing = False
        self._seen = False

    @property
    def title(self) -> str | None:
        return "Модуль логики (RP2040)" if self.hub.opts.get("system") == "modular" else "Контроллер отопления RP2040"

    def _mismatch(self) -> str | None:
        """Плата не той системы: контроллер «один контроллер» и модуль логики - разные платы
        (RS-485 на GP8/GP9 и датчики на плате против GP4/GP5 и модуля температур). Прошивка другой
        системы по воздуху оборвёт связь платы с ESP - вернуть её можно будет только по USB.
        Модуль логики присылает таблицу модулей шины («MOD RP: модули»), контроллер - нет."""
        if self.installed_version is None:
            return None
        st = self.hub.state(self.hub.h("mod_table"))
        s = st.state if st and st.state not in ("unknown", "unavailable") else ""
        has_bus = bool(parse_modules(s))
        if self.hub.opts.get("system") == "modular" and not has_bus:
            return ("К ESP подключён контроллер системы «один контроллер», а в приложении выбраны «модули на шине». "
                    "Прошивка модуля логики по воздуху ему не подойдёт (другие выводы RS-485) - связь с платой пропадёт. "
                    "Модуль логики прошивается по USB: «Бойлерная» → Устройства → «Прошить плату».")
        if self.hub.opts.get("system") != "modular" and has_bus:
            return ("К ESP подключён модуль логики, а в приложении выбрана система «один контроллер». "
                    "Выберите «модули на шине» в мастере настройки - иначе прошивка не подойдёт.")
        return None

    @property
    def _base(self) -> str:
        b = (self.hub.opts.get(CONF_FW_URL) or DEFAULT_FW_URL).strip()
        b = b if b.endswith("/") else b + "/"
        # Каналы бета и для разработчиков меняют ветку штатного источника прошивок.
        channel = self.hub.opts.get("channel")
        if channel in ("beta", "developer") and "/heating_rp2040/main/" in b:
            b = b.replace("/heating_rp2040/main/", f"/heating_rp2040/{channel}/")
        # модульная система: прошивка модуля логики лежит в ota/modular/ (классическую ставить нельзя)
        if self.hub.opts.get("system") == "modular" and not b.endswith("/modular/"):
            b += "modular/"
        return b

    def _nc(self) -> str:
        """Обход кеша GitHub (raw-файлы ветки кешируются ~5 минут)."""
        import time as _t
        return f"?t={int(_t.time() // 30)}" if "githubusercontent" in self._base else ""

    async def async_added_to_hass(self) -> None:
        ids = [e for e in (self.hub.h("fw_version"), self.hub.h("fw_status"), self.hub.h("fw_progress")) if e]
        if ids:
            self.async_on_remove(async_track_state_change_event(self.hass, ids, self._ch))
        self.async_on_remove(async_track_time_interval(self.hass, self._check, timedelta(hours=1)))
        self.async_on_remove(async_track_time_interval(self.hass, self._watchdog, timedelta(seconds=30)))
        self.hass.async_create_task(self._check())

    @staticmethod
    def _active(s: str) -> bool:
        return s.startswith("передача") or s.startswith("проверка") or "перезагруж" in s or s.startswith("ожидание")

    @callback
    def _watchdog(self, _now=None) -> None:
        """Обновление не может «висеть» вечно: ESP перезагрузился посреди обновления, RP не ответил и т.п."""
        if not self._installing:
            return
        now = time.monotonic()
        if (not self._seen and now - self._t0 > 180) or (self._seen and now - self._t_act > 600):
            _LOGGER.warning("%s: обновление не идёт - снимаю отметку «идёт обновление»", self.entity_id)
            self._done()
            self.async_write_ha_state()

    @callback
    def _ch(self, _ev) -> None:
        st = self.hub.state(self.hub.h("fw_status"))
        s = st.state if st else ""
        if self._installing:
            if self._active(s):
                self._seen, self._t_act = True, time.monotonic()
            elif self._seen and s == "готово":
                # ESP перезагрузился (статус сбросился) - дальше судим по версии
                self._done()
            if self.installed_version and self._ver0 and self.installed_version != self._ver0:
                self._done()
        if self._installing and s.startswith("RP не начал") and not self._retried:
            # бывает, что RP пропускает команду (занята шина) - один повтор
            self._retried = True
            if btn := self.hub.h("fw_button"):
                self.hass.async_create_task(self.hass.services.async_call(
                    "button", "press", {"entity_id": btn}))
            return
        if self._installing and (s.startswith("обновлено") or s.startswith("ошибка") or s == "отменено"
                                 or s.startswith("RP не начал")):
            self._installing = False
        self.async_write_ha_state()

    def _private_file(self, name):
        # Keep user-supplied mirrors independent of the built-in OTA source.
        source = (self.hub.opts.get(CONF_FW_URL) or DEFAULT_FW_URL).strip()
        channel = self.hub.opts.get("channel") or "stable"
        if source.rstrip("/") != DEFAULT_FW_URL.rstrip("/"):
            return None
        client = Bundle(self.hass.config.path(".storage"))
        folder = getattr(self, "folder", "")
        modular = self.hub.opts.get("system") == "modular"
        if folder and not modular:
            raise ValueError("Для прошивки модуля выберите модульную систему")
        path = "ota/" + ("modular/" if modular else "") + (folder + "/" if folder else "") + name
        rid, files = client.files([path], fresh=name != "manifest.txt", channel=channel)
        return rid, files[path]

    async def _file(self, name, timeout):
        result = await self.hass.async_add_executor_job(self._private_file, name)
        if result is not None:
            return result
        sess = async_get_clientsession(self.hass)
        async with sess.get(self._base + name + self._nc(), timeout=timeout) as response:
            if response.status != 200:
                raise HomeAssistantError(f"Файл прошивки недоступен (HTTP {response.status})")
            return None, await response.read()

    async def _firmware(self, timeout):
        expected = self._ota_id
        try:
            rid, data = await self._file("firmware.bin.gz", timeout)
        except Exception as err:
            raise HomeAssistantError("Не удалось проверить источник прошивки. Повторите проверку обновлений.") from err
        if rid != expected:
            raise HomeAssistantError("Источник или сборка изменились. Проверьте обновления заново.")
        return data

    async def _check(self, _now=None) -> None:
        try:
            rid, raw = await self._file("manifest.txt", 20)
            parts = raw.decode().split()
            self._manifest = (int(parts[0]), parts[1].lower(), int(parts[2]))
            self._ota_id = rid
        except Exception as err:  # noqa: BLE001
            if self._ota_id is not None:
                self._manifest = None
                self._ota_id = None
            _LOGGER.debug("manifest.txt недоступен: %s", err)
        self.async_write_ha_state()

    async def async_update(self) -> None:
        """«Проверить обновления»: перечитать manifest.txt (service homeassistant.update_entity)."""
        await self._check()

    @property
    def installed_version(self) -> str | None:
        st = self.hub.state(self.hub.h("fw_version"))
        if not st or not st.state or st.state[0] not in "0123456789":
            return None
        return st.state

    @property
    def latest_version(self) -> str | None:
        if self._mismatch():
            return self.installed_version          # плата не той системы - обновление не предлагаем
        return code_to_version(self._manifest[2]) if self._manifest else self.installed_version

    @property
    def release_summary(self) -> str | None:
        return self._mismatch()

    @property
    def in_progress(self) -> bool:
        st = self.hub.state(self.hub.h("fw_status"))
        s = st.state if st else ""
        return self._installing or s.startswith("передача") or s.startswith("проверка") or "перезагруж" in s

    @property
    def update_percentage(self) -> int | None:
        if not self.in_progress:
            return None
        return int(self.hub.num(self.hub.h("fw_progress")) or 0)

    @property
    def release_url(self) -> str | None:
        return None

    async def async_install(self, version, backup, **kwargs) -> None:
        if (why := self._mismatch()):
            raise HomeAssistantError(why)
        if not self._manifest:
            await self._check()
        if not self._manifest:
            raise HomeAssistantError("Не удалось прочитать manifest.txt с адреса прошивки")
        size, md5, _code = self._manifest
        data = await self._firmware(60)
        if len(data) != size or hashlib.md5(data).hexdigest() != md5:
            raise HomeAssistantError("Скачанный файл не совпадает с manifest.txt (размер/MD5)")
        folder = self.hass.config.path("www", "rp2040")

        def write() -> None:
            os.makedirs(folder, exist_ok=True)
            for name, payload in (("firmware.bin.gz", data),
                                  ("manifest.txt", f"{size} {md5} {_code}\n".encode())):
                tmp = os.path.join(folder, name + ".tmp")
                with open(tmp, "wb") as fh:
                    fh.write(payload)
                os.replace(tmp, os.path.join(folder, name))
        await self.hass.async_add_executor_job(write)
        btn = self.hub.h("fw_button")
        if not btn:
            raise HomeAssistantError("На контроллере нет кнопки обновления RP (нужна прошивка ESP с поддержкой OTA)")
        self._installing = True
        self._retried = False
        self._seen = False
        self._t0 = self._t_act = time.monotonic()
        self._ver0 = self.installed_version
        self.async_write_ha_state()
        try:
            await asyncio.sleep(2)
            await self.hass.services.async_call("button", "press", {"entity_id": btn}, blocking=True)
        except Exception:
            self._done()
            self.async_write_ha_state()
            raise


MODULE_TYPES = {   # тип модуля (паспорт) -> (папка прошивки в ota/modular/, название, адрес по умолчанию)
    2: ("temps", "Модуль температур", 144),
    3: ("ot", "Модуль OpenTherm", 56),
    5: ("screen", "Экран схемы", 66),          # ESP32-S3: по WiFi из HA, без WiFi - по шине (~40 мин)
    6: ("thermostat", "Термостаты комнат", 0),  # ESP32-S3, адреса 80..86 - обновляются по очереди
}


def parse_modules(text: str | None) -> list[dict]:
    """«адрес:тип:версия:флаги;…» от ESP (MOD RP: модули) -> список модулей."""
    out = []
    for part in (text or "").split(";"):
        try:
            a, t, v, f = (int(x) for x in part.split(":"))
        except ValueError:
            continue
        out.append({"addr": a, "type": t, "ver": v, "online": bool(f & 1), "small_fs": bool(f & 2)})
    return out


class ModuleFirmwareUpdate(RpFirmwareUpdate):
    """Прошивка модуля на шине RS-485 (модульная система): ESP -> модуль логики -> модуль."""

    def __init__(self, hub: Hub, mtype: int) -> None:
        super().__init__(hub)
        self.mtype = mtype
        folder, title, addr = MODULE_TYPES[mtype]
        self.folder, self.default_addr = folder, addr
        self._attr_name = f"Прошивка: {title.lower()}"
        self._attr_title = title
        self._attr_unique_id = f"{hub.entry.entry_id}_fw_{folder}"
        self._current: int | None = None          # адрес модуля, который сейчас обновляется

    @property
    def _base(self) -> str:
        return super()._base + self.folder + "/"

    @property
    def title(self) -> str | None:
        return self._attr_title

    def _mismatch(self) -> str | None:
        return None

    def _modules(self) -> list[dict]:
        st = self.hub.state(self.hub.h("mod_table"))
        mods = parse_modules(st.state if st else "")
        own = [m for m in mods if m["type"] == self.mtype]
        if own:
            return own
        # прошивка примера (тип 255) - узнаём по штатному адресу
        return [m for m in mods if m["type"] == 0xFF and m["addr"] == self.default_addr][:1]

    def _module(self) -> dict | None:
        """Модуль с самой старой прошивкой (для нескольких термостатов) - по нему версия и статус."""
        mods = self._modules()
        if not mods:
            return None
        if self._current is not None:
            cur = next((m for m in mods if m["addr"] == self._current), None)
            if cur:
                return cur
        return min(mods, key=lambda m: (m["type"] != 0xFF, m["ver"]))

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        if e := self.hub.h("mod_table"):
            self.async_on_remove(async_track_state_change_event(self.hass, [e], self._ch))

    @property
    def available(self) -> bool:
        return self._module() is not None

    @property
    def installed_version(self) -> str | None:
        m = self._module()
        if not m:
            return None
        if m["type"] == 0xFF:
            return "0.0"                      # прошивка примера - любая наша новее
        return code_to_version(m["ver"]) if m["ver"] else None

    @property
    def release_summary(self) -> str | None:
        m = self._module()
        if m and m["type"] == 0xFF:
            return ("Модуль прошит прошивкой примера - по шине он не обновляется. Первый раз прошейте его по USB "
                    "(приложение «Бойлерная» → Устройства → «Прошить плату»), дальше - отсюда.")
        if m and m["small_fs"]:
            return "У модуля мала область FS - прошейте по USB файлом из приложения (там FS 512 КБ)."
        return None

    def _status(self) -> str:
        st = self.hub.state(self.hub.h("fw_status"))
        m = self._module()
        s = st.state if st else ""
        pre = f"модуль {m['addr']}: " if m else "\x00"
        return s[len(pre):] if s.startswith(pre) else ""

    @callback
    def _watchdog(self, _now=None) -> None:
        """Ход обновления модулей ведёт сам async_install (с ограничением в час на модуль)."""

    @callback
    def _ch(self, _ev) -> None:
        self.async_write_ha_state()      # _installing снимает сам async_install (модулей может быть несколько)

    @property
    def in_progress(self) -> bool:
        s = self._status()
        return self._installing or s.startswith("передача") or s.startswith("проверка") or "перезагруж" in s

    async def async_install(self, version, backup, **kwargs) -> None:
        mods = self._modules()
        if not mods:
            raise HomeAssistantError("Модуль не на связи")
        for m in mods:
            if m["type"] == 0xFF:
                raise HomeAssistantError(f"Модуль {m['addr']} прошит прошивкой примера - первый раз прошейте его по USB")
            if m["small_fs"]:
                raise HomeAssistantError(f"У модуля {m['addr']} нет места для обновления - прошейте его по USB файлом из приложения")
        num, btn = self.hub.h("fw_mod_addr"), self.hub.h("fw_mod_button")
        if not num or not btn:
            raise HomeAssistantError("Нужна прошивка ESP отопления 3.16")
        if not self._manifest:
            await self._check()
        if not self._manifest:
            raise HomeAssistantError("Не удалось прочитать manifest.txt прошивки модуля")
        size, md5, code = self._manifest
        data = await self._firmware(120)
        if len(data) != size or hashlib.md5(data).hexdigest() != md5:
            raise HomeAssistantError("Скачанный файл не совпадает с manifest.txt (размер/MD5)")
        todo = [m for m in mods if m["online"] and m["ver"] != code] or [m for m in mods if m["online"]]
        self._installing = True
        self.async_write_ha_state()
        try:
            for m in todo:
                await self._install_one(m, data, size, md5, code, num, btn)
        finally:
            self._installing = False
            self._current = None
            self.async_write_ha_state()

    async def _install_one(self, m: dict, data: bytes, size: int, md5: str, code: int, num: str, btn: str) -> None:
        folder = self.hass.config.path("www", "rp2040", f"m{m['addr']}")

        def write() -> None:
            os.makedirs(folder, exist_ok=True)
            for name, payload in (("firmware.bin.gz", data), ("manifest.txt", f"{size} {md5} {code}\n".encode())):
                tmp = os.path.join(folder, name + ".tmp")
                with open(tmp, "wb") as fh:
                    fh.write(payload)
                os.replace(tmp, os.path.join(folder, name))
        await self.hass.async_add_executor_job(write)
        self._current = m["addr"]
        self.async_write_ha_state()
        await self.hass.services.async_call("number", "set_value", {"entity_id": num, "value": m["addr"]}, blocking=True)
        await asyncio.sleep(2)
        await self.hass.services.async_call("button", "press", {"entity_id": btn}, blocking=True)
        # ждём конца (по шине экран/термостат - до ~45 минут), чтобы следующий модуль не прервал этот
        seen, idle = False, 0
        for _ in range(720):
            await asyncio.sleep(5)
            s = self._status()
            if s.startswith("обновлено") or s.startswith("ошибка") or s == "отменено" or s.startswith("RP не начал"):
                if not s.startswith("обновлено"):
                    raise HomeAssistantError(f"Модуль {m['addr']}: {s}")
                return
            if self._active(s):
                seen, idle = True, 0
                continue
            idle += 1
            # ESP перезагрузился посреди обновления (строка статуса сбросилась) - смотрим версию модуля
            if idle >= (18 if seen else 36):
                cur = next((x for x in self._modules() if x["addr"] == m["addr"]), None)
                if cur and cur["ver"] == code:
                    return
                raise HomeAssistantError(f"Модуль {m['addr']}: обновление прервалось (ESP перезагрузился или модуль не ответил) - запустите ещё раз")
        raise HomeAssistantError(f"Модуль {m['addr']}: обновление не закончилось за час")


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, add: AddEntitiesCallback) -> None:
    from .screens import attach
    attach(entry, "update", add)
    hub: Hub = entry.runtime_data
    if hub.has_heating:
        ents: list[UpdateEntity] = [RpFirmwareUpdate(hub)]
        if hub.opts.get("system") == "modular":
            ents += [ModuleFirmwareUpdate(hub, t) for t in MODULE_TYPES]
        add(ents)
