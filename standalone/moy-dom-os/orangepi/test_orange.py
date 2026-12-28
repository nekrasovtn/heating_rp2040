"""No live services. Rehearse activation with the real old .xsession installer."""
import ast
from contextlib import ExitStack
from hashlib import sha256
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from zipfile import ZipFile

import orange as op

BUNDLE = Path(__file__).with_name('orange-quick2.pyz').resolve()


class TestPanel(unittest.TestCase):
    def setUp(self):
        stack = ExitStack()
        self.addCleanup(stack.close)
        self.root = root = Path(stack.enter_context(tempfile.TemporaryDirectory()))
        self.units = root/'units'
        drop = self.units/'getty@tty1.service.d/91-moy-opi.conf'
        drop.parent.mkdir(parents=True)
        self.bootid = root/'boot-id'
        self.bootid.write_text('first')
        self.base = root/'installation'
        self.base.mkdir()
        self.drm = root/'drm'
        self.hdmi = self.drm/'card0-HDMI-A-1'
        self.hdmi.mkdir(parents=True)
        (self.hdmi/'status').write_text('connected\n')
        (self.hdmi/'modes').write_text('1920x1200\n')
        self.up = {op.OLD}
        self.calls = []
        stack.enter_context(patch.multiple(op, BASE=self.base, PROGRAM=self.base/'orange-quick2.pyz',
            ONCE=self.base/'trial', KEEP=self.base/'confirmed', SELECTED=root/'selected', READY=root/'ready',
            UNITS=self.units, DROP=drop, BOOT_ID=self.bootid, DRM=self.drm, BUNDLE=BUNDLE, system=self.ctl,
            active=self.up.__contains__, trusted_dir=lambda p: None))
        stack.enter_context(patch.object(op.os, 'sync'))
        stack.enter_context(patch.object(op.time, 'sleep'))
        stack.enter_context(patch.object(op, 'check_files', self.check_content))

    def check_content(self, files):
        for file, data in files.items():
            if file.is_symlink() or file.exists() and file.read_bytes() != data:
                raise RuntimeError('Conflict')

    def ctl(self, *args, **kwargs):
        self.calls.append(args)
        if 'start' in args:
            self.up.update(args[args.index('start')+1:])
        if 'stop' in args:
            self.up.difference_update(args[1:])
        if op.PANEL in self.up:
            self.up.add(op.SEAT)
        return SimpleNamespace(stdout=str(op.DROP) if 'DropInPaths' in args else 'loaded',returncode=0)

    def arm(self):
        op.PROGRAM.write_bytes(BUNDLE.read_bytes())
        op.DROP.write_bytes(op.unit_files()[op.DROP])
        op.ONCE.write_bytes(self.bootid.read_bytes())

    def trial(self):
        self.arm()
        self.up.clear()
        self.bootid.write_text('second')
        op.boot()
        self.assertIn(op.GUARD,self.up)
        self.assertIn(op.PANEL,self.up)
        self.assertIn(op.UPDATE,self.up)
        self.assertEqual(op.SELECTED.read_text(),'MOY_OUTPUT=card0-HDMI-A-1\n')

    def test_install_failure_success_and_repeat(self):
        def fake_packages(work, root):
            root.mkdir()
        runtime = self.base/'runtime'
        store = self.root/'releases'
        store.mkdir()
        with patch.dict(sys.modules, {'debian':SimpleNamespace(packages=fake_packages)}), \
                patch.multiple(op, RUNTIME=runtime, STORE=store, check=lambda:'', identities=lambda **kw:[1,2],
                               prepare=lambda *a:None), patch.object(op,'validate') as validate:
            validate.side_effect = RuntimeError('invalid Chromium')
            with self.assertRaises(RuntimeError):
                op.install()
            self.assertFalse(op.DROP.exists())
            self.assertFalse(op.PROGRAM.exists())
            self.assertFalse(op.ONCE.exists())
            self.assertEqual(self.up,{op.OLD})
            validate.side_effect = None
            op.install()
            op.install()
            self.assertTrue(op.DROP.exists())
            self.assertTrue(op.ONCE.exists())
            self.assertEqual(self.up,{op.OLD})
            self.assertEqual(op.PROGRAM.read_bytes(),BUNDLE.read_bytes())
            self.assertEqual(op.DROP.read_bytes(),op.unit_files()[op.DROP])
            op.undo()
            self.assertFalse(op.ONCE.exists())
            self.assertFalse(op.DROP.exists())
            self.assertEqual(self.up,{op.OLD})

    def test_bad_ready_never_confirms(self):
        self.trial()
        op.READY.symlink_to(op.BOOT_ID)
        with self.assertRaises(RuntimeError):
            op.keep()
        op.READY.unlink()
        op.READY.write_text("invalid")
        with self.assertRaises(RuntimeError):
            op.keep()
        self.assertIn(op.GUARD,self.up)
        self.assertFalse(op.KEEP.exists())

    def test_failure_after_keep_restores_old_login(self):
        self.trial()
        op.READY.write_text("0.6.30")
        op.keep()
        self.up.remove(op.PANEL)
        op.undo(auto=True)
        self.assertEqual(self.up,{op.OLD})
        self.assertFalse(op.KEEP.exists())

    def test_installer_v1(self):
        # Exercise the historical script as its intended unprivileged user.
        self.assertNotEqual(os.getuid(),0,'Run the offline tests as a normal user')
        home = self.root/'kiosk'
        home.mkdir()
        session = home/'.xsession'
        session.write_text('#!/bin/sh\nxset s off\nchromium --noerrdialogs --kiosk "http://192.168.1.25:8123/lovelace"\n')
        (home/'.profile').write_text('startx\n')
        raw = subprocess.check_output(['git','show','d5d65de5624683303c806796f1b6324bab62d200:standalone/orangepi-ha-panel/ha-panel.py'],
                                      cwd=Path(__file__).resolve().parent)
        import types
        old = types.ModuleType('legacy')
        exec(compile(raw,'legacy','exec'),old.__dict__)
        old.Files(home).install(raw)
        digest = lambda: {p:sha256(p.read_bytes()).digest() for p in home.rglob('*') if p.is_file()}
        before = digest()
        self.assertEqual(op.inspect_kiosk(home),('1.0.0','http://192.168.1.25:8123'))
        self.trial()
        op.undo()
        self.assertEqual(before,digest())
        old.Files(home).restore()
        self.assertIn('chromium --noerrdialogs',session.read_text())

    def test_versions_and_address(self):
        home = self.root
        (home/'.xsession').write_text('exec /usr/bin/python3 -I "$HOME/.local/lib/opi-ha-panel/ha-panel.py" run\n')
        py = home/'.local/lib/opi-ha-panel/ha-panel.py'
        py.parent.mkdir(parents=True)
        for version in ('1.0.1','2.0.0','2.0.1'):
            py.write_text('VERSION = "'+version+'"\nraise Exception("must not execute")')
            self.assertEqual(op.inspect_kiosk(home),(version,''))
        for url in ('https://a:b@example.org','https://a/?token=secret','http://example.org','file:///etc',
                    'https://a.example#private','http://192.168.1.1:99999',None):
            self.assertEqual(op.server(url),'')
        self.assertEqual(op.server('https://a.example:8443/path/private'),'https://a.example:8443')
        (home/'.xsession').write_text('exec chromium --kiosk http://example.org\n')
        self.assertEqual(op.inspect_kiosk(home),('Chromium',''))
        (home/'.xsession').write_text('exec custom-command\n')
        with self.assertRaises(RuntimeError):
            op.inspect_kiosk(home)

    def test_arm_does_not_interrupt_existing_login(self):
        self.arm()
        op.boot()
        self.assertFalse(op.SELECTED.exists())
        self.assertTrue(op.ONCE.exists())
        self.assertEqual(self.up,{op.OLD})

    def test_timeout(self):
        self.trial()
        op.READY.write_text('0.6.30')
        op.undo(auto=True)
        self.assertEqual(self.up,{op.OLD})
        self.assertFalse(op.DROP.exists())
        self.assertFalse(op.SELECTED.exists())

    def test_power_cycle_without_keep(self):
        self.trial()
        op.SELECTED.unlink()
        self.up.clear()
        op.boot()
        self.assertFalse(op.SELECTED.exists())
        self.assertFalse(self.up)

    def test_keep_and_return(self):
        self.trial()
        with self.assertRaises(RuntimeError):
            op.keep()
        op.READY.write_text('0.6.30')
        op.keep()
        self.assertNotIn(op.GUARD,self.up)
        op.SELECTED.unlink()
        self.up.clear()
        op.boot()
        self.assertIn(op.PANEL,self.up)
        op.undo(auto=True)
        self.assertIn(op.PANEL,self.up)
        op.undo()
        self.assertEqual(self.up,{op.OLD})
        self.assertFalse(op.KEEP.exists())
        self.assertFalse(op.DROP.exists())
        self.assertTrue(op.PROGRAM.is_file())

    def test_guard_and_start_errors_leave_tty1(self):
        for failed in (op.GUARD,op.PANEL):
            with self.subTest(failed=failed):
                self.bootid.write_text('first')
                self.arm()
                self.up.clear()
                self.bootid.write_text('second')
                def broken(*args, **kw):
                    if failed in args:
                        raise RuntimeError('service unavailable')
                    return self.ctl(*args,**kw)
                with patch.object(op,'system',broken), self.assertRaises(RuntimeError):
                    op.boot()
                self.assertFalse(op.SELECTED.exists())

    def test_unplugged_or_second_hdmi(self):
        (self.hdmi/'status').write_text('disconnected')
        self.assertIsNone(op.port(self.drm))
        (self.hdmi/'status').write_text('connected')
        (self.drm/'card1-HDMI-A-2').symlink_to(self.hdmi)
        self.assertIsNone(op.port(self.drm))

    def test_foreign_override_preserved(self):
        self.arm()
        op.DROP.write_text('third party')
        with self.assertRaises(RuntimeError):
            op.undo()
        self.assertEqual(op.DROP.read_text(),'third party')

    def test_archive(self):
        with ZipFile(BUNDLE) as z:
            self.assertEqual(z.read('__main__.py'),Path(op.__file__).read_bytes())
            for name in z.namelist():
                if name.endswith('.py'):
                    ast.parse(z.read(name),filename=name,feature_version=(3,9))
            self.assertEqual(z.read('app/assets/version'),b'0.6.30')
            self.assertIn(b'panelImmediate(this)',z.read('app/methods.json'))
            self.assertIn(b'apksigner.jar',z.read('app/interface.py'))
            self.assertNotIn(b'/var/lib/moy-dom-releases',z.read('app/panel_web.py'))
            for name in op.unit_files():
                self.assertNotIn('moy-wayland',name.name)


if __name__ == '__main__':
    unittest.main()
