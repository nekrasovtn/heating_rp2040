// Weather replay, family choreography and lifecycle in the actual Android bundle.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const path = require("node:path");
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {
    const page=await browser.newPage({hasTouch:true,deviceScaleFactor:2,viewport:{width:390,height:840}});
    page.setDefaultTimeout(4000);
    const errors=[];
    page.on("pageerror",err=>errors.push(err.message));
    page.on("console",m=>{if(m.type()==="error")console.error(m.text());});
    await page.clock.setFixedTime(new Date(2026,11,20,16,30));
    await page.route("https://house.test/**",r=>r.fulfill({contentType:"text/html",body:'<style>body{margin:0}</style><dom-application></dom-application>'}));
    await page.goto("https://house.test/");
    const script=execFileSync("python3",["-c","import server,sys;sys.stdout.buffer.write(server.dom_bundle(android=True))"],
      {cwd:path.join(__dirname,"../boilernaya/app"), encoding:"utf8"});
    await page.addScriptTag({type:"module",content:script});
    await page.evaluate(async()=>{
      await customElements.whenDefined("dom-application");
      const dom=window.dom=document.querySelector("dom-application");
      dom.configure({standalone:true});
      const states={
        "weather.local":{state:"sunny",attributes:{temperature:-7,wind_speed:3}},
        "sensor.out":{state:"2",attributes:{unit_of_measurement:"°C"}},
        "light.lamp":{state:"on",attributes:{friendly_name:"Торшер"}}
      };
      dom.weather="weather.local";
      dom.saved={widgets:[]};
      window.queries=[];
      dom.model={states,user:{id:"tester",is_admin:true},callWS:async m=>{
        const id=m.entity_ids?.[0];
        if(m.type!=="history/history_during_period" || !["weather.local","sensor.out"].includes(id))return new Promise(()=>{});
        queries.push(id);
        const t=Date.now()/1000;
        return {[id]:id==="weather.local"?
          [{lu:t-96*3600,s:"snowy",a:{temperature:-4}},{lu:t-48*3600,s:"sunny",a:{temperature:-7}}]:
          [{lu:t-96*3600,s:"-4"},{lu:t-48*3600,s:"2"}]};
      }};
    });
    await page.waitForFunction(()=>dom.family?.frame && dom.garden.depth>.8);
    await page.evaluate(()=>{
      dom.plantConfig={maps:{H:{"sensor/K1 Улица: температура":"sensor.out"}}};
      dom.render();
    });
    await page.waitForFunction(()=>dom.garden.depth<.3 && dom.family.temp===2);
    const thaw=await page.evaluate(()=>({depth:dom.garden.depth,pool:dom.garden.pool,queries}));
    assert.ok(thaw.depth>.15 && thaw.pool>.05,JSON.stringify(thaw));
    assert.deepEqual(thaw.queries,["weather.local","sensor.out"]);
    const summary=page.locator(".summary");
    const shoot=async name=>{
      if(process.env.SHOTS)await summary.screenshot({path:path.join(process.env.SHOTS,name+".png")});
    };
    const scene=async(kind,state,temp,depth,month=11,hour=14,t=12,wind=4)=>{
      await page.clock.setFixedTime(new Date(2026,month,21,hour));
      const activity=await page.evaluate(({state,temp,depth,t,wind})=>{
        Object.assign(dom.garden,{state,temp,at:Date.now(),depth,pool:state==="rainy"?.55:temp>0 && depth?.18:0});
        dom.h.states["weather.local"]={state,attributes:{temperature:temp,wind_speed:wind,wind_speed_unit:"m/s"}};
        dom.h.states["sensor.out"].state=String(temp);
        dom.render();
        dom.family.draw(t);
        return dom.family.activity;
      },{state,temp,depth,t,wind});
      assert.equal(activity,kind);
    };
    await page.emulateMedia({reducedMotion:"reduce"});
    await page.waitForFunction(()=>!dom.family.frame);
    await scene("build","sunny",2,thaw.depth);
    await shoot("thaw");
    await scene("shovel","snowy",-2,.96);
    assert.ok(await page.locator(".banks g").count()>=5);
    await page.evaluate(()=>dom.family.draw(25));
    assert.ok(await page.evaluate(()=>JSON.parse(localStorage.getItem(dom.garden.key)).snowman>.9));
    await shoot("snowman");
    await scene("rest","clear-night",-6,.9,11,23);
    await shoot("evening");
    await scene("inside","lightning",17,0,6);
    await scene("inside","sunny",24,0,6,14,12,16);
    await scene("mow","sunny",21,0,6);
    await shoot("lawn");
    await scene("splash","rainy",17,0,5);
    await shoot("puddles");
    await scene("leaves","partlycloudy",10,0,9);
    await shoot("leaves");
    await scene("play","sunny",5,0);
    assert.equal(await page.locator(".banks g").count(),0);
    await shoot("dry");
    // Reopen after two warm days with only local data and an unavailable Recorder.
    const fallback=await page.evaluate(async()=>{
      const key=dom.garden.key;
      const at=Date.now()-48*3600000;
      localStorage.setItem(key,JSON.stringify({...dom.garden,at,saved:at,state:"snowy",temp:-6,depth:.95}));
      dom.garden=null;
      dom.h.callWS=async()=>{throw Error("Recorder disabled");};
      dom.h.states["sensor.out"].state="3";
      dom.render();
      await new Promise(resolve=>requestAnimationFrame(resolve));
      return {temp:dom.garden.temp,depth:dom.garden.depth};
    });
    assert.deepEqual(fallback,{temp:3,depth:0});
    await page.emulateMedia({reducedMotion:"no-preference"});
    await page.waitForFunction(()=>dom.family.frame);
    await page.evaluate(()=>{
      window.oldFamily=dom.family;
      dom.main.querySelector(".summary").style.display="none";
    });
    await page.waitForFunction(()=>!dom.family.frame && !dom.family.visible);
    await page.evaluate(()=>dom.main.querySelector(".summary").style.display="");
    await page.waitForFunction(()=>dom.family.frame);
    await page.evaluate(()=>dom.remove());
    assert.equal(await page.evaluate(()=>oldFamily.visible || !!dom.family),false);
    assert.deepEqual(errors,[]);
    console.log("Home family passed",thaw);
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
