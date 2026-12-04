#!/usr/bin/env python3
"""Генератор справочника по коду: docs/reference/*.md.

Запуск из корня репозитория:  python3 tools/gen_docs.py
Для каждой функции/класса/константы берётся комментарий над ней (или docstring) и
ссылка на строку в GitHub. Справочник пересобирается после любых правок кода.
"""
from __future__ import annotations

import ast
import os
import re

REPO = "https://github.com/nekrasovtn/heating_rp2040/blob/main/"
OUT = "docs/reference"


def link(path: str, line: int) -> str:
    return f"[{os.path.basename(path)}:{line}]({REPO}{path}#L{line})"


def comment_above(lines: list[str], i: int) -> str:
    """Комментарий // или # сразу над строкой i (0-based)."""
    out = []
    j = i - 1
    while j >= 0:
        t = lines[j].strip()
        if t.startswith("//") or (t.startswith("#") and not t.startswith("#include") and not t.startswith("#define")
                                  and not t.startswith("#if") and not t.startswith("#endif")):
            out.append(t.lstrip("/#").strip())
            j -= 1
            continue
        if t.startswith("*") or t.startswith("/*"):
            out.append(t.lstrip("/*").rstrip("*/").strip())
            j -= 1
            continue
        break
    return " ".join(reversed([o for o in out if o and not set(o) <= set("=-")]))


def trailing(line: str) -> str:
    m = re.search(r"//\s*(.*)$", line)
    return m.group(1).strip() if m else ""


# ------------------------------------------------------------------ C/C++
FUNC_RE = re.compile(r"^(?!\s*(?:if|for|while|switch|return|else)\b)\s*(?:[\w:<>,\*&~ ]+?\s+)?([~\w]+(?:::[~\w]+)?)\s*\(([^;{}]*)\)\s*(?:const)?\s*(?:override)?\s*\{")


def cpp_doc(path: str) -> str:
    with open(path, encoding="utf-8") as fh:
        lines = fh.read().split("\n")
    out = [f"## `{path}`\n"]
    head = []
    for t in lines[:25]:
        s = t.strip()
        if s.startswith("//"):
            head.append(s.lstrip("/").strip())
        elif s and not s.startswith("#"):
            break
    if head:
        out.append("> " + " ".join(h for h in head if h) + "\n")
    defs, funcs, types, fields = [], [], [], []
    cur_type = None
    for i, ln in enumerate(lines):
        s = ln.strip()
        m = re.match(r"#define\s+(\w+)\s+(.+?)(?:\s*//.*)?$", s)
        if m:
            defs.append((m.group(1), m.group(2).strip(), trailing(ln) or comment_above(lines, i), i + 1))
            continue
        m = re.match(r"(?:struct|class|enum(?: class)?)\s+(\w+)", s)
        if m and not s.endswith(";"):
            cur_type = m.group(1)
            types.append((cur_type, comment_above(lines, i), i + 1))
            continue
        m = FUNC_RE.match(ln)
        if m and not s.startswith("#") and "=" not in s.split("(")[0]:
            funcs.append((m.group(1), m.group(2).strip(), comment_above(lines, i) or trailing(ln), i + 1))
            continue
        if path.endswith(".h") and cur_type and re.match(r"[\w:<>\[\] ,\*]+\s+[\w\[\]]+(\s*=\s*[^;]+)?;", s) \
                and "(" not in s and trailing(ln):
            fields.append((cur_type, s.split("//")[0].strip().rstrip(";"), trailing(ln), i + 1))
    if defs:
        out.append("### Константы\n\n| Имя | Значение | Что это | Строка |\n|---|---|---|---|")
        for n, v, c, l in defs:
            out.append(f"| `{n}` | `{v.replace('|', '/')[:40]}` | {c.replace('|', '/')} | {link(path, l)} |")
        out.append("")
    if types:
        out.append("### Типы\n")
        for n, c, l in types:
            out.append(f"- **`{n}`** — {c or '—'} ({link(path, l)})")
        out.append("")
    if fields:
        out.append("### Поля (с комментариями)\n\n| Тип | Поле | Что это | Строка |\n|---|---|---|---|")
        for t, f, c, l in fields:
            out.append(f"| `{t}` | `{f.replace('|', '/')[:60]}` | {c.replace('|', '/')} | {link(path, l)} |")
        out.append("")
    if funcs:
        out.append("### Функции\n")
        for n, a, c, l in funcs:
            out.append(f"- **`{n}({a[:70]})`** — {c or '—'} ({link(path, l)})")
        out.append("")
    return "\n".join(out)


