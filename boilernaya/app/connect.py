"""Клиент «Бойлерная Connect» внутри приложения Home Assistant.

Секреты хранятся только в /data/connect.json (0600), не попадают в settings.json,
веб-состояние или журнал. Туннель — один reverse TCP forward в HA, без VPN/SOCKS.
"""
from __future__ import annotations

import asyncio
import base64
import binascii
import gzip
import hashlib
import hmac
import ipaddress
import json
import logging
import os
import platform
import random
import re
import secrets
import shutil
import stat
import tempfile
import time
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlsplit, urlunsplit

import aiohttp

LOG = logging.getLogger("boilernaya.connect")
BEGIN = "# BEGIN BOILERNAYA CONNECT"
END = "# END BOILERNAYA CONNECT"
DEFAULT_SERVER = "https://boilernaia.duckdns.org"
CHISEL_VERSION = "1.13.1"
CODE_RE = re.compile(r"^[A-Za-z0-9_-]{40,128}$")
REMOTE_RE = re.compile(r"^R:127\.0\.0\.1:(\d+):homeassistant:80$")
HA_TARGET = os.environ.get("BOILERNAYA_HA_TARGET", "homeassistant")
HA_PORT = os.environ.get("BOILERNAYA_HA_PORT", "80")


class ConnectError(ValueError):
    def __init__(self, message: str, status: int = 400) -> None:
        super().__init__(message)
        self.status = status


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def iso(value: datetime) -> str:
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def parse_time(value) -> datetime | None:
    if not isinstance(value, str):
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return parsed.replace(tzinfo=timezone.utc) if parsed.tzinfo is None else parsed.astimezone(timezone.utc)
    except ValueError:
        return None


def normalize_server(value: str) -> str:
    try:
        parsed = urlsplit(str(value or "").strip())
        if parsed.scheme.lower() != "https" or not parsed.hostname or parsed.username or parsed.password:
            raise ValueError
        if parsed.path not in ("", "/") or parsed.query or parsed.fragment:
            raise ValueError
        host = parsed.hostname.lower().rstrip(".")
        if len(host) > 253 or any(character.isspace() for character in host):
            raise ValueError
        port = parsed.port
    except (ValueError, TypeError) as exc:
        raise ConnectError("Адрес сервера должен быть HTTPS без пути, например https://boilernaia.duckdns.org") from exc
    netloc = f"[{host}]" if ":" in host else host
    if port and port != 443:
        netloc += f":{port}"
    return urlunsplit(("https", netloc, "", "", ""))


def parse_activation(value: str, default_server: str = DEFAULT_SERVER) -> tuple[str, str]:
    """Принимает чистый код, HTTPS-ссылку QR или boilernaya://connect deep link."""
    raw = str(value or "").strip()
    if CODE_RE.fullmatch(raw):
        return normalize_server(default_server), raw
    if len(raw) > 4096:
        raise ConnectError("Слишком длинная активационная ссылка")
    try:
        parsed = urlsplit(raw)
        query = parse_qs(parsed.query, strict_parsing=False)
        codes = query.get("activation", []) + query.get("code", [])
        code = codes[0] if len(codes) == 1 else ""
        if not CODE_RE.fullmatch(code):
            raise ValueError
        if parsed.scheme.lower() == "https":
            server = normalize_server(urlunsplit(("https", parsed.netloc, "", "", "")))
        elif parsed.scheme.lower() == "boilernaya" and parsed.netloc.lower() == "connect":
            servers = query.get("server", [])
            if len(servers) != 1:
                raise ValueError
            server = normalize_server(servers[0])
        else:
            raise ValueError
        return server, code
    except (ValueError, TypeError) as exc:
        raise ConnectError("Вставьте код из QR или ссылку вида https://…/connect/activate?code=…") from exc


def _marked_blocks(lines: list[str]) -> list[tuple[int, int]]:
    blocks, start = [], None
    for index, line in enumerate(lines):
        marker = line.strip()
        if marker == BEGIN:
            if start is not None:
                raise ConnectError("Повреждён маркированный блок Connect в configuration.yaml")
            start = index
        elif marker == END:
            if start is None:
                raise ConnectError("Повреждён маркированный блок Connect в configuration.yaml")
            blocks.append((start, index))
            start = None
    if start is not None:
        raise ConnectError("Повреждён маркированный блок Connect в configuration.yaml")
    return blocks


def remove_proxy_configuration(text: str) -> str:
    lines = text.splitlines(keepends=True)
    for first, last in reversed(_marked_blocks(lines)):
        del lines[first:last + 1]
    return "".join(lines)


def _http_bounds(lines: list[str]) -> tuple[int, int, int] | None:
    matches = [i for i, line in enumerate(lines) if re.match(r"^http:\s*(?:#.*)?(?:\r?\n)?$", line)]
    other = [i for i, line in enumerate(lines) if re.match(r"^http:\s*", line)]
    if len(other) != len(matches) or len(matches) > 1:
        raise ConnectError("Connect не может автоматически изменить нестандартный или повторный блок http: в configuration.yaml")
    if not matches:
        return None
    first = matches[0]
    last = len(lines)
    for index in range(first + 1, len(lines)):
        if lines[index].strip() and not lines[index].lstrip().startswith("#") and not lines[index][0].isspace():
            last = index
            break
    children = [re.match(r"^(\s+)[A-Za-z_][\w-]*:", line) for line in lines[first + 1:last]]
    indent = len(next((match.group(1) for match in children if match), "  "))
    return first, last, indent


def _direct_key(lines: list[str], first: int, last: int, indent: int, key: str) -> int | None:
    pattern = re.compile(rf"^ {{{indent}}}{re.escape(key)}:")
    matches = [index for index in range(first + 1, last) if pattern.match(lines[index])]
    if len(matches) > 1:
        raise ConnectError(f"Повторный параметр http.{key} в configuration.yaml; исправьте его вручную")
    return matches[0] if matches else None


