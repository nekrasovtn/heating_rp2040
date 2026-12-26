import hashlib
import io
from pathlib import Path
import runpy
import subprocess
import tempfile
import unittest
from unittest.mock import patch, Mock

ROOT = Path(__file__).resolve().parents[1]
mesa = runpy.run_path(str(ROOT / 'tools/mesa-trial.py'))['launch'].__globals__
GPU = 'OpenGL VENDOR: Mesa RENDERER: Mali-G31 (Panfrost) VERSION: OpenGL ES 3.1 Mesa 26.1.6-1~bpo13+1'


class MesaTest(unittest.TestCase):
    def test_service(self):
        stock = (ROOT / 'os/moy-panel.service').read_bytes()
        self.assertEqual(hashlib.sha256(stock).hexdigest(), mesa['SERVICE_SHA'])
        self.assertIn('LD_LIBRARY_PATH=/usr/lib/aarch64-linux-gnu/dri:', mesa['config']())
        self.assertNotIn('ExecStart', mesa['config']())

    def test_bad_deb(self):
        with patch.dict(mesa, urlopen=lambda *a, **k: io.BytesIO(b'incomplete')):
            with self.assertRaises(ValueError):
                mesa['download']('libgbm1')

    def test_require_both(self):
        check = mesa['check_log']
        self.assertFalse(check(GPU))
        self.assertFalse(check('UI ready'))
        self.assertEqual(check(GPU + '\nUI ready'), GPU)
        for log in (GPU.replace('Mali-G31', 'llvmpipe'), GPU.replace('26.1.6', '25.0.7'),
                    GPU + '\nNo usable crtc/encoder pair for connector "HDMI1"'):
            with self.assertRaises(ValueError):
                check(log + '\nUI ready')

    def simulate(self, failure=None, timer=True):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        d = Path(folder.name)
        temp, saved = d/'runtime', d/'persistent'
        events = []
        def write(path):
            events.append(path.name)
            path.write_text(mesa['config']())
        def ready(previous):
            self.assertTrue(temp.exists())
            self.assertFalse(saved.exists())
            events.append('ready')
            if failure:
                raise failure
        def arm(args, **kw):
            self.assertEqual(args[0], 'systemd-run')
            self.assertTrue(kw['check'])
            events.append('armed')
        with patch.dict(mesa, TEMP=temp, SAVED=saved, CACHE=d/'cache',
                        invocation=lambda:'a'*32, active=lambda name:timer,
                        ctl=lambda *args:events.append(args[0]), write_config=write, wait_ready=ready,
                        subprocess=Mock(run=arm)):
            if failure:
                with self.assertRaises(type(failure)):
                    mesa['launch']()
            else:
                mesa['launch']()
        self.assertFalse(temp.exists())
        self.assertEqual(saved.exists(), failure is None)
        return events

    def test_save_after_checks(self):
        events = self.simulate()
        self.assertLess(events.index('armed'), events.index('restart'))
        self.assertLess(events.index('ready'), events.index('persistent'))
        self.assertEqual(events.count('restart'), 1)

    def test_failure_and_disconnect(self):
        for error in (ValueError(), KeyboardInterrupt(), subprocess.TimeoutExpired('journalctl',8)):
            self.assertEqual(self.simulate(error).count('restart'), 2)

    def test_missing_timer(self):
        self.assertEqual(self.simulate(ValueError(), timer=False), ['armed'])

    def test_old_log_rejected(self):
        with patch.dict(mesa, invocation=lambda:'a'*32):
            with self.assertRaises(ValueError):
                mesa['wait_ready']('a'*32)

    def test_watchdog_only_removes_temporary_config(self):
        with tempfile.TemporaryDirectory() as folder:
            d = Path(folder)
            temp = d / 'runtime'
            def capture(args, **kw):
                command.extend(args[args.index('/bin/sh'):])
            command = []
            with patch.dict(mesa, TEMP=temp, invocation=lambda:'a'*32, active=lambda name:False,
                            subprocess=Mock(run=capture)):
                with self.assertRaises(ValueError):
                    mesa['launch']()
            fake = d / 'systemctl'
            fake.write_text('#!/bin/sh\necho "$@" >> events\n')
            fake.chmod(0o700)
            for pending in (False, True):
                if pending:
                    temp.touch()
                subprocess.run(command, env={'PATH': folder + ':/usr/bin'}, cwd=d, check=True)
                self.assertFalse(temp.exists())
                self.assertEqual((d/'events').exists(), pending)
            self.assertEqual((d/'events').read_text().splitlines()[-1], 'restart moy-panel.service')
