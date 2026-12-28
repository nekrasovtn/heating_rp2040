"""Read-only graphics report for the old Orange Quick 2 and for native Moy Dom OS."""
import ast
from pathlib import Path
import platform
import re
import subprocess
import time

SYS=Path('/sys')


def text(path):
    try:
        return path.read_text().strip()
    except OSError:
        return ''


def summary(stats):
    driver=str(stats.get('driver',''))
    if re.search('llvmpipe|softpipe|swiftshader|swrast|software rasterizer',driver,re.I):
        return 'Программная отрисовка Chromium'
    if not re.search('panfrost|mali',driver,re.I):
        return 'Драйвер Chromium не определён'
    if not str(stats.get('compositing','')).startswith('enabled'):
        return 'Проверьте композицию Chromium'
    if not str(stats.get('raster','')).startswith('enabled'):
        return 'Проверьте растеризацию Chromium'
    return 'Chromium сообщает об аппаратной композиции и растеризации'


def usage():
    result={}
    for p in Path('/proc').glob('[0-9]*'):
        label=text(p/'comm')
        if not (label=='sway' or label.startswith('chromium')):
            continue
        try:
            if label!='sway':
                roles=re.findall(rb'--type=(gpu-process|renderer)\x00',(p/'cmdline').read_bytes())
                label=roles[0].decode() if roles else 'browser'
            stat=(p/'stat').read_text().rsplit(')',1)[1].split()
            cpu=int(stat[11])+int(stat[12])
            devices=set()
            for f in (p/'fd').iterdir():
                try:
                    node=str(f.readlink())
                    if re.fullmatch(r'/dev/dri/(?:card|renderD)\d+',node):
                        devices.add(Path(node).name)
                except OSError:
                    pass
            result[p.name]=label,cpu,devices
        except (OSError,ValueError,IndexError):
            continue
    return result


def main():
    import os
    print('Ядро',platform.release())
    for node in sorted((SYS/'class/drm').iterdir()):
        if re.fullmatch(r'(?:card|renderD)\d+',node.name):
            print(node.name,(node/'device/driver').resolve().name)
    lines=subprocess.run(['journalctl','-b','--no-pager','-o','cat','-u','moy-opi','-u','moy-wayland',
                          '--grep=^Chromium ','-n','1'],text=True,capture_output=True,timeout=10).stdout
    for line in lines.splitlines():
        if line.startswith('Chromium {') and len(line)<4096:
            try:
                stats=ast.literal_eval(line.split(' UI ',1)[0].removeprefix('Chromium '))
            except (ValueError,SyntaxError):
                continue
            if isinstance(stats,dict):
                print(summary(stats))
                for k in ('driver','compositing','raster','width','height','refresh'):
                    print(k,str(stats.get(k,'—'))[:150])
    print('Листайте карточки в течение 6 секунд',flush=True)
    start=usage()
    t=time.monotonic()
    speeds={}
    for _ in range(12):
        for gpu in (SYS/'class/devfreq').glob('*gpu*'):
            freq=text(gpu/'cur_freq')
            if freq.isdecimal():
                speeds.setdefault(gpu,set()).add(int(freq))
        time.sleep(.5)
    after=usage()
    divisor=os.sysconf('SC_CLK_TCK')*(time.monotonic()-t)
    totals={}
    for pid,(role,cpu,devices) in after.items():
        if pid in start:
            total,all_devices=totals.get(role,(0,set()))
            totals[role]=(total+max(cpu-start[pid][1],0),all_devices|devices)
    for role,(cpu,devices) in sorted(totals.items()):
        print(role,'CPU',round(100*cpu/divisor),'% одного ядра · DRM',','.join(sorted(devices)) or '—')
    for gpu,values in speeds.items():
        print('GPU, МГц',round(min(values)/1e6),'…',round(max(values)/1e6),text(gpu/'governor'))
    if not speeds:
        print('Ядро не публикует частоту GPU через devfreq')
    print('Открытые устройства DRM сами по себе не подтверждают использование GPU.')


if __name__=='__main__':
    main()
