"""Controlled reactivation of an already commissioned TPP06 Linux ESPHome.

This module does not install a launcher, replace partitions, write NAND or upload
an ELF. It only selects the existing ESPHome mode after checking the on-device
commit proof, then requests one reboot. No upstream TPP06 source is imported.
"""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import select
import shutil
import socket
import subprocess
import tempfile
import time
from typing import Callable

BASE = "/data/tpp06-cutter"
MAGIC = b"\x55\xaa"


class RecoveryError(RuntimeError):
    """Safe error text; authentication material is never included."""


def available(adb: str | None = None) -> bool:
    return bool(adb or shutil.which("adb"))


def _frame(command: int, payload: bytes = b"") -> bytes:
    if not 0 <= command <= 255 or len(payload) > 65535:
        raise ValueError("invalid product-test frame")
    body = MAGIC + bytes((0, command)) + len(payload).to_bytes(2, "big") + payload
    return body + bytes((sum(body) & 255,))


def _receive(connection: socket.socket) -> tuple[int, bytes]:
    data = bytearray()
    while len(data) < 7:
        chunk = connection.recv(4096)
        if not chunk:
            raise RecoveryError("Служба восстановления панели закрыла соединение")
        data.extend(chunk)
        if len(data) >= 6:
            if data[:2] != MAGIC:
                raise RecoveryError("Неизвестный ответ службы восстановления")
            expected = int.from_bytes(data[4:6], "big") + 7
            if expected > 16391:
                raise RecoveryError("Слишком большой ответ службы восстановления")
            while len(data) < expected:
                chunk = connection.recv(min(4096, expected - len(data)))
                if not chunk:
                    raise RecoveryError("Неполный ответ службы восстановления")
                data.extend(chunk)
            frame = bytes(data[:expected])
            if sum(frame[:-1]) & 255 != frame[-1]:
                raise RecoveryError("Ошибка контрольной суммы ответа панели")
            return frame[3], frame[6:-1].rstrip(b"\0")
    raise RecoveryError("Пустой ответ службы восстановления")


def read_configuration(host: str, port: int = 8090, timeout: float = 5.0) -> dict:
    """Read the panel credential over its documented local product-test protocol."""
    try:
        with socket.create_connection((host, port), timeout=timeout) as connection:
            connection.settimeout(timeout)
            connection.sendall(_frame(0, b'{"action":"enter"}'))
            if _receive(connection)[0] != 0:
                raise RecoveryError("Панель не подтвердила диагностический режим")
            connection.sendall(_frame(4))
            command, payload = _receive(connection)
            if command != 4:
                raise RecoveryError("Панель не вернула параметры восстановления")
        result = json.loads(payload.decode("utf-8"))
        if not isinstance(result, dict):
            raise ValueError("not an object")
        return result
    except RecoveryError:
        raise
    except (OSError, UnicodeError, ValueError, json.JSONDecodeError) as error:
        raise RecoveryError("Служба восстановления TPP06 недоступна на порту 8090") from error


def _password(configuration: dict) -> str:
    authkey = str(configuration.get("auzkey") or configuration.get("authkey") or "")
    if not authkey:
        raise RecoveryError("Панель не предоставила ключ восстановления")
    return hashlib.md5(authkey.encode()).hexdigest()[-8:]


def _fields(text: str) -> dict[str, str]:
    pairs = re.findall(r"^TPP06_([A-Z_]+)=([^\r\n]*)$", text, re.MULTILINE)
    if len(pairs) != len({key for key, _ in pairs}):
        raise RecoveryError("Неоднозначное состояние восстановления панели")
    return dict(pairs)


