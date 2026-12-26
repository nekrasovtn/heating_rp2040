#!/usr/bin/python3
"""Build a portable, read-only ARM64 userspace without root, chroot or postinst."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import runpy
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
from urllib.request import urlopen
from urllib.parse import quote

SOURCE = Path(__file__).resolve().parents[1]
PACKAGES = SOURCE / 'os/packages.json'


def sha(path):
    h = hashlib.sha256()
    with path.open('rb') as f:
        for piece in iter(lambda: f.read(1024*1024), b''):
            h.update(piece)
    return h.hexdigest()


def acquire(pkg, cache):
    name = pkg['sha256']
    target = cache / (name + '.deb')
    if target.is_file() and sha(target) == name:
        return target
    mirrors = ['ftp.debian.org','deb.debian.org','mirrors.kernel.org']
    for count in range(3):
        url='https://'+mirrors[count]+'/debian/'+quote(pkg['path'],safe='/+~')
        try:
            with urlopen(url, timeout=90) as r, tempfile.NamedTemporaryFile(dir=cache,delete=False) as f:
                try:
                    shutil.copyfileobj(r, f)
                    f.flush()
                    if sha(Path(f.name)) != name:
                        raise ValueError('SHA-256 mismatch: '+pkg['name'])
                    os.replace(f.name, target)
                finally:
                    Path(f.name).unlink(missing_ok=True)
            return target
        except OSError:
            if count == 2:
                raise
            time.sleep(2**count)


def assemble(root, archive, binary, cache):
    for package in archive:
        subprocess.run(['dpkg-deb', '-x', package, root], check=True)
    (root/'lib').symlink_to('usr/lib')
    for d in ['dev','proc','sys','var/lib/moy-dom-releases','run/udev','run/moy-dom-screen','var/lib/moy-dom-os','tmp','opt/moy-dom','run/user']:
        (root/d).mkdir(parents=True,exist_ok=True)
    root.chmod(0o755)
    (root/'tmp').chmod(0o1777)
    for filename in ['resolv.conf','hosts','localtime','machine-id']:
        (root/'etc'/filename).touch()
    (root/'etc/nsswitch.conf').write_text('hosts: files dns\n')
    (root/'etc/os-release').write_text('ID=moy-dom\nNAME="Мой дом OS"\nVERSION_ID=0.5.0-alpha2\n')
    dest = root/'opt/moy-dom'
    if binary.read_bytes()[:6] != b'\x7fELF\x02\x01' or binary.read_bytes()[18:20]!=b'\xb7\x00':
        raise ValueError("Нужен исполняемый файл ARM64")
    shutil.copyfile(binary, dest/'moy-dom')
    (dest/'moy-dom').chmod(0o755)
    for f in [*(SOURCE/'app').glob('*.qml'),*(SOURCE/'app').glob('*.js'), SOURCE/'app/demo.json', SOURCE/'LICENSE',SOURCE/'NOTICE',PACKAGES]:
        shutil.copyfile(f,dest/f.name)
        (dest/f.name).chmod(0o644)
    runpy.run_path(str(SOURCE/'os/interface.py'))['baseline'](dest/'assets',cache)
    for path in ['usr/lib/qt6/libexec/QtWebEngineProcess','usr/lib/aarch64-linux-gnu/qt6/qml/QtWebEngine/qmldir','lib/ld-linux-aarch64.so.1','usr/lib/aarch64-linux-gnu/qt6/plugins/platforms/libqeglfs.so',
                 'usr/lib/aarch64-linux-gnu/dri/panfrost_dri.so','usr/lib/aarch64-linux-gnu/qt6/plugins/tls/libqopensslbackend.so']:
        if not (root/path).exists():
            raise ValueError('Отсутствует '+path)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--binary',type=Path,default=SOURCE/'bin/moy-dom')
    parser.add_argument('--cache',type=Path,default=Path.home()/'.cache/moy-dom-os')
    parser.add_argument('--output',type=Path,default=Path('moy-dom-arm64.squashfs'))
    args = parser.parse_args()
    if os.getuid()==0:
        raise SystemExit('Запустите сборку без sudo')
    os.umask(0o022)
    args.cache.mkdir(parents=True,exist_ok=True)
    data = json.loads(PACKAGES.read_text())
    print('Проверка пакетов ARM64:',len(data),flush=True)
    with ThreadPoolExecutor(4) as pool:
        archives=list(pool.map(lambda p:acquire(p,args.cache),data))
    out=args.output.absolute()
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out.parent) as tmp:
        root=Path(tmp)/'root'
        root.mkdir()
        print('Сборка образа…',flush=True)
        assemble(root, archives, args.binary, args.cache)
        image=Path(tmp)/'moy-dom.squashfs'
        subprocess.run(['mksquashfs',root,image,'-all-root','-noappend','-comp','gzip','-processors','2',
                        '-no-progress','-no-xattrs','-mem','96M'],check=True)
        os.replace(image,out)
    print(sha(out),out)


if __name__=='__main__':
    main()
