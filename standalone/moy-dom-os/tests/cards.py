"""Open real demo cards in Qt WebEngine, without using a Home Assistant session."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = r"""
window.addEventListener("load",()=>setTimeout(async()=>{
    const app=document.querySelector("dom-application"), sheet=app.sheet;
    const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
    const check=(v,msg)=>{ if(!v) throw Error(msg); };
    const clouds=()=>Array.from(app.main.querySelectorAll(".sky .drift"), c=>c.flight?.playState);
    const settle=async test=>{
        const start=performance.now();
        while (!test() && performance.now()-start<1800) await frame();
        check(test(),"card timeout");
    };
    for (const prefix of ["light.","climate.","vacuum.","light."]) {
        const button=app.main.querySelector('article [data-details^="'+prefix+'"]');
        check(button,"device");
        window.moyCardTimes=null;
        button.click();
        await settle(()=>window.moyCardTimes);
        check(sheet.open && app.modal==="device" && sheet.querySelector(".inspect")?.childElementCount,"empty sheet");
        check(getComputedStyle(sheet).backdropFilter.includes("blur"),"profile blur");
        check(clouds().length && clouds().every(s=>s==="paused"),"background active");
        check(!app.scrolling && !app.pendingRefresh,"blocked refresh");
        check(!sheet.closest(".in-scroll"),"dialog paused");
        console.warn("CARD",prefix,window.moyCardTimes.join(","));
        await new Promise(resolve=>setTimeout(resolve,200));
        sheet.querySelector('[data-ui="close"]').click();
        await settle(()=>!sheet.open && !app.modal && !app.main.classList.contains("in-scroll"));
        check(clouds().every(s=>s==="running"),"background stuck");
    }
    console.warn("Cards OK");
},1200));
"""


def run(binary):
    with tempfile.TemporaryDirectory() as work:
        d=Path(work)
        shutil.copytree(binary.parent/'assets', d/'assets')
        shutil.copy2(binary,d/'moy-dom')
        for path in (ROOT/'app').iterdir():
            if path.suffix in ('.js','.qml','.json'):
                shutil.copyfile(path,d/path.name)
        with (d/'platform.js').open('a') as f:
            f.write(SCRIPT)
        qml=d/'Main.qml'
        qml.write_text(qml.read_text().rstrip()[:-1]+"""
    Timer { interval: 11500; running:true; onTriggered: Qt.exit(cardReport ? 0 : 6) }
}
""")
        marker=d/'profile/raster-once'
        marker.parent.mkdir()
        marker.write_bytes(b'cpu')
        env=dict(os.environ, HOME=work, MOY_DATA=str(d/'profile'), MOY_RELEASES=str(d/'unused'),
                 MOY_SIZE='1920x1200', QT_QPA_PLATFORM='offscreen', QT_QUICK_BACKEND='software',
                 QTWEBENGINE_CHROMIUM_FLAGS='--disable-gpu --disable-dev-shm-usage')
        result=subprocess.run([str(d/'moy-dom'),'--demo'],cwd=d,env=env,stdout=subprocess.PIPE,
                              stderr=subprocess.STDOUT,text=True,timeout=24)
        if result.returncode or 'Cards OK' not in result.stdout:
            raise RuntimeError(result.stdout)
        assert not marker.exists() and 'CPU raster requested' not in result.stdout
        print('Cards OK')


if __name__=='__main__':
    run(Path(sys.argv[1]).resolve())
