// Load the shipped APK, its CSP, HA client and actual entity subscriptions.
// No network or credentials. The simulated HA includes two renamed vehicles.
const { chromium } = require("playwright");
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
const path = require("node:path");
const apk = process.argv[2] || path.join(__dirname, "../build/unsigned.apk");
const get = (name) => execFileSync("unzip", ["-p", apk, "assets/" + name], { maxBuffer: 4 * 1024 * 1024 });
const origin = "http://192.168.9.9:8123";
const types = {
  html: "text/html; charset=utf-8",
  js: "text/javascript",
  svg: "image/svg+xml",
  woff2: "font/woff2",
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp"
};
const browserOptions = { executablePath: process.env.CHROMIUM_PATH };
async function run(browser, real, web) {
  const start = origin + (web?.entry || "/boilernaya-android/index.html");
  const host = web?.dashboard ? "boilernaya-home" : "dom-application";
  const page = await browser.newPage({
    userAgent: web ? undefined : "Mozilla/5.0 (Linux; Android 15; wv) BoilernayaAndroid/dev",
    hasTouch: true,
    isMobile: true,
    viewport: web?.dashboard ? { width: 1280, height: 800 } : { width: 390, height: 844 },
    colorScheme: "dark"
  });
  const errors = [],
    commands = [],
    reads = [],
    registry = {},
    states = {},
    keys = {};
  page.on("pageerror", (err) => {
    errors.push(err.message);
    console.error(err.stack);
  });
  page.on("console", (m) => {
    if (m.type() === "error") console.error(m.text().slice(0, 200));
  });
  page.setDefaultTimeout(4800);
  let profile = { layout: { widgets: [], hero: false, theme: "boilernaya" } },
    emit,
    stale = false,
    fail = false;
  for (const device_id of real ? ["one", "two"] : []) {
    function add(domain, key, state, attrs = {}) {
      const entity_id = domain + ".renamed_" + Object.keys(registry).length;
      registry[entity_id] = {
        entity_id,
        device_id,
        platform: "lixiang_auto",
        unique_id: "lixiang_auto_" + device_id + "_" + key
      };
      states[entity_id] = {
        s: String(state),
        a: { friendly_name: "Li Auto", ...attrs },
        lc: 1730000000,
        c: "test"
      };
      if (device_id === "one") keys[key] = entity_id;
    }
    for (const [key, value] of Object.entries({
      battery_level: device_id === "one" ? 71 : 12,
      fuel_level: 42,
      charge_status: "充电中",
      charge_power: 7.3,
      charge_voltage_ac: 229,
      charge_current_ac: 32,
      charge_remain_time: 56,
      inside_temp: 19,
      tire_fl: 240,
      tire_fr: 250,
      tire_rl: 260,
      tire_rr: 270
    }))
      add("sensor", key, value);
    add("number", "num_charge_limit", 80, { min: 80, max: 100, step: 1 });
    add("lock", "lock_central", "locked");
    add("binary_sensor", "charge_gun_ac", "on");
    add("binary_sensor", "charge_gun_dc", "off");
    if (web) add("fan", "fan_wheel_heat", "off", { percentage: 0 });
    else add("switch", "sw_wheel_heat", "off");
    add("climate", "climate_front", "auto", { min_temp: 16, max_temp: 30, temperature: 22 });
    for (const seat of ["fl", "fr", "sl", "sr", "tl", "tr"]) {
      add("fan", "fan_seat_" + seat + "_heat", "off", { percentage: 0 });
      if (!seat.startsWith("t")) add("fan", "fan_seat_" + seat + "_vent", "off", { percentage: 0 });
    }
  }
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    assert.equal(url.origin, origin);
    if (url.pathname === "/auth/authorize") {
      const cb = new URL(url.searchParams.get("redirect_uri"));
      cb.searchParams.set("state", url.searchParams.get("state"));
      cb.searchParams.set("code", "local");
      return route.fulfill({
        contentType: "text/html",
        body: "<script>location.replace(" + JSON.stringify(cb.href) + ")</script>"
      });
    }
    if (url.pathname === "/auth/token")
      return route.fulfill({ json: { access_token: "test-only", refresh_token: "mock", expires_in: 1800 } });
    if (url.pathname === "/.well-known/oauth-authorization-server")
      return route.fulfill({ json: { code_challenge_methods_supported: ["S256"] } });
    if (web) return web.serve(route, url);
    if (url.pathname.startsWith("/boilernaya-android/")) {
      const name = url.pathname.split("/").pop();
      return route.fulfill({ body: get(name), contentType: types[name.split(".").pop()] || "text/plain" });
    }
    return route.abort();
  });
  await page.routeWebSocket("**/api/websocket", (ws) => {
    const send = (obj) => ws.send(JSON.stringify(obj));
    ws.onMessage((data) => {
      const m = JSON.parse(data);
      if (m.type === "auth") return send({ type: "auth_ok", ha_version: "2026.12.0" });
      const result = (r) => send({ type: "result", id: m.id, success: true, result: r });
      if (m.type === "subscribe_entities") {
        result(null);
        emit = (entity, s, attrs = {}) => {
          const value = (states[entity] = {
            ...states[entity],
            s: String(s),
            a: { ...states[entity].a, ...attrs },
            lc: Date.now() / 1000
          });
          send({ id: m.id, type: "event", event: { c: { [entity]: { "+": value } } } });
        };
        return send({ id: m.id, type: "event", event: { a: states } });
      }
      if (m.type === "auth/current_user") return result({ id: "tester", name: "Дом", is_admin: true });
      if (m.type === "lovelace/config") {
        assert(web?.dashboard && !web.linked);
        const card = { type: "custom:boilernaya-home", dashboard: "boilernaya-home", layout: profile.layout };
        return result({ views: [{ cards: [card] }] });
      }
      if (m.type === "lovelace/config/save") {
        assert(web?.dashboard && !web.linked);
        profile.layout = m.config.views[0].cards[0].layout;
        return result(null);
      }
      if (m.type === "frontend/get_user_data")
        return result({ value: m.key.includes("dom_profile") ? profile : null });
      if (m.type === "frontend/set_user_data") {
        if (m.key.includes("dom_profile")) {
          assert(!web?.dashboard || web.linked);
          profile = m.value;
        }
        return result(null);
      }
      if (m.type === "config/entity_registry/list_for_display")
        return result({
          entities: Object.values(registry).map((e) => ({ ei: e.entity_id, pl: e.platform, di: e.device_id }))
        });
      if (m.type === "config/entity_registry/get_entries") return result(registry);
      if (m.type === "config/device_registry/list")
        return result(["one", "two"].map((id, i) => ({ id, name: "Автомобиль " + (i + 1), model: "L9" })));
      if (m.type === "history/history_during_period") {
        assert(m.entity_ids.every((id) => registry[id].device_id === "one"));
        return result(
          Object.fromEntries(
            m.entity_ids.map((id) => [
              id,
              Array.from({ length: 19 }, (_, i) => ({
                lu: Date.now() / 1000 - 5401 + 300 * i,
                s: String(id === keys.battery_level ? 53 + i : +states[id].s + Math.sin(i) * 0.45)
              }))
            ])
          )
        );
      }
      if (m.type === "call_service") {
        const a = m.service_data,
          id = a.entity_id;
        assert.equal(registry[id].device_id, "one");
        if (m.domain === "homeassistant") {
          assert.equal(m.service, "update_entity");
          assert([keys.lock_central, keys.climate_front].includes(id));
          reads.push(id);
          if (stale && id === keys.lock_central) emit(id, "unlocked");
          if (stale && id === keys.climate_front)
            return send({ id: m.id, type: "result", success: false, error: { code: "unauthorized", message: "test" } });
          return result({ context: {} });
        }
        commands.push(m);
        assert.equal(id.split(".")[0], m.domain);
        if (stale) return result({ context: {} });
        if (fail)
          return send({
            id: m.id,
            type: "result",
            success: false,
            error: { code: "failed", message: "test" }
          });
        const s = {
          lock: "locked",
          unlock: "unlocked",
          turn_on: "on",
          turn_off: "off",
          set_percentage: "on",
          set_temperature: states[id].s,
          set_hvac_mode: a.hvac_mode,
          set_value: a.value
        }[m.service];
        assert.notEqual(s, undefined);
        emit(
          id,
          s,
          a.temperature
            ? { temperature: a.temperature }
            : m.domain === "fan"
              ? { percentage: a.percentage || 0 }
              : {}
        );
        return result({ context: {} });
      }
      result(m.type === "boilernaya/ui" ? { ui: {} } : []);
    });
    send({ type: "auth_required", ha_version: "2026.12.0" });
  });
  const locate = (s) => page.locator(s).first();
  const tap = async (s) => {
    await locate(s).tap();
    await page.waitForTimeout(110);
  };
  const sheet = "dialog dom-li9 ",
    card = "[data-kind=li9] dom-li9 ";
  const press = (s) => tap(sheet + s);
  const shot = async (label) => {
    if (!process.env.SHOTS) return;
    await page.waitForTimeout(410);
    await page.screenshot({ path: path.join(process.env.SHOTS, (web?.prefix || "") + (real ? "ha-" : "demo-") + label + ".png") });
  };
  try {
    await page.goto(start, { waitUntil: "commit" });
    if (web && !web.dashboard) await tap("#enter");
    if (web) {
      await locate("[data-ui=edit]").waitFor();
      // Discovery can briefly render a real L9 before the saved layout arrives.
      if (!real) assert.equal(web.images.size, 0);
    }
    await tap("[data-ui=edit]");
    await tap("[data-ui=add]");
    await shot("catalog");
    if (web && !real) await locate("[data-find]").fill("ли 9");
    await tap("dialog [data-car=" + (real ? "one" : "demo") + "]:visible");
    for (const size of ["1x1", "1x2", "2x1", "2x2", "2x3", "2x4"]) {
      await locate("dialog [data-prop=carSize]").selectOption(size);
      await locate('dialog dom-li9[data-size="' + size + '"] article').waitFor();
    }
    await tap("dialog [data-ui=close]");
    await tap("[data-ui=save]");
    await locate(card + ".toCard").waitFor();
    assert.equal(profile.layout.widgets.find((w) => w.li9)?.li9, real ? "one" : "demo");
    await locate(card + ".toCard").scrollIntoViewIfNeeded();
    if (process.env.SHOTS) await page.waitForTimeout(2250);
    await shot("tile");
    const quickWheel = ".quickSeats .quickWheel:first-child";
    await tap(card + quickWheel);
    await locate(card + quickWheel + '[aria-pressed="true"].heating').waitFor();
    await shot("wheel");
    await tap(card + quickWheel);
    await locate(card + quickWheel + '[aria-pressed="false"]').waitFor();
    await tap(card + ".toCard");
    await shot("main");
    if (web?.dashboard) {
      await page.evaluate(() => document.fonts.ready);
      assert(await page.evaluate(() => [...document.fonts].some(f => f.family==="BoilernayaLi9" && f.status==="loaded")));
    }
    assert.equal(await locate(sheet + ".view0 .caption b").textContent(), real ? "71 %" : "68 %");
    if (real) {
      assert.deepEqual(reads, [keys.lock_central]);
      for (const [status, caption] of [
        ["电池保温", "Обогрев батареи"],
        ["电池加热", "Подогрев батареи"],
        ["电池保温中", "Обогрев батареи"],
        ["充电中", "Заряжается"]
      ]) {
        emit(keys.charge_status, status);
        await locate(sheet + '.charge h3:has-text("' + caption + '")').waitFor();
        await locate(card + '.readout:has-text("' + caption + '")').waitFor();
      }
      // External changes arrive through HA without a call_service response.
      emit(keys.lock_central, "unlocked");
      emit(keys.climate_front, "off");
      await locate(sheet + '.keyBtn[title="Машина открыта"]').waitFor();
      await locate(sheet + '.clim [aria-checked="false"]').waitFor();
      await locate(card + '.keyBtn[title="Машина открыта"]').waitFor();
      emit(keys.lock_central, "locked");
      emit(keys.climate_front, "heat");
      await locate(sheet + '.keyBtn[title="Машина закрыта"]').waitFor();
      await locate(sheet + '.clim [aria-checked="true"]').waitFor();
      await locate(card + '.keyBtn[title="Машина закрыта"]').waitFor();
      await locate(sheet + '#welcomeGlow[opacity="0"]').waitFor({ state: "attached" });
    }
    assert.equal(commands.length, real ? 2 : 0);
    if (real) {
      const wheel = keys.sw_wheel_heat || keys.fan_wheel_heat;
      assert.deepEqual(commands.map((c) => c.service), [web ? "set_percentage" : "turn_on", "turn_off"]);
      if (web) assert.equal(commands[0].service_data.percentage, 33);
      assert(commands.every((c) => c.service_data.entity_id === wheel));
      emit(wheel, "unavailable");
      await locate(sheet + quickWheel + ":disabled").waitFor();
      emit(wheel, "off");
      await locate(sheet + quickWheel + ":enabled").waitFor();
    }
    await press(quickWheel);
    await locate(card + quickWheel + '[aria-pressed="true"]').waitFor();
    const light = locate(sheet + "#welcomeGlow");
    assert.equal(await light.getAttribute("opacity"), "0");
    await press(".keyBtn");
    const grip = locate(sheet + ".grip");
    if (!real) assert((await grip.getAttribute("transform")) !== null);
    await locate(sheet + '#welcomeGlow[opacity="1"]').waitFor({ state: "attached" });
    assert.equal(await locate(sheet + ".keyBtn").textContent(), "Закрыть");
    assert.equal(await locate(sheet + ".grip").getAttribute("opacity"), "1");
    assert.equal(await light.getAttribute("opacity"), "1");
    // Both pools must be below the line through the tyre contact patches.
    const pools = await light.locator(":scope > g").evaluateAll((groups) =>
      groups.map((group) => {
        const { e: x, f: y } = group.transform.baseVal.getItem(0).matrix;
        return { x, y };
      })
    );
    assert.equal(pools.length, 2);
    for (const { x, y } of pools) {
      const ground = 877 - (x - 720) * 100 / 785;
      assert(y > ground && y < ground + 65);
    }
    await shot("unlock");
    await press(".keyBtn");
    await locate(sheet + '#welcomeGlow[opacity="0"]').waitFor({ state: "attached" });
    assert.equal(await light.getAttribute("opacity"), "0");
    for (const n of [90, 100, 80]) {
      await press('.limit button:has-text("' + n + ' %")');
      assert.equal(await locate(sheet + ".limit button.on").textContent(), n + " %");
    }
    await press(".history");
    await shot("graphs");
    assert.equal(await page.locator(sheet + ".trace").count(), 3);
    const range = async (id, v) =>
      locate(sheet + id).evaluate((el, n) => {
        el.value = n;
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }, v);
    const track = await locate(sheet + ".trace").boundingBox();
    await page.mouse.move(track.x + track.width * 0.94, track.y + 9);
    await page.mouse.down();
    await page.mouse.move(track.x + track.width * 0.45, track.y + 9, { steps: 5 });
    await page.mouse.up();
    assert(Number(await locate(sheet + "#timeline").inputValue()) < 12);
    await range("#timeline", 0);
    assert.equal(await locate(sheet + "#soc").textContent(), real ? "53 %" : "46 %");
    assert.deepEqual(
      await page.locator(sheet + ".tireValue text").allTextContents(),
      real ? ["2,5 бар", "2,7 бар", "2,4 бар", "2,6 бар"] : ["2,5 бар", "2,6 бар", "2,5 бар", "2,6 бар"]
    );
    await press("#mode");
    await range("#timeline", 100);
    assert(Math.abs(+(await locate(sheet + "#energy").getAttribute("width")) - 510) < 0.01);
    await press('.topmenu button:has-text("Климат")');
    await press(".clim .switcher");
    await press(".clim .switcher");
    await press('.clim [aria-label="Увеличить температуру"]');
    assert.equal(await locate(sheet + ".temp").textContent(), "23 °C");
    assert.equal(await locate(sheet + ".wheelToggle").getAttribute("aria-pressed"), "true");
    await press(".wheelToggle");
    await locate(card + quickWheel + '[aria-pressed="false"]').waitFor();
    await press(".wheelToggle");
    await shot("climate");
    const client = await page.context().newCDPSession(page);
    const swipe = async (el, dy) => {
      const r = await el.boundingBox(),
        x = r.x + r.width / 2,
        y = r.y + r.height / 2;
      for (let j = 0; j <= 6; j++)
        await client.send("Input.dispatchTouchEvent", {
          type: j ? "touchMove" : "touchStart",
          touchPoints: [{ x, y: y + (j * dy) / 6 }]
        });
      await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForTimeout(180);
    };
    const cabin = await locate(sheet + ".topShell").elementHandle();
    for (let i = 0; i < 6; i++) {
      const seat = page.locator(sheet + ".spot").nth(i);
      await seat.tap();
      assert.equal(await seat.getAttribute("aria-pressed"), "true");
      assert.equal(await seat.getAttribute("data-status"), "0");
      for (const level of [1, 2, 3, 0]) {
        await seat.tap();
        await page.waitForTimeout(145);
        assert.equal(await seat.getAttribute("data-status"), String(level));
      }
      await swipe(seat, 45);
      assert.equal(await seat.getAttribute("data-status"), i < 4 ? "-1" : "0");
      await swipe(seat, -45);
      assert.equal(await seat.getAttribute("data-status"), "1");
      assert(await cabin.evaluate((el) => el.isConnected));
    }
    await shot("heat");
    await press(".seatLevels button:nth-child(3)");
    await page.waitForTimeout(150);
    assert.equal(
      await page
        .locator(sheet + ".spot")
        .nth(5)
        .getAttribute("data-status"),
      "2"
    );
    await press('.topmenu button:has-text("Вид")');
    await press('.paint button[aria-label="Чёрный"]');
    await press('[aria-label="Матовая окраска"]');
    await press('[aria-label="Антихром"]');
    await range("#tuneRack", 63);
    await shot("look");
    await press(".rimPicker button:nth-child(2)");
    await press('[aria-label="Чёрно-кофейный"]');
    if (!real) {
      await press('[aria-label="Кабель подключён"]');
      assert.equal(await page.locator(sheet + "#lead").count(), 0);
      await press('[aria-label="Кабель подключён"]');
      assert.equal(await page.locator(sheet + "#lead").count(), 1);
    }
    await press('.topmenu button:has-text("Размеры")');
    await shot("sizes");
    await press(".miniGo");
    await press('.quickSeats button[aria-label*="Водитель"]');
    if (real) {
      const sent = commands.map((m) => [m.service, m.service_data]);
      const includes = (service, data) =>
        assert(
          sent.some(([s, d]) => s === service && Object.keys(data).every((k) => d[k] === data[k])),
          service
        );
      for (const key of ["lock", "unlock"]) includes(key, { entity_id: keys.lock_central });
      for (const value of [80, 90, 100]) includes("set_value", { entity_id: keys.num_charge_limit, value });
      for (const hvac_mode of ["auto", "off"])
        includes("set_hvac_mode", { entity_id: keys.climate_front, hvac_mode });
      includes("set_temperature", { entity_id: keys.climate_front, temperature: 23 });
      if (web) includes("set_percentage", { entity_id: keys.fan_wheel_heat, percentage: 33 });
      else includes("turn_on", { entity_id: keys.sw_wheel_heat });
      for (const percentage of [33, 66, 100])
        includes("set_percentage", { entity_id: keys.fan_seat_fl_heat, percentage });
      includes("turn_off", { entity_id: keys.fan_seat_fl_vent });
      // The WebView and document can both report a single foreground transition.
      assert.deepEqual(reads, [keys.lock_central]);
      await page.evaluate(() => {
        window.dispatchEvent(new Event("boilernaya-foreground"));
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await page.waitForTimeout(250);
      assert.deepEqual(reads, [keys.lock_central, keys.lock_central]);
      // The service can succeed before any telemetry arrives. A targeted
      // read can resolve a stale lock, or we may have to wait for a later poll.
      const count = commands.length;
      stale = true;
      await press(".keyBtn");
      assert.equal(await locate(sheet + ".keyBtn").textContent(), "Проверяем…");
      assert(await locate(sheet + ".keyBtn").isDisabled());
      await locate(sheet + '.keyBtn[title="Машина открыта"]:enabled').waitFor({ timeout: 9500 });
      assert.equal(reads.at(-1), keys.lock_central);
      emit(keys.lock_central, "locked");
      await locate(sheet + '.keyBtn[title="Машина закрыта"]').waitFor();
      emit(keys.climate_front, "off");
      await locate(sheet + '.clim [aria-checked="false"]').waitFor();
      await press(".clim .switcher");
      await page.waitForTimeout(13000);
      assert(await locate(sheet + '.clim [aria-checked="false"]').isDisabled());
      assert.equal(reads.at(-1), keys.climate_front);
      emit(keys.climate_front, "cool");
      await locate(sheet + '.clim [aria-checked="true"]:enabled').waitFor();
      stale = false;
      assert.deepEqual(commands.slice(count).map(m => m.service), ["unlock", "set_hvac_mode"]);
      assert.deepEqual(reads.slice(2), [keys.lock_central, keys.climate_front]);
      emit(keys.num_charge_limit, "95", { "只读原因": "请启用 LiMesh" });
      await press(".li-readonly");
      assert.match(await locate(sheet + ".limit-help").textContent(), /LiMesh/);
      assert.match(await locate(sheet + ".limit").textContent(), /95%/);
      await shot("limit-help");
      await press(".li-readonly");
      emit(keys.num_charge_limit, "80", { "只读原因": "JOB" });
      await locate(sheet + ".limit button.on").waitFor();
      assert.equal(await page.locator(sheet + ".limit button:disabled").count(), 3);
      assert.equal(await locate(sheet + ".limit button.on").textContent(), "80 %");
      await shot("readonly");
      fail = true;
      await press(".keyBtn");
      await locate(sheet + ".message").waitFor();
      assert.equal(await locate(sheet + ".keyBtn").textContent(), "Открыть");
      emit(keys.lock_central, "unavailable");
      emit(keys.num_charge_limit, "unavailable");
      await page.waitForTimeout(250);
      assert(await locate(sheet + ".keyBtn").isDisabled());
      assert(await locate(sheet + ".limit button").isDisabled());
      await page.evaluate((host) => document.querySelector(host).setOnline(false), host);
      assert(await locate(sheet + quickWheel).isDisabled());
      assert(await locate(sheet + '.quickSeats button[aria-label*="Водитель"]').isDisabled());
    } else {
      assert.equal(commands.length, 0);
      assert.equal(reads.length, 0);
      await page.reload();
      await tap(card + ".toCard");
      await press('[aria-label="Настройки внешнего вида"]');
      assert.equal(await locate(sheet + "#tuneRack").inputValue(), "63");
      assert.equal(
        await locate(sheet + '[aria-label="Матовая окраска"]').getAttribute("aria-checked"),
        "true"
      );
      await page.setViewportSize({ width: 340, height: 740 });
      await press('.topmenu button:has-text("Карточка")');
      await shot("compact");
      await page.emulateMedia({ colorScheme: "light" });
      await page.setViewportSize({ width: 390, height: 844 });
      await shot("light");
      await press(".history");
      if (web) await page.keyboard.press("Escape");
      else await page.evaluate(() => window.domBack());
      await locate(sheet + ".view0").waitFor();
      await tap("dialog [data-ui=close]");
      await locate(card + ".toCard").waitFor();
    }
    web?.checkImages();
    assert.deepEqual(errors, []);
    console.log(web?.prefix || "Android", real ? "HA" : "demo", "passed,", commands.length, "commands");
  } catch (e) {
    await shot("error");
    console.error(
      await page
        .locator(host)
        .evaluate((el) => el.shadowRoot?.querySelector(".page")?.innerText.slice(-410))
        .catch(() => "")
    );
    throw e;
  } finally {
    await page.close();
  }
}
module.exports = run;
if (require.main === module) (async () => {
  const browser = await chromium.launch(browserOptions);
  try {
    for (const real of [true, false]) await run(browser, real);
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
