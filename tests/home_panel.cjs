// Run with Node and Playwright installed: node tests/home_panel.cjs
// No live HA or hardware. Deliberately leave optional WebSocket requests pending.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const path = require("node:path");

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ hasTouch: true, viewport: { width: 375, height: 812 } });
    page.setDefaultTimeout(4000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    const app = path.join(__dirname, "../boilernaya/app");
    const script = execFileSync("python3", ["-c",
      "import server,sys;sys.stdout.buffer.write(server.dom_bundle(embedded=True))"],
      { cwd: app, encoding: "utf8" });
    await page.setContent("<boilernaya-home></boilernaya-home>");
    await page.addScriptTag({ type: "module", content: script });
    await page.evaluate(async () => {
      await customElements.whenDefined("boilernaya-home");
      const card = window.card = document.querySelector("boilernaya-home");
      const settings = { type: "custom:boilernaya-home", dashboard: "boilernaya-home" };
      window.dashboard = { views: [{ cards: [settings] }] };
      window.calls = [];
      const states = {
        "light.lamp": { state: "on", attributes: { friendly_name: "Лампа", brightness: 112 } },
        "vacuum.robot": { state: "docked", attributes: { friendly_name: "Робот", supported_features: 8208 } },
        "sensor.temp": { state: "22.31", attributes: { device_class: "temperature", unit_of_measurement: "°C" } },
      };
      card.setConfig(settings);
      card.hass = window.ha = {
        states, user: { is_admin: true },
        callService: async (...args) => window.calls.push(args),
        callWS: async msg => {
          window.calls.push(msg);
          switch (msg.type) {
            case "lovelace/config": return structuredClone(window.dashboard);
            case "lovelace/config/save": window.dashboard = msg.config; return;
            case "frontend/get_user_data": return { value: { existing: true } };
            case "frontend/set_user_data": return;
            case "history/history_during_period":
              return { "sensor.temp": [{ lu: Date.now() / 1000 - 3600, s: "21" }] };
            default: return new Promise(() => {});
          }
        },
      };
    });
    const ui = action => page.locator(`[data-ui="${action}"]`).first().click();
    await page.locator(".chart").waitFor();
    await page.locator("[data-service=start]").click();
    assert.deepEqual(await page.evaluate(() => calls.find(Array.isArray)),
      ["vacuum", "start", { entity_id: "vacuum.robot" }]);
    await ui("menu");
    await ui("default");
    assert.deepEqual(await page.evaluate(() => calls.find(m => m.type === "frontend/set_user_data" && m.value?.default_panel).value),
      { existing: true, default_panel: "boilernaya-home" });
    await ui("edit");
    await page.locator('[data-widget="vacuum.robot"] [data-ui=widget]').click();
    await page.locator("[data-prop=mode]").selectOption("compact");
    await ui("close");
    await ui("add");
    await page.locator("[data-find]").fill("лампа");
    await page.locator('.results [data-ui="choose"][data-entity="light.lamp"]').click();
    await ui("pair");
    await page.locator("[data-find]").fill("робот");
    await page.locator('.results [data-ui="choose"][data-entity="vacuum.robot"]').click();
    await ui("close");
    await ui("save");
    const layout = await page.evaluate(() => dashboard.views[0].cards[0].layout);
    assert.equal(layout.widgets.find(w => w.id === "vacuum.robot").mode, "compact");
    assert.equal(layout.widgets.at(-1).entities.length, 2);
    assert.deepEqual(layout.widgets.at(-1).entities.map(e=>e.id), ["light.lamp","vacuum.robot"]);
    await page.evaluate(() => {
      card.hass = { ...ha, user: { is_admin: false } };
      card.setConfig(dashboard.views[0].cards[0]);
    });
    await page.locator("[data-ui=edit]").waitFor({ state: "detached" });
    assert.equal(await page.locator("article").count(), 4);
    // The phone shell has no Lovelace card or HA device dialog.
    await page.evaluate(() => {
      card.remove();
      window.dom = document.body.appendChild(document.createElement("dom-application"));
      dom.configure({ standalone: true, dashboard: "boilernaya-home" });
      window.data = { systems: [] };
      window.unexpected = [];
      dom.model = { ...ha, logout: () => { window.logoutCalled = true; }, callWS: async message => {
        if (message.type === "get_panels") return { "boilernaya-home": {} };
        if (message.type === "frontend/get_user_data") return { value: message.key==="boilernaya_dom_profile"?window.personal:{} };
        if (message.type === "frontend/set_user_data") { if(message.key==="boilernaya_dom_profile")window.personal=message.value;else window.profile = message.value; return; }
        if (message.type === "frontend/get_system_data") return { value: data };
        if (message.type === "frontend/set_system_data") { window.data = message.value; return; }
        if (message.type.startsWith("lovelace/")) window.unexpected.push(message.type);
        return new Promise(() => {});
      }};
    });
    await page.locator('[data-widget="vacuum.robot"] .visual').click();
    await page.locator("dialog [data-service=start]").waitFor();
    await ui("close");
    await page.locator("dialog").waitFor({ state: "hidden" });
    await page.evaluate(() => dom.setOnline(false));
    assert.ok(await page.locator("article [data-service=start]").isDisabled());
    await page.evaluate(() => dom.setOnline(true));
    const more = () => page.locator("[data-page=settings]").tap();
    const tapSetting = name => page.locator(`.more-page [data-ui="${name}"]`).tap();
    await more();
    for (const width of [320, 384, 430]) {
      await page.setViewportSize({ width, height: 812 });
      const buttons = await page.locator(".more-page button").evaluateAll(nodes =>
        nodes.map(el => {
          const { top, bottom, height, width } = el.getBoundingClientRect();
          const parent = el.parentElement;
          const style = getComputedStyle(parent);
          const content = parent.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
          return { top, bottom, height, width, content, fits: el.scrollWidth <= el.clientWidth };
        }));
      assert.equal(buttons.length, 6);
      buttons.forEach((b, i) => {
        assert.ok(b.fits && b.height >= 48 && Math.abs(b.width - b.content) < 1, JSON.stringify(b));
        if (i) assert.ok(b.top >= buttons[i - 1].bottom);
      });
    }
    await page.setViewportSize({ width: 375, height: 812 });
    await tapSetting("install");
    await page.getByRole("dialog").getByText("На главный экран", { exact: true }).waitFor();
    await ui("close");
    await page.locator("dialog").waitFor({ state: "hidden" });
    await page.evaluate(() => { dom.installPrompt = { prompt() { window.promptCalled = true; } }; });
    await tapSetting("install");
    assert.ok(await page.evaluate(() => window.promptCalled));
    await tapSetting("logout");
    assert.ok(await page.evaluate(() => window.logoutCalled));
    await tapSetting("default");
    await page.waitForFunction(() => window.profile?.default_panel === "boilernaya-home");
    await page.locator("[data-page=home]").tap();
    await ui("edit");
    await ui("cancel");
    await more();
    await tapSetting("appearance");
    await page.locator("dialog [data-skin=folio]").waitFor();
    await ui("close");
    await page.locator("dialog").waitFor({state:"hidden"});
    assert.deepEqual(await page.evaluate(()=>[dom.view,!!dom.draft]),["settings",false]);
    await page.locator("[data-page=home]").tap();
    await ui("menu");
    await page.locator("dialog [data-ui=rooms]").click();
    await page.locator(".room-card").first().click();
    const room=await page.evaluate(()=>dom.room);
    await ui("edit");
    assert.deepEqual(await page.evaluate(()=>[dom.view,dom.room]),["rooms",room]);
    await page.locator('[data-widget="light.lamp"] [data-ui=widget]').click();
    await page.locator('[data-prop="y"]').fill("6");
    await page.locator('[data-prop="y"]').blur();
    await ui("close");
    await ui("look");
    await page.locator("[data-skin=night]").tap();
    await ui("close");
    await ui("save");
    await page.waitForFunction(() => window.personal.layout?.theme === "night");
    assert.deepEqual(await page.evaluate(() => window.data), {systems:[]});
    const lamp=await page.evaluate(()=>window.personal.layout.widgets.find(w=>w.id==="light.lamp"));
    assert.equal(lamp.grid,undefined);
    assert.equal(Object.values(lamp.roomGrid)[0].y,5);
    assert.equal(await page.evaluate(()=>dom.placed.get("light.lamp").y),5);
    await page.locator("[data-page=home]").click();
    assert.notEqual(await page.evaluate(()=>dom.placed.get("light.lamp").y),5);
    assert.deepEqual(await page.evaluate(() => window.unexpected), []);
    // Upgrade an existing layout, then switch from two valves to a single salt valve.
    await page.evaluate(() => {
      const maps = {
        H: { "sensor/K8 Дом: средняя температура": "sensor.temp", "climate/Z1 Гостиная": "climate.living" },
        V: { "sensor/V12 Расход вытяжки": "sensor.flow", "select/V02 Режим": "select.vent" },
        W: { "sensor/Oxidizer resource": "sensor.ox", "sensor/Softener resource": "sensor.soft",
          "binary_sensor/Regenerating":"binary_sensor.reg","button/Salt filled":"button.filled", "select/Water scheme": "select.scheme", "binary_sensor/Valve link": "binary_sensor.link" },
      };
      dom.h.callWS = async () => ({ maps, zones:[{ code:"Z1", base:"Гостиная", name:"Зал" }] });
      const states = { ...ha.states };
      for (const [id, state] of Object.entries({ "sensor.flow":"120", "sensor.ox":"78", "sensor.soft":"64",
        "select.scheme":"Два клапана", "binary_sensor.link":"on" })) states[id] = {state, attributes:{}};
      states["climate.living"] = { state:"heat", attributes:{ current_temperature:21, temperature:22,
        max_temp:22, target_temp_step:0.5, supported_features:1 } };
      states["select.vent"] = { state:"По времени", attributes:{ options:["По времени","Выключено"] } };
      states["button.filled"] = { entity_id:"button.filled", state:"unknown", attributes:{} };
      dom.model = { ...dom.h, states };
      dom.enrich();
    });
    await page.locator("[data-plant=soft]").waitFor();
    assert.equal(await page.locator("[data-plant]").count(), 4);
    const lastCommand = () => page.evaluate(() => calls.filter(Array.isArray).at(-1));
    assert.ok(await page.locator(".zone-control [data-service]").last().isDisabled());
    await page.locator(".zone-control [data-service]").first().tap();
    assert.deepEqual(await lastCommand(), ["climate","set_temperature",{ entity_id:"climate.living", temperature:21.5 }]);
    await page.locator('[data-quick="select.vent"]').tap();
    await page.locator(".vent-modes button").last().tap();
    assert.deepEqual(await lastCommand(), ["select","select_option",{ entity_id:"select.vent", option:"Выключено" }]);
    await ui("close");
    await page.locator("[data-section=brine]").tap();
    await page.locator("dialog [data-water=filled]").tap();
    assert.equal((await lastCommand())[0], "select");
    await page.locator("dialog .primary[data-water=filled]").tap();
    assert.deepEqual(await lastCommand(), ["button","press",{entity_id:"button.filled"}]);
    await page.locator("[data-plant=soft]").tap();
    assert.match(await page.locator(".plant-details").innerText(), /64 %/);
    await ui("close");
    await page.locator("dialog").waitFor({ state: "hidden" });
    await page.evaluate(()=>{
      dom.model={...dom.h, states:{...dom.h.states,
        "binary_sensor.reg":{state:"on",attributes:{}},
        "sensor.soft":{state:"12",attributes:{unit_of_measurement:"%"}},
        "sensor.boilernaya_panel_notices":{state:"1",attributes:{feed:"Завершена проверка вентиляции"}}}};
    });
    await page.locator(".notice-strip").tap();
    const inbox=page.locator("dialog .inbox");
    assert.match(await inbox.innerText(),/Ресурс фильтра · 12%/);
    assert.match(await inbox.innerText(),/Идёт промывка/);
    assert.match(await inbox.innerText(),/Завершена проверка вентиляции/);
    if(process.env.SHOTS){
      await page.waitForTimeout(380);
      await page.screenshot({path:path.join(process.env.SHOTS,"alerts.png")});
    }
    await ui("close");
    await page.locator(".notice-strip").waitFor({state:"detached"});
    await page.evaluate(() => {
      dom.model = { ...dom.h, states: { ...dom.h.states,
        "binary_sensor.reg": {state:"off", attributes:{}},
        "select.scheme": { state:"Один клапан с солью", attributes:{} },
        "binary_sensor.link": { state:"off", attributes:{} } } };
    });
    await page.locator("[data-plant=ox]").waitFor({state:"detached"});
    assert.match(await page.locator("[data-plant=soft]").innerText(), /78/);
    assert.match(await page.locator("[data-plant=soft]").innerText(), /Нет связи/);
    await page.locator("[data-section=brine]").tap();
    assert.ok(await page.locator("dialog [data-water=filled]").isDisabled());
    await ui("close");
    await page.locator("dialog").waitFor({state:"hidden"});
    await page.evaluate(()=>{
      dom.plantConfig=null;
      dom.saved=null;
      dom.defaults=null;
      dom.h.callWS=async()=>({});
      const purifier={"fan.air":"on","sensor.air_pm2_5":"12","sensor.filter_life_remaining":"75","sensor.air_humidity":"43","sensor.air_aqi":"38"};
      const entities=Object.fromEntries(Object.keys(purifier).map(id=>[id,{device_id:"air",entity_category:id.startsWith("sensor")?"diagnostic":null}]));
      entities["sensor.other_humidity"]={device_id:"other",entity_category:"diagnostic"};
      const states=Object.fromEntries(Object.entries(purifier).map(([id,state])=>[id,{state,attributes:{}}]));
      states["fan.air"].attributes={friendly_name:"Очиститель",supported_features:9,preset_modes:["auto","sleep"],preset_mode:"auto",percentage:60};
      states["sensor.filter_life_remaining"].attributes.unit_of_measurement="%";
      states["sensor.other_humidity"]={state:"89",attributes:{device_class:"humidity"}};
      states["light.lamp"]={state:"on",attributes:{friendly_name:"Торшер",brightness:150,supported_color_modes:["hs","color_temp"],hs_color:[18,80],rgb_color:[255,120,40]}};
      states["vacuum.robot"]={state:"docked",attributes:{friendly_name:"Робот-пылесос",supported_features:8240,battery_level:86,cleaned_area:52,clean_time:46,fan_speed_list:["静音","标准","超强"],fan_speed:"标准"}};
      states["media_player.mini"]={state:"paused",attributes:{friendly_name:"Станция Мини",media_title:"Звуки леса",supported_features:16447,volume_level:.42}};
      states["climate.room"]={state:"heat",attributes:{friendly_name:"Гостиная",current_temperature:21.8,temperature:22,min_temp:5,max_temp:32,supported_features:1}};
      entities["vacuum.robot"]=entities["button.remote_forward"]={device_id:"robot"};
      for(const key of ["forward","backward","stop","turn_left","turn_right"]){
        const id="button.remote_"+key;
        entities[id]={device_id:"robot"};
        states[id]={state:"unknown",entity_id:id,attributes:{}};
      }
      dom.model={...dom.h,states,entities,devices:{air:{manufacturer:"Xiaomi",model:"Air Purifier 4"}}};
    });
    const shot=async name=>{
      if(!process.env.SHOTS)return;
      await page.waitForTimeout(420);
      await page.screenshot({path:path.join(process.env.SHOTS,name+".png")});
    };
    const close=async()=>{await ui("close");await page.locator("dialog").waitFor({state:"hidden"});};
    await page.locator('[data-widget="fan.air"]').waitFor();
    assert.match(await page.locator(".facts").innerText(),/75%/);
    await page.evaluate(()=>{window.scrollTo(0,0);dom.note("");document.body.style.margin=0;});
    await shot("home");
    await page.locator('[data-widget="fan.air"] .visual').tap();
    const readings=page.locator("dialog .measurements");
    assert.match(await readings.innerText(),/PM2.5/);
    assert.match(await readings.innerText(),/43/);
    assert.doesNotMatch(await readings.innerText(),/89/);
    assert.equal(await page.locator("[data-field=percentage]").count(),0);
    await shot("air");
    await page.evaluate(()=>{dom.model={...dom.h, states:{...dom.h.states,"sensor.filter_life_remaining":{state:"71",attributes:{unit_of_measurement:"%"}}}};});
    await readings.getByText(/71/).waitFor();
    await readings.locator('[data-reading="sensor.air_pm2_5"]').tap();
    await page.locator(".periods").waitFor();
    await ui("close");
    await readings.waitFor();
    await close();
    await page.locator('[data-widget="light.lamp"] .visual').tap();
    await shot("lamp");
    await page.locator("dialog .swatches button").first().tap();
    assert.deepEqual(await lastCommand(),["light","turn_on",{entity_id:"light.lamp",hs_color:[9,85]}]);
    await page.locator("dialog [data-field=hue]").fill("132");
    assert.deepEqual(await lastCommand(),["light","turn_on",{entity_id:"light.lamp",hs_color:[132,80]}]);
    await page.locator("dialog [data-field=color_temp_kelvin]").fill("3500");
    assert.deepEqual(await lastCommand(),["light","turn_on",{entity_id:"light.lamp",color_temp_kelvin:3500}]);
    await close();
    await page.locator('[data-widget="vacuum.robot"] .visual').tap();
    await shot("robot");
    assert.equal(await page.locator("dialog .remote-pad button").count(),5);
    assert.ok(await page.locator("dialog .visual").evaluate(el=>el.getBoundingClientRect().bottom<=el.closest(".device").querySelector(".actions").getBoundingClientRect().top));
    assert.equal(await page.locator('dialog [data-service=press][data-entity="button.remote_forward"]').count(),1);
    await page.locator('dialog [data-service=set_fan_speed]').filter({hasText:"Турбо"}).tap();
    assert.deepEqual(await lastCommand(),["vacuum","set_fan_speed",{entity_id:"vacuum.robot",fan_speed:"超强"}]);
    await close();
    assert.equal(await page.locator('article [data-service=media_play]').count(),1);
    await page.locator('[data-widget="media_player.mini"] .visual').tap();
    await shot("media");
    await close();
    await page.evaluate(()=>{window.scrollTo(0,0);dom.houseReady=true;});
    await ui("edit");
    const grip=page.locator('[data-widget="light.lamp"] [data-handle=move]');
    await grip.scrollIntoViewIfNeeded();
    const before=await page.evaluate(()=>Object.fromEntries(dom.placed));
    const box=await grip.boundingBox();
    await page.mouse.move(box.x+10,box.y+10);
    await page.mouse.down();
    await page.mouse.move(box.x+10+(before["light.lamp"].x?-185:185),box.y+10,{steps:10});
    await page.mouse.up();
    const after=await page.evaluate(()=>Object.fromEntries(dom.placed));
    assert.notEqual(after["light.lamp"].x,before["light.lamp"].x);
    for(const id of Object.keys(before)){
      assert.equal(after[id].width,before[id].width);
      assert.equal(after[id].height,before[id].height);
    }
    await ui("look");
    await shot("appearance");
    for(const theme of ["wave","console","folio"]){
      await page.locator("[data-skin="+theme+"]").tap();
      await close();
      await ui("cancel");
      await page.evaluate(theme=>{dom.saved={...dom.getLayout(),theme};dom.render();window.scrollTo(0,0);},theme);
      await shot(theme);
      await ui("edit");
      await ui("look");
    }
    assert.deepEqual(errors, []);
    console.log("Home dashboard checks passed");
  } finally {
    await browser.close();
  }
})();
