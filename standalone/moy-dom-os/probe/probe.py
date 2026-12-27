"""Reversible Wayland 1 checks. Only use transient systemd drop-ins under /run."""
import argparse
import fcntl
import hashlib
import os
import re
from pathlib import Path
import subprocess
import sys
import time
from zipfile import ZipFile

SERVICE = "moy-wayland.service"
PANEL = Path("/opt/moy-wayland/runtime/opt/panel")
READY = Path("/run/moy-wayland/ready")
DIR = Path("/run/systemd/system/moy-wayland.service.d")
CACHE = Path("/run/moy-check")
COMPOSE = DIR / "91-moy-compose.conf"
DOM = DIR / "92-moy-dom.conf"
OLD = DIR / "90-dom1.conf"
FLAG = "WLR_SCENE_DISABLE_DIRECT_SCANOUT=1"
COMPOSITION = f"[Service]\nEnvironment={FLAG}\n".encode()
VERSIONS = {"0.6.28": "methods.json", "0.6.29": "methods.json", "0.6.30": "methods30.json"}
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
    composed = COMPOSE.exists()
    if composed:
        require(COMPOSE.read_bytes() == COMPOSITION, "Чужая настройка вывода")
    methods = None
    if DOM.exists():
        methods = next((name for name in set(VERSIONS.values()) if DOM.read_bytes() == binding(name)), None)
        require(methods, "Чужая настройка DOM")
    return composed, methods


def supports_composition():
    folder = PANEL.parents[1] / "usr/lib/aarch64-linux-gnu"
    return any(b"WLR_SCENE_DISABLE_DIRECT_SCANOUT" in f.read_bytes()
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
    composed, methods = target
    if methods:
        path = CACHE / methods
        data = payload(methods)
        if not path.exists():
            create(path, data)
        require(not path.is_symlink() and path.read_bytes() == data, "Проверьте временный файл DOM")
    for path, body in [(COMPOSE, COMPOSITION if composed else None),
                       (DOM, binding(methods) if methods else None)]:
        if path.exists() and path.read_bytes() != body:
            path.unlink()
        if body and not path.exists():
            create(path, body)
    ctl("daemon-reload")


def live(target):
    pid = int(ctl("show", SERVICE, "--property=MainPID", "--value").stdout)
    require(pid > 1, "Не найден процесс панели")
    proc = Path("/proc") / str(pid)
    env = (proc / "environ").read_bytes().split(b"\0")
    require((FLAG.encode() in env) == target[0], "Режим вывода не применён")
    expected = payload(target[1]) if target[1] else (PANEL / "methods.json").read_bytes()
    require((proc / "root/opt/panel/methods.json").read_bytes() == expected, "Методы не подключены")
    if target[1]:
        require(VERSIONS.get(version()) == target[1], "Интерфейс сменился во время запуска")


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
    gpu = display = link = 0
    for line in lines.lower().splitlines():
        # Return only counts. Do not copy logs, titles, URLs or device identifiers.
        fault = re.search(r"fail|error|fault|hang|reset|stall|time.?out|timed out|underrun|underflow", line)
        if fault and re.search(r"panfrost|mali|\bgpu\b", line):
            gpu += 1
        if fault and re.search(r"\bdrm\b|crtc|vblank|page.?flip|backend/drm/|meson[-_]vpu", line):
            display += 1
        if re.search(r"hdmi|edid", line) and (fault or re.search(r"hot.?plug|disconnect|hpd|link down", line)):
            link += 1
    return gpu, display, link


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
    gpu, drm, hdmi = counts(log.stdout.decode(errors="replace"))
    print(f"За 2 мин · сообщения об ошибках GPU {gpu} · вывода DRM {drm} · события HDMI {hdmi}")


def status():
    composed, methods = state()
    print("Wayland", "работает" if active(SERVICE) else "остановлен", "· интерфейс", version() or "не готов")
    print("Временная настройка вывода", "· композиция Sway" if composed else "· штатная")
    print("Проба DOM", "· подключена" if methods else "· выключена")
    print("Автообновление", "· таймер активен" if active("moy-interface.timer") else "· проверьте таймер")
    if active(SERVICE):
        n = ctl("show", SERVICE, "--property=NRestarts", "--value").stdout.strip()
        print("Автоперезапуски службы", n)
        if version() and (composed or methods):
            live((composed, methods))


def change(action):
    before = state()
    if action == "undo":
        target = (False, None)
    else:
        preflight()
        if action == "compose":
            require(supports_composition(), "Сборка wlroots не поддерживает эту проверку.")
            # Isolate output from all optional DOM changes.
            target = (True, None)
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
    except BaseException:
        if action != "undo":
            print("Возвращаю предыдущие временные настройки.", file=sys.stderr)
            configure(before)
            if not active("moy-panel.service") and not active("moy-wayland-recover.service"):
                restart(before)
        raise


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["status", "compose", "dom", "undo"])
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
        print("Перезагрузка убирает обе пробы. Для немедленного возврата используйте undo.")
    status()
    if action == "status":
        diagnostics()


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError, subprocess.SubprocessError) as error:
        sys.exit(str(error))
