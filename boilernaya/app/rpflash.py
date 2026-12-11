"""Первая прошивка RP2040 по USB прямо из приложения (плата в режиме BOOTSEL подключена к компьютеру с HA).

RP2040 с зажатой кнопкой BOOT - это USB-устройство 2e8a:0003 с двумя интерфейсами: диск RPI-RP2
и PICOBOOT (вендорский, два bulk-канала). Через PICOBOOT пишем флеш напрямую - так же, как picotool:
монопольный доступ -> выход из XIP -> стереть 4 КБ сектор -> записать страницы -> перезагрузка.
Область FS (последние 512 КБ флеша) не трогаем: в .uf2 её нет - настройки модуля сохраняются.

Нужны pyusb и libusb в образе приложения и доступ к USB (config.yaml: usb: true).
"""
from __future__ import annotations

import struct
import time

RP_VID, RP_PID_BOOT = 0x2E8A, 0x0003
UF2_MAGIC0, UF2_MAGIC1, UF2_MAGIC_END = 0x0A324655, 0x9E5D5157, 0x0AB16F30
UF2_FLAG_NOT_MAIN_FLASH, UF2_FLAG_FAMILY = 0x00000001, 0x00002000
RP2040_FAMILY = 0xE48BFF56
FLASH_START, FLASH_END = 0x10000000, 0x10000000 + 16 * 1024 * 1024
FLASH_FS_START = FLASH_END - 512 * 1024  # последние 512 КБ зарезервированы под LittleFS
SECTOR, PAGE = 4096, 256

PICOBOOT_MAGIC = 0x431FD10B
PC_EXCLUSIVE_ACCESS, PC_REBOOT, PC_FLASH_ERASE, PC_WRITE, PC_EXIT_XIP = 0x01, 0x02, 0x03, 0x05, 0x06
PICOBOOT_IF_RESET = 0x41


class FlashError(Exception):
    pass


