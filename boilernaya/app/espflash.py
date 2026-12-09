"""Прошивка экрана схемы и термостатов (ESP32-S3) по USB, подключённому к компьютеру с Home Assistant.

Работает без браузерного доступа к USB (Web Serial), поэтому - из любого браузера и с телефона.
Нужны esptool и pyserial в образе приложения (Dockerfile) и доступ к последовательным портам (uart: true).
После прошивки плате по тому же порту передаются WiFi и адрес HA (строка BNCFG, прошивка 1.2+).
"""
from __future__ import annotations

import glob
import os
import re
import subprocess
import sys
import tempfile
import time


class FlashError(Exception):
    pass


def available() -> bool:
    try:
        import esptool  # noqa: F401
        import serial  # noqa: F401
        return True
    except Exception:  # noqa: BLE001
        return False


def find_ports() -> list[dict]:
    out, seen = [], set()
    for p in sorted(glob.glob("/dev/serial/by-id/*")):
        real = os.path.realpath(p)
        seen.add(real)
        name = os.path.basename(p).replace("usb-", "").replace("_", " ")
        name = re.sub(r"-if\d+-port\d+$|-if\d+$", "", name)
        out.append({"port": real, "name": name})
    for p in sorted(glob.glob("/dev/ttyUSB*") + glob.glob("/dev/ttyACM*")):
        if p not in seen:
            out.append({"port": p, "name": os.path.basename(p)})
    return out


def flash(parts: list[tuple[int, bytes]], port: str, progress) -> None:
    """parts: [(адрес, данные)]. progress(текст, процент)."""
    if not available():
        raise FlashError("в приложении нет esptool - обновите приложение «Бойлерная» или прошейте из браузера")
    with tempfile.TemporaryDirectory() as d:
        args = []
        for i, (addr, data) in enumerate(parts):
            f = os.path.join(d, f"p{i}.bin")
            with open(f, "wb") as fh:
                fh.write(data)
            args += [hex(addr), f]
        cmd = [sys.executable, "-m", "esptool", "--chip", "esp32s3", "--port", port, "--baud", "460800",
               "--before", "default_reset", "--after", "hard_reset", "write_flash", "--flash_size", "keep"] + args
        progress("подключаюсь к плате…", 0)
        proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
        log, part = [], 0
        for line in proc.stdout:   # type: ignore[union-attr]
            line = line.strip()
            if not line:
                continue
            log.append(line)
            if line.startswith("Writing at") or "Writing at" in line:
                m = re.search(r"\((\d+)\s*%\)", line)
                if m:
                    progress(f"записываю ({part + 1}/{len(parts)})", int(m.group(1)))
            elif line.startswith("Wrote ") or "Hash of data verified" in line:
                if line.startswith("Wrote "):
                    part += 1
            elif "Connecting" in line:
                progress("подключаюсь к плате… (не выходит - зажмите BOOT и нажмите RESET)", 0)
        code = proc.wait()
        if code != 0:
            tail = " / ".join(x for x in log[-4:] if x)
            raise FlashError(f"esptool: {tail[:300] or 'ошибка ' + str(code)}")


def provision(port: str, ssid: str, password: str, host: str, wait_s: float = 25.0) -> bool:
    """Передать плате WiFi и адрес HA (прошивка 1.2+). True - плата ответила «BNCFG OK»."""
    import serial
    clean = lambda x: re.sub(r"[\t\r\n]", " ", str(x or ""))  # noqa: E731
    line = ("\t".join(["BNCFG", clean(ssid), clean(password), clean(host)]) + "\n").encode()
    s = serial.Serial()
    s.port, s.baudrate, s.timeout = port, 115200, 0.2
    s.dtr = False
    s.rts = False                      # не дёргать EN/BOOT при открытии
    try:
        s.open()
    except Exception:  # noqa: BLE001
        return False
    buf, t0, last = b"", time.monotonic(), 0.0
    try:
        while time.monotonic() - t0 < wait_s:
            if time.monotonic() - last > 0.8:
                s.write(line)
                last = time.monotonic()
            buf = (buf + s.read(256))[-4000:]
            if b"BNCFG OK" in buf:
                return True
    finally:
        s.close()
    return False
