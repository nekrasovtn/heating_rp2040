"""Защита LittleFS при разборе и подготовке UF2 для RP2040."""
import importlib.util
import pathlib
import struct

spec = importlib.util.spec_from_file_location(
    "rpflash", pathlib.Path(__file__).parents[1] / "boilernaya/app/rpflash.py"
)
rpflash = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rpflash)


def uf2_block(address):
    block = bytearray(512)
    struct.pack_into(
        "<8I", block, 0,
        rpflash.UF2_MAGIC0, rpflash.UF2_MAGIC1, rpflash.UF2_FLAG_FAMILY,
        address, rpflash.PAGE, 0, 1, rpflash.RP2040_FAMILY,
    )
    block[32:32 + rpflash.PAGE] = b"\xA5" * rpflash.PAGE
    struct.pack_into("<I", block, 508, rpflash.UF2_MAGIC_END)
    return bytes(block)


def test_page_before_littlefs_is_allowed():
    address = rpflash.FLASH_FS_START - rpflash.PAGE
    pages = rpflash.parse_uf2(uf2_block(address))
    sectors = rpflash.sectors(pages)
    assert len(sectors) == 1
    assert sectors[0][0] + rpflash.SECTOR == rpflash.FLASH_FS_START


def test_page_inside_littlefs_is_rejected_by_parser():
    try:
        rpflash.parse_uf2(uf2_block(rpflash.FLASH_FS_START))
    except rpflash.FlashError as err:
        assert "LittleFS" in str(err)
    else:
        raise AssertionError("UF2 page inside LittleFS was accepted")


def test_sector_builder_also_rejects_littlefs():
    try:
        rpflash.sectors({rpflash.FLASH_FS_START: b"\x00" * rpflash.PAGE})
    except rpflash.FlashError as err:
        assert "LittleFS" in str(err)
    else:
        raise AssertionError("sector builder accepted a LittleFS page")
