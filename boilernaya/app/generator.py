"""Сборка панелей «Отопление» и «Вода» из шаблонов под конкретный Home Assistant.

В шаблонах вместо entity_id стоят метки ⟦X:ключ⟧:
  H - контроллер отопления (ESPHome), ключ '<домен>/<имя на ESP>';
  W - плата оксидайзера («мозг» водоочистки), S - плата умягчителя;
  B - сущности интеграции «Бойлерная» (ключ из unique_id).
Метка, для которой нет сущности (нет устройства, другая версия прошивки, неактивная
зона), убирает карточку/строку/элемент, где она стоит, - панель остаётся аккуратной.
"""
from __future__ import annotations

import gzip
import json
import os
import re
from typing import Any

HERE = os.path.dirname(os.path.abspath(__file__))
MARK = re.compile(r"⟦([A-Z]+):?([^⟧]*)⟧")
ZONES = [("Z1", "Гостиная"), ("Z2", "Спальня 1"), ("Z3", "Спальня 2"), ("Z4", "Кухня"),
         ("Z5", "Санузел 1"), ("Z6", "Санузел 2"), ("Z7", "Прихожая")]
CONTAINERS = ("grid", "vertical-stack", "horizontal-stack")
GONE = object()


def load_template(name: str) -> dict:
    with gzip.open(os.path.join(HERE, "templates", f"{name}.json.gz"), "rt", encoding="utf-8") as fh:
        return json.load(fh)


def zone_keys(heat_keys, n: int) -> set[str]:
    code, name = ZONES[n - 1]
    out = set()
    for k in heat_keys:
        nm = k.split("/", 1)[1] if "/" in k else k
        if nm.startswith(f"{code} ") or nm.startswith(f"Зона {n}:") or \
                (nm.startswith("SL") and f" {name}:" in nm):
            out.add(k)
    return out


class Resolver:
    def __init__(self, maps: dict[str, dict[str, str]], inactive_zones: set[int]) -> None:
        self.maps = maps
        self.hidden: set[str] = set()
        for n in inactive_zones:
            self.hidden |= zone_keys(maps.get("H", {}).keys(), n)
        self.missing: set[str] = set()

    def entity(self, kind: str, key: str) -> str | None:
        if kind == "DROP":
            return None
        if kind == "H" and key in self.hidden:
            return None
        return self.maps.get(kind, {}).get(key)

    def text(self, s: str):
        """Подставить сущности в строку; GONE - если хоть одной нет."""
        ok = True

        def rep(m):
            nonlocal ok
            eid = self.entity(m.group(1), m.group(2))
            if eid is None:
                ok = False
                self.missing.add(f"{m.group(1)}:{m.group(2)}")
                return ""
            return eid
        out = MARK.sub(rep, s)
        return out if ok else GONE


def _empty_card(d: dict) -> bool:
    t = d.get("type")
    if t in CONTAINERS and not d.get("cards"):
        return True
    if t in ("entities", "history-graph", "statistics-graph", "glance", "logbook") and \
            "entities" in d and not d["entities"]:
        return True
    if t == "conditional" and "card" not in d and not d.get("elements"):
        return True
    return False


def clean(node: Any, r: Resolver, key: str | None = None):
    if isinstance(node, str):
        return r.text(node) if "⟦" in node else node
    if isinstance(node, list):
        out = []
        for item in node:
            c = clean(item, r)
            if c is GONE:
                if key in ("conditions", "visibility"):
                    return GONE           # без условия карточка показывалась бы всегда - убираем целиком
                continue
            out.append(c)
        return out
    if isinstance(node, dict):
        out = {}
        for k, v in node.items():
            c = clean(v, r, k)
            if c is GONE:
                if key == "optional":   # необязательные сущности карточки: нет - просто без неё
                    continue
                return GONE
            out[k] = c
        if _empty_card(out):
            return GONE
        if "cards" in out and out.get("type") == "grid" and \
                all(c.get("type") == "heading" for c in out["cards"]):
            return GONE
        return out
    return node


CONFIG_DOMAINS = {"number", "select", "switch", "time", "text", "text_info"}
HEATING_SETTINGS_VIEWS = ("Настройки", "Датчики")
WATER_SETTINGS_HEADINGS = {"Пороги уведомлений", "Оксидайзер: длительность этапов",
                           "Умягчитель: длительность этапов", "Настройки", "Уведомления",
                           "Солевой бак: настройка датчиков"}
ZONE_ICONS = ["mdi:sofa", "mdi:bed", "mdi:bed-outline", "mdi:stove", "mdi:shower", "mdi:shower-head",
              "mdi:door"]
