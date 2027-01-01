"""Local TPP06 service wizard. Only an already authorized ADB connection is supported."""
from __future__ import annotations

import asyncio
import hashlib
import ipaddress
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import struct
import tempfile
import time

from tpp06_console import Console, LoginDenied, LoginRequired, PanelError

FILES = Path(__file__).with_name("tpp06_files")
STORE = Path("/data/tpp06")
MAX_ELF = 24 * 1024 * 1024
BASE = "/data/boilernaya-panel"
INIT = "/etc/init.d/S99tuya-app"
STAGING = "/etc/init.d/.boilernaya-new"
LEGACY = "/data/tpp06-cutter/esphome/esphome"
LOCK = asyncio.Lock()
TICKETS = {}
LAN = tuple(map(ipaddress.ip_network, ("192.168.0.0/16", "10.0.0.0/8", "172.16.0.0/12")))


class FileMismatch(PanelError):
    pass


def address(value):
    try:
        if isinstance(value, str):
            ip = ipaddress.IPv4Address(value.strip())
            if any(ip in net and ip not in (net.network_address, net.broadcast_address) for net in LAN):
                if str(ip) not in ("172.30.32.2", "172.30.32.1"):
                    return str(ip)
    except ValueError:
        pass
    raise PanelError("Укажите IPv4 панели в домашней сети, например 192.168.1.25.")


def mac(value):
    raw = re.sub("[:-]", "", str(value)).lower()
    if not re.fullmatch("[0-9a-f]{12}", raw) or int(raw, 16) == 0 or int(raw[:2], 16) & 1:
        return ""
    return ":".join(raw[i:i + 2] for i in range(0, 12, 2))


def discover(devices, states, configs):
    """Use HA's existing local observations, including router device trackers. No subnet probes."""
    found = {}
    known = {}
    def add(ip, label, hw):
        try:
            ip = address(ip)
        except PanelError:
            return
        if hw:
            for old in list(found):
                if found[old]["mac"] == hw:
                    del found[old]
        found[ip] = {"ip": ip, "name": str(label)[:72], "mac": hw}
    for path in STORE.glob("*.json"):
        hw = mac(path.stem)
        if not hw:
            continue
        try:
            record = journal(hw)
        except (OSError, ValueError):
            continue
        known[hw] = record.get("node") or "TPP06 · " + hw[-5:]
        add(record.get("ip"), known[hw], hw)
    for dev in devices:
        if not isinstance(dev, dict):
            continue
        name = dev.get("name_by_user") or dev.get("name") or "TPP06"
        if "tpp06" not in str([name, dev.get("model"), dev.get("name"), dev.get("sw_version")]).lower():
            continue
        hw = next((mac(v) for k, v in dev.get("connections") or [] if k == "mac"), "")
        if hw:
            known[hw] = name
        add(dev.get("ip_address"), name, hw)
    for hw, (name, ip) in configs.items():
        known[hw] = name
        if not any(row["mac"] == hw for row in found.values()):
            add(ip, name, hw)
    for state in states:
        if not str(state.get("entity_id", "")).startswith("device_tracker."):
            continue
        attr = state.get("attributes") or {}
        hw = mac(attr.get("mac") or attr.get("mac_address"))
        label = attr.get("host_name") or attr.get("friendly_name") or state["entity_id"]
        if state.get("state") in ("not_home", "unavailable", "unknown"):
            continue
        if hw in known or "tpp06" in str([label, state["entity_id"]]).lower():
            add(attr.get("ip") or attr.get("ip_address"), known.get(hw, label), hw)
    return list(found.values())


def linked(hw, devices, entries, states, node):
    ids = {dev["id"] for dev in devices if any(
        kind == "mac" and mac(value) == hw for kind, value in dev.get("connections") or [])}
    live = {s["entity_id"]: s.get("state") for s in states}
    for ent in entries:
        if ent.get("device_id") not in ids or ent.get("platform") != "esphome" or ent.get("disabled_by"):
            continue
        if not (ent.get("original_name") or "").endswith("Узел TPP06"):
            continue
        value = live.get(ent["entity_id"])
        if value and value not in ("unknown", "unavailable") and (not node or value == node):
            return True
    return False


