#!/usr/bin/python3
"""Tanix W2 / Alpha 3 HDMI: validate and activate Mesa for Moy Dom only."""
import argparse
import hashlib
import os
from pathlib import Path
import platform
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
import time
from urllib.parse import quote
from urllib.request import urlopen

# From Debian trixie-backports main/binary-arm64, verified with Debian archive keys.
VERSION = '26.1.6-1~bpo13+1'
PACKAGES = {
    'libegl-mesa0': (123348, '4b4e8d64e75e76df35fdeece1a64f7b5f3d191858cc320b60b7ad00c1eefa4b4'),
    'libgbm1': (53076, '28cdb6cde1389c0ecc7d5f2ccf835e713518a584e819bcd67a707cd36e9dba85'),
    'libgl1-mesa-dri': (50424, '2c6a34f2f07c4953e69cc0032c862a9290f4ae4568cb02282edd154f8ff9e1fa'),
    'libglx-mesa0': (117092, '89297daa7cfb80a83cae400075cf33e568ce9851bf6a1990af42fa5e7e7979b7'),
    'mesa-libgallium': (10874900, '942fe4957bc735bf53d61f9bc1180cc3bca8a7cd84abcfb6501b8391654c1a03'),
}
ORIGINAL = 'moy-panel.service'
DROPIN = ORIGINAL + '.d/80-moy-mesa.conf'
TIMER = 'moy-mesa-return'
TEMP = Path('/run/systemd/system') / DROPIN
SAVED = Path('/etc/systemd/system') / DROPIN
ROOT = Path('/opt/moy-dom-os')
PANEL = Path('/etc/moy-dom-os')
SOURCE = Path(__file__).resolve().parents[1]
GRAPHICS_QML = 'e73aea257081791ba7653e277e2dbb869a1fcbce6dc3329c2cea1b4530449542'
SURFACE_QML = 'c64d6226dc0890e2e489a68bb40bd218b117fb5d907c86303e64a3d1cc5e7126'
FPS_QML = '215736df3407d3cb38dd04b5030c18d8f766fcd1252db0081e844e32bcd5e882'
NATIVE_QML = '1cf86f2de00e8a29cb9842ef25fbdbcace8cd2dfa1f26fdb20d203a0ffee19f4'
PREVIOUS_BINARY = 'f625b263b9a1b6d532c645da4f570aab34314d695573685b46616b425dde8ffe'
SCROLL_QML = '33fbaab96d05f3c367cfd61fc6da3af7800919510cc1bcafb0ad8969fd6a051d'
FRAMES_BINARY = '2aed895aa2fe37595ee8dc91288fc7b6f286fe901b9c16f2b511c787e8b2e630'
FRAMES_QML = 'aff75824a2c3bd1b02946f451841251915213af0bf38f48ed7f0b1108ae4b30f'
RASTER_BINARY = '0f5c4e41837fbb70b4368db728aa8c32bef48b72c386e22eaaafad57ad1533b5'
RASTER_QML = '49c24a93b2738563ea3c6390042a54e56c43fb8f47536355f22f11654229cd1b'
CARDS_BINARY = '4320c26b7beb16754eafde73fa2e0132935f6868e6bf4a3e2bb74d229074a288'
CARDS_QML = 'c08baea54075e3240efcf854e93f3278abec9a7759e1ee0a5f4098935365e507'
VSYNC_BINARY = '4f6decf99676f63cc07d68d2e4dc8f26453f0f6942b6d2f3cb0572452b119121'
VSYNC_QML = '6d37ba519c63a777bc05dfceabaf03d348eab181a19d197d9d7773cafa72e5f0'
ASSETS = {
    'bin/moy-dom': '16bc512d18843e42a41c2697b3b6733654d9d260bcfc959f23bbc5146669edfc',
    'app/Main.qml': '02a7dc5b3c612b67802cdbf59922ed4e7702688677fb2cce6bf548a80e0c454a',
}
CACHE = ROOT / ('mesa-' + VERSION)
LIB = 'usr/lib/aarch64-linux-gnu'
DRI = '/' + LIB + '/dri'
SERVICE_SHA = 'e0ce5965962ee886d416a3411b604609acb60ac6296b57ca59a4965ec532cfec'


def require(condition, message):
    if not condition:
        raise ValueError(message)


def ctl(*args):
    return subprocess.check_output(['systemctl', *args], text=True, timeout=70).strip()


