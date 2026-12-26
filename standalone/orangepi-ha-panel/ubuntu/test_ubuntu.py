"""Offline regression checks. No system users, services, X display or package manager."""
from pathlib import Path
import runpy
import tempfile
import unittest
from unittest.mock import patch
import subprocess

app = runpy.run_path(str(Path(__file__).with_name("ha-panel.py")))


class Ubuntu(unittest.TestCase):
    def test_existing_kiosk(self):
        plan = app["display_plan"]
        session = "/user.slice/user-1000.slice/session-3.scope"
        service = "/system.slice/chromium-kiosk.service"
        self.assertEqual(plan({session}, "", True, True), [])
        self.assertEqual(plan({service}, "", False, True), ["chromium-kiosk.service"])
        self.assertEqual(plan({session, service}, "lightdm.service", False, True),
                         ["chromium-kiosk.service", "lightdm.service"])
        for group, replace in [(session, False), (service, False), (session, True),
                               ("/system.slice/ssh.service", True), ("/other.slice/kiosk.service", True)]:
            with self.assertRaises(ValueError):
                plan({group}, "", False, replace)

    def test_switch_and_restore(self):
        env = app["configure_console"].__globals__
        root = self.files.home
        state = dict(gated=["browser.service"])
        tty = root / "getty@tty1.service.d/zz-moy-dom.conf"
        old = tty.with_name("autologin.conf")
        app["atomic"](old, b"old")
        with patch.dict(env, GATE=root, TTY=tty, WANT=root/"getty.target.d/zz-moy-dom.conf",
                        MARKER=root/"marker"), patch.object(subprocess, "run") as call, \
                patch.object(subprocess, "check_output") as cmd:
            gate = app["gate_path"]("browser.service")
            cmd.return_value = "other"
            with self.assertRaises(ValueError):
                app["configure_console"](state, True)
            self.assertFalse(tty.exists() or gate.exists() or env["MARKER"].exists())
            cmd.return_value = "/sbin/agetty --autologin moydom-panel --noclear"
            for unused in range(2):
                app["configure_console"](state, True)
                self.assertEqual(gate.read_bytes(), app["CONDITION"])
                self.assertEqual(tty.read_bytes(), app["GETTY"])
                self.assertTrue(env["MARKER"].exists())
            app["configure_console"](state, False)
            self.assertFalse(tty.exists() or gate.exists() or env["MARKER"].exists())
            self.assertEqual(old.read_bytes(), b"old")
            for operation in call.call_args_list:
                self.assertEqual(operation.args[0], ["systemctl", "daemon-reload"])

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.files = app["Files"](Path(tmp.name))

    def test_platform(self):
        system = {"ID": "ubuntu", "VERSION_ID": "26.04"}
        with patch.object(Path, "is_dir", return_value=True):
            app["platform_check"](system, "arm64")
            for other, arch in [(dict(system, ID="debian"), "arm64"), (system, "armhf"),
                                (dict(system, VERSION_ID="24.04"), "arm64")]:
                with self.assertRaises(ValueError):
                    app["platform_check"](other, arch)

    def test_desktop(self):
        with patch.object(subprocess, "check_output", side_effect=["2", "wayland", "user", "alice"]):
            self.assertEqual(app["desktop_user"](), "alice")
        with patch.object(subprocess, "check_output", side_effect=["2", "wayland", "greeter"]):
            with self.assertRaises(ValueError):
                app["desktop_user"]()

    def test_only_own_files(self):
        for file in [self.files.desktop, self.files.launcher]:
            app["session_file"](file, app["DESKTOP"])
            app["session_file"](file, app["DESKTOP"])
            app["session_file"](file, app["DESKTOP"], remove=True)
            self.assertFalse(file.exists())
            file.write_bytes(b"custom")
            for remove in [True, False]:
                with self.assertRaises(ValueError):
                    app["session_file"](file, app["DESKTOP"], remove=remove)
            self.assertEqual(file.read_bytes(), b"custom")

    def test_profile(self):
        with patch.dict(app["prepare"].__globals__, gtk_modules=lambda: None, resources=lambda *args: {}):
            app["prepare"](self.files, "")
            self.assertEqual(app["read_json"](self.files.settings), {"profile": "cpu", "home": True})
            app["prepare"](self.files, "ha.local:8123")
            app["prepare"](self.files, "")
            self.assertEqual(app["read_json"](self.files.settings)["url"], "http://ha.local:8123")
        self.assertIn("--disable-gpu", app["graphics_flags"]("cpu"))
        self.assertNotIn("--force-prefers-reduced-motion", app["graphics_flags"]("cpu"))

    def test_shell(self):
        for script in ("SESSION", "CONSOLE"):
            subprocess.run(["/bin/sh", "-n"], input=app[script], check=True)

    def test_feed(self):
        self.assertTrue(app["FEED"].endswith("/orangepi-ha-panel/ubuntu/"))
        self.assertNotIn("sudo", app["SESSION"].decode())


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
            return Path(__file__).with_name(name.split("?")[0]).read_bytes()[:limit]
        with patch.dict(self.env, fetch=download):
            self.assertIn("последняя", app["stage_update"](self.folder))
            with patch.dict(self.env, VERSION="2.0.0"):
                self.assertIn("Готова", app["stage_update"](self.folder))
                self.assertEqual(app["release"](self.folder, "next", "2.0.0")[0], self.program)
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
                with patch.dict(self.env, VERSION="2.0.0"), patch.object(subprocess, "Popen", side_effect=spawn) as child:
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
