"""Offline checks with a fake service. No changes to the host's systemd or /run."""
from contextlib import ExitStack
from pathlib import Path
from unittest.mock import patch, call
from zipfile import ZipFile
from types import SimpleNamespace
import tempfile
import unittest

import probe
import scanout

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
        self.saved = base / "etc" / "93-moy-linear.conf"
        self.dom = folder / "dom.conf"
        self.archive = Path(__file__).with_name("panel-check.pyz")
        stack.enter_context(patch.object(probe.sys, "argv", [str(self.archive)]))
        stack.enter_context(patch.multiple(probe, DIR=folder, CACHE=cache, SAVED=self.saved,
            COMPOSE=self.drop, DOM=self.dom, OLD=folder / "legacy", READY=self.ready,
            FILES={}, active=lambda service:service == probe.SERVICE,
            ctl=lambda *args,**kw: SimpleNamespace(returncode=0), supports=lambda flag:True))
        self.restart = stack.enter_context(patch.object(probe,"restart"))
        # Only the root-ownership check is simulated during file operations.
        stat = Path.stat
        def fake(path, *args, **kw):
            result = stat(path, *args, **kw)
            if path in (cache,folder,self.saved.parent,self.saved):
                return SimpleNamespace(st_uid=0,st_mode=result.st_mode,st_ino=result.st_ino)
            return result
        stack.enter_context(patch.object(Path, "stat", fake))

    def test_isolation(self):
        probe.change("compose")
        self.assertIn("WLR_SCENE_DISABLE_DIRECT_SCANOUT=1",self.drop.read_text())
        self.assertFalse(self.dom.exists())
        probe.change("compose")
        self.restart.assert_called_once_with((probe.FLAG,None))
        probe.change("dom")
        self.assertEqual(probe.state(),(probe.FLAG,"methods30.json"))
        self.assertEqual((probe.CACHE/"methods30.json").read_bytes(),probe.payload("methods30.json"))
        probe.change("compose")
        self.assertEqual(probe.state(),(probe.FLAG,None))
        probe.change("undo")
        self.assertEqual(probe.state(),(None,None))
        self.assertEqual(self.restart.call_count,4)

    def test_previous_uis(self):
        for v in ("0.6.28","0.6.29"):
            self.ready.write_text(v)
            probe.change("dom")
            self.assertEqual(probe.state(),(None,"methods.json"))
            probe.change("undo")

    def test_unknown_ui(self):
        self.ready.write_text("0.6.31")
        probe.change("compose")
        with self.assertRaises(RuntimeError):
            probe.change("dom")
        self.assertEqual(probe.state(),(probe.FLAG,None))
        self.restart.assert_called_once()

    def test_unavailable_runtime(self):
        for service in ("moy-panel.service","moy-wayland-return.timer","moy-wayland-recover.service"):
            with patch.object(probe,"active",lambda name:name in (service,probe.SERVICE)):
                with self.assertRaises(RuntimeError):
                    probe.change("compose")
        with patch.object(probe,"supports",lambda flag:False):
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
        self.assertEqual(probe.state(),(probe.FLAG,None))
        self.assertEqual(self.restart.call_args_list[-1],call((probe.FLAG,None)))

    def test_counts_only(self):
        log = ("panfrost GPU fault\n[drm] crtc flip_done timed out\n"
               "hdmi HPD disconnect\n[drm] initialized\n[backend/drm/abc] failed\n"
               "Mali-G31 (Panfrost)\nUnrelated service failure\n")
        self.assertEqual(probe.counts(log), (1, 2, 1, 0))
        with patch.object(probe.subprocess, "run", return_value=SimpleNamespace(stdout=log.encode())), \
                patch("builtins.print") as output:
            probe.diagnostics()
            output.assert_called_once_with("За 2 мин · сообщения об ошибках GPU 1 · вывода DRM 2 · события HDMI 1 · чтение EDID 0")

    def test_restart_budget(self):
        with patch.object(probe, "ctl") as ctl, patch.object(probe, "live") as live:
            real_restart((probe.FLAG, None))
            self.assertEqual(ctl.call_args_list, [call("reset-failed", probe.SERVICE),
                                                  call("restart", probe.SERVICE)])
            live.assert_called_once_with((probe.FLAG, None))

    def test_actual_log(self):
        startup = ("[ERROR] [wlr] [backend/drm/util.c:65] Failed to parse EDID\n"
                   "Wayland card1-HDMI-A-1 {'width': 1920, 'height': 1200, 'refresh': 59999}\n"
                   "Screen ready 0.6.30 direct scan-out: None")
        self.assertEqual(probe.counts(startup), (0, 0, 0, 1))
        self.assertEqual(probe.counts("[backend/drm/atomic.c:79] HDMI-A-1: atomic commit failed"),
                         (0, 1, 0, 0))

    def test_formats(self):
        fb = scanout.FB2()
        fb.modifier = 0x0800000000000061
        self.assertEqual(scanout.layout(fb), "неизвестен")
        fb.flags = scanout.DRM_MODE_FB_MODIFIERS
        self.assertEqual(scanout.layout(fb), "AFBC")
        fb.modifier = 0x0810000000000001
        self.assertNotEqual(scanout.layout(fb), "AFBC")
        fb.modifier = 0
        self.assertEqual(scanout.layout(fb), "LINEAR")

    def test_edid_and_timings(self):
        self.assertEqual(scanout.edid_status(b""), "пусто")
        edid = bytearray(scanout.HEADER + bytes(120))
        self.assertIn("ошибка", scanout.edid_status(edid))
        edid[-1] = -sum(edid) % 256
        self.assertIn("в порядке", scanout.edid_status(edid))
        edid[126] = 1
        self.assertIn("блоки", scanout.edid_status(edid))
        mode = scanout.Mode(width=1920, height=1200, clock=168500, ht=2200, vt=1245)
        self.assertIn("61.519", scanout.timing_text(mode.timing()))

    @staticmethod
    def snapshot(*formats, samples=16, clk=168500):
        timing = scanout.Mode(width=1920, height=1200, clock=clk, ht=2200, vt=1245).timing()
        frames = frozenset((fmt, 1920, 1200, "XR24") for fmt in formats)
        return scanout.Snapshot("card1-HDMI-A-1", timing, (), "пусто", frames, samples)

    def test_no_afbc_no_changes(self):
        for snapshot in (None, self.snapshot("LINEAR"), self.snapshot("неизвестен"),
                         self.snapshot("AFBC", samples=2)):
            with patch.object(scanout, "inspect", return_value=snapshot), patch.object(probe, "live"):
                probe.change("display")
                self.assertEqual(probe.state(), (None, None))
        self.restart.assert_not_called()

    def test_linear_switch_and_undo(self):
        with patch.object(scanout, "inspect", side_effect=[self.snapshot("LINEAR", "AFBC"),
                self.snapshot("LINEAR"), self.snapshot("LINEAR")]), patch.object(probe, "live"):
            probe.change("display")
            self.assertEqual(self.drop.read_text(), "[Service]\nEnvironment=WLR_DRM_NO_MODIFIERS=1\n")
            probe.change("display")
            self.restart.assert_called_once_with((probe.LINEAR, None))
            self.assertFalse(self.dom.exists())
            probe.change("undo")
            self.assertEqual(probe.state(), (None, None))

    def test_linear_preserves_mode(self):
        for after in (None, self.snapshot("AFBC"), self.snapshot("LINEAR", samples=1),
                      self.snapshot("LINEAR", clk=154000), self.snapshot("LINEAR", "AFBC")):
            with patch.object(scanout, "inspect", side_effect=[self.snapshot("AFBC"), after]), \
                    patch.object(probe, "live"), self.assertRaises(RuntimeError):
                probe.change("display")
            self.assertEqual(probe.state(), (None, None))
            self.assertEqual(self.restart.call_args_list[-1], call((None, None)))

    def test_display_not_stacked(self):
        for action in ("compose", "dom"):
            probe.change(action)
            before = probe.state()
            with self.assertRaises(RuntimeError):
                probe.change("display")
            self.assertEqual(probe.state(), before)
            probe.change("undo")

    def loaded(self, *args, **kwargs):
        value = ""
        if "--property=Environment" in args:
            value = "HOME=/var/lib/moy-dom-os " + probe.LINEAR
        if "--property=DropInPaths" in args:
            value = str(self.saved)
        return SimpleNamespace(returncode=0, stdout=value)

    def test_keep_without_restart_and_dom_undo(self):
        probe.create(self.drop, probe.DROPINS[probe.LINEAR])
        with patch.object(scanout, "inspect", return_value=self.snapshot("LINEAR")), \
                patch.object(probe, "live"), patch.object(probe, "ctl", side_effect=self.loaded):
            probe.change("keep")
            self.assertTrue(probe.saved())
            self.assertFalse(self.drop.exists())
            self.assertIn(b"Environment=WLR_DRM_NO_MODIFIERS=1", self.saved.read_bytes())
            self.assertNotIn(b"WLR_SCENE_DISABLE", self.saved.read_bytes())
            inode = self.saved.stat().st_ino
            probe.change("keep")
            self.assertEqual(self.saved.stat().st_ino, inode)
            probe.change("undo")
            self.restart.assert_not_called()
            self.assertTrue(probe.saved())
            probe.change("dom")
            self.assertEqual(probe.state(), (None,"methods30.json"))
            probe.change("undo")
            self.assertEqual(probe.state(), (None,None))
            self.assertTrue(probe.saved())
            self.assertFalse(self.drop.exists())
            with self.assertRaises(RuntimeError):
                probe.change("compose")
            probe.change("forget")
            probe.change("forget")
            self.assertFalse(probe.saved())
            self.assertEqual(self.restart.call_count,3)

    def test_keep_guarded(self):
        with self.assertRaises(RuntimeError):
            probe.change("keep")
        probe.create(self.drop, probe.DROPINS[probe.LINEAR])
        for snapshot in (None, self.snapshot("AFBC"), self.snapshot("LINEAR",samples=7),
                         self.snapshot("LINEAR", "AFBC")):
            with patch.object(scanout, "inspect", return_value=snapshot), \
                    patch.object(probe, "live"), self.assertRaises(RuntimeError):
                probe.change("keep")
            self.assertFalse(self.saved.exists())
            self.assertEqual(probe.state(), (probe.LINEAR,None))
        self.restart.assert_not_called()

    def test_keep_reload_rollback(self):
        probe.create(self.drop, probe.DROPINS[probe.LINEAR])
        with patch.object(scanout, "inspect", return_value=self.snapshot("LINEAR")), \
                patch.object(probe, "live"), patch.object(probe, "ctl",
                return_value=SimpleNamespace(returncode=0, stdout="")), self.assertRaises(RuntimeError):
            probe.change("keep")
        self.assertFalse(self.saved.exists())
        self.assertEqual(probe.state(), (probe.LINEAR,None))
        self.restart.assert_not_called()

    def test_unknown_persistent_file(self):
        self.saved.parent.mkdir()
        self.saved.write_text("custom")
        for action in ("keep","forget"):
            with self.assertRaises(RuntimeError):
                probe.change(action)
        self.assertEqual(self.saved.read_text(), "custom")
        self.restart.assert_not_called()

    def test_live_saved_with_dom_after_reboot(self):
        probe.write_saved()
        contents = [b"LANG=C.UTF-8\0WLR_DRM_NO_MODIFIERS=1\0", probe.payload("methods30.json")]
        with patch.object(probe, "ctl", return_value=SimpleNamespace(stdout="123")), \
                patch.object(Path, "read_bytes", side_effect=[contents[0], probe.SAVED_DATA, contents[1]]):
            probe.live((None,"methods30.json"))
        with patch.object(probe, "ctl", return_value=SimpleNamespace(stdout="123")), \
                patch.object(Path, "read_bytes", side_effect=[b"LANG=C\0", probe.SAVED_DATA]), \
                self.assertRaises(RuntimeError):
            probe.live((None,None))

    def test_quick_preserves_saved_output_and_original_dom(self):
        probe.write_saved()
        probe.change("dom")
        old = self.dom.read_bytes()
        probe.change("quick")
        self.assertEqual(probe.state(), (None,"quick30.json"))
        self.assertTrue(probe.saved())
        self.assertFalse(self.drop.exists())
        probe.change("quick")
        self.assertEqual(self.restart.call_count,2)
        probe.change("dom")
        self.assertEqual(self.dom.read_bytes(),old)
        self.assertTrue(probe.saved())

    def test_quick_guards(self):
        self.ready.write_text("0.6.29")
        probe.change("dom")
        with self.assertRaises(RuntimeError):
            probe.change("quick")
        self.assertEqual(probe.state(), (None,"methods.json"))
        self.ready.write_text("0.6.30")
        probe.change("dom")
        self.restart.side_effect=[RuntimeError("test"),None]
        with self.assertRaises(RuntimeError):
            probe.change("quick")
        self.assertEqual(probe.state(), (None,"methods30.json"))

    def test_quick_build(self):
        import json
        with ZipFile(self.archive) as z:
            rules = json.loads(z.read("quick30.json"))
            baseline = json.loads(z.read("methods30.json"))
        edits = {row[0]:row[4] for row in rules}
        for name,_,_,_,original in baseline:
            self.assertEqual(edits[name][:len(original)],original)
        self.assertIn(["animation:enter .29s","animation:enter .145s"],edits["Transitions"])
        self.assertIn(["duration:155,easing:", "duration:77.5,easing:"],edits["Exit"])
        self.assertIn(Path(__file__).with_name("quick.js").read_text(),edits["Response"][0][1])

    def test_quick2_preserves_saved_output_and_switches_back(self):
        probe.write_saved()
        probe.change("quick")
        original = self.dom.read_bytes()
        probe.change("quick2")
        self.assertEqual(probe.state(), (None, probe.QUICK2))
        self.assertTrue(probe.saved())
        self.assertFalse(self.drop.exists())
        probe.change("quick2")
        self.assertEqual(self.restart.call_count, 2)
        probe.change("quick")
        self.assertEqual(self.dom.read_bytes(), original)
        self.assertTrue(probe.saved())

    def test_quick2_failure_reverts_to_quick1(self):
        probe.configure((probe.LINEAR, probe.QUICK))
        self.restart.side_effect = [RuntimeError("test"), None]
        with self.assertRaises(RuntimeError):
            probe.change("quick2")
        self.assertEqual(probe.state(), (probe.LINEAR, probe.QUICK))
        self.restart.assert_called_with((probe.LINEAR, probe.QUICK))
        self.ready.write_text("0.6.31")
        with self.assertRaises(RuntimeError):
            probe.change("quick2")
        self.assertEqual(self.restart.call_count, 2)
        self.assertEqual(probe.state(), (probe.LINEAR, probe.QUICK))

    def test_quick2_bundle(self):
        import json
        from hashlib import sha256
        with ZipFile(self.archive) as z:
            rules = json.loads(z.read(probe.QUICK2))
            previous = z.read(probe.QUICK)
        # Already active files in /run must still match on upgrade and rollback.
        self.assertEqual(sha256(previous).hexdigest(),
                         "0eb2e206d7eb8d4fa2ca940e360c804446e2b86861ada49a336ba4f5b45685b8")
        edits = {row[0]: dict(row[4]) for row in rules}
        for name, _, _, _, old in json.loads(previous):
            if name not in ("Transitions", "Response", "Exit", "Dialog"):
                self.assertEqual(edits[name], dict(old))
        self.assertEqual(edits["Transitions"]["animation:enter .29s"], "animation:enter .1s")
        self.assertEqual(edits["Exit"]["duration:155,easing:"], "duration:60,easing:")
        self.assertEqual(edits["Dialog"]["duration:290,easing:"], "duration:100,easing:")
        hook = edits["Response"]["class DomApplication extends HTMLElement {"]
        for name in ("quick.js", "quick2.js"):
            self.assertIn(Path(__file__).with_name(name).read_text(), hook)

    def test_bundle(self):
        with ZipFile(self.archive) as z:
            self.assertEqual(z.read("__main__.py"),Path(probe.__file__).read_bytes())
            self.assertEqual(z.read("scanout.py"), Path(scanout.__file__).read_bytes())
            self.assertIn(b"d38ca7d2ff7d34f74f65efce04344d1f57576756f21250536ca59d1a52c9c134",
                          z.read("methods30.json"))


if __name__ == "__main__":
    unittest.main()
