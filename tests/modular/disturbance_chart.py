"""Plot matched means from the disturbance report. Output is a standalone SVG."""
import csv
from pathlib import Path
from statistics import mean

versions = ("7.4.5", "7.4.6")
colors = ("#a9b8d0", "#64e1ce")
with (Path(__file__).resolve().parents[2] / "docs/heating-disturbances.csv").open() as f:
    data = [r for r in csv.DictReader(f) if r["start_min"] == "1080" and r["firmware"] in versions]

print('''<svg xmlns="http://www.w3.org/2000/svg" width="1040" height="700" viewBox="0 0 1040 700">
<title>Отопление · сравнение вечерних событий в 7.4.5 и 7.4.6</title>
<rect width="1040" height="700" rx="26" fill="#101c2c"/>
<g font-family="DejaVu Sans, sans-serif" fill="#f3f7ff" font-size="16">
<text x="44" y="58" font-weight="bold" font-size="30">Что меняется после вечернего нагрева</text>
<text x="44" y="93" fill="#bdcde2">18 пар на строку · 3 дома × 3 режима × 2 серии · уставка 21 °C · начало в 18 часов</text>
<text x="44" y="154">Условие</text>
<text x="276" y="154">Средняя ошибка за неделю, °C</text>
<text x="692" y="154">Минимум за 12 ч после, °C</text>
<text x="276" y="178" fill="#b9c9de" font-size="14">Чем короче полоса, тем точнее</text>''')
for i, version in enumerate(versions):
    x = 706 + 174*i
    print(f'<text x="{x}" y="178" fill="{colors[i]}" font-weight="bold">{version}</text>')
for i, (key, title) in enumerate((
        ("baseline", "Без события"), ("family", "Четыре человека"), ("guests", "Гости"),
        ("cooking", "Готовка"), ("dinner", "Ужин и готовка"), ("fireplace", "Камин"),
        ("stove_near_probe", "Плита у датчика"), ("window", "Открытое окно"))):
    y = 222 + 54*i
    print(f'<path d="M44 {y-28}h952" stroke="#29394d"/>')
    print(f'<text x="44" y="{y+5}">{title}</text>')
    for j, version in enumerate(versions):
        rows = [r for r in data if r["firmware"] == version and r["event"] == key]
        assert len(rows) == 18
        error = mean(float(r["MAE_C"]) for r in rows)
        low = mean(float(r["low_after_C"]) for r in rows)
        width = round(error*890, 2)
        at = y-11 + 21*j
        print(f'<rect x="276" y="{at-5}" width="{width}" height="10" rx="5" fill="{colors[j]}"/>')
        label = f"{error:.3f}".replace(".", ",")
        print(f'<text x="{286+width}" y="{at+5}" font-size="14" fill="{colors[j]}">{label}</text>')
        value = f"{low:.2f}".replace(".", ",")
        print(f'<text x="{706+174*j}" y="{y+6}" fill="{colors[j]}" font-size="18">{value}</text>')
    print(f'<path d="M793 {y}h34m-6 -6l6 6 -6 6" fill="none" stroke="#8292af"/>')
print('''<text x="44" y="663" fill="#bdcde2" font-size="15">Показаны средние по сериям. Минимум рассчитан по воздуху комнаты, без локальной ошибки датчика.</text>
</g></svg>''')