NAME_KEYS = ("name", "heading", "title", "content", "text", "primary", "secondary")


def _refs(node, skip=("conditions", "visibility")) -> list[str]:
    """Все метки ⟦..⟧ в узле, кроме условий показа."""
    out: list[str] = []
    if isinstance(node, str):
        out += [f"{k}:{v}" for k, v in MARK.findall(node)]
    elif isinstance(node, list):
        for x in node:
            out += _refs(x, skip)
    elif isinstance(node, dict):
        for k, v in node.items():
            if k not in skip:
                out += _refs(v, skip)
    return out


# числа, которые заполняет сама интеграция (прогноз, ветер) - это показания, а не настройки
NOT_SETTINGS = {"number/Ветер 1: сейчас", "number/Ветер 2: через 2–5 ч", "number/Прогноз dT улицы",
                "number/Ветер 3: поправка температуры"}


def _is_config_ref(ref: str) -> bool:
    kind, _, key = ref.partition(":")
    return kind in ("H", "W", "S") and key.split("/", 1)[0] in CONFIG_DOMAINS and key not in NOT_SETTINGS


def _labels(node, acc: list[tuple[str, str]]) -> None:
    """(метка, подпись) для строк entities и плиток - для экрана настроек в приложении."""
    if isinstance(node, dict):
        ent = node.get("entity")
        if isinstance(ent, str) and ent.startswith("⟦") and ent.endswith("⟧"):
            ref = ent[1:-1]
            if not ref.startswith("B:settings_lock"):
                acc.append((ref, node.get("name") or ""))
        for k, v in node.items():
            if k not in ("conditions", "visibility", "entity"):
                _labels(v, acc)
    elif isinstance(node, list):
        for x in node:
            if isinstance(x, str) and x.startswith("⟦"):
                acc.append((x[1:-1], ""))
            else:
                _labels(x, acc)


def _heading(cards) -> str:
    for c in cards or []:
        if isinstance(c, dict) and c.get("type") == "heading":
            return c.get("heading", "")
    return ""


def _section_cards(section) -> list:
    if section.get("type") == "grid":
        return section.get("cards", [])
    return section.get("cards", [])


def split_settings(name: str, tpl: dict) -> tuple[dict, list[dict]]:
    """Убрать из панели настройки; вернуть (панель, группы настроек для приложения)."""
    groups: list[dict] = []

    def add_group(title: str, node) -> None:
        acc: list[tuple[str, str]] = []
        _labels(node, acc)
        seen, items = set(), []
        for ref, label in acc:
            if ref in seen or ref.startswith("B:settings_lock") or ref.startswith("DROP"):
                continue
            seen.add(ref)
            items.append({"ref": ref, "label": label})
        if items:
            for g in groups:
                if g["title"] == title:
                    g["items"] += [i for i in items if i["ref"] not in {x["ref"] for x in g["items"]}]
                    return
            groups.append({"title": title, "items": items})

    views = []
    for view in tpl.get("views", []):
        if name == "heating" and view.get("title") in HEATING_SETTINGS_VIEWS:
            for sec in view.get("sections", []):
                add_group(_heading(_section_cards(sec)) or view["title"], sec)
            continue
        if "sections" in view:
            secs = []
            for sec in view["sections"]:
                cards = _section_cards(sec)
                heads = {c.get("heading") for c in cards if isinstance(c, dict) and c.get("type") == "heading"}
                refs = _refs(sec)
                if (name == "water" and heads & WATER_SETTINGS_HEADINGS) or \
                        (refs and all(_is_config_ref(r) for r in refs)):
                    add_group(f"{view['title']}: {_heading(cards) or ''}".rstrip(": "), sec)
                    continue
                keep = []
                for c in cards:
                    r = _refs(c)
                    if r and all(_is_config_ref(x) for x in r):
                        add_group(f"{view['title']}: {_heading(cards)}".rstrip(": "), c)
                        continue
                    keep.append(c)
                sec = dict(sec)
                sec["cards"] = keep
                secs.append(sec)
            view = dict(view)
            view["sections"] = secs
        views.append(view)
    out = dict(tpl)
    out["views"] = views
    return out, groups


def _visible_when_valid(card: dict, ent_mark: str) -> dict:
    card = dict(card)
    card["visibility"] = [{"condition": "state", "entity": ent_mark, "state_not": "unavailable"},
                          {"condition": "state", "entity": ent_mark, "state_not": "unknown"}]
    return card