def update_proxy_configuration(text: str) -> tuple[str, bool]:
    """Добавляет только loopback proxy, не переписывая остальной YAML Home Assistant."""
    clean = remove_proxy_configuration(text)
    lines = clean.splitlines(keepends=True)
    newline = "\r\n" if "\r\n" in clean else "\n"
    bounds = _http_bounds(lines)
    if bounds is None:
        block = f"{BEGIN}{newline}http:{newline}  use_x_forwarded_for: true{newline}  trusted_proxies:{newline}    - 127.0.0.1{newline}{END}{newline}"
        return clean + (newline if clean and not clean.endswith(("\n", "\r")) else "") + block, True

    first, last, indent = bounds
    use_index = _direct_key(lines, first, last, indent, "use_x_forwarded_for")
    proxy_index = _direct_key(lines, first, last, indent, "trusted_proxies")
    if use_index is not None:
        value = lines[use_index].split(":", 1)[1].split("#", 1)[0].strip().lower()
        if value != "true":
            raise ConnectError("В configuration.yaml http.use_x_forwarded_for должен быть true; измените его перед активацией")

    insertion = None
    additions: list[str] = []
    if proxy_index is None:
        additions += [" " * indent + "trusted_proxies:" + newline, " " * (indent + 2) + "- 127.0.0.1" + newline]
    else:
        value = lines[proxy_index].split(":", 1)[1].split("#", 1)[0].strip()
        if value:
            try:
                values = [item.strip().strip("'\"") for item in value.removeprefix("[").removesuffix("]").split(",") if item.strip()]
                addresses = [ipaddress.ip_address(item) for item in values]
            except ValueError as exc:
                raise ConnectError("Поддерживается только обычный список http.trusted_proxies; добавьте 127.0.0.1 вручную") from exc
            if ipaddress.ip_address("127.0.0.1") not in addresses:
                raise ConnectError("Добавьте 127.0.0.1 в http.trusted_proxies перед активацией Connect")
        else:
            next_key = last
            list_indent = indent + 2
            found = False
            item_pattern = re.compile(r"^\s*-\s*(['\"]?)([0-9a-fA-F:.]+)\1\s*(?:#.*)?(?:\r?\n)?$")
            for index in range(proxy_index + 1, last):
                if re.match(rf"^ {{{indent}}}[A-Za-z_][\w-]*:", lines[index]):
                    next_key = index
                    break
                item = item_pattern.match(lines[index])
                if item:
                    list_indent = len(lines[index]) - len(lines[index].lstrip())
                    try:
                        found = found or ipaddress.ip_address(item.group(2)) == ipaddress.ip_address("127.0.0.1")
                    except ValueError:
                        pass
            if not found:
                insertion = next_key
                lines[insertion:insertion] = [
                    " " * list_indent + BEGIN + newline,
                    " " * list_indent + "- 127.0.0.1" + newline,
                    " " * list_indent + END + newline,
                ]
                last += 3
    if use_index is None:
        additions.insert(0, " " * indent + "use_x_forwarded_for: true" + newline)
    if additions:
        # Если loopback уже был добавлен выше, новый блок вставляется перед следующим top-level ключом.
        insertion = last if insertion is None else insertion + 3
        block = [" " * indent + BEGIN + newline, *additions, " " * indent + END + newline]
        lines[insertion:insertion] = block
    result = "".join(lines)
    return result, result != text


def _clean_http_config(config: dict) -> dict:
    if not isinstance(config, dict):
        raise ConnectError("Home Assistant вернул неверные настройки HTTP", 502)
    return {key: value for key, value in config.items() if key not in {"created_at", "error", "error_message"}}


def _connect_proxy_config(stable: dict, previously_managed: bool = False) -> tuple[dict, bool, bool]:
    """Добавляет только loopback, сохраняя полную UI-конфигурацию HTTP."""
    desired = dict(stable)
    proxies = list(stable.get("trusted_proxies") or [])
    try:
        covered = any(ipaddress.ip_address("127.0.0.1") in ipaddress.ip_network(item) for item in proxies)
    except ValueError as exc:
        raise ConnectError("Home Assistant вернул неверный список доверенных прокси", 502) from exc
    added = previously_managed or not covered
    enabled_forwarded = previously_managed or stable.get("use_x_forwarded_for") is not True
    if not covered:
        proxies.append("127.0.0.1/32")
    desired["trusted_proxies"] = proxies
    desired["use_x_forwarded_for"] = True
    return desired, added, enabled_forwarded


def _without_connect_proxy(stable: dict, added: bool, enabled_forwarded: bool) -> dict:
    desired = dict(stable)
    proxies = list(stable.get("trusted_proxies") or [])
    if added:
        try:
            proxies = [item for item in proxies if ipaddress.ip_network(item) != ipaddress.ip_network("127.0.0.1/32")]
        except ValueError as exc:
            raise ConnectError("Home Assistant вернул неверный список доверенных прокси", 502) from exc
    desired["trusted_proxies"] = proxies
    if enabled_forwarded and not proxies:
        desired["use_x_forwarded_for"] = False
    return desired


def _validate_tunnel(tunnel: dict, home_id: str, access_token: str, origin: str) -> dict:
    if not isinstance(tunnel, dict):
        raise ConnectError("Сервер не вернул параметры туннеля")
    url = str(tunnel.get("url", ""))
    expected_url = origin.replace("https://", "wss://", 1) + "/_tunnel"
    fingerprint = str(tunnel.get("fingerprint", ""))
    remote = str(tunnel.get("remote", ""))
    match = REMOTE_RE.fullmatch(remote)
    try:
        key = base64.b64decode(fingerprint, validate=True)
    except (ValueError, binascii.Error) as exc:
        raise ConnectError("Сервер вернул неверный fingerprint туннеля") from exc
    if url != expected_url or len(key) != 32 or not match or not 10001 <= int(match.group(1)) <= 65000:
        raise ConnectError("Сервер вернул небезопасные параметры туннеля")
    secret = access_token.split(".", 1)[1]
    if tunnel.get("auth") not in (None, f"{home_id}:{secret}"):
        raise ConnectError("Параметры авторизации туннеля не совпадают с домом")
    return {"url": url, "fingerprint": fingerprint, "remote": remote, "auth": f"{home_id}:{secret}"}


def verify_lease(token: str, public_key: str, home_id: str, minimum_version: int = 1, now: datetime | None = None) -> dict:
    """Проверяет и подпись, и канонический payload; не доверяет отдельному JSON ответа."""
    from cryptography.exceptions import InvalidSignature
    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
    try:
        packed_part, signature_part = token.split(".")
        if len(packed_part) > 16384:
            raise ValueError
        decode = lambda value: base64.b64decode(value + "=" * (-len(value) % 4), altchars=b"-_", validate=True)
        packed, signature, key = decode(packed_part), decode(signature_part), base64.b64decode(public_key, validate=True)
        if len(signature) != 64 or len(key) != 32:
            raise ValueError
        payload = json.loads(packed.decode("utf-8"))
        if not isinstance(payload, dict):
            raise ValueError
        Ed25519PublicKey.from_public_bytes(key).verify(signature, packed)
        issued, expires = payload["issued_at"], payload["expires_at"]
        version = payload["config_version"]
        if type(issued) is not int or type(expires) is not int or type(version) is not int:
            raise ValueError
        current = int((now or utcnow()).timestamp())
        if payload["home_id"] != str(uuid.UUID(home_id)) or payload.get("plan") not in {"trial", "standard"}:
            raise ValueError
        uuid.UUID(payload["lease_id"])
        if issued > current + 300 or expires <= current or not 0 < expires - issued <= 31 * 3600 or version < minimum_version:
            raise ValueError
        return payload
    except (ValueError, KeyError, TypeError, UnicodeDecodeError, binascii.Error, json.JSONDecodeError, InvalidSignature) as exc:
        raise ConnectError("Сервер вернул недействительную или просроченную подпись подписки") from exc


