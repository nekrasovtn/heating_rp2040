// Run against the same Android bundle as prepare.js without a live HA account.
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {execFileSync}=require("node:child_process");
const path=require("node:path");
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,userAgent:"Android BoilernayaAndroid/dev"});
    page.setDefaultTimeout(4200);
    page.on("console",m=>{if(m.type()==="error")console.error(m.text());});
    const errors=[];
    page.on("pageerror",err=>errors.push(err.message));
    const app=path.join(__dirname,"../../boilernaya/app");
    const js=execFileSync("python3",["-c","import server,sys;sys.stdout.buffer.write(server.dom_bundle(android=True))"],{cwd:app,encoding:"utf8"});
    await page.route("https://home.test/**",r=>r.fulfill({contentType:"text/html",body:"<style>body{margin:0}</style><dom-application></dom-application>"}));
    await page.goto("https://home.test/boilernaya-android/index.html");
    await page.addScriptTag({type:"module",content:js});
    await page.evaluate(async()=>{
      await customElements.whenDefined("dom-application");
      const d=window.dom=document.querySelector("dom-application");
      d.configure({standalone:true});
      const H={},B={},W={},S={},V={},states={};
      const set=(map,key,id,n,u,extra={})=>{
        map[key]=id;
        states[id]={state:String(n),attributes:{unit_of_measurement:u,...extra}};
      };
      for(const [key,name,n] of [["K8 Дом: средняя температура","home",22.6],["K1 Улица: температура","outside",-5.8],["Подача (общая)","supply",47.3],["Обратка (общая)","return",34.5],["Boiler Бойлер: температура","tank",53.1]])
        set(H,"sensor/"+key,"sensor."+name,n,"°C");
      set(H,"sensor/K4 Дом: теряет сейчас","sensor.loss",3.7,"kW");
      set(H,"binary_sensor/Котёл: запрос тепла 6","binary_sensor.demand","on");
      set(H,"sensor/A8 Горизонт по комнатам","sensor.horizon",4,"ч");
      set(H,"sensor/A9 Запросы котлу с запуска","sensor.calls",32,"");
      set(H,"text_sensor/A10 Контур вентиляции","sensor.water_request","Нужно тепло");
      set(H,"text_sensor/A1 Отклик зоны 1","sensor.response","42% · По улице · +1° 83 мин · −1° 130 мин");
      set(H,"text_sensor/A2 Отклик зоны 2","sensor.response2","0% · Предел пола");
      set(H,"text_sensor/A3 Отклик зоны 3","sensor.response3","19% · Восстановление · обучение на паузе");
      set(H,"binary_sensor/Зона 2: неисправность 14","binary_sensor.fault","off");
      set(H,"switch/A11 Отопление: длинный цикл","switch.long","off");
      set(V,"select/R01 Преднагрев","select.preheat","Водяной с насосом");
      set(V,"text_sensor/R09 Рекуператор","sensor.recovery","Запрос тепла");
      set(V,"sensor/R10 КПД притока","sensor.eff",80,"%");
      set(V,"sensor/R12 Возвращено","sensor.saved",804,"Вт");
      const zones=["Гостиная","Спальня","Кабинет"].map((name,i)=>({name,n:i+1,code:"Z"+(i+1),base:name}));
      for(const {code,name} of [...zones,{code:"Boiler",name:"Бойлер"}]){
        const temp=code==="Boiler"?53.1:22.3;
        set(H,"climate/"+code+" "+name,"climate."+code.toLowerCase(),"heat",null,{current_temperature:temp,temperature:Math.ceil(temp),supported_features:1,hvac_action:code==="Z1"?"heating":"idle"});
      }
      for(const [key,n,u] of [["water_ox_day",451,"л"],["house_power",5.2,"kW"],["house_kwh_day",47.2,"kWh"],["house_rub_day",216,"RUB"],["boiler_power",3,"kW"],["kwh_day",31.6,"kWh"]])
        set(B,key,"sensor."+key,n,u);
      for(const [name,map,n] of [["Oxidizer",W,78],["Softener",S,45]]){
        set(W,"sensor/"+name+" resource","sensor.p"+n,n,"%");
        set(map,"sensor/Remaining volume","sensor.r"+n,n/25,"м³");
        set(map,"sensor/Flow rate","sensor.f"+n,3.8,"л/мин");
        set(map,"binary_sensor/Valve link","binary_sensor.link"+n,"on");
        set(W,"text_sensor/"+name+" next regeneration","sensor.next"+n,"Завтра в 03:00");
      }
      set(W,"binary_sensor/Regenerating","binary_sensor.washing","on");
      set(W,"sensor/Oxidizer regeneration left","sensor.left",11.8,"min");
      set(W,"sensor/Salt level","sensor.salt",69,"%");
      set(W,"sensor/BB20 in resource","sensor.in_res",76,"%");
      set(W,"sensor/Septic today","sensor.septic",385,"л");
      set(W,"number/Septic 24h maximum","number.max",950,"л");
      set(V,"sensor/V12 Расход вытяжки","sensor.flow",145,"м³/ч");
      set(V,"sensor/V13 Обмен","sensor.exchange",0.48,"1/ч");
      set(V,"sensor/V14 Потери","sensor.waste",729,"Вт");
      set(V,"binary_sensor/V11 Запрос","binary_sensor.fan","on");
      set(V,"select/V02 Режим вентиляции","select.mode","Непрерывно",null,{options:["Непрерывно","Выключено"]});
      set(V,"select/V18 Метод расчёта расхода","select.method","По мощности");
      d.saved={widgets:[]};d.houseReady=true;d.plantConfig={maps:{H,B,W,S,V},zones,
        hydraulics:{status:"empty",connected:true,zones:[1,2,3],revision:"rev"}};
      window.hydroCalls=[];
      const graph={source:"Газовый котёл",pump:"В котле",dhw:"Без ГВС",checks:["Проток"],
        groups:[{title:"Радиаторы",zones:[1,3],note:"Прямая подача"},{title:"Тёплый пол",zones:[2],note:"до 40 °C"}]};
      const hydro=msg=>{
        hydroCalls.push(msg);
        return msg.action==="preview"?graph:{...d.plantConfig.hydraulics,status:"saved",plan:msg.change.plan,graph};
      };
      const callWS=async m=>m.type==="boilernaya/hydraulics"?hydro(m):
        m.type==="boilernaya/ui"?d.plantConfig:m.entity_ids?Object.fromEntries(m.entity_ids.map(id=>[id,Array.from({length:64},(_,i)=>({
        lu:Date.now()/1000-(64-i)*1350,s:String(id==="sensor.water_ox_day"?Math.round(451*Math.floor(i/4)/15):
          +states[id].state+Math.sin(i/4)*.64+.24*Math.sin(i/1.2))}))])):new Promise(()=>{});
      d.model={user:{id:"local",is_admin:true},states,themes:{darkMode:true},callWS,callService:async(...a)=>window.last=a};
      d.navigate("plant");
    });
    const tap=sel=>page.locator(sel).first().tap();
    const shot=async name=>{
      await page.waitForTimeout(360);
      if(process.env.SHOTS)await page.screenshot({path:path.join(process.env.SHOTS,name+".png")});
    };
    await tap("[data-system-tab=heat]");
    await tap("[data-ui=hydraulics]");
    await tap("[data-hy=start]");
    await tap("[data-hy-key=layout][data-value=mixed]");
    await shot("hydraulics");
    await tap("[data-hy=next]");
    await tap("[data-hy=next]");
    assert.match(await page.locator(".hy-error").innerText(),/хотя бы/);
    await tap('[data-hy-zone="2"]');
    await tap("[data-hy=next]");
    await page.evaluate(()=>dom.dismiss());
    assert.equal(await page.locator('[data-hy-zone="2"]').getAttribute("aria-pressed"),"true");
    await tap("[data-hy=next]");
    await tap("[data-hy=next]");
    await page.locator(".hy-map").waitFor();
    assert.deepEqual(await page.evaluate(()=>hydroCalls.map(c=>c.action)),["preview"]);
    await shot("hydraulic-map");
    await tap("[data-hy=next]");
    assert.deepEqual(await page.evaluate(()=>hydroCalls.map(c=>c.action)),["preview","save"]);
    assert.deepEqual(await page.evaluate(()=>hydroCalls[1].change.plan.floor),[2]);
    await tap("dialog [data-ui=exit-sheet]");
    await page.locator("dialog").first().waitFor({state:"hidden"});
    assert.match(await page.locator(".pl-screen").innerText(),/Тёплый пол/);
    const routes=new Set();
    for(const key of ["heat","water","energy","vent"]){
      await tap("[data-system-tab="+key+"]");
      await page.locator(".pl-"+key+" .pl-graph .chart").waitFor();
      const links=await page.locator(".pl-screen [data-plant-page]").evaluateAll(els=>els.map(e=>e.dataset.plantPage));
      assert.equal(links.includes("energy"),key==="energy");
      assert(await page.locator(".pl-lead").evaluate(e=>e.querySelector(".pl-routes").getBoundingClientRect().top-e.querySelector(".pl-hero").getBoundingClientRect().bottom>=10));
      if(key==="water")assert.match(await page.locator(".pl-filter").first().innerText(),/11 мин 48 с/);
      if(key==="heat")assert.match(await page.locator(".pl-screen").innerText(),/83 мин/);
      if(key==="vent")assert.match(await page.locator(".pl-screen").innerText(),/804/);
      for(const id of links)routes.add(id);
      await shot(key);
      assert.equal(await page.locator("dom-home-systems").count(),0);
    }
    const originals=await page.evaluate(()=>Object.values(customElements.get("dom-home-systems").pages).flat().map(([id])=>id));
    assert.deepEqual([...routes].sort(),originals.sort());
    await tap("[data-quick='select.mode']");
    await tap(".vent-modes [aria-pressed=false]");
    assert.equal(await page.evaluate(()=>last[2].option),"Выключено");
    await tap("dialog [data-ui=close]");
    await tap("[data-plant-page=v_overview]");
    await page.locator('dom-home-systems [data-k="pg-v_overview"]').waitFor();
    await tap("[data-ui=plant-back]");
    await tap("[data-system-tab=heat]");
    const heatText=()=>page.locator(".pl-screen").innerText();
    assert.match(await heatText(),/скорость остывания/);
    assert.match(await heatText(),/для защиты пола/);
    for(const [cause,hint] of [["Приток тепла","быстро нагревается"],["Скачок показаний","сам датчик"],["Резкое охлаждение","продолжает работать"]]){
      await page.evaluate(cause=>{
        dom.h.states["sensor.response3"].state="14% · "+cause+" · обучение на паузе";
        dom.h.states["sensor.horizon"].state="unknown";
        dom.render();
      },cause);
      assert.ok((await heatText()).includes(hint));
      assert.match(await heatText(),/Сбор данных/);
    }
    await tap("[data-plant-page=diag]");
    await page.getByText("Предел пола",{exact:true}).first().waitFor();
    await tap("[data-ui=plant-back]");
    await tap("[data-plant-page=climate]");
    await page.getByText("Почему меняется нагрев",{exact:true}).waitFor();
    await page.getByText("Сбор данных",{exact:true}).first().waitFor();
    await page.getByText("Улица · контроллер",{exact:true}).first().waitFor();
    await tap("[data-ui=plant-back]");
    await tap("[data-plant-page=settings]");
    await tap('dom-home-systems [data-act="heat-topic"][data-v="4"]');
    await page.getByText("‹ Все темы",{exact:true}).waitFor();
    await tap('dom-home-systems [data-act="heat-topic"][data-v="-1"]');
    await tap("[data-ui=plant-back]");
    await tap(".pl-zone [data-service=set_temperature]");
    assert.equal(await page.evaluate(()=>last[2].temperature),22.5);
    await tap("[data-plant-hours='6']");
    await page.locator(".pl-graph .chart").waitFor();
    await tap(".pl-graph");
    await page.locator(".history-detail").waitFor();
    await page.locator('.periods [data-period="6"].primary').waitFor();
    await tap("dialog [data-ui=close]");
    await tap("[data-plant-page=scheme]");
    await page.locator(".schcard svg").first().waitFor();
    await shot("scheme");
    await tap("[data-ui=plant-back]");
    await tap("[data-ui=plant-style]");
    await page.locator("dom-home-systems .tabs .on").waitFor();
    assert.equal(await page.evaluate(()=>localStorage.getItem(dom.plantKey)),"ha");
    await shot("ha");
    await tap("[data-ui=plant-style]");
    await page.locator(".pl-screen").waitFor();
    await page.evaluate(()=>{dom.saved.look={theme:"warm"};dom.render();});
    for(const width of [320,390,800]){
      await tap("[data-system-tab=heat]");
      await page.setViewportSize({width,height:844});
      await shot("heat"+width);
      for(const key of ["heat","water","energy","vent"]){
        await tap("[data-system-tab="+key+"]");
        assert.ok(await page.locator(".pl-screen").evaluate(e=>e.scrollWidth<=e.clientWidth));
      }
    }
    await page.evaluate(()=>{
      dom.saved=null;
      dom.plantConfig={maps:{W:{"sensor/Oxidizer resource":"sensor.resource","switch/Septic present":"switch.septic"},
        B:{water_ox_day:"sensor.today",septic_day:"sensor.waste"}}};
      const state=(state,unit)=>({state,attributes:{unit_of_measurement:unit}});
      dom.model={...dom.h,states:{"sensor.resource":state("78","%"),"switch.septic":state("off"),
        "sensor.today":state("0.25","m³"),"sensor.waste":state("0","л")}};
      dom.render();
    });
    await page.locator(".pl-water").waitFor();
    assert.equal(await page.locator(".pl-vessel").count(),1);
    assert.equal(await page.locator("[data-system-tab],[data-plant-page=w_septic],[data-plant-page=w_salt]").count(),0);
    assert.match(await page.locator(".pl-top").innerText(),/250\s*л/);
    await tap("[data-ui=plant-style]");
    await page.locator('dom-home-systems[data-kind=water] .tabs .on').waitFor();
    assert.equal(await page.locator("dom-home-systems [data-page=w_septic],dom-home-systems [data-page=w_salt]").count(),0);
    await tap(".dock [data-page=home]");
    assert.equal(await page.locator('article[data-widget="switch.septic"]').count(),0);
    assert.doesNotMatch(await page.locator(".facts").innerText(),/Септик/);
    await page.evaluate(()=>{dom.plantConfig=null;dom.model={...dom.h,states:{}};dom.render();});
    assert.equal(await page.locator(".dock [data-page=plant]").count(),0);
    assert.deepEqual(errors,[]);
    console.log("Android boiler room passed");
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
