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


if __name__ == "__main__":
    unittest.main()
