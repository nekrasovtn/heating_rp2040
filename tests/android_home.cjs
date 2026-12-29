// Android WebView simulation. No HA server or notifications.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const path = require("node:path");

(async () => {
  const script = execFileSync("python3", ["-c",
    "import server,sys;sys.stdout.buffer.write(server.dom_bundle(embedded=True,linked=True))"],
    { cwd: path.join(__dirname, "../boilernaya/app"), encoding: "utf8" });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ hasTouch: true, viewport: { width: 384, height: 812 },
      userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) Home Assistant/2026" });
    page.setDefaultTimeout(4000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    const app = path.join(__dirname, "../boilernaya/app/static");
    const writes = [];
    await page.route("http://mock.test/**", route => {
      const req = route.request(), url = new URL(req.url());
      if (req.method() !== "GET") writes.push(url.pathname);
      if (url.pathname === "/") return route.fulfill({contentType:"text/html", body:"<html></html>"});
      if (url.pathname === "/api/hassio_ingress/mock/") {
        assert.match(url.search, /^\?view=(updates|service)&scheme=dark$/);
        return route.fulfill({path:path.join(app, "index.html"),contentType:"text/html; charset=utf-8"});
      }
      if (url.pathname.endsWith("/static/appearance.js")) return route.fulfill({path:path.join(app,"appearance.js")});
      if (url.pathname.endsWith("/static/hydraulics.js")) return route.fulfill({path:path.join(app,"hydraulics.js")});
      if (url.pathname.endsWith("/static/screens.js")) return route.fulfill({path:path.join(app,"screens.js")});
      const data = url.pathname.endsWith("/api/state") ? {
        app:{version:"0.29.48",channel:"developer",running_beta:true,beta_version:"0.29.49",
          channels:{developer:{app:"0.29.49",integration:"0.13.27"}}}, files:{installed:"0.13.27"}, settings:{},
        ha:{entry:{state:"loaded"},maps:{H:{heat:"sensor.heat"},V:{vent:"sensor.vent"},W:{water:"sensor.water"}},
          groups:{vent:[{title:"Вентилятор",items:[{entity_id:"number.flow",label:"Расход воздуха"}]}]},
          states:{"number.flow":{state:"150",attr:{min:0,max:300,step:10,unit_of_measurement:"м³/ч"}},"update.heating":{attr:{title:"Контроллер RP2040",installed_version:"7.3.9",latest_version:"7.4"}}},
          devices:{},updates:["update.heating"]},plan:{}
      } : {};
      return route.fulfill({json:{ok:true,data}});
    });
    await page.goto("http://mock.test/");
    await page.setContent("<style>body{margin:0}</style><boilernaya-home></boilernaya-home>");
    await page.evaluate(() => {
      window.messages = [];
      window.externalAppV2 = { postMessage: data => messages.push(JSON.parse(data)) };
    });
    await page.addScriptTag({ type: "module", content: script });
    await page.evaluate(async () => {
      await customElements.whenDefined("boilernaya-home");
      const card = document.querySelector("boilernaya-home");
      card.setConfig({ type: "custom:boilernaya-home", dashboard: "boilernaya-home" });
      window.requests = [];
      window.calls = [];
      window.sent = [];
      card.hass = {
        auth:{external:{
          config:{hasEntityAddTo:true},
          sendMessage:async msg=>{
            sent.push(msg);
            return {actions:[{enabled:true,mdi_icon:"mdi:shape",app_payload:"opaque"}]};
          },
          fireMessage:msg=>sent.push(msg)
        }},
        user: { is_admin: true, name: "Дом" }, states: {}, themes: { darkMode: true },
        callService: async (...args) => calls.push(args),
        callWS: async msg => {
          if (msg.type === "supervisor/api") return {addons:[{slug:"local_boilernaya",state:"started"}]};
          if (msg.type === "supervisor/ingress/info") return {slug:msg.slug,ingress_url:"/api/hassio_ingress/mock/"};
          if (msg.type === "supervisor/ingress/session") return {session:"test"};
          if (msg.type === "get_services") return { notify: { mobile_app_pixel_8: {}, notify: {} },
            script: window.saved ? { boilernaya_dom_android_pixel_8: {} } : {} };
          if (msg.type === "frontend/get_system_data") return { value: {} };
          return [];
        },
        fetchWithAuth: async (url, init) => {
          requests.push([url, init.method || "GET"]);
          if (init.method === "POST") {
            window.saved = JSON.parse(init.body);
            const id = "script.boilernaya_dom_android_pixel_8";
            card.h.states[id]={entity_id:id,state:"off",attributes:{}};
            return Response.json({ result: "ok" });
          }
          return window.saved ? Response.json(saved) : new Response(null, {status:404});
        }
      };
    });
    const ui = action => page.locator('[data-ui="' + action + '"]').first().tap();
    const choose = async () => {
      await ui("install");
      const select = page.locator("select[data-phone]");
      await select.waitFor();
      assert.equal(await select.locator("option").count(), 2);
      assert.equal(await select.inputValue(),"mobile_app_pixel_8");
      await select.selectOption("");
      assert.ok(await page.locator("[data-ui=prepare-widget]").isDisabled());
      await select.selectOption("mobile_app_pixel_8");
    };
    await page.locator("[data-page=settings]").tap();
    assert.equal(await page.locator(".settings a").count(), 0);
    await choose();
    assert.deepEqual(await page.evaluate(() => requests), []);
    const shot = async name => {
      if (!process.env.SHOTS) return;
      await page.waitForTimeout(360);
      await page.screenshot({path:path.join(process.env.SHOTS, name+".png")});
    };
    await shot("widget");
    await ui("prepare-widget");
    const field = page.locator("[data-widget-setup] input");
    assert.equal(await field.inputValue(), "script.boilernaya_dom_android_pixel_8");
    await shot("widget-ready");
    const url = "/api/config/script/config/boilernaya_dom_android_pixel_8";
    assert.deepEqual(await page.evaluate(() => requests), [[url,"GET"],[url,"POST"]]);
    assert.deepEqual(await page.evaluate(() => saved.sequence), [{ action: "notify.mobile_app_pixel_8",
      data: { message:"command_webview",data:{command:"/boilernaya-home/overview",ttl:0,priority:"high"} } }]);
    const entity_id = "script.boilernaya_dom_android_pixel_8";
    assert.deepEqual(await page.evaluate(()=>sent),[
      {type:"entity/add_to/get_actions",payload:{entity_id}},
      {type:"entity/add_to",payload:{entity_id,app_payload:"opaque"}}
    ]);
    await page.locator("dialog .shortcut > details summary").tap();
    assert.equal(await page.locator(".shortcut > details input").inputValue(), "/boilernaya-home/overview");
    await ui("companion-settings");
    assert.deepEqual(await page.evaluate(() => messages), [{type:"externalBus",payload:{type:"config_screen/show"}}]);
    for (const conflict of [false,true]) {
      await ui("close");
      await page.locator("dialog").waitFor({state:"hidden"});
      await page.evaluate(()=>{ document.querySelector("boilernaya-home").h.auth.external.config.hasEntityAddTo=false; });
      if (conflict) await page.evaluate(() => { saved.sequence[0].action = "notify.other"; });
      await choose();
      await ui("prepare-widget");
      if (conflict) await page.getByText(/Имя занято/).waitFor();
      else await field.waitFor();
    }
    assert.equal(await page.evaluate(() => requests.filter(([,m]) => m === "POST").length), 1);
    assert.deepEqual(await page.evaluate(() => calls), []);
    await ui("close");
    await page.locator("dialog").waitFor({state:"hidden"});
    await shot("more");
    await ui("service");
    const service=page.frameLocator("iframe[data-updates]");
    const tile=page.locator(".desk-grid button").filter({hasText:"Вентиляция"});
    await tile.waitFor();
    assert.equal(await page.locator(".desk-grid i .icon").count(),0);
    await shot("service");
    assert.ok(await page.locator(".desk-grid").evaluate(el=>el.clientWidth>=innerWidth-44));
    await tile.tap();
    await page.locator(".service-desk input").fill("расход");
    await page.locator(".desk-list button").filter({hasText:"Вентилятор"}).tap();
    await shot("vent");
    const flow=service.locator("[data-set2='number.flow']");
    await flow.fill("160");
    await Promise.all([page.waitForResponse(r=>r.url().endsWith("/api/set") && r.request().postDataJSON().value===160),flow.blur()]);
    assert.deepEqual(writes.splice(0),["/api/hassio_ingress/mock/api/set"]);
    await ui("close");
    await page.locator("[data-all]").tap();
    await service.locator("#sec [data-vent-source]").first().waitFor();
    await ui("close");
    await page.locator(".desk-list").waitFor();
    await ui("close");
    await tile.waitFor();
    await ui("close");
    await page.locator("dialog").waitFor({state:"hidden"});
    await ui("updates");
    const updates=page.frameLocator("iframe[data-updates]");
    await updates.locator("#chk").waitFor();
    assert.equal(await updates.locator(".tabs").isVisible(),false);
    assert.ok(await updates.locator('[data-chan="developer"] input').isChecked());
    assert.deepEqual(writes,[]);
    await updates.locator('[data-component="ha"]').waitFor();
    await updates.locator(".update-picture svg").first().waitFor();
    assert.equal(await updates.locator(".update-glyph").count(),0);
    await shot("updates");
    await updates.locator("[data-jump]").tap();
    assert.ok(await updates.locator(".channel-options").evaluate(e=>e.getBoundingClientRect().top<innerHeight));
    await ui("close");
    const ios = await browser.newPage({hasTouch:true,viewport:{width:375,height:812},
      userAgent:"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Home Assistant/2026"});
    ios.setDefaultTimeout(4000);
    await ios.setContent("<boilernaya-home></boilernaya-home>");
    await ios.addScriptTag({type:"module",content:script});
    await ios.evaluate(async ()=>{
      await customElements.whenDefined("boilernaya-home");
      const card=document.querySelector("boilernaya-home");
      card.setConfig({type:"custom:boilernaya-home",dashboard:"boilernaya-home"});
      card.hass={states:{},user:{is_admin:false},callWS:async msg=>{
        if(msg.type==="frontend/set_user_data")window.profile=msg.value;
        return {value:{}};
      }};
    });
    await ios.locator("[data-page=settings]").tap();
    assert.equal(await ios.locator("[data-ui=updates],[data-ui=service]").count(),0);
    await ios.locator("[data-ui=install]").tap();
    assert.equal(await ios.locator("dialog input").inputValue(),"homeassistant://navigate/boilernaya-home/overview");
    await ios.locator("dialog [data-ui=default]").tap();
    await ios.waitForFunction(()=>window.profile?.default_panel==="boilernaya-home");
    assert.deepEqual(errors, []);
    console.log("Android widget, iOS home panel and component updates OK");
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
