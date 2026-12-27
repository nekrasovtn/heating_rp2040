#!/usr/bin/python3
"""Upgrade a dedicated Alpha 3 display in place. Never replace the host's apt sources."""
import argparse
import grp
import hashlib
import os
from pathlib import Path
import platform
import pwd
import shutil
import subprocess
import sys
import tempfile
import time
from urllib.request import urlopen

BASE = Path(__file__).resolve().parent
DEST = Path('/opt/moy-wayland')
OLD = Path('/opt/moy-dom-os')
CFG = Path('/etc/moy-dom-os')
UNITS = Path('/etc/systemd/system')
WL = 'moy-wayland.service'
QT = 'moy-panel.service'
SEAT = 'moy-seat.service'
GUARD = 'moy-wayland-return'
KEY = '9ea7778e443144ca490668737a8ab22dd3e748bb99e805e22ec055abeb3c7fac'
DEBS = """sway seatd chromium python3-aiohttp python3-plyvel libgl1-mesa-dri libegl-mesa0
libgles2 fonts-dejavu-core fonts-noto-color-emoji xkb-data libgl1 libglx-mesa0 shared-mime-info
media-types libnss3 libgtk-3-0t64 dash libglib2.0-bin gsettings-desktop-schemas
libglib2.0-0t64 adwaita-icon-theme""".split()


def require(value,msg):
    if not value:
        raise RuntimeError(msg)


def ctl(*args,check=True):
    return subprocess.run(['systemctl',*args],check=check,timeout=80).returncode==0


def active(unit):
    return ctl('is-active','--quiet',unit,check=False)


def safe(path):
    return path.is_dir() and not path.is_symlink() and path.stat().st_uid==0 and not path.stat().st_mode & 0o022


def repositories(work):
    # Use a fixed Debian trust anchor also on Ubuntu. The package indexes, their
    # expiry and all .deb hashes are then checked by apt.
    filename = 'debian-archive-keyring_2025.1_all.deb'
    with urlopen('https://deb.debian.org/debian/pool/main/d/debian-archive-keyring/'+filename,timeout=60) as r:
        content = r.read(2048*1024)
    require(hashlib.sha256(content).hexdigest()==KEY,'Не совпала сумма связки ключей Debian')
    archive = work/filename
    archive.write_bytes(content)
    subprocess.run(['dpkg-deb','-x',archive,work/'keys'],check=True)
    key = work/'keys/usr/share/keyrings/debian-archive-keyring.gpg'
    require(key.is_file(),'Нет связки ключей Debian')
    for folder in ('lists/partial','cache/archives/partial','log','empty'):
        (work/folder).mkdir(parents=True)
    (work/'status').touch()
    (work/'sources.list').write_text(
        f'deb [signed-by={key}] https://deb.debian.org/debian trixie main\n'
        f'deb [signed-by={key}] https://deb.debian.org/debian-security trixie-security main\n')
    conf = work/'apt.conf'
    conf.write_text(f'''Dir::Etc::parts "{work}/empty";
Dir::Etc::main "/dev/null";
Dir::Etc::sourceparts "{work}/empty";
Dir::Etc::sourcelist "{work}/sources.list";
Dir::Etc::preferencesparts "{work}/empty";
Dir::Etc::preferences "/dev/null";
Dir::State "{work}";
Dir::State::status "{work}/status";
Dir::Cache "{work}/cache";
Dir::Log "{work}/log";
APT::Architecture "arm64";
APT::Architectures {{ "arm64"; }};
Acquire::Languages "none";
Acquire::Retries "3";
Acquire::https::Timeout "75";
APT::Update::Error-Mode "any";
''')
    return dict(os.environ,APT_CONFIG=str(conf),LC_ALL='C')


