// Mobile equipment pages, with the same mapped entities as the HA dashboards.
function loadFraction(id,max,states){
  return numeric(states[id]) && numeric(states[max]) && +states[max].state>0?states[id].state/states[max].state:null;
}
function powerPicker(app,p){
  const id=p?.links.level,s=app.h.states[id];
  if(!s)return "";
  const disabled=!available(s)||app.offline||app.pending.has(id);
  return `<div class="power-picker"><h3>Мощность котла</h3><small>Ступень для расчёта энергии</small>
    <div class="segments">${(s.attributes.options||[]).map(option=>`<button data-entity="${esc(id)}" data-service="select_option" data-args="${esc(JSON.stringify({option}))}" aria-pressed="${s.state===option}" ${disabled?"disabled":""}>${esc(option)}</button>`).join("")||esc(app.status(s))}</div></div>`;
}
function spark(app,id,hours=24,target=null){
  if(!numeric(app.h.states[id]))return "";
  const key=hours+":"+id;
  app.requests.set(key,{id,hours});
  const cached=app.historyCache.get(key),points=cached?.points||[];
  if(!points.length)return `<small>${cached?.ready||cached?.error?"Нет истории":"Загрузка истории…"}</small>`;
  return plot([...points,[Date.now(),+app.h.states[id].state]],hours,"line","curve"+(++app.uid),{unit:app.h.states[id].attributes.unit_of_measurement,target});
}
function meterBars(app,p){
  const l=p.links,states=app.h.states;
  return `<div class="meters">${[["С полуночи",l.today,l.max,l.warn],["За последний час",l.hour,l.hourMax,l.hourWarn],["Скользящие 24 ч",l.rolling,l.max,l.warn]].map(([label,id,max,warn])=>{
    if(!states[id])return "";
    const ratio=loadFraction(id,max,states),limit=loadFraction(warn,max,states);
    return `<button data-details="${esc(id)}"><span class="row spread">${label}<b>${esc(app.status(states[id]))}${ratio!=null?" / "+esc(app.status(states[max])):""}</b></span>
      ${ratio==null?"":`<span class="meter"><i style="width:${clamp(ratio*100,0,100)}%;background:${ratio>=1?"#ea7151":limit!=null&&ratio>=limit?"#f7ad52":"#45b79c"}"></i>${limit!=null?`<em style="left:${clamp(limit*100,0,100)}%"></em>`:""}</span>`}</button>`;
  }).join("")}</div>`;
}
function utilityDetails(app,p,utility){
  const l=p.links,states=app.h.states,water=p.key==="septic";
  const history=water?[l.hour,l.today,l.rolling]:[l.house,l.power,l.day,l.boilerDay];
  const id=history.find(k=>numeric(states[k]));
  const label=p.metrics.find(m=>m[1]===id)?.[0];
  const title=id===l.house?"Мощность дома":water?"Сброс · "+label:label;
  const chart=id?`<button class="system-chart" data-reading="${esc(id)}" style="--tone:${p.accent}"><span class="row spread">${esc(title)} ›<b>${esc(app.status(states[id]))}</b></span>${spark(app,id)}</button>`:"";
  let info="";
  if(water){
    const value=utility.remaining;
    if(value!=null)info=`<div class="row spread">${value<0?"Сверх нормы за день":"До дневного лимита"}<b>${fmt(Math.abs(value))} л</b></div>`;
    info+=meterBars(app,p);
  }else{
    if(utility.ratio!=null){
      const other=states[l.day].state-states[l.boilerDay].state;
      info=`<div class="usage-share"><small>Расход с полуночи · кВт·ч</small>
        <div class="row spread"><b>Котёл · ${fmt(states[l.boilerDay].state)}</b><b>Остальное · ${fmt(other)}</b></div>
        <span class="meter"><i style="width:${utility.ratio*100}%"></i></span></div>`;
    }
    const phases=states[l.power]?.attributes?.фазы_кВт;
    if(Array.isArray(phases) && phases.length>1 && phases.some(Number.isFinite))
      info+=`<div class="usage-share"><small>Мощность котла по фазам · кВт</small><span class="row spread">${phases.map((v,i)=>`<b>L${i+1} · ${Number.isFinite(v)?fmt(v):"—"}</b>`).join("")}</span></div>`;
  }
  return `<div class="utility-details">${info}${chart}${water?"":powerPicker(app,app.plants.heat)}</div>`;
}
function plantPage(app){
  const plants=app.plants,states=app.h.states,heat=plants.heat;
  const {B={}}=app.plantConfig?.maps||{};
  const pages=[["heat","Отопление"],["water","Вода"],["energy","Энергия"],["vent","Воздух"]];
  const tab=app.systemTab||"heat";
  const nav=`<nav class="system-tabs">${pages.map(([id,label])=>`<button data-system-tab="${id}" aria-pressed="${tab===id}">${label}</button>`).join("")}</nav>`;
  if(tab!=="energy"){
    if(!app.plantConfig?.maps)return nav+'<div class="blank">Нет данных от интеграции «Бойлерная». Проверьте подключение к HA.</div>';
    const kind=({heat:"heating",water:"water",vent:"ventilation"})[tab];
    return nav+`<dom-home-systems data-kind="${kind}"></dom-home-systems>`;
  }
  const ids=new Set(Object.values(plants).flatMap(p=>p.ids));
  const open=(p)=>`<button class="system-face" data-plant="${p.key}" style="--machine:${p.accent}">${plantFace(p,states,app.offline,"system-"+p.key,null,"normal")}</button>`;
  const readings=items=>`<div class="system-readings">${items.filter(([,id])=>states[id]).map(m=>{
    const [n,u]=plantReading(m,states);ids.add(m[1]);
    return `<button data-details="${esc(m[1])}"><small>${esc(m[0])}</small><strong>${esc(n)} ${esc(u)}</strong></button>`;
  }).join("")}</div>`;
  const chart=(title,id)=>numeric(states[id])?`<button class="system-chart" data-details="${esc(id)}"><span class="row spread">${title}<b>${esc(app.status(states[id]))}</b></span>${spark(app,id)}</button>`:"";
  let html="";
  if(plants.energy){
    const e=plants.energy,main=plantView(e,states,app.offline).main;
    html=open(e)+chart("Мощность дома",B.house_power)+chart("Мощность котла",heat?.links.power)+
      readings(e.metrics.filter(m=>m!==main && ![e.links.house,e.links.power].includes(m[1])))+powerPicker(app,heat);
  }
  app.watched.push(...ids);
  return nav+`<div class="system-page">${html||'<div class="blank">Нет данных. Проверьте подключение этого оборудования в «Бойлерной».</div>'}</div>`;
}

