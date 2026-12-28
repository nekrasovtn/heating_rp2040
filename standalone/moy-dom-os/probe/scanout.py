"""Read cached HDMI metadata and the active primary framebuffer format via libdrm.

No debugfs, DDC writes, pixel access, forced connector probing or DRM modesets.
Open a dedicated descriptor for each sample so any GEM references granted to
a privileged GETFB2 caller are automatically released with that descriptor.
"""
import ctypes as c
from dataclasses import dataclass
import errno
from pathlib import Path
import re
import time

U = c.c_uint32
DRM_MODE_FB_MODIFIERS = 2
PREFERRED = 1 << 3
HEADER = bytes.fromhex("00 ff ff ff ff ff ff 00")


# Only the leading fields used below. Data is allocated and freed by libdrm.
class Mode(c.Structure):
    _fields_ = ([("clock", U)] + [(n, c.c_uint16) for n in
                "width hs he ht skew height vs ve vt scan".split()] +
                [("refresh", U), ("flags", U), ("kind", U), ("name", c.c_char * 32)])

    def timing(self):
        return tuple(getattr(self, key) for key in
                     "width height clock ht vt hs he vs ve skew scan flags".split())


class Connector(c.Structure):
    _fields_ = [(k, U) for k in "id encoder kind index connected mmw mmh subpixel count".split()] + [
        ("modes", c.POINTER(Mode))]


class Encoder(c.Structure):
    _fields_ = [(k, U) for k in ("id", "kind", "crtc")]


class Crtc(c.Structure):
    _fields_ = [(k, U) for k in "id buffer x y width height valid".split()] + [("mode", Mode)]


class FB2(c.Structure):
    _fields_ = [(k, U) for k in ("id", "width", "height", "format")] + [
        ("modifier", c.c_uint64), ("flags", U)]


def read_object(lib, fd, kind, ident, inspect):
    if not ident:
        raise RuntimeError("Выход ещё не активен")
    name = kind.__name__
    get = getattr(lib, "drmModeGet" + name + ("Current" if kind is Connector else ""))
    free = getattr(lib, "drmModeFree" + name)
    get.argtypes = [c.c_int, U]
    get.restype = c.POINTER(kind)
    free.argtypes = [get.restype]
    free.restype = None
    ptr = get(fd, ident)
    if not ptr:
        err = c.get_errno()
        if err == errno.ENOENT and kind is FB2:
            return None  # flipped and retired between GETCRTC and GETFB2
        raise RuntimeError(f"Недоступны данные DRM {name} (код {err})")
    try:
        return inspect(ptr.contents)
    finally:
        free(ptr)


def layout(fb):
    if not fb.flags & DRM_MODE_FB_MODIFIERS:
        return "неизвестен"
    if fb.modifier == 0:
        return "LINEAR"
    # drm_fourcc.h: ARM vendor 0x08, type AFBC 0, defined block size.
    if fb.modifier >> 52 == 0x080 and fb.modifier & 15 in (1, 2, 3, 4):
        return "AFBC"
    return f"0x{fb.modifier:016x}"


def timing_text(t):
    w, h, clock, ht, vt = t[:5]
    if not clock or not ht or not vt:
        raise RuntimeError("Нет данных о частоте HDMI")
    hz = clock * 1000 / (ht * vt) / max(t[10], 1)
    if t[11] & 16:
        hz *= 2
    if t[11] & 32:
        hz /= 2
    return f"{w}×{h} @ {hz:.3f} Гц · {clock / 1000:.3f} МГц · {ht}×{vt}"


def edid_status(data):
    if data is None:
        return "нет доступа"
    if not data:
        return "пусто"
    if len(data) < 128 or data[:8] != HEADER:
        return f"неверный заголовок или размер ({len(data)} Б)"
    if len(data) != 128 * (1 + data[126]):
        return f"неполные или лишние блоки ({len(data)} Б)"
    if any(sum(data[i:i+128]) % 256 for i in range(0, len(data), 128)):
        return "ошибка контрольной суммы"
    return f"заголовок и суммы блоков в порядке ({len(data)} Б)"


@dataclass(frozen=True)
class Snapshot:
    port: str
    timing: tuple
    preferred: tuple
    edid: str
    frames: frozenset
    samples: int

    @property
    def layouts(self):
        return {f[0] for f in self.frames}

    def report(self):
        print(self.port, "·", timing_text(self.timing))
        print("EDID ·", self.edid)
        print("Предпочтительный режим DRM ·", timing_text(self.preferred) if self.preferred else "не указан")
        print(f"Формат вывода ({self.samples} замеров) ·", " / ".join(
            f"{fmt} {w}×{h} {fourcc}" for fmt, w, h, fourcc in sorted(self.frames)) or "нет данных")


def sample(lib, fd, connector):
    def port_info(conn):
        if conn.count > 4096 or (conn.count and not conn.modes):
            raise RuntimeError("Некорректный список режимов HDMI")
        modes = conn.modes[:conn.count] if conn.count else []
        return conn.encoder, next((m.timing() for m in modes if m.kind & PREFERRED), ())

    encoder, preferred = read_object(lib, fd, Connector, connector, port_info)
    crtc = read_object(lib, fd, Encoder, encoder, lambda enc: enc.crtc)
    buf, timing = read_object(lib, fd, Crtc, crtc,
                              lambda out: (out.buffer, out.mode.timing() if out.valid else ()))
    if not timing or not buf:
        raise RuntimeError("Отсутствует активный кадр HDMI")

    def frame(fb):
        fourcc = fb.format.to_bytes(4, "little")
        label = fourcc.decode("ascii") if re.fullmatch(rb"[A-Za-z0-9 ]{4}", fourcc) else fourcc.hex()
        return layout(fb), fb.width, fb.height, label

    return timing, preferred, read_object(lib, fd, FB2, buf, frame)


def measure():
    settings = Path("/run/moy-dom-screen/output").read_text()
    match = re.search(r'^MOY_OUTPUT="(card[0-9]+)-(HDMI-A-[0-9]+) ', settings, re.M)
    if not match:
        raise RuntimeError("Не определён выход панели")
    port = match[1] + "-" + match[2]
    base = Path("/sys/class/drm") / port
    connector = int((base / "connector_id").read_text().strip())
    try:
        edid = (base / "edid").read_bytes()
    except OSError:
        edid = None
    lib = c.CDLL("libdrm.so.2", use_errno=True)
    frames, current, n = set(), (), 0
    for i in range(16):
        if i:
            time.sleep(.083)
        with (Path("/dev/dri") / match[1]).open("rb", buffering=0) as card:
            mode, preferred, fb = sample(lib, card.fileno(), connector)
        if current and current != mode:
            raise RuntimeError("Режим HDMI изменился во время проверки")
        current = mode
        if fb is not None:
            frames.add(fb)
            n += 1
    return Snapshot(port, current, preferred, edid_status(edid), frozenset(frames), n)


def inspect():
    try:
        result = measure()
        result.report()
        return result
    except (OSError, AttributeError, ValueError, RuntimeError) as error:
        print("Чтение параметров HDMI недоступно ·", error)
        return None
