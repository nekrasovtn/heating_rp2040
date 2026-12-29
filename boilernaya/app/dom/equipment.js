// Bind by ESP registry keys. Entity IDs and translated HA names can change.
const PLANT_ROOM=":boilernaya";
const PLANT_NAMES={septic:"Септик",energy:"Энергия",heat:"Отопление",vent:"Вентиляция",ox:"Оксидайзер",soft:"Умягчитель"};
function plantWidget(key){
  return {id:"plant-"+key,equipment:key,room:PLANT_ROOM,entities:[],width:"wide",height:key==="heat"?3:2,mode:"normal"};
}
function equipmentFor(config,states){
  const {H={},V={},W={},S={},B={}}=config?.maps||{};
  const prefix=(map,start)=>map[Object.keys(map).find(key=>key.startsWith(start))];
  const plants={};
  const add=(key,accent,metrics,links={})=>{
    const ids=[...new Set([...Object.values(links),...metrics.map(m=>m[1])].filter(Boolean))];
    if(!ids.some(id=>states[id]) || key==="septic" && !metrics.some(m=>states[m[1]]))return;
    plants[key]={key,accent,ids,links,metrics:metrics.filter(m=>states[m[1]])};
  };
  const zones=(config?.zones||[]).filter(z=>!z.inactive).map(z=>[z.name,H["climate/"+z.code+" "+z.base],"°"]);
  const level=H["select/Счётчик энергии: мощность котла"];
  const power=[B.boiler_power,prefix(H,"sensor/BOIL10 ")].find(id=>numeric(states[id]));
  const heat={level,power,master:H["switch/Отопление: общий выключатель"],scenario:H["select/Сценарий отопления"],demand:prefix(H,"binary_sensor/Котёл: запрос тепла"),flame:H["binary_sensor/BOIL6 Котёл: пламя"],
    house:H["sensor/K8 Дом: средняя температура"],supply:H["sensor/Подача (общая)"],returnLine:H["sensor/Обратка (общая)"],
    tank:H["sensor/Boiler Бойлер: температура"],dhw:H["climate/Boiler Бойлер"],
    charging:prefix(H,"binary_sensor/Бойлер: идёт зарядка"),priority:prefix(H,"binary_sensor/Бойлер: приоритет"),
    cylinder:prefix(H,"binary_sensor/Насос: бойлер"),floor:prefix(H,"binary_sensor/Насос: тёплый пол"),
    recirc:prefix(H,"binary_sensor/Насос: рециркуляция"),recMode:H["select/Рециркуляция: режим"]};
  add("heat","#f08a50",[
    ["В доме",H["sensor/K8 Дом: средняя температура"],"°"],
    ["Подача",H["sensor/Подача (общая)"],"°"],
    ["Обратка",H["sensor/Обратка (общая)"],"°"],
    ["Бойлер",H["sensor/Boiler Бойлер: температура"],"°"],
    ["Дом теряет",prefix(H,"sensor/K4 Дом: теряет сейчас"),"кВт"],
    ["Вода в котле",H["sensor/BOIL7 Котёл: температура воды"],"°"],
    [power===B.boiler_power?"Мощность сейчас":"Мощность по оценке",power,"кВт"],...zones
  ],heat);
  const flow=prefix(V,"sensor/V12"),mode=prefix(V,"select/V02");
  if(flow || mode || prefix(V,"sensor/V13"))add("vent","#40b8a7",[
    ["Расход воздуха",flow,"м³/ч"],["Обмен",prefix(V,"sensor/V13"),"1/ч",2],
    ["Потери",available(states[B.ventilation_heat_loss])?B.ventilation_heat_loss:prefix(V,"sensor/V14"),"Вт"],
    ["Режим",mode]
  ],{demand:prefix(V,"binary_sensor/V11"),flow,mode});
  const scheme=states[W["select/Water scheme"]]?.state;
  function valve(key,map,source){
    const soft=key==="soft",ox=source==="Oxidizer";
    const resource=W["sensor/"+source+" resource"],salt=W["sensor/Salt level"]||S["sensor/Salt level percent"];
    const flow=map["sensor/Flow rate"],progress=W["sensor/"+source+" regeneration progress"];
    const reg=map["binary_sensor/Regenerating"],left=W["sensor/"+source+" regeneration left"];
    if(![resource,map["sensor/Remaining volume"],flow,reg].some(id=>states[id]))return;
    add(key,soft?"#649ef0":"#d6a245",[
      ["Ресурс",resource,"%"],["До промывки",map["sensor/Remaining volume"],"м³",2],
      ...(soft?[["Соль",salt,"%"]]:[]),["Расход",flow,"л/мин"],
      ["Сегодня",B[ox?"water_ox_day":"water_so_day"],"л",2],
      ["Следующая промывка",W["text_sensor/"+source+" next regeneration"]],
      ...(soft?[["В баке",W["sensor/Salt in tank"],"кг"]]:[]),
      ...(states[reg]?.state==="on"?[["Этап",map["text_sensor/Regeneration stage"]],["Промывка",progress,"%"],["Осталось",left,"мин"]]:[])
    ],{link:map["binary_sensor/Valve link"],reg,resource,progress,flow,left,salt:soft?salt:null,
      days:W["sensor/"+source+" days to regeneration"],next:W["text_sensor/"+source+" next regeneration"],
      remaining:map["sensor/Remaining volume"],stage:map["text_sensor/Regeneration stage"],
      abort:map["button/Valve abort regeneration"],saltKg:soft?W["sensor/Salt in tank"]:null,
      measure:soft?map["button/Measure salt level"]:null,filled:soft?W["button/Salt filled"]:null});
  }
  if(scheme==="Один клапан с солью")valve("soft",W,"Oxidizer");
  else{
    valve("ox",W,"Oxidizer");
    if(scheme!=="Один клапан без соли")valve("soft",S,"Softener");
  }
  const today=available(states[W["sensor/Septic today"]])?W["sensor/Septic today"]:B.septic_day||W["sensor/Septic today"];
  if(states[W["switch/Septic present"]]?.state!=="off")add("septic","#4bb6c7",[
    ["С полуночи",today,"л"],["За час",W["sensor/Septic 1h"],"л"],["За 24 ч",W["sensor/Septic 24h"],"л"],
    ["За месяц",B.septic_month,"л"],["Всего",W["sensor/Septic total"],"л"]
  ],{today,hour:W["sensor/Septic 1h"],rolling:W["sensor/Septic 24h"],max:W["number/Septic 24h maximum"],
    warn:W["number/Septic 24h warning"]||W["sensor/Septic 24h warning"],hourMax:W["number/Septic 1h maximum"],hourWarn:W["number/Septic 1h warning"]||W["sensor/Septic 1h warning"]});
  add("energy","#dfa347",[
    ["Сейчас",B.house_power,"кВт"],["Дом сегодня",B.house_kwh_day,"кВт·ч"],["Стоимость",B.house_rub_day,"₽"],
    ["За месяц",B.house_kwh_month,"кВт·ч"],["Стоимость за месяц",B.house_rub_month,"₽"],
    [power===B.boiler_power?"Котёл сейчас":"Котёл · оценка",power,"кВт"],["Котёл сегодня",B.kwh_day,"кВт·ч"],["Расходы котла",B.rub_day,"₽"],
    ["Котёл за месяц",B.kwh_month,"кВт·ч"],["Без котла сегодня",B.other_kwh_day,"кВт·ч"],
    ["Загрузка за сутки",B.boiler_load_24h,"%"],["Отопление всего",B.energy_heat,"кВт·ч"],["ГВС всего",B.energy_dhw,"кВт·ч"],
    ["Счётчик дома",B.house_energy,"кВт·ч"],["Стоимость всего",B.house_cost_total,"₽"]
  ],{house:B.house_power,day:B.house_kwh_day,cost:B.house_rub_day,power,boilerDay:B.kwh_day});
  return plants;
}
function plantReading(metric,states){
  if(!metric)return ["—",""];
  const [,id,defaultUnit="",digits=1]=metric,s=states[id];
  if(!available(s))return ["—",""];
  const climate=domainOf(id)==="climate",raw=climate?s.attributes.current_temperature:s.state;
  if(raw==null || raw==="")return ["—",""];
  if(!Number.isFinite(+raw))return [raw,""];
  const unit=s.attributes.unit_of_measurement || defaultUnit;
  if(defaultUnit==="мин" && metric[0]==="Осталось"){
    const seconds=Math.max(0,Math.round(+raw*(/^(s|с)$/.test(unit)?1:60)));
    return [Math.floor(seconds/60)+" мин"+(seconds%60?" "+seconds%60+" с":""),""];
  }
  if(defaultUnit==="л" && /^(?:м|m)(?:³|3)$/.test(unit) && Math.abs(+raw)<1)
    return [(+raw*1000).toLocaleString("ru",{maximumFractionDigits:1}),"л"];
  return [(+raw).toLocaleString("ru",{maximumFractionDigits:digits}),
    ({"°C":"°","℃":"°","m³":"м³","L":"л","m³/h":"м³/ч","L/min":"л/мин",W:"Вт",kW:"кВт",kWh:"кВт·ч",RUB:"₽",min:"мин",kg:"кг"})[unit]||unit];
}
function utilitySummary(p,states){
  const l=p.links;
  if(p.key==="septic"){
    const ratio=loadFraction(l.today,l.max,states);
    const alert=[[l.hour,l.hourWarn,l.hourMax,"За час"],[l.rolling,l.warn,l.max,"За 24 ч"],[l.today,l.warn,l.max,"За день"]]
      .find(([id,warn,max])=>[warn,max].some(limit=>loadFraction(id,limit,states)>=1));
    const remaining=ratio==null?null:states[l.max].state-states[l.today].state;
    return {ratio,remaining,alert:alert?.[3],status:ratio==null?"Сброс":fmt(ratio*100)+"% за день"};
  }
  if(p.key==="energy"){
    const share=loadFraction(l.boilerDay,l.day,states);
    // Meters with different reset times need not agree. Never show an impossible split.
    const ratio=share!=null && share>=0 && share<=1?share:null;
    return {ratio,status:ratio==null?"Электроэнергия":"Котёл · "+fmt(ratio*100)+"% за день"};
  }
}
function plantView(p,states,offline){
  const {key,metrics,links:l}=p;
  const state=id=>available(states[id])?states[id].state:null;
  const disconnected=offline || (l.link && state(l.link)!=="on") || !p.ids.some(id=>available(states[id]));
  const washing=state(l.reg)==="on";
  const active=!disconnected && (key==="septic" && loadFraction(l.today,l.max,states)>0 ||
    key==="energy" && +(state(l.house)??state(l.power))>0 || state(l.demand)==="on" || washing ||
    ((key!=="vent" || !l.demand) && +state(l.flow)>0));
  const low=state(l.salt)!=null && +state(l.salt)<15;
  let status=key==="heat"?(active?"Запрос тепла":"Ожидание"):
    key==="vent"?(state(l.mode)|| (active?"Есть запрос":"Ожидание")):
    washing?"Промывка":low?"Мало соли":active?"Фильтрация":"В работе";
  if(key==="heat" && !l.demand)status="Климат";
  if(key==="heat" && state(l.flame)==="on")status="Горелка включена";
  if(l.demand && state(l.demand)==null && !state(l.mode))status="Нет данных";
  let circuit=null;
  if(key==="heat" && !disconnected){
    const on=id=>state(id)==="on";
    const water=on(l.charging)||on(l.cylinder)||on(l.priority)||states[l.dhw]?.attributes?.hvac_action==="heating";
    const burning=on(l.flame),floor=on(l.floor);
    const rooms=!water && (floor||on(l.demand)||burning);
    if(water)status=on(l.charging)||burning||states[l.dhw]?.attributes?.hvac_action==="heating"?"Нагрев бойлера":"Контур ГВС";
    else if(rooms)status=burning||floor?"Отопление дома":"Запрос тепла";
    if([l.charging,l.priority,l.cylinder].some(id=>states[id]))circuit={water,rooms};
  }
  const utility=utilitySummary(p,states);
  if(utility)status=utility.alert?utility.alert+" · порог":utility.status;
  if(disconnected)status="Нет связи";
  const progress=washing?metrics.find(m=>m[1]===l.progress):null;
  const main=progress || metrics.find(m=>available(states[m[1]])) || metrics[0];
  const facts=metrics.filter(m=>m!==main);
  if(washing)facts.sort((a,b)=>Number(b[1]===l.left)-Number(a[1]===l.left));
  return {active:active||!!(circuit?.water||circuit?.rooms),circuit,status,warn:disconnected||low||!!utility?.alert,main,facts,utility};
}
function plantFace(p,states,offline,uid,title,mode){
  const {active,status,warn,main,facts,circuit,utility}=plantView(p,states,offline);
  const [value,unit]=plantReading(main,states);
  const heating=p.key==="heat",flame=heating && !offline && states[p.links.flame]?.state==="on";
  const stat=m=>{
    const [n,u]=plantReading(m,states);
    return `<span><small>${esc(m[0])}</small><b>${esc(n)} ${esc(u)}</b></span>`;
  };
  let stats="";
  if(utility && mode!=="compact"){
    const l=p.links,remaining=utility.remaining;
    const preferred=p.key==="septic"?[l.hour,l.rolling]:[l.day,l.cost,l.power,l.boilerDay];
    const priority=m=>preferred.includes(m[1])?preferred.indexOf(m[1]):99;
    const entries=facts.filter(m=>numeric(states[m[1]])).sort((a,b)=>priority(a)-priority(b)).map(stat);
    if(remaining!=null)entries.unshift(`<span><small>${remaining<0?"Превышение":"До лимита"}</small><b>${fmt(Math.abs(remaining))} л</b></span>`);
    const bar=utility.ratio==null?"":`<i style="--pct:${clamp(utility.ratio*100,0,100)}%;--fill:${warn?"#ef794b":"var(--machine)"}"></i>`;
    stats=`<span class="utility-stats">${bar}${entries.slice(0,mode==="full"?6:3).join("")}</span>`;
  }
  return `<span class="machine-head"><strong>${esc(title||PLANT_NAMES[p.key])}</strong>
    <span class="machine-state ${warn?"alert":""}">${esc(status)}</span></span>
    <span class="machine-core"><span><small>${esc(main?.[0])}</small>
    <span class="machine-value">${esc(value)}<small>${esc(unit)}</small></span></span>
    ${plantArt(p.key,uid,active,flame,circuit,p.key==="septic"?loadFraction(p.links.today,p.links.max,states):null)}</span>
    ${heating && mode!=="compact"?`<span class="heat-stats">${[p.links.supply,p.links.returnLine,p.links.tank]
      .map(id=>p.metrics.find(m=>m[1]===id)).filter(Boolean).map(stat).join("")}</span>`:""}
    ${stats}
    ${utility||heating||mode==="compact"||!facts.length?"":`<span class="machine-stats">${facts.slice(0,mode==="full"?4:2).map(stat).join("")}</span>`}`;
}

