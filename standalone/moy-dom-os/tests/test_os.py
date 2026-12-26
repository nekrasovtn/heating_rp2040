import os
from pathlib import Path
import tempfile
import runpy
import unittest
from unittest.mock import patch
import json

root = Path(__file__).resolve().parents[1]
panel = runpy.run_path(str(root/'os/panel.py'))


class Fixtures(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.d = Path(directory.name)

    def port(self,name,enabled,connected=True,edid=False):
        port=self.d/name
        port.mkdir()
        (port/'status').write_text('connected' if connected else 'disconnected')
        (port/'enabled').write_text('enabled' if enabled else 'disabled')
        (port/'modes').write_text('1920x1200\n1280x720\n')
        if edid:
            data=bytearray(128)
            data[1:7]=bytes([255])*6
            data[57]=252
            data[59:64]=b'CX101'
            data[127]=-sum(data)%256
            (port/'edid').write_bytes(data)

    def test_tanix(self):
        self.port('card0-HDMI-A-1',False)
        self.port('card1-HDMI-A-1',True,edid=True)
        (self.d/'card1-HDMI-A-1/modes').write_text('1024x768\n1920x1200\n1024x768\n')
        info={'active':'1920x1200','preferred':'1920x1200','hz':61.519}
        with patch.dict(panel['display'].__globals__,drm_details=lambda *_: info):
            s=panel['display'](self.d)
        self.assertEqual(s['modes'],['1024x768','1920x1200'])
        self.assertEqual(s['hz'],61.519)
        self.assertEqual(panel['kms'](s,s)['outputs'],[{'name':'HDMI1','mode':'1920x1200'}])
        self.assertNotIn('outputs',panel['kms'](dict(s,modes=['1024x768']),s))
        self.assertEqual((s['device'],s['monitor'],s['preferred']),('/dev/dri/card1','CX101','1920x1200'))

    def test_no_edid(self):
        self.port('card0-HDMI-A-1',False)
        s=panel['display'](self.d)
        self.assertEqual(s['device'],'/dev/dri/card0')
        self.assertIsNone(s['preferred'])
        self.assertIsNone(s['active'])
        self.assertFalse(s['edid'])
        self.assertNotIn('outputs',panel['kms'](s,s))

    def test_connector_index(self):
        import ctypes as c
        from unittest.mock import Mock
        lib=Mock()
        ids=(c.c_uint32*3)(77,32,49)
        def resources(fd):
            p=lib.drmModeGetResources.restype._type_()
            p.count_connectors=3
            p.connectors=ids
            return c.pointer(p)
        lib.drmModeGetResources.side_effect=resources
        order=panel['connector_order'](lib,6)
        self.assertEqual(order,[77,32,49])
        lib.drmModeFreeResources.assert_called_once()
        for i in [0,1,2]:
            self.assertEqual(panel['hdmi_index'](dict(order=order,index=i,connector=str(order[i]))),i)
        with self.assertRaises(ValueError):
            panel['hdmi_index'](dict(order=order,index=0,connector='32'))

    def test_w2_no_edid(self):
        seen=dict(device='/dev/null',port='card1-HDMI-A-1',monitor='—',edid=False,
                  modes=['1024x768','800x600','848x480'],active='1024x768',
                  order=[44,39],connector='39',index=1)
        (self.d/'display.json').write_text(json.dumps(seen))
        env=panel['generate'].__globals__
        with patch.dict(env,CONFIG=self.d,RUNTIME=self.d,display=lambda:seen),patch('time.sleep') as wait:
            panel['generate']()
        self.assertEqual(wait.call_count,5)
        self.assertIn('QT_QPA_EGLFS_KMS_CONNECTOR_INDEX=1', (self.d/'output').read_text().splitlines())
        self.assertEqual(json.loads((self.d/'kms.json').read_text())['outputs'],
                         [{'name':'HDMI1','mode':'current'}])

    def test_early_return(self):
        trial=self.d/'trial'
        trial.touch()
        calls=[]
        env=panel['watch_hdmi'].__globals__
        def control(*args):
            if args[0]=='show':
                return 'c'*32
            calls.append(args)
        with patch.dict(env,TRIAL=trial,ctl=control),patch('time.sleep'),patch('subprocess.check_output') as log:
            log.return_value='Unable to detect GPU vendor.'
            panel['watch_hdmi']()
            self.assertFalse(calls)
            log.return_value='No usable crtc/encoder pair for connector "HDMI1"'
            panel['watch_hdmi']()
            self.assertIn('_SYSTEMD_INVOCATION_ID='+'c'*32,log.call_args[0][0])
            self.assertEqual(calls,[('--no-block','start','moy-restore.service')])
            trial.unlink()
            panel['watch_hdmi']()
            self.assertEqual(len(calls),1)

    def test_driver_timings(self):
        from types import SimpleNamespace
        mode=SimpleNamespace(hdisplay=1920,vdisplay=1200,clock=168500,htotal=2200,
                             vtotal=1245,vscan=1,flags=0)
        self.assertEqual(panel['timing'](mode),('1920x1200',61.519))

    def test_invalid_connector(self):
        self.assertEqual(panel['drm_details']('/dev/null','0'),{})
        self.assertEqual(panel['drm_details']('/dev/null','3'),{})


    def test_disconnected(self):
        self.port('card1-HDMI-A-1',True,False)
        with self.assertRaises(ValueError):
            panel['display'](self.d)

    def test_gates(self):
        with patch.dict(panel['gate'].__globals__,UNITS=self.d):
            for name in ['ssh.service','kiosk/../ssh.service','networking.service']:
                with self.assertRaises(ValueError):
                    panel['gate'](name)
            self.assertIn('getty',str(panel['gate']('getty@tty1.service')))

    def test_restore(self):
        commands=[]
        unit='getty@tty1.service'
        env=panel['restore'].__globals__
        with patch.dict(env,CONFIG=self.d,UNITS=self.d,ACTIVE=self.d/'active',TRIAL=self.d/'trial',
                        ctl=lambda *args:commands.append(args)):
            path=panel['gate'](unit)
            path.parent.mkdir()
            path.write_bytes(panel['BLOCK'])
            legacy=path.with_name('override.conf')
            legacy.write_bytes(b'old')
            (self.d/'previous').write_text(json.dumps([unit]))
            for file in ('active','trial'):
                (self.d/file).touch()
            panel['restore']()
            self.assertEqual(legacy.read_bytes(),b'old')
            self.assertFalse(any(f.exists() for f in (path,env['ACTIVE'],env['TRIAL'])))
            self.assertEqual(commands[-1],('--no-block','start',unit))

    def test_unattended(self):
        import inspect
        source=inspect.getsource(panel['install'])
        self.assertNotIn('input(',source)
        self.assertNotIn('getpass',source)
        self.assertNotIn('home.json',source)

    def test_debian_lock(self):
        data=json.loads((root/'os/packages.json').read_text())
        self.assertEqual(len(data),len(set(p['name'] for p in data)))
        for p in data:
            self.assertRegex(p['sha256'],r'^[a-f0-9]{64}$')
            self.assertRegex(p['path'],r'^pool/main/[^ ]+_(arm64|all)\.deb$')


if __name__=='__main__':
    unittest.main()
