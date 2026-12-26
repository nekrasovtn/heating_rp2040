#!/usr/bin/python3
"""Root-side setup for the dedicated display. Never write a boot device or start the GUI as root."""
import argparse
import grp
import hashlib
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

APP=Path('/opt/moy-dom-os')
UNITS=Path('/etc/systemd/system')
CONFIG=Path('/etc/moy-dom-os')
DATA=Path('/var/lib/moy-dom-os')
ACTIVE=CONFIG/'active'
TRIAL=CONFIG/'trial'
RUNTIME=Path('/run/moy-dom-screen')
USER='moy-panel'
SERVICES=['moy-hdmi.service','moy-interface.service','moy-interface.timer','moy-display.service','moy-panel.service','moy-restore.service','moy-restore.timer']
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


def timing(mode):
    size=f'{mode.hdisplay}x{mode.vdisplay}'
    pixels=mode.htotal*mode.vtotal
    rate=mode.clock*1000/pixels if pixels else mode.vrefresh
    if mode.flags & (1<<4):
        rate*=2
    if mode.flags & (1<<5):
        rate/=2
    return size,round(rate/max(mode.vscan,1),3)


def connector_order(lib,fd):
    # The EGLFS connector index is the position in drmModeRes.connectors.
    # Neither the HDMI suffix nor a sorted list of sysfs names is that index.
    import ctypes as c
    class Resources(c.Structure):
        _fields_=[(key,kind) for name in ('fbs','crtcs','connectors','encoders')
                  for key,kind in (('count_'+name,c.c_int),(name,c.POINTER(c.c_uint32)))]
    lib.drmModeGetResources.argtypes=[c.c_int]
    lib.drmModeGetResources.restype=c.POINTER(Resources)
    lib.drmModeFreeResources.argtypes=[c.POINTER(Resources)]
    lib.drmModeFreeResources.restype=None
    ptr=lib.drmModeGetResources(fd)
    if not ptr:
        return []
    try:
        res=ptr.contents
        if res.connectors and 0<res.count_connectors<=4096:
            return res.connectors[:res.count_connectors]
        return []
    finally:
        lib.drmModeFreeResources(ptr)


def drm_details(device,connector):
    """Read the connector and its own CRTC. No probing, mode setting or master request."""
    import ctypes as c
    U=c.c_uint32

    class Mode(c.Structure):
        _fields_=[('clock',U)]+[(s,c.c_uint16) for s in (
            'hdisplay hstart hend htotal skew vdisplay vstart vend vtotal vscan').split()]+[
            ('vrefresh',U),('flags',U),('type',U),('name',c.c_char*32)]

    class Connector(c.Structure):
        _fields_=[(s,U) for s in 'id encoder kind index connected width height subpixel count'.split()]+[
            ('modes',c.POINTER(Mode))]

    class Encoder(c.Structure):
        _fields_=[('id',U),('type',U),('crtc',U),('possible',U)]

    class Crtc(c.Structure):
        _fields_=[(s,U) for s in 'id buffer x y width height valid'.split()]+[('mode',Mode)]

    info={}
    if not connector.isdecimal():
        return info
    try:
        lib=c.CDLL('libdrm.so.2')
        with open(device,'rb',buffering=0) as card:
            order=connector_order(lib,card.fileno())
            if int(connector) in order:
                info['index']=order.index(int(connector))
                info['order']=order

            def get(name,kind,ident,inspect):
                if not ident:
                    return
                func=getattr(lib,'drmModeGet'+name)
                free=getattr(lib,'drmModeFree'+name.replace('Current',''))
                func.argtypes=[c.c_int,U]
                func.restype=c.POINTER(kind)
                free.argtypes=[func.restype]
                free.restype=None
                obj=func(card.fileno(),ident)
                if obj:
                    try:
                        inspect(obj.contents)
                    finally:
                        free(obj)

            def crtc(out):
                if out.valid:
                    info['active'],info['hz']=timing(out.mode)

            def port(item):
                if item.modes and item.count<4096:
                    for m in item.modes[:item.count]:
                        if m.type & (1<<3):  # DRM_MODE_TYPE_PREFERRED
                            info['preferred']=timing(m)[0]
                            break
                def encoder(enc):
                    info.update(crtc=enc.crtc,possible=enc.possible)
                    get('Crtc',Crtc,enc.crtc,crtc)
                get('Encoder',Encoder,item.encoder,encoder)

            get('ConnectorCurrent',Connector,int(connector),port)
    except (OSError,AttributeError,ImportError):
        pass
    return info


