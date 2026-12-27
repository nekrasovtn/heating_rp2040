"""Only the local kiosk account can talk to this service. No network listener."""
import asyncio
import grp
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import subprocess as sp
import sys
import time

from aiohttp import web
sys.path.insert(0,str(Path(__file__).resolve().parent))
import emmc
import release

LOCAL=Path('/run/moy-local.sock')
M=release.M
STATE=M/'state'
PREF=STATE/'settings.json'
VERSION=json.loads(Path(__file__).with_name('version.json').read_text())
BOARD=Path('/etc/moy-board').read_text().strip()
SLOT=Path('/etc/moy-slot').read_text().strip()
settings=dict(brightness=100,idle=0,automatic=False)
if PREF.exists():
    settings.update(json.loads(PREF.read_text()))
status=dict(**VERSION,board=BOARD,slot=SLOT,awake=True,message='',available='',candidate=0,busy=False)
emmc_test=None
jobs=set()
last_touch=time.monotonic()


def wifi():
    return next((p.name for p in Path('/sys/class/net').glob('wl*') if re.fullmatch(r'\w{1,15}',p.name)),'')


def wlan_config(ssid,password):
    data=ssid.encode()
    if not (1<=len(data)<=32 and 8<=len(password.encode())<=63):
        raise ValueError('Проверьте имя сети и пароль WPA2 (8–63 байта)')
    key=hashlib.pbkdf2_hmac('sha1',password.encode(),data,4096,32).hex()
    return ('network={\n  ssid='+data.hex()+'\n  scan_ssid=1\n  key_mgmt=WPA-PSK\n  psk='+key+'\n}\n').encode()


def ip():
    return [a['local'] for port in json.loads(sp.check_output(['ip','-j','-4','address','show','scope','global'],timeout=3))
            for a in port['addr_info']]


def reboot():
    sp.run(['systemctl','--no-block','reboot'],check=True)


async def job(action):
    global emmc_test
    try:
        if action=='emmc':
            target=emmc_test[0]
            emmc_test=None
            await asyncio.to_thread(emmc.action,target)
            status['message']='Готово. Выключите приставку и извлеките установочный носитель.'
            status['installed']=True
        elif action=='check':
            meta=await asyncio.to_thread(release.latest,BOARD)
            if meta['build']>VERSION['build']:
                status.update(candidate=meta['build'],available=meta['version'],message='Есть обновление системы')
            else:
                status.update(candidate=0,available='',message='Установлена последняя версия ОС')
        elif action=='ui':
            await asyncio.to_thread(sp.run,['systemctl','start','moy-opi-update.service'],check=True)
            status['message']='Проверка интерфейса завершена. Обновление применится после 5 минут покоя.'
        elif action=='update':
            await asyncio.to_thread(release.upgrade,BOARD,SLOT,VERSION['build'],status['candidate'])
            status['message']='Перезагрузка через 5 секунд'
            await asyncio.sleep(5)
            reboot()
    except ValueError as exc:
        status['message']=str(exc)[:160]
    except Exception as exc:
        print('Operation failed',action,type(exc).__name__)
        status['message']='Не удалось завершить операцию. Проверьте сеть и системный журнал.'
    finally:
        status['busy']=False


def start(action):
    if status['busy'] or (M/'next').exists():
        raise ValueError('Дождитесь завершения операции')
    if action=='update' and not status['candidate']:
        raise ValueError('Сначала проверьте наличие обновлений')
    status.update(busy=True,message={'emmc':'Запись на eMMC. Не отключайте питание.',
        'update':'Загрузка и проверка ОС…'}.get(action,'Проверка выпуска…'))
    task=asyncio.create_task(job(action))
    jobs.add(task)
    task.add_done_callback(jobs.discard)


async def local(request):
    global emmc_test,last_touch
    try:
        data=json.loads(await request.read())
        action=data.get('action','status')
        if action=='wifi':
            interface=wifi()
            if not interface:
                raise ValueError('Адаптер Wi-Fi не определён')
            release.atomic(STATE/'wifi.conf',wlan_config(data['ssid'],data['password']))
            await asyncio.to_thread(sp.run,['systemctl','restart','moy-wifi@'+interface+'.service'],check=True,timeout=12)
        elif action in ('brightness','idle','automatic'):
            v=data.get('value')
            if not ((action=='automatic' and type(v) is bool) or
                    (type(v) is int and ((action=='brightness' and 10<=v<=100) or
                    (action=='idle' and v in (0,1,5,10,15,30,60))))):
                raise ValueError('Недопустимое значение')
            settings[action]=v
            release.atomic(PREF,json.dumps(settings).encode())
            last_touch=time.monotonic()
            status['awake']=True
        elif action in ('sleep','wake','touch'):
            last_touch=time.monotonic()
            status['awake']=action!='sleep'
        elif action=='probe':
            if status['busy']:
                raise ValueError('Дождитесь завершения операции')
            dev=await asyncio.to_thread(emmc.action)
            emmc_test=(dev,secrets.token_hex(16),time.monotonic()+120)
            return web.json_response(dict(target=str(dev[1]),confirm=emmc_test[1]))
        elif action=='emmc':
            if not emmc_test or time.monotonic()>emmc_test[2] or data.get('confirm')!=emmc_test[1]:
                raise ValueError('Сначала проверьте eMMC')
            start(action)
        elif action in ('check','update','ui'):
            start(action)
        elif action=='poweroff' and status.get('installed'):
            sp.run(['systemctl','--no-block','poweroff'],check=True)
        elif action!='status':
            raise ValueError('Неизвестная команда')
        if settings['idle'] and time.monotonic()-last_touch>settings['idle']*60:
            status['awake']=False
        result={**settings,**status}
        if data.get('details'):
            result.update(ip=await asyncio.to_thread(ip),wifi=bool(wifi()),kernel=os.uname().release)
        return web.json_response(result)
    except ValueError as error:
        return web.json_response({'error':str(error)[:160]},status=400)
    except Exception:
        return web.json_response({'error':'Операция недоступна'},status=400)


async def main():
    app=web.Application(client_max_size=4096)
    app.router.add_post('/local',local)
    runner=web.AppRunner(app,access_log=None)
    await runner.setup()
    LOCAL.unlink(missing_ok=True)
    await web.UnixSite(runner,str(LOCAL)).start()
    os.chown(LOCAL,0,grp.getgrnam('moy-opi').gr_gid)
    LOCAL.chmod(0o660)
    await asyncio.sleep(180)
    while True:
        if not status['busy'] and not (M/'next').exists():
            start('check')
            await asyncio.gather(*list(jobs))
            if settings['automatic'] and not (M/'trying').exists() and status['candidate'] and time.monotonic()-last_touch>900 and not status['busy']:
                start('update')
        await asyncio.sleep(21600)


if __name__=='__main__':
    asyncio.run(main())
