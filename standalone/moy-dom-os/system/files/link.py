"""Outbound authenticated session. Remote HA never receives the local management socket."""
import asyncio
import hashlib
import secrets
import time
from pathlib import Path
import aiohttp


class Link:
    def __init__(self,panel):
        self.panel=panel
        self.home=panel.home
        self.pin=''
        self.deadline=0
        self.online=False
        self.handle=hashlib.sha256(('moy-os/'+self.home.profile).encode()).hexdigest()
        self.marker=Path.home()/('linked-'+self.handle)
        self.changed=asyncio.Event()

    def info(self,action):
        if not self.home.refresh:
            return dict(login=False)
        if action=='pair':
            self.pin=f'{secrets.randbelow(1000000):06d}'
            self.deadline=time.monotonic()+300
            self.changed.set()
        if action=='unlink':
            self.pin=''
            self.marker.unlink(missing_ok=True)
            self.changed.set()
        return dict(login=True,pin=self.code(),linked=self.marker.exists(),online=self.online)

    def code(self):
        return self.pin if time.monotonic()<self.deadline else ''

    async def control(self,session,action='status',value=None):
        # Never pass an arbitrary HA message to the privileged service.
        if action not in ('status','brightness','idle','sleep','wake','check','update','ui'):
            return {}
        async with session.post('http://localhost/local',json=dict(action=action,value=value)) as res:
            return await res.json()

    async def run(self):
        if not self.home.refresh:
            return
        async with aiohttp.ClientSession(connector=aiohttp.UnixConnector(path='/run/moy-local.sock'),
                                        timeout=aiohttp.ClientTimeout(total=10)) as local:
            while self.home.refresh:
                self.online=False
                self.changed.clear()
                if not (self.code() or self.marker.exists()):
                    await self.changed.wait()
                    continue
                try:
                    auth=await self.home.session()
                    async with self.home.http.ws_connect(self.home.server+'/api/websocket',heartbeat=25,max_msg_size=32768) as ws:
                        if (await ws.receive_json(timeout=10))['type']!='auth_required':
                            raise ValueError()
                        await ws.send_json(dict(type='auth',access_token=auth['token']))
                        if (await ws.receive_json(timeout=10))['type']!='auth_ok':
                            raise ValueError()
                        mid=0
                        while self.home.refresh and (self.code() or self.marker.exists()):
                            mid+=1
                            state=await self.control(local)
                            state.update(ui=self.panel.release.version, **{k:self.panel.stats.get(k) for k in ('width','height','driver')})
                            await ws.send_json(dict(id=mid,type='boilernaya/screen_sync',key=self.handle,pin=self.code(),state=state))
                            msg=await ws.receive_json(timeout=27)
                            if msg.get('id')!=mid or not msg.get('success'):
                                raise ValueError()
                            result=msg['result']
                            if not self.marker.exists() and not self.code():
                                break
                            if result.get('paired'):
                                self.marker.touch()
                                self.pin=''
                                self.online=True
                                if 'action' in result:
                                    await self.control(local,result['action'],result.get('value'))
                            elif self.marker.exists() and not self.code():
                                self.marker.unlink(missing_ok=True)
                                break
                            await asyncio.sleep(.2 if result.get('action') else 1)
                except (OSError,ValueError,KeyError,aiohttp.ClientError,TimeoutError,TypeError):
                    self.online=False
                    try:
                        await asyncio.wait_for(self.changed.wait(),12)
                    except TimeoutError:
                        pass
