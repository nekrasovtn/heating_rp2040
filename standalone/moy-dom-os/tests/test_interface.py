"""Offline APK checks. Uses the locally cached pinned APK for the integration test."""
import hashlib
import runpy
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile

ui=runpy.run_path(str(Path(__file__).resolve().parents[1]/'os/interface.py'))
initial=ui['INITIAL']


class InterfaceTests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.work=Path(tmp.name)
        self.apk=self.work/'panel.apk'
        self.assets=self.work/'assets'
        self.assets.mkdir()

    def test_validate(self):
        ui['verify_meta'](initial)
        for extra in [dict(version='next'),dict(versionCode=True),dict(sha256='../foo')]:
            with self.assertRaises(ValueError):
                ui['verify_meta'](dict(initial,**extra))

    def test_pinned(self):
        self.apk.write_bytes(b'changed')
        with self.assertRaises(ValueError):
            ui['extract'](self.apk,self.assets,initial,initial=True)

    def test_bad_signer(self):
        self.apk.write_bytes(b'other signer')
        altered=dict(initial,sha256=hashlib.sha256(self.apk.read_bytes()).hexdigest())
        with patch('subprocess.run') as signer:
            signer.return_value.stdout='Signer #1 certificate SHA-256 digest: 1234\n'
            with self.assertRaisesRegex(ValueError,'подписант'):
                ui['extract'](self.apk,self.assets,altered)

    def test_unsafe_path(self):
        with ZipFile(self.apk,'w') as bundle:
            bundle.writestr('assets/../file.js','')
        altered=dict(initial,sha256=hashlib.sha256(self.apk.read_bytes()).hexdigest())
        with patch('subprocess.run') as signer:
            signer.return_value.stdout='Signer #1 certificate SHA-256 digest: '+ui['SIGNER']+'\n'
            with self.assertRaisesRegex(ValueError,'типов'):
                ui['extract'](self.apk,self.assets,altered)
        self.assertFalse((self.work/'file.js').exists())

    def test_identity(self):
        apk=Path.home()/'.cache/moy-dom-os/moy-dom-0.6.28.apk'
        if not apk.exists():
            self.skipTest('Сначала соберите образ')
        ui['extract'](apk,self.assets,initial,initial=True)
        with ZipFile(apk) as bundle:
            for name in ['house.js','inter.woff2','connect.js','index.html','haws.js']:
                self.assertEqual((self.assets/name).read_bytes(),bundle.read('assets/'+name))
        self.assertFalse(list(self.assets.glob('*.dex')))


if __name__=='__main__':
    unittest.main()
