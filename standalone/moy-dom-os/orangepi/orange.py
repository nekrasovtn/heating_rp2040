"""One-boot Wayland trial alongside the original Orange Pi tty1/X11 panel."""
import argparse
import fcntl
import grp
import html
import ipaddress
import json
import os
from pathlib import Path
import platform
import pwd
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import time
from urllib.parse import urlsplit
from zipfile import ZipFile

BASE = Path('/opt/moy-opi')
RUNTIME = BASE/'runtime'
PROGRAM = BASE/'orange-quick2.pyz'
ONCE = BASE/'trial'
KEEP = BASE/'confirmed'
SELECTED = Path('/run/moy-opi-selected')
READY = Path('/run/moy-opi/ready')
UNITS = Path('/etc/systemd/system')
OLD = 'getty@tty1.service'
DROP = UNITS/(OLD+'.d')/'91-moy-opi.conf'
PANEL = 'moy-opi.service'
SEAT = 'moy-opi-seat.service'
GUARD = 'moy-opi-return.timer'
UPDATE = 'moy-opi-update.timer'
ACCOUNTS = ('moy-opi', 'moy-opi-ui')
STORE = Path('/var/lib/moy-opi-ui')
BUNDLE = Path(sys.argv[0]).resolve()
DRM = Path('/sys/class/drm')
BOOT_ID = Path('/proc/sys/kernel/random/boot_id')
SPACE = 2 * 1024**3


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def system(*args, check=True):
    return subprocess.run(['systemctl', *args], check=check, timeout=40,
                          stdout=subprocess.PIPE, text=True)


def active(unit):
    return system('is-active', '--quiet', unit, check=False).returncode == 0


def trusted_dir(path):
    st = path.lstat()
    require(stat.S_ISDIR(st.st_mode) and not st.st_uid and not st.st_mode & 0o022,
            'Проверьте владельца и права ' + str(path))


def write(path, data, mode=0o644):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        try:
            f.write(data)
            f.flush()
            os.fchmod(f.fileno(), mode)
            os.fsync(f.fileno())
            os.replace(f.name, path)
        finally:
            Path(f.name).unlink(missing_ok=True)


def port(folder):
    choices = []
    for p in folder.glob('card*-HDMI-A-*'):
        if not re.fullmatch(r'card\d+-HDMI-A-\d+', p.name):
            continue
        if (p/'status').read_text().strip() == 'connected' and (p/'modes').read_text().strip():
            choices.append(p.name)
    if len(choices) == 1:
        return choices[0]
    return None


def server(value):
    """Only import an origin, never an old URL path, credential or token."""
    try:
        if not isinstance(value, str) or len(value) > 1024 or re.search(r'[\s\\@?#%\x00-\x1f]', value):
            return ''
        u = urlsplit(value)
        h = u.hostname or ''
        if not h or u.port == 0 or u.netloc.endswith(':'):
            return ''
        try:
            ip = ipaddress.ip_address(h)
        except ValueError:
            ip = None
        if u.scheme == 'http':
            if not ip or not any(ip in ipaddress.ip_network(cidr) for cidr in
                                 ('10.0.0.0/8','192.168.0.0/16','172.16.0.0/12','fc00::/7')):
                return ''
        elif u.scheme != 'https':
            return ''
        if ip and ip.version == 6:
            h = '['+str(ip)+']'
        else:
            h = h.encode('idna').decode()
            if not re.fullmatch('[a-z0-9.-]+', h):
                return ''
        return u.scheme+'://'+h+(':'+str(u.port) if u.port else '')
    except (ValueError, UnicodeError):
        return ''


def local_file(path, max_size):
    # This function runs only after dropping root and all supplemental groups.
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NONBLOCK | os.O_NOFOLLOW), 'rb') as f:
        st = os.fstat(f.fileno())
        require(stat.S_ISREG(st.st_mode) and st.st_uid == os.getuid() and st.st_size <= max_size,
                'Неожиданный файл панели')
        return f.read(max_size+1)


