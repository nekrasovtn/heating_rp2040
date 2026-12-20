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
const SENSORS = new Set(["temperature","humidity","power","energy","pm25","carbon_dioxide"]);
const STATE = {
  on:"Включено",off:"Выключено",unavailable:"Недоступно",unknown:"Нет данных",
  home:"Дома",docked:"На базе",cleaning:"Убирает",returning:"Возвращается",paused:"На паузе",
  idle:"Ожидает",error:"Ошибка",playing:"Воспроизводит",open:"Открыто",closed:"Закрыто",
  locked:"Заперт",unlocked:"Открыт",heat:"Отопление",cool:"Охлаждение",auto:"Авто",
};
const ALL = "*";
const esc = value => String(value ?? "").replace(/[&<>"']/g, char =>
  ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char]);
const domainOf = id => id.split(".",1)[0];
const options = (values, current) => values.map(([value, name]) =>
  `<option value="${esc(value)}"${value === current ? " selected" : ""}>${esc(name)}</option>`).join("");
const AP = window.BoilernayaAppearance;
const MODES = [["compact","Минимум"],["normal","Расширенная"],["full","Полная"]];
const THEMES = [["boilernaya","Бойлерная"],["sand","Атлас"],["night","Спектр"]];
const clamp = (n,l,h) => Math.min(h,Math.max(l,Number(n)||0));
const copy = obj => JSON.parse(JSON.stringify(obj));
const fmt = n => Number(n).toLocaleString("ru",{maximumFractionDigits:1});
const available = s => s && s.state !== "unavailable" &&
  (s.state !== "unknown" || ["button","input_button","scene","script"].includes(domainOf(s.entity_id||"")));
