#!/usr/bin/python3
"""Touch kiosk for an X11 login that already runs Chromium via ~/.xsession."""
import argparse
import base64
import io
import shutil
import signal
import threading
import time
import urllib.request
import zipfile
import fcntl
import hashlib
import json
import os
from pathlib import Path
import pwd
import re
import shlex
import subprocess
import sys
import tempfile
from urllib.parse import urlsplit

APP = "opi-ha-panel"
LAUNCH = '/usr/bin/python3 -I "$HOME/.local/lib/opi-ha-panel/ha-panel.py" run'
VERSION = "2.0.1"


def require(ok, message):
    if not ok:
        raise ValueError(message)


def address(raw):
    url = raw.strip()
    require(url and len(url) <= 2048 and not re.search(r'[\s\x00-\x1f\\\x7f]', url),
            "Введите адрес без пробелов")
    if "://" not in url:
        url = "http://" + url
    try:
        parts = urlsplit(url)
        valid = (parts.scheme in ("http", "https") and parts.hostname and
                 parts.username is None and parts.password is None and
                 parts.port != 0 and not parts.netloc.endswith(":") and
                 not any(c in parts.netloc for c in '"<>%$'))
    except ValueError:
        valid = False
    require(valid, "Проверьте адрес и порт. Допустимы HTTP и HTTPS без паролей")
    return url


def atomic(path, data, mode=0o600):
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=str(path.parent))
    try:
        with os.fdopen(fd, "wb") as file:
            file.write(data)
            file.flush()
            os.fsync(file.fileno())
            os.fchmod(file.fileno(), mode)
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


def write_json(path, data):
    atomic(path, (json.dumps(data, ensure_ascii=False, indent=2) + "\n").encode())


def read_json(path):
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))


def digest(data):
    return hashlib.sha256(data).hexdigest()


def replace_browser(source, *, graphics=None):
    """Match one shell command, including continuation lines. Never evaluate shell input."""
    lines = source.decode("utf-8").splitlines(keepends=True)
    matches = []
    pos = 0
    while pos < len(lines):
        start = pos
        command = lines[pos]
        pos += 1
        if command.lstrip().startswith("#"):
            continue
        while command.endswith("\\\n") and pos < len(lines):
            command = command[:-2] + lines[pos]
            pos += 1
        head = re.match(r'^([ \t]*(?:exec[ \t]+)?)(?:/usr/(?:local/)?bin/)?chromium(?:-browser)?[ \t]+', command)
        if not head:
            continue
        lexer = shlex.shlex(command, posix=True, punctuation_chars=True)
        lexer.whitespace_split = True
        tokens = list(lexer)
        if not any(t == "--kiosk" or t.startswith("--kiosk=") for t in tokens):
            continue
        if graphics is not None:
            graphics.extend(t for t in tokens if t in SAFE_GRAPHICS)
        # A trailing '&' or a common log redirection is not another startup command.
        background = tokens[-1] == "&"
        if background:
            tokens.pop()
        if tokens[-3:] == ["2", ">&", "1"]:
            del tokens[-3:]
        if len(tokens) > 2 and tokens[-2] in (">", ">>", "&>") and not tokens[-1].startswith("-"):
            del tokens[-2:]
            if tokens[-1] in ("1", "2"):
                tokens.pop()
        require(not any(re.fullmatch(r"[;&|()<>]+", t) for t in tokens),
                "Сложная команда Chromium. Файл оставлен без изменений")
        old_url = None
        for token in tokens:
            value = re.sub(r"^--(?:app|kiosk)=", "", token)
            if value.startswith(("http://", "https://")) and not any(c in value for c in "$`"):
                try:
                    parsed = address(value)
                    if not urlsplit(parsed).query:
                        old_url = parsed
                        break
                except ValueError:
                    pass
        stays_alive = any(line.strip() and not line.lstrip().startswith("#") for line in lines[pos:])
        replacement = head[1] + LAUNCH + (" &" if background and stays_alive else "") + "\n"
        matches.append((start, pos, replacement, old_url))
    require(len(matches) == 1, "Нужна ровно одна команда chromium --kiosk в .xsession. Изменений нет")
    start, end, new, url = matches[0]
    return "".join(lines[:start] + [new] + lines[end:]).encode(), url, start + 1, end


def syntax_test(data):
    check = subprocess.run(["/bin/sh", "-n"], input=data, stderr=subprocess.PIPE)
    require(check.returncode == 0, "Проверка синтаксиса .xsession не пройдена. Замена отменена")


class Files:
    def __init__(self, home):
        self.home = home
        self.session = home / ".xsession"
        self.data = home / ".local/share" / APP
        self.program = home / ".local/lib" / APP / "ha-panel.py"
        self.settings = home / ".config" / APP / "settings.json"
        self.backup = self.data / "xsession.orig"
        self.record = self.data / "install.json"

    def session_bytes(self):
        require(self.session.is_file() and not self.session.is_symlink(),
                "Ожидается обычный файл " + str(self.session))
        info = self.session.stat()
        require(info.st_uid == os.getuid(), "Файл .xsession принадлежит другому пользователю")
        return self.session.read_bytes(), info.st_mode & 0o777

    def inspect(self):
        before, mode = self.session_bytes()
        if LAUNCH.encode() in before:
            print("Автозапуск панели уже настроен")
            return
        after, url, first, last = replace_browser(before)
        syntax_test(after)
        print(f"Найден Chromium в {self.session}, строки {first}–{last}")
        print("Адрес можно перенести" if url else "Введите адрес на экране после перезапуска")

    def install(self, program, url=None):
        before, mode = self.session_bytes()
        record = read_json(self.record)
        current = digest(before)
        if record:
            require(self.backup.is_file() and digest(self.backup.read_bytes()) == record["original"],
                    "Резервная копия отсутствует или изменена")
            require(current in (record["installed"], record["original"]),
                    ".xsession изменена вручную, автоматическая замена отменена")
        if LAUNCH.encode() in before:
            require(record and current == record["installed"], "Нет подтверждённой копии .xsession")
            after, old = before, None
        else:
            after, old, _, _ = replace_browser(before)
            syntax_test(after)
        if not record:
            require(not self.backup.exists() or self.backup.read_bytes() == before,
                    "Уже существует другая копия .xsession")
            atomic(self.backup, before)
            record = {"original": current, "installed": digest(after), "mode": mode}
            write_json(self.record, record)
        require(digest(after) == record["installed"], "Другой формат установки. Проверьте копию")
        cfg = read_json(self.settings)
        if url or not cfg.get("url"):
            cfg["url"] = address(url) if url else old or ""
            write_json(self.settings, cfg)
        atomic(self.program, program, 0o700)
        require(self.session.read_bytes() == before, "Файл .xsession изменился во время установки")
        if after != before:
            atomic(self.session, after, mode)
        print(f"Панель {VERSION} установлена. Резервная копия {self.backup}")
        print("Адрес сохранён" if cfg.get("url") else "После запуска введите адрес HA на экране")
        print("Перезагрузите Orange Pi командой sudo reboot")

    def restore(self):
        record = read_json(self.record)
        require(record, "Нет записи об установке")
        old = self.backup.read_bytes()
        require(digest(old) == record["original"], "Повреждена резервная копия")
        before, _ = self.session_bytes()
        require(digest(before) in (record["installed"], record["original"]),
                ".xsession изменена вручную. Сравните её с " + str(self.backup))
        if old != before:
            atomic(self.session, old, record["mode"])
        print("Исходная .xsession восстановлена. После sudo reboot запустится Chromium")


def gtk_modules():
    import gi
    gi.require_version("Gtk", "3.0")
    gi.require_version("Gdk", "3.0")
    from gi.repository import Gtk, Gdk, GLib
    return Gtk, Gdk, GLib


