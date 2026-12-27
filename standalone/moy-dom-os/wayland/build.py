"""Publish the same local Steady adapter as Alpha 3, with no GUI toolkit at runtime."""
import hashlib
import json
from pathlib import Path
import re
import subprocess
import tempfile
import shutil

BASE = Path(__file__).resolve().parents[1]


def adapter(dest):
    frontend = BASE/'app'
    for name in ('platform.js', 'demo.json', 'bridge.js'):
        shutil.copyfile(frontend/name, dest/name)
    qml = (frontend/'Main.qml').read_text()
    script = qml.split('runJavaScript(`',1)[1].split('`)',1)[0]
    css = qml.split('readonly property string panelStyle: `')[1].split('`',1)[0]
    js = script.replace('${JSON.stringify(screen.panelStyle)}', json.dumps(css))
    # The Wayland meter samples the gesture directly in the page.
    js = js[:js.index('// Pass a single interval')]+js[js.index('function finish()'):]
    js = js.replace('endSample();','').replace('lastMove=performance.now();','').replace('firstMove ??= lastMove;','')
    (dest/'steady.js').write_text(js)
    # Share the exact method guards and edits. The two insertions in
    # Inspect/Equipment are applied by the runtime before the initial paint.
    source = (frontend/'dashboard.h').read_text()
    methods = []
    for name, start, end, digest in re.findall(r'{(\w+),(".*?"),(".*?"),\s*"([0-9a-f]{64})"}', source):
        edits = []
        if name not in ('Inspect', 'Equipment'):
            body = source.split('case '+name+':',1)[1].split('break;',1)[0]
            literal = r'"(?:[^"\\]|\\.)*"'
            for a,b in re.findall(r'\.replace\(('+literal+r'),\s*('+literal+r'|R"JS\(.*?\)JS")\)',body,re.S):
                edits.append([json.loads(a),b[5:-4] if b.startswith('R"') else json.loads(b)])
            assert len(edits)==body.count('.replace(') and edits
        methods.append([name,json.loads(start),json.loads(end),digest,edits])
    assert len(methods)==6
    (dest/'methods.json').write_text(json.dumps(methods,indent=2))


if __name__=='__main__':
    out = BASE/'dist/moy-dom-os-wayland.tar.xz'
    with tempfile.TemporaryDirectory() as work:
        d=Path(work)/'moy-dom-os'
        d.mkdir()
        for name in ('LICENSE','NOTICE'):
            shutil.copyfile(BASE/name,d/Path(name).name)
        for f in (BASE/'wayland').iterdir():
            if f.suffix in ('.js','.py','.service','.conf','.html','.md') and f.name!='build.py':
                shutil.copyfile(f,d/f.name)
        adapter(d)
        subprocess.run(['tar','-C',work,'--sort=name','--owner=0','--group=0','--mode=u+rwX,go+rX,go-w',
                        '--mtime=@0','-cJf',out,'moy-dom-os'],check=True)
    print(hashlib.sha256(out.read_bytes()).hexdigest(),out.name)
