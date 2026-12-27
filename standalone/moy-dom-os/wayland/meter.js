// Sample only moving scroll offsets. Never average static seconds into a swipe.
(()=>{
  const meter=document.createElement("button"), details=document.createElement("div");
  meter.type="button";
  meter.id="moy-fps";
  meter.setAttribute("aria-label","Диагностика экрана");
  meter.style.cssText="position:fixed;left:8px;top:8px;z-index:2147483645;color:#b5efff;background:#0e1e32ec;border:1px solid #96daff4d;border-radius:12px;padding:8px 12px;font:600 13px Dom,system-ui;margin:0;touch-action:none;font-variant-numeric:tabular-nums";
  details.style.cssText="position:fixed;bottom:16%;left:50%;transform:translateX(-50%);z-index:2147483644;width:min(510px,84%);border:1px solid #779ecf88;background:#0b182ff7;color:#e3efff;border-radius:22px;padding:18px 22px;font:500 15px/1.6 Dom,system-ui;text-align:center;white-space:pre-line;overflow-wrap:anywhere;box-shadow:0 12px 30px #030e2433";
  meter.textContent="FPS · покой";
  details.hidden=true;
  document.body.append(meter,details);
  let sample=null,last="",timer,tracking;
  function end(){
    if(sample && sample.t-sample.start>=180 && sample.n>=2){
      const fps=Math.round(1000*sample.n/(sample.t-sample.start));
      meter.textContent="↕ "+fps+" FPS";
      last="Прокрутка  "+fps+" FPS   ·   пауза до "+Math.round(sample.max)+" мс";
    }
    sample=null;
  }
  window.addEventListener("scroll",e=>{
    if(e.target!==document)return;
    const t=e.timeStamp;
    if(sample && t>sample.t){
      sample.n++;
      sample.max=Math.max(sample.max,t-sample.t);
      sample.t=t;
    }else if(!sample){
      details.hidden=true;
      sample={t,start:t,n:0,max:0};
    }
    clearTimeout(timer);
    timer=setTimeout(end,240);
  },{passive:true});
  window.addEventListener("pointerdown",e=>{
    end();
    if(e.target!==meter)details.hidden=true;
  },true);
  meter.onpointerdown=e=>{
    const rect=meter.getBoundingClientRect();
    tracking={x:e.clientX,y:e.clientY,dx:e.clientX-rect.x,dy:e.clientY-rect.y,moved:false};
    meter.setPointerCapture(e.pointerId);
  };
  meter.onpointermove=e=>{
    const p=tracking;
    if(!p||Math.hypot(e.clientX-p.x,e.clientY-p.y)<6)return;
    p.moved=true;
    meter.style.left=Math.max(0,Math.min(innerWidth-meter.offsetWidth,e.clientX-p.dx))+"px";
    meter.style.top=Math.max(0,Math.min(innerHeight-meter.offsetHeight,e.clientY-p.dy))+"px";
  };
  meter.onpointercancel=()=>{tracking=null};
  meter.onpointerup=async()=>{
    const drag=tracking?.moved;
    tracking=null;
    if(drag)return;
    details.hidden=!details.hidden;
    if(details.hidden)return;
    details.textContent="Chromium  ·  Wayland";
    const d=await (await fetch("/stats")).json();
    const mode=v=>/^enabled/.test(v)?"GPU":/software|disabled/.test(v)?"CPU":"нет данных";
    const card=window.moyCardTimes;
    details.textContent=[
      "Chromium  ·  Wayland   /   "+d.width+"×"+d.height+"   "+(d.refresh/1000).toFixed(1)+" Гц",
      d.direct===true?"Прямой вывод DRM подтверждён":d.direct===false?"Композиция Wayland":"Прямой вывод пока не подтверждён",
      d.driver||"Драйвер не определён",
      "Композиция "+mode(d.compositing)+"   ·   Растр "+mode(d.raster),
      last||"Прокрутите страницу для замера",
      "FPS по событиям прокрутки за последний свайп",
      card?"Карточка   ·   разметка "+card[0]+" мс   ·   до кадра ≈ "+card[1]+" мс":""
    ].filter(Boolean).join("\n");
  };
})();
