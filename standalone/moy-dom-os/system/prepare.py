"""Populate a fresh unprivileged work directory with hash-pinned package inputs."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import argparse
import os
import subprocess as sp
import tempfile

from build import HERE, W2, run, sha


def fetch(item):
    path,digest,url=item
    path.parent.mkdir(parents=True,exist_ok=True)
    if path.exists() and sha(path)==digest:
        return
    with tempfile.TemporaryDirectory(dir=path.parent) as temp:
        f=Path(temp)/'content'
        run('curl','-fsSL','--proto','=https','--proto-redir','=https','--retry','3','--max-time','360','-o',f,url)
        if sha(f)!=digest:
            raise ValueError('SHA-256 mismatch '+path.name)
        f.replace(path)


def prepare(work,cache):
    work.mkdir(parents=True,exist_ok=True)
    if any((work/p).exists() for p in ('base','armbian/root','meson','w2.img','w2root')):
        raise ValueError('Use a clean work directory')
    inputs=[]
    for line in (HERE/'sources.lock').read_text().splitlines():
        digest,name,url=line.split()
        inputs.append((cache/name,digest,url))
    with ThreadPoolExecutor(max_workers=5) as pool:
        list(pool.map(fetch,inputs))
    (work/"armbian").mkdir(exist_ok=True)
    debs=[]
    for path,_,_ in inputs:
        if path.suffix=='.deb':
            arm=path.parent.name=='armbian'
            run('dpkg-deb','-x',path,work/('armbian/root' if arm else 'base'))
            if not arm:
                debs.append(path.name)
    (work/'debs').write_text('\n'.join(sorted(debs))+'\n')
    with (work/'w2.img').open('xb') as f:
        run('xz','-dc',cache/'w2.img.xz',stdout=f)
    run('dd','if='+str(work/'w2.img'),'of='+str(work/'w2root'),'bs=1M','skip=272','status=none')
    meson=work/'meson'
    meson.mkdir()
    for part in ('modules','firmware'):
        proc=sp.run(['debugfs','-R','rdump /usr/lib/'+part+' .','../w2root'],cwd=meson,
                    stderr=sp.PIPE,text=True,check=True)
        for msg in proc.stderr.splitlines():
            if 'changing ownership' not in msg and not msg.startswith('debugfs '):
                raise ValueError(msg)
    if not (meson/'modules'/W2/'kernel/drivers/block/loop.ko').is_file():
        raise ValueError('No matching kernel modules')


if __name__=='__main__':
    os.umask(0o022)
    p=argparse.ArgumentParser()
    p.add_argument('work',type=Path)
    p.add_argument('cache',type=Path)
    args=p.parse_args()
    prepare(args.work.resolve(),args.cache.resolve())
