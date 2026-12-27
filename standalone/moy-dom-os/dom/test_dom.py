"""Offline tests for the optional DOM package, without access to host services."""
from contextlib import ExitStack
from hashlib import sha256
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from zipfile import ZipFile

import build
import install


class Experiment(unittest.TestCase):
    def setUp(self):
        stack=ExitStack()
        self.addCleanup(stack.close)
        self.temp=Path(stack.enter_context(tempfile.TemporaryDirectory()))
        self.bundle=build.BASE/'dist/moy-dom-wayland-dom1.pyz'
        self.payload=self.temp/'methods.json'
        self.drop=self.temp/'90-dom1.conf'
        self.ready=self.temp/'ready'
        self.ready.write_text('0.6.28')
        self.active={install.SERVICE}
        self.commands=[]
        self.live=self.temp/'mounted'
        self.live.write_bytes(ZipFile(self.bundle).read('methods.json'))
        for key,value in dict(DROP=self.drop,PAYLOAD=self.payload,READY=self.ready,
                              PANEL=self.temp/'stock',active=self.active.__contains__,
                              ctl=self.ctl).items():
            stack.enter_context(patch.object(install,key,value))
        stack.enter_context(patch.object(install.sys,'argv',[str(self.bundle),'try']))
        stack.enter_context(patch.object(install.time,'sleep'))
        # Redirect only the final check of the process's private mount.
        real=Path.read_bytes
        stack.enter_context(patch.object(Path,'read_bytes',lambda p: real(self.live)
            if str(p)=='/proc/42/root/opt/panel/methods.json' else real(p)))
        install.PANEL.mkdir()
        with build.tarfile.open(build.FIRST) as stock:
            for name in ('panel_web.py','methods.json'):
                (install.PANEL/name).write_bytes(stock.extractfile('moy-dom-os/'+name).read())

    def ctl(self,*args,**kwargs):
        self.commands.append(args)
        return SimpleNamespace(returncode=0,stdout='42\n')

    def test_artifacts(self):
        self.assertEqual(sha256(build.FIRST.read_bytes()).hexdigest(),build.WAYLAND)
        with ZipFile(self.bundle) as z:
            self.assertEqual(z.read('__main__.py'),(build.HERE/'install.py').read_bytes())
            self.assertEqual(set(z.namelist()),{'__main__.py','methods.json','NOTICE','LICENSE'})
            edits=json.loads(z.read('methods.json'))
            self.assertTrue(all(len(item[3])==64 for item in edits))
            self.assertIn((build.HERE/'render.js').read_text(),str(next(item[4][0][1] for item in edits if item[0]=='Format')))

    def test_overlap_refused(self):
        for service in ('moy-wayland-return.timer','moy-panel.service','moy-wayland-recover.service'):
            self.active.add(service)
            with self.assertRaises(RuntimeError):
                install.install()
            self.active.remove(service)
        self.assertFalse(self.drop.exists())
        self.assertFalse(self.payload.exists())
        self.assertFalse(any(cmd[0]=='restart' for cmd in self.commands))

    def test_wrong_version(self):
        self.ready.write_text('0.7.0')
        with self.assertRaises(RuntimeError):
            install.install()
        self.ready.write_text('0.6.28')
        (install.PANEL/'methods.json').write_text('unknown')
        with self.assertRaises(RuntimeError):
            install.install()
        self.assertFalse(self.drop.exists())

    def test_undo_without_trial(self):
        install.undo()
        self.assertFalse(self.commands)

    def run_overlay(self):
        # The real installer requires root-owned directories. Route writes only
        # to exclusive files in this private, unprivileged test directory.
        with patch.object(install,'write_new',lambda p,data:p.write_bytes(data)):
            install.install()

    def test_overlay(self):
        self.run_overlay()
        self.assertEqual(self.drop.read_text(),install.BIND)
        self.assertEqual(self.payload.read_bytes(),self.live.read_bytes())
        with self.assertRaises(RuntimeError):
            self.run_overlay()
        install.undo()
        self.assertFalse(self.payload.exists())
        self.assertFalse(self.drop.exists())
        self.assertEqual(self.commands.count(('restart',install.SERVICE)),2)
        self.assertTrue(all(cmd[0] in ('restart','daemon-reload','show','is-enabled') for cmd in self.commands))

    def test_failed_mount_restores(self):
        self.live.write_text('unmodified')
        with self.assertRaises(RuntimeError):
            self.run_overlay()
        self.assertFalse(self.drop.exists())
        self.assertFalse(self.payload.exists())
        self.assertEqual(self.commands.count(('restart',install.SERVICE)),2)


if __name__=='__main__':
    unittest.main()
