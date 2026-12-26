#!/usr/bin/python3
"""Touch kiosk for an X11 login that already runs Chromium via ~/.xsession."""
import argparse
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
VERSION = "1.0.1"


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


def replace_browser(source):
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
    try:
        gi.require_version("WebKit2", "4.1")
    except ValueError:
        gi.require_version("WebKit2", "4.0")
    from gi.repository import Gtk, Gdk, GLib, WebKit2
    require(hasattr(WebKit2.WebView, "get_input_method_context"), "Требуется WebKitGTK 2.28 или новее")
    return Gtk, Gdk, GLib, WebKit2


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
    package = "gir1.2-webkit2-4.0" if bullseye else "gir1.2-webkit2-4.1"
    packages = ["python3-gi", "gir1.2-gtk-3.0", package, "fonts-dejavu-core", "adwaita-icon-theme", "ca-certificates"]
    missing = [item for item in packages if subprocess.run(
        ["/usr/bin/dpkg-query", "-W", "-f=${db:Status-Status}", item],
        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL).stdout != b"installed"]
    if not missing:
        return
    print("Устанавливаю компоненты GTK и WebKit для панели…", flush=True)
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
    parser.add_argument("command", choices=["check", "install", "restore", "run"])
    parser.add_argument("--user", default="kiosk")
    parser.add_argument("--url", help="Необязательно, полный URL с портом и путём")
    args = parser.parse_args()
    program = Path(__file__).read_bytes()
    if args.command == "run":
        require(os.getuid() != 0, "Не запускайте браузер от root")
        return run(Files(Path.home()))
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
        files.install(program, args.url)

