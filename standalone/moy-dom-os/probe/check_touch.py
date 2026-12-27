"""Run in the offline 0.6.30 Wayland demo after the DOM benchmark fixture is ready."""
import asyncio


async def check_touch(browser):
    async def js(code):
        response = await browser.call("Runtime.evaluate", expression=code, returnByValue=True, awaitPromise=True)
        if "exceptionDetails" in response:
            raise AssertionError(str(response["exceptionDetails"])[:550])
        return response["result"].get("value")

    async def wait(predicate):
        for _ in range(60):
            if await js(predicate):
                return
            await asyncio.sleep(.08)
        raise AssertionError((predicate, await js("JSON.stringify([d.open,app.modal,d.className,events])")))

    async def touch(kind, x=0, y=0):
        points = [] if kind in ("End", "Cancel") else [dict(x=x, y=y, id=1)]
        await browser.call("Input.dispatchTouchEvent", type="touch" + kind, touchPoints=points)

    async def tap(x, y):
        await touch("Start", x, y)
        await asyncio.sleep(.075)
        await touch("End")

    await browser.call("Emulation.setTouchEmulationEnabled", enabled=True, maxTouchPoints=5)
    await js("""(()=>{
      window.app=document.querySelector("dom-application");
      window.d=app.sheet;window.events=[];window.hits=0;
      app.main.addEventListener("click",()=>hits++);
      window.addEventListener("error",event=>events.push(event.message));
      window.target=()=>app.main.querySelector('[data-details="climate.bedroom"]');
      window.point=el=>{const r=el.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]};
      window.closedSheet=()=>!d.open && !app.modal && !app.main.hasAttribute("aria-hidden") &&
        !d.hasAttribute("popover") && !d.classList.contains("leaving");
      window.readySheet=()=>d.open && d.matches(":popover-open") && d.contains(app.shadowRoot.activeElement);
      window.place=()=>target().scrollIntoView({block:"center",behavior:"instant"});
      place();
    })()""")
    await asyncio.sleep(.5)
    # After scrolling to the target, a cancelled touch must not perform an action.
    await touch("Start", *await js("point(target())"))
    await wait("!!app.main.querySelector('[data-moy-press]')")
    await touch("Cancel")
    await wait("!app.main.querySelector('[data-moy-press]') && hits===0 && !d.open")
    await tap(*await js("point(target())"))
    await wait("readySheet() && hits===1")
    assert await js('getComputedStyle(d).animationDuration==="0.145s"')
    assert await js('getComputedStyle(d,"::backdrop").animationDuration==="0.12s"')
    await asyncio.sleep(.3)
    # A drag on the transparent part of the window must not dismiss the sheet.
    await touch("Start", 90, 230)
    await touch("Move", 90, 330)
    await touch("End")
    await asyncio.sleep(.4)
    assert await js("readySheet() && hits===1")
    await tap(90, 230)
    await wait("closedSheet()")
    await asyncio.sleep(.3)
    assert await js("hits===1")
    await js("place()")
    await asyncio.sleep(.3)
    await tap(*await js("point(target())"))
    await wait("readySheet() && hits===2")
    await asyncio.sleep(.3)
    await tap(*await js('point(d.querySelector("[data-ui=close]"))'))
    await wait("closedSheet()")
    await js('app.inspect("climate.bedroom")')
    await wait("readySheet()")
    await browser.call("Input.dispatchKeyEvent", type="keyDown", key="Escape", code="Escape", windowsVirtualKeyCode=27)
    await wait("closedSheet()")
    assert await js('target().click(); d.matches(":modal") && !d.hasAttribute("popover")')
    await js("d.close()")
    await wait("closedSheet()")
    assert await js('app.showEquipment("vent");readySheet()')
    assert await js('app.dismiss();d.getAnimations().some(a=>a.effect.getTiming().duration===77.5)')
    await wait("closedSheet()")
    assert await js('app.showSheet("confirm","Test",""); d.matches(":modal")')
    await js("d.close()")
    await wait("closedSheet()")
    assert await js("events.length===0"), await js("events")
    print("Touch, focus, motion, dismissal, native fallback OK", flush=True)
