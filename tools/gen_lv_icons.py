#!/usr/bin/env python3
"""Значки для LVGL 8 (LV_IMG_CF_ALPHA_8BIT - перекрашиваются стилем img_recolor).
Рисуются векторно (PIL, сглаживание 4x). python3 tools/gen_lv_icons.py <выход.c> <размер px>"""
import sys, math
from PIL import Image, ImageDraw

S = 4  # сглаживание

def canvas(n):
    im = Image.new("L", (n * S, n * S), 0)
    return im, ImageDraw.Draw(im)

def P(n, pts):   # точки в долях 0..1 -> пиксели
    return [(x * n * S, y * n * S) for x, y in pts]

def bez(p0, p1, p2, p3, k=16):
    out = []
    for i in range(k + 1):
        t = i / k
        a = (1 - t) ** 3; b = 3 * (1 - t) ** 2 * t; c = 3 * (1 - t) * t * t; d = t ** 3
        out.append((a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]))
    return out

def flame(n):
    im, d = canvas(n)
    # внешний язык пламени: остриё сверху, круглое основание
    pts = bez((0.52, 0.04), (0.60, 0.26), (0.86, 0.38), (0.84, 0.64)) + \
          bez((0.84, 0.64), (0.83, 0.86), (0.66, 0.96), (0.50, 0.96)) + \
          bez((0.50, 0.96), (0.32, 0.96), (0.16, 0.84), (0.16, 0.64)) + \
          bez((0.16, 0.64), (0.16, 0.48), (0.26, 0.40), (0.32, 0.30)) + \
          bez((0.32, 0.30), (0.34, 0.42), (0.40, 0.46), (0.44, 0.44)) + \
          bez((0.44, 0.44), (0.40, 0.30), (0.44, 0.14), (0.52, 0.04))
    d.polygon(P(n, pts), fill=255)
    inner = bez((0.50, 0.50), (0.56, 0.62), (0.66, 0.68), (0.64, 0.80)) + \
            bez((0.64, 0.80), (0.63, 0.90), (0.56, 0.92), (0.50, 0.92)) + \
            bez((0.50, 0.92), (0.42, 0.92), (0.36, 0.88), (0.36, 0.80)) + \
            bez((0.36, 0.80), (0.36, 0.70), (0.46, 0.64), (0.50, 0.50))
    d.polygon(P(n, inner), fill=110)
    return im

def drop(n):
    im, d = canvas(n)
    pts = []
    for i in range(0, 361, 5):
        t = math.radians(i)
        s = math.sin(t)
        r = 0.30
        x = 0.5 + r * math.cos(t) * (1 if s < 0 else (1 - s) ** 0.9)
        y = 0.62 - (0.48 * s if s > 0 else 0.30 * s)
        pts.append((x, y))
    d.polygon(P(n, pts), fill=255)
    return im

def house(n):
    im, d = canvas(n)
    d.polygon(P(n, [(0.5, 0.12), (0.92, 0.48), (0.82, 0.48), (0.82, 0.88), (0.18, 0.88), (0.18, 0.48), (0.08, 0.48)]), fill=255)
    d.rectangle(P(n, [(0.42, 0.60), (0.58, 0.88)]), fill=0)
    return im

def fan(n):
    im, d = canvas(n)
    c = (0.5 * n * S, 0.5 * n * S)
    for k in range(3):
        a0 = math.radians(k * 120)
        pts = [c]
        for i in range(0, 61, 4):
            a = a0 + math.radians(i)
            r = 0.42 * math.sin(math.radians(i * 3)) ** 0.7 if i else 0
            pts.append((c[0] + r * n * S * math.cos(a), c[1] + r * n * S * math.sin(a)))
        d.polygon(pts, fill=255)
    r = 0.10 * n * S
    d.ellipse([c[0] - r, c[1] - r, c[0] + r, c[1] + r], fill=255)
    return im

def bolt(n):
    im, d = canvas(n)
    d.polygon(P(n, [(0.58, 0.06), (0.20, 0.56), (0.46, 0.56), (0.38, 0.94), (0.80, 0.40), (0.53, 0.40)]), fill=255)
    return im

def thermo(n):
    im, d = canvas(n)
    d.rounded_rectangle(P(n, [(0.40, 0.08), (0.60, 0.70)]), radius=0.10 * n * S, fill=255)
    d.ellipse(P(n, [(0.30, 0.58), (0.70, 0.96)]), fill=255)
    d.rounded_rectangle(P(n, [(0.46, 0.16), (0.54, 0.66)]), radius=0.04 * n * S, fill=60)
    return im

def snow(n):
    im, d = canvas(n)
    c = 0.5
    for k in range(6):
        a = math.radians(k * 60)
        x1, y1 = c + 0.42 * math.cos(a), c + 0.42 * math.sin(a)
        d.line(P(n, [(c, c), (x1, y1)]), fill=255, width=int(0.08 * n * S))
        for s in (-1, 1):
            b = a + s * math.radians(40)
            xm, ym = c + 0.26 * math.cos(a), c + 0.26 * math.sin(a)
            d.line(P(n, [(xm, ym), (xm + 0.13 * math.cos(b), ym + 0.13 * math.sin(b))]), fill=255, width=int(0.07 * n * S))
    return im

def gear(n):
    im, d = canvas(n)
    c = 0.5
    pts = []
    for i in range(0, 360, 3):
        a = math.radians(i)
        r = 0.44 if (i // 15) % 3 == 0 else 0.34
        pts.append((c + r * math.cos(a), c + r * math.sin(a)))
    d.polygon(P(n, pts), fill=255)
    d.ellipse(P(n, [(0.36, 0.36), (0.64, 0.64)]), fill=0)
    return im

def pump(n):
    im, d = canvas(n)
    d.ellipse(P(n, [(0.10, 0.10), (0.90, 0.90)]), outline=255, width=int(0.10 * n * S))
    d.polygon(P(n, [(0.36, 0.28), (0.36, 0.72), (0.74, 0.50)]), fill=255)
    return im

ICONS = {"flame": flame, "drop": drop, "house": house, "fan": fan, "bolt": bolt, "thermo": thermo, "snow": snow, "gear": gear, "pump": pump}

def main():
    out, n = sys.argv[1], int(sys.argv[2])
    pre = sys.argv[3] if len(sys.argv) > 3 else "bn_ic"
    lines = ['/* Значки (A8) - tools/gen_lv_icons.py */', '#include "lvgl.h"', ""]
    for name, fn in ICONS.items():
        im = fn(n).resize((n, n), Image.LANCZOS)
        data = list(im.tobytes())
        cname = f"{pre}_{name}"
        lines.append(f"static const uint8_t {cname}_map[] = {{")
        for i in range(0, len(data), 24):
            lines.append("  " + ",".join(str(v) for v in data[i:i + 24]) + ",")
        lines.append("};")
        lines.append(f"const lv_img_dsc_t {cname} = {{ .header.cf = LV_IMG_CF_ALPHA_8BIT, .header.always_zero = 0, .header.reserved = 0, "
                     f".header.w = {n}, .header.h = {n}, .data_size = {n * n}, .data = {cname}_map }};")
        lines.append("")
    open(out, "w").write("\n".join(lines))

if __name__ == "__main__":
    main()
