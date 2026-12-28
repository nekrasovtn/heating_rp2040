"""HA registry protocol tests with only HA import boundaries stubbed."""
import asyncio
import importlib.util
from pathlib import Path
import sys
import types
from unittest.mock import patch,AsyncMock
import unittest


def module():
    files=Path(__file__).resolve().parents[4]/'custom_components/boilernaya'
    spec=importlib.util.spec_from_file_location('boilernaya.screens',files/'screens.py')
    target=importlib.util.module_from_spec(spec)
    fake={}
    def api(path,**attributes):
        fake[path]=types.SimpleNamespace(**attributes)
    ident=lambda arg:arg
    ws=types.SimpleNamespace(require_admin=ident,async_response=ident,websocket_command=lambda _:ident)
    api('homeassistant.components',websocket_api=ws)
    for name in ('number','sensor','switch'):
        api('homeassistant.components.'+name,**{name.title()+'Entity':type(name,(),{})})
    api('homeassistant.components.update',UpdateEntity=object,UpdateEntityFeature=types.SimpleNamespace(INSTALL=1))
    api('homeassistant.core',callback=ident)
    api('homeassistant.exceptions',HomeAssistantError=ValueError)
    api('homeassistant.helpers.device_registry',DeviceInfo=dict)
    api('homeassistant.helpers.event',async_track_time_interval=lambda *args:None)
    api('homeassistant.helpers.storage',Store=lambda *a:AsyncMock())
    api('boilernaya.const',DOMAIN='boilernaya')
    with patch.dict(sys.modules,fake):
        spec.loader.exec_module(target)
    return target


class Screens(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.api=module()
        entry=types.SimpleNamespace(entry_id='entry')
        self.reg=self.api.Screens(None,entry)
        self.added=[]
        entry.runtime_data=types.SimpleNamespace(services={'moy_screens':self.reg})
        for platform in ['sensor','number','switch','update']:
            self.api.attach(entry,platform,self.added.extend)

    async def pair(self,n):
        msg={'key':str(n)*64,'pin':f'{n:06d}','state':{'board':'w2','version':'1','brightness':50,'ignored':'secret'}}
        self.assertFalse((await self.reg.sync('owner',msg))['paired'])
        rooms=await self.reg.manage(dict(action='pair',name='Room '+str(n),pin=msg['pin']))
        self.assertNotIn(msg['key'],str(rooms))
        self.assertNotIn('secret',str(rooms))
        return rooms[-1]['uid'],msg

    async def test_isolation(self):
        a,one=await self.pair(1)
        b,two=await self.pair(2)
        self.assertEqual(len(self.added),8)
        self.reg.notify=lambda uid:None
        self.assertFalse((await self.reg.sync('other',one))['paired'])
        requests=[asyncio.create_task(self.reg.sync('owner',m)) for m in (one,two)]
        await asyncio.sleep(.01)
        self.reg.send(a,'brightness',30)
        self.reg.send(b,'wake')
        results=await asyncio.gather(*requests)
        self.assertEqual([r['action'] for r in results],['brightness','wake'])
        with self.assertRaises(ValueError):
            self.reg.send(a,'emmc')
        with self.assertRaises(ValueError):
            self.reg.send(b,'brightness',2)
        self.assertNotIn('ignored',self.reg.live[b][0])
        self.reg.entities.pop(a)
        await self.reg.manage(dict(action='remove',uid=a))
        with self.assertRaises(ValueError):
            self.reg.send(a,'wake')
        self.assertIn(b,self.reg.known)

    async def test_wrong_code_and_replay(self):
        with self.assertRaises(ValueError):
            await self.reg.manage(dict(action='pair',pin='222222'))
        a,_=await self.pair(1)
        with self.assertRaises(ValueError):
            await self.reg.manage(dict(action='pair',pin='000001'))
        self.assertEqual(len(self.reg.known),1)
