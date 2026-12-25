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


def test_preserve_local_templates_only(tmp_path, monkeypatch, capsys):
    root = tmp_path / "opt"
    monkeypatch.setattr(w, "ROOT", root)
    monkeypatch.setattr(w, "VHOST", tmp_path / "live.conf")
    monkeypatch.setattr(w, "RUNTIME", tmp_path / "runtime.conf")
    infra = Path(__file__).parent.parent / "infra/nginx"
    tls = (infra / "connect-tls.conf").read_text().replace("@CONNECT_DOMAIN@", install.DOMAIN)
    w.VHOST.write_text(tls)
    w.RUNTIME.write_bytes((infra / "connect-runtime.conf").read_bytes())
    extra = {name: (infra / Path(name).name).read_text() for name in install.TEMPLATES}
    boot = {"extra": extra, "known": {}}
    (root / "infra/nginx").mkdir(parents=True)
    for name in install.TEMPLATES:
        (root / name).write_text("# local override\n" + extra[name])
    assert install.plan(boot, {}) == {}
    assert "Keeping local Nginx template:" in capsys.readouterr().out
    for name in install.TEMPLATES:
        assert (root / name).read_text().startswith("# local override")
    w.RUNTIME.write_text("custom runtime")
    with pytest.raises(RuntimeError, match="Custom Nginx runtime"):
        install.plan(boot, {})
    w.RUNTIME.write_bytes((infra / "connect-runtime.conf").read_bytes())
    for name in ("infra/scripts/backup.sh", "server/app/admin.py", "server/migrations/003_subscriptions.sql"):
        (root / name).parent.mkdir(parents=True, exist_ok=True)
        (root / name).write_text("local")
        extra[name] = "new"
    with pytest.raises(RuntimeError, match=r"backup.sh.*admin.py.*003_subscriptions.sql"):
        install.plan(boot, {})


def test_live_tls_preserves_local_directives():
    source = (
        (Path(__file__).parent.parent / "infra/nginx/connect-tls.conf")
        .read_text()
        .replace("@CONNECT_DOMAIN@", install.DOMAIN)
    )
    custom = source.replace("        ", "\t").replace(
        "    server_name " + install.DOMAIN + ";", "  server_name   " + install.DOMAIN + "; # custom"
    )
    custom = custom.replace("/etc/letsencrypt/live/", "/etc/local-pki/")
    old = "".join(
        line for line in custom.splitlines(keepends=True) if "if ($host !=" not in line and ' "";' not in line
    )
    changed = install.tls_config(old)
    assert install.tls_config(changed) == changed
    assert "/etc/local-pki/" in changed and "# custom" in changed
    assert changed.count("proxy_set_header X-Forwarded-For $remote_addr;") == 2
    assert changed.count('proxy_set_header X-Forwarded-For "";') == 1
    assert changed.count("if ($host !=") == 1
    with pytest.raises(RuntimeError, match="Conflicting upstream header"):
        install.tls_config(changed.replace('X-Real-IP "";', "X-Real-IP $remote_addr;"))
    with pytest.raises(RuntimeError, match="Unknown Connect upstream"):
        install.tls_config(
            changed.replace("proxy_pass http://$connect_upstream;", "# proxy_pass http://$connect_upstream;")
        )


def legacy_tls():
    current = (
        (Path(__file__).parent.parent / "infra/nginx/connect-tls.conf")
        .read_text()
        .replace("@CONNECT_DOMAIN@", install.DOMAIN)
    )
    return "".join(
        line
        for line in current.splitlines(keepends=True)
        if "if ($host !=" not in line and ' "";' not in line
    ).replace(
        "proxy_set_header Host 127.0.0.1;",
        "proxy_set_header Host $host;\n        proxy_set_header X-Forwarded-For $remote_addr;",
    )


@pytest.mark.parametrize("old_host", ["$host", "127.0.0.1"])
def test_migrate_legacy_ha_only(old_host):
    anchor = "proxy_pass http://$connect_upstream;"
    before, ha = legacy_tls().split(anchor)
    ha = ha.replace(
        "proxy_set_header Host $host;", "proxy_set_header Host " + old_host + "; # original"
    ).replace("X-Forwarded-For $remote_addr;", "X-Forwarded-For $remote_addr ; # HA")
    changed = install.tls_config(before + anchor + ha)
    new_before, new_ha = changed.split(anchor)
    assert new_before.replace('    if ($host != "' + install.DOMAIN + '") { return 404; }\n', "") == before
    assert "proxy_set_header Host 127.0.0.1; # original" in new_ha
    assert 'proxy_set_header X-Forwarded-For "" ; # HA' in new_ha
    assert new_ha.count("proxy_set_header X-Forwarded-For") == 1
    assert "proxy_set_header X-Forwarded-Host $host;" in new_ha
    assert install.tls_config(changed) == changed


