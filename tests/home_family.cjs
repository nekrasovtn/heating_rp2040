// Weather replay, family choreography and lifecycle in the actual Android bundle.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const path = require("node:path");
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {
    const page=await browser.newPage({hasTouch:true,deviceScaleFactor:2,viewport:{width:390,height:840}});
    page.setDefaultTimeout(4000);
    const errors=[];
    page.on("pageerror",err=>errors.push(err.message));
    page.on("console",m=>{if(m.type()==="error")console.error(m.text());});
    await page.clock.setFixedTime(new Date(2026,11,20,16,30));
    await page.route("https://house.test/**",r=>r.fulfill({contentType:"text/html",body:'<style>body{margin:0}</style><dom-application></dom-application>'}));
    await page.goto("https://house.test/");
    const script=execFileSync("python3",["-c","import server,sys;sys.stdout.buffer.write(server.dom_bundle(android=True))"],
      {cwd:path.join(__dirname,"../boilernaya/app"), encoding:"utf8"});
    await page.addScriptTag({type:"module",content:script});
    await page.evaluate(async()=>{
      await customElements.whenDefined("dom-application");
      const dom=window.dom=document.querySelector("dom-application");
      dom.configure({standalone:true});
      const states={
        "weather.local":{state:"sunny",attributes:{temperature:-7,wind_speed:3}},
        "sensor.out":{state:"2",attributes:{unit_of_measurement:"°C"}},
        "light.lamp":{state:"on",attributes:{friendly_name:"Торшер"}}
      };
      dom.weather="weather.local";
      dom.saved={widgets:[]};
      window.queries=[];
      dom.model={states,user:{id:"tester",is_admin:true},callWS:async m=>{
        const id=m.entity_ids?.[0];
        if(m.type!=="history/history_during_period" || !["weather.local","sensor.out"].includes(id))return new Promise(()=>{});
        queries.push(id);
        const t=Date.now()/1000;
        return {[id]:id==="weather.local"?
          [{lu:t-96*3600,s:"snowy",a:{temperature:-4}},{lu:t-48*3600,s:"sunny",a:{temperature:-7}}]:
          [{lu:t-96*3600,s:"-4"},{lu:t-48*3600,s:"2"}]};
      }};
    });
    await page.waitForFunction(()=>dom.family?.visible && dom.garden.depth>.8);
    await page.evaluate(()=>{
      dom.plantConfig={maps:{H:{"sensor/K1 Улица: температура":"sensor.out"}}};
      dom.render();
    });
    await page.waitForFunction(()=>dom.garden.depth<.9 && dom.family.temp===2);
    const thaw=await page.evaluate(()=>({depth:dom.garden.depth,pool:dom.garden.pool,queries}));
    assert.ok(thaw.depth>.72 && thaw.pool>.05,JSON.stringify(thaw));
    assert.deepEqual(thaw.queries,["weather.local","sensor.out"]);
    const summary=page.locator(".summary");
    const shoot=async name=>{
      if(process.env.SHOTS)await summary.screenshot({path:path.join(process.env.SHOTS,name+".png")});
    };
    const scene=async(kind,state,temp,depth,month=11,hour=14,t=12,wind=4)=>{
      await page.clock.setFixedTime(new Date(2026,month,21,hour));
      const activity=await page.evaluate(({state,temp,depth,t,wind})=>{
        Object.assign(dom.garden,{state,temp,at:Date.now(),depth,pool:state==="rainy"?.55:temp>0 && depth?.18:0});
        dom.h.states["weather.local"]={state,attributes:{temperature:temp,wind_speed:wind,wind_speed_unit:"m/s"}};
        dom.h.states["sensor.out"].state=String(temp);
        dom.render();
        dom.family.draw(t);
        return dom.family.activity;
      },{state,temp,depth,t,wind});
      assert.equal(activity,kind);
    };
    const motion=await page.evaluate(()=>{
      const f=dom.family;
      let turn=0,steps=0,previous;
      for(let n=0;n<8*60;n++){
        f.draw(n/60);
        const pose=f.moves.get(1);
        if(!pose || pose.inside)continue;
        if(previous)turn=Math.max(turn,Math.abs(pose.face-previous.face));
        if(pose.walk>.6)steps++;
        previous=pose;
      }
      return {turn,steps};
    });
    assert.ok(motion.steps>50 && motion.turn>0 && motion.turn<.35,JSON.stringify(motion));
    await page.emulateMedia({reducedMotion:"reduce"});
    await page.waitForFunction(()=>!dom.family.frame);
    await scene("shovel","sunny",2,thaw.depth);
    await shoot("thaw");
    await scene("shovel","snowy",-2,.96);
    assert.ok(await page.locator(".banks g[transform]").count()>=5);
    // One project stage per day even across foreground events.
    const visit=(index,seconds)=>page.evaluate(([v,t])=>{
      const f=dom.family;
      f.begin(); f.draw(1,v); f.draw(t,v);
      return f.plan.story;
    },[index,seconds]);
    assert.equal(await page.evaluate(()=>dom.family.life.started?.story || (dom.family.life.tree && "decorate")),"decorate");
    assert.equal(await visit(1,37),"sculpt");
    assert.ok(await page.evaluate(()=>dom.family.life.tree));
    await shoot("tree");
    assert.ok(await page.evaluate(()=>JSON.parse(localStorage.getItem(dom.garden.key)).snowman>.9));
    await shoot("snowman");
    assert.equal(await visit(7,16),"repair");
    await shoot("repair");
    await page.evaluate(()=>{for(let t=16;t<40;t+=.25)dom.family.draw(t,7);});
    assert.equal(await visit(4,11),"birds");
    assert.equal(await visit(10,12),"repair");
    await shoot("lost-hat");
    const day=async n=>{
      await page.clock.setFixedTime(new Date(2026,11,n,14));
      await page.evaluate(()=>dom.render());
    };
    await day(22);
    assert.equal(await visit(0,6),"pile");
    await day(23);
    assert.equal(await visit(1,41),"shape");
    assert.equal(await page.evaluate(()=>dom.family.life.hill),2);
    assert.equal(await visit(5,13),"slide");
    await shoot("slide");
    assert.equal(await visit(3,22),"ski");
    assert.ok(await page.evaluate(()=>dom.family.life.away && dom.family.next>800));
    assert.deepEqual(await page.evaluate(()=>{
      const f=dom.family;
      f.begin();f.draw(1);
      const back=f.run.trip.back;
      f.draw(22);
      return [back,!!f.life.away];
    }),[true,false]);
    assert.equal(await visit(8,18),"sled");
    assert.ok(await page.evaluate(()=>{
      const f=dom.family;
      f.draw(918); const back=f.run.trip.back;
      f.draw(936);
      return back && !f.life.away;
    }));
    await scene("evening","clear-night",-6,.9,11,23);
    assert.deepEqual(await page.evaluate(()=>{
      const f=dom.family;
      const pair=f.plan.cast;
      if(pair.some(a=>a.kid))throw Error("Child out at night");
      const story=f.plan.story;
      for(const [t,act] of [[14,"toast"],[19,"sip"],[58,"talk"],[95.8,"toast"]]){
        f.draw(t);
        if(f.next || f.moves.get(0)?.act!==act)throw Error("Dinner cue "+t);
      }
      f.draw(120);
      if(f.next!==22)throw Error("Window overlaps dinner");
      f.draw(721+22);
      if(f.plan.story!=="scope")throw Error("Missing stargazing");
      if(f.moves.get(1).act!=="focus")throw Error("Second observer did not take over");
      f.draw(302+18);
      const next=f.plan.story;
      document.documentElement.dataset.household="2,1";
      dom.render();
      f.draw(10);
      if(f.plan.story==="dinner")throw Error("Dinner needs two adults");
      const count=f.plan.group;
      document.documentElement.dataset.household="3,1";
      dom.render();
      f.draw(10);
      return [story,pair.length,next,count];
    }),["dinner",2,"lantern",1]);
    await shoot("evening");
    await page.evaluate(()=>{dom.h.states["light.lamp"].state="off";});
    await scene("rest","clear-night",-6,.9,11,23);
    assert.equal(await page.evaluate(()=>{
      const f=dom.family;
      f.moves.clear(); f.draw(1);
      return !!f.frame || !!f.moves.size;
    }),false);
    await page.evaluate(()=>{dom.h.states["light.lamp"].state="on";});
    await scene("inside","lightning",17,0,6,23,3);
    await page.evaluate(()=>{
      const f=dom.family;
      for(const [v,i,x,feet] of [[0,0,467,265],[4,1,293,250]]){
        f.moves.clear();f.draw(3,v);
        const pose=f.moves.get(i);
        if(!pose?.inside || Math.abs(pose.x-x)>1 || Math.abs(pose.y-feet)>1)
          throw Error("Unexpected floor projection "+JSON.stringify(pose));
        const pixels=f.c.getImageData((x-9)*2,164,36,64).data;
        if(pixels.some(v=>v))throw Error("Figure visible below windowsill");
      }
    });
    await scene("inside","sunny",24,0,6,14,12,16);
    await scene("mow","sunny",21,0,6);
    await shoot("lawn");
    await page.evaluate(()=>{
      const f=dom.family;
      f.draw(0);
      // The solid pier at the right edge of the glazing obscures this pass.
      if(f.c.getImageData(650*2,(182-146)*2,12,136).data.some(v=>v))
        throw Error("Resident visible through the column");
    });
    await page.evaluate(()=>{
      const f=dom.family;
      for(const t of [12,52,84]){
        f.draw(721+t);
        if(f.plan.story!=="grill" || f.next || f.moves.get(0).t!==t)throw Error("Grill stopped early");
      }
      f.draw(721+105);
      if(f.next!==22)throw Error("Grill did not end");
    });
    assert.equal(await page.evaluate(()=>dom.family.life.started.story),"plant");
    for(const [i,name] of ["water","assemble","inflate"].entries()){
      await page.clock.setFixedTime(new Date(2026,6,22+i,14));
      await page.evaluate(()=>dom.render());
      assert.equal(await visit(0,45),name);
    }
    assert.equal(await visit(1,17),"bounce");
    await shoot("bounce");
    assert.equal(await visit(3,6),"bike");
    await shoot("bike");
    assert.equal(await visit(9,17),"swim");
    await shoot("swim");
    await scene("splash","rainy",17,0,5);
    await shoot("puddles");
    await scene("leaves","partlycloudy",10,0,9);
    await shoot("leaves");
    await scene("play","sunny",5,0);
    assert.equal(await page.locator(".banks g[transform]").count(),0);
    await shoot("dry");
    // Reopen after two warm days with only local data and an unavailable Recorder.
    const fallback=await page.evaluate(async()=>{
      const key=dom.garden.key;
      const at=Date.now()-48*3600000;
      localStorage.setItem(key,JSON.stringify({...dom.garden,at,saved:at,state:"snowy",temp:-6,depth:.95}));
      dom.garden=null;
      dom.h.callWS=async()=>{throw Error("Recorder disabled");};
      dom.h.states["sensor.out"].state="3";
      dom.render();
      await new Promise(resolve=>requestAnimationFrame(resolve));
      return {temp:dom.garden.temp,depth:dom.garden.depth};
    });
    assert.ok(fallback.temp===3 && fallback.depth>.6 && fallback.depth<.75);
    await page.evaluate(()=>{
      dom.garden.depth=.2;
      dom.garden.model=2;
      localStorage.setItem(dom.garden.key,JSON.stringify(dom.garden));
      dom.garden=null;
      dom.render();
    });
    assert.ok(await page.evaluate(()=>dom.garden.depth>.7 && dom.garden.model===3));
    await page.locator(".house-open").tap();
    await page.locator('[data-ui="snow-cover"]').tap();
    await page.locator('[data-ui="set-snow"][data-level="2"]').tap();
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem(dom.garden.key)).depth),.78);
    // Exercise the underlying cast rotation independently of travel and projects.
    const groups=await page.evaluate(()=>{
      const f=dom.family;
      const result=[];
      f.life.hill=0;
      f.life.tree=false;
      f.festive=false;
      f.life.snowDay=f.day;
      for(const size of ["0,0","1,0","2,1","3,0","3,1","5,2","12,4"]){
        document.documentElement.dataset.household=size;
        dom.render();
        const seen=new Set(),kids=new Set();
        for(const start of [0,302,721,1382,1801,2160,2462]){
          f.moves.clear();
          f.life.tree=true;
          f.life.snowDay=f.day;
          f.festive=false;
          const active=new Set();
          for(const at of [.4,3.8,7.2,12,16,19,30,39,44]){
            f.draw(start+at);
            if(!f.count)continue;
            for(const [slot,pose] of f.moves){
              if(!pose.inside && pose.act)active.add(slot);
            }
            for(const a of f.cast.filter(Boolean)){
              seen.add(a.id);if(a.kid)kids.add(a.id);
            }
          }
          if(f.count && active.size!==f.plan.group)throw Error("Idle resident "+size+" "+start);
        }
        result.push([seen.size,kids.size]);
      }
      f.garden.snowman=0;
      f.draw(75);
      if(f.next<=0 || f.c.getImageData(0,0,f.canvas.width,f.canvas.height).data.some(v=>v))throw Error("Yard should be empty");
      return result;
    });
    assert.deepEqual(groups,[[0,0],[1,0],[2,1],[3,0],[3,1],[5,2],[12,4]]);
    const stories=await page.evaluate(()=>{
      document.documentElement.dataset.household="3,1";
      dom.render();
      const f=dom.family;
      const stories=new Set(),sizes=new Set(),leaders=new Set();
      for(const season of ["shovel","mow","leaves","play","splash","build"]){
        f.activity=season;
        for(let v=0;v<18;v++){
          const start=Math.floor(v/3)*1080+[0,302,721][v%3];
          if(v%5===3)continue; // departure and return tested above
          f.festive=false;
          f.life.snowDay=f.day;
          f.draw(start+15);
          const plan=f.plan;
          if(plan.cast[0].kid)throw Error("Child operating equipment");
          if(plan.group===1)leaders.add(plan.cast[0].id);
          sizes.add(plan.group);
          stories.add(plan.story);
          f.draw(start+18);
          if(f.plan!==plan)throw Error("Story changed mid-outing");
        }
      }
      return {names:[...stories],sizes:[...sizes].sort(),leaders:leaders.size};
    });
    assert.deepEqual(stories.sizes,[1,2,3]);
    assert.equal(stories.leaders,2);
    for(const name of ["birds","tea","photo","ball","snowballs","lawn","clear","rake","rain"])
      assert.ok(stories.names.includes(name),name);
    await page.emulateMedia({reducedMotion:"no-preference"});
    await page.evaluate(()=>{
      const run=dom.familyRun;
      run.start=performance.now()-90000;
      window.dispatchEvent(new Event("boilernaya-foreground"));
      if(run.start==null || dom.family.clock()>1)throw Error("Return to app did not start an outing");
      const start=run.start;
      window.dispatchEvent(new Event("boilernaya-foreground"));
      dom.render();
      if(run.start!==start)throw Error("Duplicate outing on redraw");
      dom.family.clock=()=>dom.family.run.delay+150;
      dom.family.schedule();
    });
    await page.waitForFunction(()=>dom.family.sleep && !dom.family.frame);
    await page.evaluate(()=>{
      window.oldFamily=dom.family;
      dom.main.querySelector(".summary").style.display="none";
    });
    await page.waitForFunction(()=>!dom.family.frame && !dom.family.sleep && !dom.family.visible);
    await page.evaluate(()=>dom.main.querySelector(".summary").style.display="");
    await page.waitForFunction(()=>dom.family.sleep && !dom.family.frame);
    // Keep an already decorated tree visible through the last holiday.
    // The following visit takes it down even if another task is pending.
    await page.emulateMedia({reducedMotion:"reduce"});
    await page.clock.setFixedTime(new Date(2027,0,14,13));
    await page.evaluate(()=>{
      dom.garden.depth=.9;
      dom.render();
      const f=dom.family;
      f.life.tree=true;
      f.saveLife();
      f.draw(0,0,true);
      if(f.project()==="packTree" || !f.c.getImageData(1260,140,45,90).data.some(x=>x))
        throw Error("Tree missing during holidays");
    });
    await page.clock.setFixedTime(new Date(2027,0,15,13));
    await page.evaluate(()=>{
      dom.render();
      const f=dom.family;
      f.begin();f.draw(2);
      if(f.plan.story!=="packTree")throw Error("Tree removal did not start");
      f.draw(48);
      if(f.life.tree || JSON.parse(localStorage.getItem(f.run.storage)).tree)
        throw Error("Tree removal did not persist");
      const rnd=Math.random;
      try{
        const sequence=[];
        for(const value of [0,0,.99,.99,.99,0]){
          Math.random=()=>value;
          if(!sequence.length)f.life.streak=0;
          f.begin();
          sequence.push(f.run.delay===0);
        }
        if(sequence.join()!=="true,true,false,false,true,true")throw Error("Unexpected cadence "+sequence);
        if(f.life.streak!==2)throw Error("Missing session history");
        f.life.away={kind:"bike",ids:[0],at:Date.now(),household:f.count+"/"+f.children};
        f.begin();
        if(f.run.delay)throw Error("Return delayed on quiet visit");
        f.draw(0);f.draw(6);
        const remote=f.moves.get(0).x;
        f.draw(17);
        if(remote>=200 || f.moves.get(0).x<=390)throw Error("Return path did not reach house");
        f.draw(21);
        if(f.life.away)throw Error("Trip still active");
      }finally{Math.random=rnd;}
    });
    await page.evaluate(()=>dom.remove());
    assert.equal(await page.evaluate(()=>oldFamily.visible || !!dom.family),false);
    assert.deepEqual(errors,[]);
    console.log("Home family passed",thaw);
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
