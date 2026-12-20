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
    assert.ok(await hero.evaluate(e=>e.clientHeight<=255));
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
    await hero.locator('.sky[data-lit=false]').waitFor();
    const weather=async(state,temp,hours)=>{
      await page.evaluate(({state,temp,hours})=>{
        dom.model={...dom.h,states:{...dom.h.states,"weather.garden":{state,attributes:{temperature:temp,wind_speed:35}}}};
        dom.render();
        dom.garden.at-=hours*3600000;
        dom.render();
      },{state,temp,hours});
      return hero.locator(".sky").evaluate(el=>[+el.dataset.depth,+el.dataset.water]);
    };
    const [snow]=await weather("snowy",-8,28);
    assert.ok(snow>.8 && snow<=1);
    await shot("snow");
    const [melt,water]=await weather("rainy",10,48);
    assert.ok(melt<.1 && water>.4);
    await shot("rain");
    assert.ok((await weather("sunny",22,4))[1]<.05);
    await page.evaluate(()=>{
      dom.model={...dom.h,states:{...dom.h.states,"light.extra":{state:"on",attributes:{}}}};
    });
    await hero.locator('.sky[data-lit=true]').waitFor();
    // Simulated controller and independent devices sharing the same HA instance.
    await page.evaluate(()=>{
      dom.houseReady=true;
      dom.saved={widgets:["switch.desk","vacuum.robot"].map(id=>({id,room:"",entities:[{id}],mode:"normal",height:2}))};
      const H={"sensor/K8 Дом: средняя температура":"sensor.home","climate/Z1 Гостиная":"climate.room",
        "sensor/Z1 Гостиная: температура пола":"sensor.floor","climate/Boiler Бойлер":"climate.tank",
        "binary_sensor/Бойлер: идёт зарядка 5":"binary_sensor.hot","binary_sensor/Бойлер: приоритет активен 4":"binary_sensor.prio",
        "sensor/Boiler Бойлер: температура":"sensor.tank","sensor/Подача (общая)":"sensor.out","sensor/Обратка (общая)":"sensor.in"};
      dom.plantConfig={maps:{H},zones:[{name:"Гостиная",code:"Z1",base:"Гостиная"}]};
      const states={};
      for(const [id,state] of Object.entries({"switch.desk":"on","sensor.home":"22","sensor.tank":"49","sensor.out":"64","sensor.in":"47","sensor.floor":"25","binary_sensor.prio":"on","binary_sensor.hot":"on"}))
        states[id]={state,attributes:{}};
      states["climate.room"]={state:"heat",attributes:{friendly_name:"Гостиная",temperature:23,current_temperature:22.3,supported_features:1,hvac_modes:["heat","off"],preset_modes:["eco","comfort"],preset_mode:"eco"}};
      states["climate.tank"]={state:"heat",attributes:{temperature:55,current_temperature:49,supported_features:1}};
      states["sensor.runtime"]={state:"357",attributes:{device_class:"duration",unit_of_measurement:"min"}};
      states["vacuum.robot"]={state:"cleaning",attributes:{friendly_name:"Пылесос",supported_features:20,robot_position:{x:12,y:25},
        rooms:[{name:"Гостиная",x0:-3,y0:-3,x1:23,y1:30},{name:"Кухня",x0:23,y0:6,x1:44,y1:30}],charger_position:{x:0,y:0},path:[[0,0],[0,20],[20,20],[20,0],[5,0],[5,17],[8,17],[8,2],[11,2],[11,17],[14,17],[14,2],[17,2],[17,22],[12,25]]}};
      const entities=Object.fromEntries([...Object.values(H),"sensor.runtime"].map(id=>[id,{device_id:"rp"}]));
      entities["vacuum.robot"]={device_id:"rob",platform:"dreame_vacuum"};
      const services={dreame_vacuum:{vacuum_remote_control_move_step:{fields:{velocity:{},rotation:{}}}}};
      dom.model={...dom.h,states,entities,services,callService:async(...a)=>window.last=a};
      dom.render();
    });
    const tap=sel=>page.locator(sel).first().tap();
    const close=async()=>{await tap("dialog [data-ui=close]");await page.locator("dialog").waitFor({state:"hidden"});};
    await tap("[data-ui=edit]");
    await tap('[data-widget="switch.desk"] [data-ui=widget]');
    await page.locator("[data-prop=displayClass]").selectOption("light");
    await close();
    await page.locator('[data-widget="switch.desk"][data-kind=light]').waitFor();
    await page.evaluate(()=>{dom.saved=structuredClone(dom.draft);});
    await tap("[data-ui=cancel]");
    await hero.locator('.sky[data-lit=true]').waitFor();
    await tap('[data-widget="switch.desk"] [data-service=toggle]');
    assert.equal(await page.evaluate(()=>window.last[0]),"switch");
    await tap("[data-plant=heat]");
    await page.locator(".heat-path").getByText("Котёл → Бойлер").waitFor();
    await shot("heating",true);
    await page.evaluate(()=>{
      dom.model={...dom.h,states:{...dom.h.states,"binary_sensor.hot":{state:"off",attributes:{}},"binary_sensor.prio":{state:"off",attributes:{}},"binary_sensor.demand":{state:"on",attributes:{}}}};
      dom.plantConfig.maps.H["binary_sensor/Котёл: запрос тепла 6"]="binary_sensor.demand";
      dom.render();
    });
    await page.locator(".heat-path").getByText("Котёл → Отопление").waitFor();
    await tap('.zone-list [data-reading="climate.room"]');
    await page.locator('.zone-modes [data-field=hvac_mode]').waitFor();
    assert.match(await page.locator(".inspect").innerText(),/Пол/);
    assert.doesNotMatch(await page.locator(".inspect").innerText(),/уборки|49°|357/);
    await shot("thermostat",true);
    await close();
    await tap('[data-widget="vacuum.robot"] .visual');
    await page.locator("dialog .track polyline").first().waitFor();
    await page.locator("dialog").evaluate(e=>e.scrollTop=0);
    await shot("track",true);
    await tap("[data-direction=up]");
    assert.deepEqual(await page.evaluate(()=>window.last),["dreame_vacuum","vacuum_remote_control_move_step",{entity_id:"vacuum.robot",velocity:100,rotation:0}]);
    await page.evaluate(()=>{
      dom.remotes.clear();
      dom.h.entities["vacuum.robot"].platform="xiaomi_miio";
      dom.h.services={xiaomi_miio:{vacuum_remote_control_move_step:{fields:{velocity:{},rotation:{},duration:{}}}}};
    });
    await close();
    await tap('[data-widget="vacuum.robot"] .visual');
    await tap("[data-direction=left]");
    assert.deepEqual(await page.evaluate(()=>window.last),["xiaomi_miio","vacuum_remote_control_move_step",{entity_id:"vacuum.robot",velocity:0,rotation:30,duration:450}]);
    assert.deepEqual(errors,[]);
    console.log("Home summary passed");
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