async def upload(req, node):
    if req.content_type != "application/octet-stream" or (req.content_length or 0) > MAX_ELF:
        raise PanelError("Нужен файл program размером до 24 МиБ.")
    blob = bytearray()
    async with asyncio.timeout(90):
        async for part in req.content.iter_chunked(262144):
            if len(blob) + len(part) > MAX_ELF:
                raise PanelError("Слишком большой файл.")
            blob.extend(part)
    if node.encode() not in blob:
        raise PanelError("Программа собрана для другого узла ESPHome.")
    check_elf(blob)
    return blob


def check_elf(data):
    """Check ARM Linux EABI5, static linking, file bounds and AEABI Tag_CPU_arch."""
    def need(condition):
        if not condition:
            raise PanelError("Нужен проверенный статический program Бойлерной для TPP06 (ARMv5TE).")
    need(52 <= len(data) <= MAX_ELF and data[:7] == b"\x7fELF\x01\x01\x01")
    _, machine, _, _, ph, sh, flags, _, ps, pc, ss, sc, _ = struct.unpack_from("<HHIIIIIHHHHHH", data, 16)
    need(data[16:18] == b"\x02\x00" and machine == 40 and flags >> 24 == 5 and flags & 0x600 == 0x200)
    need(ph >= 52 and ps == 32 and pc and ph + ps * pc <= len(data))
    load = False
    for i in range(pc):
        typ, offset, _, _, size = struct.unpack_from("<IIIII", data, ph + ps * i)
        need(typ not in (2, 3) and offset + size <= len(data))
        load |= typ == 1 and size > 0
    need(load and sh >= 52 and ss == 40 and sh + ss * sc <= len(data))
    need(b"nekrasovtn.tpp06-boilernaya" in data)
    for i in range(sc):
        pos = sh + ss * i
        if struct.unpack_from("<I", data, pos + 4)[0] != 0x70000003:
            continue
        start, size = struct.unpack_from("<II", data, pos + 16)
        need(size >= 18 and start + size <= len(data))
        attr = data[start:start + size]
        need(attr[0] == 65 and attr[5:12] == b"aeabi\0\x01")
        limit = 11 + struct.unpack_from("<I", attr, 12)[0]
        need(limit <= 1 + struct.unpack_from("<I", attr, 1)[0] <= size)
        p = 16
        while p < limit and attr[p] in (4, 5):
            p = attr.find(b"\0", p, limit) + 1
            need(p > 0)
        need(p + 2 <= limit and attr[p:p + 2] == b"\x06\x04")
        return
    need(False)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def journal_path(hw):
    if not mac(hw):
        raise PanelError("Нет адреса устройства")
    return STORE / (mac(hw).replace(":", "") + ".json")