# ------------------------------------------------------------------ Python
def py_doc(path: str) -> str:
    with open(path, encoding="utf-8") as fh:
        src = fh.read()
    tree = ast.parse(src)
    out = [f"## `{path}`\n"]
    d = ast.get_docstring(tree)
    if d:
        out.append("> " + d.replace("\n", " ") + "\n")
    for node in tree.body:
        if isinstance(node, ast.ClassDef):
            out.append(f"- **class `{node.name}`** — {(ast.get_docstring(node) or '—').splitlines()[0]} "
                       f"({link(path, node.lineno)})")
            for sub in node.body:
                if isinstance(sub, (ast.FunctionDef, ast.AsyncFunctionDef)) and not sub.name.startswith("__"):
                    ds = (ast.get_docstring(sub) or "").splitlines()
                    out.append(f"  - `{sub.name}()` — {ds[0] if ds else '—'} ({link(path, sub.lineno)})")
        elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            ds = (ast.get_docstring(node) or "").splitlines()
            out.append(f"- **`{node.name}()`** — {ds[0] if ds else '—'} ({link(path, node.lineno)})")
        elif isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Name) \
                and node.targets[0].id.isupper():
            out.append(f"- константа `{node.targets[0].id}` ({link(path, node.lineno)})")
    out.append("")
    return "\n".join(out)


# ------------------------------------------------------------------ ESPHome YAML
def yaml_doc(path: str) -> str:
    with open(path, encoding="utf-8") as fh:
        lines = fh.read().split("\n")
    out = [f"## `{path}`\n"]
    regs, ents, sections, intervals = [], [], [], []
    for i, ln in enumerate(lines):
        s = ln.strip()
        m = re.match(r"- address:\s*(0x[0-9A-Fa-f]+)", s)
        if m:
            c = comment_above(lines, i)
            kind = "чтение+запись" if any("write_lambda" in x for x in lines[i:i + 8]) else "только чтение"
            regs.append((m.group(1), c, kind, i + 1))
        m = re.match(r"-?\s*(?:\{.*)?name:\s*\"([^\"]+)\"", s)
        if m:
            plat = ""
            for j in range(i, max(i - 4, 0), -1):
                pm = re.search(r"platform:\s*(\w+)", lines[j])
                if pm:
                    plat = pm.group(1)
                    break
            ents.append((m.group(1), plat, trailing(ln) or comment_above(lines, i), i + 1))
        if re.match(r"^[a-z_]+:\s*$", ln):
            sections.append((ln.rstrip(":"), comment_above(lines, i), i + 1))
        m = re.match(r"- interval:\s*(\S+)", s)
        if m:
            intervals.append((m.group(1), comment_above(lines, i), i + 1))
    if sections:
        out.append("### Разделы файла\n")
        for n, c, l in sections:
            out.append(f"- `{n}` — {c or '—'} ({link(path, l)})")
        out.append("")
    if regs:
        out.append("### Регистры Modbus (ESP — сервер, RP2040 — мастер)\n\n| Адрес | Назначение | Доступ RP | Строка |\n|---|---|---|---|")
        for a, c, k, l in regs:
            out.append(f"| `{a}` | {c.replace('|', '/') or '—'} | {k} | {link(path, l)} |")
        out.append("")
    if intervals:
        out.append("### Периодические задачи\n")
        for p, c, l in intervals:
            out.append(f"- каждые `{p}` — {c or '—'} ({link(path, l)})")
        out.append("")
    if ents:
        out.append("### Сущности в Home Assistant\n\n| Имя | Тип | Комментарий | Строка |\n|---|---|---|---|")
        for n, p, c, l in ents:
            out.append(f"| {n} | {p} | {c.replace('|', '/')} | {link(path, l)} |")
        out.append("")
    return "\n".join(out)


