#!/usr/bin/python3
"""Root-side setup for the dedicated display. Never write a boot device or start the GUI as root."""
import argparse
import getpass
import grp
import hashlib
import ipaddress
import json
import os
from pathlib import Path
import platform
import pwd
import re
import shutil
import subprocess
import sys
import tempfile
import time
from urllib.parse import urlsplit

APP=Path('/opt/moy-dom-os')
UNITS=Path('/etc/systemd/system')
CONFIG=Path('/etc/moy-dom-os')
DATA=Path('/var/lib/moy-dom-os')
ACTIVE=CONFIG/'active'
TRIAL=CONFIG/'trial'
RUNTIME=Path('/run/moy-dom-screen')
USER='moy-panel'
SERVICES=['moy-interface.service','moy-interface.timer','moy-display.service','moy-panel.service','moy-restore.service','moy-restore.timer']
BLOCK=b'[Unit]\nConditionPathExists=!/etc/moy-dom-os/active\n'
GATES={'getty@tty1.service','display-manager.service','lightdm.service','gdm.service','gdm3.service','sddm.service','greetd.service','lxdm.service','nodm.service'}


def check(test,msg):
    if not test:
        raise ValueError(msg)


def read(path):
    try:
        return path.read_text(errors='replace').strip().strip(chr(0))
    except OSError:
        return ''


def put(path,data,mode=0o644,owner=None):
    if isinstance(data,str):
        data=data.encode()
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as out:
        try:
            if isinstance(data,Path):
                with data.open('rb') as src:
                    shutil.copyfileobj(src,out)
            else:
                out.write(data)
            out.flush()
            os.fchmod(out.fileno(),mode)
            if owner:
                os.fchown(out.fileno(),owner.pw_uid,owner.pw_gid)
            os.fsync(out.fileno())
            os.replace(out.name,path)
        finally:
            Path(out.name).unlink(missing_ok=True)


def display(base=Path('/sys/class/drm')):
    choices=[]
    for port in base.glob('card*-HDMI-A-*'):
        if not re.fullmatch('card[0-9]+-HDMI-A-[0-9]+',port.name) or read(port/'status')!='connected':
            continue
        modes=read(port/'modes').splitlines()
        try:
            edid=(port/'edid').read_bytes()[:128]
        except OSError:
            edid=b''
        label=''
        if len(edid)==128 and sum(edid)%256==0:
            for i in range(54,126,18):
                if edid[i:i+5]==bytes([0,0,0,252,0]):
                    label=re.sub('[^A-Za-z0-9 ._-]','',edid[i+5:i+18].decode('ascii','ignore')).strip()
        choices.append((read(port/'enabled')!='enabled',port.name,label,modes[0] if modes else 'auto'))
    check(choices,'Нет подключённого HDMI. Проверьте DRM и кабель.')
    _,port,label,preferred=sorted(choices)[0]
    return dict(port=port,device='/dev/dri/'+port.split('-')[0],monitor=label,preferred=preferred)


def generate():
    for _ in range(30):
        try:
            seen=display()
            if Path(seen['device']).exists():
                break
        except ValueError:
            pass
        time.sleep(1)
    else:
        raise ValueError('HDMI не готов')
    RUNTIME.mkdir(exist_ok=True,mode=0o755)
    put(RUNTIME/'kms.json',json.dumps({'device':seen['device'],'hwcursor':False}))
    option='--demo' if (CONFIG/'demo').exists() else ''
    paint='QTWEBENGINE_CHROMIUM_FLAGS=--disable-gpu\n' if read(CONFIG/'renderer')=='cpu' else ''
    put(RUNTIME/'output',paint+f'MOY_OUTPUT="{seen["port"]} {seen["monitor"]}"\nMOY_MODE={option}\n')
    print(seen)


def ctl(*args):
    return subprocess.run(['systemctl',*args],check=True,text=True,stdout=subprocess.PIPE).stdout.strip()


def gate(unit):
    check(unit in GATES or (re.fullmatch(r'[a-zA-Z0-9@_.-]+[.]service',unit) and
          re.search('kiosk|browser|chromium|firefox|ha-panel|wallpanel|weston|cage',unit,re.I)),
          'Неизвестная служба экрана '+unit)
    parent=UNITS/(unit+'.d')
    check(not parent.is_symlink(),'Проверьте '+str(parent))
    return parent/'98-moy-dom-os.conf'


