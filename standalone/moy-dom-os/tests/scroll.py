"""Compare identical demo scrolls with a host Qt build. JS timing, not hardware FPS."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
METER = """
    Component.onCompleted: {
        if (feature("enabled","Mali-G31 (Panfrost)")!=="GPU" ||
            feature("disabled_software","Mali-G31")!=="CPU" ||
            feature("enabled","ANGLE (Google, SwiftShader)")!=="CPU" ||
            feature("enabled","")!=="?") Qt.exit(5)
        showSample([30,34,10,100,false,10,2,16,2,30,40,9,1,13,1,20,30,5])
        if (fps!==30 || gap!==34 || stages[2]!==16 || stages[8]!==13) Qt.exit(6)
        if (lastSwipe!=="Прокрутка 10 FPS  ·  макс. 100 мс") Qt.exit(7)
        stages=[]
        fps=gap=0
        lastSwipe=""
        console.info("Meter checks OK")
    }
    Timer { interval: 8000; running: true; onTriggered: Qt.exit(0) }
    onLastSwipeChanged: if(online && lastSwipe) console.info("Live swipe",lastSwipe)
    onFpsChanged: if(online && fps>0) console.info("Live sample",fps)
"""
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
        window.dispatchEvent(new Event("probe-finished"));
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


GESTURE = r"""
window.addEventListener("probe-finished", async () => {
    const host = document.querySelector("dom-application");
    const wait = () => new Promise(resolve => setTimeout(resolve, 600));
    const sky = () => host.shadowRoot.querySelector(".summary .sky");
    const clouds = () => Array.from(sky().querySelectorAll(".drift"), c=>c.flight?.playState);
    const check = (ok, message) => { if (!ok) throw Error(message); };
    scrollTo(0, document.documentElement.scrollHeight);
    await wait();
    check(sky().getBoundingClientRect().bottom < 0 && clouds().every(s=>s==="paused"), "offscreen");
    scrollTo(0, 0);
    await wait();
    check(clouds().length && clouds().every(s=>s==="running"), "visible");
    let changes = 0;
    const observer = new MutationObserver(records=>{
        const states = records.map(r=>r.oldValue.split(" ").includes("in-scroll"));
        states.push(host.page.classList.contains("in-scroll"));
        changes += records.filter((r,i)=>states[i]!==states[i+1]).length;
    });
    observer.observe(host.page, {attributeOldValue:true, attributeFilter:["class"]});
    for (let i=0; i<40; ++i) {
        document.dispatchEvent(new Event("scroll"));
        document.dispatchEvent(new Event("scrollend"));
    }
    check(!host.hasAttribute("data-moy-pan"), "duplicate gesture styles");
    host.refresh();
    check(host.scrolling && host.pendingRefresh && clouds().every(s=>s==="paused"), "during gesture");
    await wait();
    observer.disconnect();
    check(!host.scrolling && !host.pendingRefresh && changes===2, "gesture end, transitions " + changes);
    check(!host.hasAttribute("data-moy-pan") && clouds().every(s=>s==="running"), "resume");
    console.warn("Gesture checks OK");
});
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
        if check:
            (d/'Main.qml').write_text(qml.read_text().rstrip()[:-1]+METER+'\n}\n')
        with (d/'platform.js').open('a') as f:
            f.write(PROBE)
            if check:
                f.write(GESTURE)
        env=dict(os.environ, HOME=work, MOY_DATA=str(d/'profile'), MOY_SIZE='1920x1200',
                 QT_QPA_PLATFORM='offscreen', QT_QUICK_BACKEND='software',
                 QTWEBENGINE_CHROMIUM_FLAGS='--disable-gpu --disable-dev-shm-usage')
        args=[str(d/'moy-dom'),'--demo']
        if not check:
            args.append('--capture')
        result=subprocess.run(args,cwd=d,env=env,
                              stdout=subprocess.PIPE, stderr=subprocess.STDOUT,text=True,timeout=22)
        lines=[s.split('SCROLL ',1)[1] for s in result.stdout.splitlines() if 'SCROLL {' in s]
        if result.returncode or not lines or 'UI ready' not in result.stdout:
            raise RuntimeError(result.stdout)
        data=json.loads(lines[-1])
        print(qml.name, data, flush=True)
        assert data['dy']>0
        if check:
            assert 'Live swipe' in result.stdout, result.stdout
            assert 'Gesture checks OK' in result.stdout, result.stdout
            assert 'Meter checks OK' in result.stdout and 'Live sample' in result.stdout, result.stdout
            assert 'MoyDom Chromium · Композиция CPU · Растр CPU' in result.stdout, result.stdout
            assert data['installed'] and data['filter']=='none'
            assert (data['width'],data['height'])==(1920,1200)


def raster_trial(binary):
    """Simulate the systemd restarts with a disposable demo profile."""
    with tempfile.TemporaryDirectory() as work:
        d=Path(work)
        shutil.copytree(binary.parent/'assets',d/'assets')
        shutil.copy2(binary,d/'moy-dom')
        for path in (ROOT/'app').iterdir():
            if path.suffix in ('.js','.qml','.json'):
                shutil.copyfile(path,d/path.name)
        env=dict(os.environ, HOME=work, MOY_DATA=str(d/'profile'), MOY_RELEASES=str(d/'unused'),
                 QT_QPA_PLATFORM='offscreen', QT_QUICK_BACKEND='software',
                 QTWEBENGINE_CHROMIUM_FLAGS='--use-gl=disabled --disable-dev-shm-usage')
        qml=d/'Main.qml'
        base=qml.read_text().rstrip()[:-1]
        for i,expected in enumerate(['false','true','false']):
            qml.write_text(base+"""
    Timer {
        interval: 500; running: screen.online
        onTriggered: {
            console.info("Raster trial",cpuRasterTrial)
            if (LAST_RUN) Qt.exit(0)
            else if (!osHost.switchRaster()) Qt.exit(7)
        }
    }
}
""".replace("LAST_RUN","true" if i==2 else "false"))
            result=subprocess.run([str(d/'moy-dom'),'--demo'],cwd=d,env=env,
                                  stdout=subprocess.PIPE, stderr=subprocess.STDOUT,text=True,timeout=22)
            assert result.returncode==0 and 'Raster trial '+expected in result.stdout, result.stdout
            assert (d/'profile/raster-once').exists()==(i==0)
        print("Single-launch raster trial OK")


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('binary', type=Path)
    parser.add_argument('--compare', type=Path)
    parser.add_argument('--raster', action='store_true')
    args=parser.parse_args()
    if args.compare:
        run(args.binary.resolve(),args.compare,False)
    run(args.binary.resolve(),ROOT/'app/Main.qml',True)
    if args.raster:
        raster_trial(args.binary.resolve())
