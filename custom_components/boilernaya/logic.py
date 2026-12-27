"""Чистая логика без зависимостей от Home Assistant (покрыта тестами)."""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta
import math
import re
import zlib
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


def ventilation_heat_loss_w(flow_m3_h: float | None, indoor_c: float | None,
                            outdoor_c: float | None) -> float | None:
    """Рассчитать теплопотери вентиляции по текущим значениям Home Assistant."""
    try:
        flow, indoor, outdoor = float(flow_m3_h), float(indoor_c), float(outdoor_c)
    except (TypeError, ValueError):
        return None
    if not all(math.isfinite(value) for value in (flow, indoor, outdoor)) or flow < 0:
        return None
    loss = 0.335 * flow * max(0.0, indoor - outdoor)
    return loss if math.isfinite(loss) else None


# ---------------------------------------------------------------------------
# Прогноз погоды -> упреждение для RP
# ---------------------------------------------------------------------------

WIND_TO_MS = {"m/s": 1.0, "km/h": 1 / 3.6, "mph": 0.44704, "kn": 0.514444, "ft/s": 0.3048}


PRESSURE_TO_HPA = {"hPa": 1.0, "mbar": 1.0, "Pa": 0.01, "kPa": 10.0, "inHg": 33.8639, "mmHg": 1.33322, "psi": 68.9476}


def sun_elevation(lat: float, lon: float, when: datetime) -> float:
    """Высота солнца над горизонтом, градусы (упрощённые формулы NOAA, точность ~0,5°)."""
    import math
    jd = when.timestamp() / 86400.0 + 2440587.5
    d = jd - 2451545.0
    g = math.radians((357.529 + 0.98560028 * d) % 360)
    q = (280.459 + 0.98564736 * d) % 360
    lam = math.radians(q + 1.915 * math.sin(g) + 0.020 * math.sin(2 * g))
    eps = math.radians(23.439 - 0.00000036 * d)
    ra = math.degrees(math.atan2(math.cos(eps) * math.sin(lam), math.cos(lam)))
    dec = math.asin(math.sin(eps) * math.sin(lam))
    gmst = (18.697374558 + 24.06570982441908 * d) % 24
    ha = math.radians((gmst * 15 + lon - ra) % 360)
    la = math.radians(lat)
    return math.degrees(math.asin(math.sin(la) * math.sin(dec) + math.cos(la) * math.cos(dec) * math.cos(ha)))


def solar_index(elevation: float, cloud_pct: float | None) -> float:
    """Индекс солнца 0..100 %: высота солнца (100 % при 50° и выше) × прозрачность неба.
    Облачность учитывается по формуле Кастена: 100 % облаков = 25 % солнца."""
    import math
    clear = max(0.0, min(1.0, math.sin(math.radians(elevation)) / math.sin(math.radians(50))))
    c = 0.0 if cloud_pct is None else max(0.0, min(100.0, float(cloud_pct))) / 100
    return round(100 * clear * (1 - 0.75 * c ** 3.4), 1)


def lux_index(lux: float, full: float) -> float:
    """Освещённость (лк) -> индекс солнца 0..100 % (full лк = 100 %)."""
    return round(max(0.0, min(100.0, 100 * float(lux) / max(1.0, float(full)))), 1)


def temperature_c(value: Any, unit: str | None) -> float | None:
    """HA weather and sensor states can use different units."""
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        return None
    scale = str(unit or "°C").strip().upper()
    if scale in ("°C", "C", "℃"):
        return float(value)
    if scale in ("°F", "F", "℉"):
        return (value - 32) / 1.8
    if scale == "K":
        return value - 273.15
    return None


def wind_ms(value: Any, unit: str) -> float | None:
    factor = WIND_TO_MS.get(unit)
    if (factor is None or isinstance(value, bool) or not isinstance(value, (float, int))
            or not math.isfinite(value) or value < 0):
        return None
    return round(value * factor, 1)


def forecast_at(forecast: list[dict[str, Any]], now: datetime, hours: float, field: str) -> float | None:
    """Значение поля прогноза на момент now+hours (ближайший час прогноза в пределах 1 ч)."""
    best, bd = None, 1.01
    for item in forecast:
        try:
            t = datetime.fromisoformat(str(item["datetime"]).replace("Z", "+00:00"))
            if t.tzinfo is None or now.tzinfo is None:
                continue
            dd = abs((t.timestamp() - now.timestamp()) / 3600 - hours)
        except (KeyError, TypeError, ValueError, OverflowError, OSError):
            continue
        v = item.get(field)
        if dd < bd and isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v):
            best, bd = float(v), dd
    return best


