#!/usr/bin/env python3
"""Значки Phosphor Icons (MIT, (c) 2023 Phosphor Icons) для LVGL 8: LV_IMG_CF_ALPHA_8BIT,
перекрашиваются стилем img_recolor. Контуры берутся из drawings.tsv (имя, -, regular, -, fill, ...).

python3 tools/gen_lv_phosphor.py <drawings.tsv> <выход.c> <префикс> <размер> имя[:fill][=своё_имя] ...
"""
import sys, subprocess, io
from PIL import Image

def load(tsv):
    d = {}
    for line in open(tsv, encoding="utf-8"):
        f = line.rstrip("\n").split("\t")
        if len(f) >= 5:
            d[f[0]] = (f[2], f[4])
    return d

def render(path_d, n):
    S = 4
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="{n*S}" height="{n*S}" viewBox="0 0 256 256"><path d="{path_d}" fill="#fff"/></svg>'
    png = subprocess.run(["rsvg-convert", "-w", str(n * S), "-h", str(n * S)], input=svg.encode(), capture_output=True, check=True).stdout
    im = Image.open(io.BytesIO(png)).convert("RGBA").split()[3]
    return im.resize((n, n), Image.BOX)

def main():
    tsv, out, pre, n = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
    d = load(tsv)
    lines = ["/* Значки Phosphor Icons (MIT License, Copyright (c) 2023 Phosphor Icons) - tools/gen_lv_phosphor.py */",
             '#include "lvgl.h"', ""]
    for spec in sys.argv[5:]:
        name, _, alias = spec.partition("=")
        name, _, style = name.partition(":")
        reg, fill = d[name]
        im = render(fill if style == "fill" else reg, n)
        data = list(im.tobytes())
        cname = f"{pre}_{alias or name}"
        lines.append(f"static const uint8_t {cname}_map[] = {{")
        for i in range(0, len(data), 32):
            lines.append("  " + ",".join(str(v) for v in data[i:i + 32]) + ",")
        lines.append("};")
        lines.append(f"const lv_img_dsc_t {cname} = {{ .header.cf = LV_IMG_CF_ALPHA_8BIT, .header.always_zero = 0, .header.reserved = 0, "
                     f".header.w = {n}, .header.h = {n}, .data_size = {n * n}, .data = {cname}_map }};")
        lines.append("")
    open(out, "w").write("\n".join(lines))

if __name__ == "__main__":
    main()
