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
      card.hass = {
        user: { is_admin: true, name: "Дом" }, states: {}, themes: { darkMode: true },
        callService: async (...args) => calls.push(args),
        callWS: async msg => {
          if (msg.type === "get_services") return { notify: { mobile_app_pixel_8: {}, notify: {} },
            script: window.saved ? { boilernaya_dom_android_pixel_8: {} } : {} };
          if (msg.type === "frontend/get_system_data") return { value: {} };
          return [];
        },
        fetchWithAuth: async (url, init) => {
          requests.push([url, init.method || "GET"]);
          if (init.method === "POST") {
            window.saved = JSON.parse(init.body);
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
    await page.locator("dialog summary").tap();
    assert.equal(await page.locator("details input").inputValue(), "/boilernaya-home/overview");
    await ui("companion-settings");
    assert.deepEqual(await page.evaluate(() => messages), [{type:"externalBus",payload:{type:"config_screen/show"}}]);
    for (const conflict of [false,true]) {
      await ui("close");
      await page.locator("dialog").waitFor({state:"hidden"});
      if (conflict) await page.evaluate(() => { saved.sequence[0].action = "notify.other"; });
      await choose();
      await ui("prepare-widget");
      if (conflict) await page.getByText(/Имя занято/).waitFor();
      else await field.waitFor();
    }
    assert.equal(await page.evaluate(() => requests.filter(([,m]) => m === "POST").length), 1);
    assert.deepEqual(await page.evaluate(() => calls), []);
    assert.deepEqual(errors, []);
    console.log("Android widget and Companion shortcut OK");
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