class AdbSession:
    def __init__(self, host: str, password: str, adb: str):
        self.host = host
        self.password = password
        self.adb = adb
        self.serial = f"{host}:5555"

    def _adb(self, *args: str, timeout: float = 15) -> bytes:
        try:
            result = subprocess.run(
                [self.adb, *args], stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                timeout=timeout, check=False,
            )
        except (OSError, subprocess.TimeoutExpired) as error:
            raise RecoveryError("ADB не отвечает") from error
        return result.stdout

    def connect(self) -> None:
        self._adb("connect", self.serial, timeout=12)
        lines = self._adb("devices", "-l").decode("utf-8", "replace").splitlines()
        state = next((parts[1] for line in lines if len(parts := line.split()) > 1 and parts[0] == self.serial), "")
        if state != "device":
            raise RecoveryError("Панель не доступна по ADB; проверьте питание и порт 5555")

    def shell(self, commands: str, timeout: float = 35) -> str:
        marker = f"__TPP06_{secrets.token_hex(8)}__"
        script = (
            "export LC_ALL=C\nunalias mv cp rm 2>/dev/null || true\nset -eu\n"
            + commands + f"\nprintf '\\n{marker}%s\\n' \"$?\"\nexit\n"
        ).encode()
        try:
            process = subprocess.Popen(
                [self.adb, "-s", self.serial, "shell"], stdin=subprocess.PIPE,
                stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
            )
        except OSError as error:
            raise RecoveryError("Не удалось запустить ADB shell") from error
        output = bytearray()
        deadline = time.monotonic() + timeout

        def until(pattern: bytes) -> bool:
            expression = re.compile(pattern, re.IGNORECASE)
            while time.monotonic() < deadline:
                readable, _, _ = select.select([process.stdout], [], [], max(0, deadline - time.monotonic()))
                if not readable:
                    break
                chunk = os.read(process.stdout.fileno(), 4096)
                if not chunk:
                    break
                output.extend(chunk)
                if expression.search(output):
                    return True
            return False

        try:
            if not until(rb"login:\s*$"):
                raise RecoveryError("Панель не выдала приглашение входа")
            process.stdin.write(b"root\n")
            process.stdin.flush()
            if not until(rb"password:\s*$"):
                raise RecoveryError("Панель не запросила пароль восстановления")
            process.stdin.write(self.password.encode() + b"\n")
            process.stdin.flush()
            if not until(rb"[#$]\s*$"):
                raise RecoveryError("Вход в shell восстановления отклонён")
            process.stdin.write(script)
            process.stdin.flush()
            if not until(re.escape(marker.encode()) + rb"0"):
                raise RecoveryError("Команда восстановления не подтверждена панелью")
        finally:
            if process.stdin:
                process.stdin.close()
            try:
                process.wait(timeout=2)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
            if process.stdout:
                process.stdout.close()
        match = re.search(re.escape(marker.encode()) + rb"0", output)
        if not match:
            raise RecoveryError("Панель отклонила команду восстановления")
        return bytes(output[:match.start()]).decode("utf-8", "replace").replace("\r", "")


SNAPSHOT_COMMAND = f"""echo TPP06_KERNEL=$(uname -r)
echo TPP06_ARCH=$(uname -m)
echo TPP06_MAC=$(cat /sys/class/net/wlan0/address)
echo TPP06_BOOT=$(cat /proc/sys/kernel/random/boot_id)
echo TPP06_UI=$(pidof voice_control_ak3760e || true)
echo TPP06_ESP=$(pidof esphome || true)
echo TPP06_ACTIVE=$(cat {BASE}/active_mode 2>/dev/null || true)
echo TPP06_MODE=$(cat {BASE}/mode 2>/dev/null || echo tuya)
echo TPP06_POLICY=$(cat {BASE}/boot_policy 2>/dev/null || echo one-shot)
echo TPP06_ASSOC=$(wpa_cli -iwlan0 status | grep -c '^wpa_state=COMPLETED$' || true)
echo TPP06_API=$(netstat -lnt | grep -c ':6053 ' || true)
echo TPP06_ADB=$(netstat -lnt | grep -c ':5555 ' || true)
echo TPP06_RESCUE=$(netstat -lnt | grep -c ':8090 ' || true)
for root in {BASE}/commission-*; do
    [ -f "$root/committed" ] || continue
    [ "$(cat "$root/committed")" = "$(cat "$root/trial-boot" 2>/dev/null)" ] || continue
    echo TPP06_JOB=${{root##*commission-}}
    echo TPP06_COMMITTED=$(cat "$root/committed")
    echo TPP06_CONFIRMED=$(cat {BASE}/persistent_confirmed 2>/dev/null || true)
    echo TPP06_DISARMED=$(grep -c '^committed-guard-disarmed$' "$root/guard.log" 2>/dev/null || true)
    [ ! -d "$root/expired" ] && echo TPP06_EXPIRED=no || echo TPP06_EXPIRED=yes
    echo TPP06_LAUNCHER=$(md5sum /data/etc/init.d/S99tuya-app | awk '{{print $1}}')
    echo TPP06_BOOTSCRIPT=$(md5sum "$root/boot.sh" | awk '{{print $1}}')
    echo TPP06_SUPERVISOR=$(md5sum "$root/supervisor.sh" | awk '{{print $1}}')
    echo TPP06_ESPHOME=$(md5sum {BASE}/esphome/esphome | awk '{{print $1}}')
    echo TPP06_STOCK=$(md5sum {BASE}/S99tuya-app.stock | awk '{{print $1}}')
done
"""