const numeric = s => available(s) && s.state !== "" && Number.isFinite(Number(s.state));
const symbols = {
  edit:"M4 16 16 4q2-2 4 0t0 4L8 20l-5 1z M14 6l4 4",
  more:"M5 11a1 1 0 1 0 .1 0M12 11a1 1 0 1 0 .1 0M19 11a1 1 0 1 0 .1 0",
  add:"M12 5v14M5 12h14", minus:"M5 12h14", close:"M6 6l12 12M6 18 18 6",
  home:"M3 11l9-8 9 8v9h-6v-6H9v6H3z", back:"M19 12H5l6-6m-6 6 6 6",
  light:"M9 17c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9zM10 21h4",
  switch:"M8 3h8q5 0 5 5v8q0 5-5 5H8q-5 0-5-5V8q0-5 5-5zM9 10v3m6-3v3",
  power:"M12 3v9M7 6a8 8 0 1 0 10 0",
  vacuum:"M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M5 17h14M10 9h4",
  play:"M7 4v16l12-8z",pause:"M9 5v14m6-14v14",stop:"M6 6h12v12H6z",
  climate:"M9 13V5a3 3 0 0 1 6 0v8a5 5 0 1 1-6 0M12 10v7m6-11h3m-3 4h2",
  humidity:"M12 2C9 7 5 10 5 14a7 7 0 0 0 14 0c0-4-4-7-7-12zM9 15q0 2 2 2",
  fan:"M3 8h11a3 3 0 1 0-3-3M2 12h17a2.5 2.5 0 1 0-2-4M5 16h9a3 3 0 1 1-3 3",
  cover:"M3 4h18M5 4v14h14V4M5 9h14M5 14h14M12 18v3",
  media_player:"M4 14v-3a8 8 0 0 1 16 0v3M4 13h4v7H6q-2 0-2-2zm16 0h-4v7h2q2 0 2-2z",
  sun:"M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1",
  weather:"M5 12a6 6 0 0 1 11-5M4 18a3 3 0 1 1 1-6 5 5 0 0 1 10-1 4 4 0 1 1 2 7z",
  sensor:"M3 5v15h18M6 15l4-6 4 3 6-8",
  tune:"M4 7h6m4 0h6M4 17h10m4 0h2M10 5h4v4h-4zM14 15h4v4h-4z",
  drag:"M7 8h10M7 12h10M7 16h10",resize:"M5 19 19 5M12 19h7v-7",
  up:"M6 15l6-6 6 6",down:"M6 9l6 6 6-6",
  heart:"M12 20 4 12Q0 6 6 4q3-1 6 3 3-4 6-3 6 2 2 8z",
  scene:"M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z",
};
function icon(key) {
  return symbols[key] ? `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${symbols[key]}"/></svg>` :
    `<ha-icon icon="mdi:${DOMAIN[key]?.[1] || "devices"}"></ha-icon>`;
}
const btn = (ui,key,label,extra="") => `<button data-ui="${ui}" aria-label="${esc(label)}" title="${esc(label)}" ${extra}>${icon(key)}</button>`;
const landscape = `<svg class="land" viewBox="0 0 450 175" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
  <circle cx="305" cy="68" r="44" fill="var(--warn)" opacity=".8"/>
  <path fill="var(--cold)" opacity=".28" d="M0 156 Q35 119 105 122T209 93Q238 69 295 88T395 74T460 49V180H0Z"/>
  <path fill="var(--cold)" opacity=".44" d="M0 161Q75 130 134 134T240 119Q282 90 322 107T401 108L450 82V180H0Z"/>
  <path fill="var(--ink)" opacity=".22" d="M0 173Q150 139 216 149T350 128T450 114V180H0Z"/>
  <g stroke="var(--ink)" stroke-width="1.7" stroke-linejoin="round">
    <path d="M242 145v-30l30-25h64l25 24v31Z" fill="var(--solid)"/>
    <path d="M273 90h65l26 26h-66Z" fill="var(--cold)"/><path d="M298 116v29M238 117l35-29 28 28" fill="none"/>
    <path d="M258 145v-21h13v21m40-20h35v14h-35zM328 125v14" fill="var(--warn)"/>
    <path fill="var(--ok)" d="M202 151l13-43 13 43zM180 154l10-31 10 31zM376 143l15-63 15 63zM403 143l12-47 12 47z"/>
  </g><path fill="var(--ok)" d="M0 175Q115 143 257 145T450 128V175Z" opacity=".8"/>
  <path d="M260 146q-62 11-26 16t15 16h34q10-8-28-15t17-17Z" fill="var(--solid)" opacity=".7"/>
</svg>`;
// An inline illustration keeps the dashboard usable offline, including on first paint.
const robot = `<svg class="robot" viewBox="0 0 125 120" aria-hidden="true">
  <g fill="none" stroke="var(--ok)" stroke-width="1.3">
    <circle cx="60" cy="60" r="58" opacity=".18"/><circle cx="60" cy="60" r="51" opacity=".42"/>
    <path d="M92 88l17 15m-4-19-7 12-10 10M29 91l-13 12m0-16 7 11 8 6" stroke-width="3"/>
  </g>
  <circle cx="60" cy="63" r="43" fill="#121921" opacity=".3"/>
  <circle cx="60" cy="60" r="43" fill="var(--solid)" stroke="var(--muted)" stroke-width="1.6"/>
  <circle cx="60" cy="60" r="39" fill="var(--ink)" opacity=".09"/>
  <path d="M24 70h72M28 34q32-27 64 0" fill="none" stroke="var(--muted)" stroke-width="1.5"/>
  <circle cx="60" cy="46" r="14" fill="var(--solid)" stroke="var(--muted)" stroke-width="1.4"/>
  <circle cx="60" cy="46" r="10" fill="var(--chip)" stroke="var(--ok)" stroke-width="1.2"/>
  <rect x="51" y="78" rx="3" width="18" height="6" fill="var(--ok)"/>
</svg>`;
const STYLE = `
:host{display:block;font:500 14px/1.35 system-ui,sans-serif}
*{box-sizing:border-box}
.page{--radius:23px;--gap:13px;--row:81px;--glass:var(--card);color:var(--ink);background:var(--bgimg);min-height:calc(100dvh - 56px);padding:22px clamp(12px,3vw,40px) 96px;font-variant-numeric:tabular-nums}
[data-theme=sand]{--radius:5px;--gap:16px;--glass:color-mix(in srgb,var(--card),#ffe6b4 12%);font-family:Georgia,serif}
[data-theme=sand] article{border-color:var(--ink);box-shadow:3px 3px 0 var(--ink)}
[data-theme=sand] .name,[data-theme=sand] .value{font-family:Georgia,serif}
[data-theme=sand] .glyph{background:none;border:1px solid currentColor}
[data-theme=night]{--radius:13px;--ink:#eefffa;--muted:#a6bbbb;--accent:#59f6cf;--ok:#60e9ad;--heat:#ffae65;--cold:#68bafa;--solid:#11262d;--line:#7ceae632;--chip:#72e8d810;--bg:#061519;--g1:#0b3640;--g2:#251d46;--g3:#0e3042;--glass:color-mix(in srgb,var(--solid) var(--alpha,82%),transparent)}
[data-theme=night] article{box-shadow:inset 0 2px var(--accent),0 8px 26px #0002}
[data-theme=night] .value,[data-theme=night] .sub{font-family:ui-monospace,monospace}
[data-theme=night] .glyph{border-radius:8px;box-shadow:0 0 18px color-mix(in srgb,var(--tone) 17%,transparent)}
[data-theme=night] .land{filter:hue-rotate(26deg) saturate(1.7)}
.inner{max-width:1280px;margin:auto;container-type:inline-size}
h1,h2,h3,p{margin:0}h1{font-size:clamp(23px,3vw,32px);letter-spacing:-.04em;font-weight:650}h2{font-size:20px;letter-spacing:-.025em}
button,input,select{font:inherit;color:inherit;min-width:0}button,select{cursor:pointer}
button{border:none;background:var(--chip);padding:0 12px;min-height:40px;border-radius:calc(var(--radius)*.65);display:inline-flex;align-items:center;justify-content:center;gap:6px;flex-shrink:0}
button:hover{background:color-mix(in srgb,var(--accent) 16%,var(--chip))}button:focus-visible{outline:2px solid var(--accent)}
button:disabled{opacity:.55;cursor:default}
button:has(>.icon:only-child){min-width:40px;padding:0 8px}
.icon,ha-icon{width:21px;height:21px;flex:none;--mdc-icon-size:21px}.icon{stroke:currentColor;fill:none;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round}
.row,header,nav,.tools,.actions,.top,.facts{display:flex;align-items:center;gap:8px}
header,.spread,.top{justify-content:space-between}
header{margin-bottom:17px}
.small,small,.sub,label{font:500 13px/1.4 system-ui,sans-serif;color:var(--muted)}
.hero,article,.tools{background:var(--glass);border-radius:var(--radius);border:1px solid var(--line);backdrop-filter:blur(var(--blur));box-shadow:0 4px 16px #13253b04}
.hero{isolation:isolate;position:relative;overflow:hidden;padding:18px 22px;display:flex;align-items:center;gap:clamp(16px,5vw,68px);min-height:142px}
.land{position:absolute;height:100%;right:0;bottom:0;z-index:-1;mask-image:linear-gradient(to right,transparent,#000 38%)}
.hero .value{font-size:clamp(28px,4vw,46px);margin:3px 0}
.hero button,.name,.facts button{padding:0;background:none;text-align:left;display:block;min-height:0}
.facts{flex-wrap:wrap;gap:18px}.facts b{display:block;font-size:23px;font-weight:600;letter-spacing:-.04em}
nav{overflow-x:auto;padding:17px 0;scrollbar-width:none;gap:6px}
nav button{white-space:nowrap;min-height:38px;border-radius:var(--radius);background:transparent}
nav button[aria-pressed=true],.primary{background:var(--ink);color:var(--solid)}
.primary:hover,nav button[aria-pressed=true]:hover{background:color-mix(in srgb,var(--ink) 85%,var(--accent))}
.grid{display:grid;grid-template-columns:repeat(var(--cols),minmax(0,1fr));grid-auto-rows:var(--row);gap:var(--gap);position:relative}
article{min-width:0;position:relative;container-type:inline-size;overflow:hidden;--tone:var(--accent)}
.body{height:100%;padding:14px;overflow:auto;scrollbar-width:thin;display:flex;flex-direction:column;gap:12px}
.device{display:flex;flex-direction:column;gap:7px;flex:1}
.device+.device{border-top:1px solid var(--line);padding-top:10px}
.glyph{background:color-mix(in srgb,var(--tone) 16%,transparent);color:color-mix(in srgb,var(--tone) 84%,var(--ink));display:grid;place-items:center;width:39px;height:39px;border-radius:50%;flex:none}
.name{font-weight:620;font-size:15px;line-height:1.25;letter-spacing:-.018em;overflow-wrap:anywhere;width:100%}
.name small{display:block;font-size:12px;margin-bottom:3px;text-overflow:ellipsis;overflow:hidden;white-space:nowrap}
.value{font-size:30px;font-weight:560;letter-spacing:-.05em;line-height:1.2}
.value small{font-size:.58em;margin-left:4px;letter-spacing:0}
.sub{overflow-wrap:anywhere}
.toggle{border-radius:25px;padding:4px;width:46px;min-height:28px;background:color-mix(in srgb,var(--muted) 32%,transparent);justify-content:flex-start}
.toggle:before{content:"";width:20px;height:20px;border-radius:50%;background:var(--solid);box-shadow:0 1px 5px #0002}
.toggle[aria-pressed=true]{background:var(--tone);justify-content:flex-end}
.actions{margin-top:auto;flex-wrap:wrap;gap:6px}.actions button{flex:1;font-size:13px;min-height:36px}
.actions .start{background:color-mix(in srgb,var(--tone) 22%,transparent)}
.actions button:has(>.icon){min-width:34px;padding:0 6px}
.actions .icon{width:18px;height:18px}
input[type=range]{accent-color:var(--tone,var(--accent));width:100%;margin:0;min-height:24px}
input[data-service][type=range]{appearance:none;cursor:pointer;background:linear-gradient(to right,var(--tone) var(--progress),color-mix(in srgb,var(--muted) 24%,transparent) 0) center / 100% 7px no-repeat}
input[data-service]::-webkit-slider-thumb{appearance:none;width:17px;height:17px;border-radius:50%;background:var(--solid);border:3px solid var(--tone);box-shadow:0 1px 5px #0002}
input[data-service]::-moz-range-thumb{width:12px;height:12px;border-radius:50%;background:var(--solid);border:3px solid var(--tone)}
select,input:not([type=range],[type=checkbox]){background:var(--solid);padding:9px 10px;border:1px solid var(--line);border-radius:10px;width:100%;min-height:40px}
.camera{padding:0;overflow:hidden}.camera img{width:100%;height:100px;object-fit:cover}.charts{margin-top:auto}.chart{display:block;width:100%;height:62px;overflow:visible}
.ring{display:grid;place-items:center;width:56px;height:56px;border-radius:50%;background:conic-gradient(var(--tone) var(--pct),var(--chip) 0)}
.ring b{display:grid;place-items:center;width:46px;height:46px;border-radius:50%;background:var(--solid);font-size:13px}
.compact .top,.multi .top{justify-content:start}.compact .glyph,.multi .glyph{height:34px;width:34px}
.compact .name,.multi .name{flex:1;min-width:0}
.compact .device{justify-content:center}.compact .actions{margin:0}
.tools{flex-wrap:wrap;padding:9px;margin-bottom:15px;position:sticky;top:5px;z-index:5;background:var(--solid)}
.tools button{flex:1}
.grip{position:absolute;inset:0;display:flex;align-items:start;gap:4px;padding:5px;justify-content:space-between;background:linear-gradient(#0002,transparent 55%)}
.grip button{background:var(--solid);box-shadow:0 1px 6px #0002}
[data-handle]{touch-action:none;cursor:grab}.size{position:absolute;right:5px;bottom:5px;cursor:nwse-resize}
.target{outline:2px dashed var(--accent);z-index:2;opacity:.72}
dialog{background:var(--solid);color:var(--ink);padding:18px;border:1px solid var(--line);border-radius:22px;width:min(460px,96vw);max-height:88dvh;overscroll-behavior:contain}
dialog::backdrop{background:#07122666;backdrop-filter:blur(4px)}
dialog section,dialog label,.form{display:grid;gap:7px;min-width:0}
dialog section{gap:14px}.form{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
dialog button{min-height:40px}
.preview article{min-height:140px;background:var(--glass)}.preview article.compact{min-height:72px}
.preview{background:var(--bgimg);padding:10px;border-radius:16px;container-type:inline-size}
.results{max-height:32dvh;overflow:auto;display:grid;gap:5px}
.results button{justify-content:start;text-align:left;overflow-wrap:anywhere}
.results small{display:block}
.toast{position:fixed;bottom:22px;left:50%;transform:translateX(-50%);z-index:10;max-width:90vw;background:var(--ink);color:var(--solid);border-radius:16px;padding:12px 16px}
.toast:empty{display:none}
@container(max-width:740px){.hero{min-height:120px;padding:15px}.land{right:-22px;height:84%}.facts{gap:12px}.facts b{font-size:19px}}
@container(max-width:530px){.hero{flex-direction:column;align-items:start;gap:11px}.facts{gap:16px}.land{height:auto;width:72%;right:-4%;bottom:0;mask-image:linear-gradient(to right,transparent 4%,#000 55%)}.hero:has(.facts) .land{bottom:auto;top:3px;width:62%;right:-2%}.facts b{font-size:17px}.body{padding:11px}nav{padding:12px 0}.tools button{font-size:13px;padding:0 8px}}
@container(max-width:190px){.name{font-size:14px}.device{gap:5px}.actions span{display:none}.value{font-size:26px}.actions button{padding:0 4px}}
@media(max-width:600px){.page{--gap:10px;padding-top:14px}dialog{margin:auto auto 0;width:100%;max-width:100%;border-radius:22px 22px 0 0;padding-bottom:calc(22px + env(safe-area-inset-bottom))}}
.glyph{padding:0!important;min-width:36px!important;min-height:36px;height:36px;width:36px}
.device[data-type=vacuum] .actions button:has(span){flex-grow:2.4;white-space:nowrap}
.device[data-type=vacuum] .actions button:not(:has(span)){flex-grow:1}
.device[data-type=vacuum] .actions{margin-top:auto}
.full:not(.multi) .device[data-type=vacuum]{background:radial-gradient(ellipse at 70% 22%,color-mix(in srgb,var(--ok) 13%,transparent),transparent 40%)}
.full:not(.multi) .device[data-type=vacuum] .top{position:relative}
.robot{position:absolute;width:110px;right:1px;top:0;pointer-events:none}
.full:not(.multi) .device[data-type=vacuum] .ring{height:40px;width:40px;margin-left:10px}
.full:not(.multi) .device[data-type=vacuum] .ring b{width:34px;height:34px;font-size:11px}
.full:not(.multi) .device[data-type=vacuum] .top{justify-content:start}
.full:not(.multi) .device[data-type=vacuum] .name{max-width:62%}
@container(max-width:270px){.robot{display:none}.full:not(.multi) .device[data-type=vacuum] .name{max-width:100%}}
@container(min-width:271px){.compact:not(.multi) .device[data-type=vacuum]{flex-direction:row;align-items:center}.compact:not(.multi) .device[data-type=vacuum] .actions{margin:0}.compact:not(.multi) .device[data-type=vacuum] .top{flex:1}}
.full .device[data-type=sensor] .value{font-size:38px}
.device[data-type=sensor] .name small{display:inline;margin-right:8px}
.device[data-type=sensor] .name small:after{content:"  /"}
.device[data-type=sensor] .charts{margin-bottom:3px}
[data-theme=sand] .hero{border:1px solid var(--ink);background:color-mix(in srgb,var(--card),#edba83 34%)}
[data-theme=sand] .glyph{border-radius:0}
[data-theme=sand] .value{font-style:italic}
[data-theme=sand] nav button{border-bottom:2px solid currentColor;border-radius:0}
[data-theme=night] .hero{background:linear-gradient(112deg,#12353c,#101f2a);border-color:#59f6cf55}
[data-theme=night] .hero .value,[data-theme=night] .facts b{color:var(--accent)}
[data-theme=night] .grid{background:radial-gradient(#60e9ad35 .8px,transparent 1px) 0 0/9px 9px}
[data-theme=night] nav button[aria-pressed=true]{background:var(--accent);color:var(--solid)}
[data-theme=night] .name small{letter-spacing:.08em;text-transform:uppercase;font-size:10px}
@container(max-width:355px){.hero .facts{gap:10px}.hero:has(.facts) .land{width:53%;top:16px}.actions{gap:3px}.actions button:has(>.icon){padding:0 3px}}
@container(max-width:155px){.body{padding:9px}.name{font-size:13px}.device{gap:4px}.actions button:has(>.icon){min-width:28px}.sub{font-size:12px}.glyph{height:33px;width:33px}}
@media(prefers-reduced-motion:no-preference){button{transition:background .16s}dialog[open]{animation:enter .18s ease-out}@keyframes enter{from{transform:translateY(12px);opacity:.5}}}
`;

