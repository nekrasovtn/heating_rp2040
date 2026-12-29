// APK only. The launcher gets formatted measurements, never HA objects or credentials.
function widgetReadings(states,config,roomId,lightIds){
  const plants=equipmentFor(config,states),H=config?.maps?.H||{};
  const keys=Object.keys(states);
  const weather=states[available(states[config?.weather])?config.weather:keys.find(k=>k.startsWith("weather.")&&available(states[k]))];
  const outdoor=H["sensor/K1 Улица: температура"];
  const temp=(value,unit)=>{
    const c=degreesC(value,unit);
    return c==null?"":fmt(c)+"°";
  };
  const degrees=id=>numeric(states[id])?temp(states[id].state,states[id].attributes.unit_of_measurement):"";
  const sensors=keys.filter(k=>k.startsWith("sensor.")&&states[k].attributes?.device_class==="temperature"&&numeric(states[k]));
  const matches=(k,pattern)=>pattern.test(k+" "+(states[k].attributes.friendly_name||""));
  const outside=degrees(outdoor)||temp(weather?.attributes.temperature,weather?.attributes.temperature_unit)||degrees(sensors.find(k=>matches(k,/outside|outdoor|улиц|наруж/i)));
  const thermostats=keys.filter(k=>k.startsWith("climate.") && k!==plants.heat?.links.dhw && !matches(k,/бойлер|boiler|dhw|water.heater/i));
  const current=k=>available(states[k]) && states[k].attributes.current_temperature!=null;
  const room=roomId||thermostats.find(current)||thermostats[0];
  const s=states[room],a=s?.attributes||{};
  const indoor=sensors.find(k=>matches(k,/indoor|living.room|room.temp|гостин|в доме|воздух.*комнат/i) && !plants.heat?.ids.includes(k));
  const inside=degrees(plants.heat?.links.house)||(current(room)?temp(a.current_temperature,a.temperature_unit):"")||degrees(indoor);
  const lights=Array.isArray(lightIds)?lightIds:keys.filter(k=>k.startsWith("light."));
  const lit=lights.some(k=>states[k]?.state==="on");
  const sun=states["sun.sun"]?.state;
  const cards={home:{value:inside||outside||"—",label:inside?"В доме":outside?"На улице":"Мой дом",
    detail:outside&&inside?"Улица  "+outside:lit?"Свет включён":"",extra:"",
    hasRoom:!!s,lit,weather:weather?.state||"",night:sun==="below_horizon"?true:sun==="above_horizon"?false:null}};
  if(s)cards.room={label:String(a.friendly_name||"Термостат").slice(0,40),
    value:current(room)?temp(a.current_temperature,a.temperature_unit):"—",
    detail:!available(s)?"Нет связи":s.state==="off"?"Выключен":a.temperature==null?"Термостат":"Цель  "+temp(a.temperature,a.temperature_unit),
    extra:({heating:"Идёт нагрев",cooling:"Охлаждение",idle:"Ожидание"})[a.hvac_action]||""};
  for(const [key,p] of Object.entries(plants)){
    const view=plantView(p,states,false);
    const read=m=>plantReading(m,states).join(" ").replace(" °","°").trim();
    const fact=view.facts.find(m=>available(states[m[1]]));
    cards[key]={value:read(view.main).slice(0,20),detail:view.main?.[0]||view.status,
      extra:fact?fact[0]+"  "+read(fact):view.status,warn:!!view.warn,
      flame:states[p.links.flame]?.state==="on"};
    if(view.warn||key==="heat"||states[p.links.reg]?.state==="on"){
      cards[key].detail=view.status;
      cards[key].extra=view.main?.[0]||"";
    }
    const ratio=key==="septic"?view.utility?.ratio:
      ["ox","soft"].includes(key)&&numeric(states[p.links.resource])?+states[p.links.resource].state/100:null;
    if(ratio!=null)cards[key].progress=Math.round(clamp(ratio*100,0,100));
  }
  cards.home.extra=cards.heat?.detail||(lit && outside && inside?"Свет включён":"");
  return {cards,room,thermostats};
}

