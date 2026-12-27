"""Reversible GPU selection for Orange Pi Quick 2 only. The original runtime stays intact."""
import argparse
import ast
import hashlib
import os
from pathlib import Path
import re
import subprocess as sp
import time

BASE=Path('/opt/moy-opi')
BROWSER=BASE/'runtime/opt/panel/browser.py'
DIGEST='743164507d57876e63192e0abdceb76d6c3aa1a00770f8b3cdfb2b63bc724939'
SERVICE='moy-opi.service'
TRIAL=Path('/run/moy-quick2-graphics')
SAVED=BASE/'graphics'
DROP=Path('systemd/system/moy-opi.service.d/94-moy-graphics.conf')
TEMP=Path('/run')/DROP
PERMANENT=Path('/etc')/DROP


def shell(*args):
    return sp.check_output(args,timeout=45,text=True).strip()


def require(ok,reason):
    if not ok:
        raise ValueError(reason)


def render(browser,mode,diagnostics=True):
    require(hashlib.sha256(browser).hexdigest()==DIGEST,'Эта сборка Quick 2 не поддерживается')
    require(mode in ('gles','gl'),'Неизвестный режим')
    text=browser.decode().replace("'--use-angle=gles',",
          "'--use-angle="+mode+"','--ignore-gpu-blocklist','--enable-gpu',")
    text=text.replace('asyncio.wait_for(waiter,20)',"asyncio.wait_for(waiter,100 if method=='Target.getTargets' else 20)")
    # Whitelist diagnostics so that no Chromium window titles or URLs are ever logged.
    text=text.replace("        self.panel.stats.update(driver=driver", """        print("Orange GPU", {k:str(attrs.get(k,''))[:150] for k in ('glVendor','glVersion','glImplementationParts','softwareRendering','inProcessGpu')},flush=True)
        self.panel.stats.update(driver=driver""")
    if diagnostics:
        # Drain the child even when it emits long lines. Never forward raw stderr.
        text=text.replace('stdout=-3,stderr=-3)', 'stdout=-3,stderr=asyncio.subprocess.PIPE)\n            self.gpu_log = asyncio.create_task(self.gpu_errors())')
        text=text.replace('    async def listen(self):', """    async def gpu_errors(self):
        patterns = ((b'permission denied', 'access-denied'),
                    (b'failed to load driver', 'mesa-driver'),
                    (b'egl_not_initialized', 'egl-init'),
                    (b'egl_bad_match', 'egl-config'),
                    (b'eglcreatecontext', 'egl-context'),
                    (b'gl implementation', 'gl-backend'),
                    (b'failed to create gbm', 'gbm'),
                    (b'gpu process exited', 'gpu-exit'),
                    (b'gpu process launch failed', 'gpu-start'),
                    (b'webgl2', 'webgl2'),
                    (b'gles3', 'gles3'))
        seen,tail = set(),b''
        while chunk := await self.child.stderr.read(4096):
            data = tail + chunk.lower()
            for token,label in patterns:
                if token in data and label not in seen:
                    seen.add(label)
                    print('Orange GPU signal',label,flush=True)
            tail = data[-32:]

    async def listen(self):""")
    compile(text,'browser.py','exec')
    return text.encode()


def write(path,data):
    path.parent.mkdir(parents=True,exist_ok=True,mode=0o755)
    temp=path.with_suffix('.moy-new')
    with temp.open('xb') as f:
        f.write(data)
        os.fchmod(f.fileno(),0o644)
    temp.replace(path)


def overlay(folder):
    return ('[Service]\nBindReadOnlyPaths='+str(folder)+'/browser.py:/opt/panel/browser.py\n').encode()


def put(folder,drop,mode):
    folder.mkdir(exist_ok=True,mode=0o755)
    write(folder/'browser.py',render(BROWSER.read_bytes(),mode,folder==TRIAL))
    write(folder/'mode',mode.encode())
    write(drop,overlay(folder))


