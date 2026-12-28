"""python3 tests/modular/weather.py --chart | python3 tests/modular/gains_chart.py > /tmp/gains.svg"""
from collections import defaultdict
import csv
import sys
import re
from pathlib import Path

config = Path(__file__).resolve().parents[2] / "firmware/heating_rp2040/config.h"
version = ".".join(re.search(r"#define FW_VERSION_CODE (\d+)", config.read_text())[1])


traces = defaultdict(list)
for row in csv.DictReader(sys.stdin):
    traces[row["event"]].append(row)

print('''<svg xmlns="http://www.w3.org/2000/svg" width="1040" height="1180" viewBox="0 0 1040 1180">
<title>Температура и запрос котлу при разовых притоках тепла</title>
<rect width="1040" height="1180" rx="24" fill="#101c2c"/>
<g font-family="DejaVu Sans, sans-serif" fill="#f3f7ff" font-size="16">
<text x="44" y="52" font-weight="bold" font-size="29">Один вечер в доме со средней инерцией</text>
<text x="44" y="85" fill="#c2d1e5">Одна комната · 21 °C · автогоризонт · окно 30 мин · старт события в 18 часов</text>
<path d="M44 120h36" stroke="#64dded" stroke-width="4"/><text x="90" y="126">Воздух в комнате</text>
<path d="M284 120h36" stroke="#aec0d9" stroke-width="3" stroke-dasharray="6 4"/>
<text x="330" y="126">Без события</text>
<rect x="492" y="110" width="28" height="18" fill="#ffb571" opacity=".45"/>
<text x="532" y="126">Действие события</text>
<path d="M737 120h36" stroke="#64dded" stroke-width="7"/><text x="787" y="126">Запрос котлу</text>''')

for index, (key, title, minutes) in enumerate((
        ("family", "Четыре человека · 320 Вт на 4 ч", 240),
        ("cooking", "Готовка · 1,8 кВт на 90 мин", 90),
        ("fireplace", "Камин · 3 кВт на 3 ч", 180),
        ("sun_on_probe", "Показания датчика завышены на 2 °C в течение часа", 60))):
    rows = traces[key]
    assert [int(r["minute"]) for r in rows] == list(range(1020, 1861))
    low, high = (20, 23) if key == "fireplace" else (20.25, 21.5)
    temps = [float(r["room"]) for r in rows]
    assert min(temps) >= low and max(temps) <= high
    span = f"{min(temps):.2f} – {max(temps):.2f} °C".replace(".", ",")
    print(f'<g transform="translate(0 {148+index*245})">')
    print('<rect x="26" width="988" height="232" rx="18" fill="#192a40"/>')
    print(f'<text x="46" y="33" font-weight="bold" font-size="19">{title}</text>')
    print(f'<text x="974" y="33" text-anchor="end" fill="#64dded">{span}</text>')
    print(f'<rect x="172" y="52" width="{minutes}" height="145" fill="#ffb571" opacity=".16"/>')

    def y(temp):
        return 164-112*(temp-low)/(high-low)

    for t in ([20, 21, 22, 23] if low == 20 else [20.5, 21, 21.5]):
        print(f'<path d="M112 {y(t):.1f}h840" stroke="#415472"/>')
        print(f'<text x="96" y="{y(t)+5:.1f}" text-anchor="end" fill="#b9c9de">{str(t).replace(".", ",")}°</text>')
    for i in [0, 1, 3, 5, 7, 9, 11, 13, 14]:
        x = 112+60*i
        print(f'<path d="M{x} 52v145" stroke="#869bbb" stroke-opacity=".16"/>')
        print(f'<text x="{x}" y="218" text-anchor="middle" fill="#b9c9de" font-size="14">{(17+i)%24:02}:00</text>')
    for field, request, color, dash, pos in [
            ("reference", "baseline", "#aec0d9", 'stroke-dasharray="7 5"', 192),
            ("room", "request", "#64dded", "", 180)]:
        points = " ".join(f'{112+i},{y(float(rows[i][field])):.1f}' for i in range(0, 841, 4))
        print(f'<polyline points="{points}" stroke="{color}" stroke-width="2.8" {dash} fill="none"/>')
        ticks = "".join(f"M{112+i} {pos}h1" for i, row in enumerate(rows[:-1]) if row[request] == "1")
        print(f'<path d="{ticks}" stroke="{color}" stroke-width="7"/>')
    print('</g>')
print(f'''<text x="44" y="1155" fill="#b9c9de">Модель {version} · Полосы под графиком показывают команду отопления. У камина своя шкала.</text>
</g></svg>''')
