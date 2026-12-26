#!/usr/bin/python3
"""Stage Android web resources only. No Android bytecode, install or unsigned remote scripts."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import tempfile
import urllib.request
from zipfile import ZipFile

BASE='https://raw.githubusercontent.com/nekrasovtn/heating_rp2040/'
BUNDLE='boilernaya/app/android/'
REV='1d6d7c6296ecc626af13db74bfd0eb674b621d11'
INITIAL={'versionCode':44,'version':'0.6.28','sha256':'d146e9325259d00d5ba0d14a790cbce2296e9edbb550fd230d1818755ec874fa'}
SIGNER='bdde2765b8c849e9290f3a01eaeaad3e49905d07094ba7719000d2a7f0322f72'
REQUIRED={'index.html','inter.woff2','connect.js','session.js','house.js','haws.js','THIRD-PARTY.txt',
          'HAWS-LICENSE.md','INTER-LICENSE.txt','mark.svg'}
STORE=Path('/var/lib/moy-dom-releases')


def download(revision, filename, limit):
    url=BASE+revision+'/'+BUNDLE+filename
    with urllib.request.urlopen(url,timeout=60) as response:
        if response.geturl()!=url:
            raise ValueError('Неожиданная переадресация')
        raw=response.read(limit+1)
        if len(raw)>limit:
            raise ValueError('Превышен размер файла')
        return raw


def verify_meta(meta):
    if (type(meta.get('versionCode'))!=int or not 1<=meta['versionCode']<=2147483647
        or not re.fullmatch('[0-9]{1,6}([.][0-9]{1,6}){2}',meta.get('version',''))
        or not re.fullmatch('[a-f0-9]{64}',meta.get('sha256',''))):
        raise ValueError('Неизвестный формат версии')


def extract(apk,dest,meta,initial=False):
    verify_meta(meta)
    if initial and meta!=INITIAL:
        raise ValueError('Неверный базовый выпуск')
    if hashlib.sha256(apk.read_bytes()).hexdigest()!=meta['sha256']:
        raise ValueError('Не совпала сумма APK')
    if not initial:
        report=subprocess.run(['/usr/bin/apksigner','verify','--print-certs',str(apk)],check=True,
                              timeout=75,text=True,stdout=subprocess.PIPE).stdout
        if re.findall(r'^Signer #\d+ certificate SHA-256 digest: ([0-9a-f]+)$',report,re.M)!=[SIGNER]:
            raise ValueError('Другой подписант APK')
    seen=set()
    size=0
    with ZipFile(apk) as bundle:
        for info in bundle.infolist():
            if not info.filename.startswith('assets/'):
                continue
            name=info.filename[7:]
            if not re.fullmatch(r'[A-Za-z0-9_-]+[.](html|js|css|woff2|svg|png|txt|md|webmanifest|json)',name):
                raise ValueError('Потребуется поддержка новых типов ресурсов')
            size+=info.file_size
            if (size>25000000 or info.file_size>12000000 or name in seen or
                stat.S_ISLNK(info.external_attr>>16)):
                raise ValueError('Недопустимый ресурс APK')
            seen.add(name)
            (dest/name).write_bytes(bundle.read(info))
    if not REQUIRED.issubset(seen):
        raise ValueError('Неполный комплект ресурсов')
    if (b'boilernaya-android/index.html' not in (dest/'house.js').read_bytes() or
        b'HAWS.getAuth(' not in (dest/'connect.js').read_bytes()):
        raise ValueError('Изменился контракт с Android. Оставлена прежняя версия.')
    (dest/'version').write_text(meta['version'])
    (dest/'bundle.json').write_text(json.dumps(meta))
    for f in dest.iterdir():
        f.chmod(0o644)
    dest.chmod(0o755)


def baseline(dest,cache):
    apk=cache/'moy-dom-0.6.28.apk'
    if not apk.is_file() or hashlib.sha256(apk.read_bytes()).hexdigest()!=INITIAL['sha256']:
        apk.write_bytes(download(REV,'moy-dom.apk',16000000))
    dest.mkdir()
    extract(apk,dest,INITIAL,initial=True)


def update():
    if os.getuid()==0:
        raise ValueError('Обновление должно выполняться без root')
    channel=Path('/etc/moy-dom-os/channel').read_text().strip()
    if channel not in ('main','beta','developer'):
        raise ValueError('Неизвестный канал')
    meta=json.loads(download(channel,'update.json',16384))
    verify_meta(meta)
    current=STORE/'current'
    existing=INITIAL
    if current.exists():
        key=current.read_text().strip()
        if not re.fullmatch('[a-f0-9]{64}',key):
            raise ValueError('Некорректная запись текущего выпуска')
        existing=json.loads((STORE/key/'bundle.json').read_text())
    if meta['versionCode']<=max(existing['versionCode'],INITIAL['versionCode']):
        print('Нет более новой версии',existing['version'])
        return
    with tempfile.TemporaryDirectory(dir=STORE) as temp:
        tmp=Path(temp)
        apk=tmp/'release.apk'
        apk.write_bytes(download(channel,'moy-dom.apk',16000000))
        ready=tmp/'assets'
        ready.mkdir()
        extract(apk,ready,meta)
        dest=STORE/meta['sha256']
        if not dest.exists():
            os.rename(ready,dest)
        marker=tmp/'next'
        marker.write_text(meta['sha256'])
        marker.chmod(0o644)
        os.replace(marker,current)
        print('Подготовлен интерфейс',meta['version'])


if __name__=='__main__':
    update()