def forecast_timestamp(value: Any) -> int | None:
    """Only unambiguous ISO timestamps. Local wall times may repeat during DST."""
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        if dt.tzinfo is not None:
            return int(dt.timestamp())
    except (ValueError, OverflowError, OSError):
        pass
    return None


def _hourly(rows: list[dict], at: float, key: str, current: float | None = None) -> float | None:
    """Interpolate adjacent hourly points in real time. Never extrapolate or bridge a missing hour."""
    before = after = None
    for row in rows:
        if not isinstance(row, dict):
            continue
        v = row.get(key)
        if not isinstance(v, (float, int)) or isinstance(v, bool) or not math.isfinite(v):
            continue
        t = forecast_timestamp(row.get("datetime"))
        if t is None:
            continue
        if t == at:
            return float(v)
        if t < at and (before is None or t > before[0]):
            before = (t, v)
        if t > at and (after is None or t < after[0]):
            after = (t, v)
    if before and after and after[0] - before[0] <= 3600:
        fraction = (at - before[0]) / (after[0] - before[0])
        return before[1] + fraction * (after[1] - before[1])
    # Some HA providers start with the next hour. Only the same provider's
    # current reading is a usable anchor, never the first future point twice.
    if after and after[0] - at <= 3600:
        return current
    return None


def forecast_ahead(forecast: list[dict[str, Any]], now: datetime, hours: float, wind_unit: str = "km/h",
                   temperature_unit: str = "°C", current: float | None = None
                   ) -> tuple[float | None, float | None, float | None]:
    """Температура, изменение и ветер на точном горизонте. Округление после интерполяции."""
    if now.tzinfo is None or not 1 <= hours <= 6:
        return None, None, None
    start = int(now.timestamp())
    target = start + hours * 3600
    t_now = temperature_c(_hourly(forecast, start, "temperature", current), temperature_unit)
    t_ahead = temperature_c(_hourly(forecast, target, "temperature"), temperature_unit)
    w = _hourly(forecast, target, "wind_speed")
    delta = round(t_ahead - t_now, 1) if t_now is not None and t_ahead is not None else None
    return (None if t_ahead is None else round(t_ahead, 1), delta, wind_ms(w, wind_unit))


def _wire(v: float | None, low: int, high: int) -> int:
    return round(v * 10) & 0xFFFF if v is not None and low <= v <= high else 0x7FFF


def forecast_frame(source: tuple, hours: int, received: int, issued: int, now: int,
                   delta: float | None, wind: float | None, ahead: float | None, outdoor: float | None) -> str:
    """Single ESPHome operation. Temperatures and speeds in tenths, UTC seconds."""
    tag = zlib.crc32(repr(source).encode())
    fields = (tag, hours, received, issued, now, _wire(delta, -20, 20),
              _wire(wind, 0, 60), _wire(ahead, 0, 60), _wire(outdoor, -59.9, 59.9))
    return "F1," + ",".join(map(str, fields))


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


def match_intent(text: str, extra: dict[str, list[str]] | None = None) -> str | None:
    """Намерение по тексту. extra - свои фразы пользователя (проверяются первыми)."""
    t = (text or "").lower().replace("ё", "е").strip()
    for name, phrases in (extra or {}).items():
        for ph in phrases or []:
            p = str(ph).lower().replace("ё", "е").strip()
            if p and (p == t or p in t):
                return name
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


def _num_unit(v: Any, nd: int, one: str, few: str, many: str, frac: str | None = None) -> str:
    """Число со словом в нужной форме: «3 промывки», «38 килограмм», «-4,8 градуса»."""
    if v is None:
        return "нет данных"
    x = round(float(v), nd)
    if nd and x != int(x):
        return f"{str(x).replace('.', ',')} {frac or few}"
    return f"{int(x)} {plural(int(x), one, few, many)}"


def _deg(v, nd=0):
    return _num_unit(v, nd, "градус", "градуса", "градусов", "градуса")


def _pct(v):
    return _num_unit(v, 0, "процент", "процента", "процентов")