def bullseye_apt(root):
    # The security mirror still lists packages whose binaries have moved to the archive.
    # Do not import stale mirror indexes or change the board's normal APT configuration.
    sources = root / "panel.list"
    lists = root / "lists"
    lists.mkdir()
    key = "/usr/share/keyrings/debian-archive-keyring.gpg"
    sources.write_text(
        f"deb [signed-by={key}] https://deb.debian.org/debian bullseye main\n"
        f"deb [signed-by={key}] https://archive.debian.org/debian-security bullseye-security main\n",
        encoding="ascii",
    )
    # APT drops privileges to _apt while fetching indexes.
    sources.chmod(0o644)
    lists.chmod(0o755)
    root.chmod(0o755)
    return ["/usr/bin/apt-get", "-o", f"Dir::Etc::sourcelist={sources}",
            "-o", "Dir::Etc::sourceparts=-", "-o", f"Dir::State::lists={lists}/",
            "-o", "Dir::Cache::pkgcache=", "-o", "Dir::Cache::srcpkgcache=",
            "-o", "Acquire::Languages=none", "-o", "Acquire::Retries=2",
            "-o", "APT::Update::Error-Mode=any"]


def dependencies():
    bullseye = Path("/etc/debian_version").read_text().strip().split(".")[0] == "11"
    packages = ["python3-gi", "gir1.2-gtk-3.0", "openssl", "openbox", "fonts-dejavu-core", "adwaita-icon-theme", "ca-certificates"]
    if not (shutil.which("chromium") or shutil.which("chromium-browser")):
        packages.append("chromium")
    missing = [item for item in packages if subprocess.run(
        ["/usr/bin/dpkg-query", "-W", "-f=${db:Status-Status}", item],
        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL).stdout != b"installed"]
    if not missing:
        return
    print("Устанавливаю компоненты GTK и Chromium для панели…", flush=True)
    install = ["install", "-y", "--no-install-recommends", "--no-remove", *missing]
    if bullseye:
        print("Debian 11 · временные индексы Debian и архива безопасности", flush=True)
        with tempfile.TemporaryDirectory(prefix="opi-ha-apt-", dir="/var/tmp") as tmp:
            apt = bullseye_apt(Path(tmp))
            subprocess.run([*apt, "update"], check=True)
            subprocess.run([*apt, *install], check=True)
    else:
        subprocess.run(["/usr/bin/apt-get", *install], check=True)


def cli():
    parser = argparse.ArgumentParser(description="Сенсорная панель Home Assistant")
    parser.add_argument("command", choices=["check", "install", "restore", "run", "ui"])
    parser.add_argument("--user", default="kiosk")
    parser.add_argument("--url", help="Необязательно, полный URL с портом и путём")
    args = parser.parse_args()
    program = Path(__file__).read_bytes()
    if args.command in ("run", "ui"):
        require(os.getuid() != 0, "Не запускайте браузер от root")
        os.umask(0o077)
        files = Files(Path.home())
        return supervise(files) if args.command == "run" else run(files)
    try:
        user = pwd.getpwnam(args.user)
    except KeyError:
        raise ValueError("Нет пользователя " + args.user)
    require(user.pw_uid != 0, "Нужен обычный пользователь графической сессии")
    if os.getuid() == 0:
        if args.command == "install":
            dependencies()
        os.initgroups(user.pw_name, user.pw_gid)
        os.setgid(user.pw_gid)
        os.setuid(user.pw_uid)
        os.environ.clear()
        os.environ.update(HOME=user.pw_dir, USER=user.pw_name, PATH="/usr/bin:/bin", LANG="C.UTF-8")
        os.chdir(user.pw_dir)
    require(os.getuid() == user.pw_uid, "Для другого пользователя выполните команду через sudo")
    os.umask(0o077)
    files = Files(Path(user.pw_dir))
    if args.command == "check":
        files.inspect()
    elif args.command == "restore":
        files.restore()
    else:
        gtk_modules()
        resources(files.data)
        files.install(program, args.url)

# Pages can only request a keyboard. No JS access to the URL editor, shell or settings.
FOCUS = r"""
(() => {
  let last=0;
  function active(){
    if(Date.now()-last<10000)return;
    last=Date.now();window.opiKeyboard("activity");
  }
  for(const name of ["pointerdown","touchstart","keydown","wheel","scroll"])
    document.addEventListener(name,active,{capture:true,passive:true});
  function check(event) {
    const field = event.composedPath().find(node =>
      node instanceof HTMLInputElement || node instanceof HTMLTextArea || node.isContentEditable);
    const editable = field && !field.disabled && !field.readOnly &&
      !/^(button|checkbox|color|date|file|hidden|image|radio|range|reset|submit|time)$/.test(field.type);
    if (editable) {
      window.opiKeyboard("open");
      setTimeout(() => {
        if (field.isConnected && field.getBoundingClientRect().bottom > innerHeight)
          field.scrollIntoView({block:"center", inline:"nearest"});
      }, 180);
    } else if (event.type === "click") window.opiKeyboard("close");
  }
  document.addEventListener("focusin",check,true);
  document.addEventListener("click",check,true);
})();
"""

CSS = """
window, #editor { background: #101725; color: #f5f8ff; }
* { font-family: "DejaVu Sans", sans-serif; font-size: 15px; }
#editor { padding: 10px 18px; }
#title { font-size: 21px; font-weight: bold; color: #f3f6fd; }
#kicker { font-size: 12px; color: #67ddce; font-weight: bold; letter-spacing: 1.4px; }
#help { font-size: 13px; color: #adbfd2; }
#bad { font-size: 13px; color: #ffb393; }
button, entry { background-image: none; box-shadow: none; text-shadow: none;
    color: #eef4ff; background-color: #263248; border: 1px solid #354259;
    border-radius: 11px; padding: 0 9px; min-height: 36px; min-width: 0; }
entry { font-size: 19px; padding: 0 12px; background: #0a111e;
    caret-color: #74e6d3; border-color: #577895; min-height: 42px; }
entry:focus { border-color: #64dcca; }
entry selection { color: #0a192a; background: #89dfdc; }
button:hover { background-color: #33425d; }
button:active { background-color: #486588; }
button:disabled { color: #8d98ac; }
button#save { color: #09252e; background: #71e2ce; border-color: #71e2ce; font-weight: bold; }
button#save:active { background: #54b7af; }
#dock { padding: 4px; border-radius: 16px; background: rgba(15,24,40,0.94);
    border: 1px solid rgba(152,178,210,.48); margin: 0; }
#dock button { font-size: 24px; padding: 0; min-height: 43px; min-width: 43px;
    background: transparent; border: none; color: #d7efff; }
#dock button#speed { font-size: 15px; padding: 0 10px; }
#mode-title {font-weight:bold; font-size:17px;}
#mode-hint {font-size:13px;color:#c0ccdf;}
#chosen {background:#143f49; border-color:#70e1ce; color:#97f2df;}
#dock button#meter { font-size: 15px; min-width: 46px; }
#dock button#handle { min-width: 29px; font-size: 19px; }
#dock button:active, #dock button#lit { color: #71e2ce; background: #2a4357; }
#keyboard { background: #101725; padding: 5px 6px 6px; }
#keyboard button { border-radius: 8px; padding: 0; font-size: 18px; min-height: 0; }
#keyboard #func { font-size: 15px; color: #acd0ee; background-color: #1c283b; }
#keyboard #func:active { background-color: #486588; }
#status { background: #1b2c42; color: #e9f4ff; padding: 6px 10px; }
#status label { font-size: 14px; }
"""

LETTERS = [
    ["qwertyuiop", "asdfghjkl", "zxcvbnm"],
    ["йцукенгшщзхъ", "фывапролджэ", "ячсмитьбюё"],
    ["!@#$%^&*()_+", "[]{}<>=~|`", ".,:;?/\"'\\-"],
]


