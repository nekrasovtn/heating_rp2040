"""Install from a booted Tanix W2 USB/SD. No raw sectors, fw_setenv or formatting."""
from contextlib import contextmanager
import hashlib
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess as sp
import tempfile

MEDIA = Path('/mnt/medium')
M = MEDIA/'moy'
VERSION = '6.18.70-meson64'
DTB = 'dtb-'+VERSION+'/amlogic/meson-s4-tanixw2.dtb'


def require(ok, message):
    if not ok:
        raise ValueError(message)


def cmd(*args):
    return sp.check_output(args, timeout=15, text=True, stderr=sp.DEVNULL).strip()


def detect():
    require((Path('/etc/moy-board').read_text().strip()=='w2' and
            b'tanixw2' in Path('/sys/firmware/devicetree/base/compatible').read_bytes().split(b'\0')),
            'Установка на eMMC доступна только на Tanix W2')
    devices = [p for p in Path('/sys/block').glob('mmcblk[0-9]*')
               if re.fullmatch(r'mmcblk\d+',p.name) and (p/'device/type').read_text().strip()=='MMC']
    require(len(devices)==1,'Не удалось однозначно определить eMMC')
    disk=devices[0]
    source=cmd('findmnt','-nro','SOURCE','--target',MEDIA)
    require(re.fullmatch(r'/dev/(sd[a-z]2|mmcblk\d+p2)',source) and not source.startswith('/dev/'+disk.name),
            'Сначала загрузите Мой дом OS с USB или microSD')
    require((disk/'ro').read_text().strip()=='0','Память защищена от записи')
    for dev in [disk,*disk.glob(disk.name+'p*')]:
        require(not any((dev/'holders').iterdir()) and
                (dev/'dev').read_text().strip() not in {line.split()[2] for line in Path('/proc/self/mountinfo').read_text().splitlines()} and
                '/dev/'+dev.name not in Path('/proc/swaps').read_text(),'Память используется системой')
    p1,p2=(Path('/dev/'+disk.name+'p'+n) for n in ('1','2'))
    for part,typ in ((p1,'vfat'),(p2,'ext4')):
        require(part.exists() and stat.S_ISBLK(part.stat().st_mode) and
                cmd('blkid','-s','TYPE','-o','value',part)==typ,'Нужна установленная версия Linux Devmfc с FAT и ext4')
    partuuid=cmd('blkid','-s','PARTUUID','-o','value',p2)
    require(re.fullmatch('[a-fA-F0-9-]{10,36}',partuuid),'Неизвестный PARTUUID')
    return p1,p2,partuuid,(disk/'device/cid').read_text().strip()


@contextmanager
def mounted(dev, write=False):
    mode='rw' if write else ('ro,noload' if str(dev).endswith('p2') else 'ro')
    # Never recursively clean up a potentially still-mounted target.
    tmp=Path(tempfile.mkdtemp(dir='/run'))
    try:
        cmd('mount','-o',mode+',nosuid,nodev,noexec',dev,tmp)
        try:
            yield tmp
        finally:
            cmd('umount',tmp)
    finally:
        if not tmp.is_mount():
            tmp.rmdir()


def validate(boot,root):
    require(all((boot/n).is_file() for n in ['bootscript','emmc_autoscript','boot.config',
            'box-config/box-tanixw2.config','box-config/kernel-6.x.y.config']) and
            re.search(r'(?m)^box=tanixw2\s*$',(boot/'boot.config').read_text()) and
            b'boot.config' in (boot/'bootscript').read_bytes(),
            'Профиль Devmfc для Tanix W2 не подтверждён. Запись отменена')
    require((root/'etc').is_dir() and (root/'usr').is_dir() and not os.path.lexists(root/'moy'),
            'Раздел не похож на Linux или система уже установлена')
    for d in ('dev','sys','proc','memory','lower','newroot'):
        p=root/d
        require(not os.path.lexists(p) or (not p.is_symlink() and p.is_dir() and (d in ('dev','sys','proc') or not any(p.iterdir()))),
                'Занята папка '+d)
    require(shutil.disk_usage(boot).free>40*1024**2 and shutil.disk_usage(root).free>2*1024**3,
            'Нужно 40 МБ в разделе загрузки и 2 ГБ в разделе Linux')


def digest(f):
    with f.open('rb') as stream:
        return hashlib.file_digest(stream,'sha256').digest()


def checked(src,dest):
    dest.parent.mkdir(parents=True,exist_ok=True)
    tmp=dest.with_name(dest.name+'.new')
    with src.open('rb') as r,tmp.open('xb') as w:
        shutil.copyfileobj(r,w,1024**2)
        w.flush()
        os.fsync(w.fileno())
    require(digest(tmp)==digest(src),'Ошибка проверки записи')
    tmp.replace(dest)


def stage(boot,root,partuuid,source,slot):
    validate(boot,root)
    require(slot in ('a','b'),'Нет активной системы')
    src=source/'moy'
    for d in ('dev','sys','proc','memory','lower','newroot'):
        (root/d).mkdir(exist_ok=True,mode=0o755)
    with tempfile.TemporaryDirectory(dir=root) as work:
        tmp=Path(work)
        for f in ('board','busybox','loop.ko','overlay.ko'):
            checked(src/f,tmp/f)
        checked(source/'sbin/init',tmp/'init')
        for f in ('init','busybox'):
            (tmp/f).chmod(0o755)
        checked(src/(slot+'.sqfs'),tmp/'a.sqfs')
        (tmp/'current').write_text('a\n')
        # Copy only the matching kernel and DTB. Retain the proven Amlogic scripts.
        for f in ('vmlinuz-'+VERSION,DTB):
            checked(src/'boot'/f,boot/f)
        new=(src/'boot/boot.config').read_text()+f'\nroot=PARTUUID={partuuid}\nbootargs9=init=/moy/init\n'
        (tmp/'config').write_text(new)
        os.sync()
        tmp.rename(root/'moy')
    os.sync()
    checked(root/'moy/config',boot/'boot.config')
    os.sync()


def action(expected=None):
    devices=detect()
    p1,p2,partuuid,_=devices
    writing=expected is not None
    require(not writing or expected==devices,'Память изменилась, повторите проверку')
    with mounted(p1,writing) as boot,mounted(p2,writing) as root:
        if writing:
            stage(boot,root,partuuid,MEDIA,Path('/etc/moy-slot').read_text().strip())
        else:
            validate(boot,root)
    return devices
