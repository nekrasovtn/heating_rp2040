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
    await hero.locator('.fact-pager [aria-pressed=true]').waitFor();
    assert.equal(await hero.locator('.fact-pager').innerText(),"");
    assert.equal(await hero.locator(".drift").evaluateAll(nodes=>nodes.filter(n=>n.getAnimations().length).length),6);
    const motion=await hero.evaluate(e=>{
      const cloud=e.querySelector(".drift"),flight=cloud.flight;
      const current=dom.h.states["weather.local"];
      const revise=(bearing,azimuth)=>{
        dom.model={...dom.h,states:{...dom.h.states,
          "sun.sun":{state:"above_horizon",attributes:{azimuth,elevation:29}},
          "weather.local":{...current,attributes:{...current.attributes,wind_bearing:bearing}}}};
        dom.render();
      };
      const previous=e.querySelector(".sun-body").dataset.x;
      revise(75,105);
      const west=flight.effect.getTiming().direction;
      const moved=e.querySelector(".sun-body").dataset.x!==previous;
      revise(250,220);
      return [west,moved,cloud===e.querySelector(".drift") && flight===cloud.flight,flight.effect.getTiming().direction];
    });
    assert.deepEqual(motion,["reverse",true,true,"normal"]);
    await shot("home",true);
    for(const width of [320,390,768,1280]){
      await page.setViewportSize({width,height:840});
      await shot("day"+width);
      assert.ok(await hero.evaluate(e=>e.scrollWidth<=e.clientWidth));
    }
    await page.setViewportSize({width:390,height:840});
    const pages=hero.locator(".facts");
    assert.ok(await hero.evaluate(e=>e.clientHeight<=282));
    await pages.evaluate(e=>e.scrollBy({left:e.clientWidth,behavior:"instant"}));
    assert.ok(await pages.evaluate(e=>Math.abs(e.scrollLeft-e.clientWidth)<2));
    await hero.locator('[data-fact-page="1"][aria-pressed=true]').waitFor();
    await shot("swipe");
    await hero.locator('[data-fact-page="0"]').tap();
    await hero.locator('[data-fact-page="0"][aria-pressed=true]').waitFor();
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
    await page.evaluate(()=>{dom.model={...dom.h,themes:{darkMode:true},states:{...dom.h.states,"sun.sun":{state:"below_horizon",attributes:{elevation:-10,azimuth:310}},"weather.local":{...dom.h.states["weather.local"],state:"snowy"}}};});
    await page.locator(".summary.night .drops").waitFor();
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
      H["sensor/Z1 Гостиная: температура воздуха"]="sensor.air";
      H["select/Счётчик энергии: мощность котла"]="select.level";
      H["binary_sensor/BOIL6 Котёл: пламя"]="binary_sensor.burner";
      const W={"sensor/Septic today":"sensor.day","sensor/Septic 24h":"sensor.rolling","sensor/Septic 1h":"sensor.hour","number/Septic 24h maximum":"number.max"};
      const B={house_power:"sensor.power",house_kwh_day:"sensor.total",boiler_power:"sensor.boiler",water_ox_day:"sensor.water"};
      dom.plantConfig={maps:{H,W,B},zones:[{name:"Гостиная",code:"Z1",base:"Гостиная"}]};
      const states={};
      for(const [id,state] of Object.entries({"switch.desk":"on","sensor.home":"22","sensor.tank":"49","sensor.out":"64","sensor.in":"47","sensor.floor":"25","binary_sensor.prio":"on","binary_sensor.hot":"on"}))
        states[id]={state,attributes:{}};
      states["select.level"]={state:"6 кВт",attributes:{options:["3 кВт","6 кВт","9 кВт"]}};
      states["binary_sensor.burner"]={state:"on",attributes:{}};
      for(const [k,n] of Object.entries({power:7.2,total:48.2,boiler:6,air:22.3,day:410,hour:50,rolling:688,water:451,max:950}))
        states[(k==="max"?"number.":"sensor.")+k]={state:String(n),attributes:{unit_of_measurement:k==="air"?"°C":k==="total"?"кВт·ч":["boiler","power"].includes(k)?"кВт":"л"}};
      H["binary_sensor/Связь: RP2040 8"]="binary_sensor.link";
      H["sensor/K1 Улица: температура"]="sensor.outdoor";
      H["sensor/K4 Дом: теряет сейчас"]="sensor.loss";
      Object.assign(B,{kwh_day:"sensor.day_power",kwh_month:"sensor.month_power",rub_day:"sensor.cost",rub_month:"sensor.month_cost"});
      Object.assign(W,{"sensor/Oxidizer resource":"sensor.ox","sensor/Remaining volume":"sensor.left","sensor/Flow rate":"sensor.rate",
        "text_sensor/Oxidizer next regeneration":"sensor.next","binary_sensor/Valve link":"binary_sensor.valve","sensor/BB20 in resource":"sensor.filter",
        "sensor/Softener resource":"sensor.soft","sensor/Salt level":"sensor.salt","sensor/Septic 24h warning":"sensor.warn"});
      dom.plantConfig.maps.S={"sensor/Remaining volume":"sensor.soft_left","sensor/Flow rate":"sensor.soft_rate","binary_sensor/Valve link":"binary_sensor.valve"};
      for(const [name,state,unit] of [["outdoor",-5.1,"°C"],["loss",3.2,"kW"],["day_power",36.1,"кВт·ч"],["month_power",621,"кВт·ч"],["cost",184,"₽"],["month_cost",3090,"₽"],["ox",74,"%"],["left",2.4,"м³"],["rate",3.1,"л/мин"],["soft",53,"%"],["soft_left",1.3,"м³"],["soft_rate",1.8,"л/мин"],["salt",68,"%"],["filter",88,"%"],["warn",750,"л"]])
        states["sensor."+name]={state:String(state),attributes:{unit_of_measurement:unit}};
      for(const id of ["home","floor","in","out","tank"])states["sensor."+id].attributes.unit_of_measurement="°C";
      states["sensor.house_cost"]={state:"251",attributes:{unit_of_measurement:"RUB"}};
      B.house_rub_day="sensor.house_cost";
      states["sensor.boiler"].attributes.фазы_кВт=[2.1,2,1.9];
      states["sensor.tank"].attributes.friendly_name="Температура воды";
      states["binary_sensor.link"]={state:"off",attributes:{}};
      states["binary_sensor.valve"]={state:"on",attributes:{}};
      states["sensor.next"]={state:"Завтра в 03:00",attributes:{}};
      dom.historyCache.clear();
      states["climate.room"]={state:"heat",attributes:{friendly_name:"Гостиная",temperature:23,current_temperature:22.3,supported_features:1,hvac_modes:["heat","off"],preset_modes:["eco","comfort"],preset_mode:"eco"}};
      states["climate.tank"]={state:"heat",attributes:{friendly_name:"Бойлер",temperature:55,current_temperature:49,supported_features:1}};
      states["sensor.runtime"]={state:"357",attributes:{device_class:"duration",unit_of_measurement:"min"}};
      states["vacuum.robot"]={state:"cleaning",attributes:{friendly_name:"Пылесос",supported_features:20,robot_position:{x:12,y:25},
        rooms:[{name:"Гостиная",x0:-3,y0:-3,x1:23,y1:30},{name:"Кухня",x0:23,y0:6,x1:44,y1:30}],charger_position:{x:0,y:0},path:[[0,0],[0,20],[20,20],[20,0],[5,0],[5,17],[8,17],[8,2],[11,2],[11,17],[14,17],[14,2],[17,2],[17,22],[12,25]]}};
      const entities=Object.fromEntries([...Object.values(H),"sensor.runtime"].map(id=>[id,{device_id:"rp"}]));
      entities["vacuum.robot"]={device_id:"rob",platform:"dreame_vacuum"};
      const services={dreame_vacuum:{vacuum_remote_control_move_step:{fields:{velocity:{},rotation:{}}}}};
      const callWS=async m=>m.type==="frontend/get_user_data"?{value:{layout:dom.saved}}:m.entity_ids?Object.fromEntries(m.entity_ids.map(id=>[id,Array.from({length:48},(_,i)=>({lu:Date.now()/1000-(48-i)*1800,s:String(+dom.h.states[id].state+Math.sin(i/3)+.4*Math.sin(i/1.3))}))])):{};
      dom.model={...dom.h,states,entities,services,callWS,callService:async(...a)=>window.last=a};
      dom.render();
    });
    const tap=sel=>page.locator(sel).first().tap();
    const close=async()=>{await tap("dialog [data-ui=close]");await page.locator("dialog").waitFor({state:"hidden"});};
    await tap("[data-ui=edit]");
    for(const size of ["large","compact","normal"]){
      await tap(`[data-ui=house-size][data-size=${size}]`);
      await page.locator(`.summary[data-size=${size}]`).waitFor();
      assert.equal(await page.evaluate(()=>dom.draft.heroSize),size);
    }
    await tap('[data-widget="switch.desk"] [data-ui=widget]');
    await page.locator("[data-prop=displayClass]").selectOption("light");
    await close();
    await page.locator('.inner > .grid > [data-widget="switch.desk"][data-kind=light]').waitFor();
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
    await page.locator(".zone-graph .chart").nth(1).waitFor();
    await shot("thermostat",true);
    await close();
    await tap("[data-plant=heat]");
    await tap('.plant-details [data-reading="climate.tank"]');
    await page.locator('.zone-graph[data-reading="sensor.tank"] .target-line').waitFor({state:"attached"});
    assert.equal(await page.locator(".zone-graph").count(),1);
    await shot("boiler",true);
    await tap(".zone-graph");
    await page.locator(".chart-summary").getByText("Среднее").waitFor();
    await tap(".history-detail .chart");
    await page.locator('.cursor[visibility=visible]').waitFor();
    await shot("history",true);
    await page.evaluate(()=>{
      const previous=dom.h.callWS;
      dom.h.callWS=async m=>m.entity_ids?.length===1 && m.entity_ids[0]==="sensor.tank"?
        {"sensor.tank":Array.from({length:360},(_,i)=>({lu:Date.now()/1000-(360-i)*60,s:i===101?"80":"50"}))}:previous(m);
    });
    await tap('[data-period="6"]');
    await page.locator(".chart-summary").getByText("80 °C").waitFor();
    assert.match(await page.locator(".chart-summary").innerText(),/50,1 °C/);
    await tap("dialog [data-ui=close]");
    await close();
    for(const [key,text,art] of [["septic","540 л",".swell"],["energy","251 ₽",".arc"]]){
      const tile=page.locator("[data-plant="+key+"]").first();
      await tile.getByText(text).waitFor();
      await tile.locator(".running "+art).first().waitFor();
      await tile.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
      if(process.env.SHOTS)await tile.screenshot({path:path.join(process.env.SHOTS,key+"-tile.png")});
      await tile.tap();
      await page.locator(".utility-details .chart").waitFor();
      if(key==="energy")await page.locator(".utility-details").getByText("L3 · 1,9").waitFor();
      await shot(key+"-detail",true);
      await close();
    }
    await tap('[data-widget="vacuum.robot"] .visual');
    await page.locator("dialog .track polyline").first().waitFor();
    await page.locator("dialog").evaluate(e=>e.scrollTop=0);
    await shot("track",true);
    await tap("[data-ui=map-size]");
    assert.ok(await page.locator(".map-scroll").evaluate(el=>el.scrollWidth>el.clientWidth));
    await tap("[data-ui=map-size]");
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
    await close();
    await page.evaluate(()=>{
      dom.remotes.clear();
      dom.h.entities["vacuum.robot"].platform="xiaomi_miot";
      dom.h.entities["select.clean"]={device_id:"rob"};
      dom.h.states["select.clean"]={state:"标准",attributes:{friendly_name:"clean 清扫模式",options:["安静","标准","强力","超强"]}};
      dom.h.states["vacuum.robot"].state="idle";
      dom.h.states["vacuum.robot"].attributes={friendly_name:"Xiaomi Miot Robot Cleaner",supported_features:8208};
      dom.h.services={xiaomi_miot:{call_action:{},send_command:{}}};
      const next=dom.h.callWS;
      window.mapProbes=[];
      dom.h.callWS=async m=>{
        if(m.type!=="call_service")return next(m);
        mapProbes.push(m);
        // Shape observed on an idle mc1808 after a map request.
        return {response:{result:[{siid:23,piid:3,code:-1},{siid:23,piid:1,code:0,value:"tmp"},{siid:18,piid:11,code:0}]}};
      };
      window.commands=[];
      dom.model={...dom.h,devices:{rob:{model:"dreame.vacuum.mc1808"}},callService:async(...a)=>commands.push(a)};
      dom.render();
    });
    await tap('[data-widget="vacuum.robot"] .visual');
    await tap('[data-direction=up]:enabled');
    await page.waitForFunction(()=>commands.length>=2);
    assert.deepEqual(await page.evaluate(()=>commands[0]),["xiaomi_miot","call_action",{entity_id:"vacuum.robot",siid:21,aiid:1,params:["0","140"]}]);
    assert.equal(await page.evaluate(()=>commands[1][2].aiid),2);
    await page.locator("dialog [data-speed]").filter({hasText:"Турбо"}).tap();
    assert.equal(await page.locator("dialog [data-speed][aria-pressed=true]").innerText(),"Турбо");
    assert.equal(await page.evaluate(()=>commands.at(-1)[2].option),"超强");
    await page.locator(".map-status").filter({hasText:"не передал план"}).waitFor();
    assert.equal(await page.locator("[data-map]").count(),0);
    const requests=await page.evaluate(()=>mapProbes);
    assert.equal(requests.length,1);
    assert.deepEqual(requests[0],{type:"call_service",domain:"xiaomi_miot",service:"send_command",return_response:true,
      service_data:{entity_id:"vacuum.robot",method:"get_properties",params:[[23,1],[23,3],[18,11]].map(([siid,piid])=>({did:"prop."+siid+"."+piid,siid,piid}))}});
    await tap("[data-ui=map-check]");
    await page.waitForFunction(()=>mapProbes.length===2);
    await shot("miot",true);
    await page.evaluate(()=>{
      const previous=dom.h.callWS;
      window.downloads=[];
      dom.h.callWS=async m=>{
        if(m.type==="hacs/repository/info")return {full_name:"PiotrMachowski/Home-Assistant-custom-components-Xiaomi-Cloud-Map-Extractor",category:"integration",available_version:"v2.2.5"};
        if(m.type==="hacs/repository/download"){downloads.push(m);return {};}
        return previous(m);
      };
    });
    await tap("[data-ui=map-setup]");
    await page.locator("[data-ui=install-map]").waitFor();
    assert.equal(await page.evaluate(()=>downloads.length),0);
    await tap("[data-ui=install-map]");
    await page.locator(".map-config").waitFor();
    assert.deepEqual(await page.evaluate(()=>downloads),[{type:"hacs/repository/download",repository:"299753146",version:"v2.2.5"}]);
    await tap("[data-ui=close]");
    await page.evaluate(()=>{
      const camera={state:"unknown",attributes:{path:{points:[[0,0],[4,2],[8,2]]},vacuum_position:{x:8,y:2},charger:[0,0]}};
      dom.model={...dom.h,states:{...dom.h.states,"camera.xiaomi_cloud_map_extractor":camera}};
    });
    await page.locator(".track svg").waitFor();
    assert.equal(await page.locator("[data-ui=map-setup]").count(),0);
    await page.evaluate(()=>{
      const {["camera.xiaomi_cloud_map_extractor"]:old,...states}=dom.h.states;
      states["camera.garden"]={state:"idle",attributes:{friendly_name:"Garden"}};
      dom.model={...dom.h,states,entities:{...dom.h.entities,"camera.garden":{device_id:"rob"}}};
      dom.render();
    });
    assert.equal(await page.evaluate(()=>dom.vacuumData.get("vacuum.robot").map),null);
    const rect=(type,x,y,w,h)=>({type,compressedPixels:Array.from({length:h},(_,i)=>[x,y+i,w]).flat()});
    const plan={__class:"ValetudoMap",pixelSize:5,layers:[rect("segment",1,1,60,55),rect("segment",62,1,43,32),
      rect("segment",62,34,43,22),rect("wall",61,1,1,26),rect("wall",61,37,1,19),rect("wall",70,33,35,1)],
      entities:[{type:"robot_position",points:[415,78]},{type:"charger_location",points:[32,170]},
        {type:"path",points:[32,170,32,33,74,33,74,245,114,245,114,33,154,33,154,245,195,245,195,33,243,33,243,149,352,149,352,78,415,78]}]};
    plan.layers[1].metaData={name:"Кухня"};
    plan.layers[2].metaData={name:"Холл"};
    const zipped=require("node:zlib").deflateSync(JSON.stringify(plan)).toString("base64");
    await page.evaluate(zipped=>{
      window.mapLoads=[];
      const bytes=Uint8Array.from(atob(zipped),c=>c.charCodeAt(0));
      const png=new Uint8Array(33+bytes.length);
      png.set([137,80,78,71,13,10,26,10]);
      new DataView(png.buffer).setUint32(8,bytes.length+13);
      png.set(new TextEncoder().encode("zTXtValetudoMap"),12);
      png.set(bytes,29);
      const fetchWithAuth=async path=>{mapLoads.push(path);return new Response(png,{headers:{"Content-Type":"image/png"}});};
      dom.model={...dom.h,fetchWithAuth,states:{...dom.h.states,"camera.valetudo_map":{state:"idle",attributes:{vacuum_entity_id:"vacuum.robot"}}}};
    },zipped);
    await page.locator(".map-status").filter({hasText:"Valetudo"}).waitFor();
    await page.waitForFunction(()=>dom.sheet.querySelector("[data-map] img")?.naturalWidth===960);
    assert.deepEqual(await page.evaluate(()=>mapLoads),["/api/camera_proxy/camera.valetudo_map"]);
    await shot("valetudo",true);
    await page.evaluate(()=>{
      const camera=dom.h.states["camera.valetudo_map"];
      dom.model={...dom.h,states:{...dom.h.states,"image.robot_map":camera}};
    });
    await page.locator(".map-status").filter({hasText:"Несколько карт"}).waitFor();
    assert.equal(await page.locator("[data-map]").count(),0);
    await page.evaluate(()=>{
      const {["camera.valetudo_map"]:unused,...states}=dom.h.states;
      const canvas=document.createElement("canvas");
      canvas.width=240;
      const fetchWithAuth=async path=>{
        mapLoads.push(path);
        return new Response(await new Promise(resolve=>canvas.toBlob(resolve)),{headers:{"Content-Type":"image/png"}});
      };
      dom.model={...dom.h,states,fetchWithAuth};
    });
    await page.waitForFunction(()=>dom.sheet.querySelector("[data-map] img")?.naturalWidth===240);
    assert.deepEqual(await page.evaluate(()=>mapLoads),["/api/camera_proxy/camera.valetudo_map","/api/image_proxy/image.robot_map"]);
    await close();
    await page.evaluate(()=>{
      dom.plantConfig.maps.V={"sensor/V12 Расход вытяжки":"sensor.vent_flow"};
      dom.model={...dom.h,states:{...dom.h.states,"sensor.vent_flow":{state:"85",attributes:{unit_of_measurement:"м³/ч"}}}};
    });
    await tap("[data-page=plant]");
    await page.locator(".pl-screen").waitFor();
    assert.equal(await page.locator("[data-plant-page=energy]").count(),0);
    await tap("[data-ui=plant-style]");
    const panel=page.locator("dom-home-systems");
    await panel.locator(".g-hero .tile").first().waitFor();
    await panel.locator(".tabs .on").waitFor();
    await page.waitForFunction(()=>dom.main.querySelector("dom-home-systems")._hist.data["sensor.home"]?.length);
    await shot("plant",true);
    await tap('dom-home-systems [data-page="scheme"]');
    await panel.locator(".schcard svg").first().waitFor();
    await shot("scheme",true);
    await tap("[data-system-tab=water]");
    await panel.getByText(/410/).first().waitFor();
    await shot("water",true);
    await tap('dom-home-systems [data-page="w_scheme"]');
    await panel.locator(".schcard svg").first().waitFor();
    await shot("water-scheme",true);
    for(const kind of ["water","heat","vent"]){
      await tap("[data-system-tab="+kind+"]");
      const tabs=await panel.locator(".tab").evaluateAll(els=>els.map(el=>el.dataset.page));
      for(const tab of tabs){
        await tap('dom-home-systems [data-page="'+tab+'"]');
        await panel.locator('main[data-k="pg-'+tab+'"]').waitFor();
        assert.doesNotMatch(await panel.locator("main").innerText(),/Ошибка страницы/);
      }
    }
    await tap("[data-system-tab=energy]");
    await page.locator(".power-picker").getByText("6 кВт").waitFor();
    await shot("energy",true);
    await tap("[data-page=scenes]");
    await tap("[data-ui=new-script]");
    await page.locator("[data-script-title]").fill("Вечер дома");
    await page.locator("[data-part=id]").selectOption("climate.room");
    await tap("[data-ui=add-step]");
    await page.locator("[data-part=id]").nth(1).selectOption("wait");
    await page.evaluate(()=>dom.h.fetchWithAuth=async(path,opts)=>{
      if(opts.method!=="POST")return {status:404};
      window.script=JSON.parse(opts.body);
      return {ok:true,json:async()=>({result:"ok"})};
    });
    await shot("scenes",true);
    await tap("[data-ui=save-script]");
    await page.waitForFunction(()=>window.script);
    assert.deepEqual(await page.evaluate(()=>script.sequence),[{action:"climate.set_temperature",target:{entity_id:"climate.room"},data:{temperature:23}},{delay:{seconds:60}}]);
    await page.locator("dialog").waitFor({state:"hidden"});
    await tap("[data-page=home]");
    await tap(".hero [data-ui=facts-edit]");
    await shot("sensors",true);
    for(const width of [320,1366]){
      await page.setViewportSize({width,height:840});
      let previous=0;
      for(const size of ["compact","normal","large"]){
        await page.locator("[data-home=heroSize]").selectOption(size);
        await page.locator(`.summary[data-size="${size}"]`).waitFor();
        const [height,ratio,aligned]=await hero.evaluate(e=>{
          const rect=q=>e.querySelector(q).getBoundingClientRect();
          const a=rect(".sky"),b=rect(".family-film");
          return [e.clientHeight,a.width/a.height,a.left===b.left && a.top===b.top && a.width===b.width && a.height===b.height];
        });
        assert.ok(height>previous && Math.abs(ratio-720/338)<0.002 && aligned);
        previous=height;
      }
    }
    await page.setViewportSize({width:390,height:840});
    await page.locator("[data-count]").selectOption("2");
    await tap("[data-slot]");
    await page.locator("[data-fact-query]").fill("floor");
    await tap('[data-fact-id="sensor.floor"]');
    await page.locator("[data-caption]").first().fill("Тёплый пол");
    await tap("[data-ui=apply-facts]");
    await hero.getByText("Тёплый пол").waitFor();
    assert.equal(await hero.locator(".facts button").count(),2);
    assert.equal(await page.evaluate(()=>dom.saved.heroSize),"large");
    assert.deepEqual(errors,[]);
    console.log("Home summary passed");
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
