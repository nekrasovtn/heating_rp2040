"""Interactive ADB terminal for the Linux TPP06. The HTTP API never accepts console commands."""
import asyncio
import re
import secrets
from contextlib import suppress


class PanelError(ValueError):
    """Only operator-facing messages. Do not copy console output into errors."""


class LoginRequired(PanelError):
    """Linux explicitly asked for a password after the login name."""
    pass


class LoginDenied(PanelError):
    pass


_PROMPT = re.compile(
    rb"(?im)(?:^|\n)[^\n]{0,160}?(?:(?P<login>\blogin:)|(?P<password>\bpassword:)|"
    rb"(?P<denied>login incorrect|authentication failed)|(?P<shell>[#$]))[ \t]*\n*\Z")
_ANSI = re.compile(rb"\x1b\[[0-?]*[ -/]*[@-~]")
_LOST = "Консоль ADB закрылась. Проверьте соединение и заново выберите панель."


class Console:
    def __init__(self, process):
        self.process = process
        self.prompt = None

    @classmethod
    async def open(cls, adb, env):
        # Force terminal semantics even with the add-on's piped stdin. No remote command argument.
        proc = await asyncio.create_subprocess_exec(*adb, "shell", "-tt", "-e", "none", env=env,
            stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
        obj = cls(proc)
        try:
            obj.prompt = await obj._prompt()
            if obj.prompt == "login":
                # This is a username prompt, not evidence that a password is set.
                await obj._write(b"root\n")
                obj.prompt = await obj._prompt()
                if obj.prompt == "password":
                    return obj
            if obj.prompt != "shell":
                raise PanelError("Панель не открыла обычную консоль или приглашение login. Проверьте доступ ADB.")
            return obj
        except BaseException:
            await obj.close()
            raise

    async def _read(self, pattern, seconds, message):
        output = bytearray()
        try:
            async with asyncio.timeout(seconds):
                while len(output) < 65536:
                    part = await self.process.stdout.read(4096)
                    if not part:
                        raise PanelError(_LOST)
                    output.extend(part)
                    clean = _ANSI.sub(b"", bytes(output).replace(b"\r", b""))
                    match = pattern.search(clean)
                    if match:
                        return match
                raise PanelError("Слишком длинный ответ консоли TPP06. Сеанс закрыт.")
        except asyncio.TimeoutError:
            raise PanelError(message) from None

    async def _prompt(self):
        match = await self._read(_PROMPT, 12, "ADB на связи, но панель не показала приглашение консоли за 12 секунд.")
        return match.lastgroup

    async def _write(self, data):
        if self.process.returncode is not None:
            raise PanelError(_LOST)
        try:
            self.process.stdin.write(data)
            await asyncio.wait_for(self.process.stdin.drain(), 5)
        except (OSError, asyncio.TimeoutError):
            raise PanelError(_LOST) from None

    async def login(self, password):
        # One owner-provided password, only on the same connection after Password:.
        if self.prompt != "password" or not isinstance(password, str) or not 1 <= len(password) <= 128 \
                or not password.isprintable():
            raise PanelError("Дождитесь запроса входа и введите пароль Linux этой панели.")
        self.prompt = None
        # The panel may have closed or timed out its login while the form was open.
        try:
            async with asyncio.timeout(0.05):
                while True:
                    tail = await self.process.stdout.read(256)
                    if not tail or tail.strip():
                        raise PanelError("Приглашение входа изменилось. Проверьте панель заново.")
        except asyncio.TimeoutError:
            pass
        await self._write(password.encode("utf-8") + b"\n")
        del password
        reply = await self._prompt()
        if reply != "shell":
            raise LoginDenied("Панель отклонила вход. Проверьте пароль Linux. Повторный вход автоматически не выполняется.")
        self.prompt = "shell"

    async def run(self, source, timeout):
        if self.prompt == "password":
            raise LoginRequired()
        if self.prompt != "shell":
            raise PanelError(_LOST)
        # Input may be echoed, split mid-line, followed by a prompt, or contain banners.
        # Markers are printed from separate words, so echo cannot stand in for execution.
        key = secrets.token_hex(12)
        delim = "END_INPUT_" + key
        # Parse the status command before reading the heredoc. This avoids
        # interactive prompts or late terminal echo in the script's output.
        data = (f"sh -s <<'{delim}'; printf '\\nDONE_%s_%s\\n' {key} \"$?\"\n"
                f"printf '\\nBEGIN_%s\\n' {key}\n"
                "export LC_ALL=C\n" + source + "\n" + delim + "\n").encode()
        if max(map(len, data.splitlines())) > 460:
            raise PanelError("Команда не помещается в строку терминала TPP06.")
        await self._write(data)
        pattern = re.compile(rb"(?ms)^BEGIN_" + key.encode() + rb"\n(.*?)^DONE_" + key.encode() + rb"_(\d{1,3})\n")
        reply = await self._read(pattern, timeout,
            "Консоль ADB не подтвердила завершение команды. Проверьте состояние панели перед повтором.")
        return int(reply[2]), reply[1].decode("utf-8", "replace").splitlines()

    async def close(self):
        proc = self.process
        if proc.returncode is not None:
            return
        with suppress(OSError):
            if self.prompt == "shell":
                proc.stdin.write(b"exit\n")
            proc.stdin.close()
        try:
            await asyncio.wait_for(proc.wait(), 2)
        except asyncio.TimeoutError:
            with suppress(ProcessLookupError):
                proc.kill()
            await proc.wait()
