// Home summary with standalone HA state, equipment, and optional screenshots.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const path = require("node:path");
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {
    const page=await browser.newPage({hasTouch:true,viewport:{width:390,height:840}});
    page.setDefaultTimeout(4000);
    const errors=[];
    page.on("pageerror",err=>errors.push(err.message));
    page.on("console",m=>{if(m.type()==="error")console.error(m.text());});
    await page.clock.setFixedTime(new Date(2026,11,20,16,30));
    await page.setContent('<style>body{margin:0}</style><dom-application></dom-application>');
    const script=execFileSync("python3",["-c","import server,sys;sys.stdout.buffer.write(server.dom_bundle())"],
      {cwd:path.join(__dirname,"../boilernaya/app"), encoding:"utf8"});
    await page.addScriptTag({type:"module",content:script});
    await page.evaluate(async()=>{
      await customElements.whenDefined("dom-application");
      const dom=window.dom=document.querySelector("dom-application");
      dom.configure({standalone:true});
      const state=(state,friendly_name,a={})=>({state,attributes:{friendly_name,...a}});
      const states={
        "weather.local":state("sunny","Прогноз",{temperature:-3.5,temperature_unit:"°C",wind_speed:3,wind_speed_unit:"м/с",humidity:72}),
        "sensor.house":state("22.4","Средняя температура дома",{device_class:"temperature"}),
        "sensor.watts":state("2.7","Мощность на вводе",{unit_of_measurement:"kW"}),
        "sensor.kwh":state("35.7","Электроэнергия",{unit_of_measurement:"кВт·ч"}),
        "sensor.water":state("310","Счётчик воды"),
        "sensor.tank":state("56","Бойлер"),
        "sensor.flow":state("130","Расход вытяжки"),
        "fan.filter":state("on","Очиститель",{humidity:43,pm25:7,aqi:29,filter_life_remaining:68,co2:640,percentage:60,supported_features:1}),
        "light.lamp":state("on","Торшер",{brightness:125}),
        "vacuum.robot":state("docked","Робот-пылесос",{battery_level:85,supported_features:8208}),
      };
      dom.weather="weather.local";
      dom.plantConfig={maps:{H:{"sensor/K8 Дом: средняя температура":"sensor.house","sensor/Boiler Бойлер: температура":"sensor.tank"},
        V:{"sensor/V12 Расход вытяжки":"sensor.flow"},B:{house_power:"sensor.watts",house_kwh_day:"sensor.kwh",water_ox_day:"sensor.water"}}};
      dom.saved={widgets:["light.lamp","fan.filter","vacuum.robot"].map(id=>({id,room:"living",entities:[{id}],mode:"normal",height:2,width:id==="vacuum.robot"?"wide":"normal"}))};
      dom.model={states,areas:{living:{name:"Гостиная"}},user:{is_admin:true},callWS:async()=>new Promise(()=>{})};
    });
    const hero=page.locator(".summary");
    const shot=async(name,full=false)=>{
      if(!process.env.SHOTS)return;
      await page.waitForTimeout(460);
      await (full?page:hero).screenshot({path:path.join(process.env.SHOTS,name+".png")});
    };
    await hero.waitFor();
    assert.equal(await hero.locator(".fact-page").first().locator("button").count(),6);
    await shot("home",true);
    for(const width of [320,390,768,1280]){
      await page.setViewportSize({width,height:840});
      await shot("day"+width);
      assert.ok(await hero.evaluate(e=>e.scrollWidth<=e.clientWidth));
    }
    await page.setViewportSize({width:390,height:840});
    const pages=hero.locator(".facts");
    assert.ok(await hero.evaluate(e=>e.clientHeight<=198));
    await pages.evaluate(e=>e.scrollBy({left:e.clientWidth,behavior:"instant"}));
    assert.ok(await pages.evaluate(e=>Math.abs(e.scrollLeft-e.clientWidth)<2));
    await shot("swipe");
    await pages.evaluate(e=>e.scrollLeft=0);
    await page.locator("[data-ui=summary]").tap();
    await page.locator(".house-report").getByText("Бойлер",{exact:true}).first().waitFor();
    await shot("metrics",true);
    await page.evaluate(()=>{dom.model={...dom.h,states:{...dom.h.states,"sensor.watts":{state:"4.8",attributes:{unit_of_measurement:"kW"}}}};});
    await page.locator(".house-report").getByText(/4,8 кВт/).waitFor();
    await page.locator('.house-report [data-reading="sensor.watts"]').tap();
    await page.locator(".periods").waitFor();
    await page.locator("dialog [data-ui=close]").tap();
    await page.locator(".house-report").waitFor();
    await page.locator("dialog [data-ui=close]").tap();
    await page.locator("dialog").waitFor({state:"hidden"});
    await page.clock.setFixedTime(new Date(2026,11,20,22,30));
    await page.evaluate(()=>{dom.model={...dom.h,themes:{darkMode:true},states:{...dom.h.states,"weather.local":{...dom.h.states["weather.local"],state:"snowy"}}};});
    await page.locator(".hero.night .drops").waitFor();
    await shot("night",true);
    await page.evaluate(()=>{dom.weather=null;dom.plantConfig=null;dom.model={...dom.h,states:{"light.lamp":{state:"off",attributes:{}}}};});
    await hero.locator(".skycopy").getByText("22:30").waitFor();
    assert.equal(await hero.locator(".facts button").count(),1);
    assert.deepEqual(errors,[]);
    console.log("Home summary passed");
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
