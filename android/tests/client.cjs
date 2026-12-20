// Exercise the actual APK assets against a simulated same-origin HA. No credentials or real devices.
const { chromium } = require("playwright");
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
const path = require("node:path");
const apk = process.argv[2] || path.join(__dirname, "../build/moy-dom.apk");
const get = name => execFileSync("unzip", ["-p",apk,"assets/"+name]);
const types={html:"text/html; charset=utf-8",css:"text/css",js:"text/javascript",svg:"image/svg+xml",woff2:"font/woff2",png:"image/png"};
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {
    for(const origin of ["http://192.168.9.9:8123","https://home.test"]){
      const page=await browser.newPage({userAgent:"Mozilla/5.0 (Linux; Android 15; wv) BoilernayaAndroid/0.2.1",hasTouch:true,viewport:{width:384,height:812}});
      page.setDefaultTimeout(5000);
      const errors=[], commands=[];
      page.on("pageerror",err=>errors.push(err.message));
      let logins=0;
      const start=origin+"/boilernaya-android/index.html";
      await page.route("**/*",route=>{
        const url=new URL(route.request().url()), q=url.searchParams;
        assert.equal(url.origin,origin);
        if(url.pathname==="/auth/authorize"){
          logins++;
          const cb=new URL(q.get("redirect_uri"));
          assert.equal(cb.href,start+"?auth_callback=1");
          cb.searchParams.set("state",q.get("state"));
          cb.searchParams.set("code","local-test");
          return route.fulfill({contentType:"text/html",body:"<script>location.replace("+JSON.stringify(cb.href)+")</script>"});
        }
        if(url.pathname==="/auth/revoke")return route.fulfill({status:200,body:""});
        if(url.pathname==="/auth/token")return route.fulfill({json:{access_token:"test-only",refresh_token:"mock",expires_in:1800}});
        if(url.pathname==="/.well-known/oauth-authorization-server")return route.fulfill({json:{code_challenge_methods_supported:["S256"]}});
        if(url.pathname.startsWith("/boilernaya-android/")){
          const name=url.pathname.split("/").pop();
          return route.fulfill({body:get(name),contentType:types[name.split(".").pop()]||"text/plain"});
        }
        return route.abort();
      });
      await page.routeWebSocket("**/api/websocket",ws=>{
        const send=obj=>ws.send(JSON.stringify(obj));
        ws.onMessage(data=>{
          const m=JSON.parse(data);
          if(m.type==="auth"){
            assert.equal(m.access_token,"test-only");
            return send({type:"auth_ok",ha_version:"2026.12.0"});
          }
          if(m.type==="call_service")commands.push(m);
          const result=m.type==="auth/current_user"?{name:"Дом",id:"tester",is_admin:true}:
            m.type==="frontend/get_system_data"?{value:{}}:m.type==="boilernaya/ui"?{ui:{theme:"graphite"}}:[];
          send({id:m.id,type:"result",success:true,result});
          if(m.type==="subscribe_entities")send({id:m.id,type:"event",event:{a:{
            "light.lamp":{s:"off",a:{friendly_name:"Торшер"},lc:1730000000,c:"test"},
            "sensor.indoor":{s:"21.8",a:{friendly_name:"Гостиная",unit_of_measurement:"°C",device_class:"temperature"},lc:1730000000,c:"test"}
          }}});
        });
        send({type:"auth_required",ha_version:"2026.12.0"});
      });
      await page.goto(start,{waitUntil:"commit"});
      await page.locator('[data-widget="light.lamp"]').waitFor();
      assert.equal(page.url(),start);
      await page.reload();
      await page.locator('[data-widget="light.lamp"]').waitFor();
      assert.equal(logins,1);
      await page.locator('[data-widget="light.lamp"] [data-service]').first().tap();
      await page.waitForTimeout(100);
      assert.equal(commands.at(-1)?.domain,"light");
      await page.locator('[data-page="settings"]').tap();
      await page.locator('[data-ui="server"]').waitFor();
      assert.equal(await page.locator('[data-ui="install"]').count(),0);
      await page.locator('[data-ui="licenses"]').tap();
      await page.locator("dialog").waitFor();
      await page.evaluate(()=>window.domBack());
      await page.locator("dialog").waitFor({state:"hidden"});
      await page.locator('[data-ui="logout"]').tap();
      await page.locator("#enter").waitFor();
      assert.equal(await page.evaluate(()=>localStorage.getItem("boilernaya.dom.session")),null);
      assert.deepEqual(errors,[]);
      console.log(origin,"OAuth, WebSocket, controls, relaunch and logout passed");
      await page.close();
    }
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
