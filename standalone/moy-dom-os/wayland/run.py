"""Dedicated single-screen Wayland session. Runs as moy-panel, never root."""
import asyncio
import json
import os
from pathlib import Path
import re
import shutil
import signal
import sys
import tempfile
import time

sys.path.insert(0,str(Path(__file__).resolve().parent))
import aiohttp
from aiohttp import web
from browser import Browser
from panel_web import APP, HOST, Home, Panel, Releases, store

DATA = Path.home()
RUN = Path(os.environ.get('XDG_RUNTIME_DIR','/run/moy-wayland'))


class Display:
    def __init__(self):
        self.direct = None

    async def messages(self):
        # Never pass raw compositor logs (window titles, keyboard or URLs) to journald.
        async for line in self.child.stderr:
            if b'Direct scan-out' not in line and b'[ERROR]' not in line:
                continue
            event = re.search(rb'\[types/scene/wlr_scene\.c:\d+\] Direct scan-out (enabled|disabled)',line)
            if event:
                self.direct = event[1]==b'enabled'
            if b'[ERROR]' in line and (b'[backend/drm/' in line or b'[backend/session/' in line):
                print(line.decode(errors='replace').strip(),flush=True)

    async def outputs(self):
        proc = await asyncio.create_subprocess_exec('swaymsg','-rt','get_outputs',stdout=-1,stderr=-3)
        output = (await proc.communicate())[0]
        if proc.returncode:
            return []
        return json.loads(output)

    async def start(self):
        connector = os.environ.get('MOY_OUTPUT','').split(' ')[0]
        match = re.fullmatch(r'(card\d+)-(HDMI-A-\d+)',connector)
        if not match:
            raise RuntimeError('No HDMI selected')
        os.environ['WLR_DRM_DEVICES'] = '/dev/dri/'+match[1]
        self.child = await asyncio.create_subprocess_exec('sway','-d','-c',APP/'sway.conf',
                                                          stdout=-3,stderr=-1,limit=1024**2)
        self.log = asyncio.create_task(self.messages())
        for _ in range(120):
            await asyncio.sleep(.2)
            if self.child.returncode is not None:
                raise RuntimeError('Sway exited before HDMI was ready')
            socket = RUN/f'sway-ipc.{os.getuid()}.{self.child.pid}.sock'
            display = next((p for p in RUN.glob('wayland-*') if p.is_socket()),None)
            if not (socket.is_socket() and display):
                continue
            os.environ.update(WAYLAND_DISPLAY=display.name,SWAYSOCK=str(socket))
            active = [d for d in await self.outputs() if d['active']]
            if len(active)!=1 or active[0]['name']!=match[2]:
                continue
            d = active[0]
            if d.get('scale')!=1 or not d.get('current_mode'):
                continue
            mode = d['current_mode']
            # sysfs lists the preferred EDID mode first. Never trade pixels for FPS.
            port = Path('/sys/class/drm')/connector
            if (port/'edid').read_bytes():
                wanted = (port/'modes').read_text().splitlines()[0]
                if f"{mode['width']}x{mode['height']}"!=wanted:
                    raise RuntimeError('Wayland did not select the native HDMI mode')
            self.screen = {k:mode[k] for k in ('width','height','refresh')}
            print('Wayland',connector,self.screen,flush=True)
            return
        raise RuntimeError('No active Wayland output')


def preferences(home):
    # Read a copy only, as LevelDB may rewrite its log on open.
    path = DATA/('house-'+home.profile)/'Local Storage/leveldb'
    if not path.is_dir():
        return {}
    import plyvel
    result = {}
    try:
        with tempfile.TemporaryDirectory(dir=RUN) as temp:
            clone = Path(temp)/'db'
            shutil.copytree(path,clone,symlinks=True)
            with plyvel.DB(str(clone),create_if_missing=False) as db:
                for key,value in db:
                    if not key.startswith(b'_moy://panel\x00\x01'):
                        continue
                    field = key.split(b'\0\x01',1)[1].decode()
                    if field in ('panel.theme','panel.people') and value.startswith(b'\1'):
                        result[field] = value[1:].decode()
    except Exception:
        print('Could not import local display preferences',flush=True)
    return result


async def no_redirect(*_):
    raise aiohttp.ClientError('HA redirect refused')


