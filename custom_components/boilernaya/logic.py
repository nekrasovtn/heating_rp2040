"""Чистая логика без зависимостей от Home Assistant (покрыта тестами)."""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta
import re
from typing import Any, Iterable

# ---------------------------------------------------------------------------
# Доля времени «включено» за скользящее окно (загрузка котла за 24 ч)
# ---------------------------------------------------------------------------


@dataclass
class OnTimeWindow:
    """Хранит интервалы «включено» и считает долю времени за окно."""

    window: timedelta = timedelta(hours=24)
    intervals: list[list[float]] = field(default_factory=list)  # [[start_ts, end_ts|None], ...]

    def set(self, ts: float, on: bool) -> None:
        last_open = bool(self.intervals) and self.intervals[-1][1] is None
        if on and not last_open:
            self.intervals.append([ts, None])
        elif not on and last_open:
            self.intervals[-1][1] = ts

    def fraction(self, now: float) -> float:
        start = now - self.window.total_seconds()
        total = 0.0
        for s, e in self.intervals:
            e2 = now if e is None else e
            a, b = max(s, start), min(e2, now)
            if b > a:
                total += b - a
        return total / self.window.total_seconds()

    def prune(self, now: float) -> None:
        start = now - self.window.total_seconds()
        self.intervals = [iv for iv in self.intervals if iv[1] is None or iv[1] > start]

    def dump(self) -> list[list[float]]:
        return [list(iv) for iv in self.intervals]

    def load(self, data: Iterable[Iterable[Any]]) -> None:
        self.intervals = [[float(s), (None if e is None else float(e))] for s, e in data]


def heating_on(demand_on: bool, dhw_charging: bool) -> bool:
    """Котёл греет дом: есть запрос тепла и бойлер не заряжается."""
    return demand_on and not dhw_charging


# ---------------------------------------------------------------------------
# Прогноз погоды -> упреждение для RP
# ---------------------------------------------------------------------------

WIND_TO_MS = {"m/s": 1.0, "km/h": 1 / 3.6, "mph": 0.44704, "kn": 0.514444, "ft/s": 0.3048}


def forecast_inputs(forecast: list[dict[str, Any]], now: datetime, wind_unit: str = "km/h"
                    ) -> tuple[float | None, float | None]:
    """(ожидаемое изменение улицы через 2–5 ч, ветер через 2–5 ч в м/с).

    Изменение считается как среднее прогноза на 2–5 ч минус прогноз «сейчас» (ближайший
    час), чтобы не зависеть от расхождения прогноза с уличным датчиком.
    """
    k = WIND_TO_MS.get(wind_unit, 1.0)
    cur, cur_d = None, 99.0
    temps, winds = [], []
    for item in forecast:
        try:
            t = datetime.fromisoformat(str(item["datetime"]).replace("Z", "+00:00"))
        except (KeyError, ValueError):
            continue
        d = (t - now).total_seconds() / 3600
        temp = item.get("temperature")
        if isinstance(temp, (int, float)):
            if abs(d) < cur_d and -1.5 < d < 1.5:
                cur, cur_d = float(temp), abs(d)
            if 2 <= d <= 5:
                temps.append(float(temp))
        ws = item.get("wind_speed")
        if isinstance(ws, (int, float)) and 2 <= d <= 5:
            winds.append(float(ws) * k)
    delta = round(sum(temps) / len(temps) - cur, 1) if len(temps) >= 3 and cur is not None else None
    wind = round(sum(winds) / len(winds), 1) if len(winds) >= 3 else None
    return delta, wind


# ---------------------------------------------------------------------------
# Счётчик энергии из внешнего источника: деление на отопление / ГВС
# ---------------------------------------------------------------------------