class ConnectManager:
    def __init__(self, ha, secret_path: str = "/data/connect.json", configuration_path: str = "/homeassistant/configuration.yaml") -> None:
        self.ha = ha
        self.secret_path = Path(secret_path)
        self.configuration_path = Path(configuration_path)
        self._runtime_error = ""
        self._state = self._load()
        self._process: asyncio.subprocess.Process | None = None
        self._notice_lock = asyncio.Lock()
        self._notice_task: asyncio.Task | None = None
        self._lease_task: asyncio.Task | None = None
        self._tunnel_task: asyncio.Task | None = None
        self._migration_task: asyncio.Task | None = None
        self._http_confirmation_task: asyncio.Task | None = None
        self._lock = asyncio.Lock()
        self._stopping = False
        self._revoke_task = None

    def _load(self) -> dict:
        try:
            data = json.loads(self.secret_path.read_text(encoding="utf-8"))
            if not isinstance(data, dict):
                raise ValueError
            if data.get("enabled") is False:
                data["origin"] = normalize_server(data["origin"])
                return data
            home_id = str(uuid.UUID(data["home_id"]))
            token = data["access_token"]
            origin = normalize_server(data["origin"])
            if data.get("enabled") is not True or not isinstance(token, str) or not token.startswith(home_id + ".") or len(token.split(".", 1)[1]) < 40:
                raise ValueError
            data["home_id"], data["origin"] = home_id, origin
            data["tunnel"] = _validate_tunnel(data["tunnel"], home_id, token, origin)
            try:
                data["lease_payload"] = verify_lease(data["lease"], data["lease_public_key"], home_id,
                                                     int(data.get("config_version", 1)))
            except ConnectError:
                # A stale lease must never start a tunnel, but its owner can renew.
                data["lease_payload"] = {}
                if not data.get("retry_count") and not data.get("access_blocked"):
                    data["next_lease_at"] = iso(utcnow())
            return data
        except FileNotFoundError:
            return {"enabled": False, "origin": DEFAULT_SERVER}
        except (OSError, ValueError, KeyError, TypeError, json.JSONDecodeError, ConnectError) as exc:
            LOG.error("Локальная конфигурация Connect повреждена; туннель не запущен: %s", type(exc).__name__)
            self._runtime_error = "Локальная конфигурация Connect повреждена. Отключите её и активируйте заново."
            return {"enabled": False, "origin": DEFAULT_SERVER, "cleanup_required": True}

    def _save(self) -> None:
        self.secret_path.parent.mkdir(parents=True, exist_ok=True)
        fd, temporary = tempfile.mkstemp(prefix=".connect-", dir=self.secret_path.parent)
        try:
            os.fchmod(fd, 0o600)
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                json.dump(self._state, handle, ensure_ascii=False, indent=2)
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(temporary, self.secret_path)
            os.chmod(self.secret_path, 0o600)
        finally:
            Path(temporary).unlink(missing_ok=True)

    def _chisel_path(self) -> str | None:
        system = shutil.which("chisel")
        if system:
            return system
        if os.access("/usr/local/bin/chisel", os.X_OK):
            return "/usr/local/bin/chisel"
        local = self.secret_path.parent / "bin" / "chisel"
        try:
            if local.is_file() and os.access(local, os.X_OK) and (local.parent / "chisel-version").read_text().strip() == CHISEL_VERSION:
                return str(local)
        except OSError:
            pass
        return None

    async def _download(self, url: str, maximum: int) -> bytes:
        if not self.ha.session:
            raise ConnectError("Соединение для загрузки Chisel ещё не готово", 503)
        try:
            async with self.ha.session.get(url, timeout=aiohttp.ClientTimeout(total=120)) as response:
                if response.status != 200:
                    raise ConnectError(f"Не удалось загрузить Chisel (HTTP {response.status})", 503)
                parts = []
                size = 0
                while chunk := await response.content.read(65536):
                    size += len(chunk)
                    if size > maximum:
                        raise ConnectError("Загруженный файл Chisel слишком большой", 502)
                    parts.append(chunk)
                return b"".join(parts)
        except ConnectError:
            raise
        except (aiohttp.ClientError, asyncio.TimeoutError) as exc:
            raise ConnectError("Не удалось загрузить Chisel. Проверьте доступ к GitHub", 503) from exc

    async def _ensure_chisel(self) -> str:
        existing = self._chisel_path()
        if existing:
            return existing
        architectures = {"x86_64": "amd64", "amd64": "amd64", "aarch64": "arm64", "arm64": "arm64", "armv7l": "armv7"}
        architecture = architectures.get(platform.machine().lower())
        if not architecture:
            raise ConnectError(f"Chisel не поддерживает архитектуру {platform.machine()}", 503)
        archive_name = f"chisel_{CHISEL_VERSION}_linux_{architecture}.gz"
        base = f"https://github.com/jpillora/chisel/releases/download/v{CHISEL_VERSION}"
        checksums, archive = await self._download(f"{base}/chisel_{CHISEL_VERSION}_checksums.txt", 131072), None
        match = re.search(rf"(?m)^([0-9a-fA-F]{{64}})\s+\*?{re.escape(archive_name)}$", checksums.decode("ascii", errors="ignore"))
        if not match:
            raise ConnectError("Официальная контрольная сумма Chisel не найдена", 502)
        archive = await self._download(f"{base}/{archive_name}", 20 * 1024 * 1024)
        if not hmac.compare_digest(hashlib.sha256(archive).hexdigest(), match.group(1).lower()):
            raise ConnectError("Контрольная сумма Chisel не совпала; файл не установлен", 502)
        binary = gzip.decompress(archive)
        if not 1024 < len(binary) <= 100 * 1024 * 1024 or not binary.startswith(b"\x7fELF"):
            raise ConnectError("Загруженный Chisel имеет неверный формат", 502)
        folder = self.secret_path.parent / "bin"
        folder.mkdir(parents=True, exist_ok=True)
        fd, temporary = tempfile.mkstemp(prefix=".chisel-", dir=folder)
        try:
            if hasattr(os, "fchmod"):
                os.fchmod(fd, 0o755)
            else:
                os.chmod(temporary, 0o755)
            with os.fdopen(fd, "wb") as handle:
                handle.write(binary)
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(temporary, folder / "chisel")
            (folder / "chisel-version").write_text(CHISEL_VERSION + "\n", encoding="ascii")
        finally:
            Path(temporary).unlink(missing_ok=True)
        LOG.info("Chisel %s для %s установлен после проверки SHA-256", CHISEL_VERSION, architecture)
        return str(folder / "chisel")

    def status(self) -> dict:
        state = self._state
        enabled = state.get("enabled") is True
        payload = state.get("lease_payload") or {}
        until = parse_time(state.get("subscription_until"))
        return {
            "enabled": enabled,
            "notices": state.get("notices", {}) if enabled else {},
            "withdraw_ads": bool(state.get("withdraw_ads")),
            "revocation_pending": bool(state.get("pending_revoke")),
            "lifetime": bool(enabled and state.get("lifetime")),
            "home_id": state.get("home_id") if enabled else None,
            "plan": state.get("plan") if enabled else None,
            "subscription_until": state.get("subscription_until") if enabled else None,
            "subscription_active": bool(until and until > utcnow() and not state.get("access_blocked")) if enabled else False,
            "server": state.get("origin", DEFAULT_SERVER),
            "external_url": state.get("external_url") if enabled else None,
            "tunnel_running": bool(enabled and self._process and self._process.returncode is None),
            "last_lease_at": state.get("last_lease_at") if enabled else None,
            "next_lease_at": state.get("next_lease_at") if enabled else None,
            "lease_expires_at": iso(datetime.fromtimestamp(payload["expires_at"], timezone.utc)) if enabled and isinstance(payload.get("expires_at"), int) else None,
            "restart_required": bool(enabled and state.get("restart_required")),
            "http_confirmation_required": bool(enabled and state.get("http_confirmation_required")),
            "last_error": self._runtime_error or (state.get("last_error") if enabled else ""),
            "cleanup_required": bool(state.get("cleanup_required")),
            "chisel_available": bool(self._chisel_path()),
        }

    async def start(self) -> None:
        self._stopping = False
        if self._state.get("enabled"):
            self._start_runtime()
            # Older versions set the global URL. Only undo our own write.
            if "previous_external_url" in self._state:
                self._migration_task = asyncio.create_task(self._restore_external())
            if self._state.get("http_confirmation_required") and self._state.get("http_desired"):
                self._schedule_http_confirmation(self._state["http_desired"])

        elif self._state.get("pending_revoke"):
            self._schedule_revoke()

    async def _restore_external(self):
        async with self._lock:
            if "previous_external_url" not in self._state:
                return
            try:
                config = await self.ha.rest("GET", "/config") or {}
                if "external_url" not in config:
                    return
                if config["external_url"] == self._state["origin"]:
                    await self.ha.call({"type": "config/core/update",
                                        "external_url": self._state["previous_external_url"]})
                del self._state["previous_external_url"]
                self._save()
            except Exception:
                LOG.warning("Не удалось восстановить прежний внешний адрес HA")

    def _schedule_revoke(self):
        if not self._revoke_task or self._revoke_task.done():
            self._revoke_task = asyncio.create_task(self._retry_revoke())

    async def _revoke(self):
        state = self._state
        try:
            result = await self._request(state["origin"], "/connect/api/v1/homes/disconnect",
                                         token=state["pending_revoke"], timeout=10)
            if result.get("status") != "revoked":
                raise ConnectError("Сервер не подтвердил отключение")
        except ConnectError as exc:
            self._runtime_error = ("Сервер не подтвердил отзыв. Проверьте дом в админке Connect."
                                   if exc.status == 401 else
                                   "Туннель остановлен. Повторим отзыв, когда сервер станет доступен.")
            return False
        self.secret_path.unlink(missing_ok=True)
        self._state = {"enabled": False, "origin": state["origin"]}
        self._runtime_error = ""
        return True

    async def _retry_revoke(self):
        delay = 15
        while not self._stopping:
            async with self._lock:
                if not self._state.get("pending_revoke") or await self._revoke():
                    return
            await asyncio.sleep(delay * random.uniform(.8, 1.2))
            delay = min(delay * 2, 3600)

    async def _notices_loop(self) -> None:
        await asyncio.sleep(random.randint(4, 15))
        while self._state.get("enabled") and not self._stopping:
            try:
                await self.sync_notices()
            except Exception as exc:
                # A failed notification must not interrupt tunnel or lease renewal.
                LOG.debug("Проверка уведомлений Connect: %s", type(exc).__name__)
            await asyncio.sleep(random.randint(240, 300))

    async def _check_author(self, user_id: str, owner: bool = False) -> str:
        # Only the Supervisor's Ingress user header is trusted. Never accept an ID in form data.
        if not user_id:
            raise ConnectError("Откройте «Бойлерную» из бокового меню Home Assistant.", 403)
        if owner:
            try:
                users = await self.ha.call({"type": "config/auth/list"}, timeout=10)
            except Exception as exc:
                raise ConnectError("Не удалось проверить владельца Home Assistant.", 503) from exc
            if not any(u.get("id") == user_id and u.get("is_owner") and u.get("is_active") for u in users):
                raise ConnectError("Настройку акций меняет владелец Home Assistant.", 403)
        return user_id

    async def _mail_account(self, user_id: str):
        user_id = await self._check_author(user_id)
        state = self._state
        if not state.get("enabled"):
            raise ConnectError("Сначала подключите Connect.")
        key = hmac.new(state["access_token"].encode(), ("support:" + user_id).encode(), hashlib.sha256).hexdigest()
        return state, key

    async def register_phone(self, user_id: str, installation: str) -> dict:
        state, key = await self._mail_account(user_id)
        if not isinstance(installation, str) or not re.fullmatch("[0-9a-f]{32}", installation):
            raise ConnectError("Неверный идентификатор приложения.")
        try:
            result = await self._request(state["origin"], "/connect/api/v1/homes/mobile",
                                         {"author_key": key, "installation": installation}, state["access_token"])
        except ConnectError as exc:
            if exc.status != 404 or self._state is not state or not state.get("enabled"):
                raise
            # 0.4.0 supports the HA inbox but lacks the two device routes.
            if not (await self.sync_notices()).get("notices", {}).get("enabled"):
                raise ConnectError("Уведомления Connect пока недоступны.", 409) from exc
            return {"via": "ha"}
        if self._state is not state or not state.get("enabled") or not result.get("token"):
            raise ConnectError("Обновите Connect и повторите подключение.")
        return {"server": state["origin"], "token": result["token"], "until": result["until"]}

    async def support(self, user_id: str, kind=None, text="") -> dict:
        state, key = await self._mail_account(user_id)
        body = {"author_key": key}
        if kind is not None:
            if kind not in ("question", "idea") or not isinstance(text, str) or not 1 <= len(text.strip()) <= 1200:
                raise ConnectError("Введите от 1 до 1200 символов.")
            body.update(kind=kind, text=text.strip())
        return await self._request(state["origin"], "/connect/api/v1/homes/support", body, state["access_token"])

    async def sync_notices(self, consent=None, user_id="", sender="", *, claim=None, accept=None) -> dict:
        if claim is not None:
            await self._check_author(user_id, owner=True)
        if accept is not None and (not accept or consent is not True):
            raise ConnectError("Проверьте выбор уведомлений.")
        if consent is not None:
            if type(consent) is not bool:
                raise ConnectError("Проверьте выбор уведомлений.")
            await self._check_author(user_id, owner=True)
        async with self._notice_lock:
            state = self._state
            if not state.get("enabled"):
                raise ConnectError("Сначала подключите Connect.")
            if consent is False:
                # Block ads locally even before the server acknowledges the withdrawal.
                state["withdraw_ads"] = True
                self._save()
            previous = state.get("notices", {})
            if consent is True and (state.get("withdraw_ads") or not sender or sender != previous.get("sender")
                                    or previous.get("version") != 1):
                raise ConnectError("Обновите условия подписки на акции.")
            ack = state.get("notice_ack", [])
            payload = {"ack": ack}
            if claim is not None:
                if not claim or previous.get("prompt_id") != claim or state.get("withdraw_ads"):
                    raise ConnectError("Запрос уже закрыт.", 409)
                payload["claim_prompt"] = claim
            if accept is not None:
                payload["accept_prompt"] = accept
            if state.get("withdraw_ads"):
                payload["consent"] = False
            elif consent is True:
                payload.update(consent=True, sender=sender, version=1)
            path = "/connect/api/v1/homes/notices"
            data = await self._request(state["origin"], path, payload, state["access_token"], timeout=12)
            if state is not self._state:
                raise ConnectError("Подключение Connect изменилось.")
            if not data.get("enabled"):
                if previous:
                    state.pop("notices", None)
                    self._save()
                if consent is not None:
                    raise ConnectError("Сервер пока не подключил уведомления.", 409)
                return self.status()
            prefs = {k: data.get(k) for k in ("enabled", "allowed", "sender", "limit", "wording", "version", "prompt_id")}
            dirty = previous != prefs or bool(ack) or bool(state.get("withdraw_ads"))
            state["notices"] = prefs
            if not prefs["allowed"]:
                state.pop("withdraw_ads", None)
            state["notice_ack"] = []
            if dirty:
                self._save()
            for item in data.get("messages", [])[:10]:
                if self._state is not state:
                    break
                promo = item.get("kind") == "promo"
                if promo and (not prefs["allowed"] or state.get("withdraw_ads") or item.get("sender") != prefs["sender"]):
                    continue
                if item.get("kind") not in ("important", "promo"):
                    continue
                message_id = str(uuid.UUID(item["id"]))
                # HA renders Markdown. Disallow embedded markup, remote images and templates.
                def plain(value):
                    return re.sub(r"[<>\[\]{}`\\]", "", str(value)).strip()
                title = ("Реклама" if promo else "Connect") + " · " + plain(item["title"])[:80]
                text = plain(item["body"])[:800]
                if promo:
                    text += "\n\nРекламодатель — " + plain(item["sender"])[:100]
                    text += "\nОтписаться можно в «Бойлерная → Подписка»."
                try:
                    await self.ha.call({"type": "call_service", "domain": "persistent_notification",
                        "service": "create", "service_data": {"notification_id": "boilernaya_connect_" + message_id,
                        "title": title, "message": text}}, timeout=10)
                except Exception:
                    continue
                if self._state is state:
                    state["notice_ack"].append(message_id)
                    self._save()
            # A lost response leaves the IDs on disk. Send them again before asking for new messages.
            if state["notice_ack"] and self._state is state:
                await self._request(state["origin"], path, {"ack": state["notice_ack"]}, state["access_token"], timeout=10)
                if self._state is state:
                    state["notice_ack"] = []
                    self._save()
            return self.status()

    def _start_runtime(self) -> None:
        if not self._notice_task or self._notice_task.done():
            self._notice_task = asyncio.create_task(self._notices_loop(), name="boilernaya-connect-notices")
        if not self._lease_task or self._lease_task.done():
            self._lease_task = asyncio.create_task(self._lease_loop(), name="boilernaya-connect-lease")
        if not self._tunnel_task or self._tunnel_task.done():
            self._tunnel_task = asyncio.create_task(self._tunnel_loop(), name="boilernaya-connect-tunnel")

    async def _stop_runtime(self) -> None:
        current = asyncio.current_task()
        tasks = [task for task in (self._lease_task, self._tunnel_task, self._notice_task) if task and task is not current]
        for task in tasks:
            task.cancel()
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
        self._lease_task = self._tunnel_task = self._notice_task = None
        await self._stop_process()

    async def stop(self) -> None:
        self._stopping = True
        tasks = [task for task in (self._migration_task, self._http_confirmation_task, self._revoke_task) if task]
        for task in tasks:
            task.cancel()
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
        self._migration_task = self._http_confirmation_task = None
        await self._stop_runtime()

    async def _stop_process(self) -> None:
        process = self._process
        if not process:
            return
        self._process = None
        if process.returncode is None:
            process.terminate()
            try:
                await asyncio.wait_for(process.wait(), timeout=5)
            except asyncio.TimeoutError:
                process.kill()
                await process.wait()

    async def _request(self, origin: str, path: str, payload: dict | None = None, token: str | None = None, timeout: int = 20) -> dict:
        if not self.ha.session:
            raise ConnectError("Соединение с Home Assistant ещё не готово", 503)
        headers = {"Authorization": f"Bearer {token}"} if token else {}
        try:
            async with self.ha.session.post(origin + path, json=payload, headers=headers,
                                            allow_redirects=False, timeout=aiohttp.ClientTimeout(total=timeout)) as response:
                if 300 <= response.status < 400:
                    raise ConnectError("Сервер Connect перенаправил запрос", 502)
                content = bytearray()
                async for part in response.content.iter_chunked(16384):
                    if len(content) + len(part) > 262144:
                        raise ConnectError("Слишком большой ответ сервера Connect", 502)
                    content.extend(part)
                try:
                    data = json.loads(content.decode("utf-8")) if content else {}
                except (UnicodeDecodeError, json.JSONDecodeError) as exc:
                    raise ConnectError("Сервер Connect вернул не JSON", 502) from exc
                if response.status >= 400:
                    detail = data.get("detail", "server_error") if isinstance(data, dict) else "server_error"
                    messages = {
                        "support_disabled": "Сервер ещё не подключил обращения",
                        "private_data": "Уберите контакты, ссылки, длинные номера и ключи",
                        "support_limit": "От дома принято 10 обращений за сутки. Попробуйте позже",
                        "sender_changed": "Отправитель изменился. Обновите условия подписки",
                        "invalid_or_expired_code": "Код недействителен, уже использован или истёк. Создайте новый QR",
                        "no_available_tunnel_ports": "На сервере нет свободных портов для дома",
                        "rate_limited": "Слишком много попыток. Повторите через минуту",
                        "subscription_inactive": "Подписка истекла, приостановлена или отозвана",
                        "invalid_home_credentials": "Сервер отозвал ключ этого дома. Отключите Connect и активируйте заново",
                        "home_bearer_token_required": "Сервер не принял ключ дома",
                    }
                    raise ConnectError(messages.get(detail, f"Ошибка сервера Connect ({response.status})"), response.status)
                if not isinstance(data, dict):
                    raise ConnectError("Неверный ответ сервера Connect", 502)
                return data
        except ConnectError:
            raise
        except (aiohttp.ClientError, asyncio.TimeoutError) as exc:
            raise ConnectError("Сервер Connect недоступен. Проверьте интернет, DNS и HTTPS", 503) from exc

    def _backup_configuration(self) -> None:
        if not self.configuration_path.exists():
            return
        folder = self.secret_path.parent / "backups" / "connect"
        folder.mkdir(parents=True, exist_ok=True)
        backup = folder / f"configuration-{utcnow().strftime('%Y%m%dT%H%M%S')}.yaml"
        shutil.copy2(self.configuration_path, backup)
        os.chmod(backup, 0o600)
        for old in sorted(folder.glob("configuration-*.yaml"), reverse=True)[5:]:
            old.unlink(missing_ok=True)

    def _write_configuration(self, text: str) -> None:
        self._backup_configuration()
        mode = stat.S_IMODE(self.configuration_path.stat().st_mode) if self.configuration_path.exists() else 0o644
        fd, temporary = tempfile.mkstemp(prefix=".configuration-connect-", dir=self.configuration_path.parent)
        try:
            if hasattr(os, "fchmod"):
                os.fchmod(fd, mode)
            else:
                os.chmod(temporary, mode)
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                handle.write(text)
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(temporary, self.configuration_path)
        finally:
            Path(temporary).unlink(missing_ok=True)

    async def _check_configuration(self) -> None:
        try:
            result = await self.ha.rest("POST", "/config/core/check_config")
        except Exception as exc:
            raise ConnectError("Home Assistant не смог проверить configuration.yaml") from exc
        if (result or {}).get("result") != "valid":
            raise ConnectError("Проверка configuration.yaml не прошла: " + str((result or {}).get("errors") or "неизвестная ошибка"))

    async def _read_http_config(self) -> dict | None:
        """Возвращает UI-настройки HTTP либо None на HA старше 2026.8."""
        try:
            result = await self.ha.call({"type": "http/config"})
        except Exception as exc:
            code = str(getattr(exc, "code", ""))
            message = str(exc).lower()
            if code == "unknown_command" or "unknown command" in message or "unknown_command" in message:
                return None
            raise ConnectError("Не удалось прочитать сетевые настройки Home Assistant") from exc
        if not isinstance(result, dict) or not isinstance(result.get("stable"), dict):
            raise ConnectError("Home Assistant вернул неверные сетевые настройки", 502)
        return result

    def _schedule_http_confirmation(self, desired: dict) -> None:
        if self._http_confirmation_task and not self._http_confirmation_task.done():
            self._http_confirmation_task.cancel()
        self._http_confirmation_task = asyncio.create_task(self._confirm_http_config(desired), name="boilernaya-connect-http-confirm")

    async def _confirm_http_config(self, desired: dict) -> None:
        await asyncio.sleep(3)
        deadline = time.monotonic() + 240
        last_error = "Home Assistant ещё перезапускается"
        while time.monotonic() < deadline and not self._stopping:
            try:
                current = await self._read_http_config()
                if current is None:
                    return
                pending = current.get("pending")
                if pending is None:
                    if _clean_http_config(current["stable"]) != desired:
                        raise ConnectError("Home Assistant не применил настройки прокси Connect", 409)
                else:
                    if _clean_http_config(pending) != desired or pending.get("error"):
                        raise ConnectError("В Home Assistant изменились ожидающие сетевые настройки; подтвердите их вручную", 409)
                    await self.ha.call({"type": "http/config/promote"}, timeout=15)
                if self._state.get("http_desired") == desired:
                    self._state.update({"http_confirmation_required": False, "http_desired": None})
                    self._save()
                LOG.info("Сетевые настройки Connect подтверждены после перезапуска HA")
                return
            except asyncio.CancelledError:
                raise
            except ConnectError as exc:
                last_error = str(exc)
                if exc.status == 409:
                    break
            except Exception:
                last_error = "Home Assistant ещё недоступен после перезапуска"
            await asyncio.sleep(3)
        if self._state.get("http_desired") == desired:
            self._state.update({
                "http_confirmation_required": False,
                "http_desired": None,
                "http_mode": None,
                "last_error": last_error + ". Нажмите «Проверить сейчас» для повторной настройки",
            })
            try:
                self._save()
            except OSError:
                LOG.exception("Не удалось сохранить результат подтверждения HTTP")

    async def _prepare_ha(self) -> dict:
        original = self.configuration_path.read_text(encoding="utf-8") if self.configuration_path.exists() else ""
        modern = await self._read_http_config()
        if modern is None:
            updated, yaml_changed = update_proxy_configuration(original)
            mode = "yaml"
            stable = desired = None
            added = enabled = clear_failed_pending = False
        else:
            pending = modern.get("pending")
            if pending is not None and not pending.get("error"):
                raise ConnectError("В HA есть неподтверждённые настройки HTTP. Откройте Настройки → Система → Сеть и завершите их подтверждение", 409)
            updated = remove_proxy_configuration(original)
            yaml_changed = updated != original
            mode = "websocket"
            stable = _clean_http_config(modern["stable"])
            desired, added, enabled = _connect_proxy_config(stable, previously_managed=yaml_changed)
            clear_failed_pending = bool(pending and pending.get("error") and yaml_changed)
        try:
            if yaml_changed:
                self._write_configuration(updated)
                try:
                    await self._check_configuration()
                except Exception:
                    self._write_configuration(original)
                    raise
        except ConnectError:
            raise
        except OSError as exc:
            raise ConnectError(f"Не удалось подготовить configuration.yaml: {exc}") from exc
        return {
            "original": original, "yaml_changed": yaml_changed, "mode": mode,
            "http_before": stable, "http_desired": desired, "http_changed": desired != stable or clear_failed_pending,
            "added_loopback": added, "enabled_forwarded": enabled,
        }

    async def _restore_original(self, original: str | None) -> None:
        if original is not None:
            self._write_configuration(original)

    async def activate(self, activation: str, server: str = DEFAULT_SERVER) -> dict:
        async with self._lock:
            if self._state.get("enabled"):
                raise ConnectError("Connect уже активирован. Сначала отключите текущий дом")
            if self._state.get("pending_revoke"):
                raise ConnectError("Дождитесь подтверждения отключения предыдущего дома")
            origin, code = parse_activation(activation, server)
            # Persist an independent installation secret before sending anything.
            # Only a digest of the invitation is retained for retries.
            identity = hashlib.sha256((origin + "/" + code).encode()).hexdigest()
            if self._state.get("invitation") != identity:
                self._state = {"enabled": False, "origin": origin, "invitation": identity,
                               "client_secret": secrets.token_urlsafe(32)}
            self._save()
            previous_state = self._state
            try:
                response = await self._request(origin, "/connect/api/v1/homes/activate",
                                               {"code": code, "client_secret": previous_state["client_secret"]}, timeout=30)
                home_id = str(uuid.UUID(response["home_id"]))
                token = str(response["access_token"])
                if not token.startswith(home_id + ".") or len(token.split(".", 1)[1]) < 40:
                    raise ConnectError("Сервер вернул неверные ключи дома")
                response_origin = normalize_server(response.get("origin", origin))
                if response_origin != origin:
                    raise ConnectError("Сервер изменил адрес подключения при активации")
                public_key = str(response["lease_public_key"])
                payload = verify_lease(str(response["lease"]), public_key, home_id)
                tunnel = _validate_tunnel(response["tunnel"], home_id, token, origin)
                external_url = str(response.get("external_url", ""))
                if external_url != f"{origin}/connect/home/{home_id}":
                    raise ConnectError("Сервер вернул неверный внешний адрес дома")
                now = utcnow()
                self._state = {
                    "enabled": True, "home_id": home_id, "access_token": token,
                    "origin": origin, "external_url": external_url, "tunnel": tunnel,
                    "lease": str(response["lease"]), "lease_payload": payload, "lease_public_key": public_key,
                    "plan": payload["plan"], "subscription_until": parse_time(response.get("subscription_until")).isoformat() if parse_time(response.get("subscription_until")) else None,
                    "config_version": payload["config_version"], "last_lease_at": iso(now),
                    "next_lease_at": iso(now + timedelta(hours=24, seconds=random.randint(0, 1800))),
                    "http_mode": "independent", "lifetime": response.get("lifetime") is True,
                    "access_blocked": False, "last_error": "",
                }
                if not self._state["subscription_until"]:
                    raise ConnectError("Сервер не вернул срок подписки")
                self._save()
            except BaseException:
                self._state = previous_state
                raise
            self._runtime_error = ""
            self._start_runtime()
            return self.status()

    async def refresh(self) -> dict:
        async with self._lock:
            if not self._state.get("enabled"):
                raise ConnectError("Connect ещё не активирован")
            state = self._state
            try:
                response = await self._request(state["origin"], "/connect/api/v1/homes/lease", token=state["access_token"])
                key = str(response["lease_public_key"])
                if key != state["lease_public_key"]:
                    raise ConnectError("Ключ подписи сервера изменился. Проверьте адрес сервера и обновление Connect")
                payload = verify_lease(str(response["lease"]), key, state["home_id"], int(state.get("config_version", 1)))
                if response.get("payload") != payload:
                    raise ConnectError("JSON подписки не совпадает с её подписью")
                tunnel = _validate_tunnel(response["tunnel"], state["home_id"], state["access_token"], state["origin"])
                external_url = str(response.get("external_url", ""))
                if external_url != state["external_url"] or normalize_server(response.get("origin", "")) != state["origin"]:
                    raise ConnectError("Сервер изменил внешний адрес дома")
                until = parse_time(response.get("subscription_until"))
                if not until:
                    raise ConnectError("Сервер не вернул срок подписки")
                changed_tunnel = tunnel != state["tunnel"]
                now = utcnow()
                state.update({
                    "lease": str(response["lease"]), "lease_payload": payload, "tunnel": tunnel,
                    "lifetime": response.get("lifetime") is True, "retry_count": 0,
                    "plan": payload["plan"], "subscription_until": iso(until), "config_version": payload["config_version"],
                    "last_lease_at": iso(now), "next_lease_at": iso(now + timedelta(hours=24, seconds=random.randint(0, 1800))),
                    "access_blocked": False, "last_error": "",
                })
                self._runtime_error = ""
                self._save()
                if changed_tunnel:
                    await self._stop_process()
                return self.status()
            except ConnectError as exc:
                state["last_error"] = str(exc)
                if exc.status in (401, 403):
                    state["access_blocked"] = True
                    state["next_lease_at"] = iso(utcnow() + timedelta(minutes=15 if exc.status == 403 else 360, seconds=random.randint(0, 90)))
                    await self._stop_process()
                self._save()
                raise

    async def _lease_loop(self) -> None:
        while self._state.get("enabled") and not self._stopping:
            next_check = parse_time(self._state.get("next_lease_at")) or utcnow()
            # A subscription can be extended during its last day. Recheck at
            # expiry once, without overriding retries after a failed renewal.
            if not self._state.get("retry_count") and not self._state.get("access_blocked"):
                expiry = (self._state.get("lease_payload") or {}).get("expires_at", 0)
                next_check = min(next_check, datetime.fromtimestamp(expiry, timezone.utc))
            delay = (next_check - utcnow()).total_seconds()
            if delay > 0:
                await asyncio.sleep(min(300, delay))
                continue
            if not self._state.get("enabled") or self._stopping:
                break
            try:
                await self.refresh()
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                if isinstance(exc, ConnectError) and exc.status in (401, 403):
                    continue
                count = min(self._state.get("retry_count", 0) + 1, 8)
                wait = min(3600, 15 * 2 ** (count - 1)) * random.uniform(.8, 1.2)
                self._state.update(retry_count=count, next_lease_at=iso(utcnow() + timedelta(seconds=wait)))
                try:
                    self._save()
                except OSError:
                    LOG.exception("Не удалось отложить проверку Connect")

    def _lease_valid_now(self) -> bool:
        expires = (self._state.get("lease_payload") or {}).get("expires_at", 0)
        until = parse_time(self._state.get("subscription_until"))
        return (not self._state.get("access_blocked") and isinstance(expires, int) and expires > time.time()
                and bool(until and until > utcnow()))

    async def _tunnel_loop(self) -> None:
        failures = 0
        while self._state.get("enabled") and not self._stopping:
            if not self._lease_valid_now():
                await asyncio.sleep(15)
                continue
            tunnel = self._state["tunnel"]
            started = time.monotonic()
            try:
                executable = await self._ensure_chisel()
                if not self._lease_valid_now():
                    continue
                # Chisel 1.13.1 expects an HTTP(S) URL and converts it to WebSocket
                # internally. The signed subscription keeps the canonical WSS URL.
                chisel_url = tunnel["url"].replace("wss://", "https://", 1)
                remote = tunnel["remote"]
                remote_match = REMOTE_RE.fullmatch(remote)
                if remote_match:
                    remote = f"R:127.0.0.1:{remote_match.group(1)}:{HA_TARGET}:{HA_PORT}"
                self._process = await asyncio.create_subprocess_exec(
                    executable, "client", "--auth", tunnel["auth"], "--fingerprint", tunnel["fingerprint"],
                    "--keepalive", "25s", chisel_url, remote,
                    stdin=asyncio.subprocess.DEVNULL, stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL,
                )
                self._runtime_error = ""
                process = self._process
                while process.returncode is None and self._lease_valid_now():
                    remaining = self._state["lease_payload"]["expires_at"] - time.time()
                    try:
                        await asyncio.wait_for(process.wait(), max(.1, min(30, remaining)))
                    except asyncio.TimeoutError:
                        continue
                if process.returncode is None:
                    await self._stop_process()
                code = await process.wait()
                self._process = None
                if not self._state.get("enabled") or self._stopping:
                    break
                failures = 0 if time.monotonic() - started > 60 else failures + 1
                self._runtime_error = f"Туннель остановился (код {code}); выполняется переподключение"
            except asyncio.CancelledError:
                raise
            except ConnectError as exc:
                self._process = None
                failures += 1
                self._runtime_error = str(exc)
            except OSError:
                self._process = None
                failures += 1
                self._runtime_error = "Не удалось запустить Chisel. Обновите или переустановите приложение «Бойлерная»"
            delay = min(300, 2 ** min(failures, 8)) * random.uniform(0.8, 1.2)
            await asyncio.sleep(delay)

    def mark_restarted(self) -> None:
        if self._state.get("enabled") and self._state.get("restart_required"):
            self._state["restart_required"] = False
            self._save()

    async def _cleanup_modern_http(self, state: dict, yaml_managed: bool) -> bool:
        if state.get("http_mode") == "yaml":
            return False
        current = await self._read_http_config()
        if current is None:
            return False
        pending = current.get("pending")
        own_pending = state.get("http_desired")
        if pending is not None and not pending.get("error") and (not own_pending or _clean_http_config(pending) != own_pending):
            raise ConnectError("В HA есть неподтверждённые настройки HTTP; сначала завершите их в настройках сети")
        if self._http_confirmation_task and not self._http_confirmation_task.done():
            self._http_confirmation_task.cancel()
        stable = _clean_http_config(current["stable"])
        desired = _without_connect_proxy(
            stable,
            bool(state.get("http_added_loopback", yaml_managed)),
            bool(state.get("http_enabled_forwarded", yaml_managed)),
        )
        if desired == stable and pending is None:
            return False
        await self.ha.call({"type": "http/config/configure", "config": desired}, timeout=30)
        self._schedule_http_confirmation(desired)
        return True

    async def _restart_ha_later(self) -> None:
        await asyncio.sleep(1)
        try:
            await self.ha.rest("POST", "/services/homeassistant/restart", {})
        except Exception:
            pass  # Соединение штатно разрывается при перезапуске HA.

    async def disable(self) -> dict:
        async with self._lock:
            state = dict(self._state)
            token = state.get("access_token") or state.get("pending_revoke")
            self._state = {"enabled": False, "origin": state.get("origin", DEFAULT_SERVER)}
            if token:
                self._state["pending_revoke"] = token
            try:
                self._save()
            except OSError:
                self._state = state
                raise
            await self._stop_runtime()
            warnings = []
            if token:
                if not await self._revoke():
                    self._schedule_revoke()
            else:
                self.secret_path.unlink(missing_ok=True)
            if state.get("http_mode") == "independent" or (not state.get("enabled") and not state.get("cleanup_required")):
                return self.status()
            yaml_managed = False
            try:
                original = self.configuration_path.read_text(encoding="utf-8") if self.configuration_path.exists() else ""
                cleaned = remove_proxy_configuration(original)
                yaml_managed = cleaned != original
                if yaml_managed:
                    self._write_configuration(cleaned)
                    await self._check_configuration()
            except Exception as exc:
                warnings.append("Проверьте маркированный блок Connect в configuration.yaml: " + str(exc))
            if state.get("origin") and "previous_external_url" in state:
                try:
                    config = await self.ha.rest("GET", "/config") or {}
                    if config.get("external_url") == state["origin"]:
                        await self.ha.call({"type": "config/core/update", "external_url": state.get("previous_external_url")})
                except Exception:
                    warnings.append("Внешний адрес HA не восстановлен автоматически")
            modern_restart = False
            try:
                modern_restart = await self._cleanup_modern_http(state, yaml_managed)
                if yaml_managed and not modern_restart and state.get("http_mode") != "yaml":
                    asyncio.create_task(self._restart_ha_later())
            except Exception as exc:
                warnings.append("Настройки прокси Connect в HA не удалены автоматически: " + str(exc))
            if warnings:
                self._runtime_error = "; ".join(warnings)
            return self.status()
