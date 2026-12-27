(async()=>{
  const app=document.querySelector("dom-application");
  const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  const assert=(ok,msg)=>{if(!ok)throw new Error(msg)};
  const now=()=>performance.now();
  const median=values=>Math.round(values.sort((a,b)=>a-b)[values.length>>1]*100)/100;
  const counts={tiles:0,html:0,clone:0};
  const get=Object.getOwnPropertyDescriptor(Element.prototype,"innerHTML");
  const clone=Node.prototype.cloneNode,tile=app.tile;
  Object.defineProperty(Element.prototype,"innerHTML",{...get,set(html){
    counts.html++;
    get.set.call(this,html);
  }});
  Node.prototype.cloneNode=function(...args){counts.clone++;return clone.apply(this,args)};
  app.tile=function(...args){counts.tiles++;return tile.apply(this,args)};
  const reset=()=>{for(const key of Object.keys(counts))counts[key]=0};
  const seed=app.h.states["light.lounge"];
  const fixtures=Array.from({length:36},(_,i)=>{
    const id="light.test_"+i;
    app.h.states[id]={...seed,entity_id:id,attributes:{...seed.attributes,friendly_name:"Свет "+i}};
    return {id:"test-"+i,mode:"normal",room:"",entities:[{id}]};
  });
  const primary=[
    {id:"heating",mode:"normal",room:"",entities:[{id:"climate.bedroom"}]},
    {id:"lamp",mode:"normal",room:"",entities:[{id:"light.lounge"}]},
    {id:"air",mode:"normal",room:"",entities:[{id:"fan.purifier"}]},
    {id:"shade",mode:"normal",room:"",entities:[{id:"cover.large"}]}
  ];
  app.saved={...app.getLayout(),widgets:[...primary,...fixtures]};
  // Keep the 40-tile fixture stable across the two runs.
  app.h.states["climate.bedroom"].attributes.supported_features=1;
  app.render();
  await document.fonts.ready;
  await frame();await frame();
  const articles=()=>Array.from(app.main.querySelectorAll("article[data-widget]"));
  assert(articles().length===40,"fixture size");
  const first=articles()[0],sky=app.main.querySelector(".sky"),family=app.main.querySelector(".family-film canvas");
  const light=app.main.querySelector('[data-widget="lamp"]');
  const update=(id,attr,value)=>{
    const s=app.h.states[id];
    app.h.states[id]={...s,attributes:{...s.attributes,[attr]:value}};
    app.render();
  };
  const measure=(k,cb)=>{
    const ms=[];
    reset();
    for(let i=0;i<k;i++){
      const t=now();
      cb(i);
      ms.push(now()-t);
    }
    return {median:median(ms),...counts};
  };
  function geometry(el){
    const r=el.getBoundingClientRect();
    return [r.width,r.height,el.scrollHeight];
  }
  async function signature(text){
    const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));
    return Array.from(new Uint8Array(bytes), x=>x.toString(16).padStart(2,"0")).join("").slice(0,20);
  }
  const stats={size:articles().length,viewport:[innerWidth,innerHeight,devicePixelRatio]};
  stats.oneChange=measure(31,i=>update("light.lounge","brightness",50+i*3));
  assert(light.querySelector("input").value==="55","brightness update");
  assert(first===articles()[0] && light===articles()[1],"node identity");
  assert(sky && sky===app.main.querySelector(".sky") && family===app.main.querySelector(".family-film canvas"),"scene identity");
  const ms=[],copies=[],parses=[],show=[],build=[],paint=[];
  const dialog=app.sheet, originalShow=dialog.showModal;
  let start=0;
  dialog.showModal=function(){
    const t=now();
    build.push(t-start);
    const result=originalShow.call(this);
    show.push(now()-t);
    return result;
  };
  for(let i=0;i<9;i++){
    await frame();await frame();await frame();
    reset();
    const t=now();
    start=t;
    app.inspect("climate.bedroom");
    ms.push(now()-t);
    copies.push(counts.clone);parses.push(counts.html);
    assert(app.sheet.open && app.sheet.querySelector(".dial"),"inspect");
    await frame();await frame();
    paint.push(now()-t);
    app.sheet.close();
    await frame();
  }
  delete dialog.showModal;
  stats.open={median:median(ms),show:median(show),build:median(build),frames:median(paint),clone:median(copies),html:median(parses)};
  app.inspect("climate.bedroom");
  await frame();
  const dial=app.sheet.querySelector(".dial");
  stats.controls=await signature(app.sheet.innerHTML);
  stats.geometry=[geometry(app.sheet),geometry(dial)];
  stats.effects=app.sheet.getAnimations().map(anim=>anim.animationName);
  stats.backdrop=getComputedStyle(app.sheet,"::backdrop").backdropFilter;
  stats.motion=app.page.dataset.motion;
  stats.grid=await signature(articles().map(tile=>tile.outerHTML).join(""));
  stats.backgroundChange=measure(21,i=>update("light.lounge","brightness",100+i));
  assert(dial===app.sheet.querySelector(".dial"),"dialog identity");
  update("climate.bedroom","temperature",24.5);
  assert(dial.textContent.includes("24,5"),"dialog must update");
  app.sheet.close();
  await frame();await frame();
  const unchanged=articles()[8];
  app.pending.add("light.test_4");app.render();
  assert(unchanged.querySelector("button.toggle").disabled,"pending");
  app.pending.clear();app.render();
  assert(!unchanged.querySelector("button.toggle").disabled,"enabled");
  app.saved.widgets[8].title="Переименовано";
  app.render();
  assert(articles()[8].textContent.includes("Переименовано"),"updated label");
  const old=first.style.gridArea;
  app.saved.widgets[0].width="wide";
  app.render();
  assert(articles()[0].style.gridArea!==old,"width");
  app.saved.widgets.reverse();app.render();
  assert(articles()[0].dataset.widget==="test-35","new order");
  app.saved.look={glass:42,blur:6,sheetBlur:11};
  app.render();
  assert(app.page.style.getPropertyValue("--surface-blur")==="6px" &&
         app.page.style.getPropertyValue("--sheet-blur")==="11px","appearance");
  const before=app.main.innerHTML;
  app.render();
  assert(app.main.innerHTML===before,"unchanged output");
  update("light.lounge","brightness",51);
  app.inspect("light.lounge");
  const slider=app.sheet.querySelector("input[type=range]");
  assert(slider?.value==="20","initial brightness");
  slider.value="10";slider.dispatchEvent(new Event("input",{bubbles:true}));
  slider.blur();app.render();
  update("light.lounge","brightness",102);
  assert(slider.isConnected && slider.value==="40","updated slider");
  const box=app.sheet.getBoundingClientRect();
  assert(box.left>12 || box.top>12,"backdrop");
  for(const name of ["pointerdown","pointerup"])
    app.sheet.dispatchEvent(new PointerEvent(name,{clientX:5,clientY:5,button:0,pointerId:51,bubbles:true,composed:true,isPrimary:true}));
  for(let i=0;i<35 && app.sheet.open;i++)await frame();
  assert(!app.sheet.open,"backdrop dismiss");
  Object.defineProperty(Element.prototype,"innerHTML",get);
  Node.prototype.cloneNode=clone;
  app.tile=tile;
  return stats;
})()