def _rub(v):
    return _num_unit(v, 0, "рубль", "рубля", "рублей")


def _cartridge(p: Any, d: Any) -> str:
    if p is None:
        return "нет данных"
    if p <= 0:
        return "ресурс выработан, пора менять"
    s = f"осталось {_pct(p)}"
    if d is not None:
        s += f", замена через {_num_unit(d, 0, 'день', 'дня', 'дней')}"
    return s


def facts_vars(f: dict[str, Any], now: datetime) -> dict[str, str]:
    """Готовые кусочки фраз для ответов Алисы (с единицами и правильными окончаниями)."""
    zones = f.get("zones") or {}
    load = f.get("load")
    zl = [f"{n} {_deg(t, 1)}" for n, t in zones.items() if t is not None]
    al = f.get("alerts") or []
    salt = f.get("salt_level")
    return {
        "zones": ", ".join(zl) if zl else "нет данных",
        "outdoor": _deg(f.get("outdoor"), 1),
        "boiler": _deg(f.get("boiler")),
        "load": _pct(load),
        "reserve": _pct(None if load is None else max(0, 100 - load)),
        "cost_today": _rub(f.get("cost_today")),
        "cost_month": _rub(f.get("cost_month")),
        "alerts": "; ".join(al) if al else "нет, всё работает штатно",
        "salt_level": _pct(salt),
        "salt_kg": _num_unit(f.get("salt_kg"), 0, "килограмм", "килограмма", "килограмм"),
        "salt_enough": _num_unit(f.get("salt_enough"), 0, "промывку", "промывки", "промывок"),
        "salt_advice": "Пора досыпать соль." if salt is not None and salt <= 25 else "",
        "ox_next": "идёт сейчас" if f.get("ox_regen_now") else when_phrase(f.get("ox_next"), now),
        "so_next": "идёт сейчас" if f.get("so_regen_now") else when_phrase(f.get("so_next"), now),
        "bb20_in": _cartridge(f.get("bb20_in_res"), f.get("bb20_in_days")),
        "bb20_out": _cartridge(f.get("bb20_out_res"), f.get("bb20_out_days")),
    }


# Ответы Алисы по умолчанию - обычный текст с подстановками (их же видно в редакторе)
ALICE_DEFAULTS: dict[str, str] = {
    "temps": "В доме: {zones}. На улице {outdoor}.",
    "outdoor": "На улице {outdoor}.",
    "boiler": "Температура воды в бойлере: {boiler}.",
    "heating": "В доме: {zones}. За сутки котёл работал на отопление {load} времени, "
               "запас мощности {reserve}. Проблемы: {alerts}.",
    "load": "За сутки котёл работал на отопление {load} времени, запас мощности {reserve}.",
    "costs": "Отопление и горячая вода: сегодня {cost_today}, с начала месяца {cost_month}.",
    "alerts": "Проблемы: {alerts}.",
    "water_regen": "Промывка умягчителя {so_next}. Промывка оксидайзера {ox_next}.",
    "salt": "Соли в баке {salt_level}, примерно {salt_kg}, хватит на {salt_enough}. {salt_advice}",
    "filters": "Картридж на входе: {bb20_in}. Картридж на выходе: {bb20_out}.",
    "water_all": "Промывка умягчителя {so_next}, оксидайзера {ox_next}. Соли в баке {salt_level}. "
                 "Картридж на входе: {bb20_in}. Картридж на выходе: {bb20_out}.",
}


def render(tpl: str, vals: dict[str, Any]) -> str:
    """Подставить значения. Сломать нельзя: неизвестное и одиночные скобки убираются."""
    out = re.sub(r"\{([^{}]*)\}", lambda m: str(vals.get(m.group(1).strip(), "")), str(tpl or ""))
    out = " ".join(out.replace("{", "").replace("}", "").split())
    return out.replace(" .", ".").replace(" ,", ",")


def custom_answer(intent: str | None, f: dict[str, Any], now: datetime,
                  templates: dict[str, str] | None = None) -> str:
    """Ответ: свой текст пользователя или стандартный (оба - шаблоны с подстановками)."""
    if intent in ("help", None) or intent not in ALICE_DEFAULTS:
        return answer(intent, f, now)
    if intent in ("water_regen", "salt", "filters", "water_all") and not f.get("has_water"):
        return "Водоочистка не подключена."
    tpl = (templates or {}).get(intent) or ALICE_DEFAULTS[intent]
    return render(tpl, facts_vars(f, now)) or render(ALICE_DEFAULTS[intent], facts_vars(f, now))


