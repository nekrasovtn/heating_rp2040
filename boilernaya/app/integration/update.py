"""Обновление прошивки RP2040 по воздуху: штатная сущность «Обновление» в HA.

Файл берётся из папки ota/ репозитория (manifest.txt: '<размер> <md5> <версия>'),
кладётся в /config/www/rp2040, после чего ESP по кнопке скачивает его из HA и
передаёт RP. RP проверяет MD5 и перезагружается; при ошибке остаётся старая прошивка.
"""
from __future__ import annotations

import asyncio
from datetime import timedelta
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
        self._manifest: tuple[int, str, int] | None = None
        self._installing = False
        self._retried = False

    @property
    def _base(self) -> str:
        b = (self.hub.opts.get(CONF_FW_URL) or DEFAULT_FW_URL).strip()
        b = b if b.endswith("/") else b + "/"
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
        self.async_on_remove(async_track_time_interval(self.hass, self._check, timedelta(hours=6)))
        self.hass.async_create_task(self._check())

    @callback
    def _ch(self, _ev) -> None:
        st = self.hub.state(self.hub.h("fw_status"))
        s = st.state if st else ""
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

    async def _check(self, _now=None) -> None:
        try:
            sess = async_get_clientsession(self.hass)
            async with sess.get(self._base + "manifest.txt" + self._nc(), timeout=20) as r:
                if r.status != 200:
                    return
                parts = (await r.text()).split()
            self._manifest = (int(parts[0]), parts[1].lower(), int(parts[2]))
        except Exception as err:  # noqa: BLE001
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
        return code_to_version(self._manifest[2]) if self._manifest else self.installed_version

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
        return "https://github.com/nekrasovtn/heating_rp2040/commits/main"

    async def async_install(self, version, backup, **kwargs) -> None:
        if not self._manifest:
            await self._check()
        if not self._manifest:
            raise HomeAssistantError("Не удалось прочитать manifest.txt с адреса прошивки")
        size, md5, _code = self._manifest
        sess = async_get_clientsession(self.hass)
        async with sess.get(self._base + "firmware.bin.gz" + self._nc(), timeout=60) as r:
            if r.status != 200:
                raise HomeAssistantError(f"Файл прошивки недоступен (HTTP {r.status})")
            data = await r.read()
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
        self.async_write_ha_state()
        await asyncio.sleep(2)
        await self.hass.services.async_call("button", "press", {"entity_id": btn}, blocking=True)


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, add: AddEntitiesCallback) -> None:
    hub: Hub = entry.runtime_data
    if hub.has_heating:
        add([RpFirmwareUpdate(hub)])