# The installed file stays as a local recovery copy. Releases never run as root.
FEED = "https://raw.githubusercontent.com/nekrasovtn/heating_rp2040/main/standalone/orangepi-ha-panel/"
PUBLIC_KEY = b"""-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAxkBKHSvwOHUf4Na1k49l
ulzWuG31Bsmqckakez4vpjEOdgRUBS9tWQg0rWs4lrRz/qcG2MLH6/paQA5HmTNn
qpe/xf130ZhcELeJeT9aqAnvaaR7AXJUkkSgvLpir5Pw5z+kH6NzRwMn6W6Cr+dI
YzmrZoBxhY247mrJlASMohIhGnJln1hiw1HGohvhur+SA9hgsjZiz44uOuZPCnTE
CMxAzLV5ZkVQeiyQDkVvCAIGVw/MCav4qOPB+dopifm2fppLmelvoKp4QRAkEsW4
SxKxUEmkMrnw4TO5t5OdXBkR/kPgDDLrVJ5PIHYgPfb06Ll4xUS0b+HQfL6ImWl/
o0KmhMLJhG9L1wHAj8A84mspbHYjZ01kSB0Ck8PQ2W0J3g9XuC9mWC5djvANNXeX
yPTCO2ymf714LFuUR/36MmJGV5soBuvQjxMpwCJq+ivNZWhtchElY4NijtCPPDmD
UdSDdnkjgSbtMeyV8v3LZ2MRAYom9fB3KDXWwqpEX+xXAgMBAAE=
-----END PUBLIC KEY-----
"""


def version(text):
    require(isinstance(text, str) and re.fullmatch(r"[0-9]{1,6}(?:\.[0-9]{1,6}){2}", text),
            "Неверная версия панели")
    return tuple(int(part) for part in text.split("."))


def verify(program, meta):
    require(digest(program) == meta["sha256"], "Не совпала контрольная сумма")
    match = re.search(rb'^VERSION = "([0-9.]+)"$', program, re.M)
    require(match and version(match[1].decode()) == version(meta["version"]), "Версия не совпала")
    with tempfile.TemporaryDirectory() as folder:
        key, signature = Path(folder) / "key.pem", Path(folder) / "signature"
        key.write_bytes(PUBLIC_KEY)
        signature.write_bytes(base64.b64decode(meta["signature"], validate=True))
        result = subprocess.run(["/usr/bin/openssl", "dgst", "-sha256", "-verify", str(key),
                                 "-signature", str(signature)], input=program, stdout=subprocess.PIPE,
                                stderr=subprocess.DEVNULL, timeout=10)
        require(result.returncode == 0, "Подпись не подтверждена")
    compile(program, "ha-panel.py", "exec")


def fetch(name, limit):
    with urllib.request.urlopen(FEED + name, timeout=15) as response:
        require(response.geturl().startswith(FEED), "Неожиданный адрес обновления")
        body = response.read(limit + 1)
        require(len(body) <= limit, "Файл слишком большой")
        return body


def stage_update(folder):
    meta = json.loads(fetch("update.json", 4096))
    if version(meta["version"]) <= version(VERSION):
        return "Установлена последняя версия"
    if (folder / "rejected").exists() and (folder / "rejected").read_text() == meta["sha256"]:
        return "Этот выпуск ранее не запустился"
    program = fetch("ha-panel.py", 512 * 1024)
    verify(program, meta)
    atomic(folder / "next.py", program)
    write_json(folder / "next.json", meta)
    return "Готова версия " + meta["version"]


def release(folder, slot, minimum):
    try:
        meta = read_json(folder / (slot + ".json"))
        if not meta or version(meta["version"]) <= version(minimum):
            return None
        program = (folder / (slot + ".py")).read_bytes()
        verify(program, meta)
        return program, meta
    except (ValueError, KeyError, TypeError, OSError, subprocess.SubprocessError, SyntaxError):
        return None


