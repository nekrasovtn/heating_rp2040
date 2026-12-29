// Run the same gestures and simulated HA commands against the actual installed
// Lovelace resource and standalone app. No HA instance or Android SDK required.
const { chromium } = require("playwright");
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const run = require("../android/tests/li9.cjs");

function install(folder) {
  execFileSync("python3", ["-c", `
import asyncio, os, server, sys
from unittest.mock import AsyncMock
server.CARDS_DIR=sys.argv[1]
server._install_resource=AsyncMock()
asyncio.run(server.install_home_resource())
assert not server.dom_status()["installed"]
os.rename(os.path.join(server.CARDS_DIR,server.HOME_JS),os.path.join(server.CARDS_DIR,"unlinked.js"))
server.deploy_dom()
asyncio.run(server.install_home_resource())
`, folder], { cwd: path.join(__dirname, "../boilernaya/app") });
}

// Simulate the HA frontend's setConfig + hass contract. The registry supplied
// by the frontend is abbreviated. The card must resolve unique IDs over WS.
const dashboardHTML = `<!doctype html><meta name="viewport" content="width=device-width">
<style>body{margin:0;background:#131a22}</style>
<boilernaya-home></boilernaya-home>
<script src="/local/boilernaya/dom/haws.js"></script>
<script type="module">
import "/local/boilernaya/boilernaya-home.js";
const host=document.querySelector("boilernaya-home");
const connection=await HAWS.createConnection({auth:{wsUrl:"ws://"+location.host+"/api/websocket",accessToken:"mock"}});
const callWS=m=>connection.sendMessagePromise(m);
const user=await HAWS.getUser(connection);
const list=await callWS({type:"config/entity_registry/list_for_display"});
const entities=Object.fromEntries(list.entities.map(e=>[e.ei,{entity_id:e.ei,device_id:e.di,platform:e.pl}]));
const devices=Object.fromEntries((await callWS({type:"config/device_registry/list"})).map(d=>[d.id,d]));
const callService=(...args)=>HAWS.callService(connection,...args);
const themes={darkMode:true};
const settings={type:"custom:boilernaya-home",dashboard:"boilernaya-home"};
host.setConfig(location.search ? settings : (await callWS({type:"lovelace/config"})).views[0].cards[0]);
HAWS.subscribeEntityStates(connection,states=>{
  host.hass={connection,user,entities,devices,states,callWS,callService,themes};
});
</script>`;

function site(folder, dashboard, linked) {
  const panel = "/boilernaya-home/overview";
  const root = "/local/boilernaya/";
  const images = new Set();
  return {
    entry: dashboard ? panel + (linked ? "?linked" : "") : root + "dom/index.html",
    prefix: dashboard ? (linked ? "linked-" : "panel-") : "web-",
    dashboard, linked, images,
    serve(route, url) {
      if (dashboard && url.pathname === panel) return route.fulfill({ contentType:"text/html", body:dashboardHTML });
      if (!url.pathname.startsWith(root)) return route.abort();
      let name = url.pathname.slice(root.length);
      if (dashboard && !linked && name === "boilernaya-home.js") name = "unlinked.js";
      if (name.startsWith("dom/li9/")) {
        assert.match(url.search, /^\?v=[0-9a-f]{16}$/);
        images.add(path.basename(name));
      }
      return route.fulfill({ path:path.join(folder,name) });
    },
    checkImages() {
      for (const name of ["pearl.png","satin.png","gloss.png","battery.png","cabin.png","look-0.webp","wheel.jpg"])
        assert(images.has("li9-"+name), "Missing Li 9 artwork: " + name);
    }
  };
}

(async()=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),"li9-panel-"));
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {
    install(folder);
    for (const [mode,dashboard,linked,real] of [
      ["panel",true,false,false],["linked",true,true,true],["web",false,true,false],["web",false,true,true]
    ]) {
      if (!process.argv[2] || mode===process.argv[2]) await run(browser,real,site(folder,dashboard,linked));
    }
  } finally {
    await browser.close();
    fs.rmSync(folder,{recursive:true,force:true});
  }
})().catch(err=>{console.error(err);process.exitCode=1;});
