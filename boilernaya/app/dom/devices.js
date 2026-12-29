// The registry is the boundary for sibling controls. Never bind by room alone.
function deviceLinks(app,id){
  const device=app.entities[id]?.device_id;
  return device?app.deviceIndex.get(device)||[]:[];
}
function hardwareText(app,id){
  const e=app.entities[id],d=app.devices[e?.device_id];
  return [e?.platform,d?.manufacturer,d?.model,d?.name,id].filter(Boolean).join(" ");
}
function accessory(app,id,domains,pattern){
  return deviceLinks(app,id).filter(key=>domains.includes(domainOf(key)) && app.h.states[key] &&
    pattern.test(key+" "+app.nameOf(key)));
}
function cardKind(app,id){
  const domain=app.displayType(id),a=app.h.states[id]?.attributes||{};
  if(domain==="sensor" && /bambu[ _-]?lab|bamboo[ _-]?lab/i.test(hardwareText(app,id)) &&
    /print[ _-]?(status|progress)|статус печати|прогресс печати/i.test(id+" "+app.nameOf(id)))return "printer";
  if(domain==="climate" && (a.hvac_modes?.includes("cool")||a.hvac_modes?.includes("dry")))return "ac";
  if(domain==="switch" && (a.device_class==="outlet"||/розетк|socket|plug/i.test(hardwareText(app,id))))return "outlet";
  if(domain==="media_player" && a.device_class==="tv")return "tv";
  if(domain==="binary_sensor")return ({moisture:"leak",door:"door",window:"door",opening:"door",motion:"motion",occupancy:"motion",smoke:"smoke"})[a.device_class]||domain;
  return domain;
}
const catalogTypes=[
  ["printer","Bambu Lab"],["ac","Кондиционер"],["humidifier","Увлажнитель"],
  ["climate","Термостат"],["fan","Вентилятор и очиститель"],["air_purifier","Очиститель"],["water_heater","Бойлер"],["light","Свет"],
  ["vacuum","Пылесос"],["media_player","Аудио"],["tv","Телевизор"],
  ["cover","Шторы"],["outlet","Розетка"],["switch","Выключатель"],
  ["camera","Камера"],["weather","Погода"],["lock","Замок"],
  ["door","Двери и окна"],["motion","Движение"],["leak","Протечка"],
  ["smoke","Дым"],["sensor","Датчики и графики"],["button","Кнопки"],["scene","Сцены"],["script","Сценарии"]
];
function cardCatalog(app){
  const sets=new Map(),printers=new Map();
  for(const id of Object.keys(app.h.states)){
    if(app.entities[id]?.hidden||isLauncher(id))continue;
    const type=cardKind(app,id);
    if(type==="printer"){
      const key=app.entities[id]?.device_id||id;
      if(printers.has(key)){
        if(/status|статус/i.test(id+" "+app.nameOf(id)))sets.get(type)[printers.get(key)]=id;
        continue;
      }
      printers.set(key,sets.get(type)?.length||0);
    }
    if(!sets.has(type))sets.set(type,[]);
    sets.get(type).push(id);
  }
  app.catalog=sets;
  const tile=(key,title,attrs,caption,color)=>`<button ${attrs} class="catalog-tile" style="--tile:${color}">
    <i>${tilePicture(key,"catalog")}</i><strong>${esc(title)}</strong><small>${esc(caption)}</small></button>`;
  const plantTiles=Object.entries(app.plants).map(([key,p])=>tile(key,PLANT_NAMES[key],
    `data-ui="choose" data-equipment="${key}"`,app.draft.widgets.some(w=>w.equipment===key)?"Уже на экране":"Добавить",p.accent)).join("");
  const types=catalogTypes.filter(([k])=>sets.has(k)).map(([key,label],i)=>tile(key,label,
    `data-ui="category" data-category="${key}"`,"Доступно · "+sets.get(key).length,["#5abda3","#6eaaed","#b996e5","#fa9461"][i%4])).join("");
  return `<div class="catalog">${carCard()?.catalog(app)||""}${plantTiles?`<h3>Бойлерная</h3><div>${plantTiles}</div>`:""}<h3>Устройства дома</h3><div>${types}</div>
    <button data-ui="category" data-category="all">${icon("search")} Все сущности HA</button></div>`;
}
function applianceArt(kind,active){
  if(kind==="printer")return printerArt(active,60);
  const paths={
    ac:'<rect x="7" y="13" width="106" height="43" rx="10"/><path d="M13 46H107L104 55H16Z" fill="#263e53"/><path d="M18 50h84M93 24h7" stroke="#88d8ff" stroke-width="2"/><g class="air-strokes" fill="none" stroke="#64bde4" stroke-width="3" stroke-linecap="round"><path d="M31 62q0 12-10 15m30-15v18m18-18v18m20-18q0 12 10 15"/></g>',
    humidifier:'<path d="M35 32Q60 41 85 32L83 76Q60 88 37 76Z"/><ellipse cx="60" cy="32" rx="25" ry="6" fill="#e1eff8"/><ellipse cx="60" cy="32" rx="9" ry="2.8" fill="#586b7f"/><path d="M60 49v19" stroke="#3985b5" stroke-width="5" stroke-linecap="round"/><path d="M60 58v10" stroke="#7eeaf7" stroke-width="3"/><g class="air-strokes" stroke="#8acbe7" stroke-width="3" fill="none" stroke-linecap="round"><path d="M57 25C47 17 61 14 51 5M64 24C74 17 59 13 70 3"/></g>',
    tv:'<rect x="7" y="9" width="106" height="63" rx="5" fill="#283444"/><rect x="11" y="13" width="98" height="55" rx="2" fill="#5b74aa"/><path d="M11 55Q64 18 109 40V68H11Z" fill="#92bbcf"/><path d="M11 62Q64 40 109 61V68H11Z" fill="#283f66"/><path d="M29 70l-9 10m71-10 9 10" stroke="#74838e" stroke-width="4"/>',
    outlet:'<rect x="25" y="9" width="70" height="70" rx="15"/><circle cx="60" cy="44" r="24" fill="#9eacba"/><circle cx="60" cy="45" r="21" fill="#e3ebef"/><circle cx="51" cy="45" r="4" fill="#344352"/><circle cx="69" cy="45" r="4" fill="#344352"/>'
  };
  return paths[kind]?`<svg class="object appliance ${active?"live":""}" viewBox="0 0 120 88" aria-hidden="true" fill="#cad7df">${paths[kind]}</svg>`:"";
}
function printerCard(app,id,w,e,multi){
  const states=app.h.states,dev=app.devices[app.entities[id]?.device_id];
  const pick=(pattern,domains=["sensor"])=>accessory(app,id,domains,pattern)[0];
  const status=pick(/print[ _-]?status|статус печати/i)||id;
  const progress=pick(/print[ _-]?progress|прогресс печати/i)||(/progress|прогресс/i.test(id)?id:null);
  const pct=numeric(states[progress])?clamp(states[progress].state,0,100):null;
  const state=states[status]?.state, running=["running","printing","prepare"].includes(state);
  const phase=({running:"Печатает",printing:"Печатает",pause:"Пауза",paused:"Пауза",idle:"Ожидает",finish:"Готово",finished:"Готово",failed:"Ошибка печати",prepare:"Подготовка",slicing:"Нарезка",offline:"Нет связи"})[state]||
    (!available(states[status])?"Нет связи":status===progress?"Прогресс":state);
  const title=w.title||e.label||dev?.name_by_user||dev?.name||"Bambu Lab";
  const details=`data-details="${esc(id)}"`, compact=multi||w.mode==="compact",full=w.inspect||w.mode==="full";
  const keys=deviceLinks(app,id);
  app.watched.push(...keys);
  const task=pick(/task_name|subtask_name|имя задания|название задачи/i);
  const cam=printerCameras(app,id).sort((a,b)=>Number(available(states[b]))-Number(available(states[a])))[0];
  const metric=(label,regex,paired,clock=false)=>{
    const key=keys.find(k=>domainOf(k)==="sensor" && states[k] && regex.test(k+" "+app.nameOf(k)) &&
      !/target|целевая|заданная/i.test(k+" "+app.nameOf(k)));
    if(!key||!available(states[key]))return "";
    const s=states[key],unit=s.attributes.unit_of_measurement;
    let value=app.status(s);
    if(clock && numeric(s) && /^(min|мин|s|с|h|ч)$/i.test(unit)){
      const minutes=Math.max(0,Math.round(Number(s.state)*(/^(s|с)$/i.test(unit)?1/60:/^(h|ч)$/i.test(unit)?60:1)));
      value=(minutes>=60?Math.floor(minutes/60)+" ч ":"")+minutes%60+" мин";
    }
    const target=paired&&pick(paired);
    const suffix=target&&numeric(states[target])?`<span> / ${esc(app.status(states[target]))}</span>`:"";
    return `<button data-reading="${esc(key)}"><small>${label}</small><b>${esc(value)}${suffix}</b></button>`;
  };
  const heading=w.inspect?"div":"button";
  const moving=running&&state!=="prepare"&&!app.offline;
  const top=`<${heading} class="print-top" ${w.inspect?"":details}>${printerArt(moving,pct,/pause/.test(state))}
    <span><strong>${esc(title)}</strong><small>${esc(app.offline?"Нет связи":phase)}</small></span><b>${pct==null?"":fmt(pct)+"%"}</b></${heading}>`;
  const stats=metric("Осталось",/remaining_time|оставшееся время|до завершения/i,null,true)+
    metric("Слой",/current_layer|текущий слой/i,/total_layer|всего сло/i)+
    (full?metric("Сопло",/nozzle_temperature|температура сопла/i,/nozzle_target|target_nozzle/i)+
      metric("Стол",/bed_temperature|температура стола/i,/bed_target|target_bed/i):"");
  let extra="";
  if(w.inspect){
    const sensors=metric("Внутри корпуса",/chamber_temperature|температура камеры/i)+
      metric("Расход",/print_weight|вес печати/i)+metric("Длина нити",/print_length|длина филамента/i)+
      metric("Скорость",/speed_profile|профиль скорости/i);
    const tray=pick(/active_tray|активный лоток|external_spool/i);
    const attr=states[tray]?.attributes||{},color=String(attr.color||"").replace(/^#/,"");
    if(available(states[tray])){
      const filament=attr.name||attr.type||states[tray].state;
      extra=`<div class="print-spool"><i style="--filament:${/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(color)?"#"+color.slice(0,6):"#69bcab"}"></i>
        <span><small>Филамент</small><strong>${esc(filament)}</strong></span>${Number.isFinite(attr.remain)&&attr.remain>=0&&attr.remain<=100?fmt(attr.remain)+"%":""}</div>`;
    }
    if(sensors)extra+=`<div class="print-stats">${sensors}</div>`;
    if(!cam)extra+='<small>Камера принтера не подключена в Home Assistant</small>';
  }
  const viewer=full&&cam?`<button data-ui="printer-watch" data-printer="${esc(id)}" data-entity="${esc(cam)}" ${app.offline?"disabled":""}>${icon("camera")} Камера</button>`:"";
  const lamp=w.inspect&&e.action!=="info"&&pick(/chamber_light|подсветка|свет камеры|освещение камеры/i,["light","switch"]);
  const lights=lamp&&available(states[lamp])?`<button data-service="toggle" data-entity="${esc(lamp)}" aria-pressed="${states[lamp].state==="on"}" ${app.offline||app.pending.has(lamp)?"disabled":""}>${icon("light")} Подсветка</button>`:"";

  const controls=[];
  if(!compact&&e.action!=="info"&&full && available(states[status])){
    for(const [command,label,re,visible] of [["pause","Пауза",/pause_print|приостановить печать/i,running],["resume","Продолжить",/resume_print|возобновить печать/i,["pause","paused"].includes(state)],["stop","Остановить печать",/stop_print|остановить печать/i,w.inspect&&(running||["pause","paused"].includes(state))]]){
      const ids=accessory(app,id,["button"],re);
      if(visible && ids.length===1 && available(states[ids[0]]))controls.push(`<button data-ui="print-command" data-entity="${esc(ids[0])}" data-printer="${esc(id)}" data-op="${command}" ${app.offline||app.pending.has(ids[0])?"disabled":""}>${icon(command==="resume"?"play":command)}${label}</button>`);
    }
  }
  return `<div class="device printer" data-type="printer">${top}${pct==null?"":`<div class="print-track"><i style="width:${pct}%"></i></div>`}${compact?"":`
    ${full&&available(states[task])?`<div class="print-job">${esc(states[task].state)}</div>`:""}
    ${viewer||lights?`<div class="print-tools">${viewer}${lights}</div>`:""}
    ${stats?`<div class="print-stats">${stats}</div>`:""}${extra}${controls.length?`<div class="actions">${controls.join("")}</div>`:""}`}</div>`;
}
function airControls(app,id,direct){
  const ids=accessory(app,id,["fan","switch","select","number"],/fresh[ _-]?air|приток|приточ|свеж[а-яё]* воздух|新风/i);
  app.watched.push(...ids);
  return ids.map(key=>{
    const s=app.h.states[key],a=s.attributes,d=domainOf(key),on=s.state==="on";
    const attrs=`data-entity="${esc(key)}" ${direct&&available(s)&&!app.pending.has(key)?"":"disabled"}`;
    const field=d==="select"&&a.options?.length?`<select ${attrs} data-service="select_option" data-field="option">${options(a.options.map(x=>[x,STATE[x]||x]),s.state)}</select>`:
      d==="number"?`<input type="range" ${attrs} data-service="set_value" data-field="value" min="${Number(a.min)}" max="${Number(a.max)}" step="${Number(a.step||1)}" value="${Number(s.state)}">`:
      ["fan","switch"].includes(d)?`<button ${attrs} data-service="${on?"turn_off":"turn_on"}" aria-pressed="${on}">${available(s)?on?"Включён":"Выключен":"Недоступен"}</button>`:"";
    if(!field)return "";
    return `<div class="air-control"><span>${icon("fan")}${esc(ids.length>1?app.nameOf(key):"Приток воздуха")}</span>${field}
      ${d==="fan"&&on&&(a.supported_features&1)?`<input type="range" aria-label="Скорость притока" ${attrs} data-service="set_percentage" data-field="percentage" value="${Number(a.percentage)}" step="${Number(a.percentage_step||1)}">`:""}</div>`;
  }).join("");
}
// Small local product illustrations. Prefix paint servers per surface because
// a catalog, a settings sheet and the underlying grid can coexist in one DOM.
function tilePicture(key,prefix){
  const id=prefix+key;
  const equipment=Object.hasOwn(PLANT_NAMES,key);
  const object=({air_purifier:"fan",extras:"media_player",zones:"climate",script:"script",play:"tv"})[key]||key;
  const ready=equipment?plantArt(key,id,false,false,key==="heat"?{rooms:false,water:false}:null,.42):
    applianceArt(object,false)||objectArt(object,"on",{temperature:22,current_position:58},id,null);
  if(ready)return ready;
  const paint=name=>"url(#"+id+name+")";
  const shell=paint("shell"),edge=paint("edge"),screen=paint("screen"),gold=paint("gold"),blue=paint("blue");
  const rect=(x,y,w,h,r,c)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}"/>`;
  const dot=(x,y,r,c)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
  const path=(d,c)=>`<path d="${d}" fill="${c}"/>`;
  const text=(x,y,label,size=12)=>`<text x="${x}" y="${y}" font-family="system-ui,sans-serif" text-anchor="middle" fill="#ecfaff" font-size="${size}" font-weight="550">${label}</text>`;
  const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join("");
  const diode=(x,y)=>dot(x,y,3,"#253d4a")+dot(x,y,1.8,"#67ffca");
  const board=(x,y,w,h)=>rect(x+2,y+4,w,h,7,"#6b8195")+rect(x,y,w,h,7,shell);
  const lens=(x,y)=>dot(x,y,17,screen)+dot(x,y,12,"#748eab")+dot(x,y,10,"#142534")+dot(x,y,7,blue)+dot(x-3,y-3,2.4,"#ffffffda");
  const globe=(x,y)=>dot(x,y,19,gold)+dot(x-5,y-6,9,"#fff4bf54");
  const cloud=()=>path("M28 66a14 14 0 0 1-3-28 21 21 0 0 1 40-3 15 15 0 0 1 19 10 11 11 0 1 1 1 21Z",shell);
  const sensor=()=>board(24,18,70,50)+rect(29,23,60,35,5,screen)+text(59,42,"22.5°",15)+text(59,53,"48 %",8)+diode(59,63);
  const house=()=>path("M16 40 56 12 103 34V67L65 80 16 67Z",shell)+path("M65 47 103 34V67L65 80Z",edge)+
    path("M9 34 51 9 111 25 65 43Z",shell)+path("M9 34 65 43 111 25V32L65 50 9 41Z",edge)+
    path("M22 46 56 52V70L22 63Z",screen)+path("M25 50 38 52V63L25 61ZM41 53 53 55V66L41 64Z",gold)+path("M75 51 94 44V66L75 73Z",screen);
  const cylinder=()=>rect(40,13,40,64,15,shell)+'<ellipse cx="60" cy="16" rx="20" ry="7" fill="#f3f8fc"/>'+dot(60,39,10,screen)+text(60,42,"52°",8)+rect(48,74,6,6,2,"#f29070")+rect(66,74,6,6,2,"#63bcf8");
  const shapes={
    weather:()=>globe(75,30)+cloud(),
    sun:()=>globe(62,34)+path("M11 68Q30 34 63 55T110 59V69Z","#81beb0")+path("M11 68Q49 48 78 59L110 70Z",edge),
    moon:()=>path("M70 8A30 30 0 1 0 94 48Q55 56 70 8Z",gold)+dot(85,22,3,"#c0dafa")+dot(95,35,2,"#c0dafa")+'<g transform="translate(9 26) scale(.72)">'+cloud()+'</g>',
    sensor,water_heater:cylinder,home:house,app:house,
    smoke:()=>rect(20,29,80,31,14,edge)+'<ellipse cx="60" cy="55" rx="39" ry="15" fill="#acbdcc"/>'+
      repeat(14,i=>rect(23+i*5.4,38,2.4,15,1,"#425566"))+'<ellipse cx="60" cy="35" rx="41" ry="17" fill="#f3f6fa"/><ellipse cx="60" cy="34" rx="23" ry="10" fill="#c6d6e1"/><ellipse cx="60" cy="33" rx="20" ry="8" fill="#fbfcff"/>'+diode(60,56),
    camera:()=>rect(32,66,56,11,6,edge)+rect(49,44,22,29,5,shell)+dot(60,37,29,shell)+dot(60,37,23,screen)+lens(60,36)+diode(60,55),
    lock:()=>'<path d="M41 39V26a19 19 0 0 1 38 0v13" stroke="'+edge+'" stroke-width="9" fill="none"/>'+board(29,32,61,41)+rect(34,37,51,31,6,screen)+dot(60,50,5,"#fddca0")+rect(58,51,4,10,2,"#ffcf76"),
    door:()=>board(31,11,30,65)+board(70,23,17,39)+rect(39,20,14,43,6,"#d4dee8")+diode(46,68)+rect(55,39,6,3,1,"#62addc")+rect(70,39,6,3,1,"#62addc"),
    motion:()=>rect(35,65,50,10,5,edge)+rect(49,50,22,19,6,shell)+rect(30,11,60,50,20,shell)+dot(60,38,19,"#a3b7c8")+dot(60,36,18,shell)+path("M46 35Q60 20 74 35Q60 31 46 35","#fff")+diode(60,14),
    leak:()=>'<ellipse cx="60" cy="66" rx="51" ry="11" fill="#60b6f487"/>'+rect(25,36,70,28,14,edge)+'<ellipse cx="60" cy="39" rx="36" ry="16" fill="'+shell+'"/>'+path("M60 10Q41 35 60 39Q79 35 60 10",blue)+diode(60,57),
    button:()=>rect(25,26,70,40,18,edge)+'<ellipse cx="60" cy="34" rx="36" ry="22" fill="'+shell+'"/><ellipse cx="60" cy="32" rx="29" ry="16" fill="'+blue+'"/><ellipse cx="60" cy="29" rx="27" ry="15" fill="#f7fafb"/>'+diode(60,61),
    tpp06Entities:()=>board(20,10,80,64)+rect(24,14,72,48,5,screen)+text(60,39,"07:42",16)+repeat(3,i=>rect(31+i*21,46,16,10,2,["#fdbe7d","#6cccdc","#98d2ae"][i])+rect(35+i*21,67,9,2,1,"#50647c")),
    notify:()=>dot(59,13,7,edge)+dot(59,68,9,gold)+path("M24 64C44 48 23 16 59 15C95 16 74 48 94 64Z",gold)+rect(23,61,72,8,4,"#e69950")+dot(86,24,13,"#ee775d")+text(86,29,"1",14),
    connect:()=>rect(28,9,5,49,2,edge)+rect(85,9,5,49,2,edge)+board(16,44,86,24)+path("M18 45 34 33H86L101 45Z","#e6eef6")+rect(24,53,70,9,4,screen)+repeat(4,i=>diode(33+i*9,57)),
    integration:()=>board(21,19,76,46)+rect(27,25,64,34,4,screen)+repeat(3,i=>rect(32+i*19,31,16,20,2,edge)+rect(34+i*19,37,12,10,1,screen)+rect(36+i*19,45,8,2,1,gold))+diode(59,62),
    controller:()=>rect(20,15,80,60,7,"#204e57")+rect(20,11,80,59,7,"#3a948a")+repeat(10,i=>dot(27+i*7.2,17,2.5,gold)+dot(27+i*7.2,64,2.5,gold))+rect(46,26,29,29,3,screen)+rect(13,30,19,21,3,shell)+rect(82,25,12,17,2,edge)+diode(88,52),
    devices:()=>'<g transform="translate(0 11) scale(.73)">'+sensor()+'</g><g transform="translate(52 25) scale(.58)">'+cylinder()+'</g>',
    scene:()=>board(20,15,78,56)+rect(25,20,68,44,3,screen)+globe(72,40)+path("M25 54Q40 30 59 49T93 47V64H25Z","#62ad9c"),
    script:()=>rect(27,14,62,59,6,edge)+board(34,8,58,60)+repeat(4,i=>dot(43,20+i*12,3,i===1?"#ea9a54":"#56aa9e")+rect(51,18+i*12,32-i*2,4,2,"#819caf"))
  };
  const gradient=(name,a,b,c)=>`<linearGradient id="${id+name}" x2=".95" y2=".35"><stop stop-color="${a}"/><stop offset=".44" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>`;
  return `<svg viewBox="0 0 120 88" aria-hidden="true"><defs>
    ${gradient("shell","#b4c6d3","#f6f9fc","#becdd9")}${gradient("edge","#718397","#adbdcc","#657990")}
    ${gradient("screen","#4b6376","#354458","#172634")}${gradient("gold","#e5924d","#ffe1a0","#f5a557")}${gradient("blue","#398cd1","#98deff","#529bd4")}
    </defs><ellipse cx="60" cy="78" rx="42" ry="6" fill="#122636" opacity=".14"/>${(shapes[key]||shapes.devices)()}</svg>`;
}

