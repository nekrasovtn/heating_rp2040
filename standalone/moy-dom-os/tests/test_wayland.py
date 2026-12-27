"""Checks for the independent ARM64 display upgrade, without touching systemd."""
import importlib.util
import os
from pathlib import Path
import runpy
import tempfile
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs,urlsplit
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
W = ROOT/'wayland'
if importlib.util.find_spec('aiohttp'):
    from aiohttp.test_utils import TestClient,TestServer
    spec = importlib.util.spec_from_file_location('panel_web',W/'panel_web.py')
    ui = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(ui)


@unittest.skipUnless(importlib.util.find_spec('aiohttp'),'Needs python3-aiohttp')
class DisplayTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.data = Path(tmp.name)
        self.bundles = self.data/'releases'
        (self.data/'assets').mkdir()
        (self.data/'assets/version').write_text('0.6.28')
        self.bundles.mkdir()
        patcher = patch.object(ui,'APP',self.data)
        self.addCleanup(patcher.stop)
        patcher.start()
        self.home = ui.Home(self.data,None)

    def test_origins(self):
        self.assertEqual(ui.address('192.168.1.25'),'http://192.168.1.25:8123')
        self.assertEqual(ui.address('example.org'),'https://example.org')
        self.assertEqual(ui.address('https://home.example:443/'),'https://home.example')
        for bad in ['http://example.org','https://a@b','https://host/path','http://127.0.0.1:17864',
                    'https://host#user','http://169.254.169.254','file:///etc/passwd','https://a?key=x']:
            with self.assertRaises(ValueError):
                ui.address(bad)

    async def test_state_and_origin(self):
        query = parse_qs(urlsplit(self.home.authorize('home.example')).query)
        self.assertEqual(query['code_challenge_method'],['S256'])
        url = query['redirect_uri'][0]+'?code=x&state='+self.home.state
        self.assertFalse(await self.home.accept(url+'&state=another'))
        self.assertFalse(await self.home.accept(url.replace('home.example','elsewhere.example')))
        self.assertFalse(await self.home.accept(url+'&code=other'))

    def test_update_and_recovery(self):
        def stage(digit):
            key = digit*64
            d = self.bundles/key
            d.mkdir()
            (d/'version').write_text('0.7.'+digit)
            (d/'index.html').write_text('app')
            (self.bundles/'current').write_text(key)
        def new():
            return ui.Releases(self.data,self.bundles)
        stage('1')
        r = new()
        r.begin()
        self.assertTrue(r.trial)
        r.healthy()
        stage('2')
        self.assertNotEqual(r.pending(),r.revision)
        new().begin()
        self.assertEqual(new().version,'0.7.1')
        self.assertFalse(new().trial)
        stage('3')
        self.assertEqual(new().version,'0.7.3')
        (self.bundles/'current').write_text('../invalid')
        self.assertEqual(new().version,'0.7.1')

    async def test_loopback(self):
        panel = ui.Panel(self.home,ui.Releases(self.data,self.bundles),True)
        hdr = {'Host':ui.HOST,'Cookie':'panel='+panel.secret}
        async with TestClient(TestServer(panel.app)) as client:
            for extra in ({'Host':'guest'},{'Cookie':''},{'Origin':'https://bad.example'},
                          {'Sec-Fetch-Site':'cross-site'}):
                res = await client.get('/stats',headers={**hdr,**extra})
                self.assertEqual(res.status,403)
            self.assertEqual((await client.get('/stats',headers=hdr)).status,200)
            self.assertEqual((await client.get('/session',headers=hdr)).status,404)
            self.assertEqual((await client.get('/boilernaya-android/../home.json',headers=hdr)).status,404)
            self.assertEqual((await client.post('/logout',headers=hdr)).status,403)

    def test_android_guard(self):
        runpy.run_path(str(W/'build.py'))['adapter'](self.data)
        self.assertEqual(ui.dashboard('new APK'),'new APK')
        cache = Path(os.environ.get('MOY_CACHE',Path.home()/'.cache/moy-dom-os'))
        apk = cache/'moy-dom-0.6.28.apk'
        if apk.exists():
            with ZipFile(apk) as z:
                s = z.read('assets/house.js').decode()
            self.assertIn('paintPanelSky(',ui.dashboard(s))
            changed = s.replace('function patchHTML(root,html){','function patchHTML(root,html){ ',1)
            self.assertEqual(ui.dashboard(changed),changed)


if __name__=='__main__':
    unittest.main()
