"""Own one Chromium kiosk via inherited anonymous pipes. No debugging socket."""
import asyncio
import json
import os
from pathlib import Path
import math
import sys

# Give Chromium the two FDs required by the DevTools pipe after Python's close_fds.
if __name__ == '__main__' and sys.argv[1:2]==['--pipe']:
    read,write = (os.dup(int(v)) for v in sys.argv[2:4])
    os.dup2(read,3,inheritable=True)
    os.dup2(write,4,inheritable=True)
    os.set_inheritable(3,True)
    os.set_inheritable(4,True)
    for fd in set(map(int,sys.argv[2:4]))-{3,4}:
        os.close(fd)
    os.execv(sys.argv[4],sys.argv[4:])

from panel_web import APP, ENTRY, LOCAL


class Browser:
    def __init__(self,panel):
        self.panel = panel
        self.seq = 0
        self.requests = {}
        self.documents = asyncio.Queue()
        self.session = None
        self.error = False
        self.closed = asyncio.Event()
        self.main_frame = None

    async def start(self,profile,screen):
        # Keep the display at scale 1. Browser zoom changes logical units, not HDMI mode.
        args = ['/usr/lib/chromium/chromium','--ozone-platform=wayland','--kiosk','--class=moy-panel',
                '--use-gl=angle','--use-angle=gles','--enable-gpu-rasterization','--no-default-browser-check','--no-first-run',
                '--disable-session-crashed-bubble','--disable-background-networking','--disable-pinch',
                '--disable-breakpad','--disable-extensions','--disable-translate','--noerrdialogs',
                '--password-store=basic','--user-data-dir='+str(profile),'--remote-debugging-pipe','about:blank']
        profile.mkdir(mode=0o700,parents=True,exist_ok=True)
        prefs = profile/'Default/Preferences'
        prefs.parent.mkdir(exist_ok=True)
        options = json.loads(prefs.read_text()) if prefs.is_file() else {}
        options.update(credentials_enable_service=False,translate=dict(enabled=False))
        options.setdefault('profile',{}).update(password_manager_enabled=False,exit_type='Normal')
        w,h = screen['width'],screen['height']
        self.zoom = max(.85,min(3,max(w,h)/1152,min(w,h)/720))
        options.setdefault('partition',{})['default_zoom_level'] = {'x':math.log(self.zoom,1.2)}
        prefs.write_text(json.dumps(options))
        r1,w1 = os.pipe()
        r2,w2 = os.pipe()
        try:
            self.child = await asyncio.create_subprocess_exec(sys.executable,'-I',__file__,'--pipe',
                str(r1),str(w2),*args,pass_fds=(r1,w2),stdout=-3,stderr=-3)
        finally:
            os.close(r1)
            os.close(w2)
        loop = asyncio.get_running_loop()
        self.reader = asyncio.StreamReader(limit=16*1024**2)
        self.rx,_ = await loop.connect_read_pipe(lambda:asyncio.StreamReaderProtocol(self.reader),os.fdopen(r2,'rb'))
        self.tx,_ = await loop.connect_write_pipe(asyncio.Protocol,os.fdopen(w1,'wb'))
        self.reader_task = asyncio.create_task(self.listen())
        self.nav_task = asyncio.create_task(self.navigate())

    async def stop(self):
        for task in (self.reader_task,self.nav_task):
            task.cancel()
        await asyncio.gather(self.reader_task,self.nav_task,return_exceptions=True)
        self.tx.close()
        self.rx.close()
        if self.child.returncode is None:
            self.child.terminate()
            try:
                await asyncio.wait_for(self.child.wait(),4)
            except TimeoutError:
                self.child.kill()
                await self.child.wait()

    async def listen(self):
        try:
            while True:
                event = json.loads((await self.reader.readuntil(b'\0'))[:-1])
                if 'id' in event:
                    answer = self.requests.get(event['id'])
                    if answer and not answer.done():
                        answer.set_result(event)
                elif event.get('method')=='Fetch.requestPaused':
                    self.documents.put_nowait(event['params'])
                elif (event.get('method')=='Page.navigatedWithinDocument' and self.panel.home.state and
                      event['params']['url'].endswith('#moy-cancel')):
                    self.panel.exit.set()
                elif event.get('method')=='Inspector.targetCrashed':
                    break
        except (asyncio.IncompleteReadError,ConnectionError):
            pass
        finally:
            self.closed.set()
            for waiter in self.requests.values():
                if not waiter.done():
                    waiter.set_exception(ConnectionError('Chromium pipe closed'))

    async def call(self,method,**params):
        self.seq += 1
        seq = self.seq
        msg = dict(id=seq,method=method,params=params)
        if self.session and not method.startswith(('Browser.','SystemInfo.','Target.')):
            msg['sessionId'] = self.session
        waiter = self.requests[seq] = asyncio.get_running_loop().create_future()
        try:
            self.tx.write(json.dumps(msg).encode()+b'\0')
            response = await asyncio.wait_for(waiter,20)
            if 'error' in response:
                raise RuntimeError('Chromium: '+method+' '+str(response['error']['code']))
            return response['result']
        finally:
            del self.requests[seq]

    async def evaluate(self,expression):
        data = await self.call('Runtime.evaluate',expression=expression,returnByValue=True)
        return data.get('result',{}).get('value')

    async def navigate(self):
        # Do not let an OAuth code reach the network. The login has a separate
        # disposable profile and never receives an authenticated dashboard.
        while True:
            req = await self.documents.get()
            url = req['request']['url']
            home = self.panel.home
            login = bool(home.state) and not self.panel.active
            ours = url.split('?',1)[0] == LOCAL+(ENTRY if self.panel.active else '/')
            remote = login and url.startswith(home.server+'/')
            callback = remote and url.split('?',1)[0]==home.server+'/moy-dom-os/callback'
            if (ours or remote) and not callback and req['frameId']==self.main_frame:
                await self.call('Fetch.continueRequest',requestId=req['requestId'])
                continue
            await self.call('Fetch.failRequest',requestId=req['requestId'],errorReason='Aborted')
            if req['frameId']!=self.main_frame:
                continue
            if callback:
                try:
                    self.error = not await home.accept(url)
                except Exception:
                    self.error = True
                self.panel.exit.set()
            elif login:
                self.error = True
                self.panel.exit.set()

    async def open(self,screen):
        for _ in range(80):
            pages = (await self.call('Target.getTargets'))['targetInfos']
            target = next((p for p in pages if p['type']=='page' and p['url']=='about:blank'),None)
            if target:
                break
            await asyncio.sleep(.1)
        if not target:
            raise RuntimeError('Chromium did not open a window')
        self.session = (await self.call('Target.attachToTarget',targetId=target['targetId'],flatten=True))['sessionId']
        await self.call('Page.enable')
        self.main_frame = (await self.call('Page.getFrameTree'))['frameTree']['frame']['id']
        await self.call('Fetch.enable',patterns=[dict(resourceType='Document',requestStage='Request')])
        w,h = screen['width'],screen['height']
        for _ in range(60):
            if await self.evaluate('[outerWidth,outerHeight]')==[w,h]:
                break
            await asyncio.sleep(.12)
        else:
            raise RuntimeError('Window did not cover HDMI at native size')
        # Chromium page zoom through per-origin prefs is preferred over emulation,
        # which may force a second undersized framebuffer on native Wayland.
        if self.panel.active:
            version = await self.call('Browser.getVersion')
            await self.call('Network.setUserAgentOverride',
                userAgent=version['userAgent']+' BoilernayaAndroid/'+self.panel.release.version)
        cookie = await self.call('Network.setCookie',url=LOCAL+'/',name='panel',value=self.panel.secret,
                                 path='/',httpOnly=True,sameSite='Strict')
        if not cookie.get('success'):
            raise RuntimeError('Cannot isolate panel')
        self.panel.stats.update(screen)
        self.panel.stats['zoom'] = self.zoom
        await self.gpu()
        await self.call('Page.navigate',url=LOCAL+(ENTRY if self.panel.active else '/'))

    async def gpu(self):
        gpu = (await self.call('SystemInfo.getInfo'))['gpu']
        attrs,status = gpu.get('auxAttributes') or {},gpu.get('featureStatus') or {}
        driver = attrs.get('glRenderer','') or (gpu.get('devices') or [{}])[0].get('deviceString','')
        self.panel.stats.update(driver=driver,compositing=status.get('gpu_compositing',''),
                                raster=status.get('rasterization',''))

    async def authorize(self,server):
        url = self.panel.home.authorize(server)
        await self.call('Network.deleteCookies',name='panel',url=LOCAL+'/')
        script = ('if(window===top && location.origin==='+json.dumps(server)+'){\n'+
                  (APP/'keyboard.js').read_text()+'\n}')
        await self.call('Page.addScriptToEvaluateOnNewDocument',source=script,worldName='Touch')
        res = await self.call('Page.navigate',url=url)
        if res.get('errorText') and res['errorText']!='net::ERR_ABORTED':
            self.error = True
            self.panel.exit.set()