def inspect_kiosk(home):
    session = local_file(home/'.xsession', 65536).decode()
    program = home/'.local/lib/opi-ha-panel/ha-panel.py'
    command = '/usr/bin/python3 -I "$HOME/.local/lib/opi-ha-panel/ha-panel.py" run'
    if any(line.strip().removeprefix('exec ').strip() in (command, command+' &')
           for line in session.splitlines()):
        src = local_file(program, 250000)
        version = re.search(rb'^VERSION = "([12]\.\d+\.\d+)"$', src, re.M)
        require(version, 'Неизвестный выпуск исходной панели')
        hint = ''
        try:
            raw = local_file(home/'.config/opi-ha-panel/settings.json', 65536)
            hint = server(json.loads(raw).get('url'))
        except (ValueError, OSError, AttributeError, RuntimeError):
            pass
        return version[1].decode(), hint
    if re.search(r'(?m)^\s*(?:exec\s+)?(?:/usr/bin/)?chromium(?:-browser)?\s+[^\n]*--kiosk\b',
                 session.replace(chr(92)+'\n',' ')):
        return 'Chromium', ''
    raise RuntimeError('Не распознан запуск старой панели в .xsession')


def legacy():
    user = pwd.getpwnam('kiosk')
    require(user.pw_uid > 0 and user.pw_gid > 0, 'Ожидается отдельный пользователь kiosk')
    # Pass a private copy through stdin. The installer's directory may be
    # inaccessible to kiosk, and its own files must never be executed by root.
    with ZipFile(BUNDLE) as z:
        code = z.read('__main__.py').split(b'\nif __name__ ==')[0]
    code += b'\nprint(json.dumps(inspect_kiosk(Path(sys.argv[1]))))\n'
    result = subprocess.run(['/usr/bin/python3', '-I', '-', user.pw_dir],
                            input=code, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                            user=user.pw_uid, group=user.pw_gid, extra_groups=[], cwd='/',
                            env={'LANG':'C.UTF-8'}, timeout=8)
    require(result.returncode == 0, 'Не найдена знакомая панель 1.x, 2.x или Chromium у kiosk. Запуск оставлен прежним.')
    version, hint = json.loads(result.stdout)
    require(re.fullmatch(r'[12]\.\d+\.\d+|Chromium', version), 'Неизвестная версия')
    return version, server(hint)


def unit_files():
    with ZipFile(BUNDLE) as z:
        return {DROP if n.endswith('/91-moy-opi.conf') else UNITS/Path(n).name: z.read(n)
                for n in z.namelist() if n.startswith('units/')}


def check_files(files):
    for path, data in files.items():
        if path.parent.exists() or path.parent.is_symlink():
            trusted_dir(path.parent)
        require(not path.is_symlink() and (not path.exists() or
                (path.is_file() and not path.stat().st_uid and not path.stat().st_mode & 0o022
                 and path.read_bytes() == data)), 'Занят путь '+str(path))


def check():
    model = Path('/proc/device-tree/model').read_bytes().strip(b'\0').decode()
    require(re.search(r'orange\s*pi\s*3[ -]*lts\b', model, re.I) and
            platform.machine() in ('aarch64','arm64'), 'Установщик только для Orange Pi 3 LTS ARM64')
    require(sys.version_info >= (3,9) and Path('/run/systemd/system').is_dir(),
            'Нужны systemd и Python 3.9 или новее')
    require(not SELECTED.exists() and not KEEP.exists(), 'Новая панель уже активна. Проверьте status.')
    for param in ('/proc/sys/kernel/unprivileged_userns_clone','/proc/sys/user/max_user_namespaces'):
        if Path(param).exists():
            require(int(Path(param).read_text()) > 0, 'Отключены пространства имён Chromium. Настройки ядра оставлены без изменений.')
    require(not active('display-manager.service') and active(OLD), 'Ожидается активный getty на tty1 без дисплейного менеджера')
    require(not any(active(x) for x in ('moy-panel.service','moy-wayland.service',PANEL)),
            'Уже работает другая панель')
    require(not Path('/etc/moy-dom-os/active').exists(), 'Обнаружена другая установка Мой дом OS')
    for tool in ('apt-get','dpkg-deb','chroot','useradd','systemctl','systemd-run','loginctl'):
        require(shutil.which(tool), 'Не найдена программа '+tool)
    for group in ('render','video','input'):
        grp.getgrnam(group)
    sessions = subprocess.check_output(['loginctl','list-sessions','--no-legend','--no-pager'], text=True)
    require(any({'kiosk','tty1'} <= set(row.split()) for row in sessions.splitlines()),
            'Не найден сеанс kiosk на tty1')
    version, hint = legacy()
    hdmi = port(DRM)
    require(hdmi and Path('/dev/dri/'+hdmi.split('-')[0]).is_char_device(),
            'Подключите один монитор HDMI')
    require(any(p.is_char_device() for p in Path('/dev/dri').glob('renderD*')), 'Нет DRM renderD*')
    require(any('ID_INPUT_TOUCHSCREEN=1' in p.read_text(errors='replace')
                for p in Path('/run/udev/data').glob('c13:*')), 'Не найден USB-тачскрин в udev')
    trusted_dir(BASE.parent)
    if BASE.exists() or BASE.is_symlink():
        trusted_dir(BASE)
    check_files(unit_files())
    if PROGRAM.exists() or PROGRAM.is_symlink():
        check_files({PROGRAM: BUNDLE.read_bytes()})
        trusted_dir(RUNTIME)
    else:
        require(not RUNTIME.exists() and not RUNTIME.is_symlink(), 'Путь runtime уже занят')
        require(not os.path.lexists(ONCE) and not os.path.lexists(KEEP), 'Проверьте каталог /opt/moy-opi')
        require(shutil.disk_usage(BASE.parent).free >= SPACE, 'Нужно 2 ГиБ свободного места в /opt')
    print(model, '· старая панель', version, '·', hdmi, (DRM/hdmi/'modes').read_text().splitlines()[0])
    print('Адрес HA будет предложен на экране.' if hint else 'Адрес HA можно ввести на экране.')
    return hint