async def show(display,http,error):
    home = Home(DATA,http)
    release = Releases(DATA)
    panel = Panel(home,release,os.environ.get('MOY_MODE')=='--demo')
    browser = Browser(panel)
    profile = DATA/('wl-'+home.profile) if panel.active else RUN/'login'
    if panel.demo:
        profile = DATA/'wl-demo'
    if not panel.active and profile.exists():
        shutil.rmtree(profile)
    if panel.active:
        if not profile.exists() and not panel.demo:
            panel.initial = preferences(home)
        release.begin()
    runner = web.AppRunner(panel.app,access_log=None,shutdown_timeout=2)
    await runner.setup()
    try:
        await web.TCPSite(runner,'127.0.0.1',int(HOST.split(':')[1])).start()
        await browser.start(profile,display.screen)
        try:
            await browser.open(display.screen)
            if error and not panel.active:
                await browser.evaluate('document.getElementById("error").textContent="Не удалось войти. Проверьте адрес, сеть и сертификат."')
            print('Chromium',panel.stats,'UI',release.version,flush=True)
            started = time.monotonic()
            connected = False
            ready = False
            while not panel.exit.is_set():
                if browser.closed.is_set() or browser.nav_task.done() or display.child.returncode is not None:
                    raise RuntimeError('Display disconnected')
                panel.stats['direct'] = display.direct
                if not panel.active and not panel.login.empty():
                    await browser.authorize(panel.login.get_nowait())
                    connected = True
                    started = time.monotonic()
                if connected:
                    if time.monotonic()-started>600:
                        return True
                else:
                    # An offline HA still has a fully displayed login/retry page.
                    # Only a loaded model can promote an unconfirmed UI revision.
                    result = await browser.evaluate('''[
                      document.readyState==='complete' && Boolean(document.getElementById('moy-fps') ||
                        document.querySelector('form input[type=url]')),
                      window.moyPanelCheck?.()||0, innerWidth*devicePixelRatio, innerHeight*devicePixelRatio]''')
                    if result:
                        visible,status,w,h = result
                        visible = visible and abs(w-display.screen['width'])<3 and abs(h-display.screen['height'])<3
                        if status and visible and panel.active:
                            release.healthy()
                        if visible and not ready and (not panel.active or not release.trial):
                            ready = True
                            store(RUN/'ready',release.version)
                            print('Screen ready',release.version,'direct scan-out:',display.direct,flush=True)
                        if status==2 and release.pending()!=release.revision:
                            print('Applying new UI after idle',flush=True)
                            break
                    if not ready and time.monotonic()-started>90:
                        if release.trial and panel.active:
                            print('Unconfirmed UI, loading previous interface',flush=True)
                            break
                        raise RuntimeError('No full-size dashboard')
                await asyncio.sleep(2 if ready and panel.active else .35)
        finally:
            await browser.stop()
    finally:
        await runner.cleanup()
    if not panel.active or (not home.refresh and not panel.demo):
        shutil.rmtree(profile,ignore_errors=True)
    return browser.error


async def main():
    if os.getuid()==0:
        raise RuntimeError('Do not launch as root')
    loop = asyncio.get_running_loop()
    task = asyncio.current_task()
    loop.add_signal_handler(signal.SIGTERM,task.cancel)
    display = Display()
    trace = aiohttp.TraceConfig()
    trace.on_request_redirect.append(no_redirect)
    try:
        for _ in range(50):
            if Path(os.environ['SEATD_SOCK']).is_socket():
                break
            await asyncio.sleep(.1)
        else:
            raise RuntimeError('seatd socket not available')
        await display.start()
        async with aiohttp.ClientSession(cookie_jar=aiohttp.DummyCookieJar(),trace_configs=[trace],
                timeout=aiohttp.ClientTimeout(total=30,sock_connect=12)) as http:
            error = False
            while True:
                error = await show(display,http,error)
    finally:
        if hasattr(display,'child') and display.child.returncode is None:
            display.child.terminate()
            await display.child.wait()


if __name__=='__main__':
    try:
        asyncio.run(main())
    except asyncio.CancelledError:
        pass
    except Exception as exc:
        # Keep server addresses, authorization responses and keyboard data private.
        print('Wayland startup:',str(exc) if isinstance(exc,RuntimeError) else type(exc).__name__,flush=True)
        sys.exit(1)