@pytest.mark.parametrize(
    "bad",
    [
        "Host other.local;",
        "Host $host;\n        proxy_set_header Host 127.0.0.1;",
        "X-Forwarded-For $proxy_add_x_forwarded_for;",
        "X-Forwarded-For $remote_addr;\n        proxy_set_header X-Forwarded-For $remote_addr;",
    ],
)
def test_refuse_custom_or_duplicate_headers(bad):
    anchor = "proxy_pass http://$connect_upstream;"
    before, ha = legacy_tls().split(anchor)
    original = "Host $host;" if bad.startswith("Host") else "X-Forwarded-For $remote_addr;"
    with pytest.raises(RuntimeError, match="Conflicting upstream header|Duplicate HA header"):
        install.tls_config(before + anchor + ha.replace(original, bad, 1))


@pytest.fixture
def legacy_tree(monkeypatch, tmp_path):
    """Emulate the cp -a deployment without granting the tests real root privileges."""
    root = tmp_path / "opt"
    monkeypatch.setattr(w, "ROOT", root)
    monkeypatch.setattr(w, "STATE", tmp_path / "state")
    w.STATE.mkdir()
    paths = (
        "infra/scripts/backup.sh",
        "infra/scripts/admin.sh",
        "infra/docker-compose.yml",
        "server/requirements.lock",
        "server/app/admin.py",
        "infra/nginx/connect-homes.conf",
    )
    known = {}
    for name in paths:
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(name)
        path.chmod(0o755 if name.endswith(".sh") else 0o644)
        known[name] = [w.digest(path.read_bytes())]
    (root / "server").chmod(0o775)
    template = root / paths[-1]
    local = template.with_name("connect-tls.conf")
    local.write_text("custom")
    owners = {}
    original_stat = Path.stat
    original_fstat = os.fstat

    def key(st):
        return (st.st_dev, st.st_ino)

    for path in (root / "infra").rglob("*"):
        owners[key(path.stat())] = (1000, 1000)
    owners[key((root / "infra").stat())] = (1000, 1000)
    owners[key((root / "infra/scripts/backup.sh").stat())] = (0, 0)
    owners[key((root / "server").stat())] = (0, 333)

    def emulate(st):
        values = list(st)
        values[4:6] = owners.get(key(st), (0, 0))
        return os.stat_result(values)

    monkeypatch.setattr(Path, "stat", lambda p, *a, **kw: emulate(original_stat(p, *a, **kw)))
    monkeypatch.setattr(os, "fstat", lambda fd: emulate(original_fstat(fd)))

    def chown_fd(fd, uid, gid):
        owners[key(original_fstat(fd))] = (uid, gid)

    def chown(p, group):
        owners[key(original_stat(p))] = (0, group)

    monkeypatch.setattr(os, "fchown", chown_fd)
    monkeypatch.setattr(shutil, "chown", chown)
    return dict(known=known, extra={}), {"admin.py": "server/app/admin.py"}, {template: b"new"}, 1000


def test_repair_legacy_owners_and_recheck(legacy_tree):
    template = next(iter(legacy_tree[2]))
    local = template.with_name("connect-tls.conf")
    repairs = install.permission_plan(*legacy_tree)
    assert template.stat().st_uid == 1000 and not list(w.STATE.iterdir())
    assert template in repairs and w.ROOT / "infra/scripts/admin.sh" in repairs
    assert (w.ROOT / "server").stat().st_mode & 0o777 == 0o775
    with pytest.raises(RuntimeError, match="Unsafe ownership"):
        w.snapshot([template])
    install.secure_legacy_paths(repairs)
    assert install.permission_plan(*legacy_tree) == {}
    assert template.read_text() == "infra/nginx/connect-homes.conf"
    assert template.stat().st_uid == 0
    assert local.read_text() == "custom" and local.stat().st_uid == 1000
    assert (w.ROOT / "server").stat().st_mode & 0o777 == 0o755
    assert (w.ROOT / "server").stat().st_gid == 333
    assert (w.ROOT / "infra/scripts/admin.sh").stat().st_mode & 0o777 == 0o755
    w.snapshot([template])
    assert len(list(w.STATE.glob("permissions-*.json"))) == 1