def supervise(files):
    folder = files.data / "updates"
    folder.mkdir(parents=True, mode=0o700, exist_ok=True)
    with (files.data / "running.lock").open("a") as guard:
        try:
            fcntl.flock(guard, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return
        return run_releases(folder)


def run_releases(folder):
    while True:
        active = release(folder, "active", VERSION)
        pending = release(folder, "next", active[1]["version"] if active else VERSION)
        trial = pending or active
        script = Path(__file__).resolve()
        if trial:
            script = folder / "running.py"
            atomic(script, trial[0])
        ready = folder / "ready"
        ready.unlink(missing_ok=True)
        child = subprocess.Popen([sys.executable, "-I", str(script), "ui"])
        try:
            if pending:
                deadline = time.monotonic() + 90
                while child.poll() is None and not ready.exists() and time.monotonic() < deadline:
                    time.sleep(.5)
                if child.poll() is not None or not ready.exists():
                    child.terminate()
                    try:
                        child.wait(10)
                    except subprocess.TimeoutExpired:
                        child.kill()
                        child.wait()
                    atomic(folder / "rejected", pending[1]["sha256"].encode())
                    (folder / "next.json").unlink(missing_ok=True)
                    continue
                if active:
                    atomic(folder / "previous.py", active[0])
                    write_json(folder / "previous.json", active[1])
                atomic(folder / "active.py", pending[0])
                write_json(folder / "active.json", pending[1])
                (folder / "next.json").unlink(missing_ok=True)
            result = child.wait()
        finally:
            if child.poll() is None:
                child.terminate()
        if result != 42:
            return result


# Reuse the exact packaged web client. The Android runtime and DEX never run.
APK = ("https://raw.githubusercontent.com/nekrasovtn/heating_rp2040/"
       "1d6d7c6296ecc626af13db74bfd0eb674b621d11/boilernaya/app/android/moy-dom.apk")
APK_HASH = "d146e9325259d00d5ba0d14a790cbce2296e9edbb550fd230d1818755ec874fa"
PREFIX = "/boilernaya-android/"
MIME = {"html": "text/html", "js": "application/javascript", "woff2": "font/woff2",
        "webmanifest": "application/manifest+json", "svg": "image/svg+xml",
        "png": "image/png", "md": "text/plain", "txt": "text/plain"}

PREFERENCES = r"""
const opiData=document.documentElement.dataset;
const opiScheme=matchMedia("(prefers-color-scheme: dark)");
function opiTheme(mode){
  opiData.display=mode;
  opiData.dark=String(mode==="auto"?opiScheme.matches:mode==="dark");
}
opiTheme(localStorage.getItem("opi.theme")||"auto");
opiData.household=localStorage.getItem("opi.family")||"3,1";
opiScheme.addEventListener("change",()=>{
  if(opiData.display==="auto"){
    opiTheme("auto");
    const app=document.querySelector("dom-application");
    if(app.h?.states){app.appearance(app.getLayout());app.render();}
  }
});
"""

CONTROLS = r"""
    if(ui==="display"){
      const mode=button.dataset.mode;
      opiTheme(mode);localStorage.setItem("opi.theme",mode);
      this.appearance(this.getLayout());this.render();return;
    }
    if(ui==="family"){
      const [total,kids]=opiData.household.split(",").map(Number);
      const pick=(key,title,value)=>`<label>${title}<select id="${key}">${Array.from({length:13},(_,i)=>
        `<option value="${i}" ${i===value?"selected":""}>${i}</option>`).join("")}</select></label>`;
      return this.showSheet("family","Жильцы в доме",`<div class="form">${pick("people","Всего жильцов",total)}
        ${pick("kids","Из них детей",kids)}</div><button class="primary" data-ui="opi-save">Сохранить</button>`);
    }
    if(ui==="opi-save"){
      const n=+this.sheet.querySelector("#people").value;
      opiData.household=n+","+Math.min(n,+this.sheet.querySelector("#kids").value);
      localStorage.setItem("opi.family",opiData.household);this.sheet.close();return;
    }
    if(ui==="subscribe"){
      this.showSheet("subscribe","Бойлерная Connect",'<div class="update-slot">Открываем подписку…</div>');
      const slot=this.sheet.querySelector(".update-slot");
      const active=()=>slot.isConnected && this.sheet.open;
      try{
        const base=await this.addonIngress(active);
        if(!active())return;
        const frame=document.createElement("iframe");
        frame.title="Подписка";
        frame.onload=()=>frame.contentDocument?.querySelector('[data-tab="connect"]')?.click();
        frame.src=base;
        slot.replaceChildren(frame);
      }catch{if(active())slot.textContent="Для подписки нужен доступ к приложению Бойлерная через Supervisor.";}
      return;
    }
    if(ui==="app-version")return this.showSheet("about","Обновления",
      "<p>Orange Pi · __PANEL__</p><p>Интерфейс «Мой дом» · 0.6.28</p><small>Проверяем обновления каждые 6 часов. Готовый выпуск установится в перерыве между касаниями.</small>");
    if(ui==="server")return location.assign("./settings");
    if(ui==="mail")return this.showAlerts();
"""


# Keep the normal Chromium path available on boards with a working GPU.
PROFILES = {
    "fast": ("Лёгкий", "Меньше эффектов, статичный дом и экономия ресурсов"),
    "cpu": ("Без GPU", "Рисует процессор. Попробуйте при рывках и артефактах"),
    "normal": ("Обычный", "Системные настройки Chromium и анимации версии 2.0"),
}


# Reuse only known video options from the old working kiosk, never shell commands.
SAFE_GRAPHICS = frozenset({
    "--disable-gpu", "--disable-gpu-compositing", "--disable-accelerated-2d-canvas",
    "--use-gl=egl", "--use-gl=desktop", "--use-gl=angle", "--use-angle=gles",
    "--enable-gpu-rasterization", "--disable-gpu-rasterization", "--enable-zero-copy",
    "--disable-zero-copy", "--disable-dev-shm-usage",
})


def previous_graphics(files):
    options = []
    try:
        replace_browser(files.backup.read_bytes(), graphics=options)
    except (OSError, ValueError):
        return []
    return options


def graphics_flags(profile, previous=()):
    if profile == "normal":
        return []
    flags = ["--disable-smooth-scrolling", "--force-prefers-reduced-motion",
             "--num-raster-threads=2"]
    if profile == "cpu":
        flags.extend(["--disable-gpu", "--disable-gpu-compositing", "--disable-accelerated-2d-canvas"])
    elif profile == "fast":
        flags.extend(v for v in previous if v in SAFE_GRAPHICS)
    return flags


def gpu_summary(info):
    gpu = info.get("gpu") or {}
    attrs = gpu.get("auxAttributes") or {}
    renderer = str(attrs.get("glRenderer") or "")
    mode = str((gpu.get("featureStatus") or {}).get("gpu_compositing", ""))
    kind = "не определено"
    if mode.startswith("enabled"):
        kind = "GPU"
    elif mode.startswith(("disabled", "unavailable")):
        kind = "CPU"
    # Show only a short local label. Do not retain Chromium's system report.
    match = re.search(r"swiftshader|llvmpipe|softpipe|panfrost|mali[- ]?[a-z0-9]+|lima", renderer, re.I)
    label = match[0] if match else renderer[:45]
    if label.lower() == "disabled":
        label = "без ускорения"
    if re.search(r"swiftshader|llvmpipe|softpipe", label, re.I):
        kind = "CPU"
    return " · ".join(filter(None, (kind, label)))


def board_summary():
    notes = []
    try:
        mem = Path("/proc/meminfo").read_text()
        available = int(re.search(r"MemAvailable:\s*(\d+)", mem)[1]) // 1024
        notes.append(f"Свободно {available} МБ")
    except (OSError, ValueError, TypeError):
        pass
    try:
        temp = float(Path("/sys/class/thermal/thermal_zone0/temp").read_text()) / 1000
        if 0 < temp < 140:
            notes.append(f"Датчик платы {temp:.0f} °C")
    except (OSError, ValueError):
        pass
    return "   ·   ".join(notes)


LITE_STYLE = """
.page,.palette{--shade:none!important;--surface-blur:0px!important;--sheet-blur:0px!important}
.page:not(.photo):before{display:none!important}
.page.photo:before{contain:paint}
.page :is(article,.dock,.hero,.summary,.system-face,.more-tiles button,.fact-page button){
  box-shadow:none!important;filter:none!important}
.page .dock{background:var(--solid)!important}
.page .grid[data-browse]>article{contain:layout paint style}
.page :is(.grid,.summary,.dock) *{filter:none!important;animation:none!important;transition:none!important}
.page .summary .sky{contain:paint}
.page .summary .sky [filter]{filter:none}
.page .summary .family-film{display:none}
"""


def light_client(text):
    # This applies to the pinned APK in memory only. Keep the saved HA layout intact.
    changes = [
        ('this.page.dataset.motion=ui.anim||"full";', 'this.page.dataset.motion="off";'),
        ('if(markup.includes(\'class="sky"\'))moveSky(this);\n    syncFamily(this);', ''),
        ('''if(change && !edit && this.ui.anim!=="off"){
        void this.main.offsetWidth;
        this.main.classList.add("moving");
      }''', ''),
        ('this.page.classList.add("in-scroll");', ''),
        ('this.page.classList.remove("in-scroll");', ''),
        ('this.idleTimer=setTimeout(this.scrollIdle,150);', 'this.idleTimer=setTimeout(this.scrollIdle,350);'),
        ('</style><div class="palette">', LITE_STYLE + '</style><div class="palette">'),
        # Fold bursts of state changes into a single render. Direct controls still render immediately.
        ('    this.frame=requestAnimationFrame(()=>{\n      this.frame=0;',
         '''    if(this.opiTimer)return;
    const wait=Math.max(0,400-(performance.now()-(this.opiLast||0)));
    if(wait>0){
      this.opiTimer=setTimeout(()=>{this.opiTimer=0;this.refresh();},wait+1);
      return;
    }
    this.frame=requestAnimationFrame(()=>{
      this.opiLast=performance.now();
      this.frame=0;'''),
        ('clearTimeout(this.toastTimer);\n    clearTimeout(this.cameraTimer);',
         'clearTimeout(this.toastTimer);\n    clearTimeout(this.opiTimer);this.opiTimer=0;\n    clearTimeout(this.cameraTimer);'),
    ]
    for old, new in changes:
        require(text.count(old) == 1, "Неизвестный формат интерфейса «Мой дом»")
        text = text.replace(old, new)
    return text


def adapt(name, data, light=True):
    if name not in ("house.js", "connect.js"):
        return data
    text = data.decode()
    marker = r"/BoilernayaAndroid\//.test(navigator.userAgent)"
    require(marker in text, "Неизвестный формат интерфейса")
    text = text.replace(marker, "true")
    if name == "house.js":
        text = text.split("// APK only. The launcher gets formatted measurements")[0] + "})();"
        text = text.replace("const nativeHome=", PREFERENCES + "\nconst nativeHome=")
        start = text.index('    if(ui==="display" && nativeHome')
        end = text.index('    if(ui==="licenses" && nativeHome)', start)
        text = text[:start] + CONTROLS.replace("__PANEL__", VERSION) + text[end:]
        text = text.replace('if(ui==="mail")return this.mailSheet();', '')
        text = text.replace('Android ${esc(navigator.userAgent.split("BoilernayaAndroid/").pop())}',
                            "Orange Pi " + VERSION)
        text = text.replace("Android System WebView", "Chromium").replace("на этом телефоне", "на этой панели")
        text = text.replace("Адреса дома и Wi-Fi", "Адрес и клавиатура")
        text = text.replace("now-this.last>=(this.soft?31:15)", "now-this.last>=49")
        text = text.replace("this.frame=requestAnimationFrame(this.tick);\n    };",
                            "this.sleep=setTimeout(()=>{this.frame=requestAnimationFrame(this.tick);},34);\n    };")
        text = text.replace('${STYLE}</style><div class="palette">',
                            '${STYLE} *{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}'
                            'dialog::backdrop{backdrop-filter:none!important}'
                            '.in-scroll *{animation-play-state:paused!important}'
                            '.dock{will-change:transform}.page .summary{contain:paint}'
                            '.native .grid[data-browse]>article{box-shadow:none}'
                            '</style><div class="palette">')
        if light:
            text = light_client(text)
    elif name == "connect.js":
        text = text.replace("forget.onclick=logout;", '''
          forget.onclick=logout;
          if(retry && !qrConnect)setTimeout(()=>{
            if(!launch.hidden && !forget.hidden && !sessionStorage.getItem("dom.loggedOut"))location.replace(here);
          },30000);''')
    return text.encode()


def resources(folder, light=True):
    cache = folder / (APK_HASH + ".apk")
    raw = cache.read_bytes() if cache.is_file() else b""
    if digest(raw) != APK_HASH:
        print("Получаю интерфейс «Мой дом»…", flush=True)
        with urllib.request.urlopen(APK, timeout=30) as response:
            raw = response.read(4000000)
        require(digest(raw) == APK_HASH, "Повторите загрузку интерфейса, контрольная сумма не совпала")
        atomic(cache, raw)
    assets = {}
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        for path in archive.namelist():
            if not re.fullmatch(r"assets/[\w.-]+", path):
                continue
            name = path.split("/")[1]
            kind = name.rsplit(".", 1)[-1]
            if kind in MIME and name not in ("welcome-art.js", "splash.html"):
                assets[PREFIX + name] = (MIME[kind], adapt(name, archive.read(path), light))
    return assets


def origin(url):
    parts = urlsplit(url)
    return (parts.scheme, parts.hostname.encode("idna"), parts.port or (443 if parts.scheme == "https" else 80))


# Measure callbacks only while the user is moving content. No data leaves the tab.
METER = r"""
(() => {
  if(document.getElementById("opi-meter"))return;
  const tag=document.createElement("button");
  tag.id="opi-meter";
  tag.style.cssText="position:fixed;white-space:nowrap;max-width:96vw;top:8px;left:50%;transform:translateX(-50%);z-index:2147483647;pointer-events:auto;background:#111b2bee;color:white;font:600 14px sans-serif;border:0;border-radius:12px;padding:12px 16px;box-shadow:0 3px 14px #0003";
  tag.textContent="Прокрутите экран в течение 12 секунд";
  document.body.appendChild(tag);
  let frame=0,last=null,moving=0,count=0,time=0,stalls=0,maxGap=0;
  function tick(now){
    if(last!==null && now>last){
      const dt=now-last;
      time+=dt;count++;
      if(dt>50)stalls++;maxGap=Math.max(dt,maxGap);
    }
    if(performance.now()-moving<100){
      last=now;frame=requestAnimationFrame(tick);
    }else{
      last=null;frame=0;
    }
  }
  function scroll(){
    moving=performance.now();
    if(!frame)frame=requestAnimationFrame(tick);
  }
  function finish(){
    clearTimeout(timer);
    document.removeEventListener("scroll",scroll,true);
    cancelAnimationFrame(frame);
  }
  document.addEventListener("scroll",scroll,{capture:true,passive:true});
  tag.onclick=()=>{finish();tag.remove()};
  const timer=setTimeout(()=>{
    finish();
    tag.textContent=time<650?"Мало прокрутки, повторите замер":
      Math.round(count*1000/time)+" FPS · паузы >50 мс "+stalls+" · макс. "+Math.round(maxGap)+" мс";
    setTimeout(()=>tag.remove(),15000);
  },12000);
})();
"""


class Kiosk:
    """One local Chromium instance. No network debugging port, input only to our tab."""
    def __init__(self, path, rect, glib, listener, flags):
        self.callback = listener
        self.renderer = "Нет данных"
        self.glib = glib
        self.session = None
        self.serial = 0
        self.callbacks = {}
        self.closed = False
        self.buffer = bytearray()
        self.writer = None
        self.screen = rect
        self.popup = False
        self.queue = bytearray()
        self.sending = None
        self.assets = {}
        self.home = None
        path.mkdir(mode=0o700, parents=True, exist_ok=True)
        executable = shutil.which("chromium") or shutil.which("chromium-browser")
        require(executable, "Не найден Chromium")
        prefs = path / "Default/Preferences"
        if not prefs.exists():
            write_json(prefs, {"translate": {"enabled": False}, "credentials_enable_service": False,
                               "profile": {"password_manager_enabled": False}})
        # FDs 3/4 are private pipes supported by Chromium on Linux. No shell is involved.
        read, write = os.pipe()
        replies, send = os.pipe()
        try:
            self.proc = subprocess.Popen([
                sys.executable, "-I", "-c",
                "import os,sys; a,b=map(int,sys.argv[1:3]); os.dup2(a,3,inheritable=True); "
                "os.dup2(b,4,inheritable=True); os.execv(sys.argv[3],sys.argv[3:])",
                str(read), str(send), executable, "--remote-debugging-pipe",
                "--user-data-dir=" + str(path), "--ozone-platform=x11",
                *flags, "--kiosk", "--noerrdialogs", "--no-first-run", "--no-default-browser-check",
                "--disable-session-crashed-bubble", "--disable-background-networking",
                "--window-position=%d,%d" % (rect.x, rect.y),
                "--window-size=%d,%d" % (rect.width, rect.height), "--disable-features=Translate", "about:blank"],
                pass_fds=(read, send), stdin=subprocess.DEVNULL)
        except Exception:
            os.close(write)
            os.close(replies)
            raise
        finally:
            os.close(read)
            os.close(send)
        self.writer = write
        self.reader = replies
        os.set_blocking(write, False)
        os.set_blocking(replies, False)
        self.source = glib.io_add_watch(replies, glib.PRIORITY_DEFAULT,
                                        glib.IO_IN | glib.IO_HUP | glib.IO_ERR, self.receive)
        self.call("Target.getTargets", {}, self.targets)
        glib.timeout_add_seconds(25, self.check_session)

    def check_session(self):
        if not self.closed and not self.session:
            self.lost()
        return False

    def call(self, method, params=None, done=None):
        if self.closed:
            return
        self.serial += 1
        msg = dict(id=self.serial, method=method, params=params or {})
        if self.session and not method.startswith(("Target.", "Browser.", "SystemInfo.")):
            msg["sessionId"] = self.session
        if done:
            self.callbacks[self.serial] = done
        self.queue.extend(json.dumps(msg, ensure_ascii=False).encode() + b"\x00")
        if not self.sending and self.flush():
            self.sending = self.glib.io_add_watch(self.writer, self.glib.PRIORITY_DEFAULT,
                                                  self.glib.IO_OUT, self.flush)

    def serve(self, request):
        url = request["request"]["url"]
        token = request["requestId"]
        path = urlsplit(url).path
        if not self.assets or origin(url) != self.home:
            self.call("Fetch.continueRequest", dict(requestId=token))
            return
        found = self.assets.get(path)
        status = 200 if found else 404
        mime, body = found or ("text/plain", b"")
        if path == PREFIX + "settings":
            self.callback("edit")
            status = 204
        self.call("Fetch.fulfillRequest", dict(requestId=token, responseCode=status,
                  responseHeaders=[dict(name="Content-Type", value=mime), dict(name="Cache-Control", value="no-store")],
                  body=base64.b64encode(body).decode()))

    def flush(self, *_):
        try:
            while self.queue:
                count = os.write(self.writer, self.queue)
                del self.queue[:count]
        except BlockingIOError:
            return True
        except OSError:
            self.glib.idle_add(self.lost)
        self.sending = None
        return False

    def receive(self, fd, condition):
        try:
            chunk = os.read(fd, 65536)
            if chunk:
                self.buffer.extend(chunk)
                if len(self.buffer) > 4000000:
                    raise ValueError("Размер сообщения")
                while b"\x00" in self.buffer:
                    data, _, self.buffer = self.buffer.partition(b"\x00")
                    self.handle(json.loads(data))
                return not self.closed
        except BlockingIOError:
            return True
        except (ValueError, OSError):
            pass
        self.source = None
        self.lost()
        return False

    def handle(self, msg):
        done = self.callbacks.pop(msg.get("id"), None)
        if done:
            done(msg.get("result", {}))
        if msg.get("sessionId") != self.session:
            return
        method = msg.get("method")
        args = msg.get("params", {})
        if method == "Fetch.requestPaused":
            self.serve(args)
        elif method == "Runtime.bindingCalled" and args.get("name") == "opiKeyboard":
            if args.get("payload") in ("open", "close", "activity"):
                self.callback("keys", args["payload"])
        elif method == "Page.frameNavigated" and "parentId" not in args["frame"]:
            frame = args["frame"]
            if frame.get("unreachableUrl"):
                self.callback("failed")
            elif frame["url"].startswith(("https://", "http://")):
                self.call("Target.activateTarget", dict(targetId=self.target_id))
                self.callback("loaded")
        elif method == "Inspector.targetCrashed":
            self.callback("failed")

    def targets(self, info):
        pages = [v for v in info.get("targetInfos", []) if v["type"] == "page"]
        page = next((v for v in pages if v["url"] == "about:blank"), pages[0] if pages else None)
        if page:
            self.target_id = page["targetId"]
            # The dedicated kiosk profile can restore a second blank tab after a power cut.
            for other in info["targetInfos"]:
                if other["type"] == "page" and other["targetId"] != self.target_id:
                    self.call("Target.closeTarget", dict(targetId=other["targetId"]))
            self.call("Target.attachToTarget", dict(targetId=page["targetId"], flatten=True), self.attached)
        elif not self.closed:
            self.glib.timeout_add(250, self.call, "Target.getTargets", {}, self.targets)

    def attached(self, response):
        self.session = response.get("sessionId")
        if not self.session:
            self.lost()
            return
        self.call("Browser.getWindowForTarget", dict(targetId=self.target_id), self.fullscreen)
        self.call("SystemInfo.getInfo", {}, self.graphics_info)
        self.call("Page.enable")
        self.call("Runtime.enable")  # Needed for isolated keyboard binding events.
        self.call("Runtime.addBinding", dict(name="opiKeyboard", executionContextName="opi.touch"))
        self.intercept = False
        js = FOCUS
        self.call("Page.addScriptToEvaluateOnNewDocument",
                  dict(source=js, worldName="opi.touch"), lambda _: self.callback("ready"))

    def graphics_info(self, info):
        self.renderer = gpu_summary(info)

    def fullscreen(self, info):
        if "windowId" in info and info["bounds"]["windowState"] != "fullscreen":
            self.call("Browser.setWindowBounds", dict(windowId=info["windowId"],
                                                      bounds=dict(windowState="fullscreen")))

    def navigate(self, url):
        self.call("Target.activateTarget", dict(targetId=self.target_id))
        self.call("Page.navigate", dict(url=url), lambda r:
                  self.callback("failed") if r.get("errorText") not in (None, "net::ERR_ABORTED") else None)

    def keyboard(self, shown, height):
        if shown == self.popup or not self.session:
            return
        self.popup = shown
        if shown:
            self.call("Emulation.setDeviceMetricsOverride", dict(
                width=self.screen.width, height=self.screen.height - height,
                deviceScaleFactor=0, mobile=False, dontSetVisibleSize=False))
        else:
            self.call("Emulation.clearDeviceMetricsOverride")

    def key(self, name):
        key, code, number = {"BackSpace": ("Backspace", "Backspace", 8), "Return": ("Enter", "Enter", 13),
                             "Left": ("ArrowLeft", "ArrowLeft", 37), "Right": ("ArrowRight", "ArrowRight", 39)}[name]
        for down in (True, False):
            params = dict(type="keyDown" if down else "keyUp", key=key, code=code, windowsVirtualKeyCode=number)
            if down and name == "Return":
                params["text"] = "\r"
            self.call("Input.dispatchKeyEvent", params)

    def lost(self):
        if not self.closed:
            self.close()
            self.callback("lost")
        return False

    def close(self):
        if self.closed:
            return
        if self.proc.poll() is None:
            self.call("Browser.close")
        self.closed = True
        if self.source:
            self.glib.source_remove(self.source)
        if self.sending:
            self.glib.source_remove(self.sending)
        try:
            self.proc.wait(4)
        except subprocess.TimeoutExpired:
            self.proc.terminate()
        finally:
            os.close(self.writer)
            os.close(self.reader)


def run(files):
    os.umask(0o077)
    Gtk, Gdk, GLib = gtk_modules()

    def box(vertical=False, spacing=6):
        return Gtk.Box(orientation=Gtk.Orientation.VERTICAL if vertical else Gtk.Orientation.HORIZONTAL,
                       spacing=spacing)

    def label(text, name):
        item = Gtk.Label(label=text, xalign=0)
        item.set_name(name)
        return item

    def button(text, cb, name=""):
        item = Gtk.Button(label=text, use_underline=False)
        item.set_focus_on_click(False)
        if name:
            item.set_name(name)
        item.connect("clicked", lambda _: cb())
        return item

    class Panel:
        def __init__(self):
            self.cfg = read_json(files.settings)
            self.profile = self.cfg.get("profile", "fast")
            if self.profile not in PROFILES:
                self.profile = "fast"
            self.language = 0
            self.symbols = self.shift = self.editing = False
            self.timer = 0
            self.failed = False
            self.win = Gtk.Window(type=Gtk.WindowType.POPUP)
            self.win.set_decorated(False)
            self.win.connect("destroy", Gtk.main_quit)
            self.win.connect("key-press-event", self.hardware)
            screen = Gdk.Display.get_default()
            geometry = (screen.get_primary_monitor() or screen.get_monitor(0)).get_geometry()
            width, height = geometry.width, geometry.height
            self.win.set_default_size(width, height)
            self.win.move(geometry.x, geometry.y)
            self.rect = geometry
            style = Gtk.CssProvider()
            small = "* {font-size:12px;} #editor {padding:5px 8px;} button {padding:0 4px; min-height:29px;} #title {font-size:16px;} entry {min-height:32px; font-size:16px;} #keyboard button {font-size:15px;}" if width < 720 or height < 455 else ""
            style.load_from_data((CSS + small).encode())
            Gtk.StyleContext.add_provider_for_screen(self.win.get_screen(), style, 800)
            self.root = root = box(True, 0)
            self.win.add(root)
            self.stack = Gtk.Stack()
            self.stack.set_homogeneous(False)
            root.pack_start(self.stack, True, True, 0)
            self.keys = box(True, 4)
            self.keys.set_name("keyboard")
            self.keys.set_size_request(-1, max(146, min(320, int(height * .47))))
            self.keys.set_homogeneous(True)
            root.pack_end(self.keys, False, False, 0)
            self.setup_browser()
            self.setup_editor()
            self.setup_graphics()
            self.draw_keys()
            if self.cfg.get("url"):
                self.open_home()
            else:
                self.edit()
                GLib.timeout_add_seconds(10, self.ready)

        def load_assets(self):
            if not self.cfg.get("home", True):
                return None
            try:
                return resources(files.data, self.profile != "normal")
            except (OSError, ValueError, zipfile.BadZipFile):
                if (files.data / "updates/next.json").is_file():
                    raise
                self.status = "Нет файлов «Моего дома», открыт обычный HA"
                return {}

        def setup_browser(self):
            self.chrome = None
            self.restart = False
            self.checking = False
            self.status = "Автообновление включено"
            self.last = time.monotonic()
            self.assets = self.load_assets()
            self.pad = Gtk.Window(type=Gtk.WindowType.POPUP)
            self.pad.set_accept_focus(False)
            self.dock = Gtk.Window(type=Gtk.WindowType.POPUP)
            self.dock.set_accept_focus(False)
            self.bar = box(False, 1)
            self.bar.set_name("dock")
            self.dock.add(self.bar)
            self.menu = button("⋯", self.toggle_menu)
            self.menu.set_name("handle")
            self.tools = box(False, 1)
            self.measure = button("FPS", self.measure_scroll, "meter")
            self.tools.add(button("Скорость", self.graphics, "speed"))
            self.tools.add(self.measure)
            self.tools.add(button("⌨", lambda: self.keyboard(not self.pad.get_visible())))
            self.tools.add(button("↻", self.open_home))
            self.tools.add(button("⚙", self.edit))
            self.bar.add(self.tools)
            self.bar.add(self.menu)
            self.bar.show_all()
            self.tools.hide()
            GLib.timeout_add_seconds(45, self.check_updates)
            self.retry_interval = 21600

        def check_updates(self):
            if self.checking:
                return False
            self.checking = True

            def check():
                try:
                    result = stage_update(files.data / "updates")
                except Exception:
                    result = "Обновление недоступно, повторим позже"
                GLib.idle_add(self.checked, result)
            threading.Thread(target=check, daemon=True).start()
            return False

        def checked(self, result):
            self.checking = False
            self.status = result
            if result.startswith("Готова"):
                self.last = time.monotonic()
                GLib.timeout_add_seconds(30, self.idle_restart)
            else:
                wait = 1800 if result.startswith("Обновление недоступно") else self.retry_interval
                GLib.timeout_add_seconds(wait, self.check_updates)

        def idle_restart(self):
            if self.editing or self.pad.get_visible() or time.monotonic() - self.last < 300:
                return True
            if self.chrome and self.chrome.session:
                self.chrome.call("Runtime.evaluate", dict(expression=
                    "typeof window.domCanSwitch!=='function'||!!window.domCanSwitch()", returnByValue=True),
                    self.restart_if_idle)
            return True

        def restart_if_idle(self, response):
            if (response.get("result", {}).get("value") is True and not self.editing
                    and not self.pad.get_visible() and time.monotonic() - self.last >= 300):
                self.restart = True
                Gtk.main_quit()

        def setup_graphics(self):
            pane = box(True, 10)
            pane.set_name("editor")
            self.stack.add_named(pane, "graphics")
            top = box()
            title = box(True, 2)
            title.add(label("ORANGE PI   /   " + VERSION, "kicker"))
            title.add(label("Скорость панели", "title"))
            top.pack_start(title, True, True, 0)
            top.add(button("Закрыть", self.close_editor))
            pane.pack_start(top, False, False, 0)
            self.render_info = label("", "help")
            self.memory = label("", "help")
            pane.pack_start(self.render_info, False, False, 0)
            pane.pack_start(self.memory, False, False, 0)
            self.modes = {}
            for key, (title, hint) in PROFILES.items():
                choice = button("", lambda v=key: self.select_mode(v))
                content = box(True, 3)
                content.set_valign(Gtk.Align.CENTER)
                content.set_margin_start(8)
                content.add(label(title, "mode-title"))
                content.add(label(hint, "mode-hint"))
                choice.remove(choice.get_child())
                choice.add(content)
                self.modes[key] = choice
                pane.pack_start(choice, True, True, 0)
            row = box()
            self.summary = label("", "help")
            row.pack_start(self.summary, True, True, 0)
            self.apply = button("Применить", self.apply_graphics, "save")
            row.add(self.apply)
            pane.pack_start(row, False, False, 0)

        def graphics(self):
            self.stop_timer()
            self.keyboard(False)
            self.editing = True
            self.dock.hide()
            self.win.show_all()
            self.stack.set_visible_child_name("graphics")
            self.keys.hide()
            self.win.get_window().raise_()
            self.memory.set_text(board_summary())
            renderer = self.chrome.renderer if self.chrome else "Нет данных"
            self.render_info.set_text(f"{self.rect.width} × {self.rect.height}   ·   Отрисовка   {renderer}")
            self.select_mode(self.profile)

        def select_mode(self, key):
            self.selected_mode = key
            for name, choice in self.modes.items():
                choice.set_name("chosen" if key == name else "option")
            self.apply.set_sensitive(key != self.profile)
            self.summary.set_text("Сейчас работает режим «" + PROFILES[self.profile][0] + "»"
                                  if key == self.profile else "Панель перезапустится. Вход в HA сохранится.")

        def apply_graphics(self):
            new = dict(self.cfg, profile=self.selected_mode)
            try:
                write_json(files.settings, new)
            except OSError:
                self.summary.set_text("Не удалось сохранить режим")
                return
            self.restart = True
            Gtk.main_quit()

        def measure_scroll(self):
            self.toggle_menu()
            if self.chrome and self.chrome.session:
                self.chrome.call("Runtime.evaluate", dict(expression=METER))

        def toggle_menu(self):
            self.last = time.monotonic()
            self.measure.set_visible(bool(self.chrome and self.chrome.session))
            self.tools.set_visible(not self.tools.get_visible())
            self.dock_side()

        def dock_side(self):
            if self.editing:
                return
            rect = self.rect
            size = self.bar.get_preferred_size()[1]
            self.dock.resize(size.width, size.height)
            self.dock.move(rect.x if self.cfg.get("left") else rect.x + rect.width-size.width,
                           rect.y + (rect.height-size.height)//2)
            self.dock.show()
            self.dock.get_window().raise_()

        def close_editor(self):
            if not self.cfg.get("url"):
                return
            self.win.hide()
            self.editing = False
            self.keyboard(False)
            self.dock_side()
            if not self.chrome or self.failed:
                self.open_home()

        def stop_timer(self):
            if self.timer:
                GLib.source_remove(self.timer)
                self.timer = 0

        def open_home(self):
            self.stop_timer()
            self.win.hide()
            self.editing = False
            self.keyboard(False)
            self.dock_side()
            if not self.chrome:
                self.chrome = Kiosk(files.data / "chromium", self.rect, GLib, self.event,
                                    graphics_flags(self.profile, previous_graphics(files)))
            elif self.chrome.session:
                self.navigate()

        def navigate(self):
            url = address(self.cfg["url"])
            self.chrome.home = origin(url)
            if self.cfg.get("home", True) and self.assets is None:
                self.assets = self.load_assets()
            self.chrome.assets = self.assets if self.cfg.get("home", True) else {}
            if self.chrome.intercept != bool(self.chrome.assets):
                self.chrome.intercept = bool(self.chrome.assets)
                if self.chrome.intercept:
                    self.chrome.call("Fetch.enable", dict(patterns=[dict(urlPattern="*://*/boilernaya-android/*")]))
                else:
                    self.chrome.call("Fetch.disable")
            if self.chrome.assets:
                parts = urlsplit(url)
                url = parts.scheme + "://" + parts.netloc + PREFIX + "index.html"
            self.chrome.call("Network.setBypassServiceWorker", dict(bypass=bool(self.chrome.assets)))
            self.chrome.navigate(url)

        def ready(self):
            if self.editing or (self.chrome and self.chrome.session and self.chrome.proc.poll() is None):
                atomic(files.data / "updates/ready", b"ok")
            return False

        def event(self, event, value=None):
            if event == "lost":
                self.chrome = None
            if event == "ready":
                if not self.editing:
                    self.navigate()
                return
            if self.editing:
                return
            if event == "edit":
                self.edit()
            elif event == "keys":
                self.last = time.monotonic()
                if value != "activity" and self.cfg.get("auto", True):
                    if (value == "open") != self.pad.get_visible() or self.tools.get_visible():
                        self.keyboard(value == "open")
            elif event in ("loaded", "failed", "lost"):
                self.stop_timer()
                self.failed = event != "loaded"
                self.keyboard(False)
                self.dock_side()
                if not self.failed:
                    GLib.timeout_add_seconds(10, self.ready)
                else:
                    self.timer = GLib.timeout_add_seconds(20, self.retry)

        def retry(self):
            self.timer = 0
            self.open_home()
            return False

        def keyboard(self, show):
            self.last = time.monotonic()
            self.tools.hide()
            self.pad.hide()
            parent = self.root if self.editing else self.pad
            if self.keys.get_parent() != parent:
                self.keys.get_parent().remove(self.keys)
                if self.editing:
                    self.root.pack_end(self.keys, False, False, 0)
                else:
                    self.pad.add(self.keys)
            self.keys.set_visible(show)
            if self.editing:
                return
            self.dock_side()
            height = self.keys.get_preferred_size()[1].height if show else 0
            if self.chrome:
                self.chrome.keyboard(show, height)
            if show:
                rect = self.rect
                self.pad.resize(rect.width, height)
                self.pad.move(rect.x, rect.y + rect.height - height)
                self.pad.show()
                self.pad.get_window().raise_()

        def setup_editor(self):
            editor = box(True, 7)
            editor.set_name("editor")
            self.stack.add_named(editor, "settings")
            top = box()
            heading = box(True, 1)
            heading.add(label("HOME ASSISTANT    /    ПАНЕЛЬ", "kicker"))
            heading.add(label("Адрес дома", "title"))
            top.pack_start(heading, True, True, 0)
            self.cancel = button("Отмена", self.close_editor)
            top.add(self.cancel)
            top.add(button("Сохранить и открыть", self.save, "save"))
            editor.pack_start(top, False, False, 0)
            self.entry = Gtk.Entry()
            self.entry.set_placeholder_text("http://homeassistant.local:8123")
            self.entry.set_max_length(2048)
            self.entry.set_icon_from_icon_name(Gtk.EntryIconPosition.SECONDARY, "edit-clear-symbolic")
            self.entry.connect("icon-release", lambda *_: self.entry.set_text(""))
            self.entry.connect("activate", lambda *_: self.save())
            self.entry.connect("button-press-event", lambda *_: self.keyboard(True))
            editor.pack_start(self.entry, False, False, 0)
            row = box()
            for item in ["http://", "https://", ":8123", ".local"]:
                row.pack_start(button(item, lambda v=item: self.insert(v)), True, True, 0)
            self.previous = button("Прежний адрес", self.use_previous)
            row.pack_start(self.previous, True, True, 0)
            editor.pack_start(row, False, False, 0)
            options = box()
            self.home = Gtk.CheckButton(label="Мой дом")
            self.auto = Gtk.CheckButton(label="Автоклавиатура")
            self.left = Gtk.CheckButton(label="Кнопки слева")
            for toggle in (self.home, self.auto, self.left):
                toggle.set_focus_on_click(False)
                options.pack_start(toggle, True, True, 0)
            options.add(button("Очистить", lambda: self.entry.set_text("")))
            editor.pack_start(options, False, False, 0)
            self.help = label("", "help")
            self.help.set_line_wrap(True)
            editor.pack_start(self.help, False, False, 0)

        def edit(self):
            self.stop_timer()
            self.keyboard(False)
            self.editing = True
            self.dock.hide()
            self.win.show_all()
            self.win.get_window().raise_()
            self.home.set_active(self.cfg.get("home", True))
            self.stack.set_visible_child_name("settings")
            self.entry.set_text(self.cfg.get("url", ""))
            self.entry.grab_focus()
            self.entry.select_region(0, -1)
            self.auto.set_active(self.cfg.get("auto", True))
            self.left.set_active(self.cfg.get("left", False))
            self.previous.set_sensitive(bool(self.cfg.get("previous")))
            self.cancel.set_sensitive(bool(self.cfg.get("url")))
            self.help.set_name("help")
            self.help.set_text("Без «Моего дома» откроется HA.  ·  " + self.status)
            self.language = 0
            self.shift = self.symbols = False
            self.draw_keys()
            self.keyboard(True)

        def use_previous(self):
            self.entry.set_text(self.cfg["previous"])
            self.entry.grab_focus()
            self.entry.set_position(-1)

        def save(self):
            try:
                url = address(self.entry.get_text())
                new = dict(self.cfg, url=url, home=self.home.get_active(), auto=self.auto.get_active(), left=self.left.get_active())
                if self.cfg.get("url") and url != self.cfg["url"]:
                    new["previous"] = self.cfg["url"]
                write_json(files.settings, new)
            except (OSError, ValueError) as err:
                self.help.set_name("bad")
                self.help.set_text(str(err) if isinstance(err, ValueError) else "Не удалось записать настройки")
                return
            self.cfg = new
            self.open_home()

        def hardware(self, win, event):
            if event.keyval == Gdk.KEY_Escape:
                if self.editing:
                    self.close_editor()
                else:
                    self.keyboard(False)
                return True
            if event.keyval == Gdk.KEY_F8:
                self.edit()
                return True
            return False

        def draw_keys(self):
            for item in self.keys.get_children():
                item.destroy()

            def make_row():
                row = box(False, 4)
                row.set_homogeneous(True)
                self.keys.pack_start(row, True, True, 0)
                return row

            rows = ["1234567890"] + LETTERS[2 if self.symbols else self.language]
            for i, chars in enumerate(rows):
                row = make_row()
                if i == 3 and not self.symbols:
                    row.add(button("⇧", lambda: self.switch("shift"), "save" if self.shift else "func"))
                for c in chars:
                    value = c.upper() if self.shift else c
                    row.add(button(value, lambda text=value: self.insert(text)))
                if i == 0:
                    row.add(button("⌫", lambda: self.key("BackSpace"), "func"))
            row = make_row()
            for title, action in [
                ("АБВ" if self.symbols else "?123", lambda: self.switch("symbols")),
                ("EN" if self.language else "РУ", lambda: self.switch("lang")),
                ("/", lambda: self.insert("/")), (".", lambda: self.insert(".")),
                ("Пробел", lambda: self.insert(" ")), ("←", lambda: self.key("Left")),
                ("→", lambda: self.key("Right")), ("Ввод", lambda: self.key("Return")),
                ("⌄", lambda: self.keyboard(False))]:
                row.add(button(title, action, "save" if title == "Ввод" else "func"))
            self.keys.show_all()

        def switch(self, mode):
            if mode == "shift":
                self.shift = not self.shift
            elif mode == "lang":
                self.language = 1 - self.language
                self.symbols = self.shift = False
            else:
                self.symbols = not self.symbols
                self.shift = False
            self.draw_keys()

        def insert(self, text):
            if self.editing:
                self.entry.delete_selection()
                self.entry.set_position(self.entry.insert_text(text, self.entry.get_position()))
            else:
                self.chrome.call("Input.insertText", dict(text=text))
            if self.shift and text.isalpha():
                self.switch("shift")

        def key(self, name):
            if self.editing:
                selection = self.entry.get_selection_bounds()
                pos = self.entry.get_position()
                if name == "Return":
                    self.save()
                elif name == "BackSpace":
                    if selection:
                        self.entry.delete_selection()
                    elif pos:
                        self.entry.delete_text(pos - 1, pos)
                elif name == "Left":
                    self.entry.set_position(selection[0] if selection else max(0, pos - 1))
                elif name == "Right":
                    self.entry.set_position(selection[-1] if selection else min(len(self.entry.get_text()), pos + 1))
                return
            self.chrome.key(name)

    # A bare startx session has no one to honour Chromium’s fullscreen request.
    wm = None
    screen = Gdk.Screen.get_default()
    if screen.get_window_manager_name() == "unknown" and shutil.which("openbox"):
        wm = subprocess.Popen(["openbox", "--sm-disable"])
        for _ in range(40):
            if wm.poll() is not None or screen.get_window_manager_name() != "unknown":
                break
            time.sleep(.05)
    panel = Panel()
    GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, signal.SIGTERM, Gtk.main_quit)
    try:
        Gtk.main()
    finally:
        if panel.chrome:
            panel.chrome.close()
        if wm and wm.poll() is None:
            wm.terminate()
            wm.wait(timeout=5)
    return 42 if panel.restart else 0


if __name__ == "__main__":
    try:
        sys.exit(cli())
    except subprocess.CalledProcessError:
        sys.exit("Ошибка APT. Автозапуск не изменён. Проверьте строки Err: и E: выше.")
    except (ValueError, KeyError, OSError, ImportError) as error:
        print("Ошибка:", error, file=sys.stderr)
        sys.exit(1)
