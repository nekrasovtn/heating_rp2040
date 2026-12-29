// Exercise the add-on under an HA ingress prefix, including the default channel.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const root = path.join(__dirname, "../boilernaya/app");
const android = require("../boilernaya/app/android/update.json");
const http = require("node:http");
(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  const server = http.createServer();
  try {
    const page = await browser.newPage({viewport:{width:360,height:800}, isMobile:true,
      userAgent:"Mozilla/5.0 (Linux; Android 15; wv) Home Assistant"});
    page.setDefaultTimeout(4000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    const state = {app:{channel:"stable"},settings:{},files:{},ha:{entry:null},
      dashboards:[],dom:{installed:false,android},connect:{enabled:false}};
    const prefix = "/api/hassio_ingress/test/";
    server.on("request",(req,res)=>{
      if (!req.url.startsWith(prefix)) { res.writeHead(404); res.end(); return; }
      const url = req.url.slice(prefix.length);
      const send = (file,type) => {
        res.setHeader("Content-Type",type);
        res.end(fs.readFileSync(path.join(root,file)));
      };
      if (!url) return send("static/index.html","text/html; charset=utf-8");
      if (url === "static/appearance.js" || url === "static/hydraulics.js" || url === "static/screens.js") return send(url,"text/javascript");
      if (url === "api/android/apk") {
        res.setHeader("Content-Disposition",'attachment; filename="moy-dom-'+android.version+'.apk"');
        return send("android/moy-dom.apk","application/vnd.android.package-archive");
      }
      res.setHeader("Content-Type","application/json");
      res.end(JSON.stringify({ok:true,data:url.startsWith("api/state")?state:{}}));
    });
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    const base = "http://127.0.0.1:"+server.address().port+prefix;
    const link = page.getByRole("link",{name:"Скачать APK"});
    async function check() {
      await link.waitFor();
      assert.match(await page.locator(".dom-phone").innerText(),/Подпись изменилась/);
      assert.equal(await link.evaluate(a=>a.href),base+"api/android/apk");
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    }
    await page.goto(base);
    await check();
    state.settings.home_only = true;
    for (const [channel,connect] of [
      ["stable", {enabled:false}],
      ["beta", {enabled:true,subscription_active:false}],
      ["developer", {enabled:true,subscription_active:true,external_url:"https://example.test/connect/home/00000000-0000-4000-8000-000000000001"}],
      ["stable", {revocation_pending:true}]
    ]) {
      state.app.channel = channel;
      state.connect = connect;
      await page.reload();
      await page.locator('[data-tab="connect"]').click();
      await check();
      if (connect.external_url) assert.equal(await page.locator(".connect-qr svg").count(),1);
    }
    // A configured house, with the web dashboard already installed.
    state.ha = {entry:{state:"loaded"},maps:{W:{level:"sensor.level"}},states:{},devices:{}};
    state.files.installed = "0.13.28";
    state.dom.installed = true;
    state.dom.url = "/local/boilernaya/dom/index.html";
    state.connect = {enabled:false};
    state.settings.home_only = false;
    await page.reload();
    await page.locator('[data-tab="dash"]').click();
    await check();
    await page.locator('[data-tab="connect"]').click();
    await check();
    const [download] = await Promise.all([page.waitForEvent("download"),link.click()]);
    assert.equal(download.suggestedFilename(),"moy-dom-"+android.version+".apk");
    assert.equal(crypto.createHash("sha256").update(fs.readFileSync(await download.path())).digest("hex"),android.sha256);
    assert.deepEqual(errors,[]);
    console.log("Android APK: new home, subscription states, ingress path and downloaded file passed");
  } finally { server.close(); await browser.close(); }
})().catch(err => {console.error(err); process.exitCode = 1;});