def parse_water_alert(title: str, msg: str) -> tuple[str, dict[str, str]]:
    """Сообщение платы водоочистки -> (вид события, значения для текста)."""
    t, m = title or "", msg or ""
    num = lambda rx: (re.search(rx, m) or [None, ""])[1]  # noqa: E731
    dev = "ox" if "оксидайзер" in t.lower() else "so" if "умягчител" in t.lower() else ""
    if "Регенерация" in t and "началась" in t and dev:
        return f"water_regen_start_{dev}", {}
    if "Регенерация" in t and "завершена" in t and dev:
        return f"water_regen_end_{dev}", {"minutes": num(r"Длительность (\d+)")}
    if t.startswith("💧 Регенерация") and dev:
        return f"water_regen_soon_{dev}", {"time": num(r"ночью (\d{1,2}:\d{2})"),
                                            "left": num(r"Остаток ([\d.,]+)").replace(".", ",")}
    if "ресурс исчерпан" in t and dev:
        return f"water_zero_{dev}", {"time": num(r"Регенерация (\d{1,2}:\d{2}|—|-)"),
                                     "hours": num(r"через ~(\d+)")}
    if "КРИТИЧЕСКИ мало соли" in t or "Мало соли" in t:
        vals = {"pct": num(r"≈([\d.,]+) %"), "kg": num(r"≈([\d.,]+) кг").replace(".", ","),
                "regens": num(r"примерно на ([\d.,]+)")}
        return ("water_salt_critical" if "КРИТИЧЕСКИ" in t else "water_salt_low"), vals
    if "Замена картриджа" in t:
        where = "in" if "вход" in m else "out"
        return f"water_bb20_{where}", {"pct": num(r"осталось (\d+) %")}
    if "Нет связи с клапаном" in t:
        return ("water_nolink_ox" if m.startswith("Оксидайзер") else "water_nolink_so"), {}
    if t.startswith("Септик"):
        hour = "залповый" in t
        top = "МАКСИМАЛЬНЫЙ" in t
        vals = {"liters": num(r"ушло (\d+) л"),
                "limit": num(r"(?:максимум|лимит) \(?(\d+) л") or num(r"\((\d+) л"),
                "day": num(r"24 часа — (\d+) л")}
        return f"water_septic_{'hour' if hour else 'day'}_{'max' if top else 'warn'}", vals
    if "аварийн" in t.lower() and "солев" in t.lower():
        return "water_brine_fallback", {"message": m}
    for key, part in (("water_brine_short", "Не хватило времени набора"), ("water_brine_conc", "Концентрация раствора"),
                      ("water_brine_speed", "Скорость регенерации"), ("water_brine_draw", "не успевает засосаться"),
                      ("water_salt_sensor", "Мало соли по датчику")):
        if part in t:
            return key, {"message": m}
    if "Проверка" in t:
        return "water_test", {}
    return "water", {"title": t, "message": m}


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


# ---------------------------------------------------------------------------
# v0.2: счётчики из нескольких источников (фазы), периоды, ступень котла
# ---------------------------------------------------------------------------


class MultiAccumulator:
    """Сумма приращений нескольких счётчиков (например, три фазы котла).

    Учитываются только разумные приращения: сброс/замена счётчика и выбросы
    (больше max_step за одно обновление) пропускаются, недоступность не ломает счёт.
    При split=True приращение относится к отоплению или ГВС по текущему режиму.
    """

    def __init__(self, split: bool = False, max_step: float = 50.0) -> None:
        self.split = split
        self.max_step = max_step
        self.last: dict[str, float] = {}
        self.total = 0.0
        self.heat = 0.0
        self.dhw = 0.0

    def update(self, key: str, value: float | None, dhw_mode: bool = False) -> float:
        if value is None:
            return 0.0
        prev = self.last.get(key)
        self.last[key] = value
        if prev is None:
            return 0.0
        d = value - prev
        if d <= 0 or d > self.max_step:
            return 0.0
        self.total += d
        if self.split:
            if dhw_mode:
                self.dhw += d
            else:
                self.heat += d
        return d

    def dump(self) -> dict:
        return {"last": self.last, "total": self.total, "heat": self.heat, "dhw": self.dhw}

    def load(self, data: dict | None) -> None:
        if not data:
            return
        self.last = {k: float(v) for k, v in (data.get("last") or {}).items()}
        self.total = float(data.get("total", 0.0))
        self.heat = float(data.get("heat", 0.0))
        self.dhw = float(data.get("dhw", 0.0))