// Small purpose-drawn equipment portraits. Every gradient belongs to a single tile.
function plantArt(key,id,active,flame=false,circuit=null,fill=null){
  const paint=name=>"url(#"+id+name+")";
  const metal=paint("steel"),tint=paint("tank"),dark=paint("coal");
  const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join("");
  let art="";
  if(key==="septic"){
    const y=97-67*clamp(fill??0,0,1);
    const wave=`M-62 ${y}q23-6 46 0t46 0t46 0t46 0t46 0t46 0V104H-62Z`;
    art=`<path d="M8 51h20m104 0h19" stroke="#627487" stroke-width="11"/><rect x="28" y="23" width="104" height="80" rx="20" fill="${metal}"/>
      <path d="M40 23V13h25v10m29 0V13h25v10" fill="${dark}"/>
      <clipPath id="${id}basin"><rect x="34" y="30" width="92" height="67" rx="15"/></clipPath>
      <g clip-path="url(#${id}basin)"><rect x="34" y="30" width="92" height="67" fill="#20445b"/>
      ${fill>0?`<path class="swell" fill="#a2e8fa" d="${wave}"/>
      <path class="swell fore" fill="${fill>=1?"#f07c61":"#40b8bf"}" d="${wave}"/>
      ${repeat(6,i=>`<circle class="aerate" cx="${43+i*14}" cy="97" r="${i%2+1.4}" fill="#ecffff" style="--lift:${y-96}px;animation-delay:-${i*.93}s"/>`)}`:""}
      <path d="M64 30v52m32 15V43" stroke="#c1d9e3" stroke-width="4"/>
      <path d="M42 54h10m-10 10h6m-6 10h10" stroke="#fff" stroke-width="2"/></g>`;
  }else if(key==="energy"){
    art=`<rect x="34" y="8" width="92" height="96" rx="18" fill="${metal}"/><rect x="42" y="17" width="76" height="77" rx="14" fill="${dark}"/>
      <circle cx="80" cy="55" r="30" fill="none" stroke="#f4b861" stroke-width="4" opacity=".65" stroke-dasharray="3 4"/>
      <circle class="arc" cx="80" cy="55" r="30" fill="none" stroke="#fff1ba" stroke-width="4" stroke-linecap="round" stroke-dasharray="31 158"/>
      <path class="surge" d="M86 33 63 59h15l-6 19 25-29H82Z" fill="#ffca78"/>
      ${repeat(2,i=>`<g transform="translate(${i?160:0} 0) scale(${i?-1:1} 1)" fill="none" stroke-linecap="round">
      <path d="M7 67h9l8-21h10M4 78h17l8-10h5" stroke="#e6ab55" stroke-width="3" opacity=".65"/>
      <path class="current" d="M7 67h9l8-21h10M4 78h17l8-10h5" stroke="#fff0bc" stroke-width="2.5" stroke-dasharray="4 40"/></g>`)}`;
  }else if(key==="heat" && circuit){
    const {water,rooms}=circuit;
    const pipe=(path,on,color="#ff8b43")=>`<path d="${path}" stroke="${on?color:"#8c9aaa"}" stroke-width="4.3"/>
      ${on?`<path class="loop-flow" d="${path}" stroke="#fff" stroke-dasharray="3 8" stroke-width="1.6"/>`:""}`;
    art=`<g fill="none" stroke-linecap="round" stroke-linejoin="round">
      ${pipe("M15 73V95H62",water||rooms)}
      ${pipe("M62 95V40H78",water)}
      ${pipe("M62 95H124V78",rooms)}
      ${pipe("M151 78V108H104",rooms,"#53abdb")}
      <path d="M104 89V101M36 89V101" stroke="#29323d" stroke-width="8"/>
      ${pipe("M104 79V108",water,"#53abdb")}
      ${pipe("M104 108H36V75",rooms||water,"#53abdb")}
      </g>
      <rect x="2" y="12" width="47" height="65" rx="8" fill="${metal}"/>
      <rect x="7" y="20" width="37" height="35" rx="6" fill="${dark}"/>
      <path class="${flame?"lit-flame":""}" d="M25 51C9 44 26 36 22 24Q33 28 31 39L36 33Q43 48 25 51" fill="${flame?"#ff8b43":"#8195a3"}"/>
      <path d="M16 65H34" stroke="${flame?"#f1793b":"#4f7994"}" stroke-width="4"/>
      <rect x="69" y="6" width="41" height="79" rx="14" fill="${metal}"/>
      <rect x="74" y="14" width="31" height="63" rx="10" fill="${water?"#ffd1a0":"#78bbdd"}"/>
      <path d="M74 47Q91 37 105 47V66Q105 76 95 76H84Q74 76 74 66" fill="#4898d6" opacity=".65"/>
      <path class="${water?"hot-coil":""}" d="M78 40H96Q104 44 96 48H82Q74 52 82 56H96Q104 60 96 64H82" fill="none" stroke="${water?"#ed682d":"#c1e8fa"}" stroke-width="4" stroke-linecap="round"/>
      <circle cx="89" cy="25" r="7" fill="${dark}"/><path d="M89 26l3-4" stroke="#fff" stroke-width="1.7"/>
      <circle cx="62" cy="95" r="9" fill="${dark}"/><path d="M56 95H62${water?"V89":rooms?"H68":""}" fill="none" stroke="#ffaf63" stroke-width="3"/>
      ${repeat(5,i=>`<rect x="${118+i*8}" y="37" width="7" height="44" rx="3" fill="${metal}"/><rect x="${120+i*8}" y="42" width="3" height="34" rx="1" fill="${rooms?"#ff954c":"#a1bbce"}"/>`)}
      ${rooms?`<g class="rising" stroke="#ef9a56" stroke-width="3" fill="none">${repeat(3,i=>`<path d="M${124+i*12} 30q-5-4 0-8t0-9"/>`)}</g>`:""}`;
  }else if(key==="heat"){
    const pipe=(path,color)=>`<path d="${path}" stroke="#1b2537" stroke-width="6" opacity=".34"/>
      <path d="${path}" stroke="${color}" stroke-width="4"/>
      <path class="loop-flow" d="${path}" stroke="#fff" stroke-width="1.7" stroke-dasharray="3 9"/>`;
    art=`<g fill="none" stroke-linecap="round" stroke-linejoin="round">
      ${pipe("M26 71V96Q26 102 32 102H139Q146 102 146 95V51Q146 46 141 46H132",active?"#ff8147":"#9d9690")}
      ${pipe("M90 83V87Q90 92 85 92H50Q45 92 45 87V73","#59acd9")}
      </g>
      <rect x="14" y="12" width="48" height="66" rx="8" fill="#6c7a8a"/>
      <rect x="10" y="10" width="48" height="66" rx="8" fill="${metal}"/>
      <path d="M25 10V4h18v6" fill="${metal}"/>
      <rect x="15" y="17" width="38" height="34" rx="6" fill="#26303b"/>
      <path class="${flame?"lit-flame":""}" d="M33 46C18 40 33 31 30 21Q39 25 39 34l4-4Q50 44 33 46" fill="${flame?"#ff824a":"#65737e"}"/>
      <path d="M34 46q-5-3 1-12 8 10-1 12" fill="${flame?"#ffe59f":"#8c9aa8"}"/>
      <rect x="16" y="58" width="23" height="8" rx="2" fill="#4a6374"/>
      <circle cx="47" cy="62" r="4" fill="${dark}"/>
      <path d="M20 62h15" stroke="${active?"#ffbe82":"#7bc6dc"}" stroke-width="2"/>
      <circle cx="68" cy="92" r="9" fill="${dark}"/><circle cx="68" cy="92" r="6" fill="#80c0e0"/>
      <path d="M70 89l-5 3 5 3" fill="#122639"/>
      <rect x="80" y="43" width="57" height="38" rx="5" fill="#627282"/>
      ${repeat(7,i=>`<rect x="${80+i*8}" y="38" width="7.5" height="46" rx="3" fill="${metal}"/>
        <rect x="${82+i*8}" y="41" width="3" height="39" rx="1.5" fill="${active?"#ffb476":"#c3d6e5"}" opacity=".8"/>`)}
      <g class="steam" stroke="var(--machine)" stroke-width="2.8" stroke-linecap="round" fill="none">
      ${repeat(3,i=>`<path d="M${94+i*14} 30q-5-4 0-8t0-9"/>`)}</g>`;
  }else if(key==="vent"){
    art=`<rect x="11" y="23" width="138" height="78" rx="13" fill="#6a7886"/>
      <rect x="11" y="18" width="138" height="78" rx="12" fill="${metal}"/>
      ${[48,112].map(x=>`<g transform="translate(${x} 57)">
        <circle r="30" fill="#bec8d2"/><circle r="28" fill="${dark}"/>
        <g class="turbine">${repeat(7,i=>`<path transform="rotate(${i*360/7})" d="M0-4Q-16-26 7-25Q15-23 4-6Z" fill="${metal}"/>`)}</g>
        <circle r="8" fill="#536470"/><circle r="5" fill="var(--machine)"/>
      </g>`).join("")}
      <rect x="71" y="88" width="18" height="3" rx="1.5" fill="${active?"#26bd93":"#8796a2"}"/>`;
  }else{
    const soft=key==="soft";
    art=`<g transform="translate(${soft?-22:0} 0)">
      <path d="M57 16H37v20M103 16h20v20" fill="none" stroke="#627487" stroke-width="7"/>
      <rect x="53" y="92" width="54" height="14" rx="6" fill="${dark}"/>
      <rect x="53" y="24" width="54" height="78" rx="17" fill="${tint}"/>
      <rect x="60" y="33" width="5" height="58" rx="3" fill="#fff5"/>
      <rect x="70" y="18" width="20" height="11" rx="3" fill="#465161"/>
      <rect x="58" y="3" width="44" height="23" rx="6" fill="${dark}"/>
      <rect x="64" y="8" width="24" height="12" rx="2" fill="#91d8eb"/>
      <path d="M67 12h16m-16 4h8" stroke="#397584" stroke-width="2"/><circle cx="95" cy="14" r="3" fill="#b9c6d1"/>
      <path d="M80 47q-17 20 0 22 17-2 0-22" fill="#fff" opacity=".78"/>
      <g class="flush" fill="white">${repeat(6,i=>`<circle cx="${68+(i*7)%27}" cy="${91-(i*11)%42}" r="${1+i%3}"/>`)}</g>
      ${soft?`<path d="M99 18q45-10 45 38" stroke="#8293a5" stroke-width="3" fill="none"/>
        <rect x="112" y="46" width="51" height="60" rx="9" fill="${metal}"/>
        <rect x="109" y="42" width="57" height="10" rx="5" fill="${dark}"/>
        <rect x="124" y="64" width="27" height="22" rx="6" fill="#53647b"/>
        <path d="M130 72h15m-15 5h10" stroke="#fafaff" stroke-width="2"/>`:""}</g>`;
  }
  return `<svg class="machine-art ${active?"running":""}" viewBox="0 0 160 120" aria-hidden="true">
    <defs>${[["steel","#8998a7","#fff","#d5dfe6","#91a0b0"],["tank","#172a42","var(--machine)","var(--machine)","#26334c"],["coal","#182436","#4c5664","#394653","#132034"]].map(([name,...stops])=>
    `<linearGradient id="${id}${name}">${stops.map((c,i)=>`<stop offset="${[0,.25,.6,1][i]}" stop-color="${c}"/>`).join("")}</linearGradient>`).join("")}</defs>
    <ellipse cx="80" cy="107" rx="69" ry="7" fill="#142137" opacity=".14"/>${art}</svg>`;
}

