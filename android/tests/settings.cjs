// Test packaged WebView screens offline. No real HA entities or actuator calls.
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {execFileSync}=require("node:child_process");
const path=require("node:path");
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {
    const page=await browser.newPage({viewport:{width:384,height:820},hasTouch:true,userAgent:"Android BoilernayaAndroid/dev"});
    page.setDefaultTimeout(4000);
    const errors=[];
    page.on("pageerror",err=>errors.push(err.message));
    const js=process.argv[2]?execFileSync("unzip",["-p",process.argv[2],"assets/house.js"],{encoding:"utf8"}):
      execFileSync("python3",["-c","import server,sys;sys.stdout.buffer.write(server.dom_bundle(android=True))"],{cwd:path.join(__dirname,"../../boilernaya/app"),encoding:"utf8"});
    await page.route("https://home.test/**",r=>r.fulfill({contentType:"text/html",body:'<html data-vault data-display="auto" data-dark="false"><style>body{margin:0}</style><dom-application></dom-application>'}));
    await page.goto("https://home.test/boilernaya-android/index.html");
    await page.addScriptTag({type:"module",content:js});
    await page.evaluate(async()=>{
      await customElements.whenDefined("dom-application");
      const d=window.dom=document.querySelector("dom-application");
      d.configure({standalone:true});
      const states={};
      const set=(entity_id,friendly_name,attributes={})=>states[entity_id]={entity_id,attributes:{friendly_name,...attributes},state:"off"};
      set("light.lamp","Торшер",{supported_color_modes:["brightness"]});
      set("climate.floor","Тёплый пол",{temperature:22,supported_features:1});
      set("cover.south","Гостиная",{supported_features:7});
      set("vacuum.dreame","Робот",{supported_features:8192});
      set("scene.dawn","Рассвет");set("script.home","Возвращение домой");
      for(let i=0;i<5;i++)set("switch.switch"+i,"Розетка "+i);
      window.commands=[];
      d.model={user:{id:"local",name:"Александр",is_admin:true},states,themes:{darkMode:true},
        callWS:async()=>({}),callService:async(...a)=>commands.push(a),fetchWithAuth:async(path,opts)=>{
          if(opts.method!=="POST")return {status:404};
          window.saved=JSON.parse(opts.body);
          return {ok:true,json:async()=>({result:"ok"})};
        }};
    });
    const tap=selector=>page.locator(selector).first().tap();
    const shot=async n=>{
      await page.waitForTimeout(330);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,n);
      if(process.env.OUTPUT)await page.screenshot({path:process.env.OUTPUT+"/"+n+".png"});
    };
    await tap("[data-page=settings]");
    await shot("settings-light");
    assert.equal(await page.locator(".page").evaluate(e=>e.style.colorScheme),"light");
    await page.evaluate(()=>{document.documentElement.dataset.dark="true";dom.render();});
    await shot("settings-dark");
    assert.equal(await page.locator(".page").evaluate(e=>e.style.colorScheme),"dark");
    await tap("[data-page=scenes]");
    await shot("scenarios");
    await tap("[data-ui=scene-pin]");
    await tap('[data-filter="pins"]');
    assert.equal(await page.locator(".routine").count(),1);
    await tap('[data-ui=ideas]');
    await tap('[data-idea="2"]');
    await page.locator('[data-step="0"] [data-part=id]').selectOption("cover.south");

    await page.locator('[data-step="1"] [data-part=id]').selectOption("light.lamp");
    await shot("steps");
    await tap("[data-ui=add-delay]");
    await tap('[data-step="2"] [data-ui=earlier]');
    await tap("[data-ui=save-script]");
    await page.waitForFunction(()=>window.saved);
    assert.deepEqual(await page.evaluate(()=>saved.sequence),[
      {action:"cover.close_cover",target:{entity_id:"cover.south"}},
      {delay:{seconds:60}},
      {action:"light.turn_on",target:{entity_id:"light.lamp"},data:{brightness_pct:20}}
    ]);
    assert.deepEqual(await page.evaluate(()=>commands),[]);
    for(const width of [320,440]){
      await page.setViewportSize({width,height:820});
      await shot("scenarios-"+width);
      await tap("[data-page=settings]");
      await shot("settings-"+width);
      await tap("[data-page=scenes]");
    }
    await page.setViewportSize({width:390,height:844});
    await page.evaluate(()=>{
      const states={...dom.h.states},entities={},devices={p:{manufacturer:"Bambu Lab",model:"P1S",name:"Bambu Lab P1S"}};
      function set(device_id,id,state,attributes={}){
        entities[id]={device_id};states[id]={entity_id:id,state,attributes};
      }
      set("p","sensor.p_print_status","running");
      set("p","sensor.p_print_progress","61",{unit_of_measurement:"%"});
      set("p","sensor.p_task_name","Корпус датчика");
      set("p","sensor.p_remaining_time","34",{unit_of_measurement:"мин"});
      set("p","sensor.p_current_layer","98");
      set("p","sensor.p_total_layer_count","161");
      set("p","sensor.p_active_tray","PLA",{color:"#63c399",name:"PLA Basic",remain:72});
      set("p","sensor.p_bed_target_temperature","65",{unit_of_measurement:"°C"});
      set("p","sensor.p_nozzle_target_temperature","220",{unit_of_measurement:"°C"});
      set("p","light.p_chamber_light","on");
      set("p","camera.p_live","idle",{entity_picture:"/api/camera_proxy/camera.p_live?token=fixture"});
      set("other","camera.other_printer","idle");
      set("p","sensor.p_nozzle_temperature","215",{unit_of_measurement:"°C"});
      set("p","sensor.p_bed_temperature","60",{unit_of_measurement:"°C"});
      set("p","button.p_pause_print","unknown");set("p","button.p_stop_print","unknown");
      set("ac","climate.air","cool",{friendly_name:"Спальня",temperature:23,current_temperature:26,hvac_modes:["off","cool","heat"],fan_modes:["auto","low"],fan_mode:"auto",supported_features:9});
      set("ac","switch.fresh_air","off");set("other","switch.other_fresh_air","on");
      set("h","humidifier.mist","on",{friendly_name:"Увлажнитель",humidity:52,current_humidity:40,available_modes:["auto","silent"],mode:"auto"});
      set("h","sensor.water_level","42",{unit_of_measurement:"%"});
      window.images=[];
      dom.model={...dom.h,states,entities,devices,fetchWithAuth:async path=>{
        window.images.push(path);
        const canvas=document.createElement("canvas");
        return new Response(await new Promise(resolve=>canvas.toBlob(resolve)),{headers:{"Content-Type":"image/png"}});
      }};
    });
    await tap("[data-page=home]");
    await tap("[data-ui=edit]");
    await tap("[data-ui=add]");
    await shot("catalog");
    assert.equal(await page.locator(".catalog-tile i .icon").count(),0);
    assert.equal(await page.locator(".catalog-tile i svg").count(),await page.locator(".catalog-tile").count());
    await page.evaluate(()=>{document.documentElement.dataset.dark="false";dom.render();});
    await shot("catalog-light");
    await page.evaluate(()=>{document.documentElement.dataset.dark="true";dom.render();});
    await tap("[data-category=printer]");
    assert.equal(await page.locator(".results button").count(),1);
    await tap(".results button");
    await tap("[data-ui=close]");
    await tap("[data-ui=save]");
    await page.waitForFunction(()=>!dom.draft);
    await page.locator("article .print-top").first().tap();
    await shot("printer");
    assert.match(await page.locator(".inspect").innerText(),/61%/);
    assert.match(await page.locator(".inspect").innerText(),/PLA Basic/);
    assert.equal(await page.locator(".inspect .periods").count(),0);
    assert.equal(await page.locator(".inspect .print-model.live").count(),1);
    const sample=await page.evaluate(()=>document.createElement("canvas").toDataURL("image/jpeg").split(",")[1]);
    const part=Buffer.from(sample,"base64");
    const header=Buffer.from("--frame\r\nContent-Type: image/jpeg\r\nContent-Length: "+part.length+"\r\n\r\n");
    await page.route("**/api/camera_proxy_stream/**",route=>route.fulfill({
      contentType:"multipart/x-mixed-replace; boundary=frame",
      body:Buffer.concat([header,part,Buffer.from("\r\n"),header,part,Buffer.from("\r\n--frame--\r\n")])
    }));
    await tap('.inspect [data-ui=printer-watch]');
    await page.locator(".print-watch").getByText("Видеопоток HA").waitFor();
    await tap(".print-video");
    assert.equal(await page.locator(".print-video").getAttribute("aria-pressed"),"true");
    assert.deepEqual(await page.evaluate(()=>images),[]);
    await tap('.print-watch [data-ui=close]');
    await page.unroute("**/api/camera_proxy_stream/**");
    await page.evaluate(()=>{dom.h.states["camera.p_live"].attributes.entity_picture="/api/camera_proxy/camera.p_live?token=second";});
    const streams=[];
    await page.route("**/api/camera_proxy_stream/**",route=>{streams.push(route.request().url());return route.fulfill({status:404,body:""});});
    await tap('.inspect [data-ui=printer-watch]');
    await page.locator(".print-watch").getByText(/Снимок/).waitFor();
    await page.waitForFunction(()=>dom.sheet.querySelector(".print-video img")?.naturalWidth>0);
    assert.match(streams[0],/camera_proxy_stream\/camera.p_live/);
    assert.deepEqual(await page.evaluate(()=>images),["/api/camera_proxy/camera.p_live"]);
    await tap('.print-watch [data-ui=close]');
    assert.equal(await page.evaluate(()=>!!dom.stopPrinter),false);
    await tap('.inspect [data-op=stop]');
    await page.locator('[data-ui=print-stop]').waitFor();
    assert.deepEqual(await page.evaluate(()=>commands),[]);
    await tap('dialog [data-ui=close]');
    await tap('.inspect [data-op=pause]');
    assert.deepEqual(await page.evaluate(()=>commands.at(-1)),["button","press",{entity_id:"button.p_pause_print"}]);
    await page.evaluate(()=>dom.inspect("climate.air"));
    await shot("air");
    assert.equal(await page.locator("dialog .air-control").count(),1);
    await tap("dialog .air-control button");
    assert.deepEqual(await page.evaluate(()=>commands.at(-1)),["switch","turn_on",{entity_id:"switch.fresh_air"}]);
    await page.evaluate(()=>dom.inspect("humidifier.mist"));
    await shot("mist");
    assert.match(await page.locator(".inspect").innerText(),/42/);
    await page.locator('dialog input[data-service=set_humidity]').evaluate(el=>{el.value="55";el.dispatchEvent(new Event("change",{bubbles:true}));});
    assert.deepEqual(await page.evaluate(()=>commands.at(-1)),["humidifier","set_humidity",{entity_id:"humidifier.mist",humidity:55}]);
    assert.deepEqual(errors,[]);
    console.log("Settings, themes, scenario composer and devices passed");
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