class Recovery:
    def __init__(
        self, host: str, expected_mac: str, journal_dir: str | Path,
        *, adb: str | None = None,
        configuration_reader: Callable[[str], dict] = read_configuration,
        session_class=AdbSession,
    ):
        if not re.fullmatch(r"[A-Za-z0-9.-]+", host):
            raise RecoveryError("Некорректный адрес панели")
        if not re.fullmatch(r"(?:[0-9a-f]{2}:){5}[0-9a-f]{2}", expected_mac.lower()):
            raise RecoveryError("Некорректный MAC панели")
        self.host = host
        self.expected_mac = expected_mac.lower()
        self.adb = adb or shutil.which("adb")
        if not self.adb:
            raise RecoveryError("В приложении отсутствует ADB; обновите «Бойлерную»")
        self.configuration_reader = configuration_reader
        self.session_class = session_class
        self.journal_dir = Path(journal_dir)
        self.journal = self.journal_dir / (hashlib.sha256(f"{host}|{self.expected_mac}".encode()).hexdigest()[:20] + ".json")

    def _load(self) -> dict:
        try:
            data = json.loads(self.journal.read_text(encoding="utf-8"))
            return data if isinstance(data, dict) else {}
        except (OSError, ValueError):
            return {}

    def _save(self, data: dict) -> None:
        self.journal_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
        temporary = None
        try:
            with tempfile.NamedTemporaryFile(dir=self.journal_dir, mode="w", encoding="utf-8", delete=False) as stream:
                temporary = Path(stream.name)
                json.dump(data, stream, ensure_ascii=False, indent=2)
                stream.write("\n")
                stream.flush()
                os.fsync(stream.fileno())
            os.chmod(temporary, 0o600)
            os.replace(temporary, self.journal)
        finally:
            if temporary is not None:
                temporary.unlink(missing_ok=True)

    def inspect(self) -> dict:
        configuration = self.configuration_reader(self.host)
        session = self.session_class(self.host, _password(configuration), self.adb)
        session.connect()
        state = _fields(session.shell(SNAPSHOT_COMMAND))
        if state.get("MAC", "").lower() != self.expected_mac:
            raise RecoveryError("MAC панели не совпадает с сохранённым устройством; операция остановлена")
        return state

    @staticmethod
    def _running(state: dict) -> bool:
        return (
            state.get("ESP", "").isdigit() and not state.get("UI")
            and state.get("MODE") == "esphome" and state.get("ACTIVE") == "esphome-healthy"
            and state.get("POLICY") == "persistent" and state.get("API") == "1"
            and all(state.get(key) == "1" for key in ("ASSOC", "ADB", "RESCUE"))
        )

    @staticmethod
    def _guard_reason(state: dict) -> str:
        checks = (
            (state.get("KERNEL") == "4.4.192V2.4" and state.get("ARCH") == "armv5tejl", "Неизвестная версия Linux или архитектура"),
            (state.get("UI", "").isdigit() and not state.get("ESP"), "ESPHome или заводской интерфейс находится в неожиданном состоянии"),
            (state.get("MODE") == "tuya" and state.get("POLICY") == "persistent", "Панель не ожидает восстановление из режима Tuya"),
            (state.get("API") == "0", "Порт ESPHome уже занят"),
            (all(state.get(key) == "1" for key in ("ASSOC", "ADB", "RESCUE")), "Wi-Fi, ADB или служба восстановления недоступны"),
            (bool(re.fullmatch(r"[0-9a-f]{16}", state.get("JOB", ""))), "Не найден единственный подтверждённый комплект восстановления"),
            (bool(re.fullmatch(r"[0-9a-f-]{36}", state.get("COMMITTED", ""))), "Отсутствует подтверждение пробного запуска"),
            (state.get("CONFIRMED") == "yes" and state.get("DISARMED") == "1" and state.get("EXPIRED") == "no", "Локальный guard не подтверждён"),
            (state.get("LAUNCHER") == state.get("BOOTSCRIPT") and bool(re.fullmatch(r"[0-9a-f]{32}", state.get("LAUNCHER", ""))), "Установленный launcher изменён"),
            (all(re.fullmatch(r"[0-9a-f]{32}", state.get(key, "")) for key in ("SUPERVISOR", "ESPHOME", "STOCK")), "Файлы ESPHome, supervisor или резервного запуска повреждены"),
        )
        return next((message for condition, message in checks if not condition), "")

    def status(self) -> dict:
        state = self.inspect()
        record = self._load()
        result = {
            "host": self.host, "mode": state.get("MODE"), "active": state.get("ACTIVE"),
            "running": self._running(state), "recoverable": False, "phase": record.get("phase", "idle"),
        }
        if result["running"]:
            result.update(recoverable=False, phase="restored-persistent")
            if record.get("phase") in {"reboot-intent", "reboot-requested"}:
                record.update(phase="restored-persistent", after={key: state.get(key) for key in ("MODE", "ACTIVE", "API")})
                self._save(record)
            return result
        reason = self._guard_reason(state)
        result["recoverable"] = not reason
        if reason:
            result["reason"] = reason
        elif record.get("phase") == "reboot-requested" and state.get("BOOT") == record.get("before", {}).get("BOOT"):
            result["reason"] = "Перезагрузка уже запрошена; повторно она не отправляется"
        return result

    def restore(self) -> dict:
        status = self.status()
        if status["running"]:
            return status
        if not status["recoverable"]:
            raise RecoveryError(status.get("reason") or "Панель не готова к безопасному восстановлению")
        record = self._load()
        if record.get("phase") in {"reboot-intent", "reboot-requested"}:
            raise RecoveryError("Перезагрузка уже была запрошена; повторная отправка запрещена")
        state = self.inspect()
        reason = self._guard_reason(state)
        if reason:
            raise RecoveryError(reason)
        record = {
            "format": 1, "host": self.host, "mac": self.expected_mac, "phase": "checked",
            "job": state["JOB"], "before": state,
            "files": {key: state[key] for key in ("LAUNCHER", "SUPERVISOR", "ESPHOME", "STOCK")},
        }
        self._save(record)
        session = self.session_class(self.host, _password(self.configuration_reader(self.host)), self.adb)
        session.connect()
        record["phase"] = "reboot-intent"
        self._save(record)
        session.shell(f"""printf 'esphome\\n' > {BASE}/mode.next
mv {BASE}/mode.next {BASE}/mode
printf '0\\n' > {BASE}/failure_count
rm -f {BASE}/boot_pending
sync
test "$(cat {BASE}/mode)" = esphome
nohup sh -c 'sleep 3; /sbin/reboot' >/tmp/tpp06-boilernaya-recovery.log 2>&1 </dev/null &
echo TPP06_REBOOT=requested
""")
        record["phase"] = "reboot-requested"
        self._save(record)
        return {**status, "recoverable": False, "phase": "reboot-requested"}
