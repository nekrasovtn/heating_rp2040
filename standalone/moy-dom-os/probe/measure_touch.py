"""Time simulated taps in a disposable 40-tile Wayland demo. Never load a live profile."""
import asyncio
from statistics import median


async def run_taps(browser):
    async def js(code):
        response = await browser.call("Runtime.evaluate", expression=code, returnByValue=True)
        if "exceptionDetails" in response:
            raise AssertionError(str(response["exceptionDetails"])[:550])
        return response["result"].get("value")

    await browser.call("Emulation.setTouchEmulationEnabled", enabled=True, maxTouchPoints=5)
    await js("""(()=>{
      const app=document.querySelector("dom-application");
      const d=app.sheet;
      const target=()=>app.main.querySelector('[data-details="climate.bedroom"]');
      let sample;
      window.tapPoint=()=>{
        sample={};
        const r=target().getBoundingClientRect();
        return [r.x+r.width/2,r.y+r.height/2];
      };
      window.tapDone=()=>!!(d.open && sample.raf2 && sample.finished);
      window.tapClose=()=>{d.close();return sample};
      window.addEventListener("pointerup",e=>{sample.end=e.timeStamp},true);
      window.addEventListener("click",()=>{sample.click=performance.now()-sample.end},true);
      const old=d.showModal;
      d.showModal=function(){
        const m=sample;
        old.call(this);
        m.shown=performance.now()-m.end;
        requestAnimationFrame(()=>requestAnimationFrame(()=>{
          m.raf2=performance.now()-m.end;
        }));
      };
      d.addEventListener("animationend",e=>{
        if(e.target===d && e.animationName==="enter")sample.finished=performance.now()-sample.end;
      });
      target().scrollIntoView({block:"center",behavior:"instant"});
    })()""")
    await asyncio.sleep(.8)
    results = []
    for _ in range(10):
        x, y = await js("tapPoint()")
        await browser.call("Input.dispatchTouchEvent", type="touchStart", touchPoints=[dict(x=x, y=y, id=1)])
        await asyncio.sleep(.075)
        await browser.call("Input.dispatchTouchEvent", type="touchEnd", touchPoints=[])
        for _ in range(32):
            await asyncio.sleep(.08)
            if await js("tapDone()"):
                break
        else:
            raise AssertionError("Missing sheet or animationend. Check the demo and full motion setting.")
        await asyncio.sleep(.22)
        results.append(await js("tapClose()"))
        await asyncio.sleep(.4)
    keys = ("click", "shown", "raf2", "finished")
    return dict(raw=results, med={k: round(median(m[k] for m in results), 1) for k in keys})
