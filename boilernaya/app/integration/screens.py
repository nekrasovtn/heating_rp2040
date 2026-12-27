"""Outbound Moy Dom OS sessions. Never expose a port, a host shell or the HA token."""
from __future__ import annotations

import asyncio
from datetime import timedelta
import hashlib
import re
import secrets
from time import monotonic

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.components.number import NumberEntity
from homeassistant.components.sensor import SensorEntity
from homeassistant.components.switch import SwitchEntity
from homeassistant.components.update import UpdateEntity, UpdateEntityFeature
from homeassistant.core import callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.event import async_track_time_interval
from homeassistant.helpers.storage import Store
from .const import DOMAIN


ACTIONS = {'sleep','wake','brightness','idle','ui','check','update'}


def clean(data):
    state={k:str(data.get(k) or '')[:128] for k in ('board','version','ui','available','message','driver')}
    for k in ('width','height','brightness','idle'):
        x=data.get(k)
        state[k]=x if type(x) is int and 0<=x<=16384 else 0
    state.update(awake=data.get('awake') is True,busy=data.get('busy') is True)
    return state


class Screens:
    def __init__(self,hass,entry):
        self.hass=hass
        self.store=Store(hass,1,DOMAIN+'.screens.'+entry.entry_id)
        self.known={}
        self.pending={}
        self.live={}
        self.entities={}
        self.platforms={}
        self.waiters={}
        self.commands={}
        self.lock=asyncio.Lock()

    async def start(self,entry):
        self.known=await self.store.async_load() or {}
        entry.async_on_unload(async_track_time_interval(self.hass,self.expire,timedelta(seconds=15)))

    @callback
    def expire(self,now):
        for table in (self.pending,self.live):
            for uid,(_,stamp) in list(table.items()):
                if monotonic()-stamp>50:
                    table.pop(uid)
                    self.commands.pop(uid,None)
                    self.notify(uid)

    @callback
    def notify(self,uid):
        for ent in self.entities.get(uid,[]):
            if ent.hass and ent.entity_id:
                ent.async_write_ha_state()

    def attach(self,uid):
        bucket=self.entities.setdefault(uid,[])
        for name,(add,cls) in self.platforms.items():
            if not any(isinstance(ent,cls) for ent in bucket):
                ent=cls(self,uid)
                bucket.append(ent)
                add([ent])

    def send(self,uid,action,value=None):
        if uid not in self.live or uid not in self.known:
            raise HomeAssistantError('Экран не на связи')
        if action not in ACTIONS or (action=='brightness' and (type(value) is not int or not 10<=value<=100)) or (
                action=='idle' and (type(value) is not int or value not in (0,1,5,10,15,30,60))):
            raise HomeAssistantError('Недопустимая команда')
        q=self.commands.setdefault(uid,[])
        if len(q)>=6:
            raise HomeAssistantError('Дождитесь ответа от экрана')
        q.append((action,value,monotonic()))
        if uid in self.waiters:
            self.waiters[uid].set()

    async def sync(self,user,msg):
        key=hashlib.sha256(msg['key'].encode()).hexdigest()
        uid=key[:16]
        row=self.known.get(uid)
        if not row:
            pin=msg['pin']
            if re.fullmatch('[0-9]{6}',pin) and (len(self.pending)<32 or uid in self.pending):
                self.pending[uid]=((pin,user,key),monotonic())
            else:
                self.pending.pop(uid,None)
            return {'paired':False}
        if user!=row['user'] or not secrets.compare_digest(key,row['key']):
            return {'paired':False}
        state=clean(msg['state'])
        previous=self.live.get(uid)
        self.live[uid]=(state,monotonic())
        if not previous or previous[0]!=state:
            self.notify(uid)
        event=self.waiters[uid]=asyncio.Event()
        try:
            if not self.commands.get(uid):
                try:
                    await asyncio.wait_for(event.wait(),14)
                except TimeoutError:
                    pass
            if uid not in self.known:
                return {'paired':False}
            q=self.commands.get(uid,[])
            while q:
                action,value,when=q.pop(0)
                if monotonic()-when<=20:
                    return dict(paired=True,action=action,value=value)
            return {'paired':True}
        finally:
            if self.waiters.get(uid) is event:
                self.waiters.pop(uid,None)

    async def manage(self,msg):
        action=msg['action']
        async with self.lock:
            if action=='pair':
                pin=msg.get('pin','')
                matches=[(u,owner,key) for u,((p,owner,key),ts) in self.pending.items()
                         if monotonic()-ts<15 and secrets.compare_digest(p,pin)]
                if len(matches)!=1:
                    raise HomeAssistantError('Проверьте код. Панель должна войти в этот дом. Если код только появился, подождите несколько секунд.')
                uid,user,key=matches[0]
                record=dict(user=user,key=key,name=msg.get('name','').strip()[:40] or 'Экран '+uid[:4])
                records={**self.known,uid:record}
                await self.store.async_save(records)
                self.known=records
                self.pending.pop(uid,None)
                self.attach(uid)
            elif action=='remove':
                uid=msg.get('uid')
                if uid in self.known:
                    records={k:v for k,v in self.known.items() if k!=uid}
                    await self.store.async_save(records)
                    self.known=records
                    self.live.pop(uid,None)
                    self.commands.pop(uid,None)
                    if uid in self.waiters:
                        self.waiters[uid].set()
                    self.notify(uid)
                    for ent in self.entities.pop(uid,[]):
                        if ent.hass and ent.entity_id:
                            await ent.async_remove(force_remove=True)
            elif action!='list':
                self.send(msg.get('uid'),action,msg.get('value'))
            return [dict(uid=u,name=v['name'],online=u in self.live,**self.live.get(u,({},0))[0])
                    for u,v in self.known.items()]


