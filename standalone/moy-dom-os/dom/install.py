"""Opt-in temporary Wayland renderer. Does not install Wayland or alter APK releases."""
import argparse
import hashlib
import os
from pathlib import Path
import subprocess
import sys
import time
from zipfile import ZipFile

SERVICE='moy-wayland.service'
PANEL=Path('/opt/moy-wayland/runtime/opt/panel')
READY=Path('/run/moy-wayland/ready')
DROP=Path('/run/systemd/system/moy-wayland.service.d/90-dom1.conf')
PAYLOAD=Path('/run/moy-dom1/methods.json')
BIND='[Service]\nBindReadOnlyPaths=/run/moy-dom1/methods.json:/opt/panel/methods.json\n'
STOCK='13f89d659a501026bde86dcb54dfbcb049f215784d0ad0adf8c2ed1a48a5359c'
BRIDGE='375724c52284f4a2d4ab8230fbff17655cf11dd46ae6040a02510f4ff105e88a'


def ctl(*args,check=True):
    return subprocess.run(['systemctl',*args],check=check,timeout=40,stdout=subprocess.PIPE,text=True)


def active(unit):
    return ctl('is-active',unit,check=False).returncode==0


def require(ok,message):
    if not ok:
        raise RuntimeError(message)


def preflight():
    require(not active('moy-wayland-return.timer') and not active('moy-wayland-recover.service'),
            'Идёт установка или возврат Wayland. Изменений нет.')
    require(active(SERVICE) and ctl('is-enabled',SERVICE,check=False).returncode==0
            and not active('moy-panel.service') and READY.is_file(),
            'Сначала нужна работающая постоянная версия Wayland 1. Изменений нет.')
    require(READY.read_text().strip()=='0.6.28',
            'Тест подготовлен для интерфейса 0.6.28. Текущая версия остаётся на месте.')
    for file,digest in [('methods.json',STOCK),('panel_web.py',BRIDGE)]:
        path=PANEL/file
        require(path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest()==digest,
                'Другая версия Wayland. Изменений нет.')
    require(not DROP.exists() and not PAYLOAD.exists(),'DOM 1 уже подключён или остались файлы пробы.')


def write_new(path,body):
    path.parent.mkdir(mode=0o755,parents=True,exist_ok=True)
    require(not path.parent.is_symlink() and path.parent.stat().st_uid==0
            and not path.parent.stat().st_mode & 0o022,'Проверьте права каталога '+str(path.parent))
    with path.open('xb') as f:
        f.write(body)
        os.fchmod(f.fileno(),0o644)


def undo():
    if not DROP.exists():
        print('Временная настройка DOM 1 не подключена.')
        return
    require(not DROP.is_symlink() and DROP.read_text()==BIND,'Незнакомая настройка службы.')
    DROP.unlink()
    ctl('daemon-reload')
    if not active('moy-panel.service'):
        ctl('restart',SERVICE)
    PAYLOAD.unlink(missing_ok=True)
    print('Настройка DOM 1 снята.')


def install():
    preflight()
    with ZipFile(sys.argv[0]) as bundle:
        data=bundle.read('methods.json')
    write_new(PAYLOAD,data)
    try:
        write_new(DROP,BIND.encode())
    except BaseException:
        PAYLOAD.unlink(missing_ok=True)
        raise
    try:
        ctl('daemon-reload')
        ctl('restart',SERVICE)
        for _ in range(90):
            if active('moy-panel.service') or not active(SERVICE):
                raise RuntimeError('Панель не запустилась.')
            if READY.is_file():
                pid=int(ctl('show',SERVICE,'--property=MainPID','--value').stdout)
                live=Path('/proc')/str(pid)/'root/opt/panel/methods.json'
                require(pid>1 and live.read_bytes()==data,'Временный файл не подключён.')
                print('DOM 1 активен до перезагрузки. Интерфейс',READY.read_text().strip())
                return
            time.sleep(1)
        raise RuntimeError('Панель не подтвердила запуск.')
    except BaseException:
        undo()
        raise


if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('action',choices=['try','undo'])
    operation=args.parse_args().action
    if os.getuid()!=0:
        sys.exit('Требуется sudo')
    os.umask(0o022)
    try:
        (install if operation=='try' else undo)()
    except RuntimeError as err:
        sys.exit(str(err))
