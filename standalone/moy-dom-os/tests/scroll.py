"""Compare identical demo scrolls with a host Qt build. JS timing, not hardware FPS."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
PROBE = r"""
window.addEventListener("load", () => setTimeout(() => {
    const host = document.querySelector("dom-application");
    const root = host.shadowRoot;
    const max = document.documentElement.scrollHeight - innerHeight;
    const readings = [];
    let furthest = 0, start, previous;
    function frame(t) {
        start ??= t;
        if (previous != null) readings.push(t-previous);
        previous = t;
        furthest = Math.max(furthest,scrollY);
        if(t-start < 2000) {
            scrollTo(0,max*(.5-.5*Math.cos((t-start)*Math.PI/740)));
            requestAnimationFrame(frame);
            return;
        }
        readings.sort((a,b)=>a-b);
        const tile = root.querySelector(".grid[data-browse] article");
        console.warn("SCROLL " + JSON.stringify({
            width:Math.round(innerWidth*devicePixelRatio),
            height:Math.round(innerHeight*devicePixelRatio),
            dy:Math.round(furthest), intervals:readings.length,
            median:Math.round(readings[Math.floor(readings.length/2)]),
            filter:getComputedStyle(tile).backdropFilter,
            installed:!!root.getElementById("moy-native-glass")
        }));
    }
    requestAnimationFrame(frame);
}, 950));
"""


def run(binary, qml, check):
    with tempfile.TemporaryDirectory() as work:
        d=Path(work)
        shutil.copytree(binary.parent/'assets',d/'assets')
        shutil.copy2(binary,d/'moy-dom')
        for path in (ROOT/'app').iterdir():
            if path.suffix in ('.js','.qml','.json'):
                shutil.copyfile(path,d/path.name)
        shutil.copyfile(qml,d/'Main.qml')
        with (d/'platform.js').open('a') as f:
            f.write(PROBE)
        env=dict(os.environ, HOME=work, MOY_DATA=str(d/'profile'), MOY_SIZE='1920x1200',
                 QT_QPA_PLATFORM='offscreen', QT_QUICK_BACKEND='software',
                 QTWEBENGINE_CHROMIUM_FLAGS='--disable-gpu --disable-dev-shm-usage')
        result=subprocess.run([str(d/'moy-dom'),'--demo','--capture'],cwd=d,env=env,
                              stdout=subprocess.PIPE, stderr=subprocess.STDOUT,text=True,timeout=22)
        lines=[s.split('SCROLL ',1)[1] for s in result.stdout.splitlines() if 'SCROLL {' in s]
        if result.returncode or not lines or 'UI ready' not in result.stdout:
            raise RuntimeError(result.stdout)
        data=json.loads(lines[-1])
        print(qml.name, data, flush=True)
        assert data['dy']>0
        if check:
            assert data['installed'] and data['filter']=='none'
            assert (data['width'],data['height'])==(1920,1200)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('binary', type=Path)
    parser.add_argument('--compare', type=Path)
    args=parser.parse_args()
    if args.compare:
        run(args.binary.resolve(),args.compare,False)
    run(args.binary.resolve(),ROOT/'app/Main.qml',True)
