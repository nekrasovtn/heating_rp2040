"""Уведомления: неисправности, тревоги, водоочистка, загрузка котла. Заменяет автоматизации."""
from __future__ import annotations

from collections.abc import Callable
from datetime import timedelta
import logging
import time
from typing import Any

from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers.event import async_call_later, async_track_state_change_event, async_track_time_interval
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import (
    CONF_ALICE_FROM,
    CONF_ALICE_VOICE,
    CONF_ALICE_VOICE_MUTED,
    CONF_ALICE_SPEAKER,
    CONF_ALICE_TO,
    CONF_LOAD_THRESHOLD,
    CONF_NOTIFY_ALERTS,
    CONF_NOTIFY_FAULTS,
    CONF_NOTIFY_LOAD,
    CONF_NOTIFY_PERSISTENT,
    CONF_NOTIFY_PHONES,
    CONF_NOTIFY_PHONES_MUTED,
    CONF_NOTIFY_TARGETS,
    CONF_NOTIFY_WATER,
    DOMAIN,
    TEMPERATURE_SLOTS,
)
from .hub import Hub
from .logic import in_window, parse_water_alert

_LOGGER = logging.getLogger(__name__)

FAULT_DELAY = 120          # неисправность держится столько секунд
LINK_DELAY = 300           # потеря связи с RP
OFFLINE_DELAY = 600        # контроллер (ESP) недоступен
LOAD_REPEAT = 12 * 3600    # уведомление о загрузке не чаще


def _water_event_parts(value: str) -> list[str] | None:
    parts = value.split("|", 2)
    return parts if len(parts) == 3 and parts[0] and parts[1] else None