def identities(create=False):
    users = []
    for name in ACCOUNTS:
        home = '/var/lib/'+name
        try:
            u = pwd.getpwnam(name)
        except KeyError:
            require(create and not os.path.lexists(home), 'Проверьте каталог '+home)
            subprocess.run(['useradd','--system','--user-group','--no-create-home',
                            '--home-dir',home,'--shell','/usr/sbin/nologin',name], check=True)
            u = pwd.getpwnam(name)
        require(u.pw_dir == home and u.pw_shell == '/usr/sbin/nologin' and
                0 < u.pw_uid < 1000 and u.pw_gid == grp.getgrnam(name).gr_gid and u.pw_gid > 0,
                'Конфликт пользователя '+name)
        if os.path.lexists(home):
            st = Path(home).lstat()
            require(stat.S_ISDIR(st.st_mode) and st.st_uid == u.pw_uid and not st.st_mode & 0o022,
                    'Проверьте каталог '+home)
        users.append(u)
    return users


def prepare(root, hint, users):
    root.chmod(0o755)
    for sub in ('opt/panel/assets','etc/ssl/certs','run/udev','run/moy-opi-seat','run/moy-opi',
                'var/lib/moy-opi','var/lib/moy-opi-ui','tmp','proc','sys','dev'):
        (root/sub).mkdir(parents=True, exist_ok=True)
    for f in ('hosts','resolv.conf','localtime','machine-id'):
        (root/'etc'/f).touch()
    (root/'etc/passwd').write_text('root:x:0:0:root:/root:/bin/sh\n'+''.join(
        f'{u.pw_name}:x:{u.pw_uid}:{u.pw_gid}:Panel:{u.pw_dir}:/usr/sbin/nologin\n' for u in users))
    (root/'etc/group').write_text('root:x:0:\n'+''.join(
        f'{u.pw_name}:x:{u.pw_gid}:\n' for u in users)+''.join(
        f'{name}:x:{grp.getgrnam(name).gr_gid}:moy-opi\n' for name in ('render','video','input')))
    (root/'etc/nsswitch.conf').write_text('passwd: files\ngroup: files\nhosts: files dns\n')
    with ZipFile(BUNDLE) as z:
        for name in z.namelist():
            if not name.startswith('app/'):
                continue
            require(re.fullmatch(r'app/(assets/)?[a-zA-Z0-9._-]+', name) and Path(name).name != '..',
                    'Неизвестный ресурс')
            path = root/'opt/panel'/name[4:]
            body = z.read(name)
            if name == 'app/welcome.html' and hint:
                src = 'type="url"'
                body = body.decode().replace(src, src+' value="'+html.escape(hint, quote=True)+'"').encode()
            path.write_bytes(body)
            path.chmod(0o644)
            if name == 'app/welcome.html' and hint:
                os.chown(path, -1, users[0].pw_gid)
                path.chmod(0o640)
    for sub in ('usr/lib/aarch64-linux-gnu/dri/panfrost_dri.so','usr/share/java/apksigner.jar',
                'usr/share/java/apksig.jar','usr/lib/jvm/java-21-openjdk-arm64/bin/java',
                'opt/panel/assets/index.html','opt/panel/interface.py','opt/panel/methods.json'):
        require((root/sub).is_file(), 'Нет файла '+sub)


