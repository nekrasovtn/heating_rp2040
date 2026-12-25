"""Offline release verification and transaction tests. No host services are touched."""

import os
import shutil
from pathlib import Path

import build
import install
import pytest
import worker as w
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey


@pytest.fixture
def releases(tmp_path, monkeypatch):
    for k in ("ROOT", "STATE", "HOME", "BACKUPS", "MAP", "SOCKET"):
        monkeypatch.setattr(w, k, tmp_path / k)
    for p in (w.STATE, w.HOME, w.BACKUPS, w.ROOT / "server/app/static", w.ROOT / "server/app/templates"):
        p.mkdir(parents=True)
    (w.ROOT / "server/requirements.lock").write_text("v1")
    key = Ed25519PrivateKey.generate()
    pub = key.public_key().public_bytes_raw()
    (w.HOME / "release.pub").write_bytes(pub)
    schema = w.compat(w.ROOT / "server")

    def make(n, channel="developer", add=None):
        files = {
            k: ""
            for k in (
                "__init__.py",
                "admin.py",
                "main.py",
                "reconcile.py",
                "templates/base.html",
                "templates/updates.html",
                "static/admin.js",
            )
        }
        files["static/admin.js"] = str(n)
        files.update(add or {})
        return build.sign(files, key, channel, n, "0.2." + str(n), "notes", schema)

    raw = make(1)
    meta, files = w.verify(raw, pub, "developer", schema)
    for name, value in files.items():
        (w.ROOT / "server/app" / name).write_text(value)
    w.package(meta).write_bytes(raw)
    monkeypatch.setattr(shutil, "chown", lambda *a, **kw: None)
    w.publish(dict(current=meta, channel="developer", highest={"developer": meta}), "OK")
    monkeypatch.setattr(w, "run", lambda *a: b"")
    monkeypatch.setattr(w.time, "sleep", lambda n: None)
    calls = []
    for name in ["preflight", "backup", "stop", "start", "once", "wait_api", "validate_live"]:
        monkeypatch.setattr(w, name, lambda *a, n=name: calls.append(n) or "test")
    original = w.snapshot

    def snapshot(changes):
        # The test runner owns tmp_path instead of root.
        from unittest.mock import patch

        stat = Path.stat

        def as_root(p, *a, **kw):
            st = list(stat(p, *a, **kw))
            st[4] = 0
            return os.stat_result(st)

        with patch.object(Path, "stat", as_root):
            return original(changes)

    monkeypatch.setattr(w, "snapshot", snapshot)
    return make, pub, schema, calls


def state():
    return w.read(w.STATE / "status.json")


def test_verify(releases):
    make, pub, schema, _ = releases
    raw = make(2)
    with pytest.raises(InvalidSignature):
        w.verify(raw.replace(b'notes"', b'forged"'), pub, "developer", schema)
    with pytest.raises(RuntimeError):
        w.verify(raw, pub, "stable", schema)
    with pytest.raises(RuntimeError):
        w.verify(raw, pub, "developer", "different")
    with pytest.raises(RuntimeError):
        w.verify(make(2, add={"../bad.py": ""}), pub, "developer", schema)
    with pytest.raises(RuntimeError):
        w.download("../wrong")


def test_check_install_and_rollback(releases, monkeypatch):
    make, _, _, calls = releases
    monkeypatch.setattr(w, "download", lambda c: make(2, c, {"extra.py": "pass"}))
    w.execute("check", "developer")
    prior = state()["current"]
    candidate = state()["candidate"]
    assert not w.command_ok(state(), "install", prior["id"])
    assert not calls
    w.execute("install", candidate["id"])
    assert state()["current"] == candidate
    assert (w.ROOT / "server/app/extra.py").exists()
    assert calls == ["preflight", "stop", "backup", "once", "start", "validate_live"]
    w.execute("rollback", prior["id"])
    assert state()["current"] == prior and not (w.ROOT / "server/app/extra.py").exists()
    monkeypatch.setattr(w, "download", lambda c: make(1))
    w.execute("check", "developer")
    assert state()["error"] and state()["candidate"] is None


@pytest.mark.parametrize("point", ["backup", "validate_live"])
def test_failure_recovers(releases, monkeypatch, point):
    make, _, _, calls = releases
    monkeypatch.setattr(w, "download", lambda c: make(2, c))

    def fail(*args):
        raise RuntimeError("failed")

    monkeypatch.setattr(w, point, fail)
    w.execute("check", "developer")
    w.execute("install", state()["candidate"]["id"])
    assert (w.ROOT / "server/app/static/admin.js").read_text() == "1"
    assert state()["current"]["serial"] == 1 and state()["error"] and not state()["busy"]
    assert not (w.STATE / "pending.json").exists()
    assert calls[-2:] == ["start", "wait_api"]


def test_recheck_cached_package(releases, monkeypatch):
    make, _, _, calls = releases
    monkeypatch.setattr(w, "download", lambda c: make(2))
    w.execute("check", "developer")
    candidate = state()["candidate"]
    w.package(candidate).write_bytes(make(3))
    w.execute("install", candidate["id"])
    assert state()["error"] and not calls


def test_published_package():
    folder = Path(__file__).parent
    app = folder.parent / "server"
    meta, files = w.verify(
        (folder.parent / "releases/developer.json").read_bytes(),
        bytes.fromhex((folder / "release.pub").read_text()),
        "developer",
        w.compat(app),
    )
    assert files == build.tracked_files()
    assert meta["version"] in files["__init__.py"]
    tls = (
        (folder.parent / "infra/nginx/connect-tls.conf")
        .read_text()
        .replace("@CONNECT_DOMAIN@", install.DOMAIN)
    )
    assert install.tls_config(tls) == tls