def packages(work,root):
    env = repositories(work)
    apt = ['/usr/bin/apt-get','-q','--no-install-recommends']
    subprocess.run([*apt,'update'],env=env,check=True)
    subprocess.run([*apt,'--download-only','-y','install',*DEBS],env=env,check=True)
    print('Подготовка изолированной системы ARM64…',flush=True)
    archives = sorted((work/'cache/archives').glob('*.deb'))
    for package in archives:
        subprocess.run(['dpkg-deb','-x',package,root],check=True)
    (root/'packages.txt').write_text(''.join(f.name+'\n' for f in archives))


def prepare(root):
    root.chmod(0o755)
    for folder in ('opt/panel','etc/ssl/certs','run/udev','run/moy-seat','run/moy-wayland',
                   'var/lib/moy-dom-releases','var/lib/moy-dom-os','tmp','proc','sys','dev'):
        (root/folder).mkdir(parents=True,exist_ok=True)
    for file in ('hosts','resolv.conf','localtime','machine-id'):
        (root/'etc'/file).touch()
    user = pwd.getpwnam('moy-panel')
    (root/'etc/passwd').write_text('root:x:0:0:root:/root:/bin/sh\n'
        f'moy-panel:x:{user.pw_uid}:{user.pw_gid}:Panel:/var/lib/moy-dom-os:/usr/sbin/nologin\n')
    groups = ('moy-panel','video','render','input')
    (root/'etc/group').write_text('root:x:0:\n'+''.join(
        f'{g}:x:{grp.getgrnam(g).gr_gid}:moy-panel\n' for g in groups))
    (root/'etc/nsswitch.conf').write_text('passwd: files\ngroup: files\nhosts: files dns\n')
    app = root/'opt/panel'
    for f in BASE.iterdir():
        if f.is_file() and (f.suffix in ('.js','.py','.html','.conf','.json','.md') or f.name in ('NOTICE','LICENSE')):
            shutil.copyfile(f,app/f.name)
            (app/f.name).chmod(0o644)
    # Read only the original signed/pinned APK resources, never the Qt engine.
    subprocess.run(['unsquashfs','-no-progress','-d',str(root/'extract'),
                    OLD/'panel.squashfs','opt/moy-dom/assets'],check=True)
    (root/'extract/opt/moy-dom/assets').rename(app/'assets')
    shutil.rmtree(root/'extract')
    for name in ('usr/lib/chromium/chromium','usr/bin/python3','usr/bin/sway','usr/bin/swaymsg',
                 'usr/sbin/seatd','usr/lib/aarch64-linux-gnu/dri/panfrost_dri.so',
                 'opt/panel/assets/index.html','opt/panel/assets/version','opt/panel/methods.json',
                 'opt/panel/steady.js','opt/panel/meter.js','opt/panel/bridge.js','opt/panel/platform.js'):
        require((root/name).is_file(),'Не найден '+name)
    # Keep the existing Panfrost upgrade when present. Do not copy Qt or its launcher.
    mesa = OLD/'mesa-26.1.6-1~bpo13+1'
    if safe(mesa) and (mesa/'panfrost_dri.so').is_file():
        lib = root/'usr/lib/aarch64-linux-gnu'
        for name in ('libgbm.so.1','libEGL_mesa.so.0','libGLX_mesa.so.0','libgallium-26.1.6-1~bpo13+1.so',
                     'gbm/dri_gbm.so','dri/libdril_dri.so'):
            target = lib/name
            target.parent.mkdir(exist_ok=True)
            target.unlink(missing_ok=True)
            shutil.copyfile(mesa/name.removeprefix('dri/'),target)
        print('Сохранён драйвер Mesa 26.1.6',flush=True)
    subprocess.run(['chroot',root,'/usr/bin/glib-compile-schemas','/usr/share/glib-2.0/schemas'],check=True)
    subprocess.run(['chroot',root,'/usr/bin/python3','-I','-c',
        'import sys; sys.path.insert(0,"/opt/panel"); import run, plyvel, aiohttp; print("Runtime OK")'],check=True)
    # Resolve dynamic libraries before switching the screen.
    for path in ('/usr/bin/sway','/usr/sbin/seatd','/usr/lib/chromium/chromium'):
        subprocess.run(['chroot',root,'/lib/ld-linux-aarch64.so.1','--list',path],stdout=-3,check=True)


