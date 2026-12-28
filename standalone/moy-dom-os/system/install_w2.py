"""One-file SSH installer for running Devmfc Linux on Tanix W2 eMMC only."""
import argparse
import json
import os
from pathlib import Path
import platform
import re
import shutil
import subprocess as sp
import sys
import tempfile
from zipfile import ZipFile

import emmc


BOOT=Path('/boot')
ROOT=Path('/')


def require(ok,message):
    if not ok:
        raise ValueError(message)


def preflight():
    require(os.getuid()==0,'Нужен sudo')
    require(platform.machine()=='aarch64' and re.fullmatch(r'6\.18\.\d+-meson64',platform.release()),
            'Поддерживается ARM64 Linux 6.18.x-meson64')
    compat=Path('/sys/firmware/devicetree/base/compatible').read_bytes().split(b'\0')
    require(b'tanixw2' in compat and b'amlogic,s4' in compat,'Профиль Tanix W2 не подтверждён')
    for tool in ('findmnt','blkid'):
        require(shutil.which(tool),'Не найдена утилита '+tool)
    for path,device,fs in [(BOOT,'/dev/mmcblk1p1','vfat'),(ROOT,'/dev/mmcblk1p2','ext4')]:
        require(emmc.cmd('findmnt','-nro','SOURCE','--target',path)==device and
                emmc.cmd('findmnt','-nro','FSTYPE','--target',path)==fs and
                'rw' in emmc.cmd('findmnt','-nro','OPTIONS','--target',path).split(','),
                'Ожидался '+device+' ('+fs+') для '+str(path))
    disk=Path('/sys/block/mmcblk1')
    require((disk/'device/type').read_text().strip()=='MMC' and (disk/'ro').read_text().strip()=='0',
            'mmcblk1 не является доступной eMMC')
    require((BOOT/('vmlinuz-'+platform.release())).is_file() and
            (BOOT/('dtb-'+platform.release())/'amlogic/meson-s4-tanixw2.dtb').is_file(),
            'Текущая версия ядра и файлы загрузки не совпадают')
    config=(BOOT/'boot.config').read_text()
    require(re.search(r'(?m)^release='+re.escape(platform.release())+r'\s*$',config) and
            re.search(r'(?m)^variant=mainline\s*$',config) and
            not re.search(r'(?m)^(?:rd_img=\S|.*\binit=|run_cmd\d*=)',config),
            'Профиль ядра отличается от проверенного Devmfc')
    emmc.validate(BOOT,ROOT)
    partuuid=emmc.cmd('blkid','-s','PARTUUID','-o','value','/dev/mmcblk1p2')
    require(re.fullmatch('[a-fA-F0-9-]{10,36}',partuuid),'Неизвестный PARTUUID')
    return partuuid


def unpack(archive,folder):
    with ZipFile(archive) as z:
        files=json.loads(z.read('payload.json'))
        for name in ['sbin/init','moy/board','moy/loop.ko','moy/overlay.ko','moy/busybox',
                     'moy/boot/boot.config','moy/boot/'+emmc.DTB,'moy/boot/vmlinuz-'+emmc.VERSION,'moy/a.sqfs']:
            f=folder/name
            f.parent.mkdir(parents=True,exist_ok=True)
            with z.open('payload/'+name) as source,f.open('xb') as dest:
                shutil.copyfileobj(source,dest,1024**2)
            require(emmc.digest(f).hex()==files[name],'Ошибка контрольной суммы '+name)
    require((folder/'moy/board').read_text().strip()=='w2','Несовместимый профиль')


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('action',choices=['check','install'])
    parser.add_argument('--key',type=Path,help='Необязательный файл с одним открытым ключом SSH ed25519')
    args=parser.parse_args()
    os.umask(0o077)
    os.environ['PATH']='/usr/sbin:/usr/bin:/sbin:/bin'
    partuuid=preflight()
    key=None
    if args.key:
        key=args.key.read_text().strip()
        require(re.fullmatch(r'ssh-ed25519 [A-Za-z0-9+/=]{64,100}( [^\r\n]*)?',key),
                'Нужен один открытый ключ SSH ed25519')
    print('Tanix W2 · eMMC mmcblk1 · /boot FAT · / ext4 ·',platform.release())
    if args.action=='check':
        print('Схема поддерживается. Записи на eMMC не было.')
        return
    print('Запуск прежнего Linux будет заменён на Мой дом OS. Не выключайте питание.')
    print('Проверяю файлы…',flush=True)
    with tempfile.TemporaryDirectory(dir='/') as tmp:
        source=Path(tmp)
        unpack(sys.argv[0],source)
        require(preflight()==partuuid,'Носитель изменился')
        emmc.stage(BOOT,ROOT,partuuid,source,'a')
    if key:
        with (ROOT/'moy/authorized_keys').open('x') as out:
            out.write(key+'\n')
        os.sync()
    print('Установка завершена. Для запуска выполните sudo reboot.')
    if not key:
        print('SSH будет выключен. Войдите в Home Assistant с сенсорного экрана.')


if __name__=='__main__':
    try:
        main()
    except (OSError,ValueError,sp.SubprocessError) as error:
        sys.exit('Остановка. Не перезагружайте при ошибке записи. '+str(error))