def old_display():
    candidates={'getty@tty1.service'}
    if Path('/etc/systemd/system/display-manager.service').exists():
        candidates.add(ctl('show','display-manager.service','-p','Id','--value'))
    for comm in Path('/proc').glob('[0-9]*/comm'):
        if read(comm) not in {'Xorg','chrome','chromium','firefox','brave','weston','sway','cage','labwc','Xwayland','chromium-browse'}:
            continue
        group=read(comm.parent/'cgroup')
        m=re.search(r':/system[.]slice/([^/\n]+[.]service)',group)
        if m:
            candidates.add(m[1])
        elif group and '/user.slice/' not in group and '/getty@tty1.service' not in group:
            raise ValueError('Не удалось определить службу экрана, установка остановлена.')
    for unit in candidates:
        path=gate(unit)
        check(not path.is_symlink() and (not path.exists() or path.read_bytes()==BLOCK),'Конфликт '+str(path))
    return sorted(candidates)


def inspect():
    model=read(Path('/proc/device-tree/model'))
    print('Плата',model or 'не определена','·',platform.machine(),'·',platform.release())
    print('Носитель корня',subprocess.check_output(['findmnt','-n','-o','SOURCE,FSTYPE','/'],text=True).strip())
    print('Выход',display())
    print('DRM',', '.join(p.name for p in Path('/dev/dri').glob('*') if p.is_char_device()))
    touch=[p.name for p in Path('/run/udev/data').glob('c13:*') if 'ID_INPUT_TOUCHSCREEN=1' in read(p)]
    print('USB touch / udev',len(touch))
    print('Профиль замены',', '.join(old_display()))
    check(platform.machine() in ('aarch64','arm64') and Path('/run/systemd/system').exists(),'Нужен ARM64 и systemd')
    check(Path('/dev/tty1').exists() and Path(display()['device']).is_char_device(),'Нет tty1 или DRM')
    check(any(Path('/dev/dri').glob('renderD*')),'Не найден renderD*. Проверьте драйвер GPU.')
    check(touch,'Нет сенсора в udev. Проверьте USB и libinput.')
    for group in ('render','video','input'):
        grp.getgrnam(group)
    check(int(ctl('--version').split()[1])>=247,'Требуется systemd 247 или новее')
    check(not ACTIVE.exists(),'Панель уже активна. Сначала выполните restore.')


def validate_url(value):
    p=urlsplit(value)
    check(p.hostname and p.netloc and not p.username and not p.password and not p.query and not p.fragment
          and not re.search(r'[\s\\@]',value) and p.scheme in ('http','https') and p.port!=0,'Проверьте адрес HA')
    if p.scheme=='http':
        try:
            host=ipaddress.ip_address(p.hostname)
        except ValueError:
            raise ValueError('Для HTTP используйте локальный IP. Для имени хоста нужен HTTPS.')
        check(host.is_private and not host.is_unspecified and not host.is_multicast,'По внешней сети нужен HTTPS.')
    return value.rstrip('/')


def install(image, demo, digest, channel, renderer):
    inspect()
    old=old_display()
    check(Path('/usr/bin/apksigner').is_file(), 'Установите apksigner для проверки новых выпусков')
    if read(Path('/proc/sys/kernel/apparmor_restrict_unprivileged_userns'))=='1':
        print('AppArmor ограничивает user namespaces. При отказе WebEngine используйте автоматический возврат.')

    check(image.is_file() and image.stat().st_size>1000000,'Укажите образ SquashFS')
    check(re.fullmatch('[a-f0-9]{64}',digest),'Укажите SHA-256 образа')
    check(not TRIAL.exists(),'Предыдущая проба не завершена. Выполните restore.')
    if not demo:
        check(sys.stdin.isatty(),'Для ввода токена нужен терминал.')
        url=validate_url(input('Адрес HA: ').strip())
        token=getpass.getpass('Долгосрочный токен HA (ввод скрыт): ').strip()
        check(len(token)>30 and not re.search(r'\s',token),'Проверьте токен')
    try:
        u=pwd.getpwnam(USER)
        check(u.pw_dir==str(DATA) and u.pw_shell=='/usr/sbin/nologin' and u.pw_uid>0,'Имя пользователя занято')
    except KeyError:
        subprocess.run(['useradd','--system','--user-group','--no-create-home','--home-dir',str(DATA),
                        '--shell','/usr/sbin/nologin',USER],check=True)
        u=pwd.getpwnam(USER)
    try:
        updater=pwd.getpwnam('moy-release')
        check(updater.pw_uid>0 and updater.pw_shell=='/usr/sbin/nologin'
              and updater.pw_dir=='/var/lib/moy-dom-releases','Имя moy-release занято')
    except KeyError:
        subprocess.run(['useradd','--system','--user-group','--no-create-home','--home-dir','/var/lib/moy-dom-releases',
                        '--shell','/usr/sbin/nologin','moy-release'],check=True)
        updater=pwd.getpwnam('moy-release')
    releases=Path(updater.pw_dir)
    check(not releases.is_symlink(),'Проверьте папку выпусков')
    releases.mkdir(exist_ok=True)
    os.chown(releases,updater.pw_uid,updater.pw_gid)
    releases.chmod(0o755)
    for folder in (APP,CONFIG,DATA):
        check(not folder.is_symlink(),'Недопустимая ссылка '+str(folder))
        folder.mkdir(parents=True,exist_ok=True)
        if folder!=DATA:
            check(folder.stat().st_uid==0 and not folder.stat().st_mode & 0o022,'Проверьте права '+str(folder))
    os.chown(DATA,u.pw_uid,u.pw_gid);DATA.chmod(0o700)
    for unit in SERVICES:
        path=UNITS/unit
        check(not path.is_symlink() and (not path.exists() or path.read_bytes()==Path(__file__).with_name(unit).read_bytes()),
              'Конфликт службы '+unit)
    staged=APP/'panel.squashfs'
    put(staged,image)
    h=hashlib.sha256()
    with staged.open('rb') as f:
        check(f.read(4)==b'hsqs','Неизвестный образ')
        f.seek(0)
        for part in iter(lambda:f.read(1024*1024),b''):
            h.update(part)
    check(h.hexdigest()==digest,'Сумма образа не совпала')
    subprocess.run(['modprobe','loop'],check=True)
    subprocess.run(['modprobe','squashfs'],check=True)
    put(APP/'panel.py',Path(__file__))
    put(APP/'interface.py',Path(__file__).with_name('interface.py'))
    put(CONFIG/'renderer',renderer+'\n')
    put(CONFIG/'channel',channel+'\n')
    (DATA/'screen-ready').unlink(missing_ok=True)
    if demo:
        put(CONFIG/'demo','1')
    else:
        (CONFIG/'demo').unlink(missing_ok=True)
        put(DATA/'home.json',json.dumps(dict(url=url,token=token)),0o600,u)
    for unit in SERVICES:
        put(UNITS/unit,Path(__file__).with_name(unit))
    put(CONFIG/'previous',json.dumps(old))
    for unit in old:
        path=gate(unit)
        path.parent.mkdir(exist_ok=True)
        put(path,BLOCK)
    ctl('daemon-reload')
    ctl('enable','moy-panel.service','moy-restore.timer','moy-interface.timer')
    put(TRIAL,read(Path('/proc/sys/kernel/random/boot_id')))
    put(ACTIVE,'1')
    print('Проба готова. После перезагрузки есть 5 минут на keep. Иначе вернётся прежний запуск.')


