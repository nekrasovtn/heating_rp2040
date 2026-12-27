"""Authenticated OS releases, independent of the Android UI and board bootloader."""
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess as sp
import tempfile
import urllib.request

RAW='https://raw.githubusercontent.com/nekrasovtn/heating_rp2040/developer/standalone/moy-dom-os/system/'
DOWNLOAD='https://github.com/nekrasovtn/heating_rp2040/releases/download/'
PUBLIC=Path(__file__).with_name('developer.pub')
MAX=900*1024**2
M=Path('/mnt/medium/moy')


def atomic(path,body):
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as f:
        f.write(body)
        f.flush()
        os.fsync(f.fileno())
    os.replace(f.name,path)
    fd=os.open(path.parent,os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def decode(data,board,key=PUBLIC):
    packet=json.loads(data)
    msg=base64.b64decode(packet['data'],validate=True)
    sig=base64.b64decode(packet['signature'],validate=True)
    with tempfile.TemporaryDirectory() as path:
        raw,signature=Path(path)/'data',Path(path)/'sig'
        raw.write_bytes(msg)
        signature.write_bytes(sig)
        sp.run(['openssl','pkeyutl','-verify','-pubin','-inkey',key,'-rawin','-in',raw,'-sigfile',signature],
               stdout=sp.DEVNULL,stderr=sp.DEVNULL,check=True)
    meta=json.loads(msg)
    if (meta['format']!=1 or meta['channel']!='developer' or board not in meta['boards']
        or not re.fullmatch(r'\d+\.\d+\.\d+-dev\.\d+',meta['version'])
        or type(meta['build']) is not int or type(meta['size']) is not int or not 1<=meta['size']<=MAX
        or not re.fullmatch('[a-f0-9]{64}',meta['sha256'])):
        raise ValueError('Несовместимый выпуск')
    return meta


def latest(board):
    with urllib.request.urlopen(RAW+'developer.json',timeout=25) as f:
        raw=f.read(16385)
        if len(raw)>16384 or f.geturl()!=RAW+'developer.json':
            raise ValueError('Некорректный адрес обновления')
    return decode(raw,board)


def stage(m,meta,source,slot,running):
    if (m/'next').exists() or slot not in ('a','b') or (m/'current').read_text().strip()!=slot:
        raise ValueError('Пробный запуск ещё не завершён')
    if meta['build']<=running:
        raise ValueError('Уже установлена эта или более новая версия')
    if shutil.disk_usage(m).free < meta['size']+128*1024**2:
        raise ValueError('Недостаточно места')
    alt='b' if slot=='a' else 'a'
    path=m/'incoming.tmp'
    try:
        path.unlink(missing_ok=True)
        with path.open('xb') as f:
            count=0
            h=hashlib.sha256()
            while block:=source.read(1024**2):
                count+=len(block)
                if count>meta['size']:
                    raise ValueError('Размер превышен')
                h.update(block)
                f.write(block)
            if count!=meta['size'] or h.hexdigest()!=meta['sha256']:
                raise ValueError('Образ повреждён')
            f.flush()
            os.fsync(f.fileno())
        path.replace(m/(alt+'.sqfs'))
        atomic(m/"trying",str(meta["build"]).encode())
        atomic(m/'next',(alt+'\n').encode())
    finally:
        path.unlink(missing_ok=True)


def upgrade(board,slot,running,requested):
    meta=latest(board)
    if requested!=meta['build']:
        raise ValueError('Выпуск изменился, проверьте снова')
    url=DOWNLOAD+'moy-os-'+meta['version']+'/system.sqfs'
    with urllib.request.urlopen(url,timeout=90) as f:
        if not f.geturl().startswith('https://'):
            raise ValueError('Нужен HTTPS')
        stage(M,meta,f,slot,running)
