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
  const pages=androidPlant.availableTabs(app);
  const tab=app.systemTab||"heat";
  const nav=pages.length<2?"":`<nav class="system-tabs">${pages.map(([id,label])=>`<button data-system-tab="${id}" aria-pressed="${tab===id}">${label}</button>`).join("")}</nav>`;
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

const sceneIdeas=[
  ["Доброе утро","sun","Открыть шторы и включить свет",[["cover","open_cover"],["light","turn_on"]]],
  ["Спокойной ночи","moon","Оставить свет ещё на минуту",[["wait","",60],["light","turn_off"]]],
  ["Кино","play","Задёрнуть шторы и приглушить свет",[["cover","close_cover"],["light","brightness",20]]],
  ["Уборка","vacuum","Дать время выйти и начать уборку",[["wait","",120],["vacuum","start"]]],
  ["Ухожу","home","Выключить свет и снизить температуру",[["light","turn_off"],["climate","set_temperature",18]]]
];
function scenarioSteps(app,id){
  const domain=domainOf(id),a=app.h.states[id]?.attributes||{};
  if(["scene","script"].includes(domain))return [["turn_on","Запустить"]];
  if(domain==="vacuum")return [["start","Начать уборку",8192],["pause","Пауза",4],["return_to_base","На базу",16]].filter(v=>a.supported_features&v[2]);
  if(domain==="climate")return [...((a.supported_features&1)?[["set_temperature","Задать температуру"]]:[]),
    ...(a.hvac_modes||[]).map(mode=>["mode:"+mode,STATE[mode]||mode])];
  if(domain==="cover")return [["open_cover","Открыть",1],["close_cover","Закрыть",2],["position","Положение",4]].filter(v=>a.supported_features==null || a.supported_features&v[2]);
  if(TOGGLE.has(domain)){
    const list=[["turn_on","Включить"],["turn_off","Выключить"],["toggle","Переключить"]];
    if(domain==="light" && (a.supported_color_modes?.some(m=>!["unknown","onoff"].includes(m))||a.brightness!=null))list.push(["brightness","Яркость"]);
    if(domain==="fan" && a.supported_features&1)list.push(["speed","Скорость"]);
    return list;
  }
  return [];
}
function sceneLibrary(app,ids){
  const admin=app.h.user?.is_admin, states=app.h.states;
  const key="dom.scenes."+JSON.stringify([app.h.user?.id,document.documentElement.dataset.connectHome]);
  if(app.pinKey!==key){
    app.pinKey=key;app.sceneFilter="all";app.sceneQuery="";
    try{app.pins=new Set(JSON.parse(localStorage.getItem(key)||"[]"));}catch{app.pins=new Set();}
  }
  const sorted=ids.sort((a,b)=>Number(app.pins.has(b))-Number(app.pins.has(a))||app.nameOf(a).localeCompare(app.nameOf(b),"ru"));
  const filter=app.sceneFilter,query=app.sceneQuery.toLowerCase().trim();
  const matches=sorted.filter(id=>(filter==="all"||filter===domainOf(id)||filter==="pins"&&app.pins.has(id)) &&
    (app.nameOf(id)+" "+id).toLowerCase().includes(query));
  const ideas=sceneIdeas.map(([title,symbol,hint,steps],i)=>({title,symbol,hint,i,steps})).filter(idea=>
    idea.steps.every(([group,action])=>group==="wait"||Object.keys(states).some(id=>domainOf(id)===group && scenarioSteps(app,id).some(([a])=>a===action))));
  const header=admin?`<button class="scene-create" data-ui="new-script">${icon("add")}<span><strong>Создать сценарий</strong><small>Выберите устройства и порядок действий</small></span>${icon("right")}</button>
    ${ideas.length?`<div class="ideas-head"><h3>Идеи для дома</h3>${ideas.length>2?`<button data-ui="ideas" aria-expanded="${!!app.allIdeas}">${app.allIdeas?"Свернуть":"Все · "+ideas.length} ${icon(app.allIdeas?"up":"down")}</button>`:""}</div><div class="scene-ideas${app.allIdeas?" expanded":""}">${ideas.map(({title,symbol,hint,i})=>`<button data-ui="idea" data-idea="${i}">${tilePicture(symbol,"idea")}<strong>${title}</strong><small>${hint}</small></button>`).join("")}</div>`:""}`:"";
  return `<div class="library">${header}${ids.length?`<h3>Мои сценарии · ${ids.length}</h3>
    ${ids.length>5?`<input data-scene-search type="search" aria-label="Поиск сценариев" placeholder="Поиск по названию" value="${esc(app.sceneQuery)}">`:""}
    <div class="scene-filters">${[["all","Все"],["pins","Избранное"],["scene","Сцены"],["script","Команды"]].map(([key,title])=>`<button data-ui="scene-filter" data-filter="${key}" aria-pressed="${filter===key}">${title}</button>`).join("")}</div>
    <div class="routine-list">${matches.map(id=>{
      const a=states[id].attributes||{},script=domainOf(id)==="script",running=script && states[id].state==="on",disabled=!available(states[id])||app.offline;
      const last=new Date(script?a.last_triggered||"":states[id].state);
      const info=disabled?"Недоступно":running?"Выполняется":Number.isFinite(+last)?"Запуск · "+last.toLocaleString("ru",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}):script?"Цепочка действий":"Сцена";
      return `<div class="routine"><button data-ui="confirm" data-entity="${esc(id)}" ${disabled||running||app.pending.has(id)?"disabled":""}>${icon(running?"cycle":script?"play":"scene")}<span><strong>${esc(app.nameOf(id))}</strong><small>${info}</small></span></button>
        ${btn("scene-pin","heart",app.pins.has(id)?"Убрать из избранного":"В избранное",`data-entity="${esc(id)}" aria-pressed="${app.pins.has(id)}"`)}</div>`;
    }).join("")||`<p>${filter==="pins"?"Нажмите сердечко рядом со сценарием, чтобы он появился здесь.":"Нет совпадений"}</p>`}</div>`:
    `<div class="scene-help">${icon("scene")}<p>${admin?"Создайте первый сценарий. Он сохранится в Home Assistant и будет доступен с других устройств.":"Здесь появятся сцены и команды вашего дома. Создавать их может администратор."}</p></div>`}</div>`;
}
function startScenario(app,idea){
  const steps=idea?idea[3].map(([group,action,value])=>group==="wait"?{id:"wait",value}:{id:"",group,action,value}):[{id:""}];
  app.composer={title:idea?.[0]||"",key:"moy_dom_"+Date.now().toString(36)+"_"+Math.random().toString(36).slice(2,8),steps};
  compose(app);
}
function stepChoices(app,step,query=""){
  const words=query.toLowerCase().trim().split(/\s+/);
  const hits=app.composer.choices.filter(([id,label])=>(!step.group||domainOf(id)===step.group) &&
    (!step.group||scenarioSteps(app,id).some(([a])=>a===step.action)) &&
    words.every(w=>(label+" "+id).toLowerCase().includes(w)));
  return options([["",hits.length?"Выберите устройство":"Нет совпадений"],...hits,...(step.group?[]:[["wait","Пауза между действиями"]])],step.id);
}
function stepParam(app,{id,action}){
  const a=app.h.states[id]?.attributes||{};
  if(id==="wait")return ["Пауза","сек",1,3600,1,60];
  if(action==="set_temperature")return ["Температура",a.temperature_unit||"°C",Number(a.min_temp??5),Number(a.max_temp??35),Number(a.target_temp_step||.5),a.temperature??21];
  if(["brightness","position","speed"].includes(action))return [{brightness:"Яркость",position:"Положение",speed:"Скорость"}[action],"%",action==="position"?0:1,100,1,50];
}
function stepText(app,step){
  const param=stepParam(app,step);
  const action=scenarioSteps(app,step.id).find(([key])=>key===step.action)?.[1];
  return step.id==="wait"?"Подождать "+step.value+" сек":!step.id?"Выберите устройство":app.nameOf(step.id)+" · "+(param?param[0]+" "+step.value+" "+param[1]:action||"Проверьте действие");
}
function compose(app,index){
  const model=app.composer;
  model.choices??=Object.keys(app.h.states).filter(k=>!isLauncher(k) && scenarioSteps(app,k).length)
    .map(id=>[id,app.nameOf(id)+(app.roomOf(id)?" · "+app.roomName(app.roomOf(id)):"")])
    .sort((a,b)=>a[1].localeCompare(b[1],"ru"));
  const stepCard=(step,i)=>{
    const {id,action,value,group}=step,param=stepParam(app,step);
    const kind=group||domainOf(id);
    return `<div data-step="${i}" class="step"><div class="row spread"><strong><i>${i+1}</i>${id==="wait"?"Пауза":({cover:"Шторы",light:"Освещение",vacuum:"Пылесос",climate:"Климат",fan:"Вентилятор"})[kind]||"Действие"}</strong><div class="row">
      ${i?btn("earlier","up","Переместить выше"):""}${i<model.steps.length-1?btn("later","down","Переместить ниже"):""}${model.steps.length>1?btn("drop-step","close","Удалить шаг"):""}</div></div>
      ${model.choices.length>7&&!id&&!group?'<input type="search" data-device-query placeholder="Поиск по комнате или устройству" aria-label="Поиск устройства">':""}
      <select aria-label="Устройство" data-part="id">${stepChoices(app,step)}</select>
      ${id && id!=="wait"?`<select aria-label="Действие" data-part="action">${options(scenarioSteps(app,id),action)}</select>`:""}
      ${param?`<label>${param[0]}, ${esc(param[1])}<input data-part="value" type="number" required min="${param[2]}" max="${param[3]}" step="${param[4]}" value="${esc(value)}"></label>`:""}
      ${group?'<button data-ui="free-step">Выбрать другой тип устройства</button>':""}</div>`;
  };
  app.showSheet("compose","Новый сценарий",`<label>Название<input data-script-title maxlength="60" placeholder="Например, Доброе утро" value="${esc(model.title)}"></label>
    <div class="steps">${model.steps.map(stepCard).join("")}</div>
    <div class="step-add">${[["add-step","add","Действие"],["add-delay","clock","Пауза"]].map(([ui,symbol,title])=>`<button data-ui="${ui}" ${model.steps.length>=20?"disabled":""}>${icon(symbol)} ${title}</button>`).join("")}</div>
    <div class="step-summary"><strong>При запуске</strong><ol>${model.steps.map(step=>`<li>${esc(stepText(app,step))}</li>`).join("")}</ol>
    <small>Сохранение в Home Assistant не запустит сценарий.</small></div>
    <div role="status"></div><button class="primary" data-ui="save-script">Сохранить сценарий</button>`);
  if(index!=null)app.sheet.querySelector(`[data-step="${index}"]`)?.scrollIntoView({block:"nearest"});
}
function changeStep(app,el){
  if(el.hasAttribute("data-script-title")){app.composer.title=el.value;return;}
  const index=+el.closest("[data-step]").dataset.step,step=app.composer.steps[index],k=el.dataset.part;
  const preset=step.group;
  step[k]=el.value;
  if(k==="value"){
    app.sheet.querySelectorAll(".step-summary li")[index].textContent=stepText(app,step);
    return;
  }
  if(k==="id" && !preset)step.action=scenarioSteps(app,step.id)[0]?.[0]||"";
  if(step.id)delete step.group;
  const param=stepParam(app,step);
  step.value=param?(preset&&step.value!=null?step.value:param[5]):undefined;
  compose(app,index);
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
    if(action==="brightness"){cmd.action="light.turn_on";cmd.data={brightness_pct:+value};}
    if(action==="position"){cmd.action="cover.set_cover_position";cmd.data={position:+value};}
    if(action==="speed"){cmd.action="fan.set_percentage";cmd.data={percentage:+value};}
    sequence.push(cmd);
  }
  if(!sequence.some(cmd=>cmd.action)){notice.textContent="Добавьте хотя бы одно действие";return;}
  if(model.busy)return;
  model.busy=true;
  const fields=[...app.sheet.querySelectorAll("button:not(:disabled),input,select")];
  fields.forEach(el=>el.disabled=true);
  notice.textContent="Сохраняем в Home Assistant…";
  const path="/api/config/script/config/"+model.key;
  try{
    const existing=await h.fetchWithAuth(path,{cache:"no-store"});
    if(existing.status!==404 || h.states["script."+model.key])throw Error("Не удалось проверить свободное имя в HA. Обновите список.");
    if(app.h.user.id!==h.user.id||!app.h.user.is_admin||app.modal!=="compose"||model!==app.composer)return;
    const r=await h.fetchWithAuth(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({alias,sequence,mode:"single",icon:"mdi:play-circle"})});
    if(!r.ok || (await r.json()).result!=="ok")throw Error("HA не сохранил сценарий. Проверьте права и подключение scripts.yaml.");
    if(app.composer===model && app.modal==="compose")app.sheet.close();
    app.note("Сценарий сохранён в HA");app.refresh();
  }catch(e){notice.textContent=e.message;}
  finally{model.busy=false;fields.forEach(el=>el.disabled=false);}
}
function factResults(app,query){
  const words=query.toLowerCase().trim().split(/\s+/);
  const hits=app.factChoices.filter(item=>words.every(w=>item.text.includes(w)));
  return (query?"":'<button data-fact-id="">Подбирать автоматически</button>')+
    hits.slice(0,100).map(({id,label})=>`<button data-fact-id="${esc(id)}">${esc(label)}<small>${esc(id)}</small></button>`).join("")+
    (hits.length>100?`<small>Найдено ${hits.length}. Уточните поиск.</small>`:hits.length?"":"<small>Ничего не найдено</small>");
}
function houseSizeControl(layout){
  return `<label>Размер карточки дома<select data-home="heroSize">${options([["compact","Компактная"],["normal","Обычная"],["large","Большая"]],layout.heroSize||"normal")}</select></label>`;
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
  app.showSheet("facts","Датчики на доме",`${houseSizeControl(layout)}<label>Количество датчиков<select data-count>${options([["auto","Автоматически"],...Array.from({length:13},(_,i)=>[String(i),i?String(i):"Скрыть"])],String(count))}</select></label>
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
