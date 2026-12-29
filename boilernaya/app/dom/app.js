const DOMAIN = {
  light:["Свет","lightbulb-outline"], switch:["Выключатель","toggle-switch-outline"],
  vacuum:["Уборка","robot-vacuum"], fan:["Вентиляция и очистка","fan"],
  climate:["Климат","thermostat"], humidifier:["Увлажнение","air-humidifier"],
  air_purifier:["Очистка воздуха","air-purifier"], cover:["Шторы и жалюзи","blinds-horizontal"],
  media_player:["Медиа","speaker"], sensor:["Датчик","chart-line"],
  binary_sensor:["Датчик","motion-sensor"], weather:["Погода","weather-partly-cloudy"],
  input_boolean:["Переключатель","toggle-switch-outline"], button:["Кнопка","gesture-tap-button"],
  scene:["Сценарий","palette-outline"], script:["Сценарий","play-box-outline"],
  camera:["Камера","cctv"], lock:["Замок","lock-outline"], select:["Режим","tune-variant"],
};
const TOGGLE = new Set(["light","switch","fan","humidifier","input_boolean"]);
const SENSORS = new Set(["temperature","humidity","power","energy","pm25","pm10","aqi","carbon_dioxide","volatile_organic_compounds"]);
const STATE = {
  sunny:"Солнечно", "clear-night":"Ясная ночь", cloudy:"Облачно", partlycloudy:"Переменная облачность",
  fog:"Туман", hail:"Град", lightning:"Гроза", "lightning-rainy":"Гроза с дождём", pouring:"Ливень",
  rainy:"Дождь", snowy:"Снег", "snowy-rainy":"Мокрый снег", windy:"Ветрено", "windy-variant":"Ветрено",
  heating:"Нагрев",cooling:"Охлаждение",fan_only:"Вентиляция",dry:"Осушение",heat_cool:"Авто",away:"Вне дома",
  low:"Низкая",medium:"Средняя",high:"Высокая",quiet:"Тихий",vertical:"Вертикально",horizontal:"Горизонтально",both:"Оба направления",
  on:"Включено",off:"Выключено",unavailable:"Недоступно",unknown:"Нет данных",
  home:"Дома",docked:"На базе",cleaning:"Убирает",returning:"Возвращается",paused:"На паузе",
  idle:"Ожидает",error:"Ошибка",playing:"Воспроизводит",open:"Открыто",closed:"Закрыто",
  locked:"Заперт",unlocked:"Открыт",heat:"Отопление",cool:"Охлаждение",auto:"Авто",eco:"Эко",comfort:"Комфорт",sleep:"Сон",none:"Без программы",
};
const ALL = "*";
const nativeHome=location.pathname==="/boilernaya-android/index.html" && /BoilernayaAndroid\//.test(navigator.userAgent);
const carCard=()=>nativeHome?customElements.get("dom-li9"):null;
const androidWebView=!nativeHome && /Android/i.test(navigator.userAgent) &&
  (!!window.externalApp || !!window.externalAppV2 || /; wv\)|Home Assistant|HomeAssistant/i.test(navigator.userAgent));
const iosCompanion=(/iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1)) &&
  (!!window.webkit?.messageHandlers?.externalBus || /Home Assistant|HomeAssistant/i.test(navigator.userAgent));
const homePath="/local/boilernaya/dom/index.html";
const dashboardPath="/boilernaya-home/overview";
const widgetPrefix="boilernaya_dom_android_";
const isPhoneService=key=>/^mobile_app_[a-z0-9_]+$/.test(key);
const isLauncher=id=>id.startsWith("script."+widgetPrefix);

function openCompanionSettings(){
  const payload={type:"config_screen/show"};
  try{
    if(window.externalAppV2?.postMessage)
      window.externalAppV2.postMessage(JSON.stringify({type:"externalBus",payload}));
    else if(window.externalApp?.externalBus)window.externalApp.externalBus(JSON.stringify(payload));
    else return false;
    return true;
  }catch{return false;}
}

function sameConfig(a,b){
  if(a===b)return true;
  if(!a || !b || typeof a!=="object" || typeof b!=="object" || Array.isArray(a)!==Array.isArray(b))return false;
  return Object.keys(a).length===Object.keys(b).length &&
    Object.keys(b).every(key=>Object.hasOwn(a,key) && sameConfig(a[key],b[key]));
}

// Ask Companion for its own opaque widget action. Never synthesize its payload.
async function nativeWidget(h,id){
  const bridge=h.auth?.external;
  if(!bridge?.config?.hasEntityAddTo || !bridge.sendMessage || !bridge.fireMessage)return null;
  try{
    const result=await Promise.race([
      bridge.sendMessage({type:"entity/add_to/get_actions",payload:{entity_id:id}}),
      new Promise(resolve=>setTimeout(resolve,3000))
    ]);
    const entry=result?.actions?.find(a=>a.enabled && a.mdi_icon==="mdi:shape" && a.app_payload);
    if(entry)return ()=>bridge.fireMessage({type:"entity/add_to",payload:{entity_id:id,app_payload:entry.app_payload}});
  }catch{ /* Older app releases only support manual widget placement. */ }
  return null;
}

// A named HA script holds the nested command. Never run it during setup.
async function prepareWidget(h,phone){
  if(!h.user?.is_admin || !isPhoneService(phone))throw new Error("Выберите телефон под учётной записью администратора.");
  const services=await h.callWS({type:"get_services"});
  if(!Object.hasOwn(services.notify||{},phone))throw new Error("Телефон больше не зарегистрирован в HA.");
  const key=widgetPrefix+phone.slice("mobile_app_".length);
  const path="/api/config/script/config/"+key;
  const action="script."+key;
  const script={
    alias:"Мой дом · "+phone.slice("mobile_app_".length).replaceAll("_"," "),icon:"mdi:home-variant",mode:"single",
    sequence:[{action:"notify."+phone,data:{message:"command_webview",data:{command:dashboardPath,ttl:0,priority:"high"}}}]
  };
  const existing=await h.fetchWithAuth(path,{cache:"no-store"});
  if(existing.status===404 && !services.script?.[key] && !h.states[action]){
    const response=await h.fetchWithAuth(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(script)});
    if(!response.ok || (await response.json()).result!=="ok")throw new Error("HA не сохранил сценарий. Проверьте права и настройки сценариев.");
  }else if(existing.ok){
    const old=await existing.json();
    if(!sameConfig(old,script))
      throw new Error("Имя занято другим сценарием. Он сохранён без изменений. Используйте закреплённый ярлык.");
  }else throw new Error("Не удалось проверить существующий сценарий. Изменения не внесены.");
  if(existing.ok && !services.script?.[key])
    throw new Error("Сценарий сохранён, но ещё недоступен. Проверьте раздел «Сценарии» в HA.");
  return action;
}
const esc = value => String(value ?? "").replace(/[&<>"']/g, char =>
  ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char]);
const domainOf = id => id.split(".",1)[0];
const options = (values, current) => values.map(([value, name]) =>
  `<option value="${esc(value)}"${value === current ? " selected" : ""}>${esc(name)}</option>`).join("");
const AP = window.BoilernayaAppearance;
const MODES = [["compact","Минимум"],["normal","Расширенная"],["full","Полная"]];
const THEMES = [["boilernaya","Бойлерная"],["sand","Атлас"],["night","Спектр"],["folio","Журнал"],["wave","Волна"],["console","Приборы"]];
const PROFILE_KEY="boilernaya_dom_profile";
const clamp = (n,l,h) => Math.min(h,Math.max(l,Number(n)||0));
const copy = obj => JSON.parse(JSON.stringify(obj));
const fmt = n => Number(n).toLocaleString("ru",{maximumFractionDigits:1});
const available = s => s && s.state !== "unavailable" &&
  (s.state !== "unknown" || ["button","input_button","scene","script"].includes(domainOf(s.entity_id||"")));
const numeric = s => available(s) && s.state !== "" && Number.isFinite(Number(s.state));
const symbols = {
  message:"M6 4h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-7l-6 3v-3a3 3 0 0 1-2-3V7a3 3 0 0 1 3-3Z M7 9h10M7 13h6",
  printer:"M4 3h16v18H4zM5 8h14M9 8v4h6V8M8 17h8",
  ac:"M2 5h20v9H2zM5 11h14M8 17l-2 3m6-3v4m4-4 2 3",
  door:"M4 21h16M6 21V3h12v18M14 13h1",
  motion:"M10 4a2 2 0 1 0 4 0 2 2 0 1 0-4 0M5 12l5-4 6 4h4m-9-3-2 6 6 2 2 5M9 15l-5 6",
  smoke:"M5 18q-4-4 1-7-1-8 7-6 4-1 5 5 6 0 2 8H5ZM10 15l2-5 2 5",
  moon:"M20 14A9 9 0 0 1 10 3a9 9 0 1 0 10 11Z",
  screen:"M7 2h10q2 0 2 2v16q0 2-2 2H7q-2 0-2-2V4q0-2 2-2zM11 18h2",
  qr:"M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h2v2h-2zM21 15v3m-6 3h6",
  clock:"M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 7v5l3 2",
  check:"M4 13l5 5L20 6",
  network:"M2 8q10-9 20 0M5 12q7-6 14 0M8 16q4-3 8 0M12 20h.1",
  people:"M4 20v-1a6 6 0 0 1 12 0v1M6.5 7a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0M17 5a3 3 0 0 1 0 6m1 3q4 1 3 6",
  info:"M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 11v5m0-9v.5",
  download:"M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4",
  service:"M14 4a5 5 0 0 0-5 7l-6 6a2.8 2.8 0 0 0 4 4l6-6a6 6 0 0 0 7-8l-4 4-3-1-1-3 3-3Z",
  bell:"M4 17q2-3 2-7a6 6 0 0 1 12 0q0 4 2 7ZM10 20q2 2 4 0",
  cycle:"M4 10a8 8 0 0 1 14-4l2 3M20 4v5h-5M20 14a8 8 0 0 1-14 4l-2-3M4 20v-5h5",
  salt:"M5 6h14l-1 15H6zM4 3h16v3H4zM9 13h6m-3-3v6",
  rooms:"M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  search:"M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0M15 15l6 6",
  lock:"M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zM12 14v3",
  camera:"M3 7h4l2-3h6l2 3h4v13H3zM8 13a4 4 0 1 0 8 0 4 4 0 1 0-8 0",
  edit:"M4 16 16 4q2-2 4 0t0 4L8 20l-5 1z M14 6l4 4",
  more:"M5 11a1 1 0 1 0 .1 0M12 11a1 1 0 1 0 .1 0M19 11a1 1 0 1 0 .1 0",
  add:"M12 5v14M5 12h14", minus:"M5 12h14", close:"M6 6l12 12M6 18 18 6",
  home:"M3 11l9-8 9 8v9h-6v-6H9v6H3z", back:"M19 12H5l6-6m-6 6 6 6",
  light:"M9 17c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9zM10 21h4",
  switch:"M8 3h8q5 0 5 5v8q0 5-5 5H8q-5 0-5-5V8q0-5 5-5zM9 10v3m6-3v3",
  power:"M12 3v9M7 6a8 8 0 1 0 10 0",
  vacuum:"M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M5 17h14M10 9h4",
  previous:"M5 5v14M19 5 8 12l11 7z",next:"M19 5v14M5 5l11 7-11 7z",
  play:"M7 4v16l12-8z",pause:"M9 5v14m6-14v14",stop:"M6 6h12v12H6z",
  climate:"M9 13V5a3 3 0 0 1 6 0v8a5 5 0 1 1-6 0M12 10v7m6-11h3m-3 4h2",
  humidity:"M12 2C9 7 5 10 5 14a7 7 0 0 0 14 0c0-4-4-7-7-12zM9 15q0 2 2 2",
  fan:"M3 8h11a3 3 0 1 0-3-3M2 12h17a2.5 2.5 0 1 0-2-4M5 16h9a3 3 0 1 1-3 3",
  cover:"M3 4h18M5 4v14h14V4M5 9h14M5 14h14M12 18v3",
  media_player:"M4 14v-3a8 8 0 0 1 16 0v3M4 13h4v7H6q-2 0-2-2zm16 0h-4v7h2q2 0 2-2z",
  sun:"M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1",
  weather:"M5 12a6 6 0 0 1 11-5M4 18a3 3 0 1 1 1-6 5 5 0 0 1 10-1 4 4 0 1 1 2 7z",
  plant:"M3 19V9l6 3V8l6 3V4h5v15H3ZM7 16h1m4 0h1m4 0h1",
  energy:"M14 2 4 14H11L10 22 20 10H13Z",
  sensor:"M3 5v15h18M6 15l4-6 4 3 6-8",
  tune:"M4 7h6m4 0h6M4 17h10m4 0h2M10 5h4v4h-4zM14 15h4v4h-4z",
  drag:"M7 8h10M7 12h10M7 16h10",resize:"M5 19 19 5M12 19h7v-7",
  left:"M15 6l-6 6 6 6",right:"M9 6l6 6-6 6",
  up:"M6 15l6-6 6 6",down:"M6 9l6 6 6-6",
  heart:"M12 20 4 12Q0 6 6 4q3-1 6 3 3-4 6-3 6 2 2 8z",
  scene:"M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z",
};
function icon(key) {
  return symbols[key] ? `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${symbols[key]}"/></svg>` :
    icon("rooms");
}
const btn = (ui,key,label,extra="") => `<button data-icon-only data-ui="${ui}" aria-label="${esc(label)}" title="${esc(label)}" ${extra}>${icon(key)}</button>`;
function registry(source,key) {
  return Array.isArray(source) ? Object.fromEntries(source.filter(Boolean).map(item=>[item[key],item])) : source || {};
}
function dimensions(w,cols) {
  const pos = w.grid?.[cols] || {};
  const width = pos.width ?? (w.width==="wide" ? 2 : 1);
  const height = pos.height ?? (w.equipment==="heat" && w.mode!=="compact"?Math.max(3,w.height||0):
    w.height ?? Math.max(w.entities.length*2,w.mode==="full"?3:2));
  return {x:pos.x,y:pos.y,width:clamp(width,1,cols),height:clamp(height,1,10)};
}
// Reserve positioned cards before packing the remaining ones. Moving one card takes priority.
function arrange(widgets,cols,active) {
  const cells = new Set(), result = new Map();
  const order = w=>w.id===active ? 0 : w.grid?.[cols]?.x!=null ? 1 : 2;
  for (const w of [...widgets].sort((a,b)=>order(a)-order(b))) {
    let {x,y,width,height} = dimensions(w,cols);
    const start = clamp(y,0,500)*cols + clamp(x,0,cols-width);
    for(let i=start;;i++) {
      x=i%cols; y=Math.floor(i/cols);
      if(x+width>cols) continue;
      const slots=Array.from({length:height*width},(_,n)=>i+Math.floor(n/width)*cols+n%width);
      if(slots.some(k=>cells.has(k))) continue;
      slots.forEach(k=>cells.add(k));
      result.set(w.id,{x,y,width,height});
      break;
    }
  }
  return result;
}
const gridStyle = p=>`grid-area:${p.y+1}/${p.x+1}/span ${p.height}/span ${p.width}`;
const numSensor = (id,h)=>domainOf(id)==="sensor" && numeric(h.states[id]);
function makeWidget(id,room,h) {
  const type=domainOf(id), plot=numSensor(id,h), big=type==="vacuum" || plot;
  return {id,room,entities:[{id}],mode:big?"full":"normal",width:big?"wide":"normal",height:big?3:2};
}
const curves=customElements.get("dom-home-systems").curves;
function chartTime(t,date=false){
  return new Date(t).toLocaleString("ru",date?{day:"2-digit",month:"2-digit"}:{hour:"2-digit",minute:"2-digit"});
}
// Reduce long recorder streams once per fetch. Keep their time-weighted mean
// separately because a short power spike can survive thinning but not its duration.
function historySeries(raw,hours){
  const time=Date.now(),start=time-hours*3600000;
  let mean=null;
  if(raw.length>240){
    let area=0,duration=0;
    for(let i=0;i<raw.length;i++){
      const dt=Math.min(time,raw[i+1]?.[0]??time)-Math.max(start,raw[i][0]);
      if(dt>0){area+=dt*raw[i][1];duration+=dt;}
    }
    if(duration)mean=area/duration;
  }
  return {time,points:curves.thin(raw,240),mean,ready:true};
}
function plot(raw,hours,style,uid,{unit="",big=false,target=null,mean=null}={}){
  const now=Date.now(),start=now-hours*3600000;
  const {min,max,avg}=curves.chartSummary(raw,start,now,true);
  if(min==null)return "";
  const pts=raw.filter(([t])=>t>=start);
  const prev=raw[raw.length-pts.length-1];
  if(prev && pts[0]?.[0]!==start)pts.unshift([start,prev[1]]);
  const lo=Math.min(min,target??min),hi=Math.max(max,target??max);
  const pad=lo===hi?Math.max(.5,Math.abs(hi)*.02):0;
  const left=big?48:2,right=big?324:298,top=big?30:6,bottom=big?136:54;
  const x=t=>left+(right-left)*clamp((t-start)/(now-start),0,1),y=v=>bottom-(bottom-top)*(v-lo+pad)/(hi-lo+2*pad);
  const coords=pts.map(([t,v])=>[x(t),y(v)]);
  const path=curves.linePath(coords,style!=="step");
  const [endX,endY]=coords.at(-1);
  const grid=[hi+pad,(hi+lo)/2,lo-pad].map(v=>
    `<path d="M${left} ${y(v)}H${right}" stroke="currentColor" opacity=".14" stroke-dasharray="3 4"/>
    ${big?`<text x="42" y="${y(v)+4}" text-anchor="end">${fmt(v)}</text>`:""}`).join("");
  const times=big?[0,1,2,3].map(i=>{
    const t=start+(now-start)*i/3;
    return `<text x="${x(t)}" y="156" text-anchor="${i===3?"end":i?"middle":"start"}">${chartTime(t,hours>24)}</text>`;
  }).join(""):"";
  const cursor=big?`<g class="cursor" visibility="hidden"><path stroke="currentColor" stroke-dasharray="2 3" opacity=".6"/>
    <circle r="4" fill="var(--tone)" stroke="currentColor"/><text x="185" y="15" text-anchor="middle"></text></g>`:"";
  const summary=big?`<div class="chart-summary">${[["Минимум",min],["Среднее",mean??avg],["Максимум",max]].map(([label,v])=>
    `<span><small>${label}</small><b>${v==null?"—":fmt(v)+" "+esc(unit)}</b></span>`).join("")}</div>`:
    `<div class="row spread small"><span>${hours} ч</span><span>${fmt(min)} – ${fmt(max)} ${esc(unit)}</span></div>`;
  return `<div class="charts ${big?"history-detail":""}"><svg class="chart" viewBox="${big?"0 0 330 164":"0 0 300 60"}" preserveAspectRatio="none" aria-hidden="true"
    ${big?`data-samples="${JSON.stringify(pts.map(([t,v],i)=>[t,v,...coords[i]]))}" data-unit="${esc(unit)}"`:""}>
    <defs><linearGradient id="${uid}" x2="0" y2="1"><stop stop-color="var(--tone)" stop-opacity=".38"/><stop offset="1" stop-color="var(--tone)" stop-opacity=".02"/></linearGradient></defs>
    ${grid}${times}<path d="${path}V${bottom}H${coords[0][0]}Z" fill="url(#${uid})"/>
    ${target==null?"":`<path class="target-line" d="M${left} ${y(target)}H${right}" stroke="currentColor" opacity=".7" stroke-width="1.5" stroke-dasharray="5 4"/>`}
    <path d="${path}" stroke="var(--tone)" stroke-linejoin="round" fill="none" stroke-width="2.1" vector-effect="non-scaling-stroke"/>
    <circle cx="${endX}" cy="${endY}" r="2" fill="var(--tone)"/>${cursor}</svg>${summary}</div>`;
}
function chartCursor(e){
  const svg=e.target.closest("svg[data-samples]");
  if(!svg)return;
  const box=svg.getBoundingClientRect(),at=(e.clientX-box.left)*330/box.width;
  if(svg.lastData!==svg.dataset.samples){
    svg.lastData=svg.dataset.samples;
    svg.samples=JSON.parse(svg.lastData);
  }
  const samples=svg.samples;
  const [t,v,x,y]=samples.reduce((a,b)=>Math.abs(a[2]-at)<Math.abs(b[2]-at)?a:b);
  const cursor=svg.querySelector(".cursor");
  cursor.setAttribute("visibility","visible");
  cursor.querySelector("path").setAttribute("d","M"+x+" 25V137");
  cursor.querySelector("circle").setAttribute("cx",x);
  cursor.querySelector("circle").setAttribute("cy",y);
  cursor.querySelector("text").textContent=chartTime(t,true)+" · "+chartTime(t)+"   "+fmt(v)+" "+svg.dataset.unit;
}
// Keep native focus, pointer capture, SVG transitions and playing animations across state updates.
function patchHTML(root,html){
  const next=document.createElement("template");
  next.innerHTML=html;
  function patch(parent,source){
    for(let i=0;i<source.childNodes.length;i++){
      const after=source.childNodes[i],before=parent.childNodes[i];
      if(!before){parent.append(after.cloneNode(true));continue;}
      if(before.nodeName==="DETAILS" && before.open && after.nodeName==="DETAILS")after.open=true;
      if(before.isEqualNode(after))continue;
      if(before.nodeName!==after.nodeName || before.nodeType!==1){
        before.replaceWith(after.cloneNode(true));continue;
      }
      for(const attr of [...before.attributes])if(!after.hasAttribute(attr.name))before.removeAttribute(attr.name);
      for(const attr of after.attributes)if(before.getAttribute(attr.name)!==attr.value)before.setAttribute(attr.name,attr.value);
      patch(before,after);
      if(before.matches("input,select") && !before.matches(":active,:focus"))before.value=after.value;
    }
    while(parent.childNodes.length>source.childNodes.length)parent.lastChild.remove();
  }
  patch(root,next.content);
}