def normalize_heating(tpl: dict) -> dict:
    """Температуры зон: воздух и пол для всех зон; плитка видна, только когда датчик даёт значение."""
    for view in tpl.get("views", []):
        for sec in view.get("sections", []):
            cards = sec.get("cards", [])
            if not any(isinstance(c, dict) and c.get("heading") == "Температуры зон" for c in cards):
                continue
            proto_air = next((c for c in cards if "температура воздуха" in str(c.get("entity", ""))), None)
            proto_floor = next((c for c in cards if "температура пола" in str(c.get("entity", ""))), None)
            if not proto_air or not proto_floor:
                continue
            new = [c for c in cards if c.get("type") == "heading"]
            for n, (code, zname) in enumerate(ZONES, start=1):
                for kind, proto, label in (("воздуха", proto_air, "воздух"), ("пола", proto_floor, "пол")):
                    c = json.loads(json.dumps(proto, ensure_ascii=False))
                    mark = f"⟦H:sensor/{code} {zname}: температура {kind}⟧"
                    c["entity"] = mark
                    c["name"] = f"{zname}: {label}"
                    if kind == "воздуха":
                        c["icon"] = ZONE_ICONS[n - 1]
                    new.append(_visible_when_valid(c, mark))
            sec["cards"] = new
    return tpl


def hide_empty_graphs(tpl: dict) -> dict:
    """Плитки с графиком датчика показываются, только когда у датчика есть значение."""
    def walk(o):
        if isinstance(o, dict):
            if o.get("type") == "tile" and "visibility" not in o and \
                    any(isinstance(f, dict) and f.get("type") == "trend-graph" for f in o.get("features", [])):
                ent = o.get("entity", "")
                if isinstance(ent, str) and (ent.startswith("⟦H:sensor/") or ent.startswith("⟦W:sensor/")
                                             or ent.startswith("⟦S:sensor/")):
                    o["visibility"] = _visible_when_valid({}, ent)["visibility"]
            for v in o.values():
                walk(v)
        elif isinstance(o, list):
            for v in o:
                walk(v)
    walk(tpl)
    return tpl


def rename_zones(node, names: dict[int, str]):
    """Свои названия зон в подписях панели (сущности не трогаем)."""
    pairs = [(ZONES[n - 1][1], v) for n, v in names.items() if v and v != ZONES[n - 1][1]]
    if not pairs:
        return node
    rx = re.compile("|".join(re.escape(a) for a, _ in pairs))
    m = dict(pairs)

    def walk(o, key=None):
        if isinstance(o, str):
            if key in NAME_KEYS and "⟦" not in o and not o.startswith("data:"):
                return rx.sub(lambda x: m[x.group(0)], o)
            return o
        if isinstance(o, list):
            return [walk(x, key) for x in o]
        if isinstance(o, dict):
            return {k: walk(v, k) for k, v in o.items()}
        return o
    return walk(node)


def build(name: str, maps: dict[str, dict[str, str]], inactive_zones: set[int],
          zone_names: dict[int, str] | None = None) -> tuple[dict, list[str]]:
    cfg, _groups, missing = build_all(name, maps, inactive_zones, zone_names)
    return cfg, missing


def build_all(name: str, maps: dict[str, dict[str, str]], inactive_zones: set[int],
              zone_names: dict[int, str] | None = None):
    """Панель + группы настроек (для приложения) + список ненайденных сущностей."""
    tpl = load_template(name)
    if name == "heating":
        tpl = normalize_heating(tpl)
    tpl = hide_empty_graphs(tpl)
    tpl, groups = split_settings(name, tpl)
    tpl = rename_zones(tpl, zone_names or {})
    r = Resolver(maps, inactive_zones)
    views = []
    for view in tpl.get("views", []):
        v = clean(view, r)
        if v is GONE:
            continue
        if "sections" in v:
            secs = []
            for s in v["sections"]:
                cards = s.get("cards", [])
                if cards and all(c.get("type") == "heading" for c in cards):
                    continue          # остался только заголовок
                secs.append(s)
            v["sections"] = secs
            if not secs and not v.get("cards"):
                continue
            if not secs and v.get("cards"):
                del v["sections"]        # вид-панель (например «Схема»): карточка без секций
        views.append(v)
    cfg = {k: v for k, v in tpl.items() if k != "views"}
    cfg["views"] = views
    out_groups = []
    for g in groups:
        items = []
        for it in g["items"]:
            kind, _, key = it["ref"].partition(":")
            eid = r.entity(kind, key)
            if eid:
                items.append({"entity_id": eid, "label": rename_zones({"name": it["label"]}, zone_names or {})["name"]})
        if items:
            out_groups.append({"title": g["title"], "items": items})
    return cfg, out_groups, sorted(r.missing)