function widgetData(app){
  const extra=houseLampIds(app,app.getLayout().houseLights);
  return {...widgetReadings(app.h.states,app.plantConfig,window.domWidgetRoom,extra),extra};
}
DomApplication.prototype.queueWidgets=function(){
  if(!this.h?.user?.id || this.widgetTimer)return;
  if(!this.widgetListener){
    this.widgetListener=true;
    window.addEventListener("boilernaya-foreground",()=>this.queueWidgets());
    window.domVisitWidget=key=>{
      if(!this.h?.states||this.draft)return;
      if(this.sheet?.open)this.sheet.close();
      if(key==="home")this.navigate("home");
      else if(key==="room"){
        const {room}=widgetData(this);
        if(this.h.states[room])this.inspect(room);
      }else if(PLANT_NAMES[key])this.showEquipment(key);
    };
  }
  if(!window.domWidgets)return;
  this.widgetTimer=setTimeout(async()=>{
    this.widgetTimer=null;
    if(!window.domWidgets || this.offline || this.h?.connection?.connected===false || !this.isConnected || !this.h?.states || !this.h.user?.id)return;
    if(window.domWidgetOpen){
      window.domVisitWidget(window.domWidgetOpen);
      window.domWidgetOpen=null;
    }
    try{
      this.widgetSent=Date.now();
      const data=widgetData(this);
      await (await window.domSession).mail("snapshot",{cards:data.cards,extra:data.extra.slice(0,200),user:this.h.user.id});
    }catch{ /* Widget updates must never interrupt the HA screen. */ }
  },Math.max(450,(this.widgetSent||0)+2500-Date.now()));
};
DomApplication.prototype.widgetGallery=async function(){
  const bridge=await window.domSession;
  const info=await bridge.mail("widgets");
  if(this.modal!=="widgets" || !this.sheet.open)return;
  const {cards,thermostats,room}=widgetData(this);
  const tiles=Object.entries({home:"Живой дом",room:"Термостат",...PLANT_NAMES}).map(([key,title])=>{
    const row=cards[key];
    const art=key==="home"?scene(row.lit,row.weather,{night:!!row.night,x:505,y:45},{depth:row.weather.startsWith("snow")?.85:0}).split("</svg>")[0]+"</svg>":
      key==="room"?objectArt("climate","heat",{temperature:this.h.states[room]?.attributes.temperature},"wgRoom"):plantArt(key,"wg"+key,true,row?.flame,null,.5);
    return `<button data-ui="pin-widget" data-key="${key}" ${!row?"disabled":""}>
      <div>${art}${key==="home"?`<canvas width="720" height="338"></canvas><span class="wg-pane"><small>${esc(row.label)}</small>
        <strong>${esc(row.value)}</strong><small>${esc(row.detail)}</small></span>`:""}</div><b>${title}</b><small>${row?esc(row.value)+" · "+(key==="home"?"4 × 2":"2 × 2"):"Нет устройства"}</small></button>`;
  }).join("");
  this.showSheet("widgets","Виджеты",`<style>
    .wg-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;--machine:#71bdf0}
    .wg-grid button{display:grid;gap:4px;padding:12px;background:linear-gradient(145deg,#8ba3db25,#659fca0d);border:1px solid #92aed325;text-align:left;border-radius:20px}
    .wg-grid button:first-child{grid-column:span 2}.wg-grid button:first-child div{height:135px;border-radius:14px;overflow:hidden}
    .wg-grid button:first-child div{position:relative;width:100%;isolation:isolate}
    .wg-grid canvas{position:absolute;inset:0;width:100%;height:100%}
    .wg-grid .wg-pane{position:absolute;inset:0 auto 0 0;width:45%;display:flex;flex-direction:column;justify-content:center;align-items:start;
      padding:14px;gap:6px;color:white;background:linear-gradient(90deg,#0b192bd9,#0f243450);text-shadow:0 1px 5px #07132238}
    .wg-grid .wg-pane small{color:white;overflow:hidden;text-overflow:ellipsis;max-width:100%;white-space:nowrap}
    .wg-grid .wg-pane strong{font-size:clamp(22px,7vw,32px);font-weight:550;letter-spacing:-.05em}
    .wg-grid[data-surface=glass] .wg-pane{backdrop-filter:blur(8px)}
    .wg-grid[data-surface=solid] .wg-pane{background:#1b293e}
    .wg-grid[data-surface=clear] .wg-pane{background:linear-gradient(90deg,#071527bc,transparent)}
    .wg-grid div{height:76px}.wg-grid div svg{position:static;width:100%;height:100%;transform:none}
    .wg-grid small{font-size:12px}.wg-grid button:disabled{opacity:.55}
    </style>
    <small>Нажмите на виджет, чтобы добавить его на рабочий стол. Показания будут видны без входа в приложение.</small>
    <small id="wg-feedback" role="status"></small><div class="wg-grid">${tiles}</div>
    ${thermostats.length?`<label>Термостат на рабочем столе<select id="wg-room"><option value="">Автоматически</option>
      ${thermostats.map(k=>`<option value="${esc(k)}" ${window.domWidgetRoom===k?"selected":""}>${esc(this.nameOf(k))}</option>`).join("")}</select></label>`:""}
    <label>Фон карточек<select id="wg-surface">${options([["glass","Стекло с размытием сцены"],["clear","Полупрозрачный"],["solid","Плотный"]],info.surface||"glass")}</select></label>
    <label><input id="wg-people" type="checkbox" ${info.people!==false?"checked":""}> Жильцы во дворе</label>
    <button data-ui="family">Настроить жильцов дома</button>
    <label><input id="wg-motion" type="checkbox" ${info.motion!==false?"checked":""}> Движение облаков и осадков</label>
    <label><input id="wg-bg" type="checkbox" ${info.sync!==false?"checked":""}> Обновлять в фоне по HTTPS</label>
    ${room?"<small>Нажмите на температуру в виджете дома, чтобы открыть термостат.</small>":""}
    <small>Обновление примерно раз в 15 минут. Android может отложить проверку. По HTTP данные меняются только при открытии дома.</small>
    ${info.rear?`<h3>Задний экран · тест</h3><small>Показ только при открытом приложении. Выбирайте только встроенный задний дисплей телефона.</small>
      ${info.rear.map(d=>`<button data-ui="rear" data-key="${d.id}">Показать на «${esc(d.name)}»</button>`).join("")||"<p>HyperOS не предоставила доступный экран.</p>"}
      <button data-ui="rear" data-key="-1">Завершить показ</button>`:""}`);
  const grid=this.sheet.querySelector(".wg-grid");
  const preview=()=>{
    if(!grid.isConnected)return;
    grid.dataset.surface=this.sheet.querySelector("#wg-surface").value;
    const canvas=grid.querySelector("canvas");
    const [total,kids]=document.documentElement.dataset.household?.split(",").map(Number)||[0,0];
    const c=canvas.getContext("2d");
    c.clearRect(0,0,720,338);
    if(!this.sheet.querySelector("#wg-people").checked || !total)return;
    const count=Math.min(3,total);
    const adults=kids?Math.min(count-1,total-kids):count;
    const family=Object.assign(Object.create(GardenFamily.prototype),{c,moves:new Map(),time:.7,
      cold:cards.home.weather.startsWith("snow")||[0,1,11].includes(new Date().getMonth()),
      cast:Array.from({length:count},(_,id)=>({id,kid:id>=adults}))});
    family.cast.forEach(({id,kid})=>family.person(id,[501,573,416][id],[305,312,319][id],id===1?-1:1,kid?.99:1.23,id===1?"tea":"wave",1));
  };
  preview();
  this.sheet.querySelector("[data-ui=family]").addEventListener("click",()=>{
    window.addEventListener("boilernaya-family-closed",preview,{once:true});
  });
  for(const el of this.sheet.querySelectorAll("input[id^=wg-],select[id^=wg-]"))el.onchange=async()=>{
    preview();
    const read=id=>this.sheet.querySelector("#wg-"+id);
    const room=read("room")?.value||"";
    const result=await bridge.mail("widgetPrefs",{room,motion:read("motion").checked,sync:read("bg").checked,
      surface:read("surface").value,people:read("people").checked});
    if(result.ok){
      window.domWidgetRoom=room;
      if(window.domWidgets)this.queueWidgets();
      if(el.id==="wg-room")this.widgetGallery();
    }
    else this.note("Не удалось сохранить настройки");
  };
};
DomApplication.prototype.widgetAction=async function(action,key){
  const bridge=await window.domSession;
  const data=widgetData(this);
  if(!this.offline)await bridge.mail("snapshot",{cards:data.cards,extra:data.extra.slice(0,200),user:this.h.user.id});
  const result=await bridge.mail(action,{key});
  if(!result.ok){
    const status=this.sheet.querySelector("#wg-feedback");
    if(status){
      status.textContent=action==="rear"?"Экран недоступен":"Удерживайте рабочий стол → Виджеты → Мой дом";
      status.scrollIntoView({block:"center"});
    }
  }
  else {window.domWidgets=true;this.queueWidgets();}
};
window.domBackgroundWidgets=(vault,user,states,config,layout)=>{
  const manual=layout?.houseLights;
  // An explicitly empty list means no lamps. A missing or stale automatic
  // selection should still include lights added since the last foreground visit.
  const cached=window.domWidgetLights;
  const ids=Array.isArray(manual)?houseLampIds({
    h:{states},plants:equipmentFor(config,states),plantConfig:config,entities:{},devices:{},
    nameOf:id=>states[id]?.attributes.friendly_name||id
  },manual):layout?[...new Set([...(cached||[]).filter(k=>!k.startsWith("light.")),
    ...Object.keys(states).filter(k=>k.startsWith("light."))])]:cached;
  const {cards}=widgetReadings(states,config,window.domWidgetRoom,ids);
  return vault.mail("snapshot",{cards,user:user.id});
};