def modbus_map() -> str:
    """Таблица всех регистров REG_* из прошивки RP2040, по блокам, в порядке файла."""
    out = ["# Карта регистров Modbus — полный список\n",
           "_Сгенерировано `tools/gen_docs.py` из `#define REG_*` прошивки RP2040._\n",
           "Направление: **SET/CSET/CMD** — пишет HA (через ESP), читает RP2040; "
           "**STAT/CLIM/статусы** — пишет RP2040, читает ESP.\n"]
    root = "firmware/heating_rp2040"
    for f in sorted(os.listdir(root)):
        if not f.endswith(".h"):
            continue
        path = os.path.join(root, f)
        lines = open(path, encoding="utf-8").read().split("\n")
        rows, block = [], ""
        for i, ln in enumerate(lines):
            s2 = ln.strip()
            if s2.startswith("// ----") or s2.startswith("// ===="):
                t = s2.strip("/ -=")
                if t:
                    if rows:
                        out.extend(rows + [""])
                        rows = []
                    block = t
                continue
            m = re.match(r"#define\s+(REG_\w+)\s+(\S+)(.*)$", s2)
            if m:
                if not rows:
                    rows = [f"### {f}: {block or 'регистры'}\n", "| Регистр | Адрес | Комментарий | Строка |", "|---|---|---|---|"]
                rows.append(f"| `{m.group(1)}` | `{m.group(2)}` | {trailing(ln).replace('|', '/')} | {link(path, i + 1)} |")
        if rows:
            out.extend(rows + [""])
    return "\n".join(out)


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    groups = {
        "rp2040.md": ("Прошивка RP2040 (Arduino, arduino-pico)", "firmware/heating_rp2040",
                      (".h", ".cpp", ".ino"), cpp_doc),
        "esphome.md": ("Прошивки ESP (ESPHome): котельная и водоочистка", "esphome/boilernaya",
                       (".yaml", ".h", ".cpp"), None),
        "integration.md": ("Компонент Home Assistant (custom_components/boilernaya)",
                           "custom_components/boilernaya", (".py",), py_doc),
        "app.md": ("Приложение «Бойлерная» (боковая панель)", "boilernaya/app", (".py",), py_doc),
    }
    for fname, (title, root, exts, fn) in groups.items():
        parts = [f"# {title} — справочник по коду\n",
                 "_Сгенерировано `tools/gen_docs.py`. Ссылки ведут на строки в GitHub._\n"]
        for dirpath, dirs, files in os.walk(root):
            dirs[:] = sorted(d for d in dirs if d not in ("__pycache__", "integration"))
            for f in sorted(files):
                if not f.endswith(exts):
                    continue
                p = os.path.join(dirpath, f)
                if fn:
                    parts.append(fn(p))
                elif f.endswith(".yaml"):
                    parts.append(yaml_doc(p))
                else:
                    parts.append(cpp_doc(p))
        with open(os.path.join(OUT, fname), "w", encoding="utf-8") as fh:
            fh.write("\n".join(parts))
        print(fname, sum(len(x) for x in parts))
    with open(os.path.join(OUT, "modbus.md"), "w", encoding="utf-8") as fh:
        fh.write(modbus_map())
    with open(os.path.join(OUT, "README.md"), "w", encoding="utf-8") as fh:
        fh.write("# Справочник по коду\n\nСгенерирован `tools/gen_docs.py`. Каждая строка — ссылка на место в коде.\n\n"
                 "- [rp2040.md](rp2040.md) — прошивка RP2040: константы, типы, функции\n"
                 "- [modbus.md](modbus.md) — все регистры Modbus RP2040 ↔ ESP\n"
                 "- [esphome.md](esphome.md) — прошивки ESP: разделы, регистры, сущности HA\n"
                 "- [integration.md](integration.md) — компонент HA: классы и функции\n"
                 "- [app.md](app.md) — приложение: функции сервера и генератора\n")


if __name__ == "__main__":
    main()