def rollback():
    ctl('stop',GUARD+'.timer',check=False)
    ctl('disable','--now',WL,check=False)
    ctl('stop',SEAT,check=False)
    ctl('reset-failed',QT,check=False)
    ctl('enable','--now',QT,'moy-interface.timer')
    print('Восстановлен запуск прежней версии «Моего дома».',flush=True)


def activate():
    for name in (WL,SEAT,'moy-wayland-recover.service'):
        target = UNITS/name
        require(not target.is_symlink(),'Проверьте '+name)
        shutil.copyfile(BASE/name,target)
        target.chmod(0o644)
    ctl('daemon-reload')
    ctl('enable','--now','moy-interface.timer')
    ctl('reset-failed',WL,SEAT,check=False)
    subprocess.run(['systemd-run','--unit='+GUARD,'--on-active=4min','--timer-property=AccuracySec=1s',
                    '/usr/bin/python3','-I',DEST/'install.py','undo'],check=True)
    try:
        # Keep the previous service enabled until the first full-size window is ready.
        ctl('start',WL)
        for _ in range(165):
            if active(WL) and Path('/run/moy-wayland/ready').is_file():
                time.sleep(3)
                if active(WL) and Path('/run/moy-wayland/ready').is_file():
                    break
            if active(QT) or ctl('is-failed','--quiet',WL,check=False):
                raise RuntimeError('Служба Wayland не запустилась')
            time.sleep(1)
        else:
            raise RuntimeError('Экран не подтвердил запуск')
        ctl('enable',WL)
        ctl('disable',QT)
        ctl('stop',GUARD+'.timer')
    except BaseException:
        rollback()
        raise
    print('Мой дом · Wayland запущен. Обновление интерфейса включено.',flush=True)


def install():
    require(platform.machine()=='aarch64','Нужна плата ARM64')
    require(safe(OLD) and (OLD/'panel.squashfs').is_file() and (CFG/'active').exists(),
            'Требуется установленная панель «Мой дом OS» Alpha 3')
    require(not (CFG/'trial').exists() and not (CFG/'demo').exists(),
            'Сначала завершите пробный режим Alpha 3')
    require(not active(WL) and not active(SEAT) and active(QT),'Для перехода должна работать прежняя панель')
    require(shutil.disk_usage('/opt').free>1500*1024**2,'Нужно 1,5 ГБ свободного места в /opt')
    for cmd in ('dpkg-deb','unsquashfs','chroot','systemd-run','apksigner'):
        require(shutil.which(cmd),'Не найдена программа '+cmd)
    DEST.mkdir(mode=0o755,exist_ok=True)
    require(safe(DEST),'Проверьте права /opt/moy-wayland')
    dest = DEST/'runtime'
    require(not dest.exists() or (safe(dest) and (dest/'opt/panel/run.py').is_file()),
            'Каталог runtime уже занят')
    with tempfile.TemporaryDirectory(dir=DEST) as tmp:
        work = Path(tmp)
        work.chmod(0o711)
        root = work/'runtime'
        packages(work,root)
        prepare(root)
        if dest.exists():
            dest.rename(work/'prior')
        root.rename(dest)
        shutil.copyfile(BASE/'install.py',DEST/'install.py')
        (DEST/'install.py').chmod(0o644)
    activate()


if __name__=='__main__':
    args = argparse.ArgumentParser()
    args.add_argument('action',choices=['install','undo'])
    operation = args.parse_args().action
    if os.getuid()!=0:
        sys.exit('Запустите через sudo')
    os.umask(0o022)
    if operation=='undo':
        rollback()
    else:
        install()