function heatZones(p){
  return p.metrics.filter(m=>domainOf(m[1])==="climate");
}
function zoneControls(zone,app,widget){
  const [name,id]=zone,s=app.h.states[id],a=s?.attributes||{};
  const ready=available(s) && a.temperature!=null && Number.isFinite(+a.temperature) && (a.supported_features&1);
  const target=ready?fmt(a.temperature)+"°":"—";
  const current=plantReading(zone,app.h.states).join("");
  const key=widget?`data-zones="${esc(widget)}"`:`data-reading="${esc(id)}"`;
  const step=dir=>{
    const limit=dir<0?a.min_temp??5:a.max_temp??(id===app.plants.heat?.links.dhw?90:35);
    const value=dir<0?Math.max(limit,+a.temperature-(+a.target_temp_step||.5)):Math.min(limit,+a.temperature+(+a.target_temp_step||.5));
    const disabled=!ready || app.pending.has(id) || app.offline || dir*(value-a.temperature)<=0 || s.state==="off";
    return `<button data-service="set_temperature" data-entity="${esc(id)}" data-args='{"temperature":${ready?+value.toFixed(2):0}}'
      aria-label="${esc(name)} · ${dir<0?"Уменьшить":"Увеличить"} температуру" ${disabled?"disabled":""}>${icon(dir<0?"minus":"add")}</button>`;
  };
  return `<div class="zone-control">
    <button class="zone-name" ${key}><strong>${esc(name)} ${widget?"⌄":"›"}</strong>
      <small>${!available(s)?"Нет связи":s.state==="off"?"Выключено":"Сейчас "+esc(current)}</small></button>
    ${ready?`${step(-1)}<b aria-label="Уставка">${target}</b>${step(1)}`:""}
  </div>`;
}
function heatDetails(p,app,view){
  const l=p.links,s=app.h.states,mode=s[l.recMode],zone=s[l.dhw];
  const sensors=[[l.floor,"Тёплый пол"],[l.cylinder,"Насос ГВС"],[l.priority,"Приоритет ГВС"],[l.recirc,"Рециркуляция"],[l.flame,"Горелка"]];
  const badges=sensors.filter(([id])=>s[id]).map(([id,label])=>
    `<span data-state="${app.offline?"unavailable":esc(s[id].state)}">${label} · ${app.offline?"—":s[id].state==="on"?"вкл":s[id].state==="off"?"выкл":"—"}</span>`).join("");
  const delta=numeric(s[l.supply]) && numeric(s[l.returnLine])?`<b>ΔT ${fmt(s[l.supply].state-s[l.returnLine].state)}°</b>`:"";
  return `<div class="heat-detail">
    <div class="heat-path"><b>${view.circuit?.water?"Котёл → Бойлер":view.circuit?.rooms?"Котёл → Отопление":"Контуры"}</b>${delta}</div>
    <div class="heat-badges">${badges}</div>
    ${numeric(s[l.power])?`<button class="reading" data-details="${esc(l.power)}">${esc(p.metrics.find(m=>m[1]===l.power)?.[0])}<b>${esc(app.status(s[l.power]))}</b></button>`:""}
    ${powerPicker(app,p)}
    ${zone?`<h3>Горячая вода</h3>${zoneControls(["Бойлер",l.dhw,"°"],app)}`:""}
    ${mode?.attributes?.options?.length?`<label>Рециркуляция<select data-entity="${esc(l.recMode)}" data-service="select_option" data-field="option" ${!available(mode)||app.offline||app.pending.has(l.recMode)?"disabled":""}>${options(mode.attributes.options.map(n=>[n,n]),mode.state)}</select></label>`:""}
  </div>`;
}
function plantActions(p,app,w){
  const l=p.links,states=app.h.states;
  const item=(attr,key,label)=>`<button ${attr}>${icon(key)}<span>${label}</span></button>`;
  const reading=(id,key,title)=>states[id]?item(`data-quick="${esc(id)}"`,key,title):"";
  const group=(part,key,title)=>item(`data-section="${part}" data-system="${p.key}"`,key,title);
  const history=reading(l.flow,"sensor","Расход");
  let items="";
  if(["septic","energy"].includes(p.key))return "";
  if(p.key==="heat"){
    const zones=heatZones(p);
    const zone=zones.find(m=>m[1]===app.zoneChoice?.[w.id]) || zones.find(m=>available(states[m[1]])) || zones[0];
    if(zone)return zoneControls(zone,app,w.id);
    items=reading(l.house,"sensor","История")+reading(l.tank,"humidity","Бойлер");
  }else if(p.key==="vent"){
    items=reading(l.mode,"tune","Режим")+history;
  }else{
    items=group("wash","cycle","Промывка")+(p.key==="soft" && [l.salt,l.measure,l.filled,l.saltKg].some(id=>states[id])?
      group("brine","salt","Соль"):history);
  }
  return items?`<div class="machine-actions">${items}</div>`:"";
}
const WATER_ACTIONS={
  measure:["Измерить уровень","Запросить новое измерение уровня соли?"],
  filled:["Бак заполнен","Отметить полную засыпку соли? Контроллер пересчитает запас."],
  abort:["Прервать промывку","Прервать текущую регенерацию? Клапан завершит цикл и может повторить его на следующий день."]
};
function waterAllowed(p,action,app){
  const states=app.h.states,l=p.links,id=l[action];
  if(!Object.hasOwn(WATER_ACTIONS,action) || !id || domainOf(id)!=="button" || app.offline ||
     !available(states[id]) || app.pending.has(id) || (l.link && states[l.link]?.state!=="on"))return false;
  return action==="abort"?states[l.reg]?.state==="on":!l.reg || states[l.reg]?.state==="off";
}
function waterDetails(p,part,app){
  const l=p.links,states=app.h.states,brine=part==="brine";
  const washing=states[l.reg]?.state==="on";
  const metrics=brine?[["Запас соли",l.salt,"%"],["В баке",l.saltKg,"кг"]]:
    [["Ресурс",l.resource,"%"],["Осталось воды",l.remaining,"м³",2],["Следующая промывка",l.next],["До промывки",l.days,"дн."],
     ...(washing?[["Этап",l.stage],["Выполнено",l.progress,"%"],["Осталось",l.left,"мин"]]:[])];
  const meter=brine?l.salt:washing?l.progress:l.resource;
  const percent=numeric(states[meter])?clamp(states[meter].state,0,100):null;
  const rows=metrics.filter(m=>states[m[1]]).map(m=>{
    const [n,u]=plantReading(m,states);
    return `<div class="reading"><span>${esc(m[0])}</span><b>${esc(n)} ${esc(u)}</b></div>`;
  }).join("");
  const controls=(brine?["measure","filled"]:washing?["abort"]:[]).filter(k=>states[l[k]]).map(k=>
    `<button data-water="${k}" ${waterAllowed(p,k,app)?"":"disabled"}>${WATER_ACTIONS[k][0]}</button>`).join("");
  return `<div class="water-info" style="--machine:${p.accent}">
    <small>${esc(PLANT_NAMES[p.key])} · ${esc(plantView(p,states,app.offline).status)}</small>
    ${percent!=null?`<progress value="${percent}" max="100" aria-label="${brine?"Запас соли":washing?"Промывка":"Ресурс"}"></progress>`:""}
    ${rows||"<p>Нет показаний</p>"}${controls}</div>`;
}