# Pages can only request a keyboard. No JS access to the URL editor, shell or settings.
FOCUS = r"""
(() => {
  function check(event) {
    const field = event.composedPath().find(node =>
      node instanceof HTMLInputElement || node instanceof HTMLTextArea || node.isContentEditable);
    const editable = field && !field.disabled && !field.readOnly &&
      !/^(button|checkbox|color|date|file|hidden|image|radio|range|reset|submit|time)$/.test(field.type);
    if (editable) {
      window.webkit.messageHandlers.panelKeys.postMessage("open");
      setTimeout(() => {
        if (field.isConnected && field.getBoundingClientRect().bottom > innerHeight)
          field.scrollIntoView({block:"center", inline:"nearest"});
      }, 180);
    } else if (event.type === "click") window.webkit.messageHandlers.panelKeys.postMessage("close");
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
    border: 1px solid rgba(152,178,210,.48); margin: 6px; }
#dock button { font-size: 24px; padding: 0; min-height: 43px; min-width: 43px;
    background: transparent; border: none; color: #d7efff; }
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


def run(files):
    os.umask(0o077)
    Gtk, Gdk, GLib, WebKit = gtk_modules()
    # Do not let two processes compete for the same cookie database.
    files.data.mkdir(parents=True, exist_ok=True)
    guard = (files.data / "running.lock").open("a")
    try:
        fcntl.flock(guard, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        print("Панель уже запущена")
        return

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
            self.language = 0
            self.symbols = self.shift = self.editing = False
            self.timer = 0
            self.failed = False
            self.win = Gtk.Window(title="Дом · Панель")
            self.win.set_decorated(False)
            self.win.connect("destroy", Gtk.main_quit)
            self.win.connect("key-press-event", self.hardware)
            screen = Gdk.Display.get_default()
            geometry = (screen.get_primary_monitor() or screen.get_monitor(0)).get_geometry()
            width, height = geometry.width, geometry.height
            self.win.set_default_size(width, height)
            self.win.move(geometry.x, geometry.y)
            self.win.fullscreen()
            style = Gtk.CssProvider()
            small = "* {font-size:12px;} #editor {padding:5px 8px;} button {padding:0 4px; min-height:29px;} #title {font-size:16px;} entry {min-height:32px; font-size:16px;} #keyboard button {font-size:15px;}" if width < 720 or height < 455 else ""
            style.load_from_data((CSS + small).encode())
            Gtk.StyleContext.add_provider_for_screen(self.win.get_screen(), style, 800)
            root = box(True, 0)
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
            self.draw_keys()
            self.win.show_all()
            self.keys.hide()
            self.status.hide()
            self.dock_side()
            if self.cfg.get("url"):
                self.open_home()
            else:
                self.edit()

        def setup_browser(self):
            browser = box(True, 0)
            self.stack.add_named(browser, "browser")
            self.status = box()
            self.status.set_name("status")
            self.error = label("", "help")
            self.error.set_line_wrap(True)
            self.status.pack_start(self.error, True, True, 0)
            self.status.add(button("Повторить", self.open_home))
            self.status.add(button("Адрес", self.edit))
            browser.pack_start(self.status, False, False, 0)
            overlay = Gtk.Overlay()
            browser.pack_start(overlay, True, True, 0)
            manager = WebKit.UserContentManager()
            manager.connect("script-message-received::panelKeys", self.keyboard_request)
            manager.register_script_message_handler("panelKeys")
            manager.add_script(WebKit.UserScript.new(FOCUS, WebKit.UserContentInjectedFrames.ALL_FRAMES,
                                                      WebKit.UserScriptInjectionTime.START, None, None))
            self.web = WebKit.WebView.new_with_user_content_manager(manager)
            self.web.get_context().get_cookie_manager().set_persistent_storage(
                str(files.data / "cookies.sqlite"), WebKit.CookiePersistentStorage.SQLITE)
            self.web.get_settings().set_enable_html5_local_storage(True)
            self.web.get_settings().set_hardware_acceleration_policy(WebKit.HardwareAccelerationPolicy.NEVER)
            self.web.connect("load-changed", self.loaded)
            self.web.connect("load-failed", self.load_failed)
            self.web.connect("load-failed-with-tls-errors", self.tls_error)
            self.web.connect("web-process-terminated", lambda *_: self.problem("Страница остановлена", True))
            overlay.add(self.web)
            self.dock = box(True, 1)
            self.dock.set_name("dock")
            self.dock.set_valign(Gtk.Align.CENTER)
            self.key_toggle = button("⌨", lambda: self.keyboard(not self.keys.get_visible()))
            self.dock.add(self.key_toggle)
            self.dock.add(button("↻", self.open_home))
            self.dock.add(button("⚙", self.edit))
            overlay.add_overlay(self.dock)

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
            self.auto = Gtk.CheckButton(label="Автоклавиатура")
            self.left = Gtk.CheckButton(label="Кнопки слева")
            for toggle in (self.auto, self.left):
                toggle.set_focus_on_click(False)
                options.pack_start(toggle, True, True, 0)
            options.add(button("Очистить", lambda: self.entry.set_text("")))
            editor.pack_start(options, False, False, 0)
            self.help = label("", "help")
            self.help.set_line_wrap(True)
            editor.pack_start(self.help, False, False, 0)

        def edit(self):
            self.stop_timer()
            self.editing = True
            self.stack.set_visible_child_name("settings")
            self.entry.set_text(self.cfg.get("url", ""))
            self.entry.grab_focus()
            self.entry.select_region(0, -1)
            self.auto.set_active(self.cfg.get("auto", True))
            self.left.set_active(self.cfg.get("left", False))
            self.previous.set_sensitive(bool(self.cfg.get("previous")))
            self.cancel.set_sensitive(bool(self.cfg.get("url")))
            self.help.set_name("help")
            self.help.set_text("Введите адрес с портом. Логин и пароль вводятся на странице HA.")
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
                new = dict(self.cfg, url=url, auto=self.auto.get_active(), left=self.left.get_active())
                if self.cfg.get("url") and url != self.cfg["url"]:
                    new["previous"] = self.cfg["url"]
                write_json(files.settings, new)
            except (OSError, ValueError) as err:
                self.help.set_name("bad")
                self.help.set_text(str(err) if isinstance(err, ValueError) else "Не удалось записать настройки")
                return
            self.cfg = new
            self.dock_side()
            self.open_home()

        def dock_side(self):
            self.dock.set_halign(Gtk.Align.START if self.cfg.get("left") else Gtk.Align.END)

        def close_editor(self):
            if not self.cfg.get("url"):
                return
            self.editing = False
            self.stack.set_visible_child_name("browser")
            self.keyboard(False)
            self.web.grab_focus()
            if self.failed:
                self.open_home()

        def stop_timer(self):
            if self.timer:
                GLib.source_remove(self.timer)
                self.timer = 0

        def open_home(self):
            self.stop_timer()
            self.editing = False
            self.stack.set_visible_child_name("browser")
            self.keyboard(False)
            self.web.set_opacity(0)
            self.web.set_sensitive(False)
            self.status.hide()
            self.failed = False
            self.web.load_uri(self.cfg["url"])

        def problem(self, text, retry=False):
            self.stop_timer()
            self.failed = True
            self.web.set_opacity(0)
            self.web.set_sensitive(False)
            self.error.set_text(text)
            self.status.show()
            if retry and not self.editing:
                def again():
                    self.timer = 0
                    self.open_home()
                    return False
                self.timer = GLib.timeout_add_seconds(20, again)

        def tls_error(self, *_):
            self.problem("Не удалось проверить сертификат. Проверьте адрес и время.")
            return True

        def load_failed(self, view, event, uri, error):
            if error.matches(WebKit.network_error_quark(), WebKit.NetworkError.CANCELLED):
                return False
            self.problem("Нет связи с домом. Повтор через 20 секунд.", True)
            return True

        def loaded(self, view, event):
            if event == WebKit.LoadEvent.COMMITTED:
                self.stop_timer()
                self.failed = False
                self.status.hide()
                self.web.set_opacity(1)
                self.web.set_sensitive(True)
                if not self.editing:
                    self.web.grab_focus()

        def keyboard_request(self, manager, result):
            if self.editing or self.failed or not self.cfg.get("auto", True):
                return
            self.keyboard(result.get_js_value().to_string() == "open")

        def keyboard(self, show):
            if show and not self.editing and not self.web.get_sensitive():
                return
            self.keys.set_visible(show)
            self.key_toggle.set_name("lit" if show else "plain")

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
                self.web.get_input_method_context().emit("committed", text)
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
            # Dispatch only to this web view. The keyboard never types into other X11 clients.
            code = Gdk.keyval_from_name(name)
            mapping = Gdk.Keymap.get_for_display(self.win.get_display()).get_entries_for_keyval(code)
            for kind in (Gdk.EventType.KEY_PRESS, Gdk.EventType.KEY_RELEASE):
                event = Gdk.Event.new(kind)
                event.window = self.web.get_window()
                event.set_device(self.win.get_display().get_default_seat().get_keyboard())
                event.time = Gtk.get_current_event_time()
                event.keyval = code
                if mapping[0]:
                    event.hardware_keycode = mapping[1][0].keycode
                self.web.event(event)

    panel = Panel()
    Gtk.main()


if __name__ == "__main__":
    try:
        cli()
    except subprocess.CalledProcessError:
        sys.exit("Ошибка APT. Автозапуск не изменён. Проверьте строки Err: и E: выше.")
    except (ValueError, KeyError, OSError, ImportError) as error:
        print("Ошибка:", error, file=sys.stderr)
        sys.exit(1)