@dataclass
class EnergySplit:
    heat: float = 0.0
    dhw: float = 0.0
    last_total: float | None = None

    def update(self, total: float | None, dhw_mode: bool) -> None:
        """total - показание счётчика (кВт·ч, растёт). Приращение относим к текущему режиму."""
        if total is None:
            return
        if self.last_total is None or total < self.last_total or total - self.last_total > 50:
            self.last_total = total          # первый замер / сброс / замена счётчика / выброс
            return
        delta = total - self.last_total
        self.last_total = total
        if dhw_mode:
            self.dhw += delta
        else:
            self.heat += delta


# ---------------------------------------------------------------------------
# Тихие часы (озвучка Алисой)
# ---------------------------------------------------------------------------


def in_window(now_hm: tuple[int, int], start: str, end: str) -> bool:
    """Попадает ли время в окно [start, end) (через полночь тоже)."""
    def p(s: str) -> int:
        hh, mm = (s or "00:00").split(":")[:2]
        return int(hh) * 60 + int(mm)
    n = now_hm[0] * 60 + now_hm[1]
    a, b = p(start), p(end)
    if a == b:
        return True
    return a <= n < b if a < b else (n >= a or n < b)


# ---------------------------------------------------------------------------
# Алиса: распознавание вопроса и ответ
# ---------------------------------------------------------------------------

INTENTS: list[tuple[str, list[str]]] = [
    ("water_all", ["как вода", "что с водой", "водоочист"]),
    ("water_regen", ["промыв", "регенерац"]),
    ("salt", ["сол"]),
    ("filters", ["фильтр", "картридж"]),
    ("costs", ["потрат", "стоим", "деньг", "рубл", "сколько стоит"]),
    ("load", ["загруз", "запас", "мощност"]),
    ("boiler", ["бойлер", "горяч"]),
    ("outdoor", ["улиц", "на улице", "снаружи"]),
    ("alerts", ["пробле", "авари", "неисправ", "тревог", "всё ли в порядке", "все ли в порядке"]),
    ("temps", ["температур", "градус", "тепло ли", "холодно", "в доме"]),
    ("heating", ["отоплен", "как дом", "котёл", "котел"]),
    ("help", ["помощ", "что ты умеешь", "что умеешь"]),
]


def match_intent(text: str) -> str | None:
    t = (text or "").lower().replace("ё", "е")
    for name, keys in INTENTS:
        for k in keys:
            if k.replace("ё", "е") in t:
                return name
    return None


MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа",
          "сентября", "октября", "ноября", "декабря"]


def when_phrase(dt: datetime | None, now: datetime) -> str:
    if dt is None:
        return "неизвестно"
    days = (dt.date() - now.date()).days
    day = {0: "сегодня", 1: "завтра", 2: "послезавтра"}.get(days, f"{dt.day} {MONTHS[dt.month - 1]}")
    return f"{day} в {dt.hour}:{dt.minute:02d}"


def _r(v: Any, nd: int = 0) -> str:
    if v is None:
        return "нет данных"
    x = round(float(v), nd)
    return str(int(x)) if nd == 0 else str(x).replace(".", ",")


def plural(n: int, one: str, few: str, many: str) -> str:
    n = abs(int(n))
    if n % 10 == 1 and n % 100 != 11:
        return one
    if 2 <= n % 10 <= 4 and not 12 <= n % 100 <= 14:
        return few
    return many