function scenarioSteps(app,id){
  const domain=domainOf(id),a=app.h.states[id]?.attributes||{};
  if(["scene","script"].includes(domain))return [["turn_on","Запустить"]];
  if(domain==="vacuum")return [["start","Уборка",8192],["pause","Пауза",4],["return_to_base","На базу",16]].filter(v=>a.supported_features&v[2]);
  if(domain==="climate")return [...((a.supported_features&1)?[["set_temperature","Задать температуру"]]:[]),
    ...(a.hvac_modes||[]).map(mode=>["mode:"+mode,STATE[mode]||mode])];
  if(domain==="cover")return [["open_cover","Открыть"],["close_cover","Закрыть"]];
  if(TOGGLE.has(domain))return [["turn_on","Включить"],["turn_off","Выключить"],["toggle","Переключить"]];
  return [];
}
function compose(app){
  const model=app.composer;
  const ids=Object.keys(app.h.states).filter(k=>!isLauncher(k) && scenarioSteps(app,k).length).sort((a,b)=>app.nameOf(a).localeCompare(app.nameOf(b),"ru"));
  const devices=[["","Выберите устройство"],...ids.map(id=>[id,app.nameOf(id)+(app.roomOf(id)?" · "+app.roomName(app.roomOf(id)):"")]),["wait","Пауза между действиями"]];
  app.showSheet("compose","Новый сценарий",`<label>Название<input data-script-title maxlength="60" placeholder="Например, Доброе утро" value="${esc(model.title)}"></label>
    ${model.steps.map(({id,action,value},i)=>{
      const a=app.h.states[id]?.attributes||{};
      return `<div data-step="${i}" class="step"><div class="row spread"><strong>Шаг ${i+1}</strong><div class="row">
      ${i?btn("earlier","up","Переместить выше"):""}${model.steps.length>1?btn("drop-step","close","Удалить шаг"):""}</div></div>
      <select aria-label="Устройство" data-part="id">${options(devices,id)}</select>
      ${id && id!=="wait"?`<select aria-label="Действие" data-part="action">${options(scenarioSteps(app,id),action)}</select>`:""}
      ${action==="set_temperature"||id==="wait"?`<label>${id==="wait"?"Пауза, секунд":"Температура, °"}<input data-part="value" type="number" required min="${id==="wait"?1:Number(a.min_temp??5)}" max="${id==="wait"?3600:Number(a.max_temp??35)}" step="${id==="wait"?1:Number(a.target_temp_step||.5)}" value="${esc(value)}"></label>`:""}</div>`;
    }).join("")}
    <button data-ui="add-step" ${model.steps.length>=20?"disabled":""}>${icon("add")} Добавить шаг</button>
    <small>Сохранится в Home Assistant. Действия выполняются по порядку при запуске сценария.</small>
    <div role="status"></div><button class="primary" data-ui="save-script">Создать</button>`);
}
function changeStep(app,el){
  if(el.hasAttribute("data-script-title")){app.composer.title=el.value;return;}
  const step=app.composer.steps[+el.closest("[data-step]").dataset.step];
  const k=el.dataset.part;
  step[k]=el.value;
  if(k==="value")return;
  if(k==="id")step.action=scenarioSteps(app,step.id)[0]?.[0]||"";
  step.value=step.id==="wait"?60:app.h.states[step.id]?.attributes?.temperature??21;
  compose(app);
}
async function saveScript(app,button){
  const h=app.h,model=app.composer,alias=model.title.trim(),notice=app.sheet.querySelector("[role=status]");
  if(!h.user?.is_admin || app.offline || !h.fetchWithAuth){notice.textContent="Нужны связь с HA и права администратора.";return;}
  if(!alias){notice.textContent="Введите название сценария";return;}
  for(const field of app.sheet.querySelectorAll("input"))if(!field.reportValidity())return;
  const sequence=[];
  for(const {id,action,value} of model.steps){
    if(id==="wait"){sequence.push({delay:{seconds:+value}});continue;}
    if(!id || !h.states[id] || !scenarioSteps(app,id).some(([svc])=>svc===action)){notice.textContent="Проверьте устройство и действие в каждом шаге";return;}
    const mode=action.startsWith("mode:");
    const cmd={action:domainOf(id)+"."+(mode?"set_hvac_mode":action),target:{entity_id:id}};
    if(mode)cmd.data={hvac_mode:action.slice(5)};
    if(action==="set_temperature")cmd.data={temperature:+value};
    sequence.push(cmd);
  }
  button.disabled=true;
  const path="/api/config/script/config/"+model.key;
  try{
    const existing=await h.fetchWithAuth(path,{cache:"no-store"});
    if(existing.status!==404 || h.states["script."+model.key])throw Error("Не удалось проверить свободное имя в HA. Обновите список.");
    if(app.h.user.id!==h.user.id||app.modal!=="compose"||model!==app.composer)return;
    const r=await h.fetchWithAuth(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({alias,sequence,mode:"single",icon:"mdi:play-circle"})});
    if(!r.ok || (await r.json()).result!=="ok")throw Error("HA не сохранил сценарий. Проверьте права и подключение scripts.yaml.");
    if(app.composer===model && app.modal==="compose")app.sheet.close();
    app.note("Сценарий сохранён в HA");app.refresh();
  }catch(e){button.disabled=false;notice.textContent=e.message;}
}
function factResults(app,query){
  const words=query.toLowerCase().trim().split(/\s+/);
  const hits=app.factChoices.filter(item=>words.every(w=>item.text.includes(w)));
  return (query?"":'<button data-fact-id="">Подбирать автоматически</button>')+
    hits.slice(0,100).map(({id,label})=>`<button data-fact-id="${esc(id)}">${esc(label)}<small>${esc(id)}</small></button>`).join("")+
    (hits.length>100?`<small>Найдено ${hits.length}. Уточните поиск.</small>`:hits.length?"":"<small>Ничего не найдено</small>");
}
function metricSettings(app){
  const layout=app.draft;
  app.factChoices=Object.keys(app.h.states).filter(id=>/^(sensor|binary_sensor|number|input_number|climate)\./.test(id))
    .map(id=>{const label=app.nameOf(id);return {id,label,text:(label+" "+id).toLowerCase()};})
    .sort((a,b)=>a.label.localeCompare(b.label,"ru"));
  const count=layout.factCount??"auto";
  const n=count==="auto"?Math.min(12,Math.max(6,app.defaultFacts?.length||0)):Number(count);
  const fields=Array.from({length:n},(_,i)=>{
    const choice=layout.facts?.[i]||{},name=choice.id?app.nameOf(choice.id):app.defaultFacts?.[i]?.label||"Выбрать датчик";
    return `<div class="metric-slot"><span>${i+1}</span><button data-slot="${i}"><strong>${esc(name)}</strong> ›</button>
      <input data-caption="${i}" aria-label="Подпись ${i+1}" maxlength="24" placeholder="Подпись" value="${esc(choice.label)}"></div>`;
  }).join("");
  app.showSheet("facts","Датчики на доме",`<label>Количество датчиков<select data-count>${options([["auto","Автоматически"],...Array.from({length:13},(_,i)=>[String(i),i?String(i):"Скрыть"])],String(count))}</select></label>
    <small>Нажмите на название, чтобы выбрать датчик. На каждой странице до шести показателей.</small>
    ${fields}<div role="status"></div><button class="primary" data-ui="apply-facts">${app.quickFacts?"Сохранить":"Готово"}</button>`);
  if(app.factSlot!=null){
    app.sheet.querySelector(`[data-slot="${app.factSlot}"]`)?.scrollIntoView({block:"nearest"});
    app.factSlot=null;
  }
}
function customFacts(app,metrics){
  const layout=app.getLayout();
  let count=layout.factCount;
  if(count==null||count==="auto"){
    if(!layout.facts?.some(f=>f?.id||f?.label))return metrics;
    count=Math.max(metrics.length,layout.facts.length);
  }
  return Array.from({length:clamp(count,0,12)},(_,i)=>{
    const choice=layout.facts?.[i],id=choice?.id;
    if(!id)return metrics[i]?{...metrics[i],label:choice?.label||metrics[i].label}:null;
    const state=app.h.states[id],a=state?.attributes||{};
    app.watched.push(id);
    return {section:"Мои датчики",id,label:choice.label||app.nameOf(id),glyph:({temperature:"climate",humidity:"humidity",energy:"energy",power:"energy"})[a.device_class]||"sensor",
      value:!available(state)?"—":id.startsWith("climate.") && a.current_temperature!=null?fmt(a.current_temperature)+"°":app.status(state)};
  }).filter(Boolean);
}