def restore():
    old=json.loads((CONFIG/'previous').read_text())
    for unit in old:
        gate(unit)
    ACTIVE.unlink(missing_ok=True)
    TRIAL.unlink(missing_ok=True)
    ctl('--no-block','stop','moy-restore.timer')
    ctl('stop','moy-panel.service','moy-display.service')
    for unit in old:
        path=gate(unit)
        if path.is_file() and path.read_bytes()==BLOCK:
            path.unlink()
    ctl('disable','moy-panel.service','moy-restore.timer','moy-interface.timer')
    ctl('--no-block','stop','moy-interface.timer')
    ctl('daemon-reload')
    if len(old)>1:
        old=[x for x in old if x!='getty@tty1.service']
    ctl('--no-block','start',*old)
    print('Возвращён прежний запуск. При необходимости перезагрузите устройство.')


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('action',choices=['check','trial','keep','restore','display','status'])
    parser.add_argument('--image',type=Path,default=Path('moy-dom-arm64.squashfs'))
    parser.add_argument('--sha256',default='')
    parser.add_argument('--renderer',choices=['auto','cpu'],default='auto')
    parser.add_argument('--channel',choices=['main','beta','developer'],default='developer')
    parser.add_argument('--demo',action='store_true')
    a=parser.parse_args()
    check(os.getuid()==0,'Используйте sudo /usr/bin/python3 -I')
    os.environ.clear()
    os.environ.update(PATH='/usr/sbin:/usr/bin:/sbin:/bin',LANG='C.UTF-8')
    if a.action=='check':
        inspect()
    elif a.action=='trial':
        install(a.image,a.demo,a.sha256,a.channel,a.renderer)
    elif a.action=='keep':
        check(TRIAL.exists() and read(TRIAL)!=read(Path('/proc/sys/kernel/random/boot_id')),'Сначала перезагрузите плату')
        ctl('is-active','moy-panel.service')
        check((DATA/'screen-ready').is_file(),'Панель ещё не сообщила о загрузке. Проверьте подключение.')
        TRIAL.unlink()
        ctl('disable','--now','moy-restore.timer')
        print('Автозапуск сохранён')
    elif a.action=='restore':
        restore()
    elif a.action=='display':
        generate()
    else:
        print('Режим', 'проба' if TRIAL.exists() else 'постоянный' if ACTIVE.exists() else 'отключено')
        print(ctl('show','moy-panel.service','-p','ActiveState','-p','NRestarts'))


if __name__=='__main__':
    try:
        main()
    except (ValueError,OSError,KeyError,subprocess.CalledProcessError) as err:
        sys.exit('Ошибка: '+str(err))
