"""No privileges or real block devices. Exercise the failure paths before packaging."""
import asyncio
import hashlib
from io import BytesIO
import json
from pathlib import Path
import subprocess as sp
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'files'))
import emmc
import release


class Update(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.m=Path(tmp.name)
        (self.m/'current').write_text('a\n')
        (self.m/'a.sqfs').write_bytes(b'running')
        self.image=b'new system'
        self.meta={'build':2,'size':len(self.image),'sha256':hashlib.sha256(self.image).hexdigest()}

    def write(self,data):
        release.stage(self.m,self.meta,BytesIO(data),'a',1)
        self.assertEqual((self.m/'a.sqfs').read_bytes(),b'running')
        self.assertEqual((self.m/'current').read_text(),'a\n')

    def test_interrupted_or_wrong_image(self):
        for bad in (b'',self.image[:-1],self.image+b'x',b'x'*len(self.image)):
            with self.assertRaises(ValueError):
                self.write(bad)
            self.assertFalse((self.m/'next').exists())
            self.assertFalse((self.m/'incoming.tmp').exists())

    def test_two_slots(self):
        self.write(self.image)
        self.assertEqual((self.m/'b.sqfs').read_bytes(),self.image)
        self.assertEqual((self.m/'next').read_text(),'b\n')
        with self.assertRaises(ValueError):
            self.write(self.image)

    def test_reject_downgrade(self):
        self.meta['build']=1
        with self.assertRaises(ValueError):
            self.write(self.image)

    def test_signed_metadata(self):
        raw=(ROOT/'developer.json').read_bytes()
        for board in ('w2','opi3lts'):
            self.assertGreater(release.decode(raw,board)['size'],0)
        with self.assertRaises(ValueError):
            release.decode(raw,'unrelated')
        packet=json.loads(raw)
        packet['data']='AAAA'+packet['data'][4:]
        with self.assertRaises(sp.CalledProcessError):
            release.decode(json.dumps(packet),'w2')


class Migration(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.disk=Path(tmp.name)
        self.boot,self.root,self.src=[self.disk/d for d in ['fat','linux','source']]
        for d in ['etc','usr']:
            (self.root/d).mkdir(parents=True)
        for f in ['emmc_autoscript','bootscript','boot.config','box-config/box-tanixw2.config','box-config/kernel-6.x.y.config']:
            path=self.boot/f
            path.parent.mkdir(parents=True,exist_ok=True)
            path.write_text('box=tanixw2\n' if f=='boot.config' else 'boot.config')
        for f in ['sbin/init','moy/board','moy/busybox','moy/b.sqfs','moy/loop.ko','moy/overlay.ko',
                  'moy/boot/boot.config','moy/boot/vmlinuz-'+emmc.VERSION,'moy/boot/'+emmc.DTB]:
            path=self.src/f
            path.parent.mkdir(parents=True,exist_ok=True)
            path.write_text(f)
        guard=patch('emmc.os.sync')
        guard.start()
        self.addCleanup(guard.stop)

    def stage(self):
        emmc.stage(self.boot,self.root,'aabbccdd-02',self.src,'b')

    def test_switch_last(self):
        self.stage()
        self.assertEqual((self.root/'moy/a.sqfs').read_text(),'moy/b.sqfs')
        self.assertIn('init=/moy/init',(self.boot/'boot.config').read_text())
        self.assertIn('PARTUUID=aabbccdd-02',(self.boot/'boot.config').read_text())
        self.assertEqual((self.boot/'bootscript').read_text(),'boot.config')
        self.assertTrue((self.root/'moy/init').stat().st_mode & 0o111)
        with self.assertRaises(ValueError):
            self.stage()

    def test_devmfc_populated_dev_directory(self):
        (self.root/'dev').mkdir()
        (self.root/'dev/console').write_text('keep')
        self.stage()
        self.assertEqual((self.root/'dev/console').read_text(),'keep')

    def test_refuse_unknown_layout(self):
        (self.boot/'boot.config').write_text('box=x96\n')
        with self.assertRaises(ValueError):
            self.stage()
        self.assertFalse((self.root/'moy').exists())

    def test_symlink(self):
        (self.root/'moy').symlink_to(self.src)
        with self.assertRaises(ValueError):
            self.stage()

    def test_failed_install_keeps_boot_config(self):
        with patch('emmc.digest',side_effect=[b'1',b'2']):
            with self.assertRaises(ValueError):
                self.stage()
        self.assertEqual((self.boot/'boot.config').read_text(),'box=tanixw2\n')
        self.assertFalse((self.root/'moy').exists())


if __name__=='__main__':
    unittest.main()
