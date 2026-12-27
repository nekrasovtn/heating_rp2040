"""Offline checks with a fake service. No changes to the host's systemd or /run."""
from contextlib import ExitStack
from pathlib import Path
from unittest.mock import patch, call
from zipfile import ZipFile
from types import SimpleNamespace
import tempfile
import unittest

import probe

real_restart = probe.restart


class Check(unittest.TestCase):
    def setUp(self):
        stack = ExitStack()
        self.addCleanup(stack.close)
        base = Path(stack.enter_context(tempfile.TemporaryDirectory()))
        cache, folder = base / "cache", base / "units"
        cache.mkdir()
        folder.mkdir()
        self.ready = base / "ready"
        self.ready.write_text("0.6.30")
        self.drop = folder / "test.conf"
        self.dom = folder / "dom.conf"
        self.archive = Path(__file__).with_name("panel-check.pyz")
        stack.enter_context(patch.object(probe.sys, "argv", [str(self.archive)]))
        stack.enter_context(patch.multiple(probe, DIR=folder, CACHE=cache,
            COMPOSE=self.drop, DOM=self.dom, OLD=folder / "legacy", READY=self.ready,
            FILES={}, active=lambda service:service == probe.SERVICE,
            ctl=lambda *args,**kw: SimpleNamespace(returncode=0), supports_composition=lambda:True))
        self.restart = stack.enter_context(patch.object(probe,"restart"))
        # Only the root-ownership check is simulated during file operations.
        stat = Path.stat
        def fake(path, *args, **kw):
            result = stat(path, *args, **kw)
            if path in (cache,folder):
                return SimpleNamespace(st_uid=0,st_mode=result.st_mode)
            return result
        stack.enter_context(patch.object(Path, "stat", fake))

    def test_isolation(self):
        probe.change("compose")
        self.assertIn("WLR_SCENE_DISABLE_DIRECT_SCANOUT=1",self.drop.read_text())
        self.assertFalse(self.dom.exists())
        probe.change("compose")
        self.restart.assert_called_once_with((True,None))
        probe.change("dom")
        self.assertEqual(probe.state(),(True,"methods30.json"))
        self.assertEqual((probe.CACHE/"methods30.json").read_bytes(),probe.payload("methods30.json"))
        probe.change("compose")
        self.assertEqual(probe.state(),(True,None))
        probe.change("undo")
        self.assertEqual(probe.state(),(False,None))
        self.assertEqual(self.restart.call_count,4)

    def test_previous_uis(self):
        for v in ("0.6.28","0.6.29"):
            self.ready.write_text(v)
            probe.change("dom")
            self.assertEqual(probe.state(),(False,"methods.json"))
            probe.change("undo")

    def test_unknown_ui(self):
        self.ready.write_text("0.6.31")
        probe.change("compose")
        with self.assertRaises(RuntimeError):
            probe.change("dom")
        self.assertEqual(probe.state(),(True,None))
        self.restart.assert_called_once()

    def test_unavailable_runtime(self):
        for service in ("moy-panel.service","moy-wayland-return.timer","moy-wayland-recover.service"):
            with patch.object(probe,"active",lambda name:name in (service,probe.SERVICE)):
                with self.assertRaises(RuntimeError):
                    probe.change("compose")
        with patch.object(probe,"supports_composition",lambda:False):
            with self.assertRaises(RuntimeError):
                probe.change("compose")
        self.restart.assert_not_called()

    def test_unknown_dropin(self):
        self.drop.write_text("user config")
        with self.assertRaises(RuntimeError):
            probe.change("undo")
        self.assertEqual(self.drop.read_text(),"user config")

    def test_restore(self):
        probe.change("compose")
        self.restart.side_effect=[RuntimeError("test"),None]
        with self.assertRaises(RuntimeError):
            probe.change("dom")
        self.assertEqual(probe.state(),(True,None))
        self.assertEqual(self.restart.call_args_list[-1],call((True,None)))

    def test_counts_only(self):
        log = ("panfrost GPU fault\n[drm] crtc flip_done timed out\n"
               "hdmi HPD disconnect\n[drm] initialized\n[backend/drm/abc] failed\n"
               "Mali-G31 (Panfrost)\nUnrelated service failure\n")
        self.assertEqual(probe.counts(log), (1, 2, 1))
        with patch.object(probe.subprocess, "run", return_value=SimpleNamespace(stdout=log.encode())), \
                patch("builtins.print") as output:
            probe.diagnostics()
            output.assert_called_once_with("За 2 мин · сообщения об ошибках GPU 1 · вывода DRM 2 · события HDMI 1")

    def test_restart_budget(self):
        with patch.object(probe, "ctl") as ctl, patch.object(probe, "live") as live:
            real_restart((True, None))
            self.assertEqual(ctl.call_args_list, [call("reset-failed", probe.SERVICE),
                                                  call("restart", probe.SERVICE)])
            live.assert_called_once_with((True, None))

    def test_bundle(self):
        with ZipFile(self.archive) as z:
            self.assertEqual(z.read("__main__.py"),Path(probe.__file__).read_bytes())
            self.assertIn(b"d38ca7d2ff7d34f74f65efce04344d1f57576756f21250536ca59d1a52c9c134",
                          z.read("methods30.json"))


if __name__ == "__main__":
    unittest.main()