def save(hw, record):
    path = journal_path(hw)
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        f.write(json.dumps(record).encode())
        f.flush()
        os.fsync(f.fileno())
    os.replace(f.name, path)
    fd = os.open(path.parent, os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def journal(hw):
    try:
        return json.loads(journal_path(hw).read_bytes())
    except FileNotFoundError:
        return {}


def adb_env():
    return dict(os.environ, HOME=str(STORE), ADB_MDNS_AUTO_CONNECT="0")


async def command(*args, timeout=15, payload=None):
    env = adb_env()
    proc = await asyncio.create_subprocess_exec(*args, env=env, stdin=asyncio.subprocess.PIPE,
                                                stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
    try:
        output = await asyncio.wait_for(proc.communicate(payload), timeout)
    except (asyncio.TimeoutError, asyncio.CancelledError) as exc:
        if proc.returncode is None:
            proc.kill()
            await proc.wait()
        if isinstance(exc, asyncio.CancelledError):
            raise
        raise PanelError("Связь прервалась. Проверьте состояние панели перед повтором.") from None
    text = output[0].decode(errors="replace").replace("\r", "")
    if "devices" not in args and ("unauthorized" in text or "failed to authenticate" in text):
        raise PanelError("Панель не разрешила этому Home Assistant подключение ADB. Подтвердите доступ на устройстве.")
    if proc.returncode:
        if "pull" in args:
            raise PanelError("ADB не смог прочитать файл с панели. Проверьте права на чтение и связь с TPP06.")
        if "push" in args:
            raise PanelError("ADB не смог записать файл на панель. Проверьте права на запись и свободное место.")
        raise PanelError("Команда обслуживания не выполнена. Проверьте ADB, права и свободное место.")
    return text


async def install_tools():
    if not shutil.which("adb"):
        if not shutil.which("apk") or not Path("/etc/alpine-release").exists():
            raise PanelError("Для мастера требуется пакет Android Platform Tools в контейнере приложения.")
        await command("apk", "add", "--no-cache", "android-tools", timeout=150)
    if not shutil.which("adb"):
        raise PanelError("Не удалось установить пакет android-tools.")
    return {"adb": True}


DIAG = {
    "access": "Консоль открыта без прав root. Для проверки и установки нужен разрешённый вход администратора Linux.",
    "tools": "На панели отсутствует системная утилита.",
    "cpu": "Процессор не соответствует ARMv5 для TPP06.",
    "framebuffer": "Панель не предоставила устройство экрана /dev/fb0.",
    "touch": "Устройство сенсора /dev/input/event1 не найдено.",
    "watchdog": "Не найден системный таймер /dev/watchdog.",
    "no_geometry": "Не удалось прочитать параметры fb0 или подтвердить штатный профиль TPP06-Z-AK.",
    "geometry": "Размер экрана не соответствует 320×480.",
    "bpp": "Экран не работает в 16-битном режиме.",
    "launcher": "Не удалось прочитать /etc/init.d/S99tuya-app.",
    "link": "Один из путей запуска оказался символьной ссылкой. Нужна проверка разметки Linux.",
    "mac": "Не удалось прочитать MAC интерфейса wlan0.",
    "boot": "Ядро не сообщило идентификатор загрузки Linux.",
    "storage": "Панель не сообщила свободное место в /data.",
    "readonly": "Каталог запуска или /data недоступен для записи.",
    "dhcp": "На панели отсутствует исполняемый сценарий DHCP.",
    "wifi": "Не удалось сохранить действующий профиль wlan0. Проверьте Wi-Fi на панели.",
    "watch": "Служба ak_watchdog не обслуживает системный таймер. Запуск не изменён.",
    "identity": "Изменился MAC, текущая загрузка или сценарий запуска. Проверьте устройство заново.",
    "reboot": "Не удалось подтвердить команду перезагрузки. Проверьте состояние панели.",
    **{f"relay{i}": f"На панели нет линии реле KC_CTL{i}." for i in range(1, 4)},
}
OBSERVED = set(("kind mac boot launcher space reason mode boot_policy network_mode active_mode persistent_confirmed "
                "failure_count pending only relay program working original state pid api ota arch kernel bpp "
                "screen profile tool").split())


def script_result(status, lines, stage):
    fields = {}
    code = ""
    for line in lines:
        name, _, value = line.partition("=")
        if name == "BN_ERROR":
            code = value
        elif name in OBSERVED and re.fullmatch(r"[a-zA-Z0-9:_,.+-]{1,90}", value):
            if name in fields:
                raise PanelError("Панель прислала неоднозначный ответ. Проверьте подключение.")
            fields[name] = value
    if status or code or lines.count("BN_OK") != 1:
        reason = DIAG.get(code, "Команда не подтвердила завершение.")
        facts = {"cpu": "arch", "geometry": "screen", "bpp": "bpp", "tools": "tool"}
        value = fields.get(facts.get(code))
        suffix = " Получено " + value + "." if value else ""
        if code not in DIAG:
            suffix = f" Код Linux {status}." if status else " Ответ неполный."
        raise PanelError(f"{stage} · {reason}{suffix}")
    return fields


class Panel:
    def __init__(self, ip):
        self.ip = address(ip)
        self.serial = self.ip + ":5555"
        self.transport = None
        self.console = None
        self.stage_name = "Проверка TPP06"

    async def close(self):
        console, self.console = self.console, None
        if console:
            await console.close()

    def target(self):
        return ("-t", self.transport) if self.transport else ("-s", self.serial)

    async def adb(self, *args, timeout=15, payload=None):
        return await command("adb", "-P", "5047", *self.target(), *args, timeout=timeout, payload=payload)

    async def connect(self):
        if not shutil.which("adb"):
            raise PanelError("Сначала подключите инструменты ADB в мастере.")
        STORE.mkdir(parents=True, mode=0o700, exist_ok=True)
        client = ("adb", "-P", "5047")
        for attempt in range(2):
            await command(*client, "connect", self.serial, timeout=10)
            listing = await command(*client, "devices", "-l")
            # Check only the explicitly selected serial. Other panels may be offline or unauthorized.
            details = next((row[1:] for line in listing.splitlines()
                            if len(row := line.split()) >= 2 and row[0] == self.serial), [""])
            state = details[0]
            if state == "device":
                # Pin the terminal and all file transfers to this ADB connection, even if DHCP changes.
                self.transport = next((v.split(":")[1] for v in details[1:]
                                       if re.fullmatch(r"transport_id:[1-9][0-9]{0,18}", v)), None)
                break
            if state == "unauthorized":
                raise PanelError("Панель не разрешила этому Home Assistant подключение ADB.")
            if state == "offline" and not attempt:
                await command(*client, "disconnect", self.serial)
                continue
            raise PanelError("Нет подключения ADB к выбранной панели. Проверьте IP и доступ к порту 5555 по Wi-Fi.")
        self.console = await Console.open((*client, *self.target()), adb_env())

    async def script(self, source, timeout=20):
        if not self.console:
            raise PanelError("Консоль закрыта. Проверьте панель заново.")
        return script_result(*await self.console.run(source, timeout), self.stage_name)

    async def inspect(self):
        if not self.console:
            await self.connect()
        self.stage_name = "Проверка TPP06"
        state = await self.script((FILES / "inspect.sh").read_text())
        state["mac"] = mac(state.get("mac"))
        for key, pattern in (("mac", r"[0-9a-f:]{17}"), ("boot", r"[a-f0-9-]{36}"),
                             ("launcher", r"[a-f0-9]{32}"), ("space", r"[0-9]+")):
            if not re.fullmatch(pattern, state.get(key, "")):
                raise PanelError(DIAG["storage" if key == "space" else key])
        if state.get("kind") not in ("ours", "legacy", "stock", "unknown"):
            raise PanelError("Панель не сообщила тип запуска Linux.")
        return state

    async def readback(self, path, temp):
        local = temp / "readback"
        local.unlink(missing_ok=True)
        await self.adb("pull", path, str(local), timeout=85)
        if not local.is_file() or local.is_symlink() or not 1 <= local.stat().st_size <= MAX_ELF:
            raise PanelError("Панель вернула неверный размер файла.")
        return local.read_bytes()

    async def write_checked(self, local, path, temp):
        await self.adb("push", str(local), path, timeout=85)
        if digest(await self.readback(path, temp)) != digest(local.read_bytes()):
            raise PanelError("Данные после копирования не совпали. Запуск не переключён.")

    async def verify_files(self, record, temp):
        for path, key in ((BASE + "/program", "program"), (INIT, "service")):
            if digest(await self.readback(path, temp)) != record.get(key):
                raise FileMismatch("Содержимое панели изменилось. Нужна повторная диагностика без перезагрузки.")

    async def stage(self, state, operation, blob=None, node=None):
        hw = state["mac"]
        if operation not in actions(state):
            raise PanelError("Действие недоступно для текущего состояния панели.")
        with tempfile.TemporaryDirectory(dir=STORE) as root:
            temp = Path(root)
            if operation != "install":
                path = {"original": LEGACY, "working": BASE + "/working", "program": BASE + "/program"}[operation]
                blob = await self.readback(path, temp)
            check_elf(blob)
            if int(state["space"]) * 1024 < len(blob) * 2 + 2 * 1024**2:
                raise PanelError("Для записи и резервной копии на панели недостаточно места. Данные не удалялись.")
            src = temp / "program"
            src.write_bytes(blob)
            service = FILES / "boot.sh"
            record = dict(phase="staging", ip=self.ip, boot=state["boot"], program=digest(blob), service=digest(service.read_bytes()),
                          node=node, action=operation, at=int(time.time()))
            save(hw, record)
            self.stage_name = "Подготовка файлов"
            await self.script(guard(state) + (FILES / "prepare.sh").read_text())
            await self.write_checked(src, BASE + "/program.new", temp)
            await self.write_checked(service, STAGING, temp)
            record["phase"] = "committing"
            save(hw, record)
            self.stage_name = "Запись запуска"
            await self.script(guard(state) + (FILES / "commit.sh").read_text())
            await self.verify_files(record, temp)
            record["phase"] = "prepared"
            save(hw, record)
        return {"phase": record["phase"], "sha256": record["program"]}

    async def reboot(self, state):
        hw = state["mac"]
        record = journal(hw)
        if (record.get("phase") not in ("prepared", "committing") or record.get("boot") != state["boot"]
                or state["kind"] != "ours" or state.get("relay") == "separate"):
            raise PanelError("Повторная перезагрузка не отправлена. Проверьте запуск.")
        with tempfile.TemporaryDirectory(dir=STORE) as root:
            try:
                await self.verify_files(record, Path(root))
            except FileMismatch:
                save(hw, {**record, "phase": "changed"})
                raise
        record["phase"] = "restart_requested"
        save(hw, record)
        # A dropped ADB reply is ambiguous. Never retry a reboot automatically.
        self.stage_name = "Перезагрузка"
        await self.script(guard(state) + (FILES / "restart.sh").read_text(), timeout=12)
        return {"phase": record["phase"]}


def guard(state):
    # All interpolated values were parsed by inspect() and are strictly bounded.
    return ("set -e\n"
            f'test "$(cat /sys/class/net/wlan0/address)" = "{state["mac"]}" &&\n'
            f'test "$(cat /proc/sys/kernel/random/boot_id)" = "{state["boot"]}" &&\n'
            f'test "$(md5sum {INIT} | cut -d " " -f 1)" = "{state["launcher"]}" || '
            '{ echo BN_ERROR=identity; exit 1; }\n')


def actions(state):
    if state["kind"] == "unknown" or state.get("relay") == "separate":
        return []
    choices = [k for k in ("working", "program", "original") if state.get(k) == "yes"]
    # A running managed station uses ordinary ESPHome OTA for updates.
    if state["kind"] != "ours" or state.get("api") != "yes" or state.get("ota") != "yes":
        choices.append("install")
    return choices


def detach(token):
    entry = TICKETS.pop(token, None)
    if entry and entry.get("alarm"):
        entry["alarm"].cancel()
    return entry


async def close_session(token):
    entry = detach(token)
    if entry and entry.get("panel"):
        await entry["panel"].close()


async def expire(token):
    async with LOCK:
        await close_session(token)


def remember(actor, ip, state, panel=None, expected=None):
    now = time.monotonic()
    if len(TICKETS) >= 16:
        raise PanelError("Слишком много открытых сеансов обслуживания. Закройте лишние окна мастера.")
    lifetime = 120 if state is None else 1800
    token = secrets.token_urlsafe(24)
    alarm = asyncio.get_running_loop().call_later(lifetime, lambda: asyncio.create_task(expire(token)))
    TICKETS[token] = dict(actor=actor, until=now + lifetime, ip=ip, state=state, panel=panel,
                          expected=expected, alarm=alarm)
    return token


def ticket(token, actor):
    obj = TICKETS.get(token) if isinstance(token, str) else None
    if not obj or obj["actor"] != actor or time.monotonic() > obj["until"]:
        raise PanelError("Срок проверки истёк. Проверьте панель ещё раз.")
    return obj


async def same_device(t, reboot=False):
    if not t.get("state") or t.get("consumed"):
        raise PanelError("Сначала завершите проверку панели.")
    panel = t.get("panel") or Panel(t["ip"])
    state = await panel.inspect()
    keys = ("mac", "boot") if reboot else ("mac", "boot", "launcher")
    if any(t["state"][k] != state[k] for k in keys):
        raise PanelError("Устройство или сеанс изменился. Проверьте адрес и панель заново.")
    return panel, state


def summary(ip, state):
    record = journal(state["mac"])
    phase = record.get("phase", "")
    same_boot = record.get("boot") == state["boot"]
    if phase and not same_boot:
        phase = "booted" if state["kind"] == "ours" and phase in (
            "prepared", "committing", "restart_requested", "verified") else "unexpected"
    pending = phase in ("prepared", "committing") and state["kind"] == "ours" and state.get("relay") != "separate"
    return {**state, "ip": ip, "phase": phase, "node": record.get("node"),
            "restart": pending, "actions": [] if phase in ("prepared", "restart_requested") else actions(state)}


async def confirm_boot(panel, view):
    """Recheck a staged build after a cold start, independent of HA online status."""
    if view["phase"] != "booted" or view.get("state") not in ("ready", "no_backup") or view.get("api") != "yes":
        return
    hw = view["mac"]
    record = journal(hw)
    if record.get("phase") == "verified":
        view["verified"] = record.get("verified_boot") == view["boot"]
        return
    try:
        with tempfile.TemporaryDirectory(dir=STORE) as tmp:
            await panel.verify_files(record, Path(tmp))
    except FileMismatch:
        view["phase"] = "changed"
        save(hw, {**record, "phase": "changed"})
        return
    save(hw, {**record, "phase": "verified", "ip": panel.ip, "verified_boot": view["boot"]})
    view["verified"] = True