// The nozzle remains at the work plane. The growing part moves down with the bed.
function printerArt(printing,progress,paused=false){
  const height=Math.round(32*clamp(progress??0,0,100)/100);
  const led=paused?"#ffbb62":printing?"#77f1c7":"#9faebb";
  return `<svg viewBox="0 0 124 118" class="object appliance print-model ${printing?"live":""}" aria-hidden="true">
    <ellipse cx="62" cy="111" rx="53" ry="6" fill="#121c2d" opacity=".23"/>
    <path d="M12 14 29 5H108L94 14Z" fill="#c5d5df"/><path d="M94 14 108 5V98L94 110Z" fill="#4a586b"/>
    <path d="M97 27 105 21V87L97 95Z" fill="#283949"/>
    <rect x="11" y="13" width="84" height="97" rx="5" fill="#8194a5"/>
    <rect x="12" y="14" width="82" height="91" rx="5" fill="#313f51"/>
    <rect x="16" y="26" width="74" height="73" rx="2" fill="#11202d"/>
    <path d="M20 30H85V94H20Z" fill="#223446"/>
    <path d="M21 31H85" stroke="${led}" stroke-width="2" opacity=".8"/>
    <path d="M25 35V91M81 35V91" stroke="#718aa0" stroke-width="3"/>
    <path d="M28 34V93M78 34V93" stroke="#162636" stroke-width="2"/>
    <path d="M22 37H84" stroke="#b6cadd" stroke-width="4"/>
    <g transform="translate(0 ${height})">
      <path d="M27 51H79L87 58H19Z" fill="#b9c9d4"/><path d="M19 58H87V62H19Z" fill="#638097"/>
      <path d="M20 59H86" stroke="#ffc376" stroke-width="1"/>
    </g>
    ${height?`<path d="M36 51H69L74 ${54+height}H32Z" fill="#54bfa5"/>
      <path d="M56 52H69L74 ${54+height}H58Z" fill="#307c76"/>
      ${Array.from({length:Math.floor(height/4)},(_,i)=>`<path d="M36 ${55+i*4}H70" stroke="#bbfce6" opacity=".36"/>`).join("")}
      <path d="M35 52 42 48H65L70 52Z" fill="#90efd2"/>`:""}
    <g class="print-head"><rect x="42" y="32" width="22" height="14" rx="3" fill="#c6d6df"/>
      <rect x="46" y="34" width="14" height="9" rx="2" fill="#485b69"/>
      <path d="M50 46H57L54 51H52Z" fill="#ffb675"/>
      <circle cx="53" cy="51" r="2" fill="${led}"/></g>
    <path d="M16 26H52L20 99H16ZM60 26H68L35 99H27Z" fill="#ddefff" opacity=".05"/>
    <path d="M12 17H94V24H12Z" fill="#afbeca"/><rect x="65" y="15" rx="2" width="24" height="12" fill="#182634"/>
    <path d="M69 19H80M69 23H84" stroke="${led}" stroke-width="1.5"/><circle cx="19" cy="20" r="2" fill="${led}"/>
    <rect x="14" y="108" width="12" height="5" rx="2" fill="#273242"/><rect x="80" y="108" width="12" height="5" rx="2" fill="#273242"/>
  </svg>`;
}
function printerCameras(app,id){
  return deviceLinks(app,id).filter(k=>/^(camera|image)\.[a-z0-9_]+$/.test(k) && app.h.states[k] &&
    (k.startsWith("camera.")||/camera|webcam|камера/i.test(k+" "+app.nameOf(k))));
}
// Open only on demand. A stream uses HA's own short-lived camera URL. A
// snapshot uses the existing authenticated proxy, with at most one request in flight.
function watchPrinter(app,id,camera){
  const cams=printerCameras(app,id);
  if(!cams.includes(camera))return;
  app.printSource=id;
  app.showSheet("print-camera","Камера принтера",`<div class="print-watch">
    ${cams.length>1?`<select aria-label="Камера">${options(cams.map(k=>[k,app.nameOf(k)]),camera)}</select>`:""}
    <button class="print-video" aria-label="Увеличить изображение" aria-pressed="false"><img alt="" referrerpolicy="no-referrer"></button>
    <div role="status">Подключение…</div>
    <button class="print-retry" hidden>Повторить</button>
    <button data-ui="close">${icon("back")} К принтеру</button></div>`);
  const box=app.sheet.querySelector(".print-watch"),view=box.querySelector(".print-video"),img=view.querySelector("img"),
    label=box.querySelector("[role=status]"),retry=box.querySelector(".print-retry");
  const user=app.h.user?.id,valid=()=>app.sheet.open && box.isConnected && app.h.user?.id===user &&
    !document.hidden && printerCameras(app,id).includes(camera);
  let timer,request,revision=0;
  const stop=()=>{
    revision++;clearTimeout(timer);request?.abort();
    img.onload=img.onerror=null;img.removeAttribute("src");
  };
  const error=()=>{stop();label.textContent="Нет изображения от HA";retry.hidden=false;};
  async function snapshot(){
    if(!valid())return;
    clearTimeout(timer);
    img.onload=img.onerror=null;
    const version=++revision;
    request=new AbortController();
    const signal=request.signal;
    timer=setTimeout(()=>request.abort(),10000);
    try{
      const data=await app.h.fetchWithAuth("/api/"+domainOf(camera)+"_proxy/"+camera,{signal,cache:"no-store"});
      if(!data.ok)throw Error();
      const blob=await data.blob();
      if(blob.size>8*1024*1024||!/^image\/(jpeg|png|webp|gif)$/i.test(blob.type))throw Error();
      const url=await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);
      });
      if(!valid()||revision!==version)return;
      clearTimeout(timer);
      img.onerror=error;img.src=url;
      label.textContent="Снимок · "+new Date().toLocaleTimeString("ru")+" · каждые 3 с";
      timer=setTimeout(snapshot,3000);
    }catch{if(valid()&&revision===version)error();}
  }
  function start(){
    stop();retry.hidden=true;
    if(!valid())return;
    const state=app.h.states[camera],src=state.attributes.entity_picture;
    if(!available(state)||app.offline)return error();
    label.textContent="Подключение…";
    if(camera.startsWith("camera.")&&typeof src==="string"&&src.startsWith("/api/camera_proxy/"+camera+"?")){
      const token=new URL(src,location.origin).searchParams.get("token");
      if(token){
        timer=setTimeout(snapshot,8500);
        img.onload=()=>{clearTimeout(timer);label.textContent="Видеопоток HA";};
        img.onerror=snapshot;
        img.src="/api/camera_proxy_stream/"+camera+"?token="+encodeURIComponent(token);
        return;
      }
    }
    snapshot();
  }
  retry.onclick=start;
  view.onclick=()=>view.setAttribute("aria-pressed",view.getAttribute("aria-pressed")==="true"?"false":"true");
  const pick=box.querySelector("select");
  if(pick)pick.onchange=()=>watchPrinter(app,id,pick.value);
  document.addEventListener("visibilitychange",start);
  app.stopPrinter=()=>{stop();document.removeEventListener("visibilitychange",start);app.stopPrinter=null;};
  start();
}