function registry(source,key) {
  return Array.isArray(source) ? Object.fromEntries(source.filter(Boolean).map(item=>[item[key],item])) : source || {};
}
function dimensions(w,cols) {
  const pos = w.grid?.[cols] || {};
  const width = pos.width ?? (w.width==="wide" ? 2 : 1);
  const height = pos.height ?? w.height ?? Math.max(w.entities.length*2,w.mode==="full"?3:2);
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
function plot(points,hours,style,uid) {
  const now=Date.now(), start=now-hours*3600000;
  let min=Infinity,max=-Infinity;
  for (const [,v] of points) { min=Math.min(min,v); max=Math.max(max,v); }
  const parts=[];
  for(const [t,v] of points) {
    const x=clamp(300*(t-start)/(now-start),0,300).toFixed(1),y=(max===min?30:54-48*(v-min)/(max-min)).toFixed(1);
    parts.push(parts.length ? style==="step"?`H${x}V${y}`:`L${x} ${y}` : `M${x} ${y}`);
  }
  const path=parts.join("");
  return `<div class="charts"><svg class="chart" viewBox="0 0 300 60" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="${uid}" x2="0" y2="1"><stop stop-color="var(--tone)" stop-opacity=".36"/><stop offset="1" stop-color="var(--tone)" stop-opacity=".02"/></linearGradient></defs>
    <path d="${path}V60H${clamp(300*(points[0][0]-start)/(now-start),0,300)}Z" fill="url(#${uid})"/>
    <path d="${path}" stroke="var(--tone)" stroke-linejoin="round" fill="none" stroke-width="2.1" vector-effect="non-scaling-stroke"/></svg>
    <div class="row spread small"><span>${hours} ч</span><span>${fmt(min)} — ${fmt(max)}</span></div></div>`;
}
class BoilernayaHome extends HTMLElement {
  constructor(){
    super();
    this.attachShadow({mode:"open"});
    this.shadowRoot.innerHTML=`<style>${STYLE}</style><div class="palette"><div class="page"><div class="inner"></div><dialog></dialog><div class="toast" role="status"></div></div></div>`;
    this.page=this.shadowRoot.querySelector(".page");
    this.main=this.page.querySelector(".inner");
    this.sheet=this.page.querySelector("dialog");
    this.room=ALL;
    this.cols=2;
    this.pending=new Set();
    this.historyCache=new Map();
    this.fallback={};
    this.shared={};
    this.resizeObserver=new ResizeObserver(([entry])=>{
      const width=entry.contentRect.width;
      const cols=width>=1050?6:width>=710?4:width>=525?3:2;
      if(width && this.cols!==cols){this.cols=cols;this.render();}
    });
    this.page.addEventListener("click",e=>this.onClick(e));
    this.page.addEventListener("input",e=>this.onInput(e));
    this.page.addEventListener("change",e=>this.onInput(e));
    this.page.addEventListener("pointerdown",e=>this.beginDrag(e));
    this.page.addEventListener("pointermove",e=>this.dragMove(e));
    for(const ev of ["pointerup","pointercancel","lostpointercapture"])
      this.page.addEventListener(ev,e=>this.endDrag(e));
    this.sheet.addEventListener("close",()=>{this.modal=null;this.sheet.replaceChildren();this.render();});
  }

  getCardSize(){return 12;}
  setConfig(config){
    if(JSON.stringify(this.cfg?.layout)!==JSON.stringify(config.layout))this.saved=null;
    this.cfg=config;
    this.defaults=null;
    this.render();
  }
  connectedCallback(){
    this.resizeObserver.observe(this.main);
    this.render();
    clearInterval(this.timer);
    this.timer=setInterval(()=>{if(!document.hidden)this.refresh();},60000);
  }
  disconnectedCallback(){
    this.resizeObserver.disconnect();
    clearInterval(this.timer);
    clearTimeout(this.toastTimer);
    cancelAnimationFrame(this.frame);
    this.frame=0;
  }
  set hass(h){
    const prev=this.h;
    this.h=h;
    if(!h?.states)return;
    const registryChanged=!prev || ["entities","areas","devices"].some(k=>h[k]!==prev[k]);
    if(registryChanged || !this.defaults?.widgets.length)this.defaults=null;
    if(!prev?.states){
      this.render();
      this.enrich();
    }else if(registryChanged || h.user!==prev.user || h.themes!==prev.themes || h.userData!==prev.userData ||
      !this.watched?.length || this.watched.some(id=>h.states[id]!==prev.states[id]))this.refresh();
  }
  refresh(){
    if(!this.isConnected || this.frame || this.draft || this.drag)return;
    this.frame=requestAnimationFrame(()=>{
      this.frame=0;
      if(!this.draft && !this.drag && !this.main.querySelector("input:active,select:focus"))this.render();
    });
  }
  // Registries and the add-on are optional. A failed or delayed call never blocks first paint.
  enrich(){
    const read=async(key,type)=>{
      try{
        const data=await this.h.callWS({type});
        if(key==="ui")this.shared=data?.ui||{};
        else if(key==="entities" && Array.isArray(data?.entities)){
          this.fallback.entities=Object.fromEntries(data.entities.map(e=>[e.ei,{area_id:e.ai,device_id:e.di,hidden:e.hb,entity_category:e.ec}]));
        }else this.fallback[key]=data;
        this.defaults=null;
        this.refresh();
      }catch(err){console.debug("Обзор дома",type,err);}
    };
    for(const [key,type] of Object.entries({areas:"area_registry/list",devices:"device_registry/list",entities:"entity_registry/list_for_display"}))
      if(!this.h[key])void read(key,"config/"+type);
    void read("ui","boilernaya/ui");
  }
  roomOf(id){
    const e=this.entities[id];
    return e?.area_id || this.devices[e?.device_id]?.area_id || "";
  }
  roomName(id){return this.areas[id]?.name || id || "Без комнаты";}
  nameOf(id){return String(this.h.states[id]?.attributes?.friendly_name || id);}
  getLayout(){
    if(this.draft || this.saved || this.cfg.layout?.widgets)return this.draft || this.saved || this.cfg.layout;
    if(this.defaults)return this.defaults;
    const states=this.h.states, groups=new Map(), system=(this.cfg.systems||[]).filter(id=>states[id]);
    const priority=["light","switch","vacuum","climate","fan","humidifier","media_player","cover","sensor","weather","scene","input_boolean","binary_sensor","air_purifier","lock","camera","water_heater"];
    for(const [id,s] of Object.entries(states)){
      const reg=this.entities[id], type=domainOf(id);
      if(!priority.includes(type) || reg?.hidden || reg?.hidden_by || reg?.entity_category || system.includes(id))continue;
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
    const ui={theme:"auto",bg:"mist",accent:"theme",palette:"theme",...this.shared,...(skin==="sand"?{theme:"warm",bg:"hills",accent:"terracotta",blur:0}:skin==="night"?{theme:"graphite",bg:"aurora",accent:"ocean"}:{}),...layout.look};
    const {css,theme}=AP.themeVars(ui,this.h.themes?.darkMode);
    this.page.dataset.theme=skin;
    this.page.parentElement.style.cssText=css;
    this.page.style.colorScheme=theme.dark?"dark":"light";
    this.page.style.removeProperty("--alpha");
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
  draw(){
    this.areas=registry(this.h.areas||this.fallback.areas,"area_id");
    this.entities=registry(this.h.entities||this.fallback.entities,"entity_id");
    this.devices=registry(this.h.devices||this.fallback.devices,"id");
    const l=this.getLayout(), widgets=l.widgets, edit=!!this.draft;
    this.appearance(l);
    const rooms=[...new Set(widgets.map(w=>w.room||""))];
    if(edit || !rooms.includes(this.room))this.room=ALL;
    const filter=this.room!==ALL || this.favorites;
    const list=widgets.filter(w=>(this.room===ALL || w.room===this.room) && (!this.favorites || w.favorite));
    this.watched=[...new Set(widgets.flatMap(w=>w.entities.map(e=>e.id)))];
    this.placed=arrange(filter?list.map(w=>{
      const {width,height}=dimensions(w,this.cols);
      return {...w,grid:{[this.cols]:{width,height}}};
    }):list,this.cols);
    this.requests=new Map();
    this.uid=0;
    const navScroll=this.main.querySelector("nav")?.scrollLeft||0;
    const title=l.title||"Мой дом";
    const roomTab=(id,label)=>`<button data-room="${esc(id)}" aria-pressed="${this.room===id && !this.favorites}">${esc(label)}</button>`;
    const markup=`<header><div><h1>${esc(title)}</h1><p class="small">${new Date().toLocaleDateString("ru",{weekday:"long",day:"numeric",month:"long"})}</p></div>
      <div class="row">${edit?`<button data-ui="cancel">Отмена</button><button class="primary" data-ui="save" ${this.saving?"disabled":""}>Сохранить</button>`:
        (this.h.user?.is_admin?btn("edit","edit","Настроить обзор"):"")+btn("menu","more","Меню обзора")}</div></header>
      ${edit?`<div class="tools"><button data-ui="add">${icon("add")} Карточка</button><button data-ui="look">${icon("tune")} Вид</button>
        ${btn("pack","resize","Убрать пробелы в сетке")}${btn("undo","back","Отменить действие",this.undo.length?"":"disabled")}</div>`:
        `${l.hero===false?"":this.hero()}<nav>${roomTab(ALL,"Весь дом")}${widgets.some(w=>w.favorite)?`<button data-ui="favorites" aria-label="Избранное" aria-pressed="${!!this.favorites}">${icon("heart")}</button>`:""}${rooms.map(r=>roomTab(r,this.roomName(r))).join("")}</nav>`}
      <div class="grid" style="--cols:${this.cols}">${list.map(w=>this.tile(w)).join("")}</div>
      ${list.length?"":'<p>Здесь пока нет карточек. Добавьте устройства в редакторе обзора.</p>'}`;
    if(markup!==this.lastMarkup){
      this.main.innerHTML=markup;
      this.lastMarkup=markup;
    }
    const nav=this.main.querySelector("nav");
    if(nav)nav.scrollLeft=navScroll;
    void this.loadHistory();
  }

  battery(id){
    const device=this.entities[id]?.device_id;
    if(!device)return null;
    const sensor=Object.keys(this.entities).find(e=>this.entities[e]?.device_id===device &&
      this.h.states[e]?.attributes?.device_class==="battery" && numSensor(e,this.h));
    if(!sensor)return null;
    this.watched.push(sensor);
    return this.h.states[sensor].state;
  }
  hero(){
    const states=this.h.states;
    const weather=this.watched.find(id=>domainOf(id)==="weather" && available(states[id]));
    const wa=states[weather]?.attributes;
    const temp=this.watched.find(id=>numeric(states[id]) && /дом.*темпер|темпер.*дом/i.test(this.nameOf(id))) ||
      this.watched.find(id=>numeric(states[id]) && states[id].attributes.device_class==="temperature");
    const lights=this.watched.filter(id=>domainOf(id)==="light");
    const humidity=this.watched.find(id=>states[id]?.attributes.device_class==="humidity" && numeric(states[id]));
    const windows=this.watched.filter(id=>["door","window","opening"].includes(states[id]?.attributes.device_class));
    const metric=(id,title,value)=>`<button data-details="${esc(id)}"><small>${esc(title)}</small><b>${esc(value)}</b></button>`;
    const count=ids=>ids.filter(id=>states[id]?.state==="on").length;
    const facts=[
      temp && wa?.temperature!=null?metric(temp,this.roomOf(temp)?this.roomName(this.roomOf(temp)):this.nameOf(temp),fmt(states[temp].state)+"°"):"",
      humidity?metric(humidity,"Влажность",fmt(states[humidity].state)+"%"):"",
      lights.length?metric(lights.find(id=>states[id]?.state==="on")||lights[0],"Свет",count(lights)+" / "+lights.length):"",
      windows.length?metric(windows.find(id=>states[id]?.state==="on")||windows[0],"Открыто",count(windows)):""
    ].filter(Boolean).slice(0,3).join("");
    const primary=wa?.temperature!=null?weather:temp;
    if(!primary && !facts)return "";
    return `<section class="hero">${landscape}${primary?`<button data-details="${esc(primary)}">
      <small>${esc(primary===weather?"На улице":this.nameOf(temp))}</small><div class="value">${fmt(primary===weather?wa.temperature:states[temp].state)}°</div>
      ${primary===weather?`<span class="small">${esc(this.status(states[weather]))}</span>`:""}</button>`:""}${facts?`<div class="facts">${facts}</div>`:""}</section>`;
  }
  status(s){
    if(!s)return "Недоступно";
    if(numeric(s))return [fmt(s.state),s.attributes.unit_of_measurement].filter(Boolean).join(" ");
    try{if(this.h.formatEntityState)return this.h.formatEntityState(s);}catch{}
    return STATE[s.state]||s.state;
  }
  tile(w,preview=false){
    const multi=w.entities.length>1, mode=w.mode||"normal";
    const style=preview?"":gridStyle(this.placed.get(w.id));
    const handles=this.draft && !preview?`<div class="grip">
      ${btn("drag","drag","Переместить",'data-handle="move"')}
      ${btn("widget","edit","Изменить карточку")}
      ${btn("size","resize","Изменить размер",'class="size" data-handle="size"')}</div>`:"";
    return `<article class="${esc(mode)} ${multi?"multi":""}" data-widget="${esc(w.id)}" style="${style}">
      <div class="body" ${this.draft?"inert":""}>${multi && w.title?`<h3>${esc(w.title)}</h3>`:""}
      ${w.entities.map(e=>this.device(w,e,multi,preview)).join("")}</div>${handles}</article>`;
  }
  device(w,e,multi,preview){
    const id=e.id,s=this.h.states[id],a=s?.attributes||{},type=domainOf(id),value=s?.state;
    const label=(!multi && w.title)||e.label||this.nameOf(id);
    const full=w.mode==="full", compact=w.mode==="compact", on=value==="on", room=this.roomName(w.room);
    const direct=available(s) && e.action!=="info" && !this.draft && !this.pending.has(id);
    const data=`data-entity="${esc(id)}" ${direct?"":"disabled"}`;
    const has=bit=>!!(Number(a.supported_features)&bit);
    const kind=({temperature:"climate",humidity:"humidity"})[a.device_class] ||
      ({humidifier:"humidity",air_purifier:"fan",input_boolean:"switch",script:"scene"})[type] || type;
    const tone=(type==="sensor"?(kind==="climate"?"ch-heat":"ch-cold"):null)||({light:on?"warn":"muted",switch:on?"ok":"muted",climate:"heat",fan:"cold",humidity:"cold",vacuum:"ok",media_player:"accent"})[kind]||"accent";
    const actions=[];
    const action=(service,key,title,attrs={})=>actions.push(`<button data-service="${service}" data-args="${esc(JSON.stringify(attrs))}" ${data}
      aria-label="${esc(label+" · "+title)}" title="${esc(title)}" class="${actions.length?"":"start"}">${icon(key)}${!compact && ["start","return_to_base","press","turn_on"].includes(service)?`<span>${esc(title)}</span>`:""}</button>`);
    const slider=(svc,field,title,n,min=0,max=100,step=1)=>`<input type="range" aria-label="${esc(title)}" data-service="${svc}" data-field="${field}" ${data} style="--progress:${clamp((n-min)*100/(max-min),0,100)}%" min="${Number(min)}" max="${Number(max)}" step="${Number(step)}" value="${Number(n)}">`;
    const select=(svc,field,title,values,current)=>`<select aria-label="${esc(title)}" data-service="${svc}" data-field="${field}" ${data}>${options(values.map(v=>[v,STATE[v]||v]),current)}</select>`;
    const reading=(n,unit)=>`<div class="value">${fmt(n)}<small>${esc(unit)}</small></div>`;
    let control="",extra="",top="",status=this.status(s),display="";
    const details=`data-details="${esc(id)}"`;
    if(numeric(s) && type==="sensor" && !compact && !multi){
      display=reading(value,a.unit_of_measurement);
      status="";
    }
    if(available(s)){
      if(type==="weather" && a.temperature!=null && !compact){
        display=reading(a.temperature,a.temperature_unit||"°");
        if(full && a.humidity!=null)extra=`<small>Влажность ${esc(a.humidity)}%</small>`;
      }
      if(e.action!=="info"){
        if(TOGGLE.has(type))top=`<button class="toggle" aria-label="${esc(label)}" aria-pressed="${on}" data-service="toggle" ${data}></button>`;
        if(!compact && type==="light" && (a.brightness!=null || a.supported_color_modes?.some(m=>!["onoff","unknown"].includes(m)))){
          const pct=Math.round((a.brightness||0)/2.55);
          if(on)status=`Яркость ${pct}%`;
          control=slider("turn_on","brightness_pct","Яркость",pct);
          if(full && a.color_temp_kelvin!=null)extra=`<small>Температура света · ${esc(a.color_temp_kelvin)} К</small>${slider("turn_on","color_temp_kelvin","Температура света",a.color_temp_kelvin,a.min_color_temp_kelvin||2000,a.max_color_temp_kelvin||6500,10)}`;
        }
        if(type==="vacuum"){
          if(value==="cleaning" && has(4))action("pause","pause","Пауза");
          else if(has(8192))action("start","play","Уборка");
          if(has(16))action("return_to_base","home","На базу");
          if(full && has(8))action("stop","stop","Стоп");
          if(full && has(512))action("locate","vacuum","Найти");
          const battery=a.battery_level??this.battery(id);
          if(!compact && battery!=null)top=`<div class="ring" style="--pct:${clamp(battery,0,100)}%"><b>${clamp(battery,0,100)}%</b></div>`;
          if(full && has(32) && a.fan_speed_list?.length)extra=select("set_fan_speed","fan_speed","Мощность уборки",a.fan_speed_list,a.fan_speed);
        }
        if(type==="cover"){
          if(has(1))action("open_cover","up","Открыть");
          if(has(8))action("stop_cover","stop","Остановить");
          if(has(2))action("close_cover","down","Закрыть");
          if(full && has(4))extra=slider("set_cover_position","position","Положение",a.current_position);
        }
        if(type==="media_player"){
          if(!compact && a.media_title)status=a.media_title;
          if(has(16) && !compact)action("media_previous_track","back","Назад");
          if(value==="playing" && has(1))action("media_pause","pause","Пауза");
          else if(has(16384))action("media_play","play","Играть");
          if(has(32))action("media_next_track","play","Далее");
          if(full && has(4))extra=slider("volume_set","volume_level","Громкость",a.volume_level,0,1,.01);
        }
        if(type==="fan" && has(1) && !compact){
          control=slider("set_percentage","percentage","Скорость",a.percentage,0,100,a.percentage_step||1);
          if(on && a.percentage!=null)status=`Скорость ${a.percentage}%`;
        }
        if(type==="fan" && full && a.preset_modes?.length)extra=select("set_preset_mode","preset_mode","Режим",a.preset_modes,a.preset_mode);
        if(type==="humidifier" && a.humidity!=null && !compact){
          status=`Цель ${a.humidity}%`;
          control=slider("set_humidity","humidity","Влажность",a.humidity,a.min_humidity||0,a.max_humidity||100);
          if(full && a.available_modes?.length)extra=select("set_mode","mode","Режим",a.available_modes,a.mode);
        }
        if(["climate","water_heater"].includes(type)){
          if(a.current_temperature!=null && !compact)status=`Сейчас ${fmt(a.current_temperature)}°`;
          if(has(1) && a.temperature!=null){
            const setTemp=dir=>+clamp(+a.temperature+dir*(a.target_temp_step||.5),a.min_temp??5,a.max_temp??35).toFixed(2);
            action("set_temperature","minus","Уменьшить",{temperature:setTemp(-1)});
            actions.push(`<b>${fmt(a.temperature)}°</b>`);
            action("set_temperature","add","Увеличить",{temperature:setTemp(1)});
          }
          if(full && a.hvac_modes?.length)extra=select("set_hvac_mode","hvac_mode","Режим",a.hvac_modes,value);
        }
        if(["select","input_select"].includes(type) && a.options?.length)control=select("select_option","option","Выбор",a.options,value);
        if(["number","input_number"].includes(type))control=slider("set_value","value","Значение",value,a.min,a.max,a.step);
        if(["button","input_button","scene","script"].includes(type))action(type.endsWith("button")?"press":"turn_on","play","Запустить");
      }
    }
    const showPlot=type==="sensor" && (w.graph??full) && !compact;
    if(showPlot){
      const hours=Number(w.hours)||24, key=hours+":"+id;
      if(!preview)this.requests.set(key,{id,hours});
      const cached=this.historyCache.get(key);
      const points=[...(cached?.points||[])];
      if(numeric(s))points.push([Date.now(),Number(value)]);
      extra=points.length>1?plot(points,hours,w.chart||this.ui.chart,"shade"+(++this.uid)):
        `<small>${cached?.error?"История недоступна":cached?.ready?"Нет истории за "+hours+" ч":"История · "+hours+" ч"}</small>`;
    }
    if(full && !extra && !showPlot && s?.last_changed){
      const changed=new Date(s.last_changed);
      if(Number.isFinite(changed.getTime()))extra=`<small>Изменено ${esc(changed.toLocaleString("ru",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}))}</small>`;
    }
    if(full && type==="camera" && String(a.entity_picture||"").startsWith("/api/camera_proxy/"))
      extra=`<button class="camera" ${details}><img loading="lazy" alt="${esc(label)}" src="${esc(a.entity_picture)}"></button>`;
    const name=`<button class="name" ${details}>${!compact && !multi && w.room && this.room===ALL?`<small>${esc(room)}</small>`:""}${esc(label)}</button>`;
    return `<div class="device" data-type="${esc(type)}" style="--tone:var(--${tone})">
      <div class="top"><button class="glyph" ${details} aria-label="${esc(label)} · подробнее">${icon(kind)}</button>${compact||multi?name:""}${top}${type==="vacuum" && full && !multi?robot:""}</div>
      ${compact||multi?"":name}${display}
      ${status && (!compact || (!actions.length && !top))?`<span class="sub">${esc(status)}</span>`:""}${control}
      ${actions.length?`<div class="actions">${actions.join("")}</div>`:""}${extra}</div>`;
  }
  async loadHistory(){
    const groups=new Map();
    for(const [key,{id,hours}] of this.requests){
      if(Date.now()-(this.historyCache.get(key)?.time||0)<300000)continue;
      this.historyCache.set(key,{...this.historyCache.get(key),time:Date.now()});
      if(!groups.has(hours))groups.set(hours,[]);
      groups.get(hours).push(id);
    }
    for(const [hours,ids] of groups){
      try{
        const data=await this.h.callWS({type:"history/history_during_period",start_time:new Date(Date.now()-hours*3600000).toISOString(),
          entity_ids:ids,minimal_response:true,no_attributes:true,significant_changes_only:false});
        for(const id of ids){
          const raw=(data[id]||[]).map(p=>[(p.lu??p.lc)*1000,parseFloat(p.s)]).filter(p=>p.every(Number.isFinite));
          const points=raw.filter((_,i)=>!(i%Math.ceil(raw.length/240)) || i===raw.length-1);
          this.historyCache.set(hours+":"+id,{time:Date.now(),points,ready:true});
        }
      }catch{
        for(const id of ids)this.historyCache.set(hours+":"+id,{time:Date.now(),error:true});
      }
      this.refresh();
    }
  }

  remember(){
    this.undo.push(copy(this.draft));
    if(this.undo.length>25)this.undo.shift();
  }
  showSheet(kind,title,html){
    this.modal=kind;
    this.sheet.innerHTML=`<section><div class="row spread"><h2>${esc(title)}</h2>${btn("close","close","Закрыть")}</div>${html}</section>`;
    if(!this.sheet.open)this.sheet.showModal();
    this.sheet.scrollTop=0;
  }
  appearanceSheet(){
    const l=this.draft,u=this.ui;
    const pick=(key,title,values)=>`<label>${title}<select data-look="${key}">${options(values,u[key])}</select></label>`;
    const range=(key,title,max,n)=>`<label>${title} <output>${Number(n)}</output><input type="range" min="0" max="${max}" value="${Number(n)}" data-look="${key}"></label>`;
    this.showSheet("look","Оформление",`<div class="preview"><article><div class="body">
      <div class="row"><span class="glyph">${icon("home")}</span><b>${esc(l.title||"Мой дом")}</b></div>
      <div class="value">22,5°</div><small>Пример оформления</small></div></article></div>
      <label>Название дома<input maxlength="48" data-home="title" value="${esc(l.title||"Мой дом")}"></label>
      <label>Стиль<select data-home="theme">${options(THEMES,l.theme||"boilernaya")}</select></label>
      <div class="form">${l.theme==="boilernaya"?pick("theme","Палитра",AP.THEME_LIST):""}
      ${pick("bg","Фон",AP.BGS.filter(([id])=>id!=="image" || u.bg_image))}
      ${l.theme!=="night"?pick("accent","Акцент",AP.ACCENTS):""}
      ${pick("palette","Графики",AP.PALETTES)}</div>
      ${range("glass","Прозрачность карточек, %",90,u.glass??(this.page.style.colorScheme==="dark"?34:26))}
      ${range("blur","Размытие, пикс.",36,u.blur??18)}
      <label><span><input type="checkbox" data-home="hero" ${l.hero!==false?"checked":""}> Сводка вверху</span></label>
      <div class="row spread"><button data-ui="inherit">Как в Бойлерной</button><button class="primary" data-ui="close">Готово</button></div>`);
  }
  widgetSheet(w){
    this.selected=w;
    const rooms=[...new Set(["",...Object.keys(this.areas),...this.draft.widgets.map(w=>w.room||"")])];
    const pos=dimensions(w,this.cols);
    const opt=(key,label,values,current)=>`<label>${label}<select data-prop="${key}">${options(values,String(current))}</select></label>`;
    const spans=n=>Array.from({length:n},(_,i)=>[String(i+1),String(i+1)]);
    const sensor=w.entities.some(e=>domainOf(e.id)==="sensor");
    this.showSheet("widget","Карточка",`<div class="preview">${this.tile(w,true)}</div>
      <label>Название<input data-prop="title" maxlength="64" placeholder="${esc(this.nameOf(w.entities[0].id))}" value="${esc(w.title)}"></label>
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
        <label><span><input type="checkbox" data-prop="action" ${e.action==="info"?"":"checked"}> Управление на карточке</span></label></div>`).join("")}
      ${w.entities.length<8?'<button data-ui="pair">Добавить устройство в карточку</button>':""}
      <div class="row spread"><button data-ui="remove">Удалить</button><button data-ui="clone">Копия</button><button class="primary" data-ui="close">Готово</button></div>`);
  }
  picker(pair){
    this.showSheet(pair?"pair":"add","Устройства",`<input type="search" data-find placeholder="Название, комната или ID" aria-label="Поиск устройств">
      <select data-domain>${options([["","Все типы"],...[...new Set(Object.keys(this.h.states).map(domainOf))].sort().map(k=>[k,DOMAIN[k]?.[0]||k])],"")}</select>
      <div class="results"></div><button data-ui="more">Показать ещё</button>`);
    this.search();
    this.sheet.querySelector("input").focus();
  }
  search(limit=60){
    const query=this.sheet.querySelector("[data-find]").value.toLowerCase().trim().split(/\s+/);
    const domain=this.sheet.querySelector("[data-domain]").value;
    const list=[];
    for(const id of Object.keys(this.h.states)){
      if(domain && domainOf(id)!==domain)continue;
      if(this.modal==="pair" && this.selected.entities.some(e=>e.id===id))continue;
      const title=this.nameOf(id),room=this.roomName(this.roomOf(id));
      const text=(title+" "+room+" "+id).toLowerCase();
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
    (w.grid??={})[this.cols]=p;
    const placed=arrange(this.draft.widgets,this.cols,w.id);
    for(const item of this.draft.widgets){
      if(item.grid?.[this.cols])item.grid[this.cols]=placed.get(item.id);
    }
    this.placed=placed;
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
    const dx=Math.round((event.clientX-d.x)/d.col);
    const dy=Math.round((event.clientY-d.y+d.top-d.grid.getBoundingClientRect().top)/d.row);
    const p=d.orig;
    d.pos=d.mode==="size"?{...p,width:clamp(p.width+dx,1,this.cols-p.x),height:clamp(p.height+dy,1,10)}:
      {...p,x:clamp(p.x+dx,0,this.cols-p.width),y:clamp(p.y+dy,0,500)};
    d.tile.style.cssText=gridStyle(d.pos);
    d.tile.classList.add("target");
    const edge=event.clientY<65?"start":event.clientY>window.innerHeight-48?"end":null;
    if(edge)d.tile.scrollIntoView({block:edge,inline:"nearest",behavior:"instant"});
  }
  endDrag(event){
    const d=this.drag;
    if(!d || d.pointer!==event.pointerId)return;
    this.drag=null;
    if(d.pos && event.type==="pointerup"){
      this.remember();
      this.position(this.draft.widgets.find(w=>w.id===d.id),d.pos);
    }
    if(d.pos){this.lastMarkup=null;this.render();}
  }
  onInput(event){
    const el=event.target;
    const {service,entity,field,home,look,prop}=el.dataset;
    const val=el.type==="checkbox"?el.checked:el.value;
    if(service && el.type==="range")el.style.setProperty("--progress",clamp((val-el.min)*100/(el.max-el.min),0,100)+"%");
    if(service && field && event.type==="change")return this.command(entity,service,{[field]:el.type==="range"?Number(val):val});
    if(!this.draft || this.saving)return;
    if(event.type==="input" && el.matches("[data-find],[data-domain]"))return this.search();
    if(home || look){
      if(home)this.draft[home]=val;
      else (this.draft.look??={})[look]=el.type==="range"?Number(val):val;
      if(home==="theme")delete this.draft.look;
      this.appearance(this.draft);
      if(home==="theme")return this.appearanceSheet();
      if(el.type==="range")el.parentNode.querySelector("output").textContent=val;
      if(home==="title")this.sheet.querySelector(".preview b").textContent=val;
      if(event.type==="change")this.render();
      return;
    }
    if(!prop || event.type!=="change")return;
    const w=this.selected,i=el.closest("[data-idx]")?.dataset.idx;
    if(i!=null)w.entities[i][prop]=prop==="action"?(val?"auto":"info"):val;
    else if(["width","height","x","y"].includes(prop)){
      if(!el.checkValidity() || !val || !Number.isInteger(+val))return;
      this.position(w,{[prop]:+val-(["x","y"].includes(prop)?1:0)});
    }else{
      w[prop]=prop==="hours"?+val:val;
      if(prop==="mode"){
        delete w.graph;
        this.position(w,{height:val==="full"?3:val==="compact" && this.placed.get(w.id).width>1 && w.entities.length===1 && domainOf(w.entities[0].id)==="vacuum"?1:2});
      }
    }
    this.render();
    if(["mode","width","height","x","y"].includes(prop))this.widgetSheet(w);
    else this.sheet.querySelector(".preview").innerHTML=this.tile(w,true);
  }
  async command(id,service,args){
    if(this.draft || this.pending.has(id) || !available(this.h.states[id]))return;
    this.pending.add(id);
    this.render();
    try{await this.h.callService(domainOf(id),service,{entity_id:id,...args});}
    catch(err){this.note(err.message||"Не удалось выполнить команду");}
    finally{this.pending.delete(id);this.render();}
  }
  async setDefault(){
    this.sheet.close();
    try{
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
      const url_path = this.cfg.dashboard;
      const config = await this.h.callWS({type:"lovelace/config",url_path,force:true});
      const card = (config.views || []).flatMap(view=>view.cards || [])
        .find(item=>item.type==="custom:boilernaya-home" && item.dashboard===url_path);
      if (!card) throw new Error("Панель обзора недоступна для редактирования.");
      if (JSON.stringify(card.layout ?? null)!==this.editBase)
        throw new Error("Другой сеанс уже изменил обзор. Откройте панель заново перед сохранением.");
      const layout = {...this.draft,widgets:this.draft.widgets.filter(widget=>widget.entities.length)};
      card.layout = layout;
      await this.h.callWS({type:"lovelace/config/save",url_path,config});
      this.saved = layout;
      this.draft = null;
      this.note("Обзор сохранён.");
    } catch (error) {
      this.note(error.message || "Не удалось сохранить обзор.");
    } finally {
      this.saving = false;
      this.render();
    }
  }

  onClick(event){
    const button=event.target.closest("button");
    if(!button || this.saving)return;
    const {ui,room,details,entity,service,args}=button.dataset;
    if(details && !this.draft){
      this.dispatchEvent(new CustomEvent("hass-more-info",{detail:{entityId:details},bubbles:true,composed:true}));
      return;
    }
    if(service)return this.command(entity,service,JSON.parse(args||"{}"));
    if(ui==="close")return this.sheet.close();
    if(ui==="retry"){this.enrich();return this.render();}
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
    if(ui==="edit" && this.h.user?.is_admin){
      this.sheet.close();
      this.favorites=false;
      this.editBase=JSON.stringify(this.saved || this.cfg.layout || null);
      this.draft=copy(this.getLayout());
      this.undo=[];
    }else if(this.draft && this.h.user?.is_admin){
      const list=this.draft.widgets, w=this.selected;
      const idx=Number(button.closest("[data-idx]")?.dataset.idx);
      if(ui==="save")return this.save();
      if(ui==="cancel")this.draft=null;
      if(ui==="undo" && this.undo.length)this.draft=this.undo.pop();
      if(ui==="pack"){
        this.remember();
        for(const item of list)if(item.grid?.[this.cols]){
          const p=item.grid[this.cols];
          delete p.x;delete p.y;
        }
      }
      if(ui==="look"){this.remember();return this.appearanceSheet();}
      if(ui==="inherit"){
        this.draft.theme="boilernaya";
        delete this.draft.look;
        this.render();
        return this.appearanceSheet();
      }
      if(ui==="add" || ui==="pair")return this.picker(ui==="pair");
      if(ui==="more")return this.search(this.limit+60);
      if(ui==="widget"){
        this.remember();
        return this.widgetSheet(list.find(item=>item.id===button.closest("article").dataset.widget));
      }
      if(ui==="clone" || ui==="choose" && this.modal==="add"){
        this.remember();
        const item=ui==="clone"?copy(w):makeWidget(entity,this.roomOf(entity),this.h);
        item.id="widget-"+Date.now().toString(36);
        delete item.grid;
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
if(!customElements.get("boilernaya-home"))customElements.define("boilernaya-home",BoilernayaHome);