def answer(intent: str | None, f: dict[str, Any], now: datetime) -> str:
    """Текст ответа по намерению. f - словарь фактов (значения уже числа/даты/строки)."""
    if intent == "water_all":
        return " ".join([answer("water_regen", f, now), answer("salt", f, now), answer("filters", f, now)])
    if intent == "water_regen":
        if not f.get("has_water"):
            return "Водоочистка не подключена."
        so = "идёт сейчас" if f.get("so_regen_now") else when_phrase(f.get("so_next"), now)
        ox = "идёт сейчас" if f.get("ox_regen_now") else when_phrase(f.get("ox_next"), now)
        return f"Промывка умягчителя {so}. Промывка оксидайзера {ox}."
    if intent == "salt":
        p = f.get("salt_level")
        if p is None:
            return "Данных по соли нет."
        s = f"Соли в баке {_r(p)} процентов"
        if f.get("salt_kg") is not None:
            s += f", примерно {_r(f['salt_kg'])} килограмм"
        if f.get("salt_enough") is not None:
            n = int(round(f["salt_enough"]))
            s += f", хватит на {n} {plural(n, 'промывку', 'промывки', 'промывок')}"
        s += "."
        if p <= 25:
            s += " Пора досыпать соль."
        return s
    if intent == "filters":
        parts = []
        for name, pk, dk in (("Картридж на входе", "bb20_in_res", "bb20_in_days"),
                             ("Картридж на выходе", "bb20_out_res", "bb20_out_days")):
            p = f.get(pk)
            if p is None:
                parts.append(f"{name}: нет данных.")
            elif p <= 0:
                parts.append(f"{name}: ресурс выработан, пора менять.")
            else:
                d = f.get(dk)
                tail = f", замена через {int(d)} {plural(int(d), 'день', 'дня', 'дней')}" if d is not None else ""
                parts.append(f"{name}: осталось {_r(p)} процентов{tail}.")
        return " ".join(parts)
    if intent == "outdoor":
        return f"На улице {_r(f.get('outdoor'), 1)} градусов." if f.get("outdoor") is not None else "Нет данных об улице."
    if intent == "boiler":
        return (f"Вода в бойлере {_r(f.get('boiler'))} градусов."
                if f.get("boiler") is not None else "Нет данных о бойлере.")
    if intent == "temps":
        zones = f.get("zones") or {}
        parts = [f"{n} {_r(t, 1)}" for n, t in zones.items() if t is not None]
        s = ("В доме: " + ", ".join(parts) + " градусов.") if parts else "Датчиков температуры в комнатах нет."
        if f.get("outdoor") is not None:
            s += f" На улице {_r(f['outdoor'], 1)}."
        return s
    if intent == "load":
        l = f.get("load")
        if l is None:
            return "Загрузка котла ещё считается."
        return (f"За сутки котёл работал на отопление {_r(l)} процентов времени, "
                f"запас мощности {_r(max(0, 100 - l))} процентов.")
    if intent == "costs":
        t, m = f.get("cost_today"), f.get("cost_month")
        if t is None and m is None:
            return "Стоимость не считается: не задан тариф."
        s = []
        if t is not None:
            s.append(f"сегодня {_r(t)} рублей")
        if m is not None:
            s.append(f"с начала месяца {_r(m)} рублей")
        return "Отопление и горячая вода: " + ", ".join(s) + "."
    if intent == "alerts":
        al = f.get("alerts") or []
        return ("Проблем нет, всё работает штатно." if not al
                else "Есть проблемы: " + "; ".join(al) + ".")
    if intent == "heating":
        return " ".join([answer("temps", f, now), answer("load", f, now), answer("alerts", f, now)])
    if intent == "help":
        return ("Спросите: какая температура в доме, сколько на улице, как бойлер, когда промывка, "
                "сколько соли, как фильтры, какой запас мощности котла, сколько потратили, есть ли проблемы.")
    return "Не поняла вопрос. Скажите «помощь», чтобы узнать, что можно спросить."


def parse_esp_datetime(value: str | None) -> datetime | None:
    """Разбор даты из текстового сенсора ESP ('2026-11-28 05:40' / ISO)."""
    if not value or value in ("unknown", "unavailable", "—"):
        return None
    v = value.strip().replace("T", " ")
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})[ ](\d{1,2}):(\d{2})", v)
    if m:
        y, mo, d, hh, mm = map(int, m.groups())
        return datetime(y, mo, d, hh, mm)
    m = re.match(r"(\d{1,2})\.(\d{1,2})\.(\d{4})[ ,]+(\d{1,2}):(\d{2})", v)
    if m:
        d, mo, y, hh, mm = map(int, m.groups())
        return datetime(y, mo, d, hh, mm)
    return None