def active(name):
    state = subprocess.run(['systemctl', 'is-active', name], text=True, timeout=10,
                           stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    return state.stdout.strip() in ('active', 'activating', 'reloading')


def download(name):
    size, digest = PACKAGES[name]
    filename = quote(f'{name}_{VERSION}_arm64.deb', safe='+~')
    with urlopen('https://deb.debian.org/debian/pool/main/m/mesa/' + filename, timeout=60) as response:
        data = response.read(size+1)
    require(len(data) == size and hashlib.sha256(data).hexdigest() == digest,
            'Сумма пакета не совпала: ' + name)
    return data


def prepare(work):
    # No apt sources, package installation, maintainer scripts or kernel changes.
    packages = work / 'packages'
    for name in PACKAGES:
        print('Проверка', name, flush=True)
        deb = work / (name + '.deb')
        deb.write_bytes(download(name))
        subprocess.run(['dpkg-deb', '-x', str(deb), str(packages)], check=True)
    lib = packages / LIB
    # The existing /dri directory is a mount point inside the read-only SquashFS.
    # Place the matching EGL, GLX, GBM and Gallium libraries alongside the DRI loader.
    layer = work / 'layer'
    layer.mkdir(mode=0o755)
    for entry in ['libEGL_mesa.so.0', 'libGLX_mesa.so.0', 'libgbm.so.1',
                  'libgallium-' + VERSION + '.so', 'gbm/dri_gbm.so', 'dri/libdril_dri.so']:
        dest = layer / entry.removeprefix('dri/')
        dest.parent.mkdir(exist_ok=True)
        shutil.copyfile(lib / entry, dest)
        dest.chmod(0o644)
    (layer / 'gbm').chmod(0o755)
    for link in (lib / 'dri').glob('*_dri.so'):
        if link.is_symlink() and os.readlink(link) == 'libdril_dri.so':
            (layer / link.name).symlink_to('libdril_dri.so')
    for name in ['meson', 'panfrost']:
        require((layer / (name + '_dri.so')).is_file(), 'Нет драйвера ' + name)
    shutil.copytree(packages / 'usr/share/doc', layer / 'doc', symlinks=True)
    for name, digest in ASSETS.items():
        data = (SOURCE / name).read_bytes()
        require(hashlib.sha256(data).hexdigest() == digest, 'Проверьте выпуск ' + name)
        dest = layer / Path(name).name
        dest.write_bytes(data)
        dest.chmod(0o755 if name.startswith('bin/') else 0o644)
    return layer


def config():
    return (f'[Service]\nBindReadOnlyPaths={CACHE}:{DRI}\n'
            f'BindReadOnlyPaths={CACHE}/moy-dom:/opt/moy-dom/moy-dom\n'
            f'BindReadOnlyPaths={CACHE}/Main.qml:/opt/moy-dom/Main.qml\n'
            f'Environment=LIBGL_DRIVERS_PATH={DRI} GBM_BACKENDS_PATH={DRI}/gbm\n'
            f'Environment=LD_LIBRARY_PATH={DRI}:/{LIB}/libproxy\n')


def write_config(path):
    path.parent.mkdir(mode=0o755, exist_ok=True)
    require(not path.parent.is_symlink() and path.parent.stat().st_uid == 0
            and not path.parent.stat().st_mode & 0o022, 'Проверьте права ' + str(path.parent))
    with tempfile.NamedTemporaryFile(dir=path.parent, mode='w') as f:
        f.write(config())
        f.flush()
        os.fchmod(f.fileno(), 0o644)
        os.link(f.name, path)  # Atomic, never replace an existing config.


def check_log(lines):
    require(not re.search(r'No usable crtc/encoder pair for connector "?HDMI[0-9]+', lines),
            'Qt не получил выход HDMI.')
    renderers = [s for s in lines.splitlines() if 'OpenGL VENDOR:' in s and 'RENDERER:' in s]
    for line in renderers:
        require('Mali-G31' in line and 'Panfrost' in line and 'Mesa 26.1.6' in line,
                'Не загрузился Panfrost 26.1.6 для Mali-G31. ' + line)
    return renderers[0] if renderers and 'UI ready' in lines else ''


def invocation():
    return ctl('show', ORIGINAL, '-p', 'InvocationID', '--value')


def logs(current):
    return subprocess.check_output(['journalctl', '-b', '--no-pager', '-o', 'cat',
                                    '_SYSTEMD_UNIT=' + ORIGINAL,
                                    '_SYSTEMD_INVOCATION_ID=' + current],
                                   text=True, errors='replace', timeout=8)


def chromium_status(lines):
    return next((s for s in reversed(lines) if s.startswith(('qml: MoyDom Chromium · ', 'MoyDom Chromium · '))), None)


def status():
    current = invocation()
    require(active(ORIGINAL) and re.fullmatch('[a-f0-9]{32}', current), 'Панель не запущена.')
    lines = logs(current).splitlines()
    require(current == invocation(), 'Панель перезапускается.')
    geometry = next((s for s in lines if 'MoyDom WebEngine ' in s), None)
    if geometry:
        print(geometry)
    chromium = chromium_status(lines)
    if chromium:
        print(chromium)
    native = next((s for s in lines if s.startswith('MoyDom Qt renderer:')), None)
    if native:
        print(native)
        return
    line = next((s for s in lines if 'OpenGL VENDOR:' in s and 'RENDERER:' in s), None)
    require(line, 'В журнале текущего запуска ещё нет данных о графике Qt.')
    print('Графика Qt ·', line.split('RENDERER:', 1)[1].strip())


def wait_ready(previous):
    current = invocation()
    require(re.fullmatch('[a-f0-9]{32}', current) and current != previous, 'Панель не перезапустилась.')
    deadline = time.monotonic() + 90
    probe_deadline = None
    while time.monotonic() < deadline:
        time.sleep(2)
        require(active(ORIGINAL) and invocation() == current, 'Панель прервала запуск.')
        lines = logs(current)
        line = check_log(lines)
        if line:
            # Missing GPU telemetry must not undo an otherwise healthy install.
            if probe_deadline is None:
                probe_deadline = min(time.monotonic() + 10, deadline - 3)
            report = chromium_status(lines.splitlines())
            if not report and time.monotonic() < probe_deadline:
                continue
            print(line, flush=True)
            print(report or 'Chromium · отчёт пока недоступен', flush=True)
            return
    if probe_deadline is not None and active(ORIGINAL) and invocation() == current:
        return
    raise ValueError('Не удалось подтвердить загрузку интерфейса за 90 секунд.')


def restart():
    ctl('daemon-reload')
    ctl('reset-failed', ORIGINAL)
    ctl('restart', ORIGINAL)


def undo():
    for path in (SAVED, TEMP):
        if path.exists():
            require(not path.is_symlink() and path.read_text() == config(), 'Конфликт ' + str(path))
            path.unlink()
    restart()
    if active(TIMER + '.timer'):
        ctl('stop', TIMER + '.timer')
    if not CACHE.is_symlink() and (CACHE / '.trial').is_file():
        shutil.rmtree(CACHE)
    print('«Мой дом» снова использует встроенную Mesa.')


def launch():
    # If SSH or this process dies, systemd removes only the volatile drop-in.
    # A reboot also discards it. Never call panel.py restore or start a desktop.
    previous = invocation()
    target = shlex.quote(str(TEMP))
    fallback = (f'if [ -f {target} ]; then rm -f {target}; systemctl daemon-reload; '
                'systemctl reset-failed moy-panel.service; systemctl restart moy-panel.service; fi')
    subprocess.run(['systemd-run', '--quiet', '--collect', '--unit=' + TIMER,
                    '--on-active=4min', '--timer-property=AccuracySec=1s',
                    '/bin/sh', '-ec', fallback], check=True)
    require(active(TIMER + '.timer'), 'Таймер защиты не запустился.')
    print('Перезапускаю «Мой дом» и проверяю графику и загрузку интерфейса.', flush=True)
    try:
        write_config(TEMP)
        restart()
        wait_ready(previous)
        require(active(TIMER + '.timer') and TEMP.read_text() == config(), 'Проверка прервана.')
        write_config(SAVED)
        TEMP.unlink()
        ctl('daemon-reload')
        ctl('stop', TIMER + '.timer')
    except BaseException:
        undo()
        raise
    print('«Мой дом» использует Panfrost 26.1.6. Настройка сохранена.')


def dedicated():
    # The existing Alpha 3 gates already exclude the desktop while active exists.
    # Only remove Moy Dom trial metadata, never delete desktop files or touch SSH.
    require((PANEL / 'active').is_file() and not (PANEL / 'demo').exists(),
            'Требуется установленный «Мой дом» с настоящим подключением.')
    require(not active('moy-restore.service'), 'Сейчас идёт возврат предыдущего запуска.')
    ctl('enable', ORIGINAL, 'moy-interface.timer')
    (PANEL / 'trial').unlink(missing_ok=True)
    ctl('disable', '--now', 'moy-restore.timer', 'moy-hdmi.service')
    require((PANEL / 'active').is_file() and active(ORIGINAL), 'Проверьте запуск «Моего дома».')
    (PANEL / 'previous').unlink(missing_ok=True)
    print('Автозапуск «Моего дома» включён постоянно. Возврат рабочего стола отключён.', flush=True)


def trusted_directory(folder):
    return not folder.is_symlink() and folder.stat().st_uid == 0 and not folder.stat().st_mode & 0o022


def update_surface():
    # Stage both files before replacing either. Replace the executable first:
    # it also runs the previous QML if power is lost between the two renames.
    require(trusted_directory(CACHE), 'Проверьте права каталога Mesa.')
    changes = []
    for name in ('bin/moy-dom', 'app/Main.qml'):
        path = CACHE / Path(name).name
        require(not path.is_symlink() and path.is_file(), 'Нет файла оболочки ' + name)
        new = (SOURCE / name).read_bytes()
        require(hashlib.sha256(new).hexdigest() == ASSETS[name], 'Проверьте выпуск ' + name)
        old = path.read_bytes()
        if old == new:
            continue
        known = (PREVIOUS_BINARY, FRAMES_BINARY, RASTER_BINARY, CARDS_BINARY, VSYNC_BINARY) if name == 'bin/moy-dom' else (
            GRAPHICS_QML, SURFACE_QML, NATIVE_QML, FPS_QML, SCROLL_QML, FRAMES_QML, RASTER_QML, CARDS_QML, VSYNC_QML)
        require(hashlib.sha256(old).hexdigest() in known, 'Неизвестная версия ' + name)
        changes.append((path, new))
    if not changes:
        status()
        return
    require(not active(TIMER + '.timer') and not TEMP.exists(), 'Уже идёт проверка Mesa.')
    previous = invocation()
    print('Обновляю оболочку и счётчик кадров. Сохраняю драйвер и настройки HDMI.', flush=True)
    with tempfile.TemporaryDirectory(dir=CACHE) as folder:
        staged = []
        for path, data in changes:
            stage = Path(folder) / path.name
            backup = Path(folder) / (path.name + '.old')
            stage.write_bytes(data)
            stage.chmod(0o755 if path.name == 'moy-dom' else 0o644)
            os.link(path, backup)
            staged.append((stage, path, backup))
        try:
            for stage, path, backup in staged:
                stage.replace(path)
            restart()
            wait_ready(previous)
        except BaseException:
            for stage, path, backup in reversed(staged):
                backup.replace(path)
            restart()
            raise
    status()


def install(permanent):
    require(platform.machine() == 'aarch64' and active(ORIGINAL),
            'Требуется запущенная панель ARM64.')
    require(Path('/etc/moy-dom-os/renderer').read_text().strip() == 'auto',
            'Установленная панель запущена с отключённым GPU.')
    stock = (Path('/etc/systemd/system') / ORIGINAL).read_bytes()
    require(hashlib.sha256(stock).hexdigest() == SERVICE_SHA,
            'Неизвестная версия службы. Ничего не изменено.')
    if permanent:
        dedicated()
    require(not (PANEL / 'trial').exists(), 'Завершите установку или укажите --dedicated.')
    if SAVED.exists() and SAVED.read_text() == config():
        update_surface()
        return
    require(not active(TIMER + '.timer') and not any(p.exists() or p.is_symlink() for p in (TEMP, SAVED)),
            'Уже идёт проверка или имя настройки занято.')
    require(shutil.disk_usage(ROOT).free > 160*1024**2, 'Нужно 160 МиБ в /opt.')
    with tempfile.TemporaryDirectory(dir=ROOT) as folder:
        layer = prepare(Path(folder))
        if CACHE.exists():
            require(not CACHE.is_symlink() and CACHE.is_dir() and (CACHE / '.trial').is_file(),
                    'Каталог для пробы занят.')
            CACHE.rename(Path(folder) / 'previous')
        (layer / '.trial').touch()
        layer.rename(CACHE)
    launch()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['install', 'undo', 'status'])
    parser.add_argument('--dedicated', action='store_true',
                        help='Оставить автозапуск «Моего дома» без возврата рабочего стола')
    args = parser.parse_args()
    require(os.getuid() == 0, 'Запустите через sudo /usr/bin/python3 -I')
    os.environ.clear()
    os.environ.update(PATH='/usr/sbin:/usr/bin:/sbin:/bin', LANG='C.UTF-8')
    os.umask(0o022)
    if args.action == 'status':
        status()
        return
    import fcntl
    with open('/run/moy-mesa-trial.lock', 'a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        require(trusted_directory(ROOT),
                'Небезопасный каталог панели.')
        if args.action == 'install':
            install(args.dedicated)
        elif SAVED.exists() or TEMP.exists() or (CACHE / '.trial').is_file():
            undo()
        else:
            print('Обновление Mesa не установлено.')


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, subprocess.SubprocessError) as err:
        sys.exit('Ошибка: ' + str(err))
