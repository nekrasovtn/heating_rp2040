"""Reversible Wayland 1 checks. Only keep an observed LINEAR output on explicit request."""
import argparse
import fcntl
import hashlib
import os
import re
from pathlib import Path
import subprocess
import sys
import tempfile
import time
from zipfile import ZipFile

import scanout

SERVICE = "moy-wayland.service"
PANEL = Path("/opt/moy-wayland/runtime/opt/panel")
READY = Path("/run/moy-wayland/ready")
DIR = Path("/run/systemd/system/moy-wayland.service.d")
CACHE = Path("/run/moy-check")
COMPOSE = DIR / "91-moy-compose.conf"
DOM = DIR / "92-moy-dom.conf"
OLD = DIR / "90-dom1.conf"
FLAG = "WLR_SCENE_DISABLE_DIRECT_SCANOUT=1"
LINEAR = "WLR_DRM_NO_MODIFIERS=1"
OUTPUTS = {None: "штатная", FLAG: "композиция Sway", LINEAR: "без явных модификаторов DRM"}
DROPINS = {key: f"[Service]\nEnvironment={key}\n".encode() for key in (FLAG, LINEAR)}
SAVED = Path("/etc/systemd/system/moy-wayland.service.d/93-moy-linear.conf")
SAVED_DATA = b"# Moy Dom OS - verified LINEAR output\n" + DROPINS[LINEAR]
VERSIONS = {"0.6.28": "methods.json", "0.6.29": "methods.json", "0.6.30": "methods30.json"}
QUICK = "quick30.json"
QUICK2 = "quick2-30.json"
FILES = {
    "methods.json": "13f89d659a501026bde86dcb54dfbcb049f215784d0ad0adf8c2ed1a48a5359c",
    "panel_web.py": "375724c52284f4a2d4ab8230fbff17655cf11dd46ae6040a02510f4ff105e88a",
    "run.py": "8b8e6df1ea4ef72a023d95939353314e6ea113631e7c7e3054b4315607c55c69",
}


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def ctl(*args, check=True):
    return subprocess.run(["systemctl", *args], stdout=subprocess.PIPE, text=True, timeout=45, check=check)


def active(unit):
    return ctl("is-active", "--quiet", unit, check=False).returncode == 0


def version():
    return READY.read_text().strip() if READY.is_file() else ""


def binding(name):
    return f"[Service]\nBindReadOnlyPaths={CACHE/name}:/opt/panel/methods.json\n".encode()


def state():
    for path in (DIR, CACHE):
        if path.exists() or path.is_symlink():
            require(not path.is_symlink() and path.is_dir() and path.stat().st_uid == 0
                    and not path.stat().st_mode & 0o022, "Проверьте права " + str(path))
    for path in (COMPOSE, DOM):
        require(not path.is_symlink(), "Неизвестный файл настройки")
    output = None
    if COMPOSE.exists():
        body = COMPOSE.read_bytes()
        output = next((key for key, data in DROPINS.items() if data == body), None)
        require(output, "Чужая настройка вывода")
    methods = None
    if DOM.exists():
        methods = next((name for name in set(VERSIONS.values()) | {QUICK, QUICK2} if DOM.read_bytes() == binding(name)), None)
        require(methods, "Чужая настройка DOM")
    return output, methods


def supports(flag):
    folder = PANEL.parents[1] / "usr/lib/aarch64-linux-gnu"
    return any(flag.split("=")[0].encode() in f.read_bytes()
               for f in folder.glob("libwlroots*.so*") if f.is_file())


def preflight():
    require(not active("moy-wayland-return.timer") and not active("moy-wayland-recover.service"),
            "Дождитесь окончания установки или возврата.")
    require(not active("moy-panel.service") and active(SERVICE) and version() and
            ctl("is-enabled", "--quiet", SERVICE, check=False).returncode == 0,
            "Нужна работающая постоянная Wayland 1.")
    require(not OLD.exists(), "Сначала завершите прежнюю пробу DOM 1.")
    for name, digest in FILES.items():
        path = PANEL / name
        require(path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest() == digest,
                "Неизвестный вариант Wayland 1. Проверьте " + name)


def create(path, body):
    with path.open("xb") as f:
        f.write(body)
        os.fchmod(f.fileno(), 0o644)


def payload(name):
    with ZipFile(sys.argv[0]) as z:
        return z.read(name)


def configure(target):
    output, methods = target
    if methods:
        path = CACHE / methods
        data = payload(methods)
        if not path.exists():
            create(path, data)
        require(not path.is_symlink() and path.read_bytes() == data, "Проверьте временный файл DOM")
    for path, body in [(COMPOSE, DROPINS.get(output)),
                       (DOM, binding(methods) if methods else None)]:
        if path.exists() and path.read_bytes() != body:
            path.unlink()
        if body and not path.exists():
            create(path, body)
    ctl("daemon-reload")


