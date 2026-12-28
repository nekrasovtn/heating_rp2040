// Initial setup with actual add-on JS, ingress-relative URLs and HA compiler.
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const path=require("node:path");
const {execFileSync}=require("node:child_process");
const root=path.join(__dirname,"../boilernaya/app");
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    const page=await browser.newPage({viewport:{width:320,height:780},hasTouch:true});
    page.setDefaultTimeout(4000);
    const errors=[],calls=[];
    page.on("pageerror",err=>errors.push(err.message));
    const state={app:{channel:"developer"},settings:{},files:{installed:"dev"},dom:{},connect:{enabled:false},
      ha:{entry:null,devices:{heating_device:{id:"board"}},options:{inactive_zones:["7"]},
          candidates:{weather:[],illuminance:[],percent:[],temperature:[],wind:[]},maps:{H:{},W:{},S:{},V:{}},states:{}},dashboards:[]};
    const base="https://home.test/api/hassio_ingress/mock/";
    await page.route(base+"**",r=>{
      const key=r.request().url().slice(base.length);
      if(!key)return r.fulfill({path:path.join(root,"static/index.html")});
      if(["static/hydraulics.js","static/appearance.js"].includes(key))return r.fulfill({path:path.join(root,key)});
      let data=key.startsWith("api/state")?state:{};
      if(key==="api/hydraulics"){
        const body=r.request().postDataJSON();
        calls.push(body.action);
        if(body.action==="preview"){
          data=JSON.parse(execFileSync("python3",["-c",
            "import json,sys,server,asyncio; from unittest.mock import AsyncMock; req=AsyncMock(content_type='application/json'); req.json.return_value=json.load(sys.stdin); res=asyncio.run(server.api_hydraulics(req)); assert res.status==200, res.text; print(json.dumps(json.loads(res.text)['data']))"],
            {cwd:root,input:JSON.stringify(body)}));
        }
      }
      if(key==="api/settings")calls.push(r.request().postDataJSON());
      return r.fulfill({json:{ok:true,data}});
    });
    await page.goto(base);
    await page.locator("#next").waitFor();
    await page.evaluate(()=>{
      step=2;
      draft.options.zone_names[1]="Спальня <b>тест</b>";
      draft.options.modules={ot:{on:true}};
      draft.options.system="modular";
      render();
    });
    const tap=s=>page.locator(s).first().tap();
    const preview=await page.evaluate(()=>{
      const previous=S.ha;
      const H={"binary_sensor/Котёл: запрос тепла 6":"binary_sensor.demand",
        "binary_sensor/Бойлер: приоритет активен 4":"binary_sensor.priority",
        "sensor/Мощность отопления 1: общая, %":"sensor.duty"};
      const B={wx_delta:"sensor.delta",wx_outdoor_ahead:"sensor.forecast"};
      const states={"binary_sensor.demand":{state:"on"},"binary_sensor.priority":{state:"on"},
        "sensor.duty":{state:"0"},"sensor.forecast":{state:"-7",attr:{через_часов:5}},
        "sensor.delta":{state:"-2",attr:{через_часов:5}}};
      S.ha={...previous,maps:{...previous.maps,H,B},states};
      try{return [overview(),secWeather()];} finally{S.ha=previous;}
    });
    assert.match(preview[0],/запрос ГВС/);
    assert.match(preview[0],/через 5 ч/);
    assert.match(preview[1],/Улица через 5 ч/);
    await tap("#next");
    await tap("[data-hy=start]");
    await tap("[data-value=gas]");
    await tap("[data-value=ot]");
    await tap("[data-value=mixed]");
    await tap("[data-hy=next]");
    assert.equal(await page.locator("[data-hy-zone]").count(),6);
    await tap('[data-hy-zone="2"]');
    await tap("[data-value=three_point]");
    await tap("[data-value=pumps]");
    await tap("[data-hy=next]");
    assert.match(await page.locator(".hy-error").innerText(),/внешний насос/);
    await tap("[data-hy=back]");
    await tap("[data-value=external]");
    await tap("[data-hy=next]");
    await tap("[data-hy=next]");
    await tap("[data-value=separate]");
    await tap("[data-value=modbus]");
    await tap("[data-hy=next]");
    await page.locator(".hy-map").waitFor();
    const map=await page.locator(".hy-map").innerText();
    for(const text of ["Спальня <b>тест</b>","OpenTherm","Тёплый пол","два насоса","Modbus"])
      assert.ok(map.includes(text),map);
    assert.ok(await page.locator(".hy").evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await tap("[data-hy=next]");
    assert.deepEqual(calls,["preview"]);
    await page.evaluate(()=>saveAll(true));
    assert.deepEqual(calls[1].hydraulic_change.plan.floor,[2]);
    assert.equal(calls[1].hydraulic_change.revision,"initial");
    assert.equal(calls[1].options.hydraulic_project,undefined);
    assert.equal(calls[1].devices.heating_device,"board");
    assert.equal(await page.evaluate(()=>{draft.devices.heating_device="";return [2,3,5,6].every(skipStep)&&!skipStep(4);}),true);
    assert.deepEqual(errors,[]);
    console.log("Hydraulics setup, topology, preview and staged settings passed");
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