class Notifier:
    def __init__(self, hub: Hub) -> None:
        self.hub = hub
        self.hass: HomeAssistant = hub.hass
        self._timers: dict[str, Any] = {}
        self._sensor_since: dict[tuple[int, str], float] = {}
        self._sensor_sent: dict[int, str] = {}
        self._last_load_note = 0.0
        self._last_water_events: dict[str, str] = {}
        self.panel_notices: list[str] = []
        self.panel_updates: list[Callable[[], None]] = []
        self._water_store = Store(self.hass, 1, f"{DOMAIN}.{hub.entry.entry_id}.water_titles", atomic_writes=True)

    # ---------------- отправка ----------------
    async def send_event(self, key: str, **values: Any) -> None:
        """Маршрут зависит от ключа события, даже если пользователь поменял текст."""
        await self.send(*self.hub.text(key, **values), event=key)

    async def send(self, title: str, message: str, speak: bool = True, *, event: str = "") -> None:
        caption = " ".join((title.strip() or message).split())[:100]
        if caption:
            notice = f"{dt_util.now():%H:%M} · {caption}"
            if not self.panel_notices or self.panel_notices[0] != notice:
                self.panel_notices[:] = [notice, *[line for line in self.panel_notices if line != notice][:4]]
                for update in self.panel_updates:
                    update()
        o = self.hub.opts
        phones = o.get(CONF_NOTIFY_PHONES, True) and event not in (o.get(CONF_NOTIFY_PHONES_MUTED) or ())
        targets = (o.get(CONF_NOTIFY_TARGETS) or ()) if phones else ()
        for target in targets:
            svc = target.split(".", 1)[-1]
            try:
                await self.hass.services.async_call("notify", svc, {"title": title, "message": message})
            except Exception as err:  # noqa: BLE001 - один получатель не должен ломать остальных
                _LOGGER.warning("Уведомление через notify.%s не отправлено: %s", svc, err)
        if o.get(CONF_NOTIFY_PERSISTENT):
            try:
                await self.hass.services.async_call(
                    "persistent_notification", "create", {"title": title, "message": message})
            except Exception as err:  # noqa: BLE001 - канал HA не должен блокировать Алису
                _LOGGER.warning("Уведомление в Home Assistant не отправлено: %s", err)
        spk = o.get(CONF_ALICE_SPEAKER)
        voice = o.get(CONF_ALICE_VOICE, True) and event not in (o.get(CONF_ALICE_VOICE_MUTED) or ())
        if speak and voice and spk and self.hass.states.get(spk):
            now = dt_util.now()
            if in_window((now.hour, now.minute), o.get(CONF_ALICE_FROM), o.get(CONF_ALICE_TO)):
                try:
                    await self.hass.services.async_call(
                        "media_player", "play_media",
                        {"entity_id": spk, "media_content_type": "text",
                         "media_content_id": f"{title}. {message}"})
                except Exception as err:  # noqa: BLE001
                    _LOGGER.warning("Озвучка через %s не удалась: %s", spk, err)

    # ---------------- подписки ----------------
    def start(self) -> None:
        hub = self.hub
        if hub.has_heating:
            # ESPHome may create the entities after HA has started. Poll
            # the refreshed local map, including states that never change.
            hub.unsubs.append(async_track_time_interval(
                self.hass, self._check_temperatures, timedelta(seconds=10)))
            faults = {eid: name for key, name in hub.active_faults().items() if (eid := hub.heat.get(key))}
            if faults:
                hub.unsubs.append(async_track_state_change_event(
                    self.hass, list(faults), lambda ev: self._on_fault(ev, faults)))
            alerts = [e for e in (hub.h("alert_water"), hub.h("alert_house")) if e]
            if alerts:
                hub.unsubs.append(async_track_state_change_event(self.hass, alerts, self._on_alert))
            link = hub.h("link_rp")
            if link:   # недоступность ESP видна по любой её сущности
                hub.unsubs.append(async_track_state_change_event(self.hass, [link], self._on_avail))
        alerts = self._water_alert_ids()
        if alerts:
            # ESPHome публикует в Alert последнее сообщение при подключении.
            changed = False
            for eid in alerts:
                state = self.hass.states.get(eid)
                if state and _water_event_parts(state.state) and self._last_water_events.get(eid) != state.state:
                    self._last_water_events[eid] = state.state
                    changed = True
            if changed:
                self.hass.async_create_task(self._save_water_data())
            hub.unsubs.append(async_track_state_change_event(self.hass, alerts, self._on_water_alert))

        # «Соль засыпана» на плате водоочистки -> умягчителю: засыпана сухая соль (следующий набор с добавкой воды)
        if hub.soft and (sf := hub.w("salt_filled")) and hub.ws("salt_added"):
            hub.unsubs.append(async_track_state_change_event(self.hass, [sf], self._on_salt_filled))

    def _water_alert_ids(self) -> list[str]:
        hub = self.hub
        return list(dict.fromkeys(eid for eid in (
            hub.w("alert") if hub.has_water else None,
            hub.ws("alert") if hub.soft else None,
        ) if eid))

    async def _save_water_data(self) -> None:
        try:
            await self._water_store.async_save({
                "titles": list(self.hub.services.get("_water_titles", [])),
                "last_events": dict(self._last_water_events),
            })
        except Exception as err:  # noqa: BLE001 - уведомление должно прийти и при ошибке записи
            _LOGGER.warning("Не удалось сохранить события водоочистки: %s", err)

    async def async_load_water_data(self) -> None:
        try:
            data = await self._water_store.async_load()
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("Не удалось прочитать события водоочистки: %s", err)
            data = None
        stored = data or {}
        titles = self.hub.services["_water_titles"] = list(stored.get("titles", []))
        self._last_water_events = dict(stored.get("last_events", {}))
        primary = self.hub.w("alert") if self.hub.has_water else None
        changed = False
        for eid in self._water_alert_ids():
            restore_titles = data is None and eid == primary
            needs_baseline = eid not in self._last_water_events
            state = self.hass.states.get(eid)
            if needs_baseline and state and _water_event_parts(state.state):
                self._last_water_events[eid] = state.state
                changed = True
                needs_baseline = False
            if not (restore_titles or needs_baseline):
                continue
            try:
                from homeassistant.components.recorder import get_instance, history

                end = dt_util.utcnow()
                states = await get_instance(self.hass).async_add_executor_job(
                    history.state_changes_during_period,
                    self.hass, end - timedelta(days=30), end, eid, True, False, 5000, False,
                )
                for item in states.get(eid, []):
                    value = item.state if hasattr(item, "state") else item.get("state", "")
                    if not (parts := _water_event_parts(value)):
                        continue
                    if needs_baseline:
                        self._last_water_events[eid] = value
                    if restore_titles and parts[1] not in titles:
                        titles.append(parts[1])
                    changed = True
            except Exception as err:  # noqa: BLE001
                _LOGGER.debug("История сообщений водоочистки недоступна: %s", err)
        if changed:
            await self._save_water_data()

    def stop(self) -> None:
        for t in self._timers.values():
            t()
        self._timers.clear()

    def _arm(self, key: str, delay: int, action) -> None:
        self._cancel(key)
        self._timers[key] = async_call_later(self.hass, delay, action)

    def _cancel(self, key: str) -> None:
        if (t := self._timers.pop(key, None)):
            t()

    # ---------------- обработчики ----------------
    async def _check_temperatures(self, _now) -> None:
        hub = self.hub
        if not hub.opts.get(CONF_NOTIFY_FAULTS):
            self._sensor_since.clear()
            self._sensor_sent.clear()
            return
        now = time.monotonic()
        for slot, (zone, kind) in enumerate(TEMPERATURE_SLOTS):
            state = hub.state(hub.h(f"text_sensor/SN Диагностика {slot}"))
            level, _, detail = (state.state if state else "").partition(" · ")
            if level == "Не назначен" or (zone and not hub.zone_active(zone)):
                self._sensor_sent.pop(slot, None)
                level = ""
            # Count time in the condition, not time since the latest
            # counter change. Missing telemetry can never confirm recovery.
            lost = level in ("Нет показаний", "Данные устарели")
            unstable = lost or level == "Нестабильно"
            def sustained(key: str, condition: bool, delay: int) -> bool:
                if not condition:
                    self._sensor_since.pop((slot, key), None)
                    return False
                return now - self._sensor_since.setdefault((slot, key), now) >= delay

            failed = sustained("lost", lost, 60)
            warning = sustained("unstable", unstable, 120)
            recovered = sustained("ok", level == "Норма", 30)
            sent = self._sensor_sent.get(slot)
            label = f"{hub.zone_name(zone)} · {kind}" if zone else kind
            name = f"{label} (SL{slot})"
            if recovered and sent:
                self._sensor_sent.pop(slot)
                await self.send_event("temperature_ok", name=name)
            elif (failed and sent != "lost") or (warning and not lost and not sent):
                self._sensor_sent[slot] = "lost" if failed else "unstable"
                await self.send_event("temperature_fault", name=name, level=level,
                                      detail=detail[:1].upper() + detail[1:] + ".")

    @callback
    def _on_fault(self, ev: Event, names: dict[str, str]) -> None:
        if not self.hub.opts.get(CONF_NOTIFY_FAULTS):
            return
        eid = ev.data["entity_id"]
        new = ev.data.get("new_state")
        key = f"fault:{eid}"
        if new and new.state == "on":
            is_link = eid == self.hub.h("link_rp")
            delay = LINK_DELAY if is_link else FAULT_DELAY

            async def fire(_now, eid=eid, delay=delay):
                self._timers.pop(key, None)
                st = self.hass.states.get(eid)
                # Keep the legacy alarms as a fallback. Avoid reporting
                # the same failed probe twice on new gateways.
                if (eid == self.hub.h("binary_sensor/Бойлер: датчик неисправен 9")
                        and self._sensor_sent.get(9) == "lost"):
                    return
                if (eid == self.hub.h("binary_sensor/Датчики подача-обратка 10")
                        and any(self._sensor_sent.get(i) == "lost" for i in (10, 11))):
                    return
                if st and st.state == "on" and self.hub.opts.get(CONF_NOTIFY_FAULTS):
                    await self.send_event("fault", name=names[eid], minutes=delay // 60)
            self._arm(key, delay, fire)
        else:
            self._cancel(key)

    @callback
    def _on_avail(self, ev: Event) -> None:
        if not self.hub.opts.get(CONF_NOTIFY_FAULTS):
            return
        new = ev.data.get("new_state")
        if new and new.state == "unavailable":
            async def fire(_now):
                self._timers.pop("offline", None)
                await self.send_event("offline")
            self._arm("offline", OFFLINE_DELAY, fire)
        else:
            self._cancel("offline")

    @callback
    def _on_alert(self, ev: Event) -> None:
        if not self.hub.opts.get(CONF_NOTIFY_ALERTS):
            return
        old, new = ev.data.get("old_state"), ev.data.get("new_state")
        if not new or new.state != "on" or (old and old.state == "on"):
            return
        hub = self.hub
        def r1(v):
            return "—" if v is None else f"{v:.1f}".replace(".", ",")
        if ev.data["entity_id"] == hub.h("alert_water"):
            self.hass.async_create_task(self.send_event("no_hot_water", temp=r1(hub.num(hub.h("boiler_temp")))))
        else:
            self.hass.async_create_task(self.send_event("house_cold", avg=r1(hub.num(hub.h("house_avg")))))

    @callback
    def _on_water_alert(self, ev: Event) -> None:
        new = ev.data.get("new_state")
        if not new or not (parts := _water_event_parts(new.state)):
            return
        eid = ev.data["entity_id"]
        if self._last_water_events.get(eid) == new.state:
            return
        self._last_water_events[eid] = new.state
        _, title, message = parts
        if eid == self.hub.w("alert"):
            seen = self.hub.services.setdefault("_water_titles", [])
            if title not in seen:
                seen.append(title)
                del seen[:-40]

        notify = bool(self.hub.opts.get(CONF_NOTIFY_WATER))
        self.hass.async_create_task(self._finish_water_event(title, message, notify))

    async def _finish_water_event(self, title: str, message: str, notify: bool) -> None:
        await self._save_water_data()
        if notify:
            key, values = parse_water_alert(title, message)
            await self.send_event(key, **values)

    @callback
    def _on_salt_filled(self, ev: Event) -> None:
        old, new = ev.data.get("old_state"), ev.data.get("new_state")
        if not old or not new or old.state == "unavailable" or new.state in ("unknown", "unavailable", "") \
                or old.state == new.state:
            return   # нажатие кнопки меняет её состояние на время нажатия; переподключение платы не считаем
        if (btn := self.hub.ws("salt_added")):
            self.hass.async_create_task(self.hass.services.async_call("button", "press", {"entity_id": btn}))

    async def check_load(self, load_pct: float | None) -> None:
        """Вызывается датчиком загрузки котла при каждом пересчёте."""
        o = self.hub.opts
        if load_pct is None or not o.get(CONF_NOTIFY_LOAD):
            return
        thr = float(o.get(CONF_LOAD_THRESHOLD) or 70)
        now = time.monotonic()
        if load_pct < thr or (self._last_load_note and now - self._last_load_note < LOAD_REPEAT):
            return
        self._last_load_note = now
        hub = self.hub
        lvl = self.hass.states.get(hub.h("power_level")) if hub.h("power_level") else None
        p = 0
        if lvl and lvl.state.split(" ")[0].isdigit():
            p = int(lvl.state.split(" ")[0])
        nxt = {3: 6, 6: 9}.get(p)
        tail = (f"Сейчас {p} кВт — стоит переключить котёл на {nxt} кВт.") if nxt \
            else (f"Котёл уже на максимальной мощности ({p} кВт)." if p else "")
        await self.send_event("load_high", load=f"{load_pct:.0f}", threshold=f"{thr:.0f}",
                              reserve=f"{max(0, 100 - load_pct):.0f}", advice=tail)
