"""One signed channel snapshot for the HA add-on, integration and local hardware.

All calls which access the filesystem or HTTPS must run in a worker thread.
The installation directory is shared between Supervisor and HA Core, never www.
"""

from __future__ import annotations

import base64
import fcntl
import gzip
import hashlib
import io
import json
import os
import re
import secrets
import stat
import tarfile
import tempfile
import time
import uuid
from contextlib import contextmanager, suppress
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

API = "https://boilernaia.duckdns.org/connect/api/v1/ota"
CHANNELS = ("developer", "stable", "beta")
SCOPE = "product=ha-addon&target=boilernaya&channel="
PUBLIC = base64.b64decode("4y51un9skYE2oHiIaMnVwInP8BCtQ8y17o8nWRd7j5U=")
# Only a trusted client update can add or rotate the channel verification keys.
PINNED = {
    "developer": PUBLIC,
    "beta": base64.b64decode("Ez0hC+r8sTDMcAidnZq8FyhbjMVIKBbRqfaBY1XwBmA="),
    "stable": base64.b64decode("hWDDG2tGJGEq7bn/Nx4ArOFCqxfSrKzrZ9Rsvzuod00="),
}
LIMIT = 64 * 1024 * 1024
MAX_CONTENT = 128 * 1024 * 1024
FIELDS = set(
    "format product target channel version build file size sha256 notes".split()
)


