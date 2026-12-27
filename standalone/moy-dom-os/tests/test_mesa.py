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

    def test_badge_assets(self):
        for name, digest in mesa['ASSETS'].items():
            self.assertEqual(hashlib.sha256((ROOT / name).read_bytes()).hexdigest(), digest)
            self.assertIn(':/opt/moy-dom/' + Path(name).name, mesa['config']())

    def test_dedicated(self):
        with tempfile.TemporaryDirectory() as d:
            folder = Path(d)
            for name in ['active', 'trial', 'previous', 'channel']:
                (folder / name).touch()
            calls = []
            with patch.dict(mesa, PANEL=folder, ctl=lambda *a:calls.append(a),
                            active=lambda unit:unit == 'moy-panel.service'):
                mesa['dedicated']()
                mesa['dedicated']()
            self.assertEqual({p.name for p in folder.iterdir()}, {'channel', 'active'})
            self.assertIn(('enable', 'moy-panel.service', 'moy-interface.timer'), calls)
            self.assertIn(('disable', '--now', 'moy-restore.timer', 'moy-hdmi.service'), calls)

    def test_status_uses_current_process(self):
        text = 'MoyDom Qt renderer: Mali-G31 (Panfrost) | OpenGL ES 3.1 Mesa 25.0.7'
        with patch.dict(mesa, active=lambda name: True, logs=lambda x: text,
                        invocation=lambda:'a'*32), patch('builtins.print') as output:
            mesa['status']()
            output.assert_called_once_with(text)
        with patch.dict(mesa, active=lambda name: True, logs=lambda x: text,
                        invocation=Mock(side_effect=['a'*32, 'b'*32])):
            with self.assertRaises(ValueError):
                mesa['status']()

    def test_surface_update(self):
        for failure in (False, True):
            with self.subTest(failure=failure), tempfile.TemporaryDirectory() as d:
                cache = Path(d)
                shell = cache/'Main.qml'
                binary = cache/'moy-dom'
                binary.write_bytes(b'old')
                shell.write_bytes(b'graphics')
                restart = Mock()
                wait = Mock(side_effect=ValueError('failed') if failure else None)
                with patch.dict(mesa, CACHE=cache, trusted_directory=lambda folder:True,
                                PREVIOUS_BINARY=hashlib.sha256(b'old').hexdigest(),
                                GRAPHICS_QML=hashlib.sha256(b'graphics').hexdigest(),
                                active=lambda name:False, invocation=lambda:'a'*32,
                                restart=restart, wait_ready=wait, status=Mock(), TEMP=cache/'unit'):
                    if failure:
                        with self.assertRaises(ValueError):
                            mesa['update_surface']()
                        self.assertEqual(shell.read_bytes(),b'graphics')
                        self.assertEqual(binary.read_bytes(),b'old')
                        self.assertEqual(restart.call_count,2)
                    else:
                        mesa['update_surface']()
                        self.assertEqual(shell.read_bytes(),(ROOT/'app/Main.qml').read_bytes())
                        self.assertEqual(binary.read_bytes(),(ROOT/'bin/moy-dom').read_bytes())
                        self.assertEqual(binary.stat().st_mode & 0o777, 0o755)
                        self.assertEqual(shell.stat().st_mode & 0o777, 0o644)
                        mesa['update_surface']()
                        restart.assert_called_once()
                    wait.assert_called_once_with('a'*32)

    @unittest.skipUnless((ROOT/'dist').is_dir(), 'Requires previous archives in the Git checkout')
    def test_native_migration(self):
        import tarfile
        for release in ('vsync','cards','raster','frames','scroll','fps','native','surface','graphics'):
            with self.subTest(release=release), tempfile.TemporaryDirectory() as d:
                shell=Path(d)/'Main.qml'
                with tarfile.open(ROOT/'dist'/f'moy-dom-os-alpha3-{release}.tar.xz') as archive:
                    (Path(d)/'moy-dom').write_bytes(archive.extractfile('moy-dom-os/bin/moy-dom').read())
                    shell.write_bytes(archive.extractfile('moy-dom-os/app/Main.qml').read())
                with patch.dict(mesa, CACHE=Path(d), trusted_directory=lambda folder:True,
                                active=lambda name:False, invocation=lambda:'a'*32, TEMP=Path(d)/'unit',
                                restart=Mock(), wait_ready=Mock(), status=Mock()):
                    mesa['update_surface']()
                    self.assertEqual(shell.read_bytes(),(ROOT/'app/Main.qml').read_bytes())

    def test_surface_rejects_unknown_file(self):
        with tempfile.TemporaryDirectory() as d:
            shell = Path(d)/'Main.qml'
            (Path(d)/'moy-dom').write_bytes((ROOT/'bin/moy-dom').read_bytes())
            shell.write_bytes(b'customized')
            with patch.dict(mesa,CACHE=Path(d),trusted_directory=lambda folder:True):
                with self.assertRaises(ValueError):
                    mesa['update_surface']()
            self.assertEqual(shell.read_bytes(),b'customized')

    def test_chromium_report(self):
        old = 'qml: MoyDom Chromium · Композиция CPU · Растр CPU'
        new = 'qml: MoyDom Chromium · Композиция GPU · Растр CPU'
        self.assertIsNone(mesa['chromium_status']([GPU, 'js: '+old]))
        self.assertEqual(mesa['chromium_status']([GPU, old, new]), new)

    def test_optional_chromium_report(self):
        for report in ['', 'qml: MoyDom Chromium · Композиция GPU · Растр GPU']:
            clock=Mock()
            clock.monotonic.side_effect=[0,2,2,2,14,14]
            with patch.dict(mesa, time=clock, invocation=lambda:'b'*32, active=lambda name: True,
                            logs=lambda x: GPU+'\nUI ready\n'+report), patch('builtins.print') as output:
                mesa['wait_ready']('a'*32)
                self.assertIn(report or 'пока недоступен',output.call_args.args[0])