@pytest.mark.parametrize("bad", ["changed", "other-user", "symlink", "hardlink", "world-write"])
def test_legacy_repair_refuses_unknown_inputs(legacy_tree, bad):
    path = w.ROOT / "infra/scripts/admin.sh"
    if bad == "changed":
        path.write_text("custom")
    if bad == "other-user":
        legacy_tree = (*legacy_tree[:3], 1111)
    if bad == "world-write":
        path.chmod(0o777)
    if bad == "hardlink":
        os.link(path, w.ROOT / "other")
    if bad == "symlink":
        path.rename(w.ROOT / "other")
        path.symlink_to(w.ROOT / "other")
    with pytest.raises(RuntimeError, match="admin.sh"):
        install.permission_plan(*legacy_tree)
    assert not list(w.STATE.iterdir())


def test_legacy_repair_rechecks_bytes(legacy_tree):
    repairs = install.permission_plan(*legacy_tree)
    path = w.ROOT / "infra/scripts/admin.sh"
    path.write_text("changed")
    with pytest.raises(RuntimeError, match="File changed"):
        install.secure_legacy_paths(repairs)
    assert path.read_text() == "changed" and path.stat().st_uid == 1000


def test_runtime_does_not_set_late_global_hash_directives():
    source = (Path(__file__).parent.parent / "infra/nginx/connect-runtime.conf").read_text()
    assert not any(line.lstrip().startswith("map_hash_") for line in source.splitlines())


def test_preflight_real_nginx_include_order(tmp_path, monkeypatch):
    """The r4 runtime failed only when Nginx parsed the homes file first."""
    import subprocess

    if not shutil.which("nginx"):
        pytest.skip("nginx not installed")
    infra = Path(__file__).parent.parent / "infra/nginx"
    for name in ("RUNTIME", "VHOST", "MAP"):
        monkeypatch.setattr(w, name, tmp_path / name)
    w.MAP.write_bytes((infra / "connect-homes.conf").read_bytes())
    w.RUNTIME.write_bytes((infra / "connect-runtime.conf").read_bytes())
    w.VHOST.write_text("server { listen 127.0.0.1:18080; return 200; }")
    initial = {p: p.read_bytes() for p in (w.MAP, w.RUNTIME, w.VHOST)}
    duplicate = b"map_hash_bucket_size 512;\nmap_hash_max_size 32768;\n" + w.RUNTIME.read_bytes()
    with pytest.raises(subprocess.CalledProcessError):
        install.check_nginx_candidate({w.RUNTIME: duplicate})
    install.check_nginx_candidate({w.RUNTIME: w.RUNTIME.read_bytes()})
    assert initial == {p: p.read_bytes() for p in initial}


def test_ingress_migration_is_scoped_and_repeatable():
    import ingress

    path = Path(__file__).parent.parent / "infra/nginx/connect-tls.conf"
    site = path.read_text()
    old = site.replace(ingress.NEW, ingress.OLD)
    assert old != site and ingress.migrate(old) == ingress.migrate(site) == site
    assert '^/api/hassio_ingress/' in site and 'set $connect_frames DENY;' in site
    with pytest.raises(RuntimeError):
        ingress.migrate(old + ingress.OLD)


def test_active_connect_site(tmp_path, monkeypatch):
    import ingress

    enabled = tmp_path / "sites-enabled"
    enabled.mkdir()
    link = enabled / "connect.conf"
    original = tmp_path / "other.conf"
    original.write_text("unchanged")
    link.symlink_to(original)
    assert ingress.active_site(link, tmp_path) == original
    link.unlink()
    link.write_text("separate site")
    assert ingress.active_site(link, tmp_path) == link
    prefix = f"# configuration file {ingress.ENABLED}:\n"
    monkeypatch.setattr(ingress.subprocess, "check_output", lambda _: (prefix + ingress.OLD).encode())
    with pytest.raises(RuntimeError):
        ingress.verify_loaded()
    monkeypatch.setattr(ingress.subprocess, "check_output", lambda _: (prefix + ingress.NEW).encode())
    ingress.verify_loaded()