def parse_uf2(data: bytes) -> dict[int, bytes]:
    """UF2 -> {адрес страницы: 256 байт} (только флеш RP2040)."""
    if len(data) % 512 or not data:
        raise FlashError("Файл не похож на .uf2")
    pages: dict[int, bytes] = {}
    for off in range(0, len(data), 512):
        b = data[off:off + 512]
        m0, m1, flags, addr, size, _no, _num, fam = struct.unpack_from("<8I", b, 0)
        (mend,) = struct.unpack_from("<I", b, 508)
        if m0 != UF2_MAGIC0 or m1 != UF2_MAGIC1 or mend != UF2_MAGIC_END:
            raise FlashError("Повреждённый .uf2 (блок %d)" % (off // 512))
        if flags & UF2_FLAG_NOT_MAIN_FLASH:
            continue
        if flags & UF2_FLAG_FAMILY and fam != RP2040_FAMILY:
            raise FlashError("Файл не для RP2040")
        if size != PAGE or addr % PAGE or not FLASH_START <= addr or addr + size > FLASH_FS_START:
            raise FlashError("Блок .uf2 выходит за область прошивки или затрагивает LittleFS (0x%08X)" % addr)
        pages[addr] = bytes(b[32:32 + PAGE])
    if not pages:
        raise FlashError("В .uf2 нет данных для флеша")
    return pages


def sectors(pages: dict[int, bytes]) -> list[tuple[int, bytes]]:
    """Страницы -> целые 4 КБ сектора (дыры заполняются 0xFF, как после стирания)."""
    out: dict[int, bytearray] = {}
    for addr, data in pages.items():
        if len(data) != PAGE or addr < FLASH_START or addr + PAGE > FLASH_FS_START:
            raise FlashError("Страница прошивки затрагивает защищённую область LittleFS")
        s = addr - addr % SECTOR
        if s + SECTOR > FLASH_FS_START:
            raise FlashError("Сектор прошивки пересекается с защищённой областью LittleFS")
        buf = out.setdefault(s, bytearray(b"\xff" * SECTOR))
        buf[addr - s:addr - s + PAGE] = data
    return [(a, bytes(out[a])) for a in sorted(out)]


def cmd(token: int, cmd_id: int, args: bytes = b"", transfer: int = 0) -> bytes:
    return struct.pack("<IIBBHI", PICOBOOT_MAGIC, token, cmd_id, len(args), 0, transfer) + args.ljust(16, b"\0")


class Picoboot:
    def __init__(self, dev) -> None:
        import usb.util  # noqa: PLC0415
        self.dev = dev
        cfg = dev.get_active_configuration()
        self.intf = next((i for i in cfg if i.bInterfaceClass == 0xFF), None)
        if self.intf is None:
            raise FlashError("У платы нет интерфейса PICOBOOT")
        try:
            if dev.is_kernel_driver_active(self.intf.bInterfaceNumber):
                dev.detach_kernel_driver(self.intf.bInterfaceNumber)
        except Exception:  # noqa: BLE001
            pass
        usb.util.claim_interface(dev, self.intf)
        self.ep_out = usb.util.find_descriptor(self.intf, custom_match=lambda e: usb.util.endpoint_direction(e.bEndpointAddress) == usb.util.ENDPOINT_OUT)
        self.ep_in = usb.util.find_descriptor(self.intf, custom_match=lambda e: usb.util.endpoint_direction(e.bEndpointAddress) == usb.util.ENDPOINT_IN)
        self.token = 1
        # сброс интерфейса (как picotool) - снять «зависшую» прошлую команду
        dev.ctrl_transfer(0x41, PICOBOOT_IF_RESET, 0, self.intf.bInterfaceNumber, None, 1000)

    def run(self, cmd_id: int, args: bytes = b"", data: bytes | None = None, timeout: int = 10000) -> None:
        self.token += 1
        self.ep_out.write(cmd(self.token, cmd_id, args, len(data) if data else 0), timeout)
        if data:
            self.ep_out.write(data, timeout)
        self.ep_in.read(1, timeout)          # подтверждение - пакет нулевой длины

    def flash(self, secs: list[tuple[int, bytes]], progress=None) -> None:
        self.run(PC_EXCLUSIVE_ACCESS, bytes([1]))
        self.run(PC_EXIT_XIP)
        for i, (addr, data) in enumerate(secs):
            self.run(PC_FLASH_ERASE, struct.pack("<II", addr, SECTOR))
            self.run(PC_WRITE, struct.pack("<II", addr, SECTOR), data)
            if progress:
                progress(i + 1, len(secs))
        try:   # перезагрузка в новую прошивку через 500 мс (ответа может не быть - плата уже ушла)
            self.run(PC_REBOOT, struct.pack("<III", 0, 0x20042000, 500), timeout=2000)
        except Exception:  # noqa: BLE001
            pass


def find_boards() -> list[dict]:
    """Платы RP2040 в режиме BOOTSEL, подключённые к этому компьютеру."""
    try:
        import usb.core  # noqa: PLC0415
    except ImportError as err:
        raise FlashError("В приложении нет поддержки USB (pyusb) - обновите приложение") from err
    try:
        devs = list(usb.core.find(find_all=True, idVendor=RP_VID, idProduct=RP_PID_BOOT))
    except Exception as err:  # noqa: BLE001 - нет доступа к USB
        raise FlashError(f"Нет доступа к USB: {err}") from err
    return [{"bus": d.bus, "address": d.address, "id": f"{d.bus}-{d.address}"} for d in devs]


def flash_uf2(data: bytes, board_id: str | None = None, progress=None) -> dict:
    import usb.core  # noqa: PLC0415
    secs = sectors(parse_uf2(data))
    devs = list(usb.core.find(find_all=True, idVendor=RP_VID, idProduct=RP_PID_BOOT))
    if board_id:
        devs = [d for d in devs if f"{d.bus}-{d.address}" == board_id]
    if not devs:
        raise FlashError("Плата RP2040 в режиме BOOT не найдена: зажмите BOOT и подключите USB к компьютеру с Home Assistant")
    if len(devs) > 1 and not board_id:
        raise FlashError("Подключено несколько плат в режиме BOOT - оставьте одну")
    t0 = time.time()
    Picoboot(devs[0]).flash(secs, progress)
    return {"sectors": len(secs), "bytes": len(secs) * SECTOR, "seconds": round(time.time() - t0, 1)}
