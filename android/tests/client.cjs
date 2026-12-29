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
    for(const origin of ["http://192.168.9.9:8123","https://home.test:8443"]){
      const page=await browser.newPage({userAgent:"Mozilla/5.0 (Linux; Android 15; wv) BoilernayaAndroid/0.6.34",hasTouch:true,viewport:{width:384,height:812}});
      page.setDefaultTimeout(5000);
      const errors=[], commands=[];
      page.on("pageerror",err=>errors.push(err.message));
      let logins=0, profile, account="tester",background=false, invitation=false, activationCount=0;
      const gateway="https://gateway.test", homeId="8f4f09da-7afe-42c1-a6d5-28f31960b548";
      let prompt=false,subscribed=false;
      const code="q".repeat(43);
      const start=origin+"/boilernaya-android/index.html";
      if(origin.startsWith("https:")){
        // Model the Android message port across OAuth redirects and reloads.
        await page.addInitScript(()=>{
          window.addEventListener("load",()=>{
            if(!document.documentElement.hasAttribute("data-vault"))return;
            const channel=new MessageChannel();
            let enabled=false,ha=true,background=true;
            channel.port1.onmessage=e=>{
              if(!e.data.startsWith("dom-mail:"))return sessionStorage.setItem("mock-vault",e.data);
              const {action,id,data}=JSON.parse(e.data.slice(9));
              if(action==="ready"){
                const app=document.querySelector("dom-application");
                window.arrived={authenticated:!!app.h?.user?.id,states:!!app.h?.states,visible:!app.hidden};
              }
              if(action==="widgetPrefs")window.widgetPreferences=data;
              if(action==="snapshot")window.widgetSnapshot=data;
              if(action==="pin-widget")window.pinned=data.key;
              if(action==="enable" && data.token==="read-only")enabled=true;
              if(action==="disable")enabled=false;
              if(action==="home")({ha,background}=data);
              channel.port1.postMessage(JSON.stringify({ok:true,id,enabled,wanted:enabled,ha,background,https:true,permission:true,installation:"1".repeat(32),until:enabled?1800000000:0}));
            };
            window.postMessage("dom-session:"+(sessionStorage.getItem("mock-vault")||""),location.origin,[channel.port2]);
          });
        });
      }
      await page.route("**/*",route=>{
        const url=new URL(route.request().url()), q=url.searchParams;
        assert.equal(url.origin,origin);
        if(url.pathname==="/api/hassio_ingress/mock/api/connect"){
          const body=route.request().postDataJSON();
          if(body.action==="support"){
            assert.equal(body.author_key,undefined);
            if(body.text)assert.equal(body.kind,"idea");
            return route.fulfill({json:{ok:true,data:{requests:body.text?[{id:7,kind:"idea",created_at:"2026-12-25",text_body:body.text,answer:"Спасибо за идею!"}]:[]}}});
          }
          if(body.action==="mobile"){
            assert.equal(body.installation,"1".repeat(32));
            return route.fulfill({json:{ok:true,data:{token:"read-only",server:gateway,until:1800000000}}});
          }
          if(body.action==="status")return route.fulfill({json:{ok:true,data:prompt?{enabled:true,notices:{prompt_id:"first"}}:{enabled:false}}});
          assert.deepEqual(body,{action:"activate",activation:code,server:gateway});
          activationCount++;
          return route.fulfill({json:{ok:true,data:{enabled:true,server:gateway,home_id:homeId,
            external_url:gateway+"/connect/home/"+homeId}}});
        }
        if(url.pathname==="/boilernaya-android/bind"){
          assert.equal(q.get("entry"),gateway+"/connect/home/"+homeId);
          return route.fulfill({contentType:"text/html",body:"<p>Привязан</p>"});
        }
        if(url.pathname==="/auth/authorize"){
          assert.ok(!route.request().url().includes(code));
          logins++;
          const cb=new URL(q.get("redirect_uri"));
          assert.equal(cb.href,start+"?auth_callback=1");
          cb.searchParams.set("state",q.get("state"));
          cb.searchParams.set("code","local-test");
          return route.fulfill({contentType:"text/html",body:"<script>location.replace("+JSON.stringify(cb.href)+")</script>"});
        }
        if(url.pathname==="/api/hassio_ingress/mock/")return route.fulfill({contentType:"text/html",body:`
          <body data-service-view><div id="app"></div><script>
          function menu(){document.body.dataset.componentTitle="Сервисные настройки";
            app.innerHTML='<div class="service-grid"><button data-tab="ctrlH" onclick="heat()"><strong>Отопление</strong></button></div>'}
          function heat(){document.body.dataset.componentTitle="Отопление";
            app.innerHTML='<button data-service-back hidden onclick="menu()"></button><div id="sec"><div class="cgrid"><div class="ccard"><h4>Котёл</h4><div class="crow"><span class="t">Мощность</span><input type="number" value="8"></div></div></div></div>'}
          menu()</script>`});
        if(url.pathname==="/auth/revoke")return route.fulfill({status:200,body:""});
        if(url.pathname==="/auth/token")return route.fulfill({json:{access_token:"test-only",refresh_token:"mock",expires_in:1800}});
        if(url.pathname==="/.well-known/oauth-authorization-server")return route.fulfill({json:{code_challenge_methods_supported:["S256"]}});
        if(url.pathname.startsWith("/boilernaya-android/")){
          const name=url.pathname.split("/").pop();
          const bytes=get(name);
          const attrs=origin.startsWith("https:")?"data-vault":"";
          const pending=invitation?Buffer.from(JSON.stringify({server:gateway,activation:code})).toString("base64"):"";
          const body=name==="index.html"?bytes.toString().replace("<html ",`<html ${attrs} data-invitation="${pending}" data-household="4,2" `):bytes;
          return route.fulfill({body,contentType:types[name.split(".").pop()]||"text/plain"});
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
          if(m.type==="boilernaya/offers"){
            assert.equal(m.profile,undefined);
            if(m.op==="claim")assert.equal(m.prompt_id,"first");
            if(m.op==="allow"){
              assert.equal(m.terms,"demo");
              if(prompt)assert.equal(m.prompt_id,"first");
              subscribed=true;
              prompt=false;
            }
            if(m.op==="revoke")subscribed=false;
            return send({id:m.id,type:"result",success:true,result:{
              version:2,enabled:true,sender:"Бойлерная",details:"ИП Пример Иван Иванович · ИНН 000000000000 · ОГРНИП 000000000000000",
              limit:2,terms:"demo",allowed:subscribed,prompt_id:prompt?"first":null,
              wording:"Я согласен получать рекламу скидок на собственные товары указанного рекламодателя в личном разделе «Скидки и акции» этого профиля. Согласие можно отозвать в этом же разделе. Мой выбор не влияет на сервисные сообщения.",
              messages:subscribed?[{title:"Пример акции",body:"Предложение для подписчиков",erid:"testERID"}]:[] }});
          }
          if(m.type==="call_service")commands.push(m);
          if(m.type==="frontend/set_user_data")profile=m.value;
          const result=m.type==="supervisor/api"?{addons:[{slug:"local_boilernaya",state:"started"}]}:
            m.type==="supervisor/ingress/info"?{slug:"local_boilernaya",ingress_url:"/api/hassio_ingress/mock/"}:
            m.type==="supervisor/ingress/session"?{session:"testonly"}:
            m.type==="get_states"?[{entity_id:"sensor.boilernaya_panel_notices",state:"1",attributes:{feed:"Промывка завершена"}}]:
            m.type==="auth/current_user"?{name:"Дом",id:account,is_admin:account==="tester"}:
            m.type==="frontend/get_user_data"?{value:account==="tester"?profile:null}:
            m.type==="frontend/get_system_data"?{value:{}}:m.type==="boilernaya/ui"?{ui:{theme:"graphite"}}:[];
          send({id:m.id,type:"result",success:true,result});
          if(m.type==="persistent_notification/subscribe")send({id:m.id,type:"event",event:{type:background?"current":"added",
            notifications:[{notification_id:background?"regen2":"regen",created_at:"2026-12-20",title:"Промывка",message:"Готово"}]}});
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
      await page.waitForFunction(()=>document.querySelector("dom-application").inbox.length);
      assert.deepEqual(await page.evaluate(()=>window.domTakeAlerts()),["Промывка · Готово"]);
      assert.deepEqual(await page.evaluate(()=>window.domTakeAlerts()),[]);
      if(origin.startsWith("https:")){
        assert.equal(await page.evaluate(()=>localStorage.getItem("boilernaya.dom.session")),null);
        await page.waitForFunction(()=>window.arrived);
        assert.deepEqual(await page.evaluate(()=>window.arrived),{authenticated:true,states:true,visible:true});
        background=true;
        for(const expected of [["Промывка · Готово"],[]]){
          await page.evaluate(()=>delete window.noticeResult);
          await page.addScriptTag({url:origin+"/boilernaya-android/notices.js"});
          await page.waitForFunction(()=>window.noticeResult);
          assert.deepEqual(await page.evaluate(()=>window.noticeResult),expected);
        }
        await page.evaluate(()=>{window.domNoAlerts=true;window.domWidgets=true;delete window.noticeResult;});
        await page.addScriptTag({url:origin+"/boilernaya-android/notices.js"});
        await page.waitForFunction(()=>window.noticeResult && window.widgetSnapshot?.cards.home);
        assert.deepEqual(await page.evaluate(()=>window.noticeResult),[]);
        await page.evaluate(()=>{window.domNoAlerts=false;});
        background=false;
      }
      await page.locator('[data-ui=menu]').tap();
      assert.equal(await page.locator('dialog [data-ui=default]').count(),0);
      assert.equal(await page.evaluate(()=>window.domCanSwitch()),true);
      assert.equal(await page.evaluate(()=>{
        const app=document.querySelector("dom-application");
        app.pending.add("light.lamp");
        const blocked=!domCanSwitch() && !domNetworkChanged();
        app.pending.delete("light.lamp");
        return blocked;
      }),true);
      await page.evaluate(()=>window.domBack());
      await page.locator("dialog").waitFor({state:"hidden"});
      await page.locator('header [data-ui=alerts]').tap();
      await page.locator('dialog .inbox').getByText("Промывка").waitFor();
      await page.evaluate(()=>window.domBack());
      await page.locator("dialog").waitFor({state:"hidden"});
      assert.equal(await page.evaluate(()=>window.domCanSwitch()),true);
      const tap=selector=>page.locator(selector).first().tap();
      await tap("[data-ui=menu]");
      await tap("dialog [data-ui=appearance]");
      await tap("[data-skin=folio]");
      await page.locator("[data-photo]").setInputFiles({name:"test.png",mimeType:"image/png",buffer:get("icon-192.png")});
      await page.locator(".photo .look-preview").waitFor();
      assert.match(await page.locator(".look-preview").evaluate(el=>getComputedStyle(el).backgroundImage),/data:image\/jpeg/);
      assert.equal(await page.locator("[data-look=fit]").inputValue(),"contain");
      await tap("dialog [data-ui=close]");
      await tap("[data-ui=save]");
      await page.waitForFunction(()=>window.domCanSwitch());
      assert.equal(profile.layout.theme,"folio");
      const before=await page.evaluate(()=>{window.prevSocket=document.querySelector("dom-application").h.connection.socket;return window.domNetworkChanged();});
      assert.equal(before,true);
      await page.waitForFunction(()=>{const app=document.querySelector("dom-application");return !app.offline && app.h.connection.connected && app.h.connection.socket!==window.prevSocket;});
      await page.reload();
      await page.locator(".photo[data-theme=folio]").waitFor();
      await tap("[data-page=settings]");
      const verifySheet=async name=>{
        await page.locator("dialog[data-more][open]").waitFor();
        await page.waitForTimeout(330);
        const box=await page.locator("dialog").evaluate(el=>{
          const r=el.getBoundingClientRect(),css=getComputedStyle(el);
          return [Math.abs(innerHeight-r.bottom)<1,r.height<=innerHeight*.9+1,
            css.borderTopLeftRadius==="29px",css.borderBottomLeftRadius==="0px",
            el.scrollWidth<=el.clientWidth+1,css.backdropFilter!=="none",css.backgroundColor];
        });
        assert.deepEqual(box.slice(0,6),Array(6).fill(true),name+" "+JSON.stringify(box));
        if(process.env.OUTPUT && origin.startsWith("https:"))await page.screenshot({path:process.env.OUTPUT+"/"+name+".png"});
        return box.at(-1);
      };
      const back=()=>page.evaluate(()=>window.domBack());
      const checkMore=async()=>{
        await page.locator("dialog").waitFor({state:"hidden"});
        assert.deepEqual(await page.evaluate(()=>{const app=document.querySelector("dom-application");return [app.view,!!app.draft]}),["settings",false]);
      };
      if(origin.startsWith("https:")){
        await tap(".more-page [data-ui=widgets]");
        await verifySheet("widgets");
        assert.equal(await page.locator(".wg-grid button").count(),8);
        await tap("#wg-surface");
        await page.locator("dialog.choices[open]").waitFor();
        await back();
        await page.locator("dialog.choices").waitFor({state:"detached"});
        assert(await page.locator(".wg-grid").isVisible());
        await tap("#wg-surface");
        await page.locator(".choice-list button").filter({hasText:"Полупрозрачный"}).tap();
        await page.waitForFunction(()=>window.widgetPreferences?.surface==="clear");
        await tap('.wg-grid button[data-key=home]');
        await page.waitForFunction(()=>window.pinned==="home");
        await back();await checkMore();
      }
      await tap("[data-ui=support]");
      await verifySheet("ask");
      await tap('[data-kind=idea]');
      await page.locator(".mail-box textarea").fill("Добавьте недельную сводку по отоплению");
      await tap("[data-ui=ask]");
      await page.getByText("Спасибо за идею!").waitFor();
      if(process.env.OUTPUT)await page.screenshot({path:process.env.OUTPUT+"/support.png"});
      await back();await checkMore();
      if(origin.startsWith("https:")){
        prompt=true;
        await page.evaluate(async()=>{
          const app=document.querySelector("dom-application");
          app.nextPromoCheck=0;
          await app.promoPrompt();
        });
        await verifySheet("promo");
        await tap("[data-ui=promo-accept]");
        await page.locator(".private-offer code").waitFor();
        await verifySheet("personal");
        await tap(".promo-request [data-ui=close]");
        await checkMore();
        assert.equal(prompt,false);
        await tap("[data-ui=mail]");
        await tap("[data-ui=direct]");
        await page.locator('[data-next=disable]').waitFor();
        await tap("[data-ui=direct]");
        await page.locator('[data-next=enable]').waitFor();
        await tap('[data-option=background]');
        await page.locator('[data-option=background][aria-checked=false]').waitFor();
        await verifySheet("mail");
        await tap('[data-option=background]');
        await page.locator('[data-option=background][aria-checked=true]').waitFor();
        await tap('[data-consent=no]');
        await page.locator(".discounts input").waitFor();
        assert.equal(await page.locator(".private-offer").count(),0);
        assert.equal(await page.locator(".discounts input").isChecked(),false);
        await tap('[data-consent=yes]');
        await page.getByText("Подтвердите согласие",{exact:false}).waitFor();
        await page.locator(".discounts input").check();
        await tap('[data-consent=yes]');
        await tap('[data-consent=no]');
        await page.locator('[data-consent=yes]').waitFor();
        await back();await checkMore();
      }
      await tap(".more-page [data-ui=appearance]");
      await tap("[data-skin=folio]");
      await back();await checkMore();
      await tap(".more-page [data-ui=appearance]");
      await page.locator("[data-look=glass]").evaluate(el=>{
        el.value="74";el.dispatchEvent(new Event("input",{bubbles:true}));
        el.dispatchEvent(new Event("change",{bubbles:true}));
      });
      assert.equal(await page.locator(".page").evaluate(el=>el.style.getPropertyValue("--surface-opacity")),"59.3%");
      for(const [key,value] of Object.entries({blur:5,menuGlass:25,menuBlur:8,sheetGlass:53,sheetBlur:11})){
        await page.locator("[data-look="+key+"]").evaluate((el,n)=>{
          el.value=String(n);el.dispatchEvent(new Event("input",{bubbles:true}));
        },value);
      }
      assert.equal(await page.locator("dialog").evaluate(el=>getComputedStyle(el).getPropertyValue("--surface-blur")),"11px");
      assert.equal(await page.locator(".dock").evaluate(el=>getComputedStyle(el).getPropertyValue("--surface-blur")),"8px");
      await tap("[data-ui=save-look]");
      await checkMore();
      assert.equal(profile.layout.look.glass,74);
      const opts=await page.evaluate(()=>{
        const app=document.querySelector("dom-application");
        return Object.fromEntries(new URL(app.phoneSettingsPath("settings"),location.href).searchParams);
      });
      assert.equal(opts.glass,"53");
      assert.equal(opts.blur,"11");
      assert.equal(profile.layout.look.menuGlass,25);
      assert.equal(await page.evaluate(()=>{
        const app=document.querySelector("dom-application");
        window.dispatchEvent(new Event("scroll"));
        app.refresh();
        const deferred=app.pendingRefresh && app.scrolling;
        document.dispatchEvent(new Event("scrollend"));
        return deferred && !app.scrolling && !app.pendingRefresh;
      }),true);
      assert.match(opts.solid,/^[0-9a-f]{6}$/);
      assert.match(opts.ink,/^[0-9a-f]{6}$/);
      assert.equal(await page.locator(".more-page [data-ui=family]").count(),0);
      await tap(".more-page [data-ui=advanced]");
      await page.locator(".more-extra [data-ui=family]").waitFor();
      const sheetColor=await verifySheet("extra");
      await tap("dialog [data-ui=updates]");
      await page.frameLocator("iframe[data-updates]").locator("#app").waitFor();
      assert.equal(await verifySheet("updates"),sheetColor);
      await back();await page.locator("dialog [data-ui=family]").waitFor();
      await back();await checkMore();
      await tap(".more-tiles [data-ui=service]");
      await page.locator(".desk-grid button").waitFor();
      assert.equal(await verifySheet("service"),sheetColor);
      await tap(".desk-grid button");
      await page.locator(".service-desk input").fill("мощность");
      await tap(".desk-grid button[data-group]:visible");
      await page.frameLocator("iframe[data-updates]").locator(".crow input").waitFor();
      await back();await page.locator(".desk-grid button[data-group]").waitFor();
      await back();await page.locator(".desk-grid button[data-index]").waitFor();
      await tap(".desk-grid button");
      await page.locator(".desk-grid button[data-group]").waitFor();
      await tap("dialog [data-ui=exit-sheet]");await checkMore();
      account="family";
      await page.reload();
      await page.locator('[data-widget="light.lamp"]').waitFor();
      assert.equal(await page.locator(".photo").count(),0);
      await page.locator('[data-ui=edit]').waitFor();
      await page.evaluate(()=>{
        const app=document.querySelector("dom-application");
        app.model={...app.h,devices:{lamp:{name:"Торшер"}}};
      });
      await page.waitForFunction(()=>document.querySelector("dom-application").inbox.some(n=>n.device==="lamp"));
      await page.reload();
      await page.locator('[data-widget="light.lamp"]').waitFor();
      assert.equal(logins,1);
      assert.deepEqual(await page.evaluate(()=>{
        const f=document.querySelector("dom-application").family;
        return [f.count,f.children];
      }),[4,2]);
      await page.locator('[data-widget="light.lamp"] [data-service]').first().tap();
      await page.waitForTimeout(100);
      assert.equal(commands.at(-1)?.domain,"light");
      await page.locator('[data-page="settings"]').tap();
      if(origin.startsWith("https:")){
        await page.evaluate(()=>window.domDisplay("light",false));
        await page.locator('.page[data-base="warm"] [data-mode="light"][aria-pressed=true]').waitFor();
        await page.evaluate(()=>window.domDisplay("auto",true));
        await page.locator('.page[data-base="graphite"] [data-mode="auto"][aria-pressed=true]').waitFor();
      }
      await tap(".more-page [data-ui=advanced]");
      assert.equal(await page.locator(".more-page [data-ui=service]").count(),0);
      await page.locator('[data-ui="subscribe"]').waitFor();
      await page.locator('[data-ui="server"]').waitFor();
      await page.locator('[data-ui="family"]').waitFor();
      await page.locator('[data-ui="app-version"]').waitFor();
      if(process.env.MORE_SCREEN){
        await page.waitForTimeout(500);
        await page.screenshot({path:process.env.MORE_SCREEN});
      }
      assert.equal(await page.locator('[data-ui="install"]').count(),0);
      await page.locator('[data-ui="licenses"]').tap();
      await verifySheet("about");
      await page.setViewportSize({width:384,height:406});
      await verifySheet("small");
      await page.setViewportSize({width:384,height:812});
      await page.locator("dialog").waitFor();
      await page.evaluate(()=>window.domBack());
      await page.locator('dialog [data-ui="logout"]').tap();
      await tap('[data-ui=confirm-logout]');
      await page.locator("#enter").waitFor();
      assert.equal(await page.evaluate(()=>localStorage.getItem("boilernaya.dom.session")),null);
      if(origin.startsWith("https:")){
        account="tester"; invitation=true;
        await page.goto(start);
        await page.locator("#enter").click();
        await page.waitForURL("**/boilernaya-android/bind?*");
        assert.equal(activationCount,1);
      }
      assert.deepEqual(errors,[]);
      console.log(origin,"OAuth, WebSocket, controls, relaunch and logout passed");
      await page.close();
    }
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