def validate(root):
    # No host packages are installed. Resolve the libraries inside the new root.
    for path in ('/usr/bin/sway','/usr/sbin/seatd','/usr/bin/swaymsg','/usr/lib/chromium/chromium'):
        subprocess.run(['chroot',root,'/lib/ld-linux-aarch64.so.1','--list',path],
                       stdout=subprocess.DEVNULL, check=True)
    subprocess.run(['chroot',root,'/usr/bin/glib-compile-schemas','/usr/share/glib-2.0/schemas'],check=True)
    subprocess.run(['chroot',root,'/usr/bin/python3','-I','-c',
        'import sys; sys.path.insert(0,"/opt/panel"); import run, plyvel, aiohttp, interface; '
        'from panel_web import dashboard, APP; '
        'assert "panelImmediate(this)" in dashboard((APP/"assets/house.js").read_text())'],check=True)
    subprocess.run(['systemd-run','--wait','--collect','--pipe','--quiet',
                    '-p','RootDirectory='+str(root),'-p','MountAPIVFS=yes','-p','User=moy-opi-ui',
                    '-p','NoNewPrivileges=yes','-p','PrivateTmp=yes',
                    '/usr/lib/jvm/java-21-openjdk-arm64/bin/java','-Xmx128m','-jar',
                    '/usr/share/java/apksigner.jar','version'],check=True,timeout=80)


def install():
    from debian import packages
    hint = check()
    BASE.mkdir(mode=0o755, exist_ok=True)
    trusted_dir(BASE)
    if not PROGRAM.exists():
        # Keep the running browser up during downloads, unpack and validation.
        with tempfile.TemporaryDirectory(dir=BASE) as folder:
            work = Path(folder)
            work.chmod(0o711)
            root = work/'runtime'
            print('Загрузка пакетов ARM64 в отдельный каталог. Прежняя панель продолжает работать.', flush=True)
            packages(work, root)
            users = identities(create=True)
            prepare(root, hint, users)
            validate(root)
            write(PROGRAM, BUNDLE.read_bytes())
            try:
                root.rename(RUNTIME)
            except BaseException:
                PROGRAM.unlink()
                raise
    else:
        users = identities()
        validate(RUNTIME)
    if not STORE.exists():
        STORE.mkdir(mode=0o755)
        os.chown(STORE, users[1].pw_uid, users[1].pw_gid)
    files = unit_files()
    check_files(files)
    DROP.parent.mkdir(mode=0o755, exist_ok=True)
    for path, data in files.items():
        if path != DROP:
            write(path, data)
    # This one independent drop-in is the only link to the original login.
    # Do not edit the getty instance, .profile, .xsession or old settings.
    write(DROP, files[DROP])
    system('daemon-reload')
    paths = system('show', OLD, '-p', 'DropInPaths', '--value').stdout.split()
    require(str(DROP) in paths, 'systemd не подключил отдельную настройку tty1')
    for f in files:
        if f != DROP:
            require(system('show',f.name,'-p','LoadState','--value').stdout.strip() == 'loaded',
                    'Не удалось загрузить '+f.name)
    write(ONCE, BOOT_ID.read_bytes())
    print('Готово. Перезагрузите плату. На следующей загрузке будет 15 минут на проверку.')
    print('Если экран и сенсор работают, выполните по SSH')
    print('sudo /usr/bin/python3 -I', PROGRAM, 'keep')


