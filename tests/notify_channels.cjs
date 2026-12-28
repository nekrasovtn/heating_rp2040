// Test the add-on notification page with local fixtures, without sending messages.
const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const {execFileSync} = require("node:child_process");
const root = path.join(__dirname, "../boilernaya/app");
const templates = JSON.parse(execFileSync("python3",
  ["-c", "import json,runpy;print(json.dumps(runpy.run_path('integration/const.py')['NOTIFY_TEXTS']))"],
  {cwd:root, encoding:"utf8"}));
const state = {
  app:{channel:"developer"}, files:{installed:"0.13.36"}, settings:{}, dom:{}, connect:{enabled:false}, dashboards:[],
  ha:{entry:{state:"loaded"}, info:{version:"0.13.36", texts_default:templates},
    devices:{heating_device:{id:"board"}}, maps:{H:{zone:"climate.home"},W:{level:"sensor.salt"},S:{},V:{},B:{}},
    states:{}, options:{notify_targets:["mobile_app_test"], alice_speaker:"media_player.test", alice_from:"09:30:00"},
    candidates:{notify:[{entity_id:"mobile_app_test", name:"Телефон"}],media_player:[{entity_id:"media_player.test",name:"Кухня"}]}}
};
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {
    const page=await browser.newPage({viewport:{width:360,height:800},hasTouch:true});
    page.setDefaultTimeout(5000);
    const errors=[], base="https://home.test/api/hassio_ingress/mock/";
    page.on("pageerror",err=>errors.push(err.message));
    await page.route("**/*",route=>{
      const url=route.request().url();
      if(!url.startsWith(base))return route.abort();
      const key=url.slice(base.length);
      if(!key || /^static\/[\w.-]+\.js$/.test(key))
        return route.fulfill({path:path.join(root, key||"static/index.html")});
      if(key==="api/settings")state.ha.options=route.request().postDataJSON().options;
      return route.fulfill({json:{ok:true,data:key.startsWith("api/state")?state:{}}});
    });
    await page.goto(base);
    await page.locator('[data-tab="notify"]').click();
    const master=k=>page.locator('[data-opt="'+k+'"]');
    const mute=k=>master(k).locator("..").click();
    const route=(key,k)=>page.locator('[data-notify-event="'+key+'"][data-notify-muted="'+k+'_muted"]');
    const phone=route("temperature_fault","notify_phones"), alice=route("temperature_fault","alice_voice");
    assert.ok(await phone.isChecked() && await alice.isChecked());
    assert.equal(await page.locator("[data-notify-event]").count(),Object.keys(templates).length*2-1);
    assert.equal(await route("app_update","alice_voice").count(),0);
    await alice.uncheck();
    await route("temperature_ok","notify_phones").uncheck();
    await mute("notify_phones");
    assert.ok(await phone.isDisabled() && await phone.isChecked());
    assert.ok(await alice.isEnabled() && !await alice.isChecked());
    assert.ok(await page.locator('[data-pick="notify_targets"]').isChecked());
    await mute("alice_voice");
    assert.ok(await alice.isDisabled());
    await mute("notify_phones");
    assert.ok(await phone.isEnabled() && !await route("temperature_ok","notify_phones").isChecked());
    await page.locator("#save").click();
    await page.locator("#save").waitFor();
    assert.equal(state.ha.options.alice_voice,false);
    assert.equal(state.ha.options.notify_phones,true);
    assert.deepEqual(state.ha.options.notify_targets,["mobile_app_test"]);
    assert.equal(state.ha.options.alice_speaker,"media_player.test");
    assert.equal(state.ha.options.alice_from,"09:30:00");
    assert.deepEqual(state.ha.options.alice_voice_muted,["temperature_fault"]);
    assert.deepEqual(state.ha.options.notify_phones_muted,["temperature_ok"]);
    assert.ok(await alice.isDisabled() && !await alice.isChecked());
    await mute("alice_voice");
    assert.ok(await alice.isEnabled() && !await alice.isChecked());
    for (const width of [320,390,1100]){
      await page.setViewportSize({width,height:840});
      const fits=await page.locator(".notify-channels").evaluate(el=>el.scrollWidth<=el.clientWidth+1);
      assert.ok(fits,"Channel settings overflow at "+width);
    }
    if(process.env.SHOTS){
      await page.setViewportSize({width:390,height:844});
      await page.locator(".notify-channels").screenshot({path:path.join(process.env.SHOTS,"channels.png")});
    }
    await page.evaluate(()=>{
      draft.options.notify_targets=["notify.mobile_app_test","mobile_app_offline"];
      render();
    });
    const available=page.locator('[data-pick="notify_targets"][value="mobile_app_test"]');
    assert.ok(await available.isChecked());
    assert.ok(await page.getByText("mobile_app_offline (недоступен)").isVisible());
    await available.locator("..").click();
    assert.deepEqual(await page.evaluate(()=>draft.options.notify_targets),["mobile_app_offline"]);
    await page.evaluate(()=>{S.ha.info.version="0.13.35";render();});
    assert.equal(await master("notify_phones").count(),0);
    assert.ok(await page.locator(".notify-channels").getByText(/обновите компонент/).isVisible());
    assert.deepEqual(errors,[]);
    console.log("Notification routes, previous versions, save/reload and mobile layouts passed");
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
