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
  ["Ухожу","home","Выключить свет и снизить температуру",[["light","turn_off"],["climate","set_temperature",18]]],
  ["На закате","moon","Включить свет с заходом солнца",[["light","turn_on"]],{kind:"sun",event:"sunset"}],
  ["Первый луч","sun","Открыть шторы на рассвете",[["cover","open_cover"]],{kind:"sun",event:"sunrise"}],
  ["За окном дождь","home","Добавить света в пасмурный день",[["light","turn_on"]],{kind:"weather",value:"rainy"}],
  ["Жаркий полдень","cover","Закрыть шторы, когда на улице выше 27°",[["cover","close_cover"]],{kind:"number",attribute:"temperature",op:"above",value:27}],
  ["Первый снег","climate","Согреть комнату до 22°",[["climate","set_temperature",22]],{kind:"weather",value:"snowy"}],
  ["Ночник","light","В 22 часа оставить 10% яркости",[["light","brightness",10]],{kind:"time",at:"22:00"}],
  ["Без спешки","sun","Включить свет и через 5 минут открыть шторы",[["light","turn_on"],["wait","",300],["cover","open_cover"]]],
  ["Вечерняя свежесть","fan","Включить вентилятор на 15 минут",[["fan","turn_on"],["wait","",900],["fan","turn_off"]]],
  ["Тихий час","moon","Приглушить свет и остановить уборку",[["light","brightness",15],["vacuum","pause"]]],
  ["Всё по местам","vacuum","Вернуть пылесос на базу",[["vacuum","return_to_base"]]],
  ["Свет в прихожей","light","Включить на две минуты",[["light","turn_on"],["wait","",120],["light","turn_off"]]],
  ["Рабочее утро","sun","В будни в 8 утра включить свет",[["light","turn_on"]],{kind:"time",at:"08:00"},true],
  ["Заряжаемся","switch","Выключить розетку через час",[["wait","",3600],["switch","turn_off"]]],
  ["Пора спать","moon","В полночь выключить свет",[["light","turn_off"]],{kind:"time",at:"00:00"}]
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
  const weather=ruleSources(app,"weather");
  const actions=new Set(Object.keys(states).filter(id=>!isLauncher(id)).flatMap(id=>scenarioSteps(app,id).map(([a])=>domainOf(id)+"."+a)));
  const ideas=sceneIdeas.map(([title,symbol,hint,steps,preset],i)=>({title,symbol,hint,i,steps,preset})).filter(idea=>
    (idea.preset?.kind!=="sun" || states["sun.sun"]) &&
    (idea.preset?.kind!=="weather" || weather.length) &&
    (idea.preset?.attribute!=="temperature" || weather.some(k=>Number.isFinite(states[k].attributes.temperature) && !/F/i.test(states[k].attributes.temperature_unit||""))) &&
    idea.steps.every(([group,action])=>group==="wait"||actions.has(group+"."+action)));
  const header=admin?`<button class="scene-create" data-ui="new-script">${icon("add")}<span><strong>Создать сценарий</strong><small>Запуск, условия и действия</small></span>${icon("right")}</button>
    ${ideas.length?`<div class="ideas-head"><h3>Идеи для дома</h3>${ideas.length>2?`<button data-ui="ideas" aria-expanded="${!!app.allIdeas}">${app.allIdeas?"Свернуть":"Все · "+ideas.length} ${icon(app.allIdeas?"up":"down")}</button>`:""}</div><div class="scene-ideas${app.allIdeas?" expanded":""}">${ideas.map(({title,symbol,hint,i})=>`<button data-ui="idea" data-idea="${i}">${tilePicture(symbol,"idea"+i)}<strong>${title}</strong><small>${hint}</small></button>`).join("")}</div>`:""}`:"";
  return `<div class="library">${header}${ids.length?`<h3>Мои сценарии · ${ids.length}</h3>
    ${ids.length>5?`<input data-scene-search type="search" aria-label="Поиск сценариев" placeholder="Поиск по названию" value="${esc(app.sceneQuery)}">`:""}
    <div class="scene-filters">${[["all","Все"],["pins","Избранное"],["scene","Сцены"],["script","Команды"],["automation","Автоматизации"]].map(([key,title])=>`<button data-ui="scene-filter" data-filter="${key}" aria-pressed="${filter===key}">${title}</button>`).join("")}</div>
    <div class="routine-list">${matches.map(id=>{
      const a=states[id].attributes||{},script=domainOf(id)==="script",running=script && states[id].state==="on",disabled=!available(states[id])||app.offline;
      if(domainOf(id)==="automation"){
        const on=states[id].state==="on";
        return `<div class="routine"><button data-ui="toggle-rule" data-entity="${esc(id)}" ${disabled||app.pending.has(id)?"disabled":""}>
          ${icon(on?"cycle":"clock")}<span><strong>${esc(app.nameOf(id))}</strong><small>Автоматизация · ${disabled?"Нет связи":on?"Включена":"Выключена"}</small></span></button>
          ${btn("scene-pin","heart","Избранное",`data-entity="${esc(id)}" aria-pressed="${app.pins.has(id)}"`)}</div>`;
      }
      const last=new Date(script?a.last_triggered||"":states[id].state);
      const info=disabled?"Недоступно":running?"Выполняется":Number.isFinite(+last)?"Запуск · "+last.toLocaleString("ru",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}):script?"Цепочка действий":"Сцена";
      return `<div class="routine"><button data-ui="confirm" data-entity="${esc(id)}" ${disabled||running||app.pending.has(id)?"disabled":""}>${icon(running?"cycle":script?"play":"scene")}<span><strong>${esc(app.nameOf(id))}</strong><small>${info}</small></span></button>
        ${btn("scene-pin","heart",app.pins.has(id)?"Убрать из избранного":"В избранное",`data-entity="${esc(id)}" aria-pressed="${app.pins.has(id)}"`)}</div>`;
    }).join("")||`<p>${filter==="pins"?"Нажмите сердечко рядом со сценарием, чтобы он появился здесь.":"Нет совпадений"}</p>`}</div>`:
    `<div class="scene-help">${icon("scene")}<p>${admin?"Создайте первый сценарий. Он сохранится в Home Assistant и будет доступен с других устройств.":"Здесь появятся сцены и команды вашего дома. Создавать их может администратор."}</p></div>`}</div>`;
}
// The same rule editor produces HA triggers (a transition) and checks (current state).
const weatherStates=["sunny","clear-night","partlycloudy","cloudy","fog","rainy","pouring","lightning","lightning-rainy","snowy","snowy-rainy","hail","windy","windy-variant"];
const weekDays=[["mon","Пн"],["tue","Вт"],["wed","Ср"],["thu","Чт"],["fri","Пт"],["sat","Сб"],["sun","Вс"]];
function ruleSources(app,kind){
  const pattern={weather:/^weather\./,number:/^(sensor|number|input_number|weather|climate)\./,
    state:/^(binary_sensor|light|switch|input_boolean|person|device_tracker|cover|fan|humidifier|lock|input_select|select|climate)\./}[kind];
  if(!pattern)return [];
  return Object.keys(app.h.states).filter(id=>pattern.test(id) && (kind!=="number" || numeric(app.h.states[id]) || numericAttributes(app,id).length))
    .sort((a,b)=>app.nameOf(a).localeCompare(app.nameOf(b),"ru"));
}
function numericAttributes(app,id){
  const a=app.h.states[id]?.attributes||{};
  return [["temperature","Температура",a.temperature_unit],["wind_speed","Скорость ветра",a.wind_speed_unit],
    ["humidity","Влажность","%"],["current_temperature","Сейчас",a.temperature_unit],["pressure","Давление",a.pressure_unit]]
    .filter(([k])=>Number.isFinite(a[k]));
}
function ruleValues(app,r){
  const d=domainOf(r.id),a=app.h.states[r.id]?.attributes||{};
  if(d==="select" || d==="input_select")return (a.options||[]).map(v=>[v,v]);
  if(d==="binary_sensor" && ["door","window","opening","garage_door"].includes(a.device_class))
    return [["on","Открыто"],["off","Закрыто"]];
  const list=r.kind==="weather"?weatherStates:d==="climate"?a.hvac_modes||[]:
    d==="person"||d==="device_tracker"?["home","not_home"]:d==="lock"?["locked","unlocked"]:d==="cover"?["open","closed"]:["on","off"];
  return list.map(k=>[k,({not_home:"Вне дома",locked:"Заперто",unlocked:"Отперто"})[k]||STATE[k]||k]);
}
function newRule(app,kind,id){
  const rule={kind,id:id||ruleSources(app,kind)[0]||"",at:"08:00",end:"22:00",event:"sunset",days:[],op:"above",delay:0};
  rule.attribute=numericAttributes(app,rule.id)[0]?.[0]||"";
  rule.value=kind==="number"?"":ruleValues(app,rule)[0]?.[0]||"";
  return rule;
}
function ruleControls(app,r,index){
  const trigger=index<0,kind=r.kind;
  const kinds=[...(trigger?[["manual","Вручную"],["sun","Восход или закат"]]:[["days","Дни недели"],["sun","День или ночь"]]),
    ["time",trigger?"По времени":"Интервал времени"],["weather","Погода"],["number","Показание датчика"],["state","Состояние устройства"]];
  const select=(key,list,title)=>`<select data-rule-field="${key}" aria-label="${title}">${options(list,r[key])}</select>`;
  const input=(key,title,type,limits="")=>`<label>${esc(title)}<input data-rule-field="${key}" type="${type}" value="${esc(r[key])}" required ${limits}></label>`;
  let body="";
  if(kind==="time")body=trigger?input("at","Ежедневно в","time"):`<div class="rule-pair">${input("at","С","time")}${input("end","До","time")}</div>`;
  if(kind==="sun")body=select("event",trigger?[["sunrise","На восходе"],["sunset","На закате"]]:[["sunrise","Светлое время суток"],["sunset","После заката и до рассвета"]],"Солнце");
  if(kind==="days")body=`<div class="rule-week">${weekDays.map(([day,name])=>`<label><input type="checkbox" data-day="${day}" ${r.days.includes(day)?"checked":""}><span>${name}</span></label>`).join("")}</div>`;
  if(["state","weather","number"].includes(kind)){
    const sources=ruleSources(app,kind);
    if(!sources.length)body="<small>Нет подходящих источников в Home Assistant. Выберите другой тип.</small>";
    else{
      body=select("id",sources.map(id=>[id,app.nameOf(id)]),"Источник");
      if(kind==="number"){
        const attrs=numericAttributes(app,r.id);
        const unit=attrs.find(([k])=>k===r.attribute)?.[2]||app.h.states[r.id]?.attributes.unit_of_measurement||"";
        if(attrs.length)body+=select("attribute",attrs.map(([k,title])=>[k,title]),"Показатель");
        body+=`<div class="rule-pair">${select("op",[["above","Выше"],["below","Ниже"]],"Сравнение")}${input("value","Порог "+unit,"number",'step="any"')}</div>`;
        if(trigger)body+="<small>Сработает при пересечении порога в выбранную сторону.</small>";
      }else body+=select("value",ruleValues(app,r),"Состояние");
      if(trigger)body+=input("delay","Состояние сохраняется, мин","number",'min="0" max="1440" step="1"');
    }
  }
  return `<div class="rule-card" data-rule="${index}"><div class="rule-kind">${select("kind",kinds,trigger?"Когда запускать":"Что проверить")}${trigger?"":btn("remove-rule","close","Убрать условие")}</div>${body}</div>`;
}
function changeRule(app,el){
  const i=+el.closest("[data-rule]").dataset.rule,m=app.composer,r=i<0?m.trigger:m.rules[i];
  const k=el.dataset.ruleField;
  if(el.dataset.day){
    r.days=weekDays.map(([v])=>v).filter(v=>v===el.dataset.day?el.checked:r.days.includes(v));
    return;
  }
  if(k==="kind" || k==="id")Object.assign(r,k==="kind"?newRule(app,el.value):newRule(app,r.kind,el.value));
  else r[k]=el.value;
  if(["kind","id","attribute"].includes(k)){
    compose(app);
    app.sheet.querySelector(`[data-rule="${i}"]`).scrollIntoView({block:"nearest"});
  }
}
function compileRule(app,r,trigger=false){
  const {kind,id,op,value,attribute}=r;
  if(kind==="time"){
    if(!trigger && r.at===r.end)throw Error("Укажите разные начало и конец интервала.");
    return trigger?{platform:"time",at:r.at+":00"}:{condition:"time",after:r.at+":00",before:r.end+":00"};
  }
  if(kind==="days"){
    if(!r.days.length)throw Error("Отметьте хотя бы один день недели.");
    return {condition:"time",weekday:r.days};
  }
  if(kind==="sun" && !app.h.states["sun.sun"])throw Error("Для этого правила включите интеграцию «Солнце» в Home Assistant.");
  if(kind==="sun")return trigger?{platform:"sun",event:r.event}:
    {condition:"state",entity_id:"sun.sun",state:r.event==="sunrise"?"above_horizon":"below_horizon"};
  if(!ruleSources(app,kind).includes(id))throw Error("Выберите доступный источник для каждого правила.");
  const type=kind==="number"?"numeric_state":"state";
  const rule={entity_id:id,[trigger?"platform":"condition"]:type};
  if(kind==="number"){
    if(value==="" || !Number.isFinite(+value))throw Error("Укажите порог.");
    rule[op]=+value;
    if(attribute)rule.attribute=attribute;
  }else{
    if(!ruleValues(app,r).some(([v])=>v===value))throw Error("Проверьте выбранное состояние.");
    rule[trigger?"to":"state"]=value;
  }
  if(trigger && +r.delay>0)rule.for={minutes:+r.delay};
  return rule;
}
function describeRule(app,r,trigger=false){
  if(r.kind==="manual")return "Вручную";
  if(r.kind==="time")return trigger?"Каждый день в "+r.at:"С "+r.at+" до "+r.end;
  if(r.kind==="days")return weekDays.filter(([d])=>r.days.includes(d)).map(([,name])=>name).join(", ")||"Выберите дни";
  if(r.kind==="sun")return r.event==="sunrise"?(trigger?"Восход":"День"):(trigger?"Закат":"Ночь");
  const source=app.nameOf(r.id);
  const duration=trigger && +r.delay>0?" · "+r.delay+" мин":"";
  if(r.kind!=="number")return source+" · "+(ruleValues(app,r).find(([v])=>v===r.value)?.[1]||"—")+duration;
  const attr=numericAttributes(app,r.id).find(([k])=>k===r.attribute);
  return source+(attr?" · "+attr[1]:"")+(r.op==="above"?" выше ":" ниже ")+(r.value===""?"…":r.value)+
    " "+(attr?.[2]||app.h.states[r.id]?.attributes.unit_of_measurement||"")+duration;
}
function scenarioSummary(app){
  const m=app.composer;
  const slot=app.sheet.querySelector("[data-rule-summary]");
  slot.textContent=describeRule(app,m.trigger,true)+(m.rules.length?" · если "+
    m.rules.map(r=>describeRule(app,r)).join(m.combine==="and"?" и ":" или "):"");
  app.sheet.querySelector("[data-simulation]")?.replaceChildren();
}
// Evaluate only the checks. No service call, script execution or change of HA state.
async function previewRules(app){
  const m=app.composer,slot=app.sheet.querySelector("[data-simulation]");
  const proof=JSON.stringify(m.rules);
  slot.textContent="Проверяем условия…";
  try{
    const checks=m.rules.map(r=>compileRule(app,r));
    let now,day;
    if(checks.some(r=>r.condition==="time")){
      const config=await Promise.race([app.h.callWS({type:"get_config"}),new Promise(resolve=>setTimeout(resolve,4000))]);
      if(!config?.time_zone)throw Error("Не удалось узнать часовой пояс дома.");
      const clock=new Intl.DateTimeFormat("en-GB",{timeZone:config.time_zone,weekday:"short",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
      const parts=Object.fromEntries(clock.formatToParts(new Date()).map(p=>[p.type,p.value]));
      day=parts.weekday.toLowerCase();
      now=[parts.hour,parts.minute,parts.second].join(":");
    }
    if(!slot.isConnected || proof!==JSON.stringify(m.rules))return;
    const matches=checks.map(r=>{
      if(r.weekday)return r.weekday.includes(day);
      if(r.condition==="time")return r.after<r.before?now>=r.after && now<r.before:now>=r.after || now<r.before;
      const s=app.h.states[r.entity_id];
      if(!available(s))throw Error("Нет данных от «"+app.nameOf(r.entity_id)+"».");
      if(r.condition==="state")return s.state===r.state;
      const v=r.attribute?s.attributes[r.attribute]:s.state;
      if(v==null || !Number.isFinite(+v))throw Error("Источник не передал число.");
      return r.above!=null?+v>r.above:+v<r.below;
    });
    const pass=m.combine==="and"?matches.every(Boolean):matches.some(Boolean);
    const branch=pass?m.steps:m.otherwise;
    slot.innerHTML=`<strong>${pass?"Тогда":"Иначе"} · ${matches.filter(Boolean).length} из ${matches.length} условий</strong>
      <p>${branch.length?branch.map(s=>esc(stepText(app,s))).join(" → "):"Действий нет"}</p>
      <small>Пример при запуске сейчас. Команды устройствам не отправлялись.</small>`;
  }catch(e){slot.textContent=e.message;}
}
function startScenario(app,idea){
  const preset=idea?.[4],kind=preset?.kind||"manual";
  const source=preset?.attribute?ruleSources(app,"weather").find(k=>Number.isFinite(app.h.states[k].attributes.temperature) && !/F/i.test(app.h.states[k].attributes.temperature_unit||"")):undefined;
  const trigger={...newRule(app,kind,source),...preset};
  const rules=idea?.[5]?[{...newRule(app,"days"),days:weekDays.slice(0,5).map(([v])=>v)}]:[];
  const steps=idea?idea[3].map(([group,action,value])=>group==="wait"?{id:"wait",value}:{id:"",group,action,value}):[{id:""}];
  app.composer={trigger,rules,combine:"and",otherwise:[],title:idea?.[0]||"",key:"moy_dom_"+Date.now().toString(36)+"_"+Math.random().toString(36).slice(2,8),steps};
  compose(app);
}
function stepChoices(app,step){
  const hits=app.composer.choices.filter(([id])=>!step.group ||
    domainOf(id)===step.group && scenarioSteps(app,id).some(([a])=>a===step.action));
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
function compose(app,index,branch="steps"){
  const model=app.composer;
  model.choices??=Object.keys(app.h.states).filter(k=>!isLauncher(k) && scenarioSteps(app,k).length)
    .map(id=>[id,app.nameOf(id)+(app.roomOf(id)?" · "+app.roomName(app.roomOf(id)):"")])
    .sort((a,b)=>a[1].localeCompare(b[1],"ru"));
  const stepCard=(step,i,branch)=>{
    const {id,action,value,group}=step,param=stepParam(app,step);
    const kind=group||domainOf(id);
    return `<div data-step="${i}" data-branch="${branch}" class="step"><div class="row spread"><strong><i>${i+1}</i>${id==="wait"?"Пауза":({cover:"Шторы",light:"Освещение",vacuum:"Пылесос",climate:"Климат",fan:"Вентилятор"})[kind]||"Действие"}</strong><div class="row">
      ${i?btn("earlier","up","Переместить выше"):""}${i<model[branch].length-1?btn("later","down","Переместить ниже"):""}${(branch==="otherwise"||model.steps.length>1)?btn("drop-step","close","Удалить шаг"):""}</div></div>
      <select aria-label="Устройство" data-part="id">${stepChoices(app,step)}</select>
      ${id && id!=="wait"?`<select aria-label="Действие" data-part="action">${options(scenarioSteps(app,id),action)}</select>`:""}
      ${param?`<label>${param[0]}, ${esc(param[1])}<input data-part="value" type="number" required min="${param[2]}" max="${param[3]}" step="${param[4]}" value="${esc(value)}"></label>`:""}
      ${group?'<button data-ui="free-step">Выбрать другой тип устройства</button>':""}</div>`;
  };
  const manual=model.trigger.kind==="manual",conditional=model.rules.length>0;
  const branchUI=(branch,label)=>`<h3 class="rule-title">${icon("play")}${label}</h3>
    <div class="steps">${model[branch].map((step,i)=>stepCard(step,i,branch)).join("")}</div>
    <div class="step-add" data-branch="${branch}">${[["add-step","add","Действие"],["add-delay","clock","Пауза"]].map(([ui,symbol,title])=>`<button data-ui="${ui}" ${model[branch].length>=20?"disabled":""}>${icon(symbol)} ${title}</button>`).join("")}</div>`;
  const summary=branch=>`<ol data-summary="${branch}">${model[branch].map(step=>`<li>${esc(stepText(app,step))}</li>`).join("")}</ol>`;
  app.showSheet("compose","Новый сценарий",`<label>Название<input data-script-title maxlength="60" placeholder="Например, Доброе утро" value="${esc(model.title)}"></label>
    <h3 class="rule-title">${icon("clock")}Когда запускать</h3>${ruleControls(app,model.trigger,-1)}
    <div class="row spread"><h3 class="rule-title">${icon("tune")}Если</h3><button data-ui="add-rule" ${model.rules.length>=10?"disabled":""}>${icon("add")} Условие</button></div>
    ${!conditional?"<small>Без условий действия выполняются при каждом запуске.</small>":""}
    ${model.rules.length>1?`<select data-combine aria-label="Совпадение условий">${options([["and","Выполнены все условия"],["or","Выполнено хотя бы одно"]],model.combine)}</select>`:""}
    ${model.rules.map((r,i)=>ruleControls(app,r,i)).join("")}
    ${branchUI("steps",conditional?"Тогда":"Действия")}
    ${conditional?branchUI("otherwise","Иначе · необязательно"):""}
    ${conditional?'<button data-ui="test-rules">Что будет при запуске сейчас?</button><div data-simulation role="status"></div>':""}
    <div class="step-summary"><strong data-rule-summary></strong>${summary("steps")}
    ${conditional && model.otherwise.length?"<strong>Иначе</strong>"+summary("otherwise"):""}
    <small>${manual?"Сохранение в Home Assistant не запустит сценарий.":"После сохранения правило включится в Home Assistant и будет работать даже при закрытом приложении."}</small></div>
    <div role="status"></div><button class="primary" data-ui="save-script">${manual?"Сохранить сценарий":"Сохранить и включить"}</button>`);
  scenarioSummary(app);
  if(index!=null)app.sheet.querySelector(`[data-branch="${branch}"][data-step="${index}"]`)?.scrollIntoView({block:"nearest"});
}
function changeStep(app,el){
  if(el.hasAttribute("data-script-title")){app.composer.title=el.value;return;}
  const {step:index,branch}=el.closest("[data-step]").dataset,step=app.composer[branch][index],k=el.dataset.part;
  const preset=step.group;
  step[k]=el.value;
  if(k==="value"){
    app.sheet.querySelectorAll(`[data-summary="${branch}"] li`)[index].textContent=stepText(app,step);
    return;
  }
  if(k==="id" && !preset)step.action=scenarioSteps(app,step.id)[0]?.[0]||"";
  if(step.id)delete step.group;
  const param=stepParam(app,step);
  step.value=param?(preset&&step.value!=null?step.value:param[5]):undefined;
  compose(app,index,branch);
}
async function saveScript(app,button){
  const h=app.h,model=app.composer,alias=model.title.trim(),notice=app.sheet.querySelector("[role=status]:not([data-simulation])");
  if(!h.user?.is_admin || app.offline || !h.fetchWithAuth){notice.textContent="Нужны связь с HA и права администратора.";return;}
  if(!alias){notice.textContent="Введите название сценария";return;}
  for(const field of app.sheet.querySelectorAll("input"))if(!field.reportValidity())return;
  const automated=model.trigger.kind!=="manual";
  let trigger,checks;
  try{
    if(automated)trigger=compileRule(app,model.trigger,true);
    checks=model.rules.map(r=>compileRule(app,r));
  }catch(e){notice.textContent=e.message;return;}
  const actions=[],otherwise=[];
  for(const [steps,sequence] of [[model.steps,actions],[model.otherwise,otherwise]]){
    for(const {id,action,value} of steps){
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
  }
  if(!actions.some(cmd=>cmd.action)){notice.textContent="Добавьте хотя бы одно действие";return;}
  const sequence=checks.length?[{if:[{condition:model.combine,conditions:checks}],then:actions,...(otherwise.length?{else:otherwise}:{})}]:actions;
  const payload=automated?{alias,trigger:[trigger],condition:[],action:sequence,mode:"single",description:"Мой дом"}:
    {alias,sequence,mode:"single",icon:"mdi:play-circle"};
  if(model.busy)return;
  model.busy=true;
  const fields=[...app.sheet.querySelectorAll("button:not(:disabled),input,select")];
  fields.forEach(el=>el.disabled=true);
  notice.textContent="Сохраняем в Home Assistant…";
  const type=automated?"automation":"script";
  const path="/api/config/"+type+"/config/"+model.key;
  try{
    const existing=await h.fetchWithAuth(path,{cache:"no-store"});
    if(existing.status!==404 || h.states[type+"."+model.key])throw Error("Не удалось проверить свободное имя в HA. Обновите список.");
    if(app.h.user.id!==h.user.id||!app.h.user.is_admin||app.modal!=="compose"||model!==app.composer)return;
    const r=await h.fetchWithAuth(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
    if(!r.ok || (await r.json()).result!=="ok")throw Error("HA не сохранил сценарий. Проверьте права и подключение "+(automated?"automations.yaml":"scripts.yaml")+".");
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
// The house is decorative. Never infer occupancy from a controller relay.
function houseLampIds(app,selection=null,all=false){
  const maps=app.plantConfig?.maps||{},owned=new Set(Object.values(app.plants||{}).flatMap(p=>p.ids||[]));
  for(const key of ["H","W","S","V"])for(const id of Object.values(maps[key]||{}))owned.add(id);
  const controllers=new Set([...owned].map(id=>app.entities[id]?.device_id).filter(Boolean));
  const service=/rp[ _-]?2040|boilernaya|отоплен|водоочист|водоподгот|умягч|обезжелез|промыв|регенерац|вентиляц|бойлер|кот[её]л|насос|септик|нагрев|приточ|вытяж|heating|ventilat|boiler|softener|backwash|water[_ -]?(filter|treat)|pump|septic|(?:^|[. _-])(?:k|v|w|r|s)\d+[ _-]/i;
  const manual=Array.isArray(selection);
  return (manual?selection:Object.keys(app.h.states)).filter(id=>{
    const e=app.entities[id];
    if(!app.h.states[id] || !/^(light|switch|input_boolean)\./.test(id) || e?.disabled_by || e?.hidden_by || e?.hidden || e?.entity_category)return false;
    if(id.startsWith("light."))return true;
    return (manual || all || app.displayType(id)==="light") && !owned.has(id) && !controllers.has(e?.device_id) &&
      !service.test(hardwareText(app,id)+" "+app.nameOf(id));
  });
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
  const lamps=houseLampIds(app,null,true)
    .sort((a,b)=>app.nameOf(a).localeCompare(app.nameOf(b),"ru"));
  const lights=`<details class="house-lamps"><summary>Свет в окнах дома</summary>
    <label><span><input type="checkbox" data-auto-lights ${layout.houseLights==null?"checked":""}> Все лампы автоматически</span></label>
    <small>Окна светятся, когда включён хотя бы один выбранный источник. Снимите все отметки, чтобы оставить окна тёмными.</small>
    <div ${layout.houseLights==null?"hidden":""}>${lamps.map(id=>`<label><span><input type="checkbox" data-lamp="${esc(id)}" ${layout.houseLights?.includes(id)?"checked":""}> ${esc(app.nameOf(id))}</span><small>${esc(id)}</small></label>`).join("")||"Нет доступных источников"}</div></details>`;
  app.showSheet("facts","Датчики на доме",`${houseSizeControl(layout)}${lights}<label>Количество датчиков<select data-count>${options([["auto","Автоматически"],...Array.from({length:13},(_,i)=>[String(i),i?String(i):"Скрыть"])],String(count))}</select></label>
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