def boot():
    # The boot helper finishes before getty evaluates its conditions. Consume
    # a trial exactly once. A power cycle before keep boots the old kiosk.
    if SELECTED.exists() or not (ONCE.exists() or KEEP.exists()):
        return
    trial = not KEEP.exists()
    if trial:
        if ONCE.read_bytes() == BOOT_ID.read_bytes():
            return
        ONCE.unlink()
        os.sync()
    if active(OLD):
        return
    for _ in range(20):
        try:
            hdmi = port(DRM)
        except FileNotFoundError:
            hdmi = None
        if hdmi:
            break
        time.sleep(1)
    else:
        raise RuntimeError('Нет единственного активного HDMI. Загружается прежняя панель.')
    # Never suppress the original tty1 login without its independent watchdog.
    system('start', GUARD)
    require(active(GUARD), 'Таймер возврата не запустился')
    try:
        write(SELECTED, ('MOY_OUTPUT='+hdmi+'\n').encode())
        system('--no-block', 'start', PANEL, UPDATE)
    except BaseException:
        SELECTED.unlink(missing_ok=True)
        raise


def ready():
    if not SELECTED.is_file() or not active(PANEL) or not active(SEAT):
        return ''
    try:
        with os.fdopen(os.open(READY, os.O_RDONLY | os.O_NONBLOCK | os.O_NOFOLLOW), 'rb') as f:
            if not stat.S_ISREG(os.fstat(f.fileno()).st_mode):
                return ''
            version = f.read(32).strip()
            return version.decode() if re.fullmatch(rb'[0-9]{1,6}(\.[0-9]{1,6}){2}', version) else ''
    except OSError:
        return ''


def keep():
    require(ready(), 'Дождитесь появления новой панели и проверьте экран с сенсором.')
    require(active(UPDATE), 'Не запущен таймер обновления интерфейса')
    write(KEEP, b'confirmed\n')
    system('stop',GUARD)
    print('Постоянный запуск новой панели подтверждён. Возврат доступен командой undo.')


def undo(auto=False):
    if auto:
        if not SELECTED.exists():
            return
        if KEEP.exists() and ready():
            return
    if not BASE.exists():
        print('Новая панель не установлена.')
        return
    trusted_dir(BASE)
    check_files({PROGRAM:BUNDLE.read_bytes(), DROP:unit_files()[DROP]})
    was_chosen = SELECTED.exists()
    for path in (KEEP, ONCE, SELECTED, DROP):
        path.unlink(missing_ok=True)
    system('daemon-reload')
    if was_chosen:
        system('stop', GUARD, UPDATE, 'moy-opi-update.service', PANEL, SEAT, check=False)
        require(not active(PANEL) and not active(SEAT), 'Перезагрузите плату для возврата к tty1.')
        system('--no-block','start',OLD)
    print('Восстановлен прежний запуск kiosk. Обе установки и их настройки сохранены.')


def status():
    if SELECTED.exists():
        print('Панель Orange Pi ·', 'подтверждена' if KEEP.exists() else 'временный запуск')
        print('Интерфейс ·', ready() or 'ещё не готов')
        print('Автообновление ·', 'включено' if active(UPDATE) else 'выключено')
        if active(GUARD) and not KEEP.exists():
            print('Без keep вернётся прежняя панель.')
            subprocess.run(['systemctl','list-timers','--no-pager',GUARD],check=False)
    elif ONCE.exists():
        print('На следующую загрузку назначена проба Quick 2.')
    else:
        print('Прежний запуск kiosk ·', 'активен' if active(OLD) else 'проверьте getty@tty1.service')


def main():
    parser = argparse.ArgumentParser(description='Orange Pi 3 LTS · Wayland / Quick 2')
    parser.add_argument('action', choices=['check','install','status','keep','undo','boot','recover'])
    action = parser.parse_args().action
    require(os.geteuid() == 0, 'Запустите через sudo')
    os.umask(0o022)
    os.environ['PATH'] = '/usr/sbin:/usr/bin:/sbin:/bin'
    with open('/run/moy-opi.lock','a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if action in ('boot','recover'):
            require(BUNDLE == PROGRAM, 'Внутренняя команда systemd')
        return {'check':check,'install':install,'status':status,'keep':keep,
                'undo':undo,'boot':boot,'recover':lambda:undo(auto=True)}[action]()


if __name__ == '__main__':
    try:
        main()
    except (RuntimeError, ValueError, OSError, KeyError, subprocess.SubprocessError) as exc:
        sys.exit('Orange Pi · '+str(exc))