class PeriodBase:
    """Расход за сутки и месяц по растущему счётчику, с защитой от сбросов.

    Небольшой откат (перезагрузка контроллера) не считается сбросом; падение
    более чем вдвое - сброс счётчика (накопленное сохраняется); если счётчик
    вернулся к прежнему значению - это был сбой, всё восстанавливается.
    """

    def __init__(self) -> None:
        self.b: dict[str, Any] = {}

    def roll(self, tot: float | None, day: str, month: str) -> None:
        if tot is None:
            return
        b = self.b
        last = b.get("last_total")
        if last is not None:
            if b.get("reset_from") and tot >= 0.9 * b["reset_from"]:
                # счётчик вернулся к прежнему значению - это был сбой: вернуть всё вычтенное
                add = b.get("reset_sub", b["reset_from"])
                for k in ("day_total", "month_total"):
                    if k in b:
                        b[k] += add
                b.pop("reset_from", None)
                b.pop("reset_sub", None)
            elif last > 1 and tot < 0.5 * last:
                for k in ("day_total", "month_total"):
                    if k in b:
                        b[k] -= last
                # несколько сбросов подряд (0 -> 20 -> 0 -> прежнее): помним самый высокий уровень
                # и сколько всего вычли, иначе второй сброс затирал первый и прирост задваивался
                prev_from = b.get("reset_from") or 0
                b["reset_sub"] = b.get("reset_sub", prev_from) + last
                b["reset_from"] = max(prev_from, last)
        if b.get("day") != day:
            b["day"], b["day_total"] = day, tot
            b.pop("reset_from", None)
            b.pop("reset_sub", None)
        if b.get("month") != month:
            b["month"], b["month_total"] = month, tot
        b["last_total"] = tot

    def today(self, tot: float | None) -> float | None:
        return None if tot is None or "day_total" not in self.b else round(tot - self.b["day_total"], 3)

    def month(self, tot: float | None) -> float | None:
        return None if tot is None or "month_total" not in self.b else round(tot - self.b["month_total"], 3)

    def seed(self, tot: float, day: str, month: str, used_today: float | None,
             used_month: float | None) -> None:
        """Начальные значения по истории HA (сколько уже набежало с начала суток/месяца)."""
        if used_today is not None and used_today >= 0:
            self.b["day"], self.b["day_total"] = day, tot - used_today
        if used_month is not None and used_month >= 0:
            self.b["month"], self.b["month_total"] = month, tot - used_month
        self.b["last_total"] = tot


class StageDetector:
    """Ступень котла (3/6/9 кВт) по мощности фаз: сколько фаз реально греют.

    Каждая минута - замер (только пока котёл греет). Ступень = максимум числа
    нагруженных фаз за окно; меняем, когда новое значение подтвердилось дважды.
    """

    def __init__(self, kw_per_phase: float = 3.0, on_kw: float = 1.0, window: int = 30) -> None:
        self.kw_per_phase = kw_per_phase
        self.on_kw = on_kw
        self.window = window
        self.samples: list[int] = []
        self.candidate: int | None = None
        self.confirm = 0

    def sample(self, phase_kw: list[float | None], heating: bool) -> int | None:
        """Возвращает новую ступень в кВт, когда её нужно выставить, иначе None."""
        if not heating:
            return None
        n = sum(1 for p in phase_kw if p is not None and p >= self.on_kw)
        self.samples.append(n)
        if len(self.samples) > self.window:
            self.samples.pop(0)
        best = max(self.samples) if self.samples else 0
        if best <= 0:
            return None
        if best == self.candidate:
            self.confirm += 1
        else:
            self.candidate, self.confirm = best, 1
        return int(best * self.kw_per_phase) if self.confirm >= 2 else None


def count_recent(timestamps: list[float], now: float, days: float = 30) -> int:
    lim = now - days * 86400
    return sum(1 for t in timestamps if t >= lim)
