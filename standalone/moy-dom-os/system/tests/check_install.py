"""Simulate the supplied box layout using ordinary files. No device or mount access."""
import hashlib
import os
from pathlib import Path
import tempfile
import sys
from unittest.mock import patch

HERE=Path(__file__).resolve().parents[1]
sys.path[:0]=[str(HERE/'files'),str(HERE)]
import emmc
import install_w2 as install
import orange_gpu

CONFIG="""box=tanixw2
majorbranch=6.x.y
branch=6.18.y
release=6.18.21-meson64
variant=mainline
rd_img=
root=/dev/mmcblk1p2
bootargs8=video=HDMI-A-1:1920x1200e
"""


def check(archive):
    with tempfile.TemporaryDirectory() as tmp:
        base=Path(tmp)
        stage=base/'device'
        boot=stage/'boot'
        for name,value in [('boot/boot.config',CONFIG),('boot/bootscript','read boot.config'),
                           ('boot/emmc_autoscript','preserve'),('boot/box-config/box-tanixw2.config','box'),
                           ('boot/box-config/kernel-6.x.y.config','kernel'),('boot/vmlinuz-6.18.21-meson64','old image'),
                           ('boot/dtb-6.18.21-meson64/amlogic/meson-s4-tanixw2.dtb','old dtb'),
                           ('sys/firmware/devicetree/base/compatible','tanixw2\0amlogic,ap201\0amlogic,s4\0'),
                           ('sys/block/mmcblk1/device/type','MMC'),('sys/block/mmcblk1/ro','0'),
                           ('dev/console','console'),('usr/test','preserve'),('etc/test','user settings')]:
            path=stage/name
            path.parent.mkdir(parents=True,exist_ok=True)
            path.write_text(value)
        def command(*args):
            if args[0]=='blkid':
                return 'beefdead-02'
            return {'SOURCE':'/dev/mmcblk1p1' if args[-1]==boot else '/dev/mmcblk1p2',
                    'FSTYPE':'vfat' if args[-1]==boot else 'ext4','OPTIONS':'rw,relatime'}[args[2]]
        def mapped(path):
            return stage/path.lstrip('/')
        with patch.object(install,'Path',mapped),patch.object(install,'BOOT',boot),patch.object(install,'ROOT',stage), \
             patch.object(install.os,'getuid',return_value=0),patch.object(install.platform,'machine',return_value='aarch64'), \
             patch.object(install.platform,'release',return_value='6.18.21-meson64'),patch.object(emmc,'cmd',side_effect=command):
            ident=install.preflight()
            assert ident=='beefdead-02'
        source=base/'source'
        install.unpack(archive,source)
        with patch.object(emmc.os,'sync'):
            emmc.stage(boot,stage,ident,source,'a')
        assert emmc.digest(stage/'moy/a.sqfs')==emmc.digest(archive.parent/'system.sqfs')
        config=(boot/'boot.config').read_text()
        assert 'bootargs9=init=/moy/init' in config
        assert 'bootargs8=video=HDMI-A-1:1920x1200e' in config
        assert 'root=PARTUUID=beefdead-02' in config
        assert 'box=tanixw2' in config and 'release=6.18.70-meson64' in config
        assert (boot/'emmc_autoscript').read_text()=='preserve'
        assert (stage/'etc/test').read_text()=='user settings'
        assert (stage/'moy/init').read_bytes()==(HERE/'files/init').read_bytes()
        print('Tanix W2 · staged 6.18.21 -> 6.18.70 · boot selector, CX101, loader and readback OK')


if __name__=='__main__':
    check(Path(sys.argv[1]))
