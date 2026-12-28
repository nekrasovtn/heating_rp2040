"""Read back both raw images and verify the actual contents on disk, without mounting."""
from pathlib import Path
import argparse
import hashlib
import json
import struct
import subprocess as sp
import tempfile
import sys

from build import HERE,W2,M,sha,run

sys.path.insert(0,str(HERE/'files'))
import release


def check(ok,what):
    if not ok:
        raise ValueError(what)


def inspect(img,board,system):
    w2=board=='w2'
    start=272 if w2 else 16
    with img.open('rb') as f:
        mbr=f.read(512)
        check(mbr[-2:]==b'\x55\xaa','MBR')
        off=462 if w2 else 446
        sectors=struct.unpack_from('<II',mbr,off+8)
        check(sectors==(start*2048,(3072-start)*2048) and mbr[off+4]==131,'partition')
        if not w2:
            f.seek(8192+4)
            check(f.read(8)==b'eGON.BT0','Orange Pi SPL')
            check(mbr[440:444]==bytes.fromhex('03594f4d'),'disk id')
    if w2:
        check(struct.unpack_from('<II',mbr,454)==(32768,524288),'boot partition')
        def fat(name):
            return sp.check_output(['mtype','-i',str(img)+'@@16M','::'+name])
        check(b'\nbox=tanixw2\n' in fat('boot.config'),'Tanix profile')
        check(b'tanixw2\0' in fat('dtb-'+W2+'/amlogic/meson-s4-tanixw2.dtb'),'W2 dtb')
        check(len(fat('vmlinuz-'+W2))>M,'W2 kernel')
    with tempfile.TemporaryDirectory(dir=img.parent) as temp:
        volume=Path(temp)/'root'
        run('dd','if='+str(img),'of='+str(volume),'bs=1M','skip='+str(start),'conv=sparse','status=none')
        run('e2fsck','-fn',volume,stdout=sp.DEVNULL)
        def read(path,cmd='cat'):
            return sp.check_output(['debugfs','-R',cmd+' '+path,volume],stderr=sp.DEVNULL)
        check(read('/sbin/init')==(HERE/'files/init').read_bytes(),'init contents')
        check(b'Mode:  0755' in read('/sbin/init','stat') and b'User:     0' in read('/sbin/init','stat'),'init permissions')
        check(read('/moy/board').strip()==board.encode(),'board')
        check(read('/moy/current')==b'a\n','slot')
        if w2:
            check(read('/moy/boot/boot.config')==fat('boot.config'),'eMMC config')
            check(read('/moy/boot/vmlinuz-'+W2)==fat('vmlinuz-'+W2),'eMMC kernel')
            check(len(read('/moy/loop.ko'))>4096,'loop module')
        else:
            check(b'root=PARTUUID=4d4f5903-01' in read('/boot/extlinux/extlinux.conf'),'extlinux')
            check(b'xunlong,orangepi-3-lts' in read('/boot/opi.dtb'),'H6 dtb')
            check(read('/boot/Image')[56:60]==b'ARM\x64','ARM64 Image')
        dest=Path(temp)/'system'
        run('debugfs','-R','dump /moy/a.sqfs '+str(dest),volume,stderr=sp.DEVNULL)
        check(sha(dest)==system,'system image')


def verify(out,compressed=False):
    data=(HERE/'developer.json').read_bytes()
    system=sha(out/'system.sqfs')
    for board in ('w2','opi3lts'):
        meta=release.decode(data,board)
        check(system==meta['sha256'] and (out/'system.sqfs').stat().st_size==meta['size'],'signature')
        img=out/(board+'.img')
        inspect(img,board,system)
        if compressed:
            with sp.Popen(['xz','-dc',str(img)+'.xz'],stdout=sp.PIPE) as p:
                check(hashlib.file_digest(p.stdout,'sha256').hexdigest()==sha(img),'compressed image')
                check(p.wait()==0,'xz')
        print(board,'verified',flush=True)


if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('out',type=Path)
    p.add_argument('--compressed',action='store_true')
    a=p.parse_args()
    verify(a.out,a.compressed)
