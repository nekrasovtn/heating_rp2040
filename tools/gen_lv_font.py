#!/usr/bin/env python3
"""Шрифт для LVGL 8 (lv_font_fmt_txt, 4 бита) из TTF/OTF - с кириллицей (встроенные шрифты LVGL её не имеют).

python3 tools/gen_lv_font.py <файл шрифта> <размер px> <имя> <выход.c> [символы]
символы: "full" (латиница, кириллица, °, −, …) или строка нужных символов (например цифры для крупного шрифта).
[возможности OpenType]: через запятую, например tnum (цифры одинаковой ширины).
Шрифт Inter - SIL Open Font License.
"""
import sys
from PIL import Image, ImageDraw, ImageFont

FULL = [(0x20, 0x7E), (0xAB, 0xAB), (0xB0, 0xB0), (0xB7, 0xB7), (0xBB, 0xBB), (0x401, 0x401), (0x410, 0x44F), (0x451, 0x451), (0x2013, 0x2014), (0x2026, 0x2026), (0x2192, 0x2192), (0x2212, 0x2212)]


def ranges_of(chars):
    cps = sorted(set(ord(c) for c in chars))
    out = []
    for c in cps:
        if out and out[-1][1] == c - 1:
            out[-1] = (out[-1][0], c)
        else:
            out.append((c, c))
    return out


def main():
    path, size, name, out = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4]
    chars = sys.argv[5] if len(sys.argv) > 5 else "full"
    feats = [f for f in (sys.argv[6] if len(sys.argv) > 6 else "").split(",") if f]   # напр. tnum - цифры одной ширины
    rng = FULL if chars == "full" else ranges_of(" " + chars)
    font = ImageFont.truetype(path, size, layout_engine=ImageFont.Layout.RAQM if feats else ImageFont.Layout.BASIC)
    kw = {"features": feats} if feats else {}
    ascent, descent = font.getmetrics()
    bits = []            # непрерывный поток 4-битных значений
    dsc = ["    {.bitmap_index = 0, .adv_w = 0, .box_w = 0, .box_h = 0, .ofs_x = 0, .ofs_y = 0} /* id = 0 reserved */"]
    cmaps = []
    gid = 1
    for a, b in rng:
        cmaps.append((a, b - a + 1, gid))
        for cp in range(a, b + 1):
            ch = chr(cp)
            adv = font.getlength(ch, **kw)
            x0, y0, x1, y1 = font.getbbox(ch, anchor="ls", **kw)
            w, h = max(0, x1 - x0), max(0, y1 - y0)
            start = len(bits) // 2
            if w and h:
                img = Image.new("L", (w, h), 0)
                ImageDraw.Draw(img).text((-x0, -y0), ch, font=font, fill=255, anchor="ls", **kw)
                px = img.load()
                for yy in range(h):
                    for xx in range(w):
                        bits.append(px[xx, yy] >> 4)
            if len(bits) % 2:
                bits.append(0)    # глиф начинается с целого байта
            dsc.append(f"    {{.bitmap_index = {start}, .adv_w = {int(round(adv * 16))}, .box_w = {w}, .box_h = {h}, "
                       f".ofs_x = {x0}, .ofs_y = {-y1}}} /* U+{cp:04X} */")
            gid += 1
    data = bytes((bits[i] << 4) | bits[i + 1] for i in range(0, len(bits), 2))
    hexs = ",".join(f"0x{v:02x}" for v in data)
    lines = [hexs[i:i + 120] for i in range(0, len(hexs), 120)]
    cm = ",\n".join(f"    {{.range_start = {a}, .range_length = {n}, .glyph_id_start = {g}, .unicode_list = NULL, "
                    f".glyph_id_ofs_list = NULL, .list_length = 0, .type = LV_FONT_FMT_TXT_CMAP_FORMAT0_TINY}}"
                    for a, n, g in cmaps)
    src = f"""/* Шрифт «{name}»: {path.split('/')[-1]}, {size} px, 4 бита - tools/gen_lv_font.py */
#include "lvgl.h"

static LV_ATTRIBUTE_LARGE_CONST const uint8_t glyph_bitmap[] = {{
{chr(10).join(lines)}
}};

static const lv_font_fmt_txt_glyph_dsc_t glyph_dsc[] = {{
{",".join(chr(10) + d for d in dsc)[1:]}
}};

static const lv_font_fmt_txt_cmap_t cmaps[] = {{
{cm}
}};

#if LVGL_VERSION_MAJOR == 8
static lv_font_fmt_txt_glyph_cache_t cache;
#endif

static const lv_font_fmt_txt_dsc_t font_dsc = {{
    .glyph_bitmap = glyph_bitmap, .glyph_dsc = glyph_dsc, .cmaps = cmaps, .kern_dsc = NULL, .kern_scale = 0,
    .cmap_num = {len(cmaps)}, .bpp = 4, .kern_classes = 0, .bitmap_format = 0,
#if LVGL_VERSION_MAJOR == 8
    .cache = &cache
#endif
}};

const lv_font_t {name} = {{
    .get_glyph_dsc = lv_font_get_glyph_dsc_fmt_txt, .get_glyph_bitmap = lv_font_get_bitmap_fmt_txt,
    .line_height = {ascent + descent}, .base_line = {descent}, .subpx = LV_FONT_SUBPX_NONE,
    .underline_position = -2, .underline_thickness = 1, .dsc = &font_dsc
}};
"""
    open(out, "w", encoding="utf-8").write(src)
    print(f"{name}: {gid - 1} глифов, {len(data)} байт")


if __name__ == "__main__":
    main()
