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
    assert.deepEqual(errors,[]);
    console.log("Settings, themes and scenario composer passed");
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