// Prefer device registry siblings over vendor-specific state attributes.
const readings={
  pm25:["PM2.5","мкг/м³","pm2_5","pm25","pm2_5_density","pm2.5","pm_2_5"],
  aqi:["AQI","","aqi","air_quality_index"],quality:["Воздух","","air_quality"],
  humidity:["Влажность","%","current_humidity","humidity"],
  filter:["Фильтр","%","filter_life_remaining","filter_remaining","filter_life_left","filter_life_level","filter_life","filter_remaining_percent"],
  days:["До замены","дн.","filter_days_left","filter_days_remaining"],
  used:["Отработано","ч","filter_hours_used","filter_use_hours"],
  temperature:["Температура","°C","current_temperature","temperature"],
  carbon_dioxide:["CO₂","ppm","co2","carbon_dioxide"],pm10:["PM10","мкг/м³","pm10"],
  volatile_organic_compounds:["ЛОС","","voc","tvoc"],
  area:["Убрано","м²","cleaned_area","clean_area"],duration:["Время уборки","мин","cleaning_time","clean_time"],
  brush:["Щётка","%","main_brush_life_remaining"],power:["Мощность","Вт","current_power_w","power"],
  energy:["Энергия","кВт·ч","today_energy","energy"],battery:["Заряд","%","battery_level"]
};
function speedName(value){
  const n=String(value).trim().toLowerCase();
  const names={"安静":"Тихо","静音":"Тихо","静音档":"Тихо","轻柔":"Бережно","节能":"Эко","标准":"Стандарт","标准档":"Стандарт",
    "正常":"Стандарт","普通":"Обычный","中档":"Средняя","强力":"Мощно","强劲":"Мощно","强力档":"Мощно","超强":"Турбо","超强档":"Турбо","最大":"Максимум","关闭":"Выкл.","自动":"Авто","仅拖地":"Только мытьё",
    quiet:"Тихо",silent:"Тихо",standard:"Стандарт",balanced:"Баланс",strong:"Мощно",turbo:"Турбо",max:"Максимум",normal:"Обычный",auto:"Авто",gentle:"Бережно"};
  return names[n]||names[n.replace(/模式|吸力|风力|风速|档位|档/g,"")]||value;
}
const pluginTypes=new Set(["fan","air_purifier","humidifier","climate","vacuum","switch","light","cover","media_player","water_heater"]);
function readingKind(id,a){
  if(!["duration","area"].includes(a.device_class) && Object.hasOwn(readings,a.device_class))return a.device_class;
  const name=(id+" "+(a.friendly_name||"")).toLowerCase().replace(/_/g," ");
  if(/фильтр|filter/.test(name)){
    if(/износ|spent|usage percent/.test(name))return;
    if(/hours? used|use hours|использован|наработка|elapsed|usage|used/.test(name))return "used";
    if(/days?|дн|сут/.test(name) || ["d","дн"].includes(a.unit_of_measurement))return "days";
    if(a.unit_of_measurement==="%" || (!a.unit_of_measurement && /life remaining|remaining percent|остаточный ресурс/.test(name)))return "filter";
  }
  if(/pm[ .,-]?2[ .,-]?5/.test(name))return "pm25";
  if(/pm ?10/.test(name))return "pm10";
  if(/aqi|air quality index|индекс качества/.test(name))return "aqi";
  if(/air quality|качество воздуха/.test(name))return "quality";
  if(/humidity|влажност/.test(name))return "humidity";
  if(/co₂|co2|углекисл/.test(name))return "carbon_dioxide";
  if(/clean(ed|ing)? area|площадь уборки/.test(name))return "area";
  if(/clean(ing)? (time|duration)|время уборки/.test(name))return "duration";
  if(/brush|щ[её]тк/.test(name) && a.unit_of_measurement==="%" && !/used|износ/.test(name))return "brush";
}
class DomApplication extends HTMLElement {
  constructor(){
    super();
    this.attachShadow({mode:"open"});
    this.shadowRoot.innerHTML=`<style>${STYLE}</style><div class="palette"><div class="page"><div class="inner"></div><div class="dock" role="navigation" aria-label="Разделы"></div><dialog></dialog><div class="toast" role="status"></div></div></div>`;
    this.page=this.shadowRoot.querySelector(".page");
    this.view="home";
    this.dock=this.page.querySelector(".dock");
    this.main=this.page.querySelector(".inner");
    this.sheet=this.page.querySelector("dialog");
    this.room=ALL;
    this.cols=2;
    this.pending=new Set();
    this.remotes=new Map();
    this.desiredSpeed=new Map();
    this.historyCache=new Map();
    this.fallback={};
    this.shared={};
    this.resizeObserver=new ResizeObserver(([entry])=>{
      const width=entry.contentRect.width;
      const cols=width>=1000?6:width>=670?4:width>=515?3:2;
      if(width && this.cols!==cols){this.cols=cols;this.render();}
    });
    this.installChoices(this.page);
    this.page.addEventListener("click",e=>this.onClick(e));
    this.page.addEventListener("input",e=>this.onInput(e));
    this.page.addEventListener("change",e=>this.onInput(e));
    this.page.addEventListener("pointerdown",e=>this.beginDrag(e));
    this.page.addEventListener("pointermove",e=>this.dragMove(e));
    for(const ev of ["pointerup","pointercancel","lostpointercapture"])
      this.page.addEventListener(ev,e=>this.endDrag(e));
    this.sheet.addEventListener("pointerdown",e=>this.dialInput(e));
    for(const type of ["pointermove","pointerup","pointercancel","lostpointercapture","keydown"])
      this.sheet.addEventListener(type,e=>this.dialInput(e));
    this.sheet.addEventListener("pointerdown",chartCursor);
    this.sheet.addEventListener("pointermove",chartCursor);
    this.sheet.addEventListener("cancel",e=>{e.preventDefault();this.dismiss();});
    this.sheet.addEventListener("click",e=>{
      if(e.target!==this.sheet)return;
      const r=this.sheet.getBoundingClientRect();
      if(e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom)this.dismiss();
    });
    this.sheet.addEventListener("close",()=>{if(this.sheet.open)return;this.stopPrinter?.();if(this.quickFacts){this.quickFacts=false;this.draft=null;}
      if(this.quickLook){this.quickLook=false;this.draft=null;this.undo=[];}
      this.serviceDesk?.dispose();this.serviceDesk=null;this.modal=null;this.parentDevice=null;this.fromSummary=false;this.sheet.replaceChildren();this.render();});
  }

