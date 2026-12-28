"""Regression cases for the two panels' reported Chromium states."""
import ast
from pathlib import Path
import sys
import unittest
from zipfile import ZipFile

HERE=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(HERE))
import orange_gpu


class Renderer(unittest.TestCase):
    def test_quick2_preserved(self):
        with ZipFile(HERE.parent/'orangepi/orange-quick2.pyz') as original:
            source=original.read('app/browser.py')
        for mode in ('gl','gles'):
            patched=orange_gpu.render(source,mode).decode()
            ast.parse(patched,feature_version=(3,9))
            self.assertIn('--ignore-gpu-blocklist',patched)
            self.assertIn('--use-angle='+mode+"'",patched)
            self.assertNotIn('--no-sandbox',patched)
            self.assertNotIn('--disable-gpu-sandbox',patched)
            self.assertIn('default_zoom_level',patched)
        with self.assertRaises(ValueError):
            orange_gpu.render(source+b'\n','gl')

    def test_no_misleading_gpu_result(self):
        sample={'driver':'','compositing':'disabled_software','raster':'disabled_software'}
        self.assertFalse(orange_gpu.hardware(sample))
        for name in ['ANGLE (Mesa, llvmpipe)','SwiftShader','']:
            self.assertFalse(orange_gpu.hardware(dict(driver=name,raster='enabled',compositing='enabled')))
        self.assertTrue(orange_gpu.hardware(dict(driver='Mali-T720 (Panfrost)',raster='enabled_on',compositing='enabled')))

    def test_trial_collects_categories_only(self):
        import asyncio
        import contextlib
        import io
        from types import SimpleNamespace
        with ZipFile(HERE.parent/'orangepi/orange-quick2.pyz') as original:
            source=original.read('app/browser.py')
        self.assertNotIn(b'gpu_errors',orange_gpu.render(source,'gles',False))
        trial=orange_gpu.render(source,'gles').decode()
        self.assertIn('self.gpu_log = asyncio.create_task',trial)
        func=trial.split('    async def gpu_errors(self):',1)[1].split('    async def listen',1)[0]
        scope={}
        exec('async def errors(self):'+func,scope)
        async def run():
            err=asyncio.StreamReader()
            err.feed_data(b'X'*4090+b'EGL_NOT_INITIALIZED https://private.test/secret\\nGPU process exited twice')
            err.feed_eof()
            await scope['errors'](SimpleNamespace(child=SimpleNamespace(stderr=err)))
        with contextlib.redirect_stdout(io.StringIO()) as output:
            asyncio.run(run())
        self.assertEqual(output.getvalue().splitlines(),['Orange GPU signal egl-init','Orange GPU signal gpu-exit'])

    def test_quick2_report_only_after_ready(self):
        from unittest.mock import patch
        output="Chromium {'driver': '', 'compositing': 'disabled_software', 'raster': 'disabled_software'} UI 0.6.30"
        with patch.object(orange_gpu,'shell',side_effect=['a'*32,output]):
            self.assertIsNone(orange_gpu.result())
        with patch.object(orange_gpu,'shell',side_effect=['a'*32,output+'\nScreen ready 0.6.30 direct scan-out: None']):
            self.assertEqual(orange_gpu.result()['compositing'],'disabled_software')