class Display:
    _attr_has_entity_name=True
    _attr_should_poll=False

    def __init__(self,registry,uid):
        self.registry=registry
        self.uid=uid
        self._attr_unique_id='moy_os_'+uid+'_'+type(self).__name__
        self._attr_device_info=DeviceInfo(identifiers={(DOMAIN,'moy_os_'+uid)},
            name=registry.known[uid]['name'],manufacturer='Бойлерная',model='Мой дом OS')

    @property
    def available(self):
        return self.uid in self.registry.live

    @property
    def state_data(self):
        return self.registry.live.get(self.uid,({},0))[0]


class ScreenVersion(Display,SensorEntity):
    _attr_name='Версия ОС'
    _attr_icon='mdi:monitor-dashboard'

    @property
    def native_value(self):
        return self.state_data.get('version')

    @property
    def extra_state_attributes(self):
        return dict(self.state_data)


class ScreenPower(Display,SwitchEntity):
    _attr_name='Изображение'
    _attr_icon='mdi:monitor'

    @property
    def is_on(self):
        return self.state_data.get('awake')

    async def async_turn_on(self,**kwargs):
        self.registry.send(self.uid,'wake')

    async def async_turn_off(self,**kwargs):
        self.registry.send(self.uid,'sleep')


class ScreenBrightness(Display,NumberEntity):
    _attr_name='Яркость'
    _attr_native_min_value=10
    _attr_native_max_value=100
    _attr_native_step=1
    _attr_native_unit_of_measurement='%'
    _attr_icon='mdi:brightness-6'

    @property
    def native_value(self):
        return self.state_data.get('brightness')

    async def async_set_native_value(self,value):
        self.registry.send(self.uid,'brightness',int(value))


class ScreenUpdate(Display,UpdateEntity):
    _attr_name='Мой дом OS'
    _attr_supported_features=UpdateEntityFeature.INSTALL

    @property
    def installed_version(self):
        return self.state_data.get('version')

    @property
    def latest_version(self):
        return self.state_data.get('available') or self.installed_version

    async def async_install(self,version,backup,**kwargs):
        if backup or not self.state_data.get('available') or version not in (None,self.latest_version):
            raise HomeAssistantError('Проверьте доступную версию на панели')
        self.registry.send(self.uid,'update')


def attach(entry,platform,add):
    registry=entry.runtime_data.services.get('moy_screens')
    if registry:
        cls={'sensor':ScreenVersion,'update':ScreenUpdate,'number':ScreenBrightness,'switch':ScreenPower}[platform]
        registry.platforms[platform]=(add,cls)
        for uid in registry.known:
            registry.attach(uid)


def registry(hass):
    for entry in hass.config_entries.async_entries(DOMAIN):
        if hub:=getattr(entry,'runtime_data',None):
            if manager:=hub.services.get('moy_screens'):
                return manager
    raise HomeAssistantError('Сначала настройте интеграцию «Бойлерная»')


@websocket_api.websocket_command({vol.Required('type'):'boilernaya/screen_sync',
    vol.Required('state'):dict,vol.Required('key'):vol.Match(r'^[0-9a-f]{64}$'),
    vol.Required('pin'):vol.Match(r'^(?:[0-9]{6})?$')})
@websocket_api.async_response
async def sync(hass,connection,msg):
    data=await registry(hass).sync(connection.user.id,msg)
    connection.send_result(msg['id'],data)


@websocket_api.websocket_command({vol.Required('type'):'boilernaya/screens',
    vol.Required('action'):vol.In(ACTIONS|{'list','pair','remove'}),
    vol.Optional('uid'):str,vol.Optional('name'):str,vol.Optional('pin'):vol.Match(r'^[0-9]{6}$'),
    vol.Optional('value'):int,vol.Optional('actor'):str})
@websocket_api.require_admin
@websocket_api.async_response
async def manage(hass,connection,msg):
    if 'actor' in msg:
        user=await hass.auth.async_get_user(msg['actor'])
        if not user or not user.is_admin or not user.is_active:
            connection.send_error(msg['id'],'unauthorized','Управление доступно администратору дома')
            return
    try:
        connection.send_result(msg['id'],await registry(hass).manage(msg))
    except HomeAssistantError as exc:
        connection.send_error(msg['id'],'invalid',str(exc))