def saved():
    folder = SAVED.parent
    if folder.exists() or folder.is_symlink():
        require(not folder.is_symlink() and folder.is_dir() and folder.stat().st_uid == 0
                and not folder.stat().st_mode & 0o022, "Проверьте права " + str(folder))
    require(not SAVED.is_symlink(), "Ссылка вместо настройки " + str(SAVED))
    if not SAVED.exists():
        return False
    require(SAVED.is_file() and SAVED.stat().st_uid == 0 and not SAVED.stat().st_mode & 0o022
            and SAVED.read_bytes() == SAVED_DATA, "Чужая настройка " + str(SAVED))
    return True


def write_saved():
    SAVED.parent.mkdir(mode=0o755, exist_ok=True)
    require(not saved(), "Настройка уже существует")
    # Publish a complete file exclusively, never replace an administrator's file.
    with tempfile.NamedTemporaryFile(dir=SAVED.parent, prefix=".moy-") as tmp:
        tmp.write(SAVED_DATA)
        tmp.flush()
        os.fchmod(tmp.fileno(), 0o644)
        os.fsync(tmp.fileno())
        os.link(tmp.name, SAVED)


def check_loaded():
    paths = ctl("show", SERVICE, "--property=DropInPaths", "--value").stdout.split()
    environment = ctl("show", SERVICE, "--property=Environment", "--value").stdout.split()
    require(str(SAVED) in paths and LINEAR in environment and FLAG not in environment,
            "systemd не подтвердил сохранённую настройку LINEAR")


def keep(before):
    preflight()
    already = saved()
    require(before[0] == LINEAR or (already and not before[0]),
            "Сначала запустите display и проверьте изображение.")
    live(before)
    snapshot = scanout.inspect()
    require(snapshot and snapshot.samples >= 8 and snapshot.layouts == {"LINEAR"},
            "LINEAR не подтверждён. Настройки не изменены.")
    if not already:
        write_saved()
    try:
        # The running compositor already has the desired environment.
        # Move only its output setting, leaving DOM and the APK timer untouched.
        if before[0]:
            COMPOSE.unlink()
        ctl("daemon-reload")
        check_loaded()
        live((None, before[1]))
    except BaseException:
        if before[0] and not COMPOSE.exists():
            create(COMPOSE, DROPINS[LINEAR])
        if not already and saved():
            SAVED.unlink()
        ctl("daemon-reload")
        raise
    print("LINEAR сохранён для следующих запусков. Панель не перезапускалась.")


def forget(before):
    if not saved():
        print("Сохранённой настройки LINEAR нет.")
        return
    require(not before[0], "Сначала снимите временную настройку командой undo.")
    SAVED.unlink()
    try:
        ctl("daemon-reload")
    except BaseException:
        write_saved()
        ctl("daemon-reload")
        raise
    if active(SERVICE) and not active("moy-panel.service"):
        restart(before)
    print("Постоянная настройка LINEAR удалена.")


def live(target):
    pid = int(ctl("show", SERVICE, "--property=MainPID", "--value").stdout)
    require(pid > 1, "Не найден процесс панели")
    proc = Path("/proc") / str(pid)
    env = (proc / "environ").read_bytes().split(b"\0")
    output = target[0] or (LINEAR if saved() else None)
    for flag in DROPINS:
        require((flag.encode() in env) == (flag == output), "Режим вывода не применён")
    expected = payload(target[1]) if target[1] else (PANEL / "methods.json").read_bytes()
    require((proc / "root/opt/panel/methods.json").read_bytes() == expected, "Методы не подключены")
    if target[1]:
        require((version() == "0.6.30" if target[1] in (QUICK, QUICK2) else VERSIONS.get(version()) == target[1]), "Интерфейс сменился во время запуска")


def restart(target):
    require(not active("moy-panel.service") and not active("moy-wayland-recover.service"),
            "Начался возврат к Qt")
    # A sequence of manual mode switches must not consume the three-start
    # crash budget. Never reset a failed unit or disable its recovery handler.
    if active(SERVICE) and version():
        ctl("reset-failed", SERVICE)
    ctl("restart", SERVICE)
    for _ in range(100):
        require(active(SERVICE) and not active("moy-panel.service"), "Служба остановлена")
        if version():
            live(target)
            return
        time.sleep(1)
    raise RuntimeError("Панель не подтвердила запуск")


def counts(lines):
    gpu = display = link = edid = 0
    for line in lines.lower().splitlines():
        # Return only counts. Do not copy logs, titles, URLs or device identifiers.
        fault = re.search(r"fail|error|fault|hang|reset|stall|time.?out|timed out|underrun|underflow", line)
        if fault and "edid" in line:
            edid += 1
            continue
        if fault and re.search(r"panfrost|mali|\bgpu\b", line):
            gpu += 1
            continue
        if fault and re.search(r"\bdrm\b|crtc|vblank|page.?flip|backend/drm/|meson[-_]vpu", line):
            display += 1
        elif "hdmi" in line and (fault or re.search(r"hot.?plug|disconnect|hpd|link down", line)):
            link += 1
    return gpu, display, link, edid


