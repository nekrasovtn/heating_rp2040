// Bind by ESP registry keys. Entity IDs and translated HA names can change.
const PLANT_ROOM=":boilernaya";
const PLANT_NAMES={heat:"Отопление",vent:"Вентиляция",ox:"Оксидайзер",soft:"Умягчитель"};
function plantWidget(key){
  return {id:"plant-"+key,equipment:key,room:PLANT_ROOM,entities:[],width:"wide",height:2,mode:"normal"};
}
function equipmentFor(config,states){
  const {H={},V={},W={},S={},B={}}=config?.maps||{};
  const prefix=(map,start)=>map[Object.keys(map).find(key=>key.startsWith(start))];
  const plants={};
  const add=(key,accent,metrics,links={})=>{
    const ids=[...new Set([...Object.values(links),...metrics.map(m=>m[1])].filter(Boolean))];
    if(!ids.some(id=>states[id]))return;
    plants[key]={key,accent,ids,links,metrics:metrics.filter(m=>states[m[1]])};
  };
  const zones=(config?.zones||[]).filter(z=>!z.inactive).map(z=>[z.name,H["climate/"+z.code+" "+z.base],"°"]);
  add("heat","#f08a50",[
    ["В доме",H["sensor/K8 Дом: средняя температура"],"°"],
    ["Подача",H["sensor/Подача (общая)"],"°"],
    ["Обратка",H["sensor/Обратка (общая)"],"°"],
    ["Бойлер",H["sensor/Boiler Бойлер: температура"],"°"],
    ["Дом теряет",prefix(H,"sensor/K4 Дом: теряет сейчас"),"кВт"],...zones
  ],{demand:prefix(H,"binary_sensor/Котёл: запрос тепла")});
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
    ],{link:map["binary_sensor/Valve link"],reg,resource,progress,flow,left,salt:soft?salt:null});
  }
  if(scheme==="Один клапан с солью")valve("soft",W,"Oxidizer");
  else{
    valve("ox",W,"Oxidizer");
    if(scheme!=="Один клапан без соли")valve("soft",S,"Softener");
  }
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
  return [(+raw).toLocaleString("ru",{maximumFractionDigits:digits}),
    ({"°C":"°","℃":"°","m³":"м³","L":"л","m³/h":"м³/ч","L/min":"л/мин",W:"Вт",kW:"кВт",min:"мин",kg:"кг"})[unit]||unit];
}
function plantView(p,states,offline){
  const {key,metrics,links:l}=p;
  const state=id=>available(states[id])?states[id].state:null;
  const disconnected=offline || (l.link && state(l.link)!=="on") || !p.ids.some(id=>available(states[id]));
  const washing=state(l.reg)==="on";
  const active=!disconnected && (state(l.demand)==="on" || washing ||
    ((key!=="vent" || !l.demand) && +state(l.flow)>0));
  const low=state(l.salt)!=null && +state(l.salt)<15;
  let status=key==="heat"?(active?"Запрос тепла":"Ожидание"):
    key==="vent"?(state(l.mode)|| (active?"Есть запрос":"Ожидание")):
    washing?"Промывка":low?"Мало соли":active?"Фильтрация":"В работе";
  if(key==="heat" && !l.demand)status="Климат";
  if(l.demand && state(l.demand)==null && !state(l.mode))status="Нет данных";
  if(disconnected)status="Нет связи";
  const progress=washing?metrics.find(m=>m[1]===l.progress):null;
  const main=progress || metrics[0];
  const facts=metrics.filter(m=>m!==main);
  if(washing)facts.sort((a,b)=>Number(b[1]===l.left)-Number(a[1]===l.left));
  return {active,status,warn:disconnected||low,main,facts};
}
function plantFace(p,states,offline,uid,title,mode){
  const {active,status,warn,main,facts}=plantView(p,states,offline);
  const [value,unit]=plantReading(main,states);
  const stat=m=>{
    const [n,u]=plantReading(m,states);
    return `<span><small>${esc(m[0])}</small><b>${esc(n)} ${esc(u)}</b></span>`;
  };
  return `<span class="machine-head"><strong>${esc(title||PLANT_NAMES[p.key])}</strong>
    <span class="machine-state ${warn?"alert":""}">${esc(status)}</span></span>
    <span class="machine-core"><span><small>${esc(main?.[0])}</small>
    <span class="machine-value">${esc(value)}<small>${esc(unit)}</small></span></span>
    ${plantArt(p.key,uid,active)}</span>
    ${mode==="compact"||!facts.length?"":`<span class="machine-stats">${facts.slice(0,mode==="full"?4:2).map(stat).join("")}</span>`}`;
}

// Small purpose-drawn equipment portraits. Every gradient belongs to a single tile.
function plantArt(key,id,active){
  const paint=name=>"url(#"+id+name+")";
  const metal=paint("steel"),tint=paint("tank"),dark=paint("coal");
  const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join("");
  let art="";
  if(key==="heat"){
    art=`<path d="M22 62V105H8M137 63V105H153" stroke="#64707b" stroke-width="8" fill="none"/>
      <rect x="14" y="34" width="130" height="60" rx="8" fill="#627282"/>
      ${repeat(9,i=>`<rect x="${17+i*14}" y="29" width="13" height="69" rx="5" fill="${metal}"/>
      <rect x="${20+i*14}" y="33" width="6" height="58" rx="3" fill="${active?"#ffc497":"#e0e6ea"}" opacity=".8"/>`)}
      <rect x="5" y="36" width="17" height="20" rx="5" fill="${dark}"/>
      <rect x="2" y="37" width="8" height="18" rx="3" fill="${metal}"/>
      <g class="steam" stroke="var(--machine)" stroke-width="3" stroke-linecap="round" fill="none">
      ${repeat(4,i=>`<path d="M${42+25*i} 23q-6-5 0-10t0-9"/>`)}</g>`;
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
