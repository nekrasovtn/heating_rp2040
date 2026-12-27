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
    const settle=async (test,step)=>{
        const start=performance.now();
        while (!test() && performance.now()-start<1800) await frame();
        check(test(),"card timeout "+step+" "+app.modal+" "+sheet.className);
    };
    check(app.panelParts?.pieces.length>1, "missing dashboard integration");
    const sky=app.main.querySelector(".sky");
    const lamp=app.main.querySelector('article [data-details^="light."]');
    const id=lamp.dataset.details;
    const prev=app.h.states[id];
    const record=app.panelParts;
    app.h.states[id]={...prev,state:prev.state==="on"?"off":"on"};
    app.render();
    check(app.panelParts.pieces.some((html,i)=>record.pieces[i]!==html),"stale tile");
    check(app.main.querySelector(".sky")===sky,"lost sky");
    app.h.states[id]=prev;
    app.render();
    let empty=false;
    const open=sheet.showModal;
    sheet.showModal=function(){
        if (!this.querySelector(".inspect")?.childElementCount) empty=true;
        return open.call(this);
    };
    for (const prefix of ["light.","climate.","vacuum.","light."]) {
        const button=app.main.querySelector('article [data-details^="'+prefix+'"]');
        check(button,"device");
        window.moyCardTimes=null;
        button.click();
        await settle(()=>window.moyCardTimes,"opening "+prefix);
        check(sheet.open && app.modal==="device" && sheet.querySelector(".inspect")?.childElementCount,"empty sheet");
        check(getComputedStyle(sheet).backdropFilter.includes("blur"),"profile blur");
        check(clouds().length && clouds().every(s=>s==="paused"),"background active");
        check(!app.scrolling && !app.pendingRefresh,"blocked refresh");
        check(!sheet.closest(".in-scroll"),"dialog paused");
        console.warn("Opened",prefix);
        await new Promise(resolve=>setTimeout(resolve,200));
        check(!empty,"opened an empty card");
        if(prefix==="climate."){
            const fire=(type,x,y)=>sheet.dispatchEvent(new PointerEvent(type,{
                bubbles:true,composed:true,isPrimary:true,pointerType:"touch",pointerId:7,
                button:0,clientX:x,clientY:y
            }));
            const r=sheet.getBoundingClientRect();
            check(r.left>10,"expected backdrop");
            fire("pointerdown",r.left+10,r.top+10);
            fire("pointerup",r.left+10,r.top+10);
            fire("pointerdown",3,30);
            fire("pointermove",3,97);
            fire("pointerup",3,97);
            fire("pointerdown",3,30);
            fire("pointercancel",3,30);
            fire("pointerup",3,30);
            check(sheet.open && !sheet.classList.contains("leaving"),"spurious dismiss");
            fire("pointerdown",3,30);
            fire("pointerup",4,31);
        }else sheet.querySelector('[data-ui="close"]').click();
        await settle(()=>!sheet.open && !app.modal && !app.main.classList.contains("in-scroll"),"closing "+prefix);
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
