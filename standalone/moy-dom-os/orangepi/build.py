"""Reproduce the standalone Orange Pi package using the existing project's Git objects."""
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import io
import json
import subprocess
import tarfile

HERE = Path(__file__).resolve().parent
WAYLAND = '113d26767b91c6d8e1b9cd34815fd717511b981d'
ANDROID = '39b81a7429ee11e6613be3088c574a1727d11c37'
QUICK = '1558ba270149286c80bb17fed39f165bf04e47ce'
OS = 'standalone/moy-dom-os/'
BASE = dict(version='0.6.30', versionCode=46,
            sha256='21e922ce6b7a1a26da29cdd6fcc74b84eb05794f9f08d5099fbc54a6e6e31b45')


def pinned(rev, path, checksum):
    raw = subprocess.check_output(['git', 'show', rev + ':' + path], cwd=HERE)
    if sha256(raw).hexdigest() != checksum:
        raise ValueError(path)
    return raw


def contents():
    raw = pinned(WAYLAND, OS+'dist/moy-dom-os-wayland.tar.xz',
                 '8da7208f39507f954807dae82b0606cc45fd241c733cfe62d7886ed34e6f44a1')
    with tarfile.open(fileobj=io.BytesIO(raw)) as archive:
        files = {Path(f.name).name: archive.extractfile(f).read() for f in archive if f.isfile()}
    installer = files.pop('install.py').decode()
    # Reuse the reviewed private apt configuration. Never include the Qt
    # migration/activation code or its service units in the Orange Pi package.
    debian = ('import hashlib, os, subprocess\nfrom urllib.request import urlopen\n' +
              installer[installer.index('KEY = '):installer.index('def ctl(')] +
              installer[installer.index('def repositories('):installer.index('def prepare(')])
    debian = debian.replace('sway seatd chromium ', 'sway seatd chromium apksigner ')
    assert 'apksigner' in debian
    result = {'debian.py': debian.encode(), '__main__.py': (HERE/'orange.py').read_bytes()}
    for name in ('LICENSE','NOTICE','bridge.js','browser.py','demo.json','keyboard.js','meter.js',
                 'panel_web.py','platform.js','run.py','steady.js','sway.conf','welcome.html','welcome.js'):
        result['app/'+name] = files[name]
    result['app/panel_web.py'] = files['panel_web.py'].replace(b'/var/lib/moy-dom-releases', b'/var/lib/moy-opi-ui')
    probe = pinned(QUICK, OS+'probe/panel-check.pyz',
                   '1e5d94778456102ffedbc2de177f327eb63a3531ccd02f9c71d742663d429b43')
    with ZipFile(io.BytesIO(probe)) as z:
        result['app/methods.json'] = z.read('quick2-30.json')
    # Only the existing offline assets and their notices are distributed.
    apk = pinned(ANDROID, 'boilernaya/app/android/moy-dom.apk', BASE['sha256'])
    with ZipFile(io.BytesIO(apk)) as z:
        for name in z.namelist():
            if name.startswith('assets/'):
                assert name.count('/') == 1 and Path(name).name not in ('', '.', '..')
                result['app/'+name] = z.read(name)
    result['app/assets/version'] = BASE['version'].encode()
    result['app/assets/bundle.json'] = json.dumps(BASE, sort_keys=True).encode()
    updater = pinned(WAYLAND, OS+'os/interface.py',
                     '4ce3a6c8b5772ca47f41319fff6d71b86e745cb377536dfbd0e3f36984e1395b').decode()
    updater = updater[:updater.index('REV=')] + 'INITIAL='+repr(BASE)+'\n' + updater[updater.index('SIGNER='):]
    updater = updater[:updater.index('def baseline(')] + updater[updater.index('def update('):]
    updater = updater.replace('/var/lib/moy-dom-releases','/var/lib/moy-opi-ui')
    updater = updater.replace("Path('/etc/moy-dom-os/channel').read_text().strip()", "'developer'")
    updater = updater.replace("'/usr/bin/apksigner'", "'/usr/lib/jvm/java-21-openjdk-arm64/bin/java',"
                              "'-Xmx128m','-jar','/usr/share/java/apksigner.jar'")
    assert 'java-21-openjdk' in updater and '/etc/moy-dom-os' not in updater
    result['app/interface.py'] = updater.encode()
    for path in (HERE/'units').iterdir():
        if path.is_file():
            result['units/'+path.name] = path.read_bytes()
    return result


if __name__ == '__main__':
    dest = HERE/'orange-quick2.pyz'
    with ZipFile(dest,'w') as archive:
        for name, body in sorted(contents().items()):
            archive.writestr(ZipInfo(name), body, compress_type=ZIP_DEFLATED)
    print(sha256(dest.read_bytes()).hexdigest(), dest.name)
