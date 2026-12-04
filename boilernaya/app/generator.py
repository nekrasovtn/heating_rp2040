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
                return GONE
            out[k] = c
        if _empty_card(out):
            return GONE
        if "cards" in out and out.get("type") == "grid" and \
                all(c.get("type") == "heading" for c in out["cards"]):
            return GONE
        return out
    return node


def build(name: str, maps: dict[str, dict[str, str]], inactive_zones: set[int]) -> tuple[dict, list[str]]:
    tpl = load_template(name)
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
            if not secs:
                continue
        views.append(v)
    cfg = {k: v for k, v in tpl.items() if k != "views"}
    cfg["views"] = views
    return cfg, sorted(r.missing)