  configure(config){
    if(!config.linked && JSON.stringify(this.cfg?.layout)!==JSON.stringify(config.layout))this.saved=null;
    this.cfg=config;
    this.defaults=null;
    this.render();
  }
  connectedCallback(){
    this.familyRun={start:null,visit:0};
    this.familyForeground=()=>{
      // Android can notify before or after WebView becomes visible.
      const run=this.familyRun;
      if(document.hidden || run.start==null || performance.now()-run.start>1200){
        run.start=null;
        if(!document.hidden && this.family)this.render();
      }
      this.family?.schedule();
    };
    document.addEventListener("visibilitychange",this.familyForeground);
    window.addEventListener("boilernaya-foreground",this.familyForeground);
    if(nativeHome){
      this.scrollIdle=()=>{
        clearTimeout(this.idleTimer);
        if(!this.scrolling)return;
        this.scrolling=false;
        this.page.classList.remove("in-scroll");
        this.family?.schedule();
        if(this.pendingRefresh){this.pendingRefresh=false;this.refresh();}
      };
      this.scrollTick=()=>{
        if(this.draft || this.sheet.open)return;
        if(!this.scrolling){
          this.scrolling=true;
          this.page.classList.add("in-scroll");
          this.family?.schedule();
        }
        clearTimeout(this.idleTimer);
        this.idleTimer=setTimeout(this.scrollIdle,150);
      };
      window.addEventListener("scroll",this.scrollTick,{passive:true});
      document.addEventListener("scrollend",this.scrollIdle);
    }
    this.resizeObserver.observe(this.main);
    this.render();
    clearInterval(this.timer);
    this.timer=setInterval(()=>{if(!document.hidden){this.refresh();if(nativeHome)void this.promoPrompt();}},60000);
  }
  disconnectedCallback(){
    if(nativeHome){
      window.removeEventListener("scroll",this.scrollTick);
      document.removeEventListener("scrollend",this.scrollIdle);
      this.scrollIdle();
    }
    this.choice?.close();
    this.stopPrinter?.();
    document.removeEventListener("visibilitychange",this.familyForeground);
    window.removeEventListener("boilernaya-foreground",this.familyForeground);
    this.family?.stop();
    this.family=null;
    this.resizeObserver.disconnect();
    clearInterval(this.timer);
    clearTimeout(this.toastTimer);
    clearTimeout(this.cameraTimer);
    this.mapFrame?.controller?.abort();
    this.mapFrame=null;
    cancelAnimationFrame(this.frame);
    this.frame=0;
  }
  set model(h){
    const prev=this.h;
    this.h=h;
    this.queueWidgets?.();
    if(this.view==="plant" && prev?.user?.id===h?.user?.id && h?.states)this.main.querySelector("dom-home-systems")?.bind(this);
    if(!prev || h?.user?.id!==prev.user?.id){
      if(prev){
        this.saved=this.draft=this.drag=this.selected=null;
        this.historyCache=new Map();
        this.remotes.clear();
        this.mapFrame?.controller?.abort();
        this.mapFrame=null;
        this.desiredSpeed.clear();
        this.tracks?.clear();
        this.undo=[];
        this.main.querySelector("dom-home-systems")?.remove();
        this.view="home";
        this.room=ALL;
        this.favorites=false;
        this.weather=null;
        this.systems=[];
        this.houseReady=false;
        this.fallback={};
        this.choice?.close();
        this.sheet.close();
        this.defaults=this.plantConfig=this.shared=null;
      }
      this.loadInbox(h?.user?.id);
      androidPlant?.init(this,h?.user?.id);
      carCard()?.reset(this);
      this.zoneKey="boilernaya.home.zones."+(h?.user?.id||"local");
      this.zoneChoice={};
      try{
        const saved=JSON.parse(localStorage.getItem(this.zoneKey));
        if(saved && typeof saved==="object")this.zoneChoice=saved;
      }catch{}
    }
    if(!h?.states)return;
    const registryChanged=!prev || ["entities","areas","devices"].some(k=>h[k]!==prev[k]);
    if(registryChanged || !this.defaults?.widgets.length)this.defaults=null;
    if(!prev?.states || prev.user?.id!==h.user?.id){
      this.render();
      this.enrich();
      if(this.cfg?.standalone || this.cfg?.linked)void this.loadHouse();
    }else if(registryChanged || h.user!==prev.user || h.themes!==prev.themes || h.userData!==prev.userData ||
      !this.watched?.length || this.watched.some(id=>h.states[id]!==prev.states[id]) ||
      Object.keys(h.states).some(id=>!prev.states[id] && /^(light|weather|script|scene|automation|camera|image)\./.test(id)))this.refresh();
  }
  refresh(){
    if(this.scrolling){this.pendingRefresh=true;return;}
    if(!this.isConnected || this.frame || this.draft || this.drag)return;
    this.frame=requestAnimationFrame(()=>{
      this.frame=0;
      if(this.scrolling){this.pendingRefresh=true;return;}
      if(!this.draft && !this.drag && !this.main.querySelector("input:active,select:focus"))this.render();
    });
  }
  // Registries and the add-on are optional. A failed or delayed call never blocks first paint.
  enrich(){
    const account=this.h?.user?.id;
    const read=async(key,type)=>{
      try{
        const data=await this.h.callWS({type});
        if(this.h?.user?.id!==account)return;
        if(key==="ui"){
          this.shared=data?.ui||{};
          this.weather=data?.weather;
          this.plantConfig=data;
          this.queueWidgets?.();
        }
        else if(key==="entities" && Array.isArray(data?.entities)){
          this.fallback.entities=Object.fromEntries(data.entities.map(e=>[e.ei,{area_id:e.ai,device_id:e.di,platform:e.pl,hidden:e.hb,entity_category:e.ec}]));
        }else this.fallback[key]=data;
        this.defaults=null;
        this.refresh();
      }catch(err){console.debug("Обзор дома",type,err);}
    };
    for(const [key,type] of Object.entries({areas:"area_registry/list",devices:"device_registry/list",entities:"entity_registry/list_for_display"}))
      if(!this.h[key])void read(key,"config/"+type);
    void read("ui","boilernaya/ui");
  }
  displayType(id){return this.deviceClasses?.get(id)||domainOf(id);}
  roomOf(id){
    const e=this.entities[id];
    return e?.area_id || this.devices[e?.device_id]?.area_id || "";
  }
  roomName(id){return id===PLANT_ROOM?"Бойлерная":this.areas[id]?.name || id || "Без комнаты";}
  nameOf(id){return String(this.h.states[id]?.attributes?.friendly_name || id);}
  getLayout(){
    if(this.draft)return this.draft;
    const layout=this.saved || (!this.houseReady && this.cfg.layout);
    // Keep existing positions. Once a user removes a detected card, do not reinsert it.
    const known=layout?.equipmentSeen||[];
    const extra=Object.keys(this.plants).filter(key=>!known.includes(key) &&
      !layout?.widgets?.some(w=>w.equipment===key)).map(plantWidget);
    if(layout?.widgets)return extra.length?{...layout,widgets:[...extra,...layout.widgets]}:layout;
    if(this.defaults)return this.defaults;
    const states=this.h.states, groups=new Map();
    const covered=new Set(Object.values(this.plants).flatMap(p=>p.ids));
    const cars=carCard()?.defaults(this,covered)||[];
    // Controller switches configure equipment. Leave them available in the manual picker.
    const maps=this.plantConfig?.maps||{};
    const controllers=new Set();
    for(const key of ["H","W","S","V"])for(const id of Object.values(maps[key]||{})){
      const device=this.entities[id]?.device_id;
      if(device)controllers.add(device);
      if(id?.startsWith("switch."))covered.add(id);
    }
    const system=(this.systems||this.cfg.systems||[]).filter(id=>states[id] && !covered.has(id));
    const priority=["light","climate","vacuum","fan","switch","humidifier","media_player","cover","sensor","weather","scene","input_boolean","binary_sensor","air_purifier","lock","camera","water_heater"];
    for(const [id,s] of Object.entries(states)){
      const reg=this.entities[id], type=domainOf(id);
      if(type==="switch" && controllers.has(reg?.device_id))continue;
      if(isLauncher(id) || !priority.includes(type) || reg?.hidden || reg?.hidden_by || reg?.entity_category || system.includes(id) || covered.has(id))continue;
      if(type==="sensor" && !SENSORS.has(s.attributes?.device_class))continue;
      if(type==="binary_sensor" && !["window","door","motion","smoke","moisture","opening"].includes(s.attributes?.device_class))continue;
      const room=this.roomOf(id);
      if(!groups.has(room))groups.set(room,[]);
      groups.get(room).push(id);
    }
    const widgets=[];
    for(const [room,ids] of [...groups].sort(([a],[b])=>Number(!a)-Number(!b))){
      ids.sort((a,b)=>Number(!available(states[a]))-Number(!available(states[b])) || priority.indexOf(domainOf(a))-priority.indexOf(domainOf(b)));
      const seen=new Set(), chosen=[], more=[];
      for(const id of ids){
        const type=domainOf(id);
        (seen.has(type)?more:chosen).push(id);
        seen.add(type);
      }
      for(const id of [...chosen,...more].slice(0,room?10:8))widgets.push(makeWidget(id,room,this.h));
    }
    widgets.unshift(...extra,...cars);
    if(system.length)widgets.splice(4,0,{id:"systems",room:"",width:"wide",title:"Бойлерная",mode:"normal",height:Math.max(2,system.length+1),entities:system.map(id=>({id}))});
    return this.defaults={theme:"boilernaya",widgets};
  }
  note(message){
    clearTimeout(this.toastTimer);
    const toast=this.page.querySelector(".toast");
    toast.textContent=message;
    this.toastTimer=setTimeout(()=>toast.textContent="",4500);
  }
  appearance(layout){
    const skin=layout.theme || "boilernaya";
    const ui={theme:"auto",bg:"aurora",accent:"theme",palette:"theme",glass:26,blur:14,...this.shared};
    const skins={sand:{theme:"warm",bg:"hills",accent:"terracotta",blur:0},night:{theme:"graphite",bg:"aurora",accent:"ocean",glass:14},folio:{theme:"warm",bg:"grain",accent:"terracotta"},wave:{theme:"nord",bg:"ribbons",accent:"ocean"},console:{theme:"graphite",bg:"contour",accent:"ocean"}};
    Object.assign(ui,skins[skin]||{},layout.look);
    for(const group of ["menu","sheet"]){
      ui[group+"Glass"]??=ui.glass;
      ui[group+"Blur"]??=ui.blur;
    }
    // Display mode is a phone preference. It takes precedence over HA and skin defaults.
    if(nativeHome){
      const phone=document.documentElement.dataset;
      const dark=phone.dark==null?this.h.themes?.darkMode:phone.dark==="true";
      ui.theme=dark?"graphite":skin==="wave"?"nord":"warm";
    }
    ui.bg_image=layout.look?.bg_image;
    ui.fit=ui.fit||"contain";
    if(ui.bg==="image" && !ui.bg_image)ui.bg="aurora";
    const {css,theme}=AP.themeVars({...ui,bg:ui.bg==="image"?"plain":ui.bg,bg_image:null},this.h.themes?.darkMode);
    this.page.dataset.theme=skin;
    this.page.classList.toggle("native",nativeHome);
    this.page.classList.add("home-client");
    this.page.style.setProperty("--surface-opacity",100-clamp(ui.glass,0,90)*.55+"%");
    this.page.style.setProperty("--surface-blur",clamp(ui.blur,0,36)+"px");
    for(const group of ["menu","sheet"]){
      const opacity=100-clamp(ui[group+"Glass"],0,90)*.55;
      this.page.style.setProperty("--"+group+"-bg",`color-mix(in srgb,var(--solid) ${opacity}%,transparent)`);
      this.page.style.setProperty("--"+group+"-blur",clamp(ui[group+"Blur"],0,36)+"px");
    }
    this.page.style.setProperty("--blur",clamp(ui.blur,0,36)+"px");
    this.page.style.setProperty("--paper",`color-mix(in srgb,var(--solid) ${100-clamp(ui.glass,0,90)}%,transparent)`);
    this.page.style.setProperty("--wall-dim",clamp(ui.dim??18,0,90)+"%");
    this.page.style.setProperty("--wall-fit",ui.fit==="cover"?"cover":"contain");
    const photo=ui.bg==="image" && (!!this.photo && ui.bg_image===this.photo || /^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(ui.bg_image||""))?ui.bg_image:"";
    this.page.classList.toggle("photo",!!photo);
    if(photo!==this.photo){
      this.photo=photo;
      this.page.style.setProperty("--photo",photo?`url("${photo}")`:"none");
    }
    this.page.dataset.base=theme.dark?"graphite":ui.theme==="nord"?"nord":"warm";
    this.page.dataset.motion=ui.anim||"full";
    if(this.css!==css){this.page.parentElement.style.cssText=css;this.css=css;}
    this.page.style.colorScheme=theme.dark?"dark":"light";
    const frame=this.sheet.querySelector("iframe[data-updates]");
    if(frame?.contentDocument?.getElementById("home-style"))styleComponent(this.sheet,frame.contentDocument);
    if(frame && frame.style.colorScheme!==this.page.style.colorScheme){
      frame.style.colorScheme=this.page.style.colorScheme;
      frame.contentWindow?.postMessage({type:"dom-display",dark:theme.dark},location.origin);
    }
    if(ui.glass!=null)this.page.style.setProperty("--alpha",(100-clamp(ui.glass,0,90))+"%");
    this.ui=ui;
  }
  render(){
    if(!this.cfg || !this.h?.states || !this.isConnected)return;
    try{this.draw();}
    catch(error){
      console.error("Обзор дома",error);
      this.lastMarkup=null;
      this.main.innerHTML=`<p>Не удалось показать панель. ${esc(error.message)}</p><button data-ui="retry">Повторить</button>`;
    }
  }
  setOnline(state){
    this.offline=!state;
    this.render();
  }
  get personal(){return this.cfg.standalone || this.cfg.linked;}
  get canEdit(){return !!(this.personal || this.h.user?.is_admin);}
  async loadHouse(){
    const account=this.h.user?.id;
    try{
      const data=await this.readHouse();
      if(this.h.user?.id!==account)return;
      this.saved=data?.layout||null;
      this.systems=data?.systems||[];
      this.houseReady=true;
      this.defaults=null;
      this.refresh();
    }catch{this.note("Нет доступа к раскладке. Показаны доступные устройства.");}
  }
  async readHouse(){
    const [personal,shared]=await Promise.all([
      this.h.callWS({type:"frontend/get_user_data",key:PROFILE_KEY}),
      this.h.callWS({type:"frontend/get_system_data",key:"boilernaya_dom"}).catch(()=>null)
    ]);
    return {layout:personal?.value?.layout||shared?.value?.layout,systems:shared?.value?.systems};
  }
  async persist(layout){
    const account=this.h.user?.id;
    const value=await this.readHouse();
    if(this.h.user?.id!==account)throw new Error("Профиль изменён");
    this.checkVersion(value?.layout);
    await this.h.callWS({type:"frontend/set_user_data",key:PROFILE_KEY,value:{layout}});
  }
  checkVersion(layout){
    if(JSON.stringify(layout??null)!==this.editBase)
      throw new Error("План изменён на другом устройстве. Откройте приложение заново.");
  }
  navigate(view,room=ALL){
    if(this.draft)return;
    this.view=view;
    this.plantDetail=null;
    this.room=room;
    this.favorites=false;
    this.main.scrollIntoView({block:"start",behavior:"instant"});
    if(this.cfg.standalone)window.scrollTo(0,0);
    this.render();
  }
  gridItems(list){
    if(this.room===ALL && !this.favorites)return list;
    return list.map(w=>{
      const {width,height}=dimensions(w,this.cols);
      const local=this.favorites?null:w.roomGrid?.[this.cols];
      return {...w,grid:{[this.cols]:{width,height,...local}}};
    });
  }
  draw(){
    this.areas=registry(this.h.areas||this.fallback.areas,"area_id");
    this.entities=registry(this.h.entities||this.fallback.entities,"entity_id");
    this.devices=registry(this.h.devices||this.fallback.devices,"id");
    if(this.sensorRegistry!==this.entities){
      this.sensorRegistry=this.entities;
      carCard()?.discover(this);
      this.siblings=new Map();
      this.deviceIndex=new Map();
      for(const [id,e] of Object.entries(this.entities)){
        if(!e.device_id)continue;
        if(!this.deviceIndex.has(e.device_id))this.deviceIndex.set(e.device_id,[]);
        this.deviceIndex.get(e.device_id).push(id);
        if(!id.startsWith("sensor."))continue;
        if(!this.siblings.has(e.device_id))this.siblings.set(e.device_id,[]);
        this.siblings.get(e.device_id).push(id);
      }
    }
    this.metrics=new Map();
    this.plants=equipmentFor(this.plantConfig,this.h.states);
    const scheme=this.plantConfig?.maps?.W?.["select/Water scheme"];
    const septic=this.plantConfig?.maps?.W?.["switch/Septic present"];
    const signature=Object.keys(this.plants).join()+"/"+this.h.states[scheme]?.state;
    if(signature!==this.plantSignature){this.plantSignature=signature;this.defaults=null;}
    const l=this.getLayout(), edit=!!this.draft && !this.quickLook && !this.quickFacts;
    // Keep saved positions while a component is disabled or its configuration is loading.
    const widgets=edit?l.widgets:l.widgets.filter(w=>!w.equipment || this.plants[w.equipment]);
    this.appearance(l);
    this.deviceClasses=new Map();
    for(const w of widgets)for(const e of w.entities||[]){
      if(["light","switch","fan"].includes(e.displayClass) && ["light","switch","input_boolean","fan"].includes(domainOf(e.id)))this.deviceClasses.set(e.id,e.displayClass);
    }
    const rooms=[...new Set(widgets.map(w=>w.room||""))];
    if(!edit && !rooms.includes(this.room))this.room=ALL;
    const filter=this.room!==ALL || this.favorites;
    const list=widgets.filter(w=>(this.room===ALL || (w.room||"")===this.room) && (!this.favorites || w.favorite));
    this.watched=[...new Set([scheme,septic,...Object.values(this.plants).flatMap(p=>p.ids),...widgets.flatMap(w=>this.widgetIds(w))].filter(Boolean))];
    this.vacuumData=new Map();
    for(const w of widgets)for(const e of w.entities)if(e.id.startsWith("vacuum.") && this.h.states[e.id])
      routeData(this,e.id,w);
    this.collectAlerts();
    this.monitored=new Set(this.watched);
    this.visibleWidgets=list;
    this.placed=arrange(this.gridItems(list),this.cols);
    this.requests=new Map();
    this.uid=0;
    const tabs=androidPlant.availableTabs(this);
    if(!tabs.some(([id])=>id===this.systemTab)){
      this.systemTab=tabs[0]?.[0];
      this.plantDetail=null;
    }
    if(this.plantDetail && !androidPlant.allows(this,this.plantDetail))this.plantDetail=null;
    if(!tabs.length && this.view==="plant")this.view="home";
    const pages={home:["home",l.title||"Мой дом"],...(tabs.length?{plant:["plant","Бойлерная"]}:{}),scenes:["scene","Сценарии"],settings:["tune","Ещё"]};
    const title=(this.view==="rooms" || edit) && filter?this.roomName(this.room):this.view==="rooms"?"Комнаты":pages[this.view][1];
    const roomTab=(id,label)=>`<button data-room="${esc(id)}" aria-pressed="${this.room===id && !this.favorites}">${esc(label)}</button>`;
    const admin=this.canEdit;
    const unread=this.inbox.filter(n=>!n.read).length;
    const header=`<header><div class="row">${!edit && this.view==="rooms"&& filter?btn("rooms","back","К комнатам"):
      `<span class="brand"><svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="32" cy="18" r="7" fill="#ff8758"/><path d="M9 26 23 14 37 26M12 24v13h8v-9h6v9h10v-8" stroke="#fff9ed" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg></span>`}
      <div><h1>${esc(title)}</h1>${edit?"":`<p class="small">${new Date().toLocaleDateString("ru",{weekday:"long",day:"numeric",month:"long"})}</p>`}</div></div>
      ${edit?"":`<div class="row">
        ${btn("alerts","bell","Уведомления",unread?`data-unread="${unread}"`:"")}
        ${admin && (this.view==="home"||this.view==="rooms"&&filter)?btn("edit","edit",filter?"Настроить комнату":"Настроить обзор"):""}
        ${nativeHome && this.view==="settings"?"":this.view==="plant" && androidPlant?androidPlant.switcher(this):btn("menu","more","Меню обзора")}</div>`}</header>`;
    let body;
    if(this.view==="rooms" && !filter)body=this.roomCards(rooms,widgets);
    else if(this.view==="plant")body=androidPlant && !this.plantHA?androidPlant.screen(this):plantPage(this);
    else if(this.view==="scenes")body=this.scenes();
    else if(this.view==="settings")body=this.settings();
    else body=`${edit?`<div class="tools"><button data-ui="add">${icon("add")} Карточка</button><button data-ui="look">${icon("tune")} Вид</button>
        <button data-ui="cancel">Отмена</button><button class="primary" data-ui="save" ${this.saving?"disabled":""}>Сохранить</button></div>
        ${this.view==="home" && l.hero!==false?`${this.hero()}
          <div class="house-sizes" role="group" aria-label="Размер карточки дома">
            ${[["compact","Компактная"],["normal","Обычная"],["large","Большая"]].map(([value,label])=>
              `<button data-ui="house-size" data-size="${value}" aria-pressed="${(l.heroSize||"normal")===value}">${label}</button>`).join("")}
          </div>`:""}`:
        this.view==="rooms"?"":`${l.hero===false?"":this.hero()}<nav>${roomTab(ALL,"Весь дом")}${widgets.some(w=>w.favorite)?`<button data-icon-only data-ui="favorites" aria-label="Избранное" aria-pressed="${!!this.favorites}">${icon("heart")}</button>`:""}${rooms.map(r=>roomTab(r,this.roomName(r))).join("")}</nav>`}
      <div class="grid" ${edit?"":"data-browse"} style="--cols:${this.cols}">${list.map((w,i)=>this.tile(w,false,i)).join("")}</div>
      ${list.length?"":`<div class="blank"><h2>Пока нет устройств</h2><p>Выберите устройства, которые хотите видеть на экране.</p>${admin?'<button data-ui="edit">Настроить обзор</button>':""}</div>`}`;
    const key=[this.view,this.room,this.favorites,edit].join("/");
    const offer=!androidWebView && !iosCompanion && this.cfg.standalone && this.installPrompt && !this.installDismissed && !this.installed && this.view==="home" && !edit?
      `<aside class="install-offer"><button data-ui="install">${icon("add")} Установить «Мой дом»</button>
       ${btn("dismiss-install","close","Скрыть предложение")}</aside>`:"";
    const banner=unread && !edit && this.view==="home"?`<button class="notice-strip" data-ui="alerts">${icon("bell")}<span>${esc(this.inbox.find(n=>!n.read).title)}</span><b>${unread}</b></button>`:"";
    const markup=header+banner+offer+(this.offline?'<div class="offline">Восстанавливаем связь с домом. Показаны последние данные.</div>':"")+body;
    const change=key!==this.route;
    if(change || !this.lastMarkup){
      const scroll=this.main.querySelector("nav")?.scrollLeft||0;
      this.main.innerHTML=markup;
      const nav=this.main.querySelector("nav");
      if(nav)nav.scrollLeft=scroll;
      this.route=key;
      this.main.classList.remove("moving");
      if(change && !edit && this.ui.anim!=="off"){
        void this.main.offsetWidth;
        this.main.classList.add("moving");
      }
    }else if(markup!==this.lastMarkup)patchHTML(this.main,markup);
    this.lastMarkup=markup;
    if(markup.includes('class="sky"'))moveSky(this);
    syncFamily(this);
    const strip=this.main.querySelector(".facts");
    if(strip && strip.nextElementSibling){
      const updatePage=()=>{
        const index=Math.round(strip.scrollLeft/(strip.clientWidth||1));
        const pager=strip.nextElementSibling;
        if(!pager)return;
        pager.querySelectorAll("button").forEach((b,i)=>b.setAttribute("aria-pressed",String(i===index)));
      };
      strip.onscroll=updatePage;
      updatePage();
    }
    if(this.view==="plant")this.main.querySelector("dom-home-systems")?.bind(this);
    this.dock.hidden=edit;
    const dock=Object.entries(pages).map(([v,[glyph,label]])=>`<button data-page="${v}" aria-current="${(this.view==="rooms"?"home":this.view)===v}">${icon(glyph)}${v==="home"?"Дом":label}</button>`).join("");
    if(this.dockMarkup!==dock){this.dock.innerHTML=dock;this.dockMarkup=dock;}
    if(this.modal==="equipment")this.showEquipment(this.currentPlant,true);
    if(this.modal==="device")this.inspect(this.inspectId,true);
    carCard()?.refresh(this);
    void this.loadHistory();
  }
  widgetIds(w){
    if(w.li9 && carCard())return carCard().ids(this,w.li9);
    return w.equipment?this.plants[w.equipment]?.ids||[]:w.entities.map(e=>e.id);
  }
  roomCards(rooms,widgets){
    const colors=["#e9d8bd","#c6e2de","#d6d4ec","#c9dbe9","#f6d2bf"];
    return `<div class="rooms">${rooms.map((id,i)=>{
      const ids=widgets.filter(w=>w.room===id).flatMap(w=>this.widgetIds(w));
      const temp=ids.find(k=>this.h.states[k]?.attributes?.device_class==="temperature" && numeric(this.h.states[k]));
      const active=ids.filter(k=>["on","cleaning","playing","heat"].includes(this.h.states[k]?.state)).length;
      const portrait=id===PLANT_ROOM && widgets.find(w=>w.room===id && this.plants[w.equipment]);
      const caption=id===PLANT_ROOM?"Системы · "+widgets.filter(w=>w.room===id).length:`Активно · ${active} из ${ids.length}`;
      const lit=ids.some(id=>this.displayType(id)==="light" && this.h.states[id]?.state==="on");
      return `<button class="room-card" style="--wash:${colors[i%colors.length]};--n:${i}" data-room="${esc(id)}">
        <strong>${esc(this.roomName(id))}</strong>${portrait?
          `<span class="plant-portrait" style="--machine:${this.plants[portrait.equipment].accent}">${plantArt(portrait.equipment,"boilerRoom",false)}</span>`:
          interior(this.roomName(id),i,lit)}
        <span>${temp?`<b>${fmt(this.h.states[temp].state)}°</b><br>`:""}<span class="small">${caption}</span></span></button>`;
    }).join("")}</div>`;
  }
  scenes(){
    const ids=Object.keys(this.h.states).filter(k=>!isLauncher(k) && ["scene","script","automation"].includes(domainOf(k)));
    this.watched.push(...ids);
    return sceneLibrary(this,ids);
  }
  loadInbox(user){
    this.offerCount=0;
    this.nextPromoCheck=0;
    if(this.sheet?.open && ["promo","mail"].includes(this.modal))this.sheet.close();
    this.alertKey="boilernaya.alerts."+(user||"local");
    this.inbox=[];
    this.hasFeed=false;
    this.lastFeed=null;
    this.deviceSnapshot=null;
    try{
      this.inbox=JSON.parse(localStorage.getItem(this.alertKey)||"[]").slice(0,40);
      this.hasFeed=!!localStorage.getItem(this.alertKey+".feed");
    }catch{}
  }
  backgroundAlerts(user,states,config,devices,notices){
    this.loadInbox(user.id);
    this.h={user,states,devices};
    this.plantConfig=config;
    this.plants=equipmentFor(config,states);
    this.watched=[];
    this.devices=registry(devices,"id");
    this.collectAlerts();
    if(notices)this.persistentBatch(notices,false);
    return this.takeAlerts();
  }
  persistentBatch(notices,live){
    let fresh=live;
    try{
      const key=this.alertKey+".persistent";
      fresh ||= !!localStorage.getItem(key);
      localStorage.setItem(key,"1");
    }catch{}
    for(const n of notices.slice(-40))this.persistent(n,fresh);
  }
  persistent(n,live){
    // Keep the shared HA feed readable. Direct alerts and discounts must not
    // be mirrored into a second Android system notification.
    if(nativeHome && String(n.notification_id).startsWith("boilernaya_connect_") &&
      (window.domDirectMail || n.title?.startsWith("Реклама")))live=false;
    const id="ha-"+n.notification_id+"-"+n.created_at;
    this.alert(id,n.title||"Home Assistant",String(n.message||"").slice(0,1600),live);
  }
  takeAlerts(){
    const items=this.inbox?.filter(n=>n.pending && !n.read && Date.now()-n.time<86400000 &&
      (n.id.startsWith("ha-boilernaya_connect_")?!window.domDirectMail && !n.title.startsWith("Реклама"):!window.domOnlyConnect)) || [];
    if(!items.length)return [];
    for(const item of items)delete item.pending;
    this.storeInbox();
    return items.slice(0,5).reverse().map(n=>[n.title,n.message].filter(Boolean).join(" · ").slice(0,240));
  }
  alert(id,title,message="",fresh=true,device=null){
    if(!this.inbox || this.inbox.some(n=>n.id===id || n.panelId===id))return;
    // A boiler alert may arrive over both the panel feed and HA persistent notifications.
    const fromPanel=id.startsWith("panel-");
    if(fromPanel || id.startsWith("ha-")){
      const caption=t=>t.replace(/^\d\d:\d\d · /,"").trim();
      const other=this.inbox.find(n=>n.id.startsWith(fromPanel?"ha-":"panel-") &&
        Date.now()-n.time<90000 && caption(n.title)===caption(title));
      if(other){
        if(fromPanel)other.panelId=id;
        else Object.assign(other,{panelId:other.id,id,title,message});
        this.storeInbox();
        return;
      }
    }
    this.inbox.unshift({id,title,message,device,time:Date.now(),read:false,pending:nativeHome && fresh});
    this.inbox.length=Math.min(40,this.inbox.length);
    this.storeInbox();
  }
  storeInbox(){
    try{localStorage.setItem(this.alertKey,JSON.stringify(this.inbox));}catch{}
  }
  collectAlerts(){
    const states=this.h.states;
    const feed=this.plantConfig?.maps?.B?.panel_notices||"sensor.boilernaya_panel_notices";
    this.watched.push(feed);
    const lines=states[feed]?.attributes?.feed;
    if(typeof lines==="string" && lines!==this.lastFeed){
      this.lastFeed=lines;
      for(const line of lines.split("\n").filter(Boolean).reverse())this.alert("panel-"+line,line,"Бойлерная",!!this.hasFeed);
      if(!this.hasFeed)try{localStorage.setItem(this.alertKey+".feed","1");}catch{}
      this.hasFeed=true;
    }
    for(const key of ["ox","soft"]){
      const p=this.plants[key];
      if(!p)continue;
      for(const [kind,id] of Object.entries({reg:p.links.reg,resource:p.links.resource,salt:p.links.salt})){
        if(!id)continue;
        const s=states[id];
        this.watched.push(id);
        if(!available(s))continue;
        const active=kind==="reg"?s.state==="on":numeric(s) && +s.state<=15;
        if(!active)continue;
        const event=kind==="reg"?"Идёт промывка":(kind==="salt"?"Остаток соли":"Ресурс фильтра")+" · "+fmt(s.state)+"%";
        const stamp=kind==="reg"?s.last_changed||new Date().toDateString():new Date().toDateString();
        this.alert(id+stamp,PLANT_NAMES[key],event);
      }
    }
    const registry=this.h.devices||this.fallback.devices;
    if(registry && registry!==this.deviceSnapshot){
      this.deviceSnapshot=registry;
      const key=this.alertKey+".devices",ids=Object.keys(this.devices);
      try{
        const before=JSON.parse(localStorage.getItem(key)||"null");
        if(before){
          const known=new Set(before);
          for(const id of ids)if(!known.has(id)){
            const d=this.devices[id];
            if(!d.disabled_by)this.alert("new-"+id,"Новое устройство",d.name_by_user||d.name||d.model||"Home Assistant",true,id);
          }
        }
        localStorage.setItem(key,JSON.stringify(ids));
      }catch{}
    }
    if(this.modal==="alerts")this.showAlerts(true);
  }
  showAlerts(update=false){
    if(!update)this.showSheet("alerts","Уведомления",'<div class="inbox"></div>');
    const root=this.sheet.querySelector(".inbox");
    if(!root)return;
    const items=this.inbox.map(n=>{
      const id=n.device && Object.keys(this.entities).find(e=>this.entities[e].device_id===n.device && this.h.states[e]);
      return `<div><small>${new Date(n.time).toLocaleString("ru",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})}</small>
        <b>${esc(n.title)}</b>${esc(n.message)}${id?`<button data-ui="choose" data-entity="${esc(id)}">Открыть устройство</button>`:""}</div>`;
    });
    if(this.offerCount)items.unshift(`<button data-ui="mail">Личные сообщения · ${this.offerCount} ›</button>`);
    patchHTML(root,items.join("")||"<small>Пока нет уведомлений</small>");
    if(this.inbox.some(n=>!n.read)){
      this.inbox.forEach(n=>{n.read=true;delete n.pending;});
      this.storeInbox();
      this.refresh();
    }
  }
  extraSettings(){
    const item=this.settingsRow;
    this.showSheet("advanced","Дополнительно",`<div class="more-page more-extra"><section><div>
      ${item("family","people","Жильцы дома","Персонажи главного экрана")}
      ${this.h.user.is_admin?item("updates","cycle","Обновление компонентов")+item("app-version","download","Обновление приложения"):""}
      ${item("licenses","info","О приложении")}${item("logout","back","Выйти из аккаунта")}
    </div></section></div>`);
  }
  phoneSettingsPath(path){
    // Share visual preferences only. SSID, invitations and credentials stay in Android.
    const theme=getComputedStyle(this.page);
    const params=new URLSearchParams({glass:Math.round(clamp(this.ui.sheetGlass,0,90)),
      blur:Math.round(clamp(this.ui.sheetBlur,0,36)),motion:this.hasMotion?"on":"off"});
    for(const name of ["solid","ink"]){
      const value=theme.getPropertyValue("--"+name).trim();
      if(/^#[a-f0-9]{6}$/i.test(value))params.set(name,value.slice(1).toLowerCase());
    }
    return "./"+path+"?"+params;
  }
  settingsRow(id,symbol,title,hint=""){
    return `<button data-ui="${id}"><i>${icon(symbol)}</i><span>${title}${hint?`<small>${hint}</small>`:""}</span><b aria-hidden="true">›</b></button>`;
  }
  settings(){
    const user=this.h.user||{}, name=user.name||"Пользователь";
    const item=this.settingsRow;
    const block=(title,rows)=>`<section><h3>${title}</h3><div>${rows}</div></section>`;
    const connected=!!document.documentElement.dataset.connectHome;
    const mode=document.documentElement.dataset.display||"auto";
    const modes=[["light","sun","Светлая"],["dark","moon","Тёмная"],["auto","screen","Как в системе"]];
    if(nativeHome){
      const tile=(id,symbol,title,hint,tint)=>`<button data-ui="${id}" style="--tile:${tint}"><i>${icon(symbol)}</i>
        <strong>${title}</strong><small>${hint}</small></button>`;
      return `<div class="more-page mobile-more">
        <div class="more-person"><i>${esc(name.trim().slice(0,1).toUpperCase())}</i>
          <div><h2>${esc(name)}</h2><small>${this.offline?"Нет связи":connected?"Через Connect":"Дом на связи"}</small></div>
          <span class="more-state">${icon(connected?"lock":"network")}</span></div>
        <div class="more-tiles">
          ${tile("mail","bell","Уведомления",this.offerCount?"Новых личных сообщений · "+this.offerCount:"События и ответы","#ed8851")}
          ${tile("support","message","Задать вопрос","Мои обращения","#7184ed")}
          ${this.canEdit?tile("appearance","tune","Оформление","Фон и карточки","#af72dc"):""}
          ${user.is_admin?tile("service","service","Сервисные настройки","","#d46a8c"):tile("app-version","download","Обновления","Версия приложения","#d46a8c")}
          ${tile("subscribe","qr","Подписка","Бойлерная Connect","#338cbb")}
          ${tile("server","network","Сеть","Адреса дома и Wi-Fi","#439f99")}
        </div>
        <section><h3>Тема приложения</h3><div class="display-options" role="group" aria-label="Цветовая тема">
          ${modes.map(([key,symbol,title])=>`<button data-ui="display" data-mode="${key}" aria-pressed="${mode===key}">${icon(symbol)}${title}</button>`).join("")}</div></section>
        <section class="more-extra"><div>
          ${this.widgetGallery?'<button data-ui="widgets"><i>'+icon("home")+'</i><span>Виджеты<small>Рабочий стол Android</small></span><b>›</b></button>':""}
          <button data-ui="advanced" aria-haspopup="dialog"><i>${icon("service")}</i><span>Дополнительно<small>Жильцы, приложение и выход</small></span><b>›</b></button>
        </div></section>
      </div>`;
    }
    return `<div class="more-page">
      <div class="more-person"><i>${esc(name.trim().slice(0,1).toUpperCase())}</i>
        <div><h2>${esc(name)}</h2><small>${this.offline?"Нет связи":connected?"Через Connect":"Подключено к HA"}</small></div>
        <span class="more-state" aria-hidden="true">${icon(connected?"lock":"network")}</span>
      </div>
      <section><h3>Оформление</h3>
        ${this.canEdit?`<div class="look-entry">${item("appearance","tune","Стиль, фон и карточки","Настроить внешний вид дома")}</div>`:""}
      </section>
      ${block("Home Assistant",item("default","home","Сделать главной")+
          (androidWebView||iosCompanion||(!this.installed && this.cfg.standalone)?item("install","add","На экран Домой"):""))}
      ${user.is_admin?block("Оборудование",item("service","service","Сервисные настройки","Параметры систем дома")+
          item("updates","cycle","Обновление компонентов","Версии и установка прошивок")):""}
      ${this.cfg.linked && !androidWebView && !iosCompanion?`<a class="link" href="${homePath}" target="_blank" rel="noopener">Открыть отдельное приложение ↗</a>`:""}
      ${this.cfg.standalone?`<button class="more-exit" data-ui="logout">${icon("back")} Выйти из аккаунта</button>`:""}
    </div>`;
  }
  hero(){
    const states=this.h.states,ids=this.watched.slice();
    const {H={},B={}}=this.plantConfig?.maps||{};
    const groups=ids.filter(id=>pluginTypes.has(domainOf(id)) || domainOf(id)==="sensor").map(id=>this.measurements(id));
    const find=key=>groups.map(g=>g.get(key)).filter(Boolean);
    const watch=id=>{
      if(id && !this.monitored.has(id)){this.monitored.add(id);this.watched.push(id);}
      return id;
    };
    watch(this.weather);
    const weather=watch(available(states[this.weather])?this.weather:Object.keys(states).find(id=>domainOf(id)==="weather" && available(states[id])));
    const wa=states[weather]?.attributes;
    const houseTemp=watch(H["sensor/K8 Дом: средняя температура"]);
    const indoor=numeric(states[houseTemp])?houseTemp:ids.find(id=>numeric(states[id]) && /дом.*темпер|темпер.*дом/i.test(this.nameOf(id)));
    const roomTemp=find("temperature").find(m=>["climate","fan","air_purifier"].includes(domainOf(m.source)));
    const temp=indoor || ids.find(id=>numeric(states[id]) && states[id].attributes?.device_class==="temperature" &&
      !this.plants.heat?.ids.includes(id) && !/улиц|наруж|outdoor|outside/i.test(id+" "+this.nameOf(id))) || roomTemp?.source;
    const degrees=temp && (temp===roomTemp?.source?roomTemp.n:states[temp].state);
    const lights=Object.keys(states).filter(id=>this.displayType(id)==="light" && !this.entities[id]?.disabled_by);
    const selected=this.getLayout().houseLights;
    const houseLights=houseLampIds(this,selected);
    houseLights.forEach(watch);
    lights.forEach(watch);
    const windows=ids.filter(id=>["door","window","opening"].includes(states[id]?.attributes?.device_class) && available(states[id]));
    const count=group=>group.filter(id=>states[id]?.state==="on").length;
    const sun=daylight(states[watch("sun.sun")],states[weather]?.state),dark=sun.night;
    const primary=wa?.temperature!=null?weather:temp;
    const metrics=[];
    const add=(section,id,glyph,label,value)=>{
      if(id && value!=null)metrics.push({section,id,glyph,label,value:String(value)});
    };
    const number=(section,id,glyph,label,unit)=>{
      if(!numeric(states[watch(id)]))return;
      const [n,u]=plantReading([label,id,unit],states);
      add(section,id,glyph,label,n+(/^°|^%/.test(u)?"":" ")+u);
    };
    const climate="Климат",water="Вода и фильтры",energy="Энергия",equipment="Устройства";
    const climateKeys=["aqi","pm25","quality","carbon_dioxide","pm10","volatile_organic_compounds"];
    const air=climateKeys.map(key=>find(key)[0]).filter(Boolean);
    const {W={},S={}}=this.plantConfig?.maps||{};
    const waterIds=new Set([...Object.values(W),...Object.values(S)]);
    const filters=find("filter").filter(v=>v.unit==="%" && !waterIds.has(v.source)).sort((a,b)=>a.n-b.n);
    const days=find("days").sort((a,b)=>a.n-b.n);
    const humid=find("humidity")[0];
    const linked=(m,glyph,section=climate)=>{if(m)add(section,m.source,glyph,m.label,m.display);};
    const indoorMetric=()=>add(climate,temp,"climate","В доме",fmt(degrees)+"°");
    if(temp && primary!==temp)indoorMetric();
    linked(humid,"humidity");
    linked(air[0],"fan");
    linked(filters[0]||days[0],"cycle",water);
    number(energy,B.house_power,"energy","Мощность","кВт");
    number(climate,this.plants.vent?.links.flow,"fan","Вентиляция","м³/ч");
    number(water,this.plants.heat?.links.tank,"climate","Бойлер","°");
    number(water,this.plants.soft?.links.salt,"salt","Соль","%");
    for(const [list,glyph,label] of [[lights,"light","Свет"],[windows,"cover","Открыто"]]){
      if(list.length)add(equipment,list.find(id=>states[id].state==="on")||list[0],glyph,label,count(list)+" / "+list.length);
    }
    for(const m of air.slice(1))linked(m,"fan");
    for(const m of [...filters,...days].slice(1)){
      if(!metrics.some(v=>v.id===m.source && v.label===m.label))linked(m,"cycle",water);
    }
    number(water,this.plants.ox?.links.resource,"cycle","Оксидайзер","%");
    number(water,this.plants.soft?.links.resource,"cycle","Умягчитель","%");
    number(water,B.water_ox_day,"humidity","Вода за день","л");
    if(this.plants.septic)number(water,B.septic_day,"humidity","Септик за день","л");
    number(energy,B.house_kwh_day,"energy","За день","кВт·ч");
    number(energy,B.house_rub_day,"energy","Расходы за день","₽");
    number(energy,Object.entries(H).find(([key])=>key.startsWith("sensor/K4 Дом: теряет сейчас"))?.[1],"home","Дом теряет","кВт");
    number("Отопление",this.plants.heat?.links.supply,"climate","Подача","°");
    number("Отопление",this.plants.heat?.links.returnLine,"climate","Обратка","°");
    this.defaultFacts=metrics.slice();
    // Fill an explicitly requested number of slots even when few automatic metrics exist.
    const limit=Number(this.getLayout().factCount);
    if(limit>metrics.length){
      const seen=new Set([...metrics.map(m=>m.id),...(this.getLayout().facts||[]).map(m=>m?.id)]);
      for(const [id,s] of Object.entries(states)){
        if(this.defaultFacts.length>=limit)break;
        if(!this.plants.septic && (id===B.septic_day || id===B.septic_month || /septic|септик/i.test(id)))continue;
        if(!id.startsWith("sensor.") || seen.has(id) || !numeric(s) || this.entities[id]?.hidden || this.entities[id]?.entity_category)continue;
        this.defaultFacts.push({section:"Датчики",id,label:this.nameOf(id),value:this.status(s),glyph:"sensor"});
        watch(id);
      }
    }
    const pages=[],visible=customFacts(this,this.defaultFacts);
    for(let i=0;i<visible.length;i+=6){
      const items=visible.slice(i,i+6);
      const columns=items.length===4?2:Math.min(3,items.length);
      pages.push(`<div class="fact-page cols-${columns}">${items.map(m=>
        `<button title="${esc(this.nameOf(m.id))}" data-details="${esc(m.id)}">
          <span class="row">${icon(m.glyph)}${esc(m.label)}</span><b>${esc(m.value)}</b></button>`).join("")}</div>`);
    }
    if(temp && primary===temp)indoorMetric();
    if(wa?.temperature!=null)add("На улице",weather,"weather",this.status(states[weather]),fmt(wa.temperature)+(wa.temperature_unit||"°"));
    if(wa?.wind_speed!=null)add("На улице",weather,"fan","Ветер",fmt(wa.wind_speed)+" "+(wa.wind_speed_unit||""));
    if(wa?.humidity!=null)add("На улице",weather,"humidity","Влажность",fmt(wa.humidity)+"%");
    for(const m of visible)if(!metrics.some(v=>v.id===m.id && v.label===m.label))metrics.push(m);
    this.summaryMetrics=metrics;
    if(this.modal==="summary")this.showSummary(true);
    const clock=new Date().toLocaleTimeString("ru",{hour:"2-digit",minute:"2-digit"});
    const rows=visible.length>3?2:visible.length?1:0;
    const size=this.getLayout().heroSize;
    return `<section class="summary ${dark?"night":""}" data-size="${["large","compact"].includes(size)?size:"normal"}" data-rows="${rows}">
      ${scene(count(houseLights)>0,states[weather]?.state||"",sun,landscape(this,weather,watch(H["sensor/K1 Улица: температура"])),rows*98+(pages.length>1?36:0)+(size==="large"?1:0),wa?.wind_bearing)}
      <div class="hero ${dark?"night":""}">
      ${primary?`<button class="skycopy" data-details="${esc(primary)}">
      <span class="row">${icon(primary===weather?"weather":"climate")}${primary===weather?"На улице":"В доме"}</span>
      <span class="big">${fmt(primary===weather?wa.temperature:degrees)}°</span>
      <span class="forecast">${esc(primary===weather?this.status(states[weather]):this.roomName(this.roomOf(temp)))}</span></button>`:
      `<div class="skycopy"><span class="big">${clock}</span></div>`}
      ${this.canEdit?`<button class="fact-settings" data-ui="facts-edit" aria-label="Выбрать датчики и количество">${icon("tune")} Датчики</button>`:""}
      ${metrics.length?`<button data-ui="summary" class="house-open" aria-label="Все показатели дома"><span>Все ${metrics.length} ›</span></button>`:""}
      </div>${pages.length?`<div class="facts" aria-label="Показатели дома">${pages.join("")}</div>`:""}
      ${pages.length>1?`<div class="fact-pager" aria-label="Страницы датчиков">
        ${pages.map((_,i)=>`<button data-fact-page="${i}" aria-label="Показатели ${i+1} из ${pages.length}"><i></i></button>`).join("")}
        </div>`:""}</section>`;
  }
  showSummary(update=false){
    if(!update)this.showSheet("summary","Состояние дома",`${this.canEdit?'<button data-ui="facts-edit">Настроить датчики дома</button>':""}<button data-ui="snow-cover">Уточнить снег во дворе</button><div class="house-report"></div>`);
    const root=this.sheet.querySelector(".house-report");
    if(!root)return;
    const groups=new Map();
    for(const m of this.summaryMetrics){
      if(!groups.has(m.section))groups.set(m.section,[]);
      groups.get(m.section).push(`<button data-reading="${esc(m.id)}">${icon(m.glyph)}
        <span>${esc(m.label)}<small>${esc(this.nameOf(m.id))}</small></span><b>${esc(m.value)}</b>›</button>`);
    }
    patchHTML(root,[...groups].map(([title,items])=>`<h3>${title}</h3>${items.join("")}`).join("")||"Нет доступных показаний");
  }
  inspect(id,update=false,period=24){
    const s=this.h.states[id],a=s?.attributes||{};
    if(!update){
      this.mapFrame?.controller?.abort();
      this.mapFrame=null;
      this.inspectId=id;
      this.page.classList.remove("map-large");
      this.routeOnly=false;
      this.checkedMiot=null;
      if(id.startsWith("vacuum.") && !this.remotes.has(id)){
        if(miot1C(this,id))this.checkedMiot=id;
        void loadRemote(this,id);
      }
      this.period=period;
      this.showSheet("device",cardKind(this,id)==="printer"?"3D-принтер":this.nameOf(id),'<div class="inspect"></div>');
    }
    if(!update && (this.parentDevice || this.fromSummary))this.sheet.querySelector(".spread button").outerHTML=btn("close","back",this.fromSummary?"К сводке":"К устройству");
    const root=this.sheet.querySelector(".inspect");
    if(!root || this.dialDrag?.el.isConnected || root.querySelector("input:active,select:focus"))return;
    if(!this.watched.includes(id))this.watched.push(id);
    const type=domainOf(id);
    const content=this.device({mode:"full",inspect:true,hours:this.period,room:this.roomOf(id)},{id},false,false);
    root.dataset.type=cardKind(this,id);
    const periods=root.dataset.type==="sensor"?`<div class="periods">${[[1,"1 ч"],[6,"6 ч"],[24,"Сутки"],[168,"Неделя"]].map(([n,t])=>`<button data-period="${n}" class="${n===this.period?"primary":""}">${t}</button>`).join("")}</div>`:"";
    const info=[["humidity","Влажность","%"],["wind_speed","Ветер",a.wind_speed_unit||""],["current_position","Положение","%"],["media_artist","Исполнитель",""],["hvac_action","Состояние",""]];
    const lines=info.filter(([k])=>a[k]!=null && (k!=="humidity" || type==="weather")).map(([k,label,unit])=>`<div class="row spread inspector-line"><small>${label}</small><b>${esc(STATE[a[k]]||a[k])}${esc(unit)}</b></div>`).join("");
    const metrics=pluginTypes.has(type)?this.measurementTiles(id):"";
    const d=this.devices[this.entities[id]?.device_id];
    const hardware=d?`<details class="hardware"><summary>Об устройстве</summary>${[
      ["Комната",this.roomName(this.roomOf(id))],["Производитель",d.manufacturer],["Модель",d.model],
      ["Версия ПО",d.sw_version],["Аппаратная версия",d.hw_version],["Сущность",id]
    ].filter(([,v])=>v).map(([k,v])=>`<div class="inspector-line"><small>${k}</small><div>${esc(v)}</div></div>`).join("")}</details>`:"";
    patchHTML(root,content+periods+metrics+lines+hardware);
    if(!update)void this.loadHistory();
  }
  measurements(id){
    if(this.metrics.has(id))return this.metrics.get(id);
    const group=new Map(),type=domainOf(id),a=this.h.states[id]?.attributes||{};
    const related=this.siblings.get(this.entities[id]?.device_id)||[];
    const add=(key,source,value,unit)=>{
      if(["area","duration","brush"].includes(key) && type!=="vacuum")return;
      if(type==="climate" && key!=="temperature")return;
      if(!key || group.has(key) || value==null || value==="" || ["unknown","unavailable"].includes(value))return;
      const [label,fallback]=readings[key];
      const n=Number(value);
      if(!Number.isFinite(n) && key!=="quality" && key!=="aqi")return;
      if((key==="filter" || key==="brush") && !(n>=0 && n<=100))return;
      const u=unit??fallback;
      const text=Number.isFinite(n)?fmt(n):({good:"Хорошо",excellent:"Отлично",poor:"Плохо",moderate:"Умеренно"}[value]||String(value));
      group.set(key,{key,label,source,n,unit:u,text,display:text+(u && !/^[°%]/.test(u)?" ":"")+u});
    };
    for(const sensor of type==="sensor"?[id]:type==="climate"?[]:related){
      const s=this.h.states[sensor];
      if(!this.monitored.has(sensor)){this.monitored.add(sensor);this.watched.push(sensor);}
      if(available(s))add(readingKind(sensor,s.attributes),sensor,s.state,s.attributes.unit_of_measurement);
    }
    if(pluginTypes.has(type))for(const [key,[,,...attrs]] of Object.entries(readings)){
      for(const attr of attrs){
        if(["temperature","humidity"].includes(attr) && !["fan","air_purifier"].includes(type))continue;
        if(["number","string"].includes(typeof a[attr]))add(key,id,a[attr]);
      }
    }
    this.metrics.set(id,group);
    return group;
  }
  zoneReadings(id){
    const H=this.plantConfig?.maps?.H||{};
    const stem=Object.keys(H).find(k=>H[k]===id && k.startsWith("climate/"))?.slice(8);
    if(!stem)return "";
    const water=stem.startsWith("Boiler ");
    const target=this.h.states[id]?.attributes.temperature;
    const sources=water?[["Вода в бойлере",this.plants.heat?.links.tank||H["sensor/"+stem+": температура"]]]:
      [["Воздух",H["sensor/"+stem+": температура воздуха"]],["Пол",H["sensor/"+stem+": температура пола"]]];
    const items=sources.map(([label,sensor])=>{
      if(!sensor)return "";
      this.watched.push(sensor);
      const s=this.h.states[sensor];
      const ref=water && Number.isFinite(target)?target:null;
      return numeric(s)?`<button class="zone-graph" data-reading="${esc(sensor)}"><small class="row spread">${label} ›${ref==null?"":`<span>┄ Цель ${fmt(ref)}°</span>`}</small><b>${fmt(s.state)}°</b>${spark(this,sensor,24,ref)}</button>`:"";
    }).join("");
    return items?`<div class="measurements">${items}</div>`:"";
  }
  measurementTiles(id){
    if(domainOf(id)==="climate")return this.zoneReadings(id);
    const group=this.measurements(id);
    const tiles=Object.keys(readings).map(k=>group.get(k)).filter(m=>m && !(m.key==="battery" && domainOf(id)==="vacuum"));
    if(!tiles.length)return "";
    return `<div class="measurements">${tiles.map(m=>{
      const tag=m.source===id?"div":"button";
      const meter=["filter","brush"].includes(m.key) && m.unit==="%"?`<i style="--life:${clamp(m.n,0,100)}%"></i>`:"";
      return `<${tag} ${tag==="button"?`data-reading="${esc(m.source)}"`:""}><small>${esc(m.label)}${tag==="button"?" ›":""}</small>
        <b>${esc(m.text)} <small>${esc(m.unit)}</small></b>${meter}</${tag}>`;
    }).join("")}</div>`;
  }
  status(s){
    if(!s)return "Недоступно";
    if(numeric(s))return [fmt(s.state),s.attributes.unit_of_measurement].filter(Boolean).join(" ");
    try{if(this.h.formatEntityState)return this.h.formatEntityState(s);}catch{}
    return STATE[s.state]||s.state;
  }
  showEquipment(key,update=false,part="overview",widget=""){
    if(!update){
      this.currentPlant=key;
      this.plantPart=part;
      this.zoneWidget=widget;
      const title=({ventMode:"Режим вентиляции",zones:"Выберите зону",wash:"Промывка",brine:"Солевой бак"})[part]||PLANT_NAMES[key];
      this.showSheet("equipment",title,'<div class="plant-details"></div>');
    }
    const root=this.sheet.querySelector(".plant-details"),p=this.plants[key];
    if(!root)return;
    if(!p){root.textContent="Нет данных от системы";return;}
    this.watched.push(...p.ids);
    if(this.plantPart==="ventMode"){
      const id=p.links.mode,s=this.h.states[id],modes=s?.attributes?.options||[];
      const disabled=this.offline || this.pending.has(id) || !available(s);
      const buttons=modes.filter(option=>!option.includes("+")).slice(0,8).map(option=>
        `<button data-entity="${esc(id)}" data-service="select_option" data-args="${esc(JSON.stringify({option}))}"
          aria-pressed="${option===s.state}" ${disabled?"disabled":""}>${esc(option)}</button>`).join("");
      return patchHTML(root,`<div class="vent-modes">${buttons}</div>
        <label>Все режимы<select data-service="select_option" data-field="option" data-entity="${esc(id)}"
          ${disabled?"disabled":""}>${options(modes.map(v=>[v,v]),s?.state)}</select></label>`);
    }
    if(this.plantPart==="zones"){
      const buttons=heatZones(p).map(zone=>`<button class="reading" data-zone="${esc(zone[1])}">${esc(zone[0])}
        <b>${esc(plantReading(zone,this.h.states).join(""))}</b></button>`).join("");
      return patchHTML(root,buttons);
    }
    if(this.plantPart!=="overview")return patchHTML(root,waterDetails(p,this.plantPart,this));
    const view=plantView(p,this.h.states,this.offline);
    const zones=heatZones(p);
    const inMeters=key==="septic"?[p.links.today,p.links.hour,p.links.rolling]:[];
    const rows=p.metrics.filter(m=>domainOf(m[1])!=="climate" && !inMeters.includes(m[1])).map(m=>{
      const [n,u]=plantReading(m,this.h.states),id=m[1];
      const clickable=["climate","select"].includes(domainOf(id)) || numSensor(id,this.h);
      const tag=clickable?"button":"div";
      return `<${tag} class="reading" ${clickable?`data-reading="${esc(id)}"`:""}><span>${esc(m[0])}</span>
        <b>${esc(n)} ${esc(u)}${clickable?" ›":""}</b></${tag}>`;
    });
    patchHTML(root,`<div class="machine-cover" style="--machine:${p.accent}">${plantArt(key,"detail",view.active,!this.offline && this.h.states[p.links.flame]?.state==="on",view.circuit,key==="septic"?loadFraction(p.links.today,p.links.max,this.h.states):null)}
      <span class="machine-state ${view.warn?"alert":""}">${esc(view.status)}</span></div>
      ${view.utility?utilityDetails(this,p,view.utility):""}
      ${key==="heat"?heatDetails(p,this,view):""}
      ${zones.length?`<div class="zone-list"><h3>Зоны отопления</h3>${zones.map(z=>zoneControls(z,this)).join("")}</div>`:""}
      ${key==="heat"?"":plantActions(p,this,{})}${rows.join("")}`);
    if(view.utility && !update)void this.loadHistory();
  }
  tile(w,preview=false,index=0){
    const multi=w.entities.length>1, mode=w.mode||"normal";
    const id=w.entities[0]?.id,first=this.h.states[id],kind=w.equipment||cardKind(this,id);
    const tint=({vacuum:"#77c8be",fan:"#74c3d6",climate:"#ed9254",media_player:"#a295e4",light:"#ffa956"})[kind]||"var(--ok)";
    const style=(preview?"":gridStyle(this.placed.get(w.id)))+";--n:"+index+";--tint:"+tint;
    const handles=this.draft && !preview?`<div class="grip">
      ${btn("drag","drag","Переместить",'data-handle="move"')}
      ${btn("widget","edit","Изменить карточку")}
      ${btn("size","resize","Изменить размер",'class="size" data-handle="size"')}</div>`:"";
    if(w.li9 && carCard())return carCard().tile(this,w,style,handles,preview);
    if(w.equipment){
      const p=this.plants[kind];
      const face=p?plantFace(p,this.h.states,this.offline,(preview?"preview":"plant")+this.uid++,w.title,mode):
        `<strong>${esc(w.title||PLANT_NAMES[kind])}</strong>Нет данных`;
      const controls=p && mode!=="compact"?plantActions(p,this,w):"";
      return `<article data-widget="${esc(w.id)}" data-kind="${esc(kind)}" class="machine ${esc(mode)}" style="${style};--machine:${p?.accent||"var(--muted)"}">
        <div class="machine-body" ${this.draft?"inert":""}>
          <button data-plant="${esc(kind)}">${face}</button>${controls}
        </div>${handles}</article>`;
    }
    return `<article class="${esc(mode)} ${multi?"multi":""}" data-widget="${esc(w.id)}" data-kind="${esc(kind)}" data-active="${["on","playing","cleaning","heat","cool"].includes(first?.state)}" style="${style}">
      <div class="body" ${this.draft?"inert":""}>${multi && w.title?`<h3>${esc(w.title)}</h3>`:""}
      ${w.entities.map(e=>this.device(w,e,multi,preview)).join("")}</div>${handles}</article>`;
  }
  device(w,e,multi,preview){
    const id=e.id,s=this.h.states[id],a=s?.attributes||{},type=this.displayType(id),value=s?.state;
    const label=(!multi && w.title)||e.label||this.nameOf(id);
    const specialty=cardKind(this,id);
    if(specialty==="printer")return printerCard(this,id,w,e,multi);
    const full=w.mode==="full", compact=w.mode==="compact", on=value==="on", room=this.roomName(w.room);
    const direct=!this.offline && available(s) && e.action!=="info" && !this.draft && !this.pending.has(id);
    const data=`data-entity="${esc(id)}" ${direct?"":"disabled"}`;
    const has=bit=>!!(Number(a.supported_features)&bit);
    const kind=({temperature:"climate",humidity:"humidity"})[a.device_class] ||
      ({humidifier:"humidity",air_purifier:"fan",input_boolean:"switch",script:"scene"})[type] || type;
    const tone=specialty==="ac" && value!=="heat"?"cold":(type==="sensor"?(kind==="climate"?"ch-heat":"ch-cold"):null)||({light:on?"warn":"muted",switch:on?"ok":"muted",climate:"heat",fan:"cold",humidity:"cold",vacuum:"ok",media_player:"accent"})[kind]||"accent";
    const actions=[];
    const action=(service,key,title,attrs={})=>actions.push(`<button data-service="${service}" data-args="${esc(JSON.stringify(attrs))}" ${data}
      aria-label="${esc(label+" · "+title)}" title="${esc(title)}" class="${actions.length?"":"start"}">${icon(key)}${!compact && ["start","return_to_base","press","turn_on"].includes(service)?`<span>${esc(title)}</span>`:""}</button>`);
    const slider=(svc,field,title,n,min=0,max=100,step=1)=>`<input type="range" aria-label="${esc(title)}" data-service="${svc}" data-field="${field}" ${data} style="--progress:${clamp((n-min)*100/(max-min),0,100)}%" min="${Number(min)}" max="${Number(max)}" step="${Number(step)}" value="${Number(n)}">`;
    const select=(svc,field,title,values,current)=>`<select aria-label="${esc(title)}" data-service="${svc}" data-field="${field}" ${data}>${options(values.map(v=>[v,field==="fan_speed"?speedName(v):STATE[v]||v]),current)}</select>`;
    const reading=(n,unit)=>`<div class="value">${fmt(n)}<small>${esc(unit)}</small></div>`;
    let control="",extra="",top="",status=this.status(s),display="";
    const details=`data-details="${esc(id)}"`;
    if(numeric(s) && type==="sensor" && !compact && !multi){
      display=reading(value,a.unit_of_measurement);
      status="";
    }
    if(available(s)){
      if(["leak","door","motion","smoke"].includes(specialty)){
        status=({leak:["Сухо","Протечка"],door:["Закрыто","Открыто"],motion:["Нет движения","Движение"],smoke:["В норме","Дым"]})[specialty][+on];
        if(!compact){
          const battery=accessory(this,id,["sensor"],/battery|заряд|батаре/i).find(key=>numeric(this.h.states[key]) && this.h.states[key].attributes.unit_of_measurement==="%");
          if(battery){this.watched.push(battery);extra=`<small>Батарея · ${fmt(this.h.states[battery].state)}%</small>`;}
        }
      }
      if(type==="weather" && a.temperature!=null && !compact){
        display=reading(a.temperature,a.temperature_unit||"°");
        if(full && a.humidity!=null)extra=`<small>Влажность ${esc(a.humidity)}%</small>`;
      }
      if(e.action!=="info"){
        if(TOGGLE.has(type))top=`<button class="toggle" aria-label="${esc(label)}" aria-pressed="${on}" data-service="toggle" ${data}>${icon("power")}</button>`;
        if(!compact && type==="light" && domainOf(id)==="light" && (a.brightness!=null || a.supported_color_modes?.some(m=>!["onoff","unknown"].includes(m)))){
          const pct=Math.round((a.brightness||0)/2.55);
          if(on && a.brightness!=null)status=`Яркость ${pct}%`;
          control=slider("turn_on","brightness_pct","Яркость",pct);
          const modes=a.supported_color_modes||[];
          if(full && (modes.some(m=>["rgb","rgbw","rgbww","xy","hs"].includes(m)) || (!modes.length && a.hs_color))){
            const hue=clamp(a.hs_color?.[0]??32,0,360),sat=clamp(a.hs_color?.[1]??100,0,100);
            extra=`<div class="spectrum" style="--hue:${hue};--sat:${sat}%">
              <div class="row spread"><small>Цвет света</small><b></b></div>
              ${w.inspect?`<div class="swatches">${[[9,"Коралловый"],[38,"Янтарный"],[131,"Зелёный"],[184,"Бирюзовый"],[222,"Синий"],[283,"Фиолетовый"],[331,"Розовый"]].map(([h,name])=>
                `<button ${data} data-service="turn_on" data-args='{"hs_color":[${h},85]}' aria-label="${name}" style="--swatch:${h}"></button>`).join("")}</div>`:""}
              ${slider("turn_on","hue","Оттенок",hue,0,360)}
              <small>Насыщенность</small>${slider("turn_on","saturation","Насыщенность",sat)}</div>`;
          }
          if(full && (modes.includes("color_temp") || a.color_temp_kelvin!=null)){
            const min=a.min_color_temp_kelvin||2000,max=a.max_color_temp_kelvin||6500;
            const kelvin=a.color_temp_kelvin??Math.round((min+max)/2);
            if(max>min)extra+=`<label class="kelvin"><span>Температура света <output>${a.color_temp_kelvin?fmt(kelvin)+" К":""}</output></span>
              ${slider("turn_on","color_temp_kelvin","Температура света",kelvin,min,max)}</label>`;
          }
        }
        if(type==="vacuum"){
          if(value==="cleaning" && has(4))action("pause","pause","Пауза");
          else if(has(8192))action("start","play","Уборка");
          if(has(16))action("return_to_base","home","На базу");
          if(full && has(8))action("stop","stop","Стоп");
          if(w.inspect && has(1024))action("clean_spot","sensor","Точечная уборка");
          if(full && has(512))action("locate","vacuum","Найти");
          const battery=this.measurements(id).get("battery")?.n;
          if(!compact && battery!=null)top=`<div class="battery" style="--pct:${clamp(battery,0,100)}%"><i></i>${clamp(battery,0,100)}%</div>`;
          const speedControl=full && vacuumSpeed(this,id);
          if(speedControl){
            const {key,service,field,values,current}=speedControl;
            this.watched.push(key);
            const desired=this.desiredSpeed.get(key);
            if(desired && (current===desired.speed || Date.now()>desired.until))this.desiredSpeed.delete(key);
            const speedNow=this.desiredSpeed.get(key)?.speed??current;
            const attrs=`data-entity="${esc(key)}" data-service="${service}" data-speed ${direct && available(this.h.states[key]) && !this.pending.has(key)?"":"disabled"}`;
            extra=w.inspect ? `<small>Мощность уборки</small><div class="segments">${values.map(speed=>
              `<button ${attrs} data-args="${esc(JSON.stringify({[field]:speed}))}" aria-pressed="${speed===speedNow}">${esc(speedName(speed))}</button>`).join("")}</div>` :
              `<select ${attrs} data-field="${field}" aria-label="Мощность уборки">${options(values.map(v=>[v,speedName(v)]),speedNow)}</select>`;
          }
        }
        if(type==="vacuum" && w.inspect)extra+=vacuumPanel(this,id,direct);
        if(type==="cover"){
          if(has(1))action("open_cover","up","Открыть");
          if(has(8))action("stop_cover","stop","Остановить");
          if(has(2))action("close_cover","down","Закрыть");
          if(full && has(4))extra=slider("set_cover_position","position","Положение",a.current_position);
        }
        if(type==="media_player"){
          if(specialty==="tv" && (value==="off"?has(128):has(256))){
            top=`<button class="toggle" aria-label="${esc(label)}" aria-pressed="${value!=="off"}" data-service="${value==="off"?"turn_on":"turn_off"}" ${data}>${icon("power")}</button>`;
          }
          if(!compact && a.media_title)status=[a.media_title,a.media_artist].filter(Boolean).join(" · ");
          if(!top && !compact && a.volume_level!=null)top=`<span class="volume">${icon("media_player")}${fmt(a.volume_level*100)}%</span>`;
          if(has(16) && !compact)action("media_previous_track","previous","Назад");
          if(value==="playing" && has(1))action("media_pause","pause","Пауза");
          else if(value!=="playing" && has(16384))action("media_play","play","Играть");
          if(has(32))action("media_next_track","next","Далее");
          if(full && has(4))extra=slider("volume_set","volume_level","Громкость",a.volume_level,0,1,.01);
          if(w.inspect && has(8))extra+=`<button data-service="volume_mute" data-args='{"is_volume_muted":${!a.is_volume_muted}}' ${data}>${a.is_volume_muted?"Вернуть звук":"Отключить звук"}</button>`;
          if(w.inspect && has(2048) && a.source_list?.length)extra+=select("select_source","source","Источник",a.source_list,a.source);
        }
        const automatic=/^(auto(matic)?|авто(матический)?|自动|智能)/i.test(String(a.preset_mode||a.mode||"").trim());
        if(type==="fan" && automatic && on)status="Автоматический режим";
        if(type==="fan" && domainOf(id)==="fan" && !automatic && has(1) && !compact){
          control=slider("set_percentage","percentage","Скорость",a.percentage,0,100,a.percentage_step||1);
          if(on && a.percentage!=null)status=`Скорость ${a.percentage}%`;
        }
        if(type==="fan" && full && a.preset_modes?.length)extra=select("set_preset_mode","preset_mode","Режим",a.preset_modes,a.preset_mode);
        if(type==="humidifier" && !compact){
          const roomRH=a.current_humidity??this.measurements(id).get("humidity")?.n;
          status=[roomRH!=null?"Сейчас "+fmt(roomRH)+"%":"",a.humidity!=null?"Цель "+fmt(a.humidity)+"%":""].filter(Boolean).join(" · ")||status;
          if(full && roomRH!=null && a.humidity!=null)display=`<div class="moisture"><i style="width:${clamp(roomRH,0,100)}%"></i><b style="left:${clamp(a.humidity,0,100)}%"></b></div>`;
          if(full){
            const tank=accessory(this,id,["sensor"],/water_level|уровень воды|остаток воды/i).find(k=>numeric(this.h.states[k]));
            if(tank){this.watched.push(tank);extra=`<small>Вода в баке · ${esc(this.status(this.h.states[tank]))}</small>`;}
          }
          if(a.humidity!=null)control=slider("set_humidity","humidity","Влажность",a.humidity,a.min_humidity||0,a.max_humidity||100);
          if(full && a.available_modes?.length)extra+=select("set_mode","mode","Режим",a.available_modes,a.mode);
        }
        if(["climate","water_heater"].includes(type)){
          if(a.current_temperature!=null && !compact)status=`Сейчас ${fmt(a.current_temperature)}°`;
          if(type==="climate" && !w.inspect && !compact && a.current_temperature!=null)
            status=`${fmt(a.current_temperature)}° · ${STATE[value]||value}`;
          if(has(1) && a.temperature!=null){
            const min=a.min_temp??5,max=a.max_temp??(type==="water_heater"||id===this.plants.heat?.links.dhw?90:35),step=a.target_temp_step||.5;
            const setTemp=dir=>+clamp(+a.temperature+dir*step,min,max).toFixed(2);
            if(w.inspect){
              const arc=clamp((a.temperature-min)*100/(max-min),0,100);
              display=`<div class="dial" role="slider" tabindex="0" aria-description="Перетащите бегунок для точной настройки или коснитесь нужного места на дуге." aria-label="Заданная температура" aria-valuenow="${+a.temperature}"
                aria-valuemin="${+min}" aria-valuemax="${+max}" data-step-temp="${+step}" data-temp-id="${esc(id)}">
                <svg viewBox="0 0 220 186" aria-hidden="true">
                  <path class="ticks" d="M37 163A90 90 0 1 1 183 163" fill="none" stroke="var(--line)" stroke-width="16" stroke-dasharray="2 5"/>
                  <path d="M48 154A76 76 0 1 1 172 154" stroke="var(--chip)" stroke-width="8" stroke-linecap="round" fill="none"/>
                  <path class="arc" d="M48 154A76 76 0 1 1 172 154" pathLength="100" stroke="var(--tone)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${arc} 100" fill="none"/>
                  <circle class="thumb" cx="48" cy="154" r="8" fill="var(--solid)" stroke="var(--tone)" stroke-width="4" transform="rotate(${arc*2.507} 110 110.05)"/>
                </svg><div><small>Установлено</small><strong>${fmt(a.temperature)}°</strong><small>${esc(status)}</small></div></div>`;
              status="";
            }
            action("set_temperature","minus","Уменьшить",{temperature:setTemp(-1)});
            actions.push(`<b>${fmt(a.temperature)}°</b>`);
            action("set_temperature","add","Увеличить",{temperature:setTemp(1)});
          }
          if(full && a.hvac_modes?.length)extra=select("set_hvac_mode","hvac_mode","Режим",a.hvac_modes,value);
          if(type==="climate" && !w.inspect && full && !multi)extra+=this.zoneReadings(id);
          if(type==="climate" && w.inspect){
            const mode=a.hvac_modes?.length?extra:`<b>${esc(STATE[value]||value)}</b>`;
            const presets=a.preset_modes?.length?`<label>Программа${select("set_preset_mode","preset_mode","Программа",a.preset_modes,a.preset_mode)}</label>`:
              a.preset_mode?`<label>Программа<b>${esc(STATE[a.preset_mode]||a.preset_mode)}</b></label>`:"";
            extra=`<div class="zone-modes"><label>Режим${mode}</label>${presets}</div>`;
          }
        }
        if(specialty==="ac" && full){
          const list=[["fan_modes","fan_mode","Скорость","set_fan_mode"],["swing_modes","swing_mode","Жалюзи","set_swing_mode"],["swing_horizontal_modes","swing_horizontal_mode","По горизонтали","set_swing_horizontal_mode"]];
          if(w.inspect)for(const [choices,field,title,svc] of list)if(a[choices]?.length)
            extra+=`<label>${title}${select(svc,field,title,a[choices],a[field])}</label>`;
          extra+=airControls(this,id,direct);
        }
        if(["select","input_select"].includes(type) && a.options?.length)control=select("select_option","option","Выбор",a.options,value);
        if(["number","input_number"].includes(type))control=slider("set_value","value","Значение",value,a.min,a.max,a.step);
        if(["button","input_button","scene","script"].includes(type)){
          status="";
          action(type.endsWith("button")?"press":"turn_on","play","Запустить");
        }
      }
    }
    if(!compact && !multi && !w.inspect && ["fan","humidifier","air_purifier","switch","vacuum"].includes(type)){
      const group=this.measurements(id);
      const short=["pm25","aqi","quality","humidity","filter","carbon_dioxide","power","area","duration"]
        .map(k=>group.get(k)).filter(Boolean).slice(0,2);
      if(short.length && available(s)){
        if(short[0].key==="pm25" && short[1]?.key==="aqi")short.pop();
        const summary=short.map(m=>(["pm25","aqi","filter","carbon_dioxide"].includes(m.key)?m.label+" ":"")+m.display).join(" · ");
        if(type==="vacuum")status+=" · "+summary;
        else if(type==="fan" || type==="air_purifier")status=summary;
        else status+=" · "+short[0].display;
      }
    }
    const showPlot=type==="sensor" && (w.graph??full) && !compact;
    if(showPlot){
      const hours=Number(w.hours)||24, key=hours+":"+id;
      if(!preview)this.requests.set(key,{id,hours});
      const cached=this.historyCache.get(key);
      const points=[...cached?.points||[]];
      if(numeric(s))points.push([Date.now(),Number(value)]);
      extra=points.length>1?plot(points,hours,w.chart||this.ui.chart,"shade"+(++this.uid),{unit:a.unit_of_measurement,big:w.inspect,mean:cached?.mean}):
        `<small>${cached?.error?"История недоступна":cached?.ready?"Нет истории за "+hours+" ч":"История · "+hours+" ч"}</small>`;
      if(w.inspect && cached?.estimated)extra+="<small>По статистике Home Assistant</small>";
    }
    if(full && !extra && !showPlot && !display && s?.last_changed){
      const changed=new Date(s.last_changed);
      if(Number.isFinite(changed.getTime()))extra=`<small>Изменено ${esc(changed.toLocaleString("ru",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}))}</small>`;
    }
    if(full && type==="camera" && String(a.entity_picture||"").startsWith("/api/camera_proxy/"))
      extra=`<button class="camera" ${details}><img loading="lazy" alt="${esc(label)}" src="${esc(a.entity_picture)}"></button>`;
    const name=`<button class="name" ${details}>${!compact && !multi && w.room && this.room===ALL?`<small>${esc(room)}</small>`:""}${esc(label)}</button>`;
    const artKey=({humidifier:"fan",air_purifier:"fan",water_heater:"climate",input_boolean:"switch"})[type]||type;
    const pm=artKey==="fan"?this.measurements(id).get("pm25")?.n:null;
    const cover=type==="media_player" && /^\/api\/media_player_proxy\//.test(a.entity_picture)?a.entity_picture:null;
    const customArt=applianceArt(specialty,on||specialty==="ac"&&available(s)&&value!=="off");
    const art=compact||multi||w.inspect && display && type==="climate"?"":customArt|| (cover?`<img class="album" src="${esc(cover)}" alt="">`:objectArt(artKey,value,a,"object"+(++this.uid),pm));
    const active=on || value==="cleaning" || value==="playing";
    return `<div class="device ${art?"has-art":""} ${compact||multi?"simple":""} ${active?"active":""}" data-type="${esc(type)}" style="--tone:var(--${tone})">
      <div class="top"><button class="visual" ${details} aria-label="${esc(label)} · подробнее">${art||icon(specialty==="leak"?"humidity":["door","motion","smoke"].includes(specialty)?specialty:kind)}</button>${compact||multi?name:""}${top}</div>
      ${compact||multi?"":name}${display}
      ${status && (!compact || (!actions.length && !top))?`<span class="sub">${esc(status)}</span>`:""}${control}
      ${actions.length?`<div class="actions">${actions.join("")}</div>`:""}${extra}</div>`;
  }
  async loadHistory(){
    const cache=this.historyCache,groups=new Map(),h=this.h;
    for(const [key,{id,hours}] of this.requests){
      const old=cache.get(key);
      if(old?.loading || old && Date.now()-old.time<(old.error || !old.points?.length?15000:300000))continue;
      cache.set(key,{...old,loading:true});
      if(!groups.has(hours))groups.set(hours,[]);
      groups.get(hours).push(id);
    }
    for(const [hours,ids] of groups){
      for(let i=0;i<ids.length;i+=12){
        if(cache!==this.historyCache)return;
        const batch=ids.slice(i,i+12);
        const {series,estimated,failed}=await curves.recorderBatch(h,batch,hours);
        for(const id of batch){
          const key=hours+":"+id,old=cache.get(key);
          const points=series[id].map(([t,v])=>[t,parseFloat(v)]).filter(p=>Number.isFinite(p[1]));
          if(points.length)cache.set(key,{...historySeries(points,hours),estimated:estimated.has(id)});
          else cache.set(key,{...old,loading:false,time:Date.now(),ready:true,error:failed || !!old?.points?.length});
        }
        this.refresh();
      }
    }
  }

  remember(){
    this.undo.push(copy(this.draft));
    if(this.undo.length>25)this.undo.shift();
  }
  get hasMotion(){
    return this.ui.anim!=="off" && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  }
  dismiss(exit=false){
    if(this.modal==="hydraulics" && !exit && this.hydraulicEditor?.back())return;
    if(!exit && this.modal==="li9" && this.sheet.querySelector("dom-li9")?.back())return;
    if(this.modal==="compose" && this.composer?.busy)return;
    if(this.saving)return;
    if(this.quickLook && this.modal==="facts")return this.appearanceSheet();
    if(this.modal==="pair")return this.widgetSheet(this.selected);
    if(this.modal==="add" && this.draft && this.cardCategory)return this.picker(false);
    if(this.modal==="print-confirm" || this.modal==="print-camera")return this.inspect(this.printSource);
    if(this.modal==="map-setup")return this.inspect(this.inspectId);
    if(this.modal==="choose-fact")return metricSettings(this);
    if(this.modal==="device" && this.parentDevice){
      const parent=this.parentDevice;
      this.parentDevice=null;
      return this.inspect(parent);
    }
    if(this.modal==="device" && this.fromSummary){
      this.fromSummary=false;
      return this.showSummary();
    }
    const frame=this.sheet.querySelector("iframe[data-updates]");
    if(!exit && this.modal==="service" && this.serviceDesk?.back())return;
    const back=frame?.contentDocument?.querySelector("[data-service-back]");
    if(back && !exit){back.click();return;}
    if(frame?.contentDocument?.body?.dataset.updating==="true" &&
       !confirm("Идёт обновление. Если закрыть окно, оставшиеся компоненты не установятся. Закрыть?"))return;
    if(!exit && this.fromAdvanced)return this.extraSettings();
    // The dialog close event is queued. A second Android Back must never see
    // the temporary appearance draft as an active layout edit.
    const close=()=>{
      if(this.quickLook || this.quickFacts){
        this.quickLook=this.quickFacts=false;
        this.draft=null;
        this.undo=[];
      }
      this.sheet.close();
    };
    if(!this.hasMotion)return close();
    if(this.sheet.classList.contains("leaving"))return;
    this.sheet.classList.add("leaving");
    const animation=this.sheet.animate([{transform:"translateY(0)",opacity:1},
      {transform:"translateY(32px)",opacity:0}],{duration:155,easing:"ease-in",fill:"forwards"});
    animation.onfinish=()=>{
      close();
      animation.cancel();
      this.sheet.classList.remove("leaving");
    };
  }
  showSheet(kind,title,html){
    this.stopPrinter?.();
    const more=nativeHome && (this.view==="settings" || ["hydraulics","service","updates","support","mail","promo","advanced","about","logout"].includes(kind));
    const nested=more && this.sheet.open && this.modal!==kind;
    this.fromAdvanced=nested && this.modal==="advanced" && ["updates","about","logout"].includes(kind);
    this.sheet.toggleAttribute("data-more",more);
    this.modal=kind;
    const up=this.fromAdvanced?btn("close","back","Назад"):"";
    const close=btn(this.fromAdvanced || (more && ["service","hydraulics"].includes(kind))?"exit-sheet":"close","close","Закрыть");
    const content=more && !["service","updates"].includes(kind)?`<div class="more-scroll">${html}</div>`:html;
    this.sheet.innerHTML=`<section><div class="row spread">${up}<h2>${esc(title)}</h2>${close}</div>${content}</section>`;
    if(!this.sheet.open)this.sheet.showModal();
    else if(nested && this.hasMotion)this.sheet.animate([{transform:"translateY(45px)",opacity:.2},
      {transform:"translateY(0)",opacity:1}],{duration:290,easing:"cubic-bezier(.17,.8,.28,1)"});
    this.sheet.scrollTop=0;
  }
  async photoUpload(file){
    const l=this.draft;
    if(!file || !l)return;
    const hint=this.sheet.querySelector(".image-feedback");
    try{
      if(file.size>25000000 || !/^image\/(png|jpeg|webp|avif|heic|heif)$/i.test(file.type))throw new Error();
      hint.textContent="Подготавливаем фон…";
      const bitmap=await createImageBitmap(file);
      const canvas=document.createElement("canvas");
      const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));
      canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      const ctx=canvas.getContext("2d");
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      bitmap.close();
      let image;
      for(const q of [.86,.73,.58,.42,.3]){
        image=canvas.toDataURL("image/jpeg",q);
        if(image.length<=480000)break;
      }
      if(!image.startsWith("data:image/jpeg;") || image.length>480000)throw new Error();
      if(l!==this.draft || !hint.isConnected)return;
      Object.assign(l.look??={},{bg:"image",bg_image:image,fit:"contain"});
      this.appearance(l);
      this.appearanceSheet();
    }catch{if(hint)hint.textContent="Не удалось прочитать фото. Выберите JPEG, PNG или WebP до 25 МБ.";}
  }
  appearanceSheet(){
    const l=this.draft,u=this.ui;
    const pick=(key,title,values)=>`<label>${title}<select data-look="${key}">${options(values,u[key])}</select></label>`;
    const range=(key,title,max,n)=>`<label>${title} <output>${Number(n)}</output><input type="range" min="0" max="${max}" value="${Number(n)}" data-look="${key}"></label>`;
    this.showSheet("look","Оформление",`<div class="look-preview preview"><article>
      <div class="row">${icon("home")}<b>${esc(l.title||"Мой дом")}</b></div>
      <span class="value">22,5°</span><small>Гостиная</small></article></div>
      <div class="skin-picker">${THEMES.map(([id,label])=>`<button data-skin="${id}" aria-pressed="${id===(l.theme||"boilernaya")}"><span><i></i><i></i><i></i></span>${label}</button>`).join("")}</div>
      <label hidden>Стиль<select data-home="theme">${options(THEMES,l.theme||"boilernaya")}</select></label>
      <label>Название дома<input maxlength="48" data-home="title" value="${esc(l.title||"Мой дом")}"></label>
      <h3>Фон и стекло</h3>
      <div class="form">${pick("bg","Фон",AP.BGS)}${pick("fit","Фото",[["contain","Целиком"],["cover","Заполнить"]])}</div>
      <label class="photo-pick">${icon("add")} Выбрать фото<input type="file" accept="image/*" data-photo></label>
      <small class="image-feedback">${l.look?.bg_image?"Фото сохранится в вашем профиле HA.":"После сохранения фото будет доступно вашему профилю HA."}</small>
      ${l.look?.bg_image?'<button data-ui="clear-photo">Удалить фото из профиля</button>':""}
      ${range("dim","Затемнение фото, %",90,u.dim??18)}
      ${[["Карточки","glass","blur"],["Меню и навигация","menuGlass","menuBlur"],["Выезжающие панели","sheetGlass","sheetBlur"]].map(([label,g,b])=>
        `<fieldset class="glass-options"><legend>${label}</legend>
        ${range(g,"Прозрачность, %",90,u[g])}${range(b,"Размытие, пикс.",36,u[b])}</fieldset>`).join("")}
      <h3>Детали</h3><div class="form">${nativeHome?"":pick("theme","Палитра",AP.THEME_LIST)}
      ${pick("accent","Акцент",AP.ACCENTS)}
      ${pick("palette","Графики",AP.PALETTES)}${pick("anim","Анимации",AP.ANIMS)}</div>
      <label><span><input type="checkbox" data-home="hero" ${l.hero!==false?"checked":""}> Сводка вверху</span></label>
      ${houseSizeControl(l)}
      <div class="row spread"><button data-ui="metrics">Показатели дома</button><button class="primary" data-ui="${this.quickLook?"save-look":"close"}">${this.quickLook?"Сохранить":"Готово"}</button></div><div role="status"></div>`);
  }
  widgetSheet(w){
    this.selected=w;
    const rooms=[...new Set(["",...Object.keys(this.areas),PLANT_ROOM,...this.draft.widgets.map(w=>w.room||"")])];
    const pos=this.placed.get(w.id);
    const opt=(key,label,values,current)=>`<label>${label}<select data-prop="${key}">${options(values,String(current))}</select></label>`;
    const spans=n=>Array.from({length:n},(_,i)=>[String(i+1),String(i+1)]);
    if(w.li9 && carCard())return carCard().editor(this,w,rooms,opt,pos);
    const sensor=w.entities.some(e=>cardKind(this,e.id)==="sensor");
    this.showSheet("widget","Карточка",`<div class="preview">${this.tile(w,true)}</div>
      <label>Название<input data-prop="title" maxlength="64" placeholder="${esc(w.equipment?PLANT_NAMES[w.equipment]:this.nameOf(w.entities[0].id))}" value="${esc(w.title)}"></label>
      ${w.entities.some(e=>e.id.startsWith("vacuum."))?vacuumOptions(this,w,opt):""}
      <div class="form">
        ${opt("room","Комната",rooms.map(id=>[id,this.roomName(id)]),w.room)}
        ${opt("mode","Наполнение",MODES,w.mode||"normal")}
        ${opt("width","Ширина",spans(this.cols),pos.width)}
        ${opt("height","Высота",spans(10),pos.height)}
        ${opt("x","Колонка",spans(this.cols-pos.width+1),this.placed.get(w.id).x+1)}
        <label>Строка<input type="number" min="1" max="501" data-prop="y" value="${this.placed.get(w.id).y+1}"></label>
        ${sensor && w.mode!=="compact"?opt("hours","История",[["1","1 ч"],["6","6 ч"],["12","12 ч"],["24","Сутки"],["72","3 дня"],["168","Неделя"]],w.hours||24)+
          opt("chart","Линия",[["smooth","Линия"],["step","Ступеньки"]],w.chart||this.ui.chart||"smooth"):""}
      </div>
      ${sensor && w.mode!=="compact"?`<label><span><input type="checkbox" data-prop="graph" ${(w.graph??w.mode==="full")?"checked":""}> Показывать график</span></label>`:""}
      <label><span><input type="checkbox" data-prop="favorite" ${w.favorite?"checked":""}> В избранном</span></label>
      ${w.entities.map((e,i)=>`<div data-idx="${i}"><small>${esc(this.nameOf(e.id))} · ${esc(e.id)}</small>
        <div class="row"><input data-prop="label" placeholder="Подпись" maxlength="60" value="${esc(e.label)}">
          ${i?btn("raise","up","Выше"):""}${w.entities.length>1?btn("unpair","close","Убрать"):""}</div>
        ${["switch","input_boolean","light","fan"].includes(domainOf(e.id))?opt("displayClass","Класс устройства",[["","Как в HA"],["light","Лампа"],["switch","Выключатель"],["fan","Вентилятор"]],e.displayClass||""):""}
        <label><span><input type="checkbox" data-prop="action" ${e.action==="info"?"":"checked"}> Управление на карточке</span></label></div>`).join("")}
      ${!w.equipment && w.entities.length<8?'<button data-ui="pair">Добавить устройство в карточку</button>':""}
      <div class="row spread"><button data-ui="remove">Удалить</button><button data-ui="clone">Копия</button><button class="primary" data-ui="close">Готово</button></div>`);
  }
  picker(pair,category=""){
    this.cardCategory=category;
    const directory=!pair&&this.draft;
    const heading=catalogTypes.find(([k])=>k===category)?.[1];
    const tiles=directory&&!category?cardCatalog(this):"";
    this.showSheet(pair?"pair":"add",heading||(directory?"Добавить карточку":"Устройства"),`${category?'<button data-ui="catalog">‹ Все категории</button>':""}<input type="search" data-find placeholder="Название, комната или ID" aria-label="Поиск устройств">
      ${tiles}<select data-domain ${tiles||heading?"hidden":""}>${options([["","Все типы"],...[...new Set(Object.keys(this.h.states).map(domainOf))].sort().map(k=>[k,DOMAIN[k]?.[0]||k])],"")}</select>
      <div class="results"></div><button data-ui="more">Показать ещё</button>`);
    this.search();
    if(!directory)this.sheet.querySelector("input").focus();
  }
  search(limit=60){
    const query=this.sheet.querySelector("[data-find]").value.toLowerCase().trim().split(/\s+/);
    const domain=this.sheet.querySelector("[data-domain]").value;
    const catalog=this.sheet.querySelector(".catalog");
    const results=this.sheet.querySelector(".results"),more=this.sheet.querySelector('[data-ui="more"]');
    if(catalog){
      catalog.hidden=!!query[0];
      results.hidden=more.hidden=!catalog.hidden;
      if(!catalog.hidden){results.replaceChildren();return;}
    }
    const group=this.modal==="add" && this.cardCategory && this.catalog?.get(this.cardCategory);
    const list=[];
    if(this.modal==="add" && !group && !domain && catalog && carCard()){
      for(const option of catalog.querySelectorAll("[data-car]")){
        const words=(option.innerText+" "+option.textContent+" li9 l9 ли 9 ли9 автомобиль lixiang").toLowerCase();
        if(query.every(q=>words.includes(q)))list.push(option.outerHTML);
      }
    }
    if(this.modal==="add" && !group && !domain)for(const key of Object.keys(this.plants)){
      const title=PLANT_NAMES[key];
      if(query.every(q=>(title+" Бойлерная").toLowerCase().includes(q)))
        list.push(`<button data-ui="choose" data-equipment="${key}">${icon(key==="vent"?"fan":key==="heat"?"climate":"humidity")}<div>${title}<small>Бойлерная · Система</small></div></button>`);
    }
    for(const id of group||Object.keys(this.h.states)){
      if(isLauncher(id) || (domain && domainOf(id)!==domain))continue;
      if(this.modal==="pair" && this.selected.entities.some(e=>e.id===id))continue;
      const title=this.nameOf(id),room=this.roomName(this.roomOf(id));
      const text=(title+" "+room+" "+id+" "+hardwareText(this,id)+" "+(catalogTypes.find(([key])=>key===cardKind(this,id))?.[1]||"")).toLowerCase();
      if(query.every(q=>text.includes(q)))list.push(`<button data-ui="choose" data-entity="${esc(id)}">${icon(domainOf(id))}<div>${esc(title)}<small>${esc(room)} · ${esc(id)}</small></div></button>`);
      if(list.length>limit)break;
    }
    this.limit=limit;
    this.sheet.querySelector(".results").innerHTML=list.slice(0,limit).join("")||"Ничего не найдено";
    this.sheet.querySelector('[data-ui="more"]').style.display=list.length>limit?"":"none";
  }
  position(w,change){
    const p={...this.placed.get(w.id),...change};
    p.x=clamp(p.x,0,this.cols-p.width);
    const key=this.room===ALL?"grid":"roomGrid";
    (w[key]??={})[this.cols]=p;
    const placed=arrange(this.gridItems(this.visibleWidgets),this.cols,w.id);
    for(const item of this.visibleWidgets){
      if(item[key]?.[this.cols])item[key][this.cols]=placed.get(item.id);
    }
    this.placed=placed;
  }
  packedDrag(d,pos){
    const rank=p=>p.y*this.cols+p.x;
    const items=this.visibleWidgets.map(w=>{
      const {width,height}=this.placed.get(w.id);
      return {id:w.id,entities:w.entities,grid:{[this.cols]:{width,height}}};
    }).sort((a,b)=>rank(this.placed.get(a.id))-rank(this.placed.get(b.id)));
    const from=items.findIndex(w=>w.id===d.id);
    let to=items.findIndex(w=>{
      const p=this.placed.get(w.id);
      return pos.x>=p.x && pos.x<p.x+p.width && pos.y>=p.y && pos.y<p.y+p.height;
    });
    if(to<0){
      to=items.findIndex(w=>rank(this.placed.get(w.id))>=rank(pos));
      if(to<0)to=items.length;
      if(to>from)to--;
    }
    const [dragged]=items.splice(from,1);
    dragged.grid[this.cols]={width:pos.width,height:pos.height};
    items.splice(d.mode==="size"?from:to,0,dragged);
    return arrange(items,this.cols);
  }
  beginDrag(event){
    const grip=event.target.closest("[data-handle]");
    if(!grip || this.saving || !event.isPrimary || event.button!==0)return;
    const tile=grip.closest("article"), id=tile.dataset.widget;
    const grid=tile.parentElement, gap=parseFloat(getComputedStyle(grid).gap);
    this.drag={id,tile,grid,top:grid.getBoundingClientRect().top,mode:grip.dataset.handle,pointer:event.pointerId,x:event.clientX,y:event.clientY,
      col:(grid.clientWidth+gap)/this.cols,row:parseFloat(getComputedStyle(grid).gridAutoRows)+gap,orig:this.placed.get(id)};
    grip.setPointerCapture(event.pointerId);
  }
  dragMove(event){
    const d=this.drag;
    if(!d || d.pointer!==event.pointerId)return;
    const x=event.clientX-d.x,y=event.clientY-d.y+d.top-d.grid.getBoundingClientRect().top;
    if(!d.pos && Math.hypot(x,y)<7)return;
    const dx=Math.round(x/d.col),dy=Math.round(y/d.row);
    if(d.mode==="move")d.tile.style.transform=`translate3d(${x}px,${y}px,0)`;
    const next=dx+":"+dy;
    if(next===d.last)return;
    d.last=next;
    const p=d.orig;
    d.pos=d.mode==="size"?{...p,width:clamp(p.width+dx,1,this.cols-p.x),height:clamp(p.height+dy,1,10)}:
      {...p,x:clamp(p.x+dx,0,this.cols-p.width),y:clamp(p.y+dy,0,500)};
    if(d.mode==="size" && d.tile.dataset.kind==="li9"){
      d.pos.width=Math.min(2,d.pos.width);
      d.pos.height=Math.min(d.pos.width*2,d.pos.height);
    }
    d.layout=this.packedDrag(d,d.pos);
    d.tile.classList.add("target");
    const cards=Array.from(d.grid.children);
    const rects=cards.map(card=>card.getBoundingClientRect());
    for(const card of cards){
      if(card===d.tile && d.mode==="move")continue;
      const p=d.layout.get(card.dataset.widget);
      card.style.gridArea=gridStyle(p).slice(10);
    }
    if(this.hasMotion)cards.forEach((card,i)=>{
      if(card===d.tile)return;
      card.getAnimations().forEach(a=>a.cancel());
      const rect=card.getBoundingClientRect(),dx=rects[i].left-rect.left,dy=rects[i].top-rect.top;
      if(dx||dy)card.animate([{transform:`translate(${dx}px,${dy}px)`},{transform:"none"}],{duration:185,easing:"ease-out"});
    });
    const edge=event.clientY<65?-1:event.clientY>window.innerHeight-48?1:0;
    if(edge && this.cfg.standalone)window.scrollBy({top:edge*d.row,behavior:"smooth"});
  }
  endDrag(event){
    const d=this.drag;
    if(!d || d.pointer!==event.pointerId)return;
    this.drag=null;
    if(d.pos && event.type==="pointerup"){
      this.remember();
      const key=this.room===ALL?"grid":"roomGrid";
      for(const w of this.visibleWidgets)(w[key]??={})[this.cols]=d.layout.get(w.id);
    }
    if(!d.pos)return;
    const rects=new Map();
    if(this.hasMotion)for(const card of d.grid.children){
      const rect=card.getBoundingClientRect();
      if(rect.bottom>=0 && rect.top<=innerHeight)rects.set(card.dataset.widget,rect);
    }
    this.lastMarkup=null;
    this.render();
    for(const card of this.main.querySelectorAll("article")){
      const prev=rects.get(card.dataset.widget);
      if(!prev)continue;
      const rect=card.getBoundingClientRect(),dx=prev.left-rect.left,dy=prev.top-rect.top;
      if(dx || dy)card.animate([{transform:`translate(${dx}px,${dy}px)`},{transform:"none"}],
        {duration:255,easing:"cubic-bezier(.2,.8,.2,1)"});
    }
  }
  onInput(event){
    const el=event.target;
    const {service,entity,field,home,look,prop}=el.dataset;
    const val=el.type==="checkbox"?el.checked:el.value;
    if(el.hasAttribute("data-scene-search")){
      this.sceneQuery=val;
      return this.render();
    }
    if(this.modal==="compose" && el.hasAttribute("data-combine")){this.composer.combine=val;return scenarioSummary(this);}
    if(this.modal==="compose" && el.closest("[data-rule]")){
      if(el.tagName!=="SELECT" || event.type==="change"){changeRule(this,el);scenarioSummary(this);}
      return;
    }
    if(this.modal==="compose" && (el.hasAttribute("data-script-title") || el.dataset.part)){
      if(el.tagName!=="SELECT"||event.type==="change"){changeStep(this,el);scenarioSummary(this);}
      return;
    }
    if(this.modal==="choose-fact" && el.hasAttribute("data-fact-query")){
      if(event.type==="input")this.sheet.querySelector(".fact-results").innerHTML=factResults(this,val);
      return;
    }
    if(this.draft && this.modal==="facts" && !home){
      if(el.matches("[data-lamp],[data-auto-lights]")){
        if(event.type!=="change")return;
        const lamps=this.sheet.querySelector(".house-lamps");
        const auto=lamps.querySelector("[data-auto-lights]").checked;
        lamps.querySelector("div").hidden=auto;
        if(auto)delete this.draft.houseLights;
        else this.draft.houseLights=[...lamps.querySelectorAll("[data-lamp]:checked")].map(e=>e.dataset.lamp);
        return;
      }
      if(el.hasAttribute("data-count") && event.type==="change"){
        this.draft.factCount=val;metricSettings(this);
      }else if(el.dataset.slot!=null || el.dataset.caption!=null){
        const i=+(el.dataset.slot??el.dataset.caption);
        const item=((this.draft.facts??=[])[i]??={});
        item[el.dataset.slot!=null?"id":"label"]=val;
      }
      return;
    }
    if(el.matches("[data-phone]")){
      this.sheet.querySelector("[data-ui=prepare-widget]").disabled=!isPhoneService(val);
      return;
    }
    if(service && el.type==="range")el.style.setProperty("--progress",clamp((val-el.min)*100/(el.max-el.min),0,100)+"%");
    if(field==="hue" || field==="saturation"){
      const box=el.closest(".spectrum");
      const hue=+box.querySelector("[data-field=hue]").value,sat=+box.querySelector("[data-field=saturation]").value;
      box.style.setProperty("--hue",hue);
      box.style.setProperty("--sat",sat+"%");
      if(event.type==="change")return this.command(entity,service,{hs_color:[hue,sat]});
      return;
    }
    if(field==="color_temp_kelvin")el.closest("label").querySelector("output").textContent=fmt(val)+" К";
    if(service && field && event.type==="change")return this.command(entity,service,{[field]:el.type==="range"?Number(val):val},el.hasAttribute("data-speed"));
    if(event.type==="input" && el.matches("[data-find],[data-domain]"))return this.search();
    if(!this.draft || this.saving)return;
    if(el.hasAttribute("data-photo")){
      if(event.type==="change")void this.photoUpload(el.files[0]);
      return;
    }
    if(home || look){
      if(look==="bg" && val==="image" && !this.draft.look?.bg_image){
        if(event.type==="change"){el.value=this.ui.bg;this.sheet.querySelector("[data-photo]").click();}
        return;
      }
      if(look && /^(glass|blur|(sheet|menu)(Glass|Blur))$/.test(look)){
        const saved=this.draft.look??={};
        for(const key of ["glass","blur","menuGlass","menuBlur","sheetGlass","sheetBlur"])saved[key]??=this.ui[key];
      }
      if(home)this.draft[home]=val;
      else (this.draft.look??={})[look]=el.type==="range"?Number(val):val;
      if(home==="theme"){
        const look=this.draft.look||{};
        for(const k of ["theme","accent","palette"])delete look[k];
        if(look.bg!=="image")delete look.bg;
      }
      this.appearance(this.draft);
      if(home==="theme")return this.appearanceSheet();
      if(el.type==="range")el.parentNode.querySelector("output").textContent=val;
      if(home==="title")this.sheet.querySelector(".preview b").textContent=val;
      if(event.type==="change")this.render();
      return;
    }
    if(!prop || event.type!=="change")return;
    const w=this.selected,i=el.closest("[data-idx]")?.dataset.idx;
    if(w.li9 && prop==="carSize"){
      const [width,height]=val.split("x").map(Number);
      this.position(w,{width,height});
      this.render();
      return this.widgetSheet(w);
    }
    if(i!=null && prop==="displayClass"){
      for(const widget of this.draft.widgets)for(const e of widget.entities)if(e.id===w.entities[i].id)e.displayClass=val;
    }else if(i!=null)w.entities[i][prop]=prop==="action"?(val?"auto":"info"):val;
    else if(["width","height","x","y"].includes(prop)){
      if(!el.checkValidity() || !val || !Number.isInteger(+val))return;
      this.position(w,{[prop]:+val-(["x","y"].includes(prop)?1:0)});
    }else{
      if(prop==="room" && w.room!==val){
        w.room=val;
        delete w.roomGrid;
        if(this.room!==ALL){this.sheet.close();return this.render();}
      }
      w[prop]=prop==="hours"?+val:val;
      if(prop==="mode"){
        delete w.graph;
        this.position(w,{height:w.equipment?(val==="full"?4:val==="compact" || w.equipment!=="heat"?2:3):val==="full"?3:val==="compact" && this.placed.get(w.id).width>1 && w.entities.length===1 && domainOf(w.entities[0].id)==="vacuum"?1:2});
      }
    }
    this.render();
    if(["mode","width","height","x","y"].includes(prop))this.widgetSheet(w);
    else this.sheet.querySelector(".preview").innerHTML=this.tile(w,true);
  }
  // Preserve select/value, validation and change listeners. A single modal owns
  // touch, keyboard and accessibility activation, including nested system views.
  installChoices(root){
    const selectOf=e=>e.composedPath().find(node=>node.tagName==="SELECT" && !node.disabled && !node.multiple && node.size<=1);
    root.addEventListener("mousedown",e=>{if(selectOf(e))e.preventDefault();},true);
    for(const type of ["click","keydown"])root.addEventListener(type,e=>{
      if(type==="keydown" && ![" ","Enter","ArrowDown","ArrowUp"].includes(e.key))return;
      const select=selectOf(e);
      if(!select)return;
      e.preventDefault();
      e.stopPropagation();
      if(!this.choice?.open)this.openChoices(select);
    },true);
  }
  openChoices(select){
    const label=select.labels?.[0]?.firstChild;
    const title=select.getAttribute("aria-label")||(label?.nodeType===3 && label.textContent.trim())||"Выбор";
    const devices=select.matches("[data-part=id],[data-rule-field=id]");
    const labels=new Map([...catalogTypes,["temperature","Температура"],["humidity","Влажность"],
      ["power","Мощность"],["pressure","Давление"],["energy","Энергия"],["illuminance","Освещённость"],
      ["battery","Заряд"],["co2","Углекислый газ"],["binary_sensor","Другие датчики"],["wait","Пауза"]]);
    const normalize=s=>s.toLowerCase().replaceAll("ё","е");
    const rows=[...select.options].filter(o=>!o.disabled && !o.hidden && !o.parentElement.disabled).map(o=>{
      const id=o.value,entity=devices && this.h.states[id],name=entity?this.nameOf(id):o.label;
      let kind=entity?cardKind(this,id):id;
      if(entity && kind==="sensor" && labels.has(entity.attributes.device_class))kind=entity.attributes.device_class;
      const category=devices && id?labels.get(kind)||DOMAIN[kind]?.[0]||"Другие":"";
      const room=entity && this.roomOf(id);
      const detail=entity?[room && this.roomName(room),id].filter(Boolean).join(" · "):"";
      return {o,name,detail,category,text:normalize([name,detail,category,id,entity?hardwareText(this,id):""].join(" "))};
    });
    const types=[...new Set(rows.map(r=>r.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ru"));
    const dialog=this.choice=document.createElement("dialog");
    dialog.className="choices";
    dialog.setAttribute("aria-label",title);
    dialog.innerHTML='<div class="row spread"><h2>'+esc(title)+'</h2><button aria-label="Закрыть" data-close>'+icon("close")+'</button></div>'+
      (devices||rows.length>8?'<input type="search" autocomplete="off" placeholder="'+(devices?"Название, комната или ID":"Поиск")+'" aria-label="Поиск">':"")+
      (types.length>1?'<div class="choice-types">'+["Все",...types].map((s,i)=>'<button data-type="'+i+'" aria-pressed="'+(!i)+'">'+esc(s)+'</button>').join("")+'</div>':"")+
      '<div class="choice-list"></div>';
    const list=dialog.querySelector(".choice-list"),query=dialog.querySelector("input");
    let category="";
    const render=()=>{
      const words=normalize(query?.value||"").trim().split(/\s+/);
      const matches=rows.filter(row=>(!category || category===row.category) && words.every(s=>row.text.includes(s)));
      list.innerHTML=matches.map(({o,name,detail})=>
        '<button data-index="'+o.index+'" aria-pressed="'+o.selected+'"><span>'+esc(name)+(detail?'<small>'+esc(detail)+'</small>':"")+
        '</span>'+(o.selected?'<b aria-hidden="true">✓</b>':"")+'</button>').join("")||"<p>Ничего не найдено</p>";
      list.scrollTop=0;
    };
    query?.addEventListener("input",render);
    dialog.addEventListener("input",e=>e.stopPropagation());
    dialog.addEventListener("change",e=>e.stopPropagation());
    dialog.addEventListener("click",e=>{
      e.stopPropagation();
      const b=e.target.closest("button");
      if(!b){
        const r=dialog.getBoundingClientRect();
        if(e.target===dialog && (e.clientY<r.top || e.clientY>r.bottom || e.clientX<r.left || e.clientX>r.right))dialog.close();
        return;
      }
      if(b.hasAttribute("data-type")){
        category=types[+b.dataset.type-1]||"";
        for(const chip of dialog.querySelectorAll("[data-type]"))chip.setAttribute("aria-pressed",String(chip===b));
        return render();
      }
      dialog.close();
      if(b.dataset.index==null || !select.isConnected || select.selectedIndex===+b.dataset.index)return;
      select.selectedIndex=+b.dataset.index;
      for(const type of ["input","change"])select.dispatchEvent(new select.ownerDocument.defaultView.Event(type,{bubbles:true}));
    });
    dialog.addEventListener("close",()=>{
      dialog.remove();
      if(this.choice===dialog)this.choice=null;
      if(select.isConnected)select.focus({preventScroll:true});
    },{once:true});
    render();
    this.page.append(dialog);
    dialog.showModal();
    list.querySelector('[aria-pressed=true]')?.scrollIntoView({block:"nearest"});
  }
  dialInput(e){
    const el=e.target.closest(".dial");
    if(!el || this.modal!=="device")return;
    const id=el.dataset.tempId,min=+el.getAttribute("aria-valuemin"),max=+el.getAttribute("aria-valuemax"),step=+el.dataset.stepTemp;
    if(id!==this.inspectId || !(max>min && step>0))return;
    const current=+this.h.states[id]?.attributes.temperature;
    if(!Number.isFinite(current))return;
    const send=v=>{
      const temperature=+clamp(v,min,max).toFixed(2);
      if(temperature!==current)this.command(id,"set_temperature",{temperature});
      else this.inspect(id,true);
    };
    if(e.type==="keydown"){
      const delta={ArrowUp:1,ArrowRight:1,ArrowLeft:-1,ArrowDown:-1}[e.key];
      if(delta){e.preventDefault();send(current+step*delta);}
      return;
    }
    const rect=el.querySelector("svg").getBoundingClientRect();
    const x=(e.clientX-rect.left)*220/rect.width-110,y=(e.clientY-rect.top)*186/rect.height-110.05;
    // The SVG arc is centred at (110,110.05) and sweeps clockwise across the top.
    const half=Math.PI-Math.asin(62/76);
    let angle=Math.atan2(x,-y);
    // Keep the thumb at its closest endpoint while the finger crosses the gap.
    if(this.dialDrag?.el===el && Math.abs(angle)>half)
      angle=this.dialDrag.value<(min+max)/2?-half:half;
    if(e.type==="pointerdown"){
      if(e.button!==0 || !e.isPrimary || Math.hypot(x,y)<48 || Math.abs(angle)>half+.22 || this.offline || this.pending.has(id))return;
      el.setPointerCapture(e.pointerId);
      const thumb=(current-min)/(max-min)*2*half-half;
      // Grip the knob for fine adjustment. Tapping elsewhere still seeks directly.
      const precise=Math.abs(angle-thumb)<.32;
      this.dialDrag={el,pointer:e.pointerId,precise,angle,raw:current,value:precise?current:null};
    }
    const drag=this.dialDrag;
    if(drag?.el!==el || drag.pointer!==e.pointerId)return;
    if(e.type==="pointercancel" || e.type==="lostpointercapture"){
      this.dialDrag=null;
      return this.inspect(id,true);
    }
    if(Math.hypot(x,y)>30 && (Math.abs(angle)<=half+.22 || drag.value==null)){
      const ratio=clamp((angle+half)/(2*half),0,1);
      const scale=(max-min)/(2*half);
      if(drag.precise){
        const delta=angle-drag.angle;
        if(Math.abs(delta)<Math.PI)drag.raw=clamp(drag.raw+delta*Math.min(scale*.52,step*5),min,max);
        drag.angle=angle;
      }else drag.raw=min+ratio*(max-min);
      // A small dead band prevents flicker across a half-step as the finger lifts.
      if(drag.value==null || Math.abs(drag.raw-drag.value)>=step*.63 || drag.raw===max || drag.raw===min)
        drag.value=+clamp(min+Math.round((drag.raw-min)/step)*step,min,max).toFixed(2);
      const value=drag.value;
      const progress=(value-min)/(max-min);
      el.setAttribute("aria-valuenow",value);
      el.querySelector("strong").textContent=fmt(value)+"°";
      el.querySelector(".arc").setAttribute("stroke-dasharray",progress*100+" 100");
      el.querySelector(".thumb").setAttribute("transform","rotate("+progress*250.7+" 110 110.05)");
    }
    if(e.type==="pointerup"){
      this.dialDrag=null;
      send(drag.value);
    }
  }
  async command(id,service,args,speed=false){
    if(this.offline || this.draft || this.pending.has(id) || !available(this.h.states[id]))return;
    const requested=(speed || service==="set_fan_speed") && {speed:args.fan_speed??args.option,until:Date.now()+15000};
    if(requested){
      this.desiredSpeed.set(id,requested);
      setTimeout(()=>{
        if(this.desiredSpeed.get(id)!==requested)return;
        this.desiredSpeed.delete(id);
        if(this.modal==="device" && this.sheet.open)this.note("HA не подтвердил мощность уборки");
        this.render();
      },15000);
    }
    this.pending.add(id);
    if(this.modal==="confirm")this.sheet.close();
    this.render();
    try{await this.h.callService(domainOf(id),service,{entity_id:id,...args});}
    catch(err){if(requested)this.desiredSpeed.delete(id);if(this.sheet.open)this.sheet.close();this.note(err.message||"Не удалось выполнить команду");}
    finally{this.pending.delete(id);this.render();}
  }
  async addonIngress(active){
    const h=this.h;
    const read=msg=>Promise.race([h.callWS(msg),new Promise((_,reject)=>setTimeout(reject,9000))]);
    const {addons}=await read({type:"supervisor/api",method:"GET",endpoint:"/addons"});
    const matches=addons.filter(a=>/^(?:[a-z0-9_]+_)?boilernaya$/.test(a.slug) && a.state==="started");
    if(matches.length!==1)throw new Error();
    const slug=matches[0].slug;
    const info=await read({type:"supervisor/ingress/info",slug});
    if(!active() || info.slug!==slug || !/^\/api\/hassio_ingress\/[a-zA-Z0-9_-]+=*\/?$/.test(info.ingress_url))throw new Error();
    const {session}=await read({type:"supervisor/ingress/session",slug});
    if(!active() || !session || /[;\s]/.test(session))throw new Error();
    // Same cookie scope and scheme as HA's own ingress panel. No bearer tokens in URLs.
    document.cookie=`ingress_session=${session};path=/api/hassio_ingress/;SameSite=Strict${location.protocol==="https:"?";Secure":""}`;
    return info.ingress_url.replace(/\/?$/,"/");
  }
  async contact(body,slot){
    const user=this.h.user.id;
    const active=()=>this.h.user.id===user && (!slot || this.sheet.open && slot.isConnected);
    let base;
    try{base=await this.addonIngress(active);}
    catch{throw new Error("Проверьте, что «Бойлерная» запущена и вашему профилю HA разрешён доступ к дополнению.");}
    const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),25000);
    try{
      const response=await fetch(base+"api/connect",{method:"POST",credentials:"same-origin",redirect:"error",cache:"no-store",
        signal:abort.signal,headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      const payload=await response.json().catch(()=>null);
      if(!active())throw new Error("Окно закрыто");
      if(!response.ok || !payload?.ok)throw new Error(payload?.error || "Обновите «Бойлерную» и Connect и повторите.");
      return payload.data;
    }finally{clearTimeout(timer);}
  }
  async subscriptionSheet(){
    const bound=document.documentElement.dataset.bound==="true" || !!document.documentElement.dataset.connectHome;
    this.showSheet("subscription","Бойлерная Connect",`<div data-subscription role="status">
      <strong>${bound?"Телефон подключён к дому":"Проверяем подписку…"}</strong></div>
      <button data-ui="pair-home">${bound?"Подключить другой дом":"Сканировать QR или ввести ссылку"}</button>`);
    const slot=this.sheet.querySelector("[data-subscription]");
    try{
      const data=await this.contact({action:"status"},slot);
      if(!slot.isConnected)return;
      const until=new Date(data.subscription_until||"");
      const state=!data.enabled?"В этом доме Connect не подключён":
        data.subscription_active===false?"Подписка неактивна":data.subscription_active?"Подписка активна":"Connect подключён";
      slot.innerHTML=`<h3>${state}</h3>${data.enabled?`<p>${esc(data.plan||"Бойлерная Connect")}${data.lifetime?" · Бессрочно":Number.isFinite(+until)?" · до "+until.toLocaleDateString("ru-RU"):""}</p>
        <small>${bound?"Телефон привязан к Connect":"Для удалённого доступа подключите телефон по QR-коду дома"}</small>`:""}`;
    }catch{
      if(slot.isConnected)slot.insertAdjacentHTML("beforeend","<p>Срок подписки можно проверить в «Бойлерной» в Home Assistant.</p>");
      if(!bound && slot.isConnected)slot.querySelector("strong").textContent="Статус подписки недоступен";
    }
  }
  supportSheet(){
    this.showSheet("support","Задать вопрос",`<div class="mail-box">
      <div class="mail-choices">${[["question","Вопрос"],["idea","Предложить идею"]].map(([key,title])=>
        `<button data-ui="kind" data-kind="${key}" aria-pressed="${key==="question"}">${title}</button>`).join("")}</div>
      <textarea maxlength="1200" aria-label="Обращение" placeholder="Что вы хотите уточнить?" rows="4"></textarea>
      <small>Не указывайте пароли, адрес, телефоны или ссылки.</small>
      <button class="primary" data-ui="ask">Отправить</button>
      <div role="status"></div>
      <div class="row spread"><h3>Мои обращения</h3>${btn("refresh-requests","cycle","Обновить")}</div>
      <div class="threads"></div></div>`);
    this.getRequests(false);
  }
  async getRequests(send){
    const slot=this.sheet.querySelector(".mail-box"), input=slot?.querySelector("textarea");
    if(!input || slot.dataset.busy)return;
    const status=slot.querySelector("[role=status]"), text=input.value.trim();
    if(send && !text){status.textContent="Напишите вопрос или предложение.";input.focus();return;}
    const kind=slot.querySelector('[data-kind][aria-pressed=true]').dataset.kind;
    slot.dataset.busy="1";
    status.textContent=send?"Отправляем…":"Загружаем обращения…";
    slot.querySelector("[data-ui=ask]").disabled=true;
    try{
      const data=await this.contact({action:"support",...send?{kind,text}:{}},slot);
      const state={open:"Отправлено",review:"В работе",answered:"Есть ответ",closed:"Закрыто"};
      if(send && input.value.trim()===text)input.value="";
      status.textContent=send?"Отправлено. Ответ появится здесь.":"";
      slot.querySelector(".threads").innerHTML=data.requests.map(n=>`<article>
        <small>№${esc(n.id)} · ${n.kind==="idea"?"Идея":"Вопрос"} · ${new Date(n.created_at).toLocaleDateString("ru-RU")}</small>
        <p>${esc(n.text_body)}</p>${n.answer?`<div><strong>Ответ Connect</strong><p>${esc(n.answer)}</p></div>`:`<small>${esc(state[n.state]||"Отправлено")}</small>`}</article>`).join("")||
        "<small>Здесь появятся ваши вопросы, предложения и ответы.</small>";
    }catch(error){status.textContent=error.message||"Нет связи с Connect";}
    finally{delete slot.dataset.busy;slot.querySelector("[data-ui=ask]").disabled=false;}
  }
  async offers(op,extra={},slot){
    const user=this.h.user.id;
    const valid=()=>this.isConnected && this.h.user.id===user && (!slot || this.sheet.open && slot.isConnected);
    if(!valid())throw Error("Окно закрыто");
    let result;
    try{
      result=await this.h.callWS({type:"boilernaya/offers",op,...extra});
    }catch(error){
      if(!this.h.user.is_admin || !valid())throw Error("Проверьте компонент Бойлерная 0.13.28 и доступ к Connect.");
      if(error?.code!=="unknown_command" && op!=="check" && op!=="inbox")throw Error("Проверьте статус подписки и повторите.");
    }
    if(!result?.version && this.h.user.is_admin && valid()){
      result=await this.contact({action:"offers",op,...extra},slot);
    }
    if(!valid() || result?.version!==2)throw Error("Обновите Бойлерную и Connect.");
    return result;
  }
  offerCards(m){
    if(!m.allowed)return "";
    return (m.messages||[]).map(n=>`<article class="private-offer">
      <small>Реклама · ${esc(m.sender)}</small>
      <strong>${esc(n.title)}</strong><p>${esc(n.body)}</p>
      <small>${esc(m.details)}</small>${n.erid?`<code>erid: ${esc(n.erid)}</code>`:""}
    </article>`).join("");
  }
  async discountStatus(button){
    const block=button.closest(".discounts"),status=block.querySelector("[role=status]");
    const consent=button.dataset.consent;
    if(consent==="yes" && !block.querySelector("input")?.checked){
      status.textContent="Подтвердите согласие, чтобы включить скидки.";return;
    }
    button.disabled=true;
    status.textContent="Проверяем…";
    try{
      const m=await this.offers(consent==="yes"?"allow":consent==="no"?"revoke":"inbox",
        consent==="yes"?{terms:block.dataset.terms}:{},block);
      block.dataset.terms=m.terms||"";
      this.offerCount=0;
      block.innerHTML=`<div class="row spread"><strong>Скидки и акции</strong><small>${m.allowed?"Включены":"Выключены"}</small></div>
        <small>Только для моего профиля</small>
        ${m.sender?`<strong>${esc(m.sender)} · до ${esc(m.limit)} в месяц</strong><small>${esc(m.details)}</small>`:""}
        ${m.pending?"<small>Отключено на этом сервере. Отзыв отправим при восстановлении связи.</small>":
        m.allowed?`<button data-ui="discounts" data-consent="no">Отозвать согласие</button>
        ${this.offerCards(m)||"<small>Сейчас нет действующих акций.</small>"}`:
        m.enabled?`<label><input type="checkbox"><span>${esc(m.wording)}</span></label>
        <button data-ui="discounts" data-consent="yes">Включить акции</button>`:
        '<small>Сейчас подписка на акции недоступна.</small>'}
        <small role="status">${consent==="no"&&!m.pending?"Согласие отозвано":""}</small>`;
      this.refresh();
    }catch(error){status.textContent=error.message||"Нет связи с Connect";button.disabled=false;}
  }
  async promoPrompt(){
    const idle=()=>this.isConnected && this.h?.user && !document.hidden && !this.sheet.open &&
      !this.drag && !this.draft && !this.shadowRoot?.querySelector("input:focus,textarea:focus");
    if(!idle() || this.checkingPromo || Date.now()<this.nextPromoCheck)return;
    this.checkingPromo=true;
    try{
      const check=await this.offers("check");
      if(this.offerCount!==check.unread){this.offerCount=check.unread||0;this.refresh();}
      const id=check.prompt_id;
      if(!id || !idle())return;
      const m=await this.offers("claim",{prompt_id:id,terms:check.terms});
      if(!idle() || m.allowed || !m.enabled || !m.sender || !m.wording || m.terms!==check.terms)return;
      this.showSheet("promo","Скидки и акции",`<div class="mail-box promo-request">
        <strong>Подключить предложения для моего профиля?</strong>
        <b>${esc(m.sender)} · до ${esc(m.limit)} в месяц</b><small>${esc(m.details)}</small>
        <p>${esc(m.wording)}</p><small>Отозвать согласие можно в «Ещё → Уведомления».</small>
        <button data-ui="promo-accept" data-id="${esc(id)}" data-terms="${esc(m.terms)}">Даю согласие</button>
        <button data-ui="close">Нет, спасибо</button><small role="status"></small></div>`);
    }catch{/* No signed-in profile or Connect is unavailable. */}
    finally{this.nextPromoCheck=Date.now()+240000;this.checkingPromo=false;}
  }
  async acceptPromo(button){
    const slot=button.closest(".promo-request");
    button.disabled=true;
    try{
      const m=await this.offers("allow",{terms:button.dataset.terms,prompt_id:button.dataset.id},slot);
      if(!m.allowed)throw Error();
      slot.innerHTML=`<strong>Подписка включена для моего профиля</strong>${this.offerCards(m)}
        <button data-ui="mail">Управление подпиской</button><button data-ui="close">Готово</button>`;
    }catch{
      slot.querySelector("[role=status]").textContent="Не удалось подтвердить. Проверьте подписку в уведомлениях.";
      button.disabled=false;
    }
  }
  async setupNotices(manual=false){
    if(this.bindingMail)return this.bindingMail;
    const bind=async()=>{
      const bridge=await window.domSession;
      if(!bridge?.mail)return;
      let info=await bridge.mail("status");
      const user=this.h.user.id;
      if(!info.permission && (manual || !info.asked))info=await bridge.mail("permission");
      if(!info.permission || info.enabled || (!manual && !info.wanted))return info;
      if(!manual && !document.documentElement.dataset.connectHome){
        const config=await this.contact({action:"status"});
        if(!config.enabled)return info;
      }
      const result=await this.contact({action:"mobile",installation:info.installation});
      if(!this.isConnected || this.h.user.id!==user)return;
      info=await bridge.mail(result.via==="ha"?"fallback":"enable",result);
      if(!info.ok)throw new Error("Не удалось подключить телефон.");
      window.domDirectMail=info.enabled;
      return info;
    };
    this.bindingMail=bind().finally(()=>{this.bindingMail=null;});
    return this.bindingMail;
  }
  async mailSheet(action="status",button){
    if(action==="status")this.showSheet("mail","Уведомления",`<div class="mail-box">
      <button class="mail-inbox" data-ui="alerts">${icon("bell")} События дома <b>›</b></button>
      <div class="mail-options"><div class="row spread"><strong>Бойлерная Connect</strong>
        <button data-ui="direct" role="switch" aria-label="Уведомления Connect" disabled></button></div>
        <small>Важные сообщения и ответы поддержки</small><small data-info></small></div>
      <div class="mail-options"><strong>Home Assistant</strong>
        ${[["ha","В открытом приложении"],["background","В фоновом режиме"]].map(([key,title])=>
          `<div class="row spread"><span>${title}</span><button data-ui="home-alert" data-option="${key}" role="switch" aria-label="${title}" disabled></button></div>`).join("")}
        <small data-ha-info></small></div>
      <div role="status"></div>
      <button data-ui="permissions" hidden>Разрешить в Android</button>
      <div class="discounts mail-options"><button data-ui="discounts">Скидки и акции</button><small role="status"></small></div>
      <small>Фоновая проверка выполняется примерно раз в 15 минут. Android может её отложить.</small></div>`);
    const slot=this.sheet.querySelector(".mail-box");
    if(!slot || slot.dataset.busy)return;
    const status=slot.querySelector("[role=status]"),direct=slot.querySelector("[data-ui=direct]");
    slot.dataset.busy="1";
    status.textContent="";
    if(action==="status")void this.discountStatus(slot.querySelector("[data-ui=discounts]"));
    const show=info=>{
      window.domDirectMail=info.enabled || !info.wanted;
      window.domOnlyConnect=!info.ha;
      const ready=info.https && info.backgroundReady!==false;
      const connected=info.enabled || info.fallback;
      direct.setAttribute("aria-checked",String(!!(info.permission && connected)));
      direct.dataset.next=connected?"disable":"enable";
      slot.querySelector("[data-info]").textContent=info.enabled?
        "Напрямую · "+(info.checked?"проверено "+new Date(info.checked).toLocaleString("ru-RU"):"ожидаем проверку"):
        info.fallback?(ready?"Через Home Assistant":"Для фоновой проверки включите режим ниже"):
        info.wanted?"Ожидает подключения":"Отключено на этом телефоне";
      for(const field of slot.querySelectorAll("[data-option]")){
        const bg=field.dataset.option==="background";
        field.disabled=false;
        field.setAttribute("aria-checked",String(!!(info.permission && info.ha && (!bg || ready && info.background))));
      }
      slot.querySelector("[data-ha-info]").textContent=ready?"":info.https?"Включите фоновый режим и войдите по внешнему адресу.":"Включите фоновый режим, чтобы подключить этот дом через Connect или HTTPS.";
      slot.querySelector("[data-ui=permissions]").hidden=!!info.permission;
      if(!info.permission)status.textContent="Уведомления запрещены в Android.";
      direct.disabled=false;
    };
    try{
      const bridge=await window.domSession;
      if(!bridge?.mail)throw new Error("Обновите «Мой дом» для Android.");
      if(this.bindingMail)await this.bindingMail.catch(()=>{});
      let info=await bridge.mail("status");
      if(!slot.isConnected)return;
      show(info);
      if(action==="disable")info=await bridge.mail("disable");
      else if(action==="enable" || (action==="status" && info.wanted && !info.enabled && info.permission)){
        status.textContent="Подключаем телефон…";
        info=await this.setupNotices(true);
        status.textContent="";
      }else if(action==="home"){
        if(!info.permission)info=await bridge.mail("permission");
        if(info.permission){
          if(button.dataset.option==="background" && (!info.https || info.backgroundReady===false)){
            status.textContent="Проверяем доступ к дому…";
            const data=await this.contact({action:"status"},slot).catch(()=>null);
            if(!slot.isConnected)return;
            const entry=data?.enabled && data.subscription_active!==false?data.external_url||"":"";
            const result=await bridge.mail("backgroundLogin",{entry});
            status.textContent=result.ok?"":"Не удалось начать подключение. Откройте настройки сети.";
            return;
          }
          const values={ha:info.ha || button.dataset.option==="background",background:info.background};
          values[button.dataset.option]=button.getAttribute("aria-checked")!=="true";
          info=await bridge.mail("home",values);
        }
      }
      if(info && slot.isConnected)show(info);
    }catch(e){status.textContent=e.message||"Нет связи с Connect.";}
    finally{delete slot.dataset.busy;}
  }
  async hydraulicSheet(){
    if(!this.h.user?.is_admin)return;
    const user=this.h.user.id;
    this.showSheet("hydraulics","Проект котельной",'<div data-hydraulic>Загружаем схему…</div>');
    const slot=this.sheet.querySelector("[data-hydraulic]");
    const active=()=>slot.isConnected&&this.sheet.open&&this.h.user?.is_admin&&this.h.user.id===user;
    const call=msg=>{
      if(!active())throw new Error("Сеанс закрыт");
      return this.h.callWS({type:"boilernaya/hydraulics",...msg});
    };
    this.hydraulicEditor=null;
    try{
      const data=await this.h.callWS({type:"boilernaya/ui"});
      if(!active())return;
      if(!data.hydraulics?.connected)throw new Error("Проверьте подключение контроллера и версию компонента HA.");
      this.plantConfig=data;
      const names=Object.fromEntries(data.zones.map(z=>[z.n,z.name]));
      this.hydraulicEditor=HydraulicWizard.mount(slot,{state:data.hydraulics,names,call,onSaved:state=>{
        if(!active())return;
        this.plantConfig.hydraulics=state;
        this.refresh();
      }});
    }catch(err){if(active())slot.textContent=err.message||"Нет связи с компонентом «Бойлерная».";}
  }
  async componentPage(view){
    if(!this.h.user?.is_admin)return;
    const title=view==="service"?"Сервисные настройки":"Обновление компонентов";
    this.showSheet(view,title,'<div class="update-slot" role="status">Подключаемся к Бойлерной…</div>');
    const heading=this.sheet.querySelector(".spread");
    if(nativeHome){
      if(view==="service")heading.insertAdjacentHTML("afterbegin",btn("close","back","Назад","hidden"));
    }else heading.innerHTML=btn("close","back","Назад")+`<h2>${title}</h2>`;
    const slot=this.sheet.querySelector(".update-slot"),h=this.h;
    const active=()=>slot.isConnected && this.sheet.open && this.h.user?.is_admin && this.h.user.id===h.user.id;
    try{
      const base=await this.addonIngress(active);
      const frame=document.createElement("iframe");
      frame.dataset.updates="";
      frame.style.colorScheme=this.page.style.colorScheme;
      frame.title=title;
      frame.src=base+"?view="+view+"&scheme="+frame.style.colorScheme;
      frame.addEventListener("load",()=>{
        if(!active())return;
        const doc=frame.contentDocument;
        if(!doc?.querySelector("#app"))return failed(true);
        if(view==="service" && !doc.body.hasAttribute("data-service-view")){
          slot.textContent="Для сервисных настроек обновите «Бойлерную» до версии 0.29.51 или новее.";
          return;
        }
        styleComponent(this.sheet,doc);
        if(view==="service"){
          this.serviceDesk?.dispose();
          this.serviceDesk=serviceDesk(this,frame,active);
          return;
        }
        updatePictures(doc);
        const syncTitle=()=>slot.previousElementSibling.querySelector("h2").textContent=doc.body.dataset.componentTitle||title;
        new MutationObserver(syncTitle).observe(doc.body,{attributes:true,attributeFilter:["data-component-title"]});
        syncTitle();
      });
      slot.replaceChildren(frame);
    }catch{failed();}
    function failed(frameBlocked=false){
      const cause=frameBlocked?"HA выдал сеанс, но окно «Бойлерной» не открылось. Проверьте разрешение на встраивание Ingress на внешнем сервере.":"Проверьте запуск Бойлерной и доступ к Supervisor.";
      if(active())slot.innerHTML=`<p>${cause}</p><button data-ui="${view}">Повторить</button>`;
    }
  }
  iosHome(){
    this.showSheet("companion","Мой дом на iPhone и iPad",`<div class="shortcut">
      <div class="shortcut-title">${icon("home")}<div>Запуск через значок HA<small>Без дополнительных разрешений</small></div></div>
      <p>При открытии главной страницы HA покажет «Мой дом» на всех устройствах этого профиля. При возврате в приложение может сохраниться последний экран.</p>
      <button class="primary" data-ui="default">Сделать главной в HA</button>
      <details><summary>Отдельный значок через «Команды»</summary>
        <p>Создайте команду с действием «Открыть URL», вставьте ссылку и выберите «На экран Домой».</p>
        <input aria-label="Адрес панели" readonly value="homeassistant://navigate${dashboardPath}">
        <button data-ui="copy-link">Скопировать ссылку</button>
      </details></div>`);
  }
  androidLaunchLink(){
    return androidWebView || iosCompanion?`<a href="${dashboardPath}" style="color:inherit;margin-top:18px">Открыть в Home Assistant</a>`:"";
  }
  async companionSheet(){
    const native=window.externalApp?.externalBus || window.externalAppV2?.postMessage;
    this.showSheet("companion","Мой дом на Android",`<div class="shortcut">
      <div class="shortcut-title">${icon("home")}<div>Мой дом<small>Открывать в Home Assistant</small></div></div>
      <section data-widget-setup>Проверяем панель…</section>
      <details><summary>Закреплённый ярлык HA</summary>
        <p>В настройках приложения выберите «Управление ярлыками» → «Закреплённый ярлык» → «Панель».</p>
        <p>Имя и описание — «Мой дом». ID — boiler_home. Значок — home-variant.</p>
        <label>Путь к панели<input readonly value="${dashboardPath}"></label>
        <button data-ui="copy-link">Скопировать путь</button>
        <small>Открывается напрямую, без уведомлений. Подтвердите добавление на рабочий стол.</small>
        ${native?'<button class="primary" data-ui="companion-settings">Настройки приложения HA</button>':
          '<small>Откройте настройки Home Assistant и выберите «Мобильное приложение».</small>'}
      </details>
    </div>`);
    const slot=this.sheet.querySelector("[data-widget-setup]");
    try{
      if(this.cfg.standalone){
        const panels=await this.h.callWS({type:"get_panels"});
        if(!slot.isConnected)return;
        if(panels?.["boilernaya-home"]){
          slot.innerHTML=`<p>Для настройки виджета откройте «Обзор дома» → «Ещё» → «На экран Домой».</p>
            <a class="link primary" href="${dashboardPath}">Открыть «Обзор дома» в HA</a>`;
          return;
        }
        this.sheet.querySelector("details")?.setAttribute("hidden","");
        slot.textContent="Сначала создайте «Обзор дома» в разделе «Панели» Бойлерной.";
        return;
      }
      if(!this.h.user?.is_admin){
        slot.textContent="Сценарий для виджета создаёт администратор. Закреплённый ярлык доступен вашему профилю.";
        return;
      }
      const services=await this.h.callWS({type:"get_services"});
      if(!slot.isConnected)return;
      const phones=Object.keys(services.notify||{}).filter(isPhoneService).sort();
      if(!phones.length){
        slot.textContent="Нет зарегистрированных телефонов с уведомлениями. Используйте закреплённый ярлык ниже.";
        return;
      }
      let preferred=phones.length===1?phones[0]:"";
      try{
        const saved=localStorage.getItem("boilernaya.phone."+this.h.user.id);
        if(phones.includes(saved))preferred=saved;
      }catch{}
      slot.innerHTML=`<h3>Виджет Home Assistant</h3>
        <label>Телефон с виджетом<select data-phone><option value="">Выберите свой телефон</option>
          ${options(phones.map(id=>[id,id.slice(11).replaceAll("_"," ")]),preferred)}</select></label>
        <p>Проверьте телефон. Для запуска нужны уведомления HA. При первом нажатии на виджет Android может запросить разрешение «Поверх других приложений».</p>
        <p>В окне Android выберите для нажатия «Переключить» и подтвердите добавление.</p>
        <small>HA сохранит сценарий для этого телефона и перезагрузит сценарии. Текущие запуски могут прерваться.</small>
        <button class="primary" data-ui="prepare-widget" ${preferred?"":"disabled"}>Добавить виджет</button>
        <small role="status"></small>`;
    }catch{slot.textContent="Не удалось загрузить параметры виджета. Проверьте связь с HA.";}
  }
  async createWidgetAction(button){
    const slot=button.closest("[data-widget-setup]"),select=slot.querySelector("select");
    button.disabled=select.disabled=true;
    try{
      const phone=select.value;
      button.textContent="Подготавливаем виджет…";
      const action=await prepareWidget(this.h,phone);
      if(!slot.isConnected || !this.sheet.open)return;
      try{localStorage.setItem("boilernaya.phone."+this.h.user.id,phone);}catch{}
      // HA reloads scripts asynchronously. Wait for the new entity before asking the app.
      if(this.h.auth?.external?.config?.hasEntityAddTo){
        for(let i=0;i<20 && !this.h.states[action] && slot.isConnected;i++)
          await new Promise(resolve=>setTimeout(resolve,250));
      }
      const launch=this.h.states[action]?await nativeWidget(this.h,action):null;
      if(!slot.isConnected || !this.sheet.open)return;
      slot.innerHTML=`<h3>Виджет «Мой дом»</h3>
        ${launch?`<p>В настройках HA выберите «Переключить» при нажатии и подтвердите добавление в Android.</p>
          <button class="primary" data-widget-launch>Открыть настройки виджета</button>`:
          "<p>HA не предложил автоматическое добавление. Используйте кнопку действия или закреплённый ярлык.</p>"}
        <small>При первом нажатии разрешите HA открывать окна поверх других приложений и повторите нажатие.</small>
        <details ${launch?"":"open"}><summary>Добавить вручную</summary>
          <p>Удерживайте свободное место на рабочем столе → «Виджеты» → Home Assistant → «Кнопка действия».</p>
          <label>Выберите действие<input readonly value="${esc(action)}"></label>
          <button data-ui="copy-link">Скопировать действие</button>
          <p>Выберите значок home-variant, подпись «Мой дом» и сохраните.</p>
        </details>`;
      if(launch){
        const start=slot.querySelector("[data-widget-launch]");
        const open=()=>{
          try{launch();}catch{slot.querySelector("details").open=true;}
        };
        start.onclick=open;
        open();
      }
    }catch(error){
      button.textContent="Добавить виджет";
      button.disabled=select.disabled=false;
      slot.querySelector('[role="status"]').textContent=error.message||"Не удалось сохранить действие.";
    }
  }
  async installApp(){
    if(androidWebView)return this.companionSheet();
    if(iosCompanion)return this.iosHome();
    const prompt=this.installPrompt;
    if(prompt){
      this.installPrompt=null;
      if(this.modal==="install")this.sheet.close();
      try{
        const result=await prompt.prompt();
        if(result?.outcome==="accepted")this.note("Запрос на установку принят");
        return;
      }catch{ /* Prompt expired. Keep the manual steps available. */ }
      finally{this.render();}
    }
    const ios=/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1);
    const android=/Android/.test(navigator.userAgent);
    const steps=ios?"В Safari нажмите «Поделиться» → «На экран Домой» → «Добавить».":
      android?"Нажмите ⋮ → «Добавить на главный экран» → «Добавить». Если появится выбор, нажмите «Установить» или «Создать ярлык».":
      "Откройте меню браузера и выберите «Установить приложение» или «Создать ярлык».";
    const hint=isSecureContext?"Если браузер предложит установку, подтвердите её на устройстве.":
      "По HTTP доступен обычный ярлык, если его поддерживает браузер. Для установки в отдельном окне откройте дом по HTTPS. Используйте HTTP только в доверенной сети.";
    this.showSheet("install","На главный экран",`<p>${steps}</p><small>${hint}</small>
      <input aria-label="Адрес приложения" readonly value="${esc(location.origin+homePath)}">
      <button data-ui="copy-link">Скопировать адрес</button>`);
  }
  async setDefault(){
    this.sheet.close();
    try{
      if(this.cfg.standalone){
        const panels=await this.h.callWS({type:"get_panels"});
        if(!panels?.[this.cfg.dashboard])return this.note("Сначала создайте «Обзор дома» в разделе «Панели» Бойлерной.");
      }
      const {value}=await this.h.callWS({type:"frontend/get_user_data",key:"core"});
      await this.h.callWS({type:"frontend/set_user_data",key:"core",value:{...value,default_panel:this.cfg.dashboard}});
      this.isDefault=true;
      this.note("Обзор дома выбран главной панелью вашего профиля");
    }catch{this.note("Выберите «Обзор дома» в профиле HA в разделе «Панель по умолчанию».");}
  }
  async save() {
    this.saving = true;
    this.note("Сохраняем обзор…");
    this.render();
    try {
      const draft=this.draft;
      const layout = {...draft,widgets:draft.widgets.filter(widget=>widget.equipment || widget.entities.length)};
      await this.persist(layout);
      if(this.draft!==draft)return;
      this.saved = layout;
      this.queueWidgets?.();
      this.draft = null;
      this.note(this.personal?"Сохранено в вашем профиле":"Обзор сохранён.");
    } catch (error) {
      this.note(error.message || "Не удалось сохранить обзор.");
    } finally {
      this.saving = false;
      this.render();
    }
  }

  async onClick(event){
    const button=event.target.closest("button");
    if(!button){
      const tile=event.target.closest(".device");
      if(tile && !this.draft && !this.sheet.open && !event.target.closest("input,select"))
        this.inspect(tile.querySelector("[data-details]").dataset.details);
      return;
    }
    if(this.saving || this.sheet.classList.contains("leaving"))return;
    const {ui,room,details,entity,service,args}=button.dataset;
    if(button.dataset.factPage!=null){
      const strip=this.main.querySelector(".facts");
      return strip.scrollTo({left:strip.clientWidth*Number(button.dataset.factPage),behavior:this.ui.anim==="off"||matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
    }
    if(androidPlant && this.view==="plant" && androidPlant.handle(this,button))return;
    if(button.dataset.systemTab){
      this.systemTab=button.dataset.systemTab;
      this.main.scrollIntoView({block:"start"});
      return this.render();
    }
    if(ui==="ideas"){this.allIdeas=!this.allIdeas;return this.render();}
    if(ui==="category" && this.draft)return this.picker(false,button.dataset.category);
    if(ui==="catalog" && this.draft)return this.picker(false);
    if(ui==="printer-watch" && !this.draft && !this.offline)return watchPrinter(this,button.dataset.printer,entity);
    if(ui==="print-command" && !this.draft && !this.offline){
      const source=button.dataset.printer;
      if(!deviceLinks(this,source).includes(entity)||domainOf(entity)!=="button")return;
      if(button.dataset.op==="stop"){
        this.printSource=source;
        this.printStop=entity;
        return this.showSheet("print-confirm","Остановить печать?",`<p>${esc(this.nameOf(source))} · Продолжить это задание после остановки не получится.</p><button class="primary" data-ui="print-stop">Остановить печать</button>`);
      }
      return this.command(entity,"press",{});
    }
    if(ui==="print-stop" && this.modal==="print-confirm" && deviceLinks(this,this.printSource).includes(this.printStop)){
      this.sheet.close();
      return this.command(this.printStop,"press",{});
    }
    if(ui==="test-rules" && this.modal==="compose")return previewRules(this);
    if(ui==="toggle-rule"){
      const on=this.h.states[entity].state==="on";
      return this.showSheet("confirm",this.nameOf(entity),`<p>${on?"Приостановить будущие запуски? Текущие действия продолжатся.":"Включить автоматический запуск в Home Assistant?"}</p>
        <button class="primary" data-service="${on?"turn_off":"turn_on"}" data-entity="${esc(entity)}" data-args='${on?'{"stop_actions":false}':'{}'}'>${on?"Выключить":"Включить"}</button>`);
    }
    if(this.modal==="compose" && (ui==="add-rule" || ui==="remove-rule")){
      const m=this.composer;
      if(m.busy)return;
      if(ui==="add-rule")m.rules.push(newRule(this,ruleSources(this,"weather").length?"weather":"time"));
      else{
        if(m.rules.length===1 && m.otherwise.length && !confirm("Удалить последнее условие и действия «Иначе»?"))return;
        m.rules.splice(+button.closest("[data-rule]").dataset.rule,1);
        if(!m.rules.length)m.otherwise=[];
      }
      compose(this);
      this.sheet.querySelector(`[data-rule="${m.rules.length-1}"]`)?.scrollIntoView({block:"nearest"});
      return;
    }
    if(ui==="scene-filter"){this.sceneFilter=button.dataset.filter;return this.render();}
    if(ui==="scene-pin"){
      if(this.pins.has(entity))this.pins.delete(entity);else this.pins.add(entity);
      try{localStorage.setItem(this.pinKey,JSON.stringify([...this.pins]));}catch{this.note("Избранное доступно до перезапуска");}
      return this.render();
    }
    if(["new-script","idea"].includes(ui) && this.h.user?.is_admin)
      return startScenario(this,sceneIdeas[button.dataset.idea]);
    if(this.modal==="compose" && ["save-script","add-step","add-delay","drop-step","earlier","later","free-step"].includes(ui)){
      if(this.composer.busy)return;
      if(ui==="save-script")return saveScript(this,button);
      const branch=button.closest("[data-branch]").dataset.branch,steps=this.composer[branch];
      let i=+button.closest("[data-step]")?.dataset.step;
      if(ui==="add-step" || ui==="add-delay"){
        if(steps.length>=20)return;
        i=steps.push(ui==="add-step"?{id:""}:{id:"wait",value:60})-1;
      }
      if(ui==="free-step")steps[i]={id:""};
      if(ui==="drop-step")steps.splice(i,1);
      if(ui==="earlier"||ui==="later"){
        const [step]=steps.splice(i,1);
        i+=ui==="earlier"?-1:1;
        steps.splice(i,0,step);
      }
      return compose(this,Math.min(i,steps.length-1),branch);
    }
    if(ui==="house-size" && this.draft){
      this.remember();
      this.draft.heroSize=button.dataset.size;
      return this.render();
    }
    if((ui==="metrics" || ui==="facts-edit") && this.draft){this.remember();return metricSettings(this);}
    if(this.modal==="facts" && button.dataset.slot!=null){
      this.factSlot=+button.dataset.slot;
      this.showSheet("choose-fact","Выбор датчика",`<input type="search" data-fact-query placeholder="Поиск по названию или ID" aria-label="Поиск датчика">
        <div class="fact-results">${factResults(this,"")}</div>`);
      return;
    }
    if(this.modal==="choose-fact" && button.dataset.factId!=null){
      const item=((this.draft.facts??=[])[this.factSlot]??={});
      item.id=button.dataset.factId;
      return metricSettings(this);
    }
    if(ui==="save-look" && this.quickLook && this.draft){
      button.disabled=true;
      await this.save();
      if(!this.draft){this.quickLook=false;this.sheet.close();}
      else {button.disabled=false;this.sheet.querySelector("[role=status]").textContent=this.page.querySelector(".toast").textContent;}
      return;
    }
    if(ui==="apply-facts" && this.modal==="facts"){
      if(!this.quickFacts)return this.dismiss();
      this.draft.hero=true;
      button.disabled=true;
      await this.save();
      if(!this.draft){this.quickFacts=false;this.sheet.close();}
      else {button.disabled=false;this.sheet.querySelector("[role=status]").textContent=this.page.querySelector(".toast").textContent;}
      return;
    }
    if(!this.draft && button.dataset.quick){
      const id=button.dataset.quick;
      if(id===this.plants.vent?.links.mode && this.h.states[id]?.attributes.options?.length)
        return this.showEquipment("vent",false,"ventMode");
      return this.inspect(id);
    }
    if(!this.draft && button.dataset.section)return this.showEquipment(button.dataset.system,false,button.dataset.section);
    if(!this.draft && button.dataset.zones)return this.showEquipment("heat",false,"zones",button.dataset.zones);
    if(button.dataset.zone && this.modal==="equipment"){
      this.zoneChoice[this.zoneWidget]=button.dataset.zone;
      try{localStorage.setItem(this.zoneKey,JSON.stringify(this.zoneChoice));}catch{}
      this.sheet.close();
      return this.render();
    }
    if(!this.draft && button.dataset.water){
      const action=button.dataset.water,p=this.plants[this.currentPlant];
      if(!p || !waterAllowed(p,action,this)){
        this.sheet.close();
        return this.note("Состояние изменилось. Команда не отправлена.");
      }
      if(this.modal==="equipment"){
        const [title,message]=WATER_ACTIONS[action];
        this.confirmEntity=p.links[action];
        return this.showSheet("confirm",title,`<p>${PLANT_NAMES[p.key]} · ${message}</p>
          <button class="primary" data-water="${action}">Подтвердить</button><button data-ui="close">Отмена</button>`);
      }
      if(this.modal==="confirm" && p.links[action]===this.confirmEntity)return this.command(this.confirmEntity,"press",{});
    }
    if(button.dataset.plant && !this.draft)return this.showEquipment(button.dataset.plant);
    if(ui==="summary" && !this.draft)return this.showSummary();
    if(ui==="snow-cover" && this.garden){
      return this.showSheet("snow-cover","Снег во дворе",`<p>Как выглядит двор сейчас? Дальше снег будет меняться по погоде.</p>
        ${["Снега нет","Остались островки","Местами проталины","Глубокий снег"].map((label,i)=>
          `<button data-ui="set-snow" data-level="${i}">${label}</button>`).join("")}`);
    }
    if(ui==="set-snow" && this.garden){
      const depth=[0,.22,.78,1][Number(button.dataset.level)];
      if(depth==null)return;
      this.gardenReplay=null;
      Object.assign(this.garden,{depth,at:Date.now(),snowman:depth?this.garden.snowman:0});
      saveGarden(this.garden);
      this.sheet.close();
      this.render();
      return;
    }
    if(button.dataset.reading && !this.draft && ((!this.sheet.open || ["summary","equipment","device"].includes(this.modal))||this.view==="plant" || button.classList.contains("zone-graph"))){
      if(this.modal==="summary")this.fromSummary=true;
      if(this.modal==="device")this.parentDevice=this.inspectId;
      return this.inspect(button.dataset.reading);
    }
    if(details && !this.draft && (!this.sheet.open || this.modal==="equipment"))return this.inspect(details);
    if(button.dataset.page)return this.navigate(button.dataset.page);
    if(button.dataset.period){this.period=+button.dataset.period;this.inspect(this.inspectId,true);return this.loadHistory();}
    if(ui==="rooms"){this.sheet.close();return this.navigate("rooms");}

    if(nativeHome){
      if(ui==="subscribe")return this.subscriptionSheet();
      if(ui==="pair-home"){
        this.sheet.close();
        return location.assign(this.phoneSettingsPath("subscribe"));
      }
      if(["widgets","pin-widget","rear"].includes(ui)){
        if(ui==="widgets")this.showSheet("widgets","Виджеты","<p>Загружаем карточки для рабочего стола…</p>");
        try{
          if(ui==="widgets")await this.widgetGallery();
          else await this.widgetAction(ui,button.dataset.key);
        }catch{
          if(this.modal==="widgets")this.showSheet("widgets","Виджеты",'<p>Удерживайте свободное место на рабочем столе Android и выберите «Виджеты» → «Мой дом».</p><button data-ui="widgets">Повторить</button>');
        }
        return;
      }
      if(ui==="advanced")return this.extraSettings();
      if(ui==="support")return this.supportSheet();
      if(ui==="kind"){
        for(const el of this.sheet.querySelectorAll("[data-kind]"))el.setAttribute("aria-pressed",String(el===button));
        this.sheet.querySelector("textarea").placeholder=button.dataset.kind==="idea"?"Чего не хватает в вашем доме?":"Что вы хотите уточнить?";
        return;
      }
      if(ui==="ask" || ui==="refresh-requests")return this.getRequests(ui==="ask");
      if(ui==="promo-accept")return this.acceptPromo(button);
      if(ui==="discounts")return this.discountStatus(button);
      if(ui==="mail")return this.mailSheet();
      if(ui==="home-alert")return this.mailSheet("home",button);
      if(ui==="permissions")return (await window.domSession).mail("permissions");
      if(ui==="direct")return this.mailSheet(button.dataset.next||"enable");
    }
    if(ui==="display" && nativeHome && ["dark","light","auto"].includes(button.dataset.mode))
      return location.assign("./display?mode="+button.dataset.mode);
    if(nativeHome && ["app-version","family","server"].includes(ui))
      return location.assign(this.phoneSettingsPath({"app-version":"updates",server:"settings"}[ui]||ui));
    if(ui==="licenses" && nativeHome){
      const files=["BOILERNAYA-NOTICE.txt","THIRD-PARTY.txt","HAWS-LICENSE.md","INTER-LICENSE.txt","LICENSE.txt","NOTICE.txt","ZXING-LICENSE.txt"];
      this.showSheet("about","Мой дом",`<p>Бойлерная · Android ${esc(navigator.userAgent.split("BoilernayaAndroid/").pop())}</p>
        <small>Независимый клиент для Home Assistant. Интерфейс работает в Android System WebView.</small>
        <p>Подключение · ${esc(location.origin)}</p>
        <h3>Лицензии и авторские права</h3>
        ${["Бойлерная · PolyForm Noncommercial 1.0.0","Список библиотек","Home Assistant WebSocket","Шрифт Inter","Kotlin · Apache 2.0","Kotlin · авторы","ZXing Core 3.5.3 · Apache 2.0"].map((n,i)=>
          `<details><summary>${n}</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere" data-license="${i}"></pre></details>`).join("")}`);
      for(const field of this.sheet.querySelectorAll("[data-license]")){
        fetch(files[field.dataset.license]).then(r=>r.text()).then(t=>field.textContent=t)
          .catch(()=>field.textContent="Файл недоступен");
      }
      return;
    }
    if(ui==="logout" && nativeHome)return this.showSheet("logout","Выйти из аккаунта?",
      '<small>Чтобы снова открыть дом на этом телефоне, потребуется вход в Home Assistant.</small><button data-ui="confirm-logout" class="primary">Выйти</button>');
    if(ui==="logout" || ui==="confirm-logout")return this.h.logout();
    if(ui==="find")return this.picker(false);
    if(ui==="choose" && !this.draft)return this.inspect(entity);
    if(ui==="more")return this.search(this.limit+60);
    if(ui==="dismiss-install"){this.installDismissed=true;return this.render();}
    if(ui==="hydraulics")return this.hydraulicSheet();
    if(ui==="updates" || ui==="service")return this.componentPage(ui);
    if(ui==="install")return this.installApp();
    if(ui==="companion-settings"){
      if(!openCompanionSettings())button.textContent="Настройки → Мобильное приложение";
      return;
    }
    if(ui==="prepare-widget")return this.createWidgetAction(button);
    if(ui==="copy-link"){
      const field=button.parentElement.querySelector("input");
      field.select();
      let success=false;
      try{
        if(navigator.clipboard){await navigator.clipboard.writeText(field.value);success=true;}
        else success=document.execCommand("copy");
      }catch{}
      button.textContent=success?"Скопировано":"Удерживайте текст, чтобы скопировать";
      return;
    }
    if(ui==="confirm" || (service==="turn_on" && ["scene","script"].includes(domainOf(entity)) && this.modal!=="confirm"))
      return this.showSheet("confirm",this.nameOf(entity),`<p>${domainOf(entity)==="script"?"Выполнить действия сценария сейчас?":"Применить сохранённые состояния устройств?"}</p><button class="primary" data-service="turn_on" data-entity="${esc(entity)}">Запустить</button>`);
    if(ui==="map-check" && this.modal==="device" && !this.offline && !this.mapFrame?.busy){
      this.mapFrame=null;
      this.refresh();
      return;
    }
    if(ui==="map-size"){
      this.page.classList.toggle("map-large");
      button.setAttribute("aria-pressed",String(this.page.classList.contains("map-large")));
      button.textContent=this.page.classList.contains("map-large")?"Уменьшить":"Увеличить";
      return;
    }
    if(ui==="map-setup" || ui==="install-map")return mapSetup(this,ui==="install-map");
    if(ui==="copy-camera" && this.modal==="map-setup"){
      try{await navigator.clipboard.writeText(cameraYaml);button.textContent="Скопировано";}
      catch{
        const selection=this.shadowRoot.getSelection?.()||window.getSelection();
        selection.selectAllChildren(this.sheet.querySelector(".map-config"));
        button.textContent=document.execCommand("copy")?"Скопировано":"Выделите текст долгим нажатием";
      }
      return;
    }
    if(ui==="map-view"){
      this.routeOnly=button.dataset.layer==="route";
      this.inspect(this.inspectId,true);
      return;
    }
    if(button.dataset.move)return moveRobot(this,button.dataset.move,button.dataset.direction);
    if(service)return this.command(entity,service,JSON.parse(args||"{}"),button.hasAttribute("data-speed"));
    if(ui==="exit-sheet")return this.dismiss(true);
    if(ui==="close")return this.dismiss(this.modal==="li9");
    if(ui==="retry"){this.enrich();return this.render();}
    if(ui==="alerts")return this.showAlerts();
    if(ui==="menu" && this.personal){
      return this.showSheet("menu","Мой дом",`<div class="quick-menu">
        <button data-ui="rooms">${icon("rooms")} Комнаты</button>
        <button data-ui="find">${icon("search")} Найти устройство</button>
        <button data-ui="facts-edit">${icon("sensor")} Показатели дома</button>
        <button data-ui="appearance">${icon("tune")} Оформление</button>

        </div><small>Профиль · ${esc(this.h.user?.name||"Home Assistant")}</small>`);
    }
    if(ui==="menu"){
      const active=this.h.userData?.default_panel===this.cfg.dashboard || this.isDefault;
      return this.showSheet("menu","Обзор дома",`<button data-ui="default" ${active?"disabled":""}>${icon("home")}${active?"Главная панель профиля":"Сделать главной"}</button>
        <p class="small">Выбор сохраняется для вашего профиля Home Assistant.</p>
        ${this.h.user?.is_admin?'<button data-ui="edit">Настроить обзор</button>':""}`);
    }
    if(ui==="default")return this.setDefault();
    if(room!==undefined || ui==="favorites"){
      this.room=room??ALL;
      this.favorites=ui==="favorites";
    }
    if((ui==="edit"||ui==="appearance"||ui==="facts-edit") && this.canEdit){
      if((this.cfg.linked||this.cfg.standalone) && !this.houseReady){
        this.note("Подождите загрузки раскладки");return this.loadHouse();
      }
      this.quickLook=ui==="appearance" && this.view==="settings";
      if(!this.quickLook && (this.view!=="rooms" || this.room===ALL))this.view="home";
      this.sheet.close();
      this.favorites=false;
      this.editBase=JSON.stringify(this.saved || (!this.houseReady && this.cfg.layout) || null);
      this.draft=copy(this.getLayout());
      this.draft.equipmentSeen=[...new Set([...(this.draft.equipmentSeen||[]),...Object.keys(this.plants)])];
      this.undo=[];
      if(ui==="facts-edit"){this.quickFacts=true;this.view="home";this.room=ALL;return metricSettings(this);}
      if(ui==="appearance"){if(!this.quickLook)this.render();this.remember();return this.appearanceSheet();}
    }else if(this.draft && this.canEdit){
      const list=this.draft.widgets, w=this.selected;
      const idx=Number(button.closest("[data-idx]")?.dataset.idx);
      if(ui==="save")return this.save();
      if(ui==="cancel")this.draft=null;
      if(ui==="undo" && this.undo.length)this.draft=this.undo.pop();
      if(ui==="pack"){
        this.remember();
        const key=this.room===ALL?"grid":"roomGrid";
        if(this.visibleWidgets.length){
          const id=this.visibleWidgets[0].id;
          const layout=this.packedDrag({id,mode:"size"},this.placed.get(id));
          for(const item of this.visibleWidgets)(item[key]??={})[this.cols]=layout.get(item.id);
        }
      }
      if(ui==="look"){this.remember();return this.appearanceSheet();}
      if(button.dataset.skin){
        const select=this.sheet.querySelector("[data-home=theme]");
        select.value=button.dataset.skin;
        this.onInput({type:"change",target:select});
        return;
      }
      if(ui==="clear-photo"){
        delete this.draft.look.bg_image;
        this.draft.look.bg="aurora";
        this.appearance(this.draft);
        return this.appearanceSheet();
      }
      if(ui==="add" || ui==="pair")return this.picker(ui==="pair");

      if(ui==="widget"){
        this.remember();
        return this.widgetSheet(list.find(item=>item.id===button.closest("article").dataset.widget));
      }
      if(ui==="clone" || ui==="choose" && this.modal==="add"){
        this.remember();
        const item=ui==="clone"?copy(w):
          button.dataset.car && carCard()?carCard().widget(this,button.dataset.car):
          button.dataset.equipment?plantWidget(button.dataset.equipment):makeWidget(entity,this.roomOf(entity),this.h);
        if(ui==="choose" && entity){
          const kind=cardKind(this,entity);
          if(["printer","ac","humidifier"].includes(kind)){
            item.width="wide";item.height=kind==="printer"?4:3;item.mode="full";
            if(kind==="printer")item.graph=false;
          }
        }
        item.id="widget-"+Date.now().toString(36);
        delete item.grid;
        delete item.roomGrid;
        if(this.room!==ALL)item.room=this.room;
        list.push(item);
        this.render();
        return this.widgetSheet(item);
      }
      if(ui==="remove"){
        list.splice(list.indexOf(w),1);
        this.sheet.close();
      }
      if(["choose","raise","unpair"].includes(ui)){
        if(ui==="choose")w.entities.push({id:entity});
        if(ui==="raise")w.entities.splice(idx-1,0,w.entities.splice(idx,1)[0]);
        if(ui==="unpair")w.entities.splice(idx,1);
        this.position(w,{height:Math.min(10,Math.max(2,w.entities.length*2))});
        this.render();
        return this.widgetSheet(w);
      }
    }
    this.render();
  }
}
if(!customElements.get("dom-application"))customElements.define("dom-application",DomApplication);



