"""Prepare the local W2 installer from a verified image, plus the wizard's catalog."""
from pathlib import Path
from zipfile import ZipFile, ZIP_STORED
import argparse
import json
import subprocess as sp

from build import HERE,W2,VERSION,sha
from verify import inspect


def package(out):
    img=out/'w2.img'
    inspect(img,'w2',sha(out/'system.sqfs'))
    with ZipFile(out/'w2-install.pyz','w',compression=ZIP_STORED) as z:
        z.write(HERE/'install_w2.py','__main__.py')
        z.write(HERE/'files/emmc.py','emmc.py')
        hashes={}
        for name,src in [('sbin/init',HERE/'files/init'),('moy/a.sqfs',out/'system.sqfs')]:
            z.write(src,'payload/'+name)
            hashes[name]=sha(src)
        import tempfile
        with tempfile.TemporaryDirectory(dir=out) as folder:
            root=Path(folder)/'volume'
            sp.run(['dd','if='+str(img),'of='+str(root),'bs=1M','skip=272','conv=sparse','status=none'],check=True)
            for name in ['moy/board','moy/busybox','moy/loop.ko','moy/overlay.ko','moy/boot/boot.config',
                        'moy/boot/vmlinuz-'+W2,'moy/boot/dtb-'+W2+'/amlogic/meson-s4-tanixw2.dtb']:
                dst=Path(folder)/'input'
                sp.run(['debugfs','-R','dump /'+name+' '+str(dst),root],stderr=sp.DEVNULL,check=True)
                if dst.stat().st_size==0:
                    raise ValueError(name)
                z.write(dst,'payload/'+name)
                hashes[name]=sha(dst)
                dst.unlink()
        z.writestr('payload.json',json.dumps(hashes))


def catalog(out):
    data={}
    for board in ('w2','opi3lts'):
        f=out/(board+'.img.xz')
        data[board]=dict(version=VERSION,sha256=sha(f),size=f.stat().st_size)
    (out/'images.json').write_text(json.dumps(data,indent=2)+'\n')


if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('out',type=Path)
    p.add_argument('--catalog',action='store_true')
    a=p.parse_args()
    if a.catalog:
        catalog(a.out.resolve())
    else:
        package(a.out.resolve())
