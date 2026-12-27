"""Run from an unpacked Wayland 1 bundle on a private 1920x1200 Wayland display.
Provide only assets/ from the original APK. Never use a real HA profile."""
import asyncio
import json
from pathlib import Path
import sys
import tempfile

sys.path.insert(0,str(Path.cwd()))
from aiohttp import web
from browser import Browser
from panel_web import Home, Releases, Panel


async def run():
    with tempfile.TemporaryDirectory() as tmp:
        data = Path(tmp)
        panel = Panel(Home(data,None),Releases(data,data/'releases'),True)
        runner = web.AppRunner(panel.app,access_log=None)
        await runner.setup()
        await web.TCPSite(runner,'127.0.0.1',17864).start()
        screen = dict(width=1920,height=1200,refresh=60000)
        browser = Browser(panel)
        await browser.start(data/'testing',screen)
        try:
            await browser.open(screen)
            for _ in range(60):
                if await browser.evaluate('window.moyPanelCheck?.()===1'):
                    break
                await asyncio.sleep(.2)
            else:
                raise RuntimeError('No demo panel')
            script = Path(__file__).with_name('benchmark.js').read_text()
            result = await browser.call('Runtime.evaluate',expression=script,awaitPromise=True,returnByValue=True)
            if 'exceptionDetails' in result:
                raise ValueError(result['exceptionDetails'].get('exception',{}).get('description',result))
            metrics = result['result']['value']
            print(metrics)
            if len(sys.argv)>1:
                Path(sys.argv[1]).write_text(json.dumps(metrics,ensure_ascii=False,indent=2))
        finally:
            await browser.stop()
            await asyncio.sleep(.35)
            await runner.cleanup()


if __name__=='__main__':
    asyncio.run(run())
