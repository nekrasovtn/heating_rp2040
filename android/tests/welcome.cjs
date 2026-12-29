// Exercise the packaged discovery UI, with the same callbacks as NsdManager.
const {chromium}=require("playwright");
const {execFileSync}=require("node:child_process");
const assert=require("node:assert/strict");
const apk=process.argv[2]||"android/build/unsigned.apk";
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    const p=await browser.newPage({viewport:{width:360,height:800},hasTouch:true});
    const errors=[];
    p.on("pageerror",e=>errors.push(e.message));
    p.setDefaultTimeout(4500);
    await p.route("**/*",route=>{
      const name=new URL(route.request().url()).pathname.slice(1);
      const contentType={"splash.html":"text/html","welcome-art.js":"text/javascript","inter.woff2":"font/woff2"}[name];
      return contentType?route.fulfill({contentType,body:execFileSync("unzip",["-p",apk,"assets/"+name])}):route.abort();
    });
    const shot=async n=>{
      assert(await p.locator("main").evaluate(e=>e.scrollWidth<=e.clientWidth+1));
      if(process.env.OUTPUT)await p.screenshot({path:process.env.OUTPUT+"/"+n+".png"});
    };
    await p.goto("https://assets.test/splash.html");
    assert(await p.locator("#manual").isHidden());
    await p.waitForTimeout(2100);
    await shot("welcome");
    await p.evaluate(()=>{for(let i=0;i<2;i++)found("http://homeassistant.local:8123");empty();});
    assert.equal(await p.locator("#homes button").count(),1);
    await p.waitForTimeout(430);
    await shot("found");
    await p.locator("#homes button").tap();
    assert(await p.locator("#trust").isVisible());
    await p.locator("#cancel").tap();
    assert(await p.locator("#search").isVisible());
    await p.reload();
    await p.evaluate(()=>empty());
    await p.locator("#retry").waitFor();
    await p.locator("#options").tap();
    await p.waitForTimeout(1000);
    await shot("manual");
    await p.locator("input").fill("http://192.168.1.15:8123");
    await p.locator("form button").tap();
    assert.match(await p.locator("#address").textContent(),/192\.168\.1\.15/);
    await p.evaluate(()=>back());
    assert(await p.locator("#manual").isVisible());
    await p.setViewportSize({width:800,height:360});
    await p.reload();
    await p.waitForTimeout(1100);
    await shot("landscape");
    assert.deepEqual(errors,[]);
    console.log("Discovery, manual entry and HTTP consent passed");
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
