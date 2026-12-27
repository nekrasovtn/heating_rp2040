"""Hydraulic design v1. A project is metadata, never a command to equipment."""
from __future__ import annotations

import hashlib
import json

KEY = "hydraulic_project"
FIELDS = {
    "source": ("gas", "electric"),
    "control": ("contact", "ot"),
    "pump": ("internal", "external"),
    "layout": ("radiators", "floor", "mixed"),
    "dhw": ("none", "combi", "valve", "pumps"),
    "mixer": ("none", "passive", "three_point", "analog"),
    "coil": ("none", "shared", "separate", "constant"),
    "link": ("none", "modbus", "wifi"),
}


def context(options):
    disabled = options.get("inactive_zones") or []
    if not isinstance(disabled, (list, tuple, set)):
        raise ValueError("Проверьте список зон.")
    inactive = {str(n) for n in disabled}
    modular = options.get("system") == "modular"
    modules = options.get("modules")
    ot = modules.get("ot") if isinstance(modules, dict) else None
    return {"zones": [i for i in range(1, 8) if str(i) not in inactive],
            "modular": modular, "ot": modular and isinstance(ot, dict) and ot.get("on") is True}


def _require(ok, message):
    if not ok:
        raise ValueError(message)


def compile_plan(plan, options):
    """Compile exactly one distribution group per active zone. No inferred wiring."""
    ctx = context(options)
    _require(isinstance(plan, dict) and type(plan.get("v")) is int and plan["v"] == 1,
             "Версия схемы не поддерживается.")
    _require(set(plan) == set(FIELDS) | {"v", "floor", "floorMax", "stroke", "post", "restart", "priority"},
             "Неполная схема или неизвестные поля.")
    for key, values in FIELDS.items():
        _require(plan[key] in values, "Проверьте выбранное оборудование.")
    _require(ctx["zones"], "Сначала включите хотя бы одну зону отопления.")
    floor = plan["floor"]
    _require(isinstance(floor, list) and len(floor) <= 7
             and all(type(n) is int and n in ctx["zones"] for n in floor) and len(set(floor)) == len(floor),
             "Проверьте номера зон тёплого пола.")
    radiators = sorted(set(ctx["zones"]) - set(floor))
    layout = "mixed" if floor and radiators else "floor" if floor else "radiators"
    _require(layout == plan["layout"], "В смешанной схеме нужны зоны обоих типов. Проверьте распределение комнат.")
    _require(plan["control"] != "ot" or (ctx["ot"] and plan["source"] == "gas"),
             "Для OpenTherm выберите газовый котёл и модуль OpenTherm в составе системы.")
    _require((plan["coil"] == "none") == (plan["link"] == "none"),
             "Выберите связь с водяным калорифером.")
    _require((layout == "mixed") == (plan["mixer"] != "none"),
             "Для смешанной схемы нужен отдельный узел подмеса пола.")
    _require(plan["dhw"] != "pumps" or plan["pump"] == "external",
             "В схеме с двумя насосами нужен отдельный насос отопления.")
    tank = plan["dhw"] in ("valve", "pumps")
    for key, lo, hi, label, present in (
        ("floorMax", 25, 50, "Предел подачи пола, °C", bool(floor)),
        ("stroke", 10, 600, "Время хода привода, с", plan["mixer"] == "three_point"),
        ("priority", 1, 120, "Приоритет ГВС, мин", tank),
        ("post", 0, 900, "Выбег насоса, с", True),
        ("restart", 0, 3600, "Пауза источника, с", True),
    ):
        value = plan[key]
        _require(type(value) is int and (lo <= value <= hi if present else value == 0),
                 f"{label} · допустимо {lo}–{hi}" if present else f"{label} · параметр лишний")
    groups = []
    checks = ["Минимальный проток при закрытии последней зоны и на выбеге",
              "Датчик подачи, обратка, блокировка источника и независимая защита от перегрева"]
    if radiators:
        groups.append({"id": "radiators", "title": "Радиаторы", "zones": radiators, "note": "Прямая подача"})
    if floor:
        note = {"none": "Прямая подача", "passive": "Термостатический подмес",
                "three_point": f"Привод · {plan['stroke']} с", "analog": "Подмес 0–10 В"}[plan["mixer"]]
        groups.append({"id": "floor", "title": "Тёплый пол", "zones": sorted(floor),
                       "note": f"{note} · до {plan['floorMax']} °C"})
        checks.append("Датчик подачи пола и независимый ограничитель температуры")
        if layout == "mixed":
            checks.append("Вторичный насос, датчик после смесителя и отсечение горячей воды при отказе")
        else:
            checks.append("Ограничение температуры самим источником и защита пола после ГВС")
    if tank:
        checks.append("Датчик бака, защита от ожогов и подтверждение пути ГВС")
    if plan["mixer"] == "three_point":
        checks.append("Два взаимно блокируемых выхода привода и проверка времени хода")
    if plan["mixer"] == "analog":
        checks.append("Отдельный аналоговый выход 0–10 В и безопасное положение при обрыве")
    if plan["pump"] == "internal":
        checks.append("Возможность предварительного запуска насоса и подтверждения протока до запроса тепла")
    if plan["dhw"] == "valve":
        checks.append("Подтверждение обоих положений трёхходового клапана")
    if plan["dhw"] == "pumps":
        checks.append("Взаимная блокировка насосов отопления и бойлера, обратные клапаны")
    if plan["coil"] != "none":
        checks.append("Калорифер только для наблюдения. Проверить проток, обратку, защиту от замерзания и обрыв связи")
    def mask(zones):
        return sum(1 << (n - 1) for n in zones)

    return {
        "groups": groups, "checks": checks, "simulationOnly": True,
        "source": ("Газовый" if plan["source"] == "gas" else "Электрический") + " котёл · "
                  + ("OpenTherm" if plan["control"] == "ot" else "контакт"),
        "pump": "Насос котла" if plan["pump"] == "internal" else "Внешний насос",
        "dhw": {"none": "Без ГВС", "combi": "ГВС внутри котла", "valve": "Бак · трёхходовой",
                "pumps": "Бак · два насоса"}[plan["dhw"]],
        "coil": {"none": "", "constant": "Постоянный проток", "shared": "Общий насос",
                 "separate": "Свой насос"}[plan["coil"]] + {"none": "", "modbus": " · Modbus", "wifi": " · Wi-Fi"}[plan["link"]],
        "model": {"radiators": mask(radiators), "floor": mask(floor), "maxC": plan["floorMax"],
                  "external": plan["pump"] == "external", "dhw": plan["dhw"],
                  "postSec": plan["post"], "restartSec": plan["restart"], "prioritySec": 60*plan["priority"]},
    }


def snapshot(device, options):
    project = options.get(KEY) or {}
    ctx = context(options)
    revision = hashlib.sha256(json.dumps([device, ctx, project], sort_keys=True).encode()).hexdigest()[:20]
    result = {"revision": revision, **ctx, "fuel": "gas" if options.get("boiler_fuel") == "gas" else "electric",
              "connected": bool(device), "status": "empty"}
    if not project:
        return result
    result["status"] = "stale"
    if not isinstance(project, dict) or not device or device != project.get("device") or ctx != project.get("context"):
        return result
    try:
        graph = compile_plan(project.get("plan"), options)
    except ValueError:
        return result
    return {**result, "status": "saved", "plan": project["plan"], "graph": graph}


def change(device, options, request, before):
    """Return one atomic options patch. Compare against pre-edit context for setup."""
    _require(isinstance(request, dict) and "plan" in request and
             request.get("revision") == before["revision"],
             "Схема или состав оборудования изменились. Откройте мастер заново.")
    plan = request["plan"]
    if plan is None:
        return {KEY: None}
    _require(device, "Сначала подключите контроллер отопления.")
    compile_plan(plan, options)
    return {KEY: {"device": device, "context": context(options), "plan": plan}}