class Direct(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        raise ValueError("Перенаправление OTA запрещено")


def inspect_manifest(raw, channel="developer"):
    doc = json.loads(raw)
    if (
        not isinstance(doc, dict)
        or set(doc) != {"release", "signature"}
        or not isinstance(doc["signature"], str)
        or not re.fullmatch(r"[a-f0-9]{128}", doc["signature"])
    ):
        raise ValueError("Неверный формат OTA")
    meta = doc["release"]
    if not (
        isinstance(meta, dict)
        and set(meta) == FIELDS
        and all(isinstance(meta[k], str) for k in FIELDS - {"size", "build"})
        and meta["format"] == "boilernaya-ota-v1"
        and channel in CHANNELS
        and meta["channel"] == channel
        and meta["product"] == "ha-addon"
        and meta["target"] == "boilernaya"
        and type(meta["build"]) is int
        and 0 < meta["build"] < 2**53
        and type(meta["size"]) is int
        and 0 < meta["size"] <= LIMIT
        and re.fullmatch(r"[a-zA-Z0-9._-]+\.tar\.gz", meta["file"])
        and re.fullmatch(r"[0-9]+(?:\.[0-9]+){2}", meta["version"])
        and re.fullmatch(r"[a-f0-9]{64}", meta["sha256"])
        and len(meta["notes"]) <= 1500
    ):
        raise ValueError("Неверный канал или комплект Бойлерной")
    body = json.dumps(
        meta, ensure_ascii=False, sort_keys=True, separators=(",", ":")
    ).encode()
    key = Ed25519PublicKey.from_public_bytes(PINNED[channel])
    key.verify(bytes.fromhex(doc["signature"]), body)
    return meta, hashlib.sha256(body).hexdigest()


def read_files(blob, names):
    """No extraction to user paths. Reject aliases, duplicates, links and oversized data."""
    wanted = set(names)
    result = {}
    seen = set()
    size = 0
    # Use gzip's buffered skip rather than tarfile's tiny compressed stream reads.
    with (
        gzip.GzipFile(fileobj=io.BytesIO(blob)) as stream,
        tarfile.open(fileobj=stream, mode="r|", bufsize=128 * 1024) as archive,
    ):
        for entry in archive:
            root, _, name = entry.name.partition("/")
            size += entry.size
            if (
                root != "release"
                or not entry.isfile()
                or name in seen
                or any(p in {"", ".", ".."} for p in name.split("/"))
                or "\\" in name
                or entry.size < 0
                or size > MAX_CONTENT
                or len(seen) >= 2048
            ):
                raise ValueError("Ошибка структуры комплекта Бойлерной")
            seen.add(name)
            if name in wanted:
                result[name] = archive.extractfile(entry).read()
    if wanted != result.keys():
        raise ValueError("В комплекте OTA отсутствуют необходимые файлы")
    return result


def atomic(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as out:
        tmp = Path(out.name)
        try:
            out.write(data)
            out.flush()
            os.fsync(out.fileno())
            os.replace(tmp, path)
        finally:
            tmp.unlink(missing_ok=True)


class Bundle:
    def __init__(self, storage):
        self.home = Path(storage) / "boilernaya-ota"
        self.http = build_opener(Direct())
        self.identity = None
        self.preference = None

    @contextmanager
    def lock(self):
        self.home.mkdir(mode=0o700, exist_ok=True)
        if self.home.is_symlink() or self.home.stat().st_mode & 0o077:
            raise PermissionError("Проверьте права на каталог OTA")
        with (self.home / "lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            yield

    def _key(self):
        path = self.home / "device.key"
        if not path.exists():
            if any(self.home.glob("*release.json")):
                raise ValueError("Восстановите ключ устройства из резервной копии")
            atomic(path, secrets.token_urlsafe(32).encode())
        st = path.lstat()
        if not stat.S_ISREG(st.st_mode) or st.st_mode & 0o077 or st.st_size != 43:
            raise ValueError("Проверьте права на ключ устройства")
        key = path.read_text()
        if not re.fullmatch("[a-zA-Z0-9_-]{43}", key):
            raise ValueError("Недействительный ключ устройства")
        return key

    def code(self):
        # The state screen must never wait for the full archive download lock.
        path = self.home / "device.key"
        if not path.exists():
            with self.lock():
                self._key()
        key = path.read_bytes()
        if not re.fullmatch(rb"[a-zA-Z0-9_-]{43}", key):
            raise ValueError("Проверьте ключ устройства")
        return hashlib.sha256(key).hexdigest()[:12].upper()

    def link_phone(self, identity):
        if not isinstance(identity, str) or not re.fullmatch(r"[a-f0-9]{64}", identity):
            raise ValueError("Неверный код телефона")
        with self.lock():
            key = self._key()
        status, _ = self._request("/mobile", key, post=True, headers={"X-OTA-Phone": identity})
        return status == 204

    def report(self, rid, state):
        if not re.fullmatch("[a-f0-9]{64}", rid) or state not in {
            "installed",
            "failed",
            "rollback",
            "downloaded",
        }:
            raise ValueError("Недействительный отчёт OTA")
        key = (self.home / "device.key").read_text()
        if not re.fullmatch("[a-zA-Z0-9_-]{43}", key):
            raise ValueError("Проверьте ключ устройства")
        status, _ = self._request("/report/" + rid + "?state=" + state, key, post=True)
        return status == 204

    def _request(self, path, key, limit=0, post=False, headers=None):
        req = Request(
            API + path,
            headers={**(headers or {}), "Authorization": "Bearer " + key},
            method="POST" if post else "GET",
        )
        with self.http.open(req, timeout=60 if limit > 16384 else 12) as res:
            data = res.read(limit + 1)
            if len(data) > limit:
                raise ValueError("Превышен размер пакета OTA")
            return res.status, data

    def _enroll(self, key, channel):
        status, _ = self._request("/enroll?" + SCOPE + channel, key, post=True)
        if status == 202:
            raise PermissionError("Сверьте код в Центре OTA и подтвердите заявку")
        if status not in (201, 204):
            raise ValueError("Регистрация недоступна")

    def _select(self, key, channel):
        group = self.home / "group.uuid"
        if not group.exists():
            atomic(group, str(uuid.uuid4()).encode())
        headers = {"X-OTA-Group": str(uuid.UUID(group.read_text()))}
        if self.identity:
            endpoint = urlsplit(API)
            origin = endpoint.scheme + "://" + endpoint.netloc
            headers.update(self.identity(origin, hashlib.sha256(key.encode()).digest()))
        for attempt in range(2):
            try:
                status, _ = self._request(
                    "/channel?channel=" + channel, key, post=True, headers=headers
                )
                if status != 204:
                    raise ValueError("Канал не подтверждён сервером")
                return
            except HTTPError as err:
                err.close()
                if err.code in (404, 405):
                    if channel == "developer":  # Compatibility with Connect 0.5.3 only.
                        return
                    raise LookupError(
                        "Для смены канала обновите Connect до 0.5.4"
                    ) from None
                if attempt or err.code != 401:
                    raise
            self._enroll(key, channel)

    def select(self, channel):
        if channel not in CHANNELS:
            raise ValueError("Неизвестный канал")
        with self.lock():
            self._select(self._key(), channel)
            for name in ("checked", "retry"):
                self._path(channel, name).unlink(missing_ok=True)

    def _latest(self, key, channel):
        if self.preference:
            self._select(key, channel)
        path = "/latest?channel=" + channel
        try:
            return self._request(path, key, 16384)
        except HTTPError as err:
            if err.code != 401:
                raise
            err.close()
        self._enroll(key, channel)
        return self._request(path, key, 16384)

    def _path(self, channel, name):
        return self.home / (name if channel == "developer" else channel + "-" + name)

    def snapshot(self, *, fresh=False, channel="developer"):
        if channel not in CHANNELS:
            raise ValueError("Неизвестный канал")
        with self.lock():
            if self.preference and self.preference() != channel:
                raise ValueError("Канал изменился. Проверьте обновления заново.")
            retry = self._path(channel, "retry")
            if (
                not fresh
                and retry.exists()
                and 0 <= time.time() - retry.stat().st_mtime < 60
            ):
                raise LookupError("Ожидается повторная проверка OTA")
            try:
                result = self._snapshot(fresh, channel)
            except (URLError, OSError, LookupError, ValueError):
                retry.touch()
                raise
            retry.unlink(missing_ok=True)
            return result

    def _snapshot(self, fresh, channel):
        manifest = self._path(channel, "release.json")
        package = self._path(channel, "bundle.tar.gz")
        checked = self._path(channel, "checked")
        old = (
            inspect_manifest(manifest.read_bytes(), channel)
            if manifest.exists()
            else None
        )
        if (
            old
            and checked.exists()
            and not fresh
            and 0 <= time.time() - checked.stat().st_mtime < 120
        ):
            if package.is_file() and package.stat().st_size == old[0]["size"]:
                data = package.read_bytes()
                if hashlib.sha256(data).hexdigest() == old[0]["sha256"]:
                    return old[1], data
        checked.unlink(missing_ok=True)
        key = self._key()
        status, raw = self._latest(key, channel)
        if status != 200:
            raise LookupError("В Центре OTA нет доступного выпуска")
        meta, rid = inspect_manifest(raw, channel)
        if old and rid != old[1] and meta["build"] <= old[0]["build"]:
            raise ValueError("Устаревшая или подменённая сборка")
        if (
            old
            and rid == old[1]
            and package.is_file()
            and package.stat().st_size == meta["size"]
        ):
            data = package.read_bytes()
            if hashlib.sha256(data).hexdigest() == meta["sha256"]:
                checked.touch()
                return rid, data
        status, data = self._request(
            "/file/" + rid + "?channel=" + channel, key, meta["size"]
        )
        if (
            status != 200
            or len(data) != meta["size"]
            or hashlib.sha256(data).hexdigest() != meta["sha256"]
        ):
            raise ValueError("Повреждён комплект OTA")
        files = read_files(
            data,
            [
                "boilernaya/config.yaml",
                "boilernaya/app/server.py",
                "custom_components/boilernaya/manifest.json",
                "esphome/boilernaya/versions.json",
                "changelog.json",
            ],
        )
        version = re.search(
            rb'(?m)^version: *"?([0-9.]+)"? *$', files["boilernaya/config.yaml"]
        )
        if not version or version[1].decode() != meta["version"]:
            raise ValueError("Версия комплекта не совпадает с подписью")
        atomic(package, data)
        atomic(manifest, raw)
        checked.touch()
        with suppress(URLError, OSError, ValueError):
            self.report(rid, "downloaded")
        return rid, data

    def files(self, names, *, fresh=False, channel="developer"):
        rid, data = self.snapshot(fresh=fresh, channel=channel)
        return rid, read_files(data, names)