def remove(target,folder):
    if target.exists():
        require(target.read_bytes()==overlay(folder),'Файл настроек изменён вручную')
        target.unlink()


def restart():
    shell('systemctl','daemon-reload')
    shell('systemctl','reset-failed',SERVICE)
    shell('systemctl','restart',SERVICE)


def result():
    invocation=shell('systemctl','show','-p','InvocationID','--value',SERVICE)
    if not re.fullmatch('[a-f0-9]{32}',invocation):
        return None
    lines=shell('journalctl','-b','--no-pager','-o','cat','-n','500',
                '_SYSTEMD_INVOCATION_ID='+invocation).splitlines()
    info={}
    for line in lines:
        if line.startswith('Chromium {') and len(line)<4096:
            info=ast.literal_eval(line.split(' UI ',1)[0].removeprefix('Chromium '))
        if line.startswith('Screen ready ') and info:
            for detail in lines:
                if detail.startswith('Orange GPU '):
                    print(detail)
            return info
    return None


def hardware(info):
    text=str(info.get('driver','')).lower()
    return ('mali' in text or 'panfrost' in text) and not re.search('llvmpipe|softpipe|swiftshader',text) and all(
        str(info.get(k,'')).startswith('enabled') for k in ('compositing','raster'))


def report(info):
    print('Chromium ·',info.get('driver') or 'драйвер не определён','· композиция',info.get('compositing'),
          '· растр',info.get('raster'),'·',info.get('width'),'×',info.get('height'),flush=True)


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('action',choices=['try','keep','undo','status'])
    parser.add_argument('--angle',choices=['gles','gl'],default='gles')
    args=parser.parse_args()
    require(os.geteuid()==0,'Нужен sudo')
    require(re.search(r'orange\s*pi\s*3[ -]*lts\b',Path('/proc/device-tree/model').read_text(),re.I),'Только для Orange Pi 3 LTS')
    if args.action=='undo':
        remove(TEMP,TRIAL)
        remove(PERMANENT,SAVED)
        restart()
        print('Штатный запуск Quick 2 восстановлен')
        return
    require(BROWSER.is_file() and Path('/run/moy-opi-selected').is_file(),
            'Сначала запустите Orange Quick 2')
    current=result()
    require(current,'Дождитесь открытия интерфейса и повторите команду')
    report(current)
    if args.action=='status':
        return
    require((BASE/'confirmed').exists(),'Если хотите оставить Quick 2, сначала подтвердите её командой keep штатного установщика.')
    require(not PERMANENT.exists(),'Уже сохранена настройка. Для возврата используйте undo.')
    if args.action=='keep':
        require(hardware(current) and TEMP.is_file() and TEMP.read_bytes()==overlay(TRIAL),'Нет успешной пробы')
        mode=(TRIAL/'mode').read_text()
        put(SAVED,PERMANENT,mode)
        remove(TEMP,TRIAL)
        shell('systemctl','daemon-reload')
        print('Выбранный профиль сохранён для последующих загрузок.')
        return
    if hardware(current):
        print('Ускорение уже включено.')
        return
    require(not TEMP.exists(),'Сначала отмените предыдущую пробу командой undo.')
    print('Проверка ANGLE',args.angle,'· разрешение и профиль HA сохраняются',flush=True)
    ok=False
    try:
        put(TRIAL,TEMP,args.angle)
        restart()
        for _ in range(75):
            time.sleep(2)
            info=result()
            if info:
                report(info)
                ok=hardware(info) and all(current[k]==info[k] for k in ('width','height'))
                break
        if ok:
            print('Обнаружено ускорение. Проверьте прокрутку. Для сохранения используйте keep. Перезагрузка снимает пробу.')
    finally:
        if not ok and TEMP.exists():
            remove(TEMP,TRIAL)
            restart()
            print('Аппаратная отрисовка не подтверждена. Возвращён штатный запуск Quick 2.')


if __name__=='__main__':
    try:
        main()
    except (ValueError,OSError,sp.SubprocessError) as error:
        raise SystemExit(str(error))