def display(base=Path('/sys/class/drm')):
    choices=[]
    for port in base.glob('card*-HDMI-A-*'):
        if not re.fullmatch('card[0-9]+-HDMI-A-[0-9]+',port.name) or read(port/'status')!='connected':
            continue
        choices.append((read(port/'enabled')!='enabled',port))
    check(choices,'Нет подключённого HDMI. Проверьте DRM и кабель.')
    _,port=min(choices)
    modes=list(dict.fromkeys(v for v in read(port/'modes').splitlines() if re.fullmatch(r'\d+x\d+',v)))
    try:
        edid=(port/'edid').read_bytes()[:128]
    except OSError:
        edid=b''
    label=''
    valid=(len(edid)==128 and edid.startswith(bytes([0]+[255]*6+[0])) and sum(edid)%256==0)
    if valid:
        for i in range(54,126,18):
            if edid[i:i+5]==bytes([0,0,0,252,0]):
                label=re.sub('[^A-Za-z0-9 ._-]','',edid[i+5:i+18].decode('ascii','ignore')).strip()
    device='/dev/dri/'+port.name.split('-')[0]
    connector=read(port/'connector_id')
    info=drm_details(device,connector)
    return dict(port=port.name,device=device,monitor=label or '—',edid=valid,
                connector=connector,index=info.get('index'),order=info.get('order',[]),
                crtc=info.get('crtc'),possible=info.get('possible'),
                active=info.get('active'),hz=info.get('hz'),preferred=info.get('preferred'),modes=modes)


def kms(seen,previous):
    result={'device':seen['device'],'hwcursor':False}
    name='HDMI'+seen['port'].rsplit('-',1)[1]
    if not seen['edid']:
        # With no EDID, different monitors all have the same empty label.
        # Let Qt retain the full active timing, not just its rounded size.
        if seen.get('active'):
            result['outputs']=[{'name':name,'mode':'current'}]
        return result
    # Reuse an observed resolution only if this connector still advertises it.
    # Do not impose the previous refresh rate or construct custom modelines.
    if (previous.get('edid') and previous.get('port','').partition('-')[2]==seen['port'].partition('-')[2]
            and previous.get('monitor')==seen['monitor']
            and previous.get('active') in seen['modes']):
        result['outputs']=[{'name':name,'mode':previous['active']}]
    return result


def hdmi_index(seen):
    index=seen.get('index')
    order=seen.get('order',[])
    check(type(index) is int and 0<=index<len(order) and str(order[index])==seen.get('connector'),
          'Не удалось определить разъём HDMI в libdrm. Проверьте libdrm2 и connector_id.')
    return index


