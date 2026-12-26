"""Offline regression checks. No system users, services, X display or package manager."""
import contextlib
import io
from pathlib import Path
import runpy
import tempfile
import unittest
from unittest.mock import patch
import subprocess

app = runpy.run_path(str(Path(__file__).with_name("ha-panel.py")))
launch = app["LAUNCH"].encode()
prefix = b"#!/bin/sh\nxset s off\nxset -dpms\nunclutter &\n"
command = b'chromium --noerrdialogs \\\n --disable-infobars \\\n --kiosk "http://ha.test:8123/lovelace/home" \\\n --no-first-run\n'


class Installation(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.files = app["Files"](Path(tmp.name))
        self.files.session.write_bytes(prefix + command)
        self.files.session.chmod(0o750)
        self.stdout = contextlib.redirect_stdout(io.StringIO())
        self.stdout.__enter__()
        self.addCleanup(self.stdout.__exit__, None, None, None)

    def test_bullseye_sources(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            args = app["bullseye_apt"](root)
            self.assertIn("Dir::Etc::sourceparts=-", args)
            self.assertIn(f"Dir::State::lists={root}/lists/", args)
            self.assertIn(f"Dir::Etc::sourcelist={root}/panel.list", args)
            lines = (root / "panel.list").read_text().splitlines()
            self.assertEqual(len(lines), 2)
            self.assertTrue(all("[signed-by=/usr/share/keyrings/debian-archive-keyring.gpg]" in line for line in lines))
            self.assertTrue(lines[0].endswith("https://deb.debian.org/debian bullseye main"))
            self.assertTrue(lines[1].endswith("https://archive.debian.org/debian-security bullseye-security main"))

    def test_apt_error_stops_before_install(self):
        def fake(cmd, **kwargs):
            if cmd[0] == "/usr/bin/dpkg-query":
                return subprocess.CompletedProcess(cmd, 1, stdout=b"")
            self.assertEqual(cmd[-1], "update")
            raise subprocess.CalledProcessError(100, cmd)

        tempdir = tempfile.TemporaryDirectory
        with patch.object(Path, "read_text", return_value="11.11"), \
                patch.object(tempfile, "TemporaryDirectory", side_effect=lambda **kw: tempdir(dir=self.files.home)), \
                patch.object(subprocess, "run", side_effect=fake):
            with self.assertRaises(subprocess.CalledProcessError):
                app["dependencies"]()
        self.assertEqual(list(self.files.home.iterdir()), [self.files.session])

    def test_roundtrip(self):
        f = self.files
        f.inspect()
        self.assertFalse(f.backup.exists())
        f.install(b"one")
        self.assertEqual(f.session.read_bytes(), prefix + launch + b"\n")
        self.assertEqual(f.session.stat().st_mode & 0o777, 0o750)
        self.assertEqual(f.backup.stat().st_mode & 0o777, 0o600)
        self.assertEqual(app["read_json"](f.settings)["url"], "http://ha.test:8123/lovelace/home")
        f.install(b"two", "https://example.test:8443/path")
        self.assertEqual(f.program.read_bytes(), b"two")
        self.assertEqual(f.backup.read_bytes(), prefix + command)
        f.restore()
        f.restore()
        self.assertEqual(f.session.read_bytes(), prefix + command)
        f.install(b"three")
        self.assertEqual(app["read_json"](f.settings)["url"], "https://example.test:8443/path")

    def test_refuse_ambiguous(self):
        for source in [prefix, prefix + command * 2, b"chromium --kiosk localhost && reboot\n",
                       b"chromium --kiosk http://example.test\nif\n"]:
            self.files.session.write_bytes(source)
            with self.assertRaises(ValueError):
                self.files.install(b"one")
            self.assertEqual(self.files.session.read_bytes(), source)
            self.assertFalse(self.files.backup.exists())

    def test_keep_local_edits(self):
        f = self.files
        f.install(b"one")
        edited = f.session.read_bytes() + b"# edit\n"
        f.session.write_bytes(edited)
        with self.assertRaises(ValueError):
            f.install(b"two")
        with self.assertRaises(ValueError):
            f.restore()
        self.assertEqual(f.session.read_bytes(), edited)

    def test_shell_forms(self):
        for command in [b"exec /usr/bin/chromium --kiosk http://host:8123 >/dev/null 2>&1\n",
                        b"chromium-browser --kiosk \"$HA_URL\"\n",
                        b"while true; do\n  chromium --kiosk http://host:8123\n sleep 3\ndone\n"]:
            changed = app["replace_browser"](prefix + command)[0]
            self.assertIn(launch, changed)
            app["syntax_test"](changed)

    def test_address(self):
        address = app["address"]
        self.assertEqual(address("ha.local:8123"), "http://ha.local:8123")
        self.assertEqual(address("https://[::1]:8443/test"), "https://[::1]:8443/test")
        for value in ["file:///etc/hosts", "http://user:pass@ha", "", "a b", "https://a:100000", "javascript:alert(1)"]:
            with self.assertRaises(ValueError):
                address(value)


class Graphics(unittest.TestCase):
    def test_only_known_options(self):
        with tempfile.TemporaryDirectory() as d:
            files = app["Files"](Path(d))
            original = command.replace(b"--no-first-run", b"--use-gl=egl --other-option --enable-zero-copy")
            app["atomic"](files.backup, prefix + original)
            flags = app["previous_graphics"](files)
            self.assertEqual(flags, ["--use-gl=egl", "--enable-zero-copy"])
            self.assertEqual(app["graphics_flags"]("normal", flags), [])
            self.assertNotIn("--use-gl=egl", app["graphics_flags"]("cpu", flags))
            self.assertIn("--disable-gpu", app["graphics_flags"]("cpu", flags))
            self.assertIn("--use-gl=egl", app["graphics_flags"]("fast", flags))
            self.assertNotIn("--other-option", app["graphics_flags"]("fast", ["--other-option"]))

    def test_gpu_label(self):
        gpu = {"featureStatus": {"gpu_compositing": "enabled"},
               "auxAttributes": {"glRenderer": "Mesa llvmpipe (LLVM)"}}
        self.assertIn("CPU", app["gpu_summary"]({"gpu": gpu}))
        gpu["auxAttributes"]["glRenderer"] = "Mali-T720"
        self.assertIn("GPU", app["gpu_summary"]({"gpu": gpu}))
        self.assertIn("не определено", app["gpu_summary"]({}))

    def test_optional_cached_apk(self):
        import os
        import zipfile
        if not os.environ.get("TEST_PANEL_APK"):
            self.skipTest("Укажите TEST_PANEL_APK для проверки APK")
        apk = Path(os.environ["TEST_PANEL_APK"])
        self.assertEqual(app["digest"](apk.read_bytes()), app["APK_HASH"])
        with zipfile.ZipFile(apk) as z:
            code = z.read("assets/house.js")
        full = app["adapt"]("house.js", code, False)
        light = app["adapt"]("house.js", code, True)
        self.assertIn(b"syncFamily(this);", full)
        self.assertNotIn(b"syncFamily(this);", light)
        self.assertIn(b"this.opiLast", light)
        for text in [light, full]:
            subprocess.run(["node", "--check"], input=text, check=True)


class Releases(unittest.TestCase):
    def setUp(self):
        root = Path(__file__).parent
        self.program = (root / "ha-panel.py").read_bytes()
        self.meta = app["read_json"](root / "update.json")
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.files = app["Files"](Path(tmp.name))
        self.folder = self.files.data / "updates"
        self.env = app["supervise"].__globals__

    def test_signature(self):
        app["verify"](self.program, self.meta)
        altered = self.program + b"\n"
        with self.assertRaises(ValueError):
            app["verify"](altered, dict(self.meta, sha256=app["digest"](altered)))

    def test_signed_upgrade(self):
        def download(name, limit):
            return Path(__file__).with_name(name).read_bytes()[:limit]
        with patch.dict(self.env, fetch=download):
            self.assertIn("последняя", app["stage_update"](self.folder))
            with patch.dict(self.env, VERSION="1.0.1"):
                self.assertIn("Готова", app["stage_update"](self.folder))
                self.assertEqual(app["release"](self.folder, "next", "1.0.1")[0], self.program)
                self.assertIsNone(app["release"](self.folder, "next", app["VERSION"]))

    def test_trial_and_fallback(self):
        from unittest.mock import Mock
        program = self.program
        # Simulate the old launcher and a new process that exits before declaring readiness.
        for successful in (False, True):
            with self.subTest(successful=successful):
                app["atomic"](self.folder / "next.py", program)
                app["write_json"](self.folder / "next.json", self.meta)
                def spawn(cmd):
                    trial = cmd[-2].endswith("running.py")
                    if successful and trial:
                        app["atomic"](self.folder / "ready", b"ok")
                    proc = Mock()
                    proc.poll.return_value = None if successful and trial else 1
                    proc.wait.return_value = 0
                    return proc
                with patch.dict(self.env, VERSION="1.0.1"), patch.object(subprocess, "Popen", side_effect=spawn) as child:
                    # Signature verification with the real OpenSSL binary is covered separately.
                    with patch.dict(self.env, verify=lambda p, m: self.assertEqual(program, p)):
                        self.assertEqual(app["supervise"](self.files), 0)
                    self.assertEqual(child.call_count, 1 if successful else 2)
                    self.assertFalse((self.folder / "next.json").exists())
                    self.assertEqual((self.folder / "active.json").exists(), successful)
                    if not successful:
                        self.assertEqual((self.folder / "rejected").read_text(), self.meta["sha256"])

    def test_asset_isolation(self):
        from unittest.mock import Mock
        browser = object.__new__(app["Kiosk"])
        browser.assets = {"/boilernaya-android/index.html": ("text/html", b"demo")}
        browser.home = app["origin"]("https://HA.test:443/lovelace")
        browser.call = Mock()
        for host, result in [("https://ha.test", "fulfill"), ("http://ha.test", "continue"),
                             ("https://ha.test:8443", "continue"), ("https://example.test", "continue")]:
            browser.serve(dict(requestId="1", request=dict(url=host+"/boilernaya-android/index.html?auth_callback=1")))
            self.assertEqual(browser.call.call_args[0][0], "Fetch." + result + "Request")


if __name__ == "__main__":
    unittest.main()