def diagnostics():
    # Bound both the time window and number of records on busy systems.
    try:
        log = subprocess.run(["journalctl", "--boot", "--since=-2min", "--no-pager",
                              "--quiet", "-n", "2000", "-o", "cat",
                              "_TRANSPORT=kernel", "+", "_SYSTEMD_UNIT=" + SERVICE],
                             capture_output=True, timeout=6, check=True)
    except (OSError, subprocess.SubprocessError):
        print("Журнал недоступен")
        return
    if not log.stdout.strip():
        print("За 2 мин в журнале нет записей ядра и панели")
        return
    gpu, drm, hdmi, edid = counts(log.stdout.decode(errors="replace"))
    print(f"За 2 мин · сообщения об ошибках GPU {gpu} · вывода DRM {drm} · события HDMI {hdmi} · чтение EDID {edid}")


def status():
    output, methods = state()
    print("Wayland", "работает" if active(SERVICE) else "остановлен", "· интерфейс", version() or "не готов")
    print("Вывод · LINEAR сохранён" if saved() else "Вывод · " + OUTPUTS[output] +
          (" (временно)" if output else ""))
    labels = {QUICK: "Quick 1", QUICK2: "Quick 2", None: "выключена"}
    print("Проба DOM ·", labels.get(methods, "подключена"))
    print("Автообновление", "· таймер активен" if active("moy-interface.timer") else "· проверьте таймер")
    if active(SERVICE):
        n = ctl("show", SERVICE, "--property=NRestarts", "--value").stdout.strip()
        print("Автоперезапуски службы", n)
        if version() and (output or methods or saved()):
            live((output, methods))


def change(action):
    before = state()
    if action == "keep":
        return keep(before)
    if action == "forget":
        return forget(before)
    if action == "undo":
        target = (None, None)
    else:
        preflight()
        if action == "display":
            if before == (LINEAR, None) or saved():
                live(before)
                scanout.inspect()
                return
            require(before == (None, None), "Сначала снимите предыдущую пробу командой undo.")
            live(before)
            original = scanout.inspect()
            if not original or original.samples < 8 or "AFBC" not in original.layouts:
                print("Активное сжатие AFBC не подтверждено. Вывод оставлен без изменений.")
                return
            require(supports(LINEAR), "В wlroots нет настройки модификаторов DRM.")
            print("Обнаружен AFBC. Перезапускаю панель для проверки линейного вывода.", flush=True)
            target = (LINEAR, None)
        elif action == "compose":
            require(not saved(), "Композиция Sway несовместима с сохранённой пробой LINEAR.")
            require(supports(FLAG), "Сборка wlroots не поддерживает эту проверку.")
            # Isolate output from all optional DOM changes.
            target = (FLAG, None)
        elif action in ("quick", "quick2"):
            require(version() == "0.6.30", "Быстрые карточки проверены с интерфейсом 0.6.30.")
            target = (before[0], QUICK2 if action == "quick2" else QUICK)
        else:
            name = VERSIONS.get(version())
            require(name, "Проба DOM рассчитана на интерфейсы 0.6.28–0.6.30.")
            target = (before[0], name)
    if target == before:
        return
    try:
        configure(target)
        if action != "undo" or active(SERVICE):
            restart(target)
        if action == "display":
            updated = scanout.inspect()
            require(updated and updated.port == original.port and updated.timing == original.timing,
                    "Не удалось подтвердить прежние параметры HDMI")
            require(updated.samples >= 8 and updated.layouts == {"LINEAR"},
                    "Линейный формат не подтверждён")
            print("Подтверждён LINEAR с тем же режимом HDMI. Настройка временная.")
    except BaseException:
        if action != "undo":
            print("Возвращаю предыдущие временные настройки.", file=sys.stderr)
            configure(before)
            if not active("moy-panel.service") and not active("moy-wayland-recover.service"):
                restart(before)
        raise


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["quick2", "quick", "keep", "forget", "display", "status", "compose", "dom", "undo"])
    action = parser.parse_args().action
    require(os.geteuid() == 0, "Используйте sudo")
    if action != "status":
        os.umask(0o022)
        state()
        for directory in (CACHE, DIR):
            directory.mkdir(mode=0o755, parents=True, exist_ok=True)
        state()
        with (CACHE / "lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            change(action)
        if any(state()):
            print("Временные настройки снимаются перезагрузкой или командой undo.")
    status()
    if action == "status" and active(SERVICE):
        scanout.inspect()
    if action in ("display", "status"):
        diagnostics()


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError, subprocess.SubprocessError) as error:
        sys.exit(str(error))