def generate():
    for attempt in range(30):
        try:
            seen=display()
            hdmi_index(seen)
            if Path(seen['device']).exists() and seen['modes'] and (seen['edid'] or attempt>=5):
                break
        except ValueError:
            pass
        time.sleep(1)
    else:
        raise ValueError('HDMI не готов')
    RUNTIME.mkdir(exist_ok=True,mode=0o755)
    layout=kms(seen,json.loads(read(CONFIG/'display.json') or '{}'))
    put(RUNTIME/'kms.json',json.dumps(layout))
    option='--demo' if (CONFIG/'demo').exists() else ''
    paint='QTWEBENGINE_CHROMIUM_FLAGS=--disable-gpu\n' if read(CONFIG/'renderer')=='cpu' else ''
    # Qt 6.8 considers other outputs before reading the requested HDMI mode.
    paint+=f'QT_QPA_EGLFS_KMS_CONNECTOR_INDEX={hdmi_index(seen)}\n'
    paint+='QT_LOGGING_RULES=qt.qpa.eglfs.kms.debug=true\n'
    paint+='QSG_INFO=1\n'
    put(RUNTIME/'output',paint+f'MOY_OUTPUT="{seen["port"]} {seen["monitor"]}"\nMOY_MODE={option}\n')
    print(seen,layout)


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
    seen=display()
    print('Выход',seen['port'],seen['monitor'],'· EDID', 'OK' if seen['edid'] else 'не прочитан')
    print('Активный режим',seen['active'] or 'не определён',str(seen['hz'])+' Гц' if seen['hz'] else '')
    print('Предпочтительный режим DRM',seen['preferred'] or 'не определён')
    print('DRM HDMI: ID',seen['connector'],'· порядок',seen['order'],'· индекс Qt',hdmi_index(seen),
          '· CRTC',seen['crtc'],'· маска',seen['possible'])
    print('Доступные размеры',', '.join(seen['modes']) or 'нет')
    for dev in Path('/sys/class/drm').glob('renderD*'):
        driver=dev/'device/driver'
        print('Драйвер',dev.name,driver.resolve().name if driver.is_symlink() else 'не определён')
    print('DRM',', '.join(p.name for p in Path('/dev/dri').glob('*') if p.is_char_device()))
    touch=[p.name for p in Path('/run/udev/data').glob('c13:*') if 'ID_INPUT_TOUCHSCREEN=1' in read(p)]
    print('Записи сенсорного ввода udev',len(touch))
    print('Профиль замены',', '.join(old_display()))
    check(platform.machine() in ('aarch64','arm64') and Path('/run/systemd/system').exists(),'Нужен ARM64 и systemd')
    check(Path('/dev/tty1').exists() and Path(seen['device']).is_char_device(),'Нет tty1 или DRM')
    check(any(Path('/dev/dri').glob('renderD*')),'Не найден renderD*. Проверьте драйвер GPU.')
    check(touch,'Нет сенсора в udev. Проверьте USB и libinput.')
    for group in ('render','video','input'):
        grp.getgrnam(group)
    check(int(ctl('--version').split()[1])>=247,'Требуется systemd 247 или новее')
    check(not ACTIVE.exists(),'Панель уже активна. Сначала выполните restore.')
    return seen


def watch_hdmi():
    # A running Qt process is not proof of HDMI output. Only act on a
    # definite error from this invocation during a trial, never old logs.
    invocation=ctl('show','moy-panel.service','-p','InvocationID','--value')
    if not re.fullmatch('[a-f0-9]{32}',invocation) or not TRIAL.exists():
        return
    time.sleep(25)
    if not TRIAL.exists() or ctl('show','moy-panel.service','-p','InvocationID','--value')!=invocation:
        return
    log=subprocess.check_output(['journalctl','-b','--no-pager','-o','cat','-n','500',
            '_SYSTEMD_UNIT=moy-panel.service','_SYSTEMD_INVOCATION_ID='+invocation],
            text=True,errors='replace')
    if re.search(r'No usable crtc/encoder pair for connector "?HDMI[0-9]+',log) and TRIAL.exists():
        print('Qt не получил HDMI. Возвращаем прежний экран.')
        ctl('--no-block','start','moy-restore.service')


def retry():
    # Reuse only an already installed, root-controlled alpha3 image after restore.
    image=APP/'panel.squashfs'
    for f in (APP,image,APP/'panel.py'):
        check(not f.is_symlink() and f.stat().st_uid==0 and not f.stat().st_mode & 0o022,
              'Небезопасный путь '+str(f))
    check(image.is_file() and (APP/'panel.py').is_file(),'Сначала установите образ')
    old=(APP/'panel.py').read_bytes()
    check(old==Path(__file__).read_bytes() or hashlib.sha256(old).hexdigest()==
          '4193c76219b47afa7172dd7dd6035ac7a5188749ef278d291d1294525e0aa3be',
          'Повторный запуск предназначен для Alpha 3')
    check(not ACTIVE.exists() and not TRIAL.exists(),'Сначала выполните restore')
    channel=read(CONFIG/'channel')
    renderer=read(CONFIG/'renderer')
    check(channel in ('main','beta','developer') and renderer in ('auto','cpu'),'Проверьте конфигурацию')
    install(image,False,None,channel,renderer)


