"""Non-root ARM64 appliance builder. Operates exclusively on ordinary files."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import struct
import subprocess as sp
import tempfile
from zipfile import ZipFile

HERE = Path(__file__).resolve().parent
FILES = HERE/'files'
M = 1024**2
W2 = '6.18.70-meson64'
OPI = '6.18.70-current-sunxi64'
VERSION = '0.5.0-dev.1'
BUILD = 1
QUICK = '454750fb6522c6fb28aadf1183d2d21e46bf3e8606414e0fd467f20a64bd3ac5'


def run(*cmd, **kw):
    sp.run(cmd, check=True, **kw)


def sha(path):
    with open(path,'rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def put(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.is_symlink():
        path.unlink()
    path.write_text(text)


def replace(path, old, new):
    value = path.read_text()
    if value.count(old) != 1:
        raise ValueError(f'Unexpected runtime {path}: {old}')
    path.write_text(value.replace(old,new))


def link(path, dest):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.unlink(missing_ok=True)
    path.symlink_to(dest)


def runtime(root):
    archive = HERE.parent/'orangepi/orange-quick2.pyz'
    if sha(archive) != QUICK:
        raise ValueError('Unknown base application')
    app, tools = root/'opt/panel', root/'opt/moy'
    units = root/'etc/systemd/system'
    tools.mkdir(parents=True)
    with ZipFile(archive) as z:
        for name in z.namelist():
            if name.startswith('app/'):
                dst = app/name[4:]
                dst.parent.mkdir(parents=True,exist_ok=True)
                dst.write_bytes(z.read(name))
        for name in ('moy-opi.service','moy-opi-seat.service','moy-opi-update.service','moy-opi-update.timer'):
            lines = z.read('units/'+name).decode().splitlines()
            data = '\n'.join(l for l in lines if not l.startswith(('RootDirectory=', 'BindReadOnlyPaths=',
                'ConditionPathExists=', 'MountAPIVFS=', 'OnFailure=', 'StartLimitBurst=', 'StartLimitIntervalSec=')))+'\n'
            data = data.replace('Orange Pi 3 LTS', 'ARM64').replace('Orange Pi','ARM64').replace('RestartSec=4','RestartSec=8')
            put(units/name,data)
    replace(units/'moy-opi.service','Requires=moy-opi-seat.service','Requires=moy-opi-boot.service moy-opi-seat.service')
    replace(app/'browser.py',"asyncio.wait_for(waiter,20)","asyncio.wait_for(waiter,130 if method=='Target.getTargets' else 20)")
    replace(units/'moy-opi.service','ExecStart=/usr/bin/python3',
            'Environment=XDG_CACHE_HOME=/run/moy-opi/cache\nExecStart=/usr/bin/dbus-run-session -- /usr/bin/python3')
    # A missing cable should not require an SSH login to retry.
    replace(units/'moy-opi.service','Requires=moy-opi-boot.service ','Wants=moy-opi-boot.service\nRequires=')
    replace(units/'moy-opi.service','EnvironmentFile=/run/moy-opi-selected','ExecStartPre=+/opt/moy/hdmi\nEnvironmentFile=-/run/moy-opi-selected')
    for f in FILES.iterdir():
        if f.is_file() and f.name != 'init':
            dst=(units if f.suffix=='.service' else tools)/f.name
            shutil.copy2(f,dst)
            dst.chmod(0o755 if f.name in ('hdmi','watch') else 0o644)
    put(tools/'version.json',json.dumps(dict(version=VERSION,build=BUILD)))
    if not (tools/'controls.js').is_file():
        raise FileNotFoundError('controls.js')
    shutil.copyfile(tools/'link.py',app/'panel_link.py')
    replace(app/'run.py','    browser = Browser(panel)', '''    from panel_link import Link
    panel.link = Link(panel)
    browser = Browser(panel)''')
    replace(app/'run.py','    await runner.setup()', '''    await runner.setup()
    bridge=asyncio.create_task(panel.link.run())''')
    replace(app/'run.py','        await runner.cleanup()', '''        bridge.cancel()
        await asyncio.gather(bridge,return_exceptions=True)
        await runner.cleanup()''')
    keyboard=(app/'keyboard.js').read_text().replace('if(location.pathname!=="/"){','if(false){').replace('function focus(f){','function focus(f){if(!f?.hasAttribute?.("data-os-input"))return;')
    if 'data-os-input' not in keyboard:
        raise ValueError('Check keyboard adapter')
    put(app/'system-keyboard.js',keyboard)

    replace(app/'welcome.html','</head>','<script defer src="/controls.js"></script></head>')
    replace(app/'panel_web.py','            if not self.active:',"""            if req.path=='/controls.js' and req.method=='GET':
                return web.FileResponse('/opt/moy/controls.js')
            if req.path=='/os' and req.method=='POST':
                action=(await req.json()).get('action')
                if action in ('pair','unlink','link'):
                    return web.json_response(self.link.info(action))
                import aiohttp
                async with aiohttp.ClientSession(connector=aiohttp.UnixConnector(path='/run/moy-local.sock'),
                        timeout=aiohttp.ClientTimeout(total=15)) as session:
                    async with session.post('http://localhost/local',data=await req.read()) as result:
                        return web.Response(body=await result.read(), status=result.status,content_type='application/json')
            if not self.active:""")
    replace(app/'panel_web.py',"(APP/'meter.js').read_bytes()", "(APP/'meter.js').read_bytes()+b'\\n;'+(APP/'system-keyboard.js').read_bytes()+b'\\n;'+Path('/opt/moy/controls.js').read_bytes()")
    for name in ('moy-opi.service','moy-management.service','moy-watch.service','moy-ssh.service',
                 'systemd-networkd.service','systemd-resolved.service','systemd-timesyncd.service','moy-opi-update.timer'):
        src = ('/etc/' if name.startswith('moy-') else '/usr/lib/')+'systemd/system/'+name
        if not (root/src[1:]).is_file():
            raise FileNotFoundError(src)
        link(units/'multi-user.target.wants'/name,src)
    link(units/'default.target','/usr/lib/systemd/system/multi-user.target')
    for tty in ('getty@tty1.service','getty.target','serial-getty@.service'):
        link(units/tty,'/dev/null')


def configure(root, x):
    for d in ('dev','sys','proc','run','tmp','mnt/medium','var/lib/moy-opi','var/lib/moy-opi-ui','etc/ssl/certs'):
        (root/d).mkdir(parents=True,exist_ok=True)
    (root/'tmp').chmod(0o1777)
    etc = root/'etc'
    put(etc/'hostname','moy-dom\n')
    put(etc/'hosts','127.0.0.1 localhost\n127.0.1.1 moy-dom\n::1 localhost\n')
    put(etc/'nsswitch.conf','passwd: files\ngroup: files\nshadow: files\nhosts: files dns\n')
    put(etc/'ld.so.conf','include /etc/ld.so.conf.d/*.conf\n')
    put(etc/'fstab','# /mnt/medium mounted by the early init\n')
    put(etc/'systemd/network/10-panel.network','[Match]\nName=eth* en* wl*\n[Network]\nDHCP=yes\nIPv6AcceptRA=yes\n')
    put(etc/'systemd/journald.conf.d/10-limits.conf','[Journal]\nStorage=volatile\nRuntimeMaxUse=24M\n')
    put(etc/'udev/rules.d/90-moy-wifi.rules','ACTION=="add", SUBSYSTEM=="net", KERNEL=="wl*", TAG+="systemd", ENV{SYSTEMD_WANTS}+="moy-wifi@%k.service"\n')
    put(etc/'systemd/system.conf.d/10-panel.conf','[Manager]\nDefaultTimeoutStopSec=15s\n')
    put(etc/'sysusers.d/moy.conf','g netdev -\nu moy-opi 971 - /var/lib/moy-opi\nu moy-opi-ui 972 - /var/lib/moy-opi-ui\n')
    for name in ('auth','account','session','password'):
        put(etc/'pam.d'/('common-'+name), name+' required pam_'+('unix' if name in ('account','session') else 'deny')+'.so\n')
    run('systemd-sysusers','--root='+str(root),env=dict(os.environ,SYSTEMD_LOG_LEVEL='warning'))
    for name in ('shadow','gshadow'):
        (etc/name).chmod(0o600)
    link(etc/'resolv.conf','/run/systemd/resolve/stub-resolv.conf')
    put(etc/'ssl/certs/ca-certificates.crt',''.join(p.read_text()+'\n' for p in sorted((root/'usr/share/ca-certificates/mozilla').glob('*.crt'))))
    run(os.environ.get('QEMU','qemu-aarch64-static'),'-L',root,root/'usr/bin/glib-compile-schemas',root/'usr/share/glib-2.0/schemas')
    shutil.copy(x/'debs', root/'packages.txt')
    put(root/'usr/lib/os-release',f'NAME="Moy Dom OS"\nPRETTY_NAME="Moy Dom OS {VERSION}"\nID=moy-dom\nID_LIKE=debian\nVERSION_ID="{VERSION}"\n')
    run('systemd-hwdb','--root='+str(root),'update')
    link(etc/'systemd/system/systemd-hwdb-update.service','/dev/null')
    runtime(root)


def squash(x, out):
    with tempfile.TemporaryDirectory(dir=x) as tmp:
        root=Path(tmp)/'root'
        run('cp','-a','--reflink=auto',x/'base',root)
        configure(root,x)
        lib=root/'usr/lib'
        for kernel,source in [(W2,x/'meson'),(OPI,x/'armbian/root/lib')]:
            shutil.copytree(source/'modules'/kernel,lib/'modules'/kernel,symlinks=True)
            run('depmod','-b',root,kernel)
        shutil.copytree(x/'meson/firmware',lib/'firmware',symlinks=True)
        for name in ['uwe5622','uwe5621ds']:
            shutil.copytree(x/'armbian/root/lib/firmware'/name,lib/'firmware'/name,symlinks=True)
        for name in ['wcnmodem.bin','wifi_2355b001_1ant.ini']:
            shutil.copyfile(x/'armbian/root/lib/firmware'/name,lib/'firmware'/name)
        shutil.copytree(x/'armbian/root/usr/share/doc',root/'usr/share/doc',dirs_exist_ok=True,symlinks=True)
        run('mksquashfs',root,out/'system.sqfs','-comp','zstd','-Xcompression-level','7','-b','256K','-all-root',
            '-noappend','-processors','4','-no-progress','-quiet')


def early(x, medium, board, system):
    for d in ('dev','sys','proc','memory','lower','newroot','sbin','moy'):
        (medium/d).mkdir(parents=True,exist_ok=True)
    moy=medium/'moy'
    shutil.copy2(FILES/'init',medium/'sbin/init')
    (medium/'sbin/init').chmod(0o755)
    shutil.copy2(x/'base/usr/bin/busybox',moy/'busybox')
    for module in (['overlay','loop'] if board=='w2' else ['overlay']):
        source=x/('meson/modules' if board=='w2' else 'armbian/root/lib/modules')
        shutil.copy2(next(source.rglob(module+'.ko')),moy)
    put(moy/'current','a\n')
    put(moy/'board',board+'\n')
    with system.open('rb') as f:
        if f.read(4)!=b'hsqs':
            raise ValueError('The SquashFS build did not finish')
    shutil.copyfile(system,moy/'a.sqfs')


def image(x,out,board):
    with tempfile.TemporaryDirectory(dir=x) as work:
        folder=Path(work)
        medium=folder/'medium'
        early(x,medium,board,out/'system.sqfs')
        opi=board=='opi3lts'
        offset=16 if opi else 272
        image=out/(board+'.img')
        size=3072
        if image.is_symlink() or (image.exists() and not image.is_file()):
            raise ValueError('Not a regular output file')
        with image.open('wb') as f:
            if opi:
                f.seek(440)
                f.write(struct.pack('<IH',0x4d4f5903,0))
                f.write(struct.pack('<B3sB3sII',128,b'\xfe\xff\xff',131,b'\xfe\xff\xff',offset*2048,(size-offset)*2048))
                f.seek(510)
                f.write(b'\x55\xaa')
                f.seek(8192)
                f.write((x/'armbian/root/usr/lib/linux-u-boot-current-orangepi3-lts/u-boot-sunxi-with-spl.bin').read_bytes())
                if f.tell()>4*M:
                    raise ValueError('Oversized SPL')
                boot=medium/'boot'
                boot.mkdir()
                source=x/'armbian/root/boot'
                shutil.copyfile(source/('vmlinuz-'+OPI),boot/'Image')
                shutil.copyfile(source/('dtb-'+OPI)/'allwinner/sun50i-h6-orangepi-3-lts.dtb',boot/'opi.dtb')
                put(boot/'extlinux/extlinux.conf','default moy\ntimeout 1\nlabel moy\n  linux /boot/Image\n  fdt /boot/opi.dtb\n  append root=PARTUUID=4d4f5903-01 rootfstype=ext4 rw rootwait console=tty0 consoleblank=0 panic=15\n')
                put(medium/'moy/modules.conf','uwe5622_bsp_sdio\nsprdwl_ng\n')
            else:
                with (x/'w2.img').open('rb') as src:
                    for _ in range(offset):
                        f.write(src.read(M))
                f.seek(446+16+12)
                f.write(struct.pack('<I',(size-offset)*2048))
            f.truncate(size*M)
        if not opi:
            spec=str(image)+'@@16M'
            text=sp.check_output(['mtype','-i',spec,'::boot.config']).decode()
            if text.count('#box=tanixw2\n')!=1:
                raise ValueError('Unexpected Devmfc profile')
            # Only force the known CX101 mode if requested in boot.config.
            put(folder/'boot.config',text.replace('#box=tanixw2\n','box=tanixw2\n')+
                '\n# CX101 when EDID is missing. Comment for a different panel.\nbootargs8=video=HDMI-A-1:1920x1200e panic=15\n')
            run('mcopy','-o','-i',spec,folder/'boot.config','::boot.config')
            for name in ['boot.config','vmlinuz-'+W2,'dtb-'+W2+'/amlogic/meson-s4-tanixw2.dtb']:
                dst = medium/'moy/boot'/name
                dst.parent.mkdir(parents=True,exist_ok=True)
                run('mcopy','-i',spec,'::'+name,dst)
        run('fakeroot','mke2fs','-q','-t','ext4','-m','1','-F','-r','1','-b','4096','-O','^metadata_csum_seed,^orphan_file',
            '-L','MOYROOT','-E',f'offset={offset*M},root_owner=0:0','-d',medium,image,str((size-offset)*256))
        return image


if __name__=='__main__':
    os.umask(0o022)
    p=argparse.ArgumentParser()
    p.add_argument('stage',choices=['system','w2','opi3lts','all'])
    p.add_argument('work',type=Path)
    p.add_argument('out',type=Path)
    a=p.parse_args()
    a.out.mkdir(parents=True,exist_ok=True)
    if a.stage in ('system','all'):
        squash(a.work.resolve(),a.out.resolve())
    for board in ('w2','opi3lts'):
        if a.stage in (board,'all'):
            image(a.work.resolve(),a.out.resolve(),board)
