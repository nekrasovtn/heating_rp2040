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
    assert.deepEqual(await page.evaluate(() => calls.find(m => m.type === "frontend/set_user_data").value),
      { existing: true, default_panel: "boilernaya-home" });
    await ui("edit");
    await page.locator('[data-widget="vacuum.robot"] [data-ui=widget]').click();
    await page.locator("[data-prop=mode]").selectOption("compact");
    await ui("close");
    await ui("add");
    await page.locator("[data-find]").fill("лампа");
    await ui("choose");
    await ui("pair");
    await page.locator("[data-find]").fill("робот");
    await ui("choose");
    await ui("close");
    await ui("save");
    const layout = await page.evaluate(() => dashboard.views[0].cards[0].layout);
    assert.equal(layout.widgets.find(w => w.id === "vacuum.robot").mode, "compact");
    assert.equal(layout.widgets.at(-1).entities.length, 2);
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
        if (message.type === "frontend/get_user_data") return { value: {} };
        if (message.type === "frontend/set_user_data") { window.profile = message.value; return; }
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
    assert.ok(await page.locator("[data-service=start]").isDisabled());
    await page.evaluate(() => dom.setOnline(true));
    const more = () => page.locator("[data-page=settings]").tap();
    const tapSetting = name => page.locator(`.settings [data-ui="${name}"]`).tap();
    await more();
    for (const width of [320, 384, 430]) {
      await page.setViewportSize({ width, height: 812 });
      const buttons = await page.locator(".settings button").evaluateAll(nodes =>
        nodes.map(el => {
          const { top, bottom, height, width } = el.getBoundingClientRect();
          const parent = el.parentElement;
          const style = getComputedStyle(parent);
          const content = parent.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
          return { top, bottom, height, width, content, fits: el.scrollWidth <= el.clientWidth };
        }));
      assert.equal(buttons.length, 5);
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
    await tapSetting("edit");
    await ui("cancel");
    await more();
    await tapSetting("appearance");
    await page.locator("dialog [data-home=theme]").waitFor();
    await ui("close");
    await ui("cancel");
    await page.locator("[data-page=rooms]").click();
    await page.locator(".room-card").first().click();
    await ui("edit");
    await ui("look");
    await page.locator("[data-home=theme]").selectOption("night");
    await ui("close");
    await ui("save");
    await page.waitForFunction(() => window.data.layout?.theme === "night");
    assert.deepEqual(await page.evaluate(() => window.data.systems), []);
    assert.deepEqual(await page.evaluate(() => window.unexpected), []);
    // Upgrade an existing layout, then switch from two valves to a single salt valve.
    await page.evaluate(() => {
      const maps = {
        H: { "sensor/K8 Дом: средняя температура": "sensor.temp", "climate/Z1 Гостиная": "climate.living" },
        V: { "sensor/V12 Расход вытяжки": "sensor.flow", "select/V02 Режим": "select.vent" },
        W: { "sensor/Oxidizer resource": "sensor.ox", "sensor/Softener resource": "sensor.soft",
          "button/Salt filled":"button.filled", "select/Water scheme": "select.scheme", "binary_sensor/Valve link": "binary_sensor.link" },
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
    await page.evaluate(() => {
      dom.model = { ...dom.h, states: { ...dom.h.states,
        "select.scheme": { state:"Один клапан с солью", attributes:{} },
        "binary_sensor.link": { state:"off", attributes:{} } } };
    });
    await page.locator("[data-plant=ox]").waitFor({state:"detached"});
    assert.match(await page.locator("[data-plant=soft]").innerText(), /78/);
    assert.match(await page.locator("[data-plant=soft]").innerText(), /Нет связи/);
    await page.locator("[data-section=brine]").tap();
    assert.ok(await page.locator("dialog [data-water=filled]").isDisabled());
    assert.deepEqual(errors, []);
    console.log("Home dashboard checks passed");
  } finally {
    await browser.close();
  }
})();