def install(image, demo, digest, channel, renderer):
    seen=inspect()
    old=old_display()
    check(Path('/usr/bin/apksigner').is_file(), 'Установите apksigner для проверки новых выпусков')
    if read(Path('/proc/sys/kernel/apparmor_restrict_unprivileged_userns'))=='1':
        print('AppArmor ограничивает user namespaces. При отказе WebEngine используйте автоматический возврат.')

    check(image.is_file() and image.stat().st_size>1000000,'Укажите образ SquashFS')
    check((digest is None and image==APP/'panel.squashfs') or re.fullmatch('[a-f0-9]{64}',digest),'Укажите SHA-256 образа')
    check(not TRIAL.exists(),'Предыдущая проба не завершена. Выполните restore.')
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
    units={}
    for unit in SERVICES:
        path=UNITS/unit
        stock=Path(__file__).with_name(unit).read_bytes()
        # Allow only our original timer and its longer first-login variant.
        live=stock.replace(b'OnActiveSec=5min',b'OnActiveSec=15min') if unit=='moy-restore.timer' else stock
        units[unit]=stock if demo else live
        check(not path.is_symlink() and (not path.exists() or path.read_bytes() in (stock,live)),
              'Конфликт службы '+unit)
    staged=APP/'panel.squashfs'
    if digest is not None:
        put(staged,image)
    h=hashlib.sha256()
    with staged.open('rb') as f:
        check(f.read(4)==b'hsqs','Неизвестный образ')
        if digest is not None:
            f.seek(0)
            for part in iter(lambda:f.read(1024*1024),b''):
                h.update(part)
            check(h.hexdigest()==digest,'Сумма образа не совпала')
    subprocess.run(['modprobe','loop'],check=True)
    subprocess.run(['modprobe','squashfs'],check=True)
    put(APP/'panel.py',Path(__file__))
    put(APP/'interface.py',Path(__file__).with_name('interface.py'))
    put(CONFIG/'display.json',json.dumps(seen))
    put(CONFIG/'renderer',renderer+'\n')
    put(CONFIG/'channel',channel+'\n')
    (DATA/'screen-ready').unlink(missing_ok=True)
    if demo:
        put(CONFIG/'demo','1')
    else:
        (CONFIG/'demo').unlink(missing_ok=True)
        print('Адрес и вход в Home Assistant — на сенсорном экране после перезагрузки.')
    for unit in SERVICES:
        put(UNITS/unit,units[unit])
    put(CONFIG/'previous',json.dumps(old))
    for unit in old:
        path=gate(unit)
        path.parent.mkdir(exist_ok=True)
        put(path,BLOCK)
    ctl('daemon-reload')
    ctl('enable','moy-hdmi.service','moy-panel.service','moy-restore.timer','moy-interface.timer')
    put(TRIAL,read(Path('/proc/sys/kernel/random/boot_id')))
    put(ACTIVE,'1')
    print(f'Проба готова. После перезагрузки есть {5 if demo else 15} минут на keep. Иначе вернётся прежний запуск.')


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
    ctl('disable','moy-hdmi.service','moy-panel.service','moy-restore.timer','moy-interface.timer')
    ctl('--no-block','stop','moy-interface.timer')
    ctl('daemon-reload')
    if len(old)>1:
        old=[x for x in old if x!='getty@tty1.service']
    ctl('--no-block','start',*old)
    print('Возвращён прежний запуск. При необходимости перезагрузите устройство.')


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('action',choices=['check','retry','watch-hdmi','trial','keep','restore','display','status'])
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
    elif a.action=='retry':
        retry()
    elif a.action=='watch-hdmi':
        watch_hdmi()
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
