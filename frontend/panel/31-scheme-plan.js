/* Объёмный чертёж отопления. Размеры задаются в координатах SVG. */
const renderHeatingPlan = (() => {
const style = `<style>
.heat-plan-wrap{overflow-x:auto;border:1px solid var(--line);border-radius:16px;background:color-mix(in srgb,var(--solid) 24%,transparent)}
.heat-plan{display:block;width:100%;height:auto;--muted-strong:color-mix(in srgb,var(--ink) 69%,var(--muted));--hot-text:color-mix(in srgb,var(--heat) 51%,var(--ink));--cold-text:color-mix(in srgb,var(--cold) 51%,var(--ink));--water:color-mix(in srgb,var(--heat) 54%,var(--warn));--recirc:color-mix(in srgb,var(--accent) 25%,var(--cold))}
.heat-plan text{font-family:inherit}
.heat-plan text{fill:var(--ink);font-family:inherit;font-variant-numeric:tabular-nums;pointer-events:none}
.heat-plan .region{font-size:15px;font-weight:730;letter-spacing:-.15px}
.heat-plan .label{font-size:13px;font-weight:680}
.heat-plan .small{font-size:11.5px;fill:var(--muted-strong)}
.heat-plan .micro{font-size:10px;font-weight:620;fill:var(--muted-strong)}
.heat-plan .temp{font-size:18px;font-weight:745;letter-spacing:-.5px}
.heat-plan .hottext{fill:var(--hot-text)}
.heat-plan .coldtext{fill:var(--cold-text)}
.heat-plan .heatstroke{stroke:var(--heat)}
.heat-plan .coldstroke{stroke:var(--cold)}
.heat-plan .route{--tone:var(--heat)}
.heat-plan .route.ret,.heat-plan .route.cw{--tone:var(--cold)}
.heat-plan .route.hw{--tone:var(--water)}
.heat-plan .route.rec{--tone:var(--recirc)}
.heat-plan .pipe,.heat-plan .rim,.heat-plan .motion{fill:none;stroke-linecap:round;stroke-linejoin:round}
.heat-plan .rim{stroke:var(--solid);stroke-width:9;opacity:.65}
.heat-plan .pipe{stroke:var(--tone);stroke-width:4.4;opacity:.29}
.heat-plan .branch .pipe{stroke-width:3}
.heat-plan .branch .rim{stroke-width:6.5}
.heat-plan .branch .motion{stroke-width:1.7}
.heat-plan .rec .pipe,.heat-plan .cw .pipe{stroke-dasharray:6 5}
.heat-plan .rec .pipe{opacity:.53}
.heat-plan .cw .pipe{opacity:.56}
.heat-plan .active .pipe{opacity:.95}
.heat-plan .motion{stroke:color-mix(in srgb,var(--tone) 53%,var(--solid));stroke-width:2.5;stroke-dasharray:3 17;animation:bnPlanTravel 1.65s linear infinite}
.heat-plan .arrow{fill:none;stroke:color-mix(in srgb,var(--tone) 64%,var(--ink));stroke-width:1.65;stroke-linecap:round;stroke-linejoin:round;opacity:.65}
.heat-plan .case{fill:url(#casing);stroke:color-mix(in srgb,var(--ink) 19%,transparent);stroke-width:1.25}
.heat-plan .metal{fill:url(#metal);stroke:color-mix(in srgb,var(--ink) 23%,transparent)}
.heat-plan .inner{fill:var(--chip);stroke:var(--line)}
.heat-plan .hardware{fill:none;stroke:var(--muted);stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
.heat-plan .case-line{fill:none;stroke:var(--line);stroke-width:1}
.heat-plan .inset{fill:color-mix(in srgb,var(--solid) 74%,var(--bg));stroke:var(--line)}
.heat-plan .plate{fill:color-mix(in srgb,var(--solid) 76%,transparent);stroke:var(--line);stroke-width:1}
.heat-plan .plate-text{font-size:12px;font-weight:650}
.heat-plan .halo{fill:none;stroke:var(--heat);stroke-width:5;opacity:.19}
.heat-plan .rotor{fill:var(--muted)}
.heat-plan .running .rotor{fill:var(--ok);animation:bnPlanSpin 2.5s linear infinite;transform-origin:0 0}
.heat-plan [role=button]{cursor:pointer;outline:none}
.heat-plan [role=button]:hover .hit,.heat-plan [role=button]:focus-visible .hit{
  stroke:color-mix(in srgb,var(--accent) 83%,var(--ink));stroke-width:1.7;
}
.heat-plan .port{fill:url(#metal);stroke:color-mix(in srgb,var(--ink) 21%,transparent)}
.heat-plan .rail-edge{stroke:color-mix(in srgb,var(--ink) 24%,var(--solid));stroke-width:10.5;stroke-linecap:round}
.heat-plan .rail{stroke-width:7;stroke-linecap:round;stroke:var(--tone)}
.heat-plan .rail.supply{--tone:color-mix(in srgb,var(--heat) 72%,var(--solid))}
.heat-plan .rail.return{--tone:color-mix(in srgb,var(--cold) 72%,var(--solid))}
.heat-plan .stopped .rail{opacity:.42}
.heat-plan .rail-gloss{stroke:var(--solid);opacity:.6;stroke-width:1.2;stroke-linecap:round}
.heat-plan .mount{fill:url(#metal);stroke:var(--line)}
.heat-plan .zone-current{font-size:16px;font-weight:735;letter-spacing:-.32px}
.heat-plan .zone-plate{fill:color-mix(in srgb,var(--solid) 69%,transparent);stroke:var(--line)}
.heat-plan .zone-plate.open{stroke:color-mix(in srgb,var(--heat) 38%,var(--line))}
.heat-plan .open-dot{fill:var(--heat)}
.heat-plan .idle-dot{fill:var(--muted);opacity:.66}
.heat-plan .fault-dot{fill:var(--bad)}
.heat-plan .zone-bar{fill:var(--chip)}
.heat-plan .zone-pwm{fill:var(--heat)}
.heat-plan .tank-fluid{opacity:.78}
.heat-plan .tank-thermal{animation:tank-rise 2.8s cubic-bezier(.16,.62,.27,1) both}
.heat-plan .tank-surface{fill:none;stroke:var(--heat);stroke-opacity:.72;stroke-width:1.5}
.heat-plan .tank-charging .tank-surface{animation:water-rock 3.2s ease-in-out infinite}
.heat-plan .boiler-heated{animation:heat-pulse 2.3s ease-in-out infinite}
.heat-plan .element-current{fill:none;stroke:var(--heat);stroke-width:1.75;stroke-linecap:round;stroke-dasharray:3 10;animation:element-current 1.4s linear infinite}
@keyframes bnPlanSpin{to{transform:rotate(360deg)}}
@keyframes bnPlanTravel{to{stroke-dashoffset:-20}}
@keyframes tank-rise{from{transform:translateY(31px)}to{transform:translateY(0)}}
@keyframes water-rock{50%{transform:translateY(2.1px)}}
@keyframes heat-pulse{50%{opacity:.46}}
@keyframes element-current{to{stroke-dashoffset:-26}}
.anim-soft .heat-plan .motion{animation-duration:3.3s}
.anim-soft .heat-plan .running .rotor{animation-duration:4.8s}
.anim-soft .heat-plan .tank-thermal{animation-duration:4s}
.anim-soft .heat-plan :is(.tank-surface,.element-current,.boiler-heated){animation-duration:4.6s}
.anim-off .heat-plan :is(.motion,.element-current){display:none}
.anim-off .heat-plan :is(.rotor,.tank-thermal,.tank-surface,.boiler-heated){animation:none}
.heat-plan-legend{display:flex;flex-wrap:wrap;gap:6px 16px;margin:8px 4px 0;color:var(--muted);font-size:12px}
.heat-plan-legend i{display:inline-block;width:17px;margin-right:6px;vertical-align:middle;border-top:2px solid currentColor}
.heat-plan-legend .rec i,.heat-plan-legend .cw i{border-top-style:dashed}
@media (prefers-reduced-motion:reduce){
  .heat-plan *{animation:none!important;transition:none!important}
  .heat-plan .motion,.heat-plan .element-current{display:none}
}
</style>`;
const temp = T1;
const clamp01 = value => clamp(value,0,1);

function node(key, title, contents, classes = "", action = "") {
  const button = action ? ` role="button" tabindex="0" ${action}` : "";
  return `<g class="node ${classes}" data-k="plan-${key}" aria-label="${esc(title)}"${button}><title>${esc(title)}</title>${contents}</g>`;
}
function report(ctx, key) {
  const state = ctx.txt(ctx.H("binary_sensor/"+key));
  return state === "on" ? true : state === "off" ? false : null;
}
function readPlan(ctx, hist, interactive) {
  const d=heatData(ctx);
  const fault=report(ctx,"Связь: RP2040 8");
  d.pumpFloor=report(ctx,"Насос: тёплый пол 1");
  d.pumpBoiler=report(ctx,"Насос: бойлер 2");
  d.pumpRec=report(ctx,"Насос: рециркуляция ГВС 3");
  d.demand=report(ctx,"Котёл: запрос тепла 6");
  d.connected=fault !== true && [d.pumpFloor,d.pumpBoiler,d.pumpRec,d.demand].some(value => value !== null);
  if (!d.connected) {
    Object.assign(d,{pumpFloor:null,pumpBoiler:null,pumpRec:null,demand:null,sup:null,ret:null,tank:null,out:null});
    d.zones=d.zones.map(zone => ({...zone,cur:null,set:null,pow:null}));
  }
  // Приоритет опережает клапан. Поток определяем по телеметрии насосов.
  // Два одновременных сигнала возможны при разновременном обновлении сущностей HA.
  d.floorFlow=d.connected && d.pumpFloor === true && d.pumpBoiler !== true;
  d.tankFlow=d.connected && d.pumpBoiler === true && d.pumpFloor !== true;
  d.recFlow=d.connected && d.pumpRec === true;
  d.primaryFlow=d.floorFlow || d.tankFlow;
  d.delta=Number.isFinite(d.sup) && Number.isFinite(d.ret) ? d.sup-d.ret : null;
  d.floorCount=d.zones.filter(z => zoneFlow(d,z)).length;
  d.interactive=interactive;
  d.charts=new Map(d.zones.map(z => {
    const eid=z.airV != null ? z.air : z.floor || z.air;
    const target=Number.isFinite(z.set) ? z.set : null;
    hist?.need(eid);
    hist?.need(z.heatEid);
    const points=hist && eid ? hist.series(eid,ctx.hass) : [];
    const spans=hist && z.heatEid ? hist.onSpans(z.heatEid,ctx.hass) : [];
    const action=!interactive ? "" : eid
      ? `data-chart="${esc(eid)}" data-color="heat" data-title="${esc(z.name)}" data-ref="${target ?? ""}" data-spans="${esc(z.heatEid || "")}"`
      : 'data-act="zone"';
    return [z,{points,target,spans,action}];
  }));
  return d;
}

function zoneFlow(d, z) {
  return d.floorFlow && z.real === true && z.mode !== "off" && !BAD.has(z.mode);
}
function zoneState(d, z) {
  if (!d.connected || BAD.has(z.mode)) return "Нет данных";
  if (z.fault) return "Неисправность";
  if (z.mode === "off") return "Выключена";
  if (zoneFlow(d,z)) return "Греет";
  if (z.real === true && !d.floorFlow) return "Открыта";
  return "Ожидание";
}
function tankState(d) {
  if (!d.connected) return "Нет данных";
  if (d.tankFlow && d.charging) return "Нагрев";
  if (d.tankFlow) return "Прокачка";
  if (d.charging || d.priority) return "Запрошен нагрев";
  return "Ожидание";
}
function pumpState(value) {
  return value == null ? "Нет данных" : value ? "Работает" : "Остановлен";
}
function boilerState(d) {
  if (d.demand == null) return "Нет данных";
  return d.demand ? "Запрошен нагрев" : "Без запроса";
}
function valveState(d) {
  if (!d.connected) return "Нет данных";
  if (d.tankFlow) return "Контур бойлера";
  if (d.floorFlow) return "Контур пола";
  return "Положение неизвестно";
}

function label(x, y, text, cls = "small", align = "start") {
  return `<text x="${x}" y="${y}" class="${cls}" text-anchor="${align}">${esc(text)}</text>`;
}
function path(d, cls, active, arrows = []) {
  const a = arrows.map(([x,y,angle]) =>
    `<path class="arrow" d="M-3.5 -4 L1 0 -3.5 4" transform="translate(${x} ${y}) rotate(${angle})"/>`).join("");
  return `<g class="route ${cls}${active ? " active" : ""}">
    <path class="rim" d="${d}"/><path class="pipe" d="${d}"/>${active ? `<path class="motion" d="${d}"/>` : ""}
    ${active || cls === "cw" ? a : ""}</g>`;
}
function defs() {
  return `<defs>
    <linearGradient id="casing" x2="0" y2="1">
      <stop offset="0" stop-color="var(--solid)"/><stop offset="1" stop-color="var(--bg)"/>
    </linearGradient>
    <linearGradient id="metal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="var(--solid)"/><stop offset=".54" stop-color="var(--bg)"/>
      <stop offset="1" stop-color="var(--muted)" stop-opacity=".55"/>
    </linearGradient>
    <linearGradient id="liquid" x2="0" y2="1">
      <stop offset="0" stop-color="var(--heat)" stop-opacity=".59"/>
      <stop offset=".65" stop-color="var(--heat)" stop-opacity=".18"/>
      <stop offset="1" stop-color="var(--cold)" stop-opacity=".24"/>
    </linearGradient>
    <clipPath id="tank-mask"><rect x="6" y="6" width="143" height="187" rx="30"/></clipPath>
    <linearGradient id="tankGlass" x2="1" y2="0">
      <stop offset="0" stop-color="var(--solid)" stop-opacity=".55"/><stop offset=".22" stop-color="var(--solid)" stop-opacity=".04"/>
      <stop offset=".76" stop-color="var(--solid)" stop-opacity=".12"/><stop offset="1" stop-color="var(--solid)" stop-opacity=".6"/>
    </linearGradient>
  </defs>`;
}
function screw(x,y) {
  return `<circle cx="${x}" cy="${y}" r="2.4" class="metal"/><path d="M${x-1} ${y}h2" class="case-line"/>`;
}
function coupling(x,y,angle=0,scale=1) {
  return `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})">
    <rect x="-7" y="-6" width="14" height="12" rx="2.5" class="port"/>
    <path d="M-3 -5V5M3 -5V5" class="case-line"/></g>`;
}
function sensor(d, key, x, y, title, position="above") {
  const val = temp(d[key]);
  const tone = key === "sup" ? "hottext" : "coldtext";
  const shape = `<circle r="5.6" class="inset hit"/><circle r="2.2" fill="var(--${key === "sup" ? "heat" : "cold"})"/>`;
  const below=position === "below";
  const info = position === "right"
    ? `<path d="M7 0H83" class="hardware" style="stroke-opacity:.55"/>${label(90,-5,title,"small")}${label(90,14,val,"temp "+tone)}`
    : label(0,below ? 22 : -45,title,"small","middle")
      + label(0,below ? 41 : -25,val,"temp "+tone,"middle");
  return node(key, title + " " + val,
    `<g transform="translate(${x} ${y})">${shape}${info}</g>`);
}
function boiler(d, x,y, scale=1) {
  const element="M31 57H111Q118 57 118 63T111 69H39Q32 69 32 75T39 81H111Q118 81 118 87T111 93H31";
  const on=d.demand === true;
  const body = `<g transform="translate(${x} ${y}) scale(${scale})">
    ${coupling(147,33)}${coupling(75,181,90)}
    <rect x="0" y="0" width="150" height="181" rx="19" class="case hit"/>
    <rect x="6" y="6" width="138" height="169" rx="15" class="case-line"/>
    ${screw(14,14)}${screw(136,14)}${screw(14,166)}${screw(136,166)}
    ${label(75,29,"Электрокотёл","region","middle")}
    <rect x="19" y="41" width="112" height="63" rx="12" class="inner"/>
    <path d="${element}" fill="none" stroke="var(--${on ? "warn" : "muted"})" stroke-width="2.5" stroke-linecap="round"/>
    ${on ? `<path d="${element}" fill="none" stroke="var(--heat)" stroke-width="5" opacity=".22" class="boiler-heated"/>
      <path d="${element}" class="element-current"/>` : ""}
    <path d="M39 117H63M87 117H111" class="case-line"/>
    <path d="M76 111L70 119H75L74 124L81 116H76Z" fill="var(--${on ? "heat" : "muted"})"/>
    <rect x="20" y="133" width="110" height="27" rx="8" class="inset"/>
    <circle cx="31" cy="146.5" r="3" class="${d.demand ? "open-dot" : "idle-dot"}"/>
    ${label(39,150,boilerState(d),"micro")}
  </g>`;
  return node("boiler","Электрокотёл. " + boilerState(d),body);
}
function valve(d,x,y, scale=1) {
  const body = `<g transform="translate(${x} ${y}) scale(${scale})">
    <circle r="15" class="metal hit"/>
    <path d="M-10 -5 L-3 0 -10 5Z M10 -5 L3 0 10 5Z M-5 10 L0 3 5 10Z" class="inner"/>
    <g class="rotor" transform="rotate(${d.floorFlow ? 90 : 0})">
      <path d="M-5 0H6" fill="none" stroke="var(--accent)" stroke-width="2.3" stroke-linecap="round"/>
    </g>
    <rect x="-11" y="-23" width="22" height="10" rx="3.5" class="metal"/>
    <path d="M-5 -18H5" class="hardware"/>
  </g>`;
  return node("valve","Трёхходовой клапан. " + valveState(d),body);
}
function pump(d, key, x,y, scale=1,labelSpec=null) {
  const on = d[key];
  const blades = `<path d="M-2 -2C-2 -7 2 -10 6 -8L3 -4Z"/><path d="M-2 -2C-2 -7 2 -10 6 -8L3 -4Z" transform="rotate(120)"/>
    <path d="M-2 -2C-2 -7 2 -10 6 -8L3 -4Z" transform="rotate(240)"/>`;
  const title = {pumpFloor:"Насос пола",pumpBoiler:"Насос бойлера",pumpRec:"Насос ГВС"}[key];
  const body = `<g transform="translate(${x} ${y}) scale(${scale})">
    ${on ? '<circle r="17" class="halo"/>' : ""}
    <circle r="15.3" class="metal hit"/><circle r="11.6" class="inset"/><g class="rotor">${blades}</g>
    <circle r="2.8" class="metal"/>
  </g>${labelSpec ? label(labelSpec[0],labelSpec[1],labelSpec[2] || title,"small",labelSpec[3] || "middle") : ""}`;
  return node(key,title+". "+pumpState(on),body,on ? "running" : "");
}
function tank(d,x,y,scale=1) {
  const coil = "M0 58 H105 Q116 58 116 68 Q116 78 105 78 H24 Q15 78 15 88 Q15 98 24 98 H105 Q116 98 116 108 Q116 118 105 118 H24 Q15 118 15 128 Q15 137 24 137 H0";
  const hasTemp = Number.isFinite(d.tank) && Number.isFinite(d.tankSet) && d.tankSet > 15;
  const warmth = hasTemp ? clamp01((d.tank-15)/(d.tankSet-15)) : 0;
  const surfaceY = 161 - warmth*111;
  const surface = `M4 ${surfaceY} C29 ${surfaceY-5} 52 ${surfaceY+5} 78 ${surfaceY} S126 ${surfaceY-4} 151 ${surfaceY}`;
  const charging = d.tankFlow && d.charging;
  const body = `<g transform="translate(${x} ${y}) scale(${scale})">
    ${coupling(117,0,90)}${coupling(0,58)}${coupling(0,137)}${coupling(155,124)}${coupling(105,199,90)}
    <rect x="0" y="0" width="155" height="199" rx="36" class="case hit"/>
    <g clip-path="url(#tank-mask)">
      <rect x="6" y="6" width="143" height="187" fill="var(--cold)" opacity="${d.connected ? ".15" : ".07"}"/>
      ${hasTemp ? `<g class="${charging ? "tank-thermal tank-charging" : ""}">
        <path d="${surface} V199 H4 Z" fill="url(#liquid)"/>
        <path d="${surface}" class="tank-surface"/>
      </g>` : ""}
    </g>
    <rect x="9" y="9" width="137" height="181" rx="28" fill="url(#tankGlass)" class="tank-fluid"/>
    <path d="M8 36Q77 23 147 36 M8 161Q75 177 147 161" class="case-line"/>
    <path d="${coil}" fill="none" stroke="var(--${d.tankFlow ? "heat" : "muted"})" stroke-width="3.4"
      stroke-linecap="round" opacity="${d.tankFlow ? ".94" : ".48"}"/>
    ${d.tankFlow ? '<path class="motion" style="--tone:var(--heat)" d="'+coil+'"/>' : ""}
    <path d="M130 58V143M134 62h7m-7 12h4m-4 12h7m-7 12h4m-4 12h7m-7 12h4m-4 12h7" class="case-line"/>
    <rect x="19" y="12" width="107" height="41" rx="10" class="plate"/>
    ${label(29,33,temp(d.tank),"temp hottext")}
    ${label(29,46,d.tankSet == null ? "" : "Цель "+temp(d.tankSet).replace(",0",""),"micro")}
    <rect x="22" y="161" width="111" height="22" rx="8" class="plate"/>
    ${label(77.5,176,tankState(d),"micro","middle")}
  </g>`;
  return node("tank","Бойлер. "+temp(d.tank)+". "+tankState(d),body,"",d.interactive ? 'data-nav="boiler"' : "");
}
function taps(d,x,y,scale=1) {
  const body = `<g transform="translate(${x} ${y}) scale(${scale})">
    ${coupling(24,0,90)}${coupling(0,64)}
    <rect width="171" height="88" rx="16" class="case hit"/>
    <g transform="translate(31 43)" fill="none" stroke="var(--water)" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round">
      <path d="M-14 3V-10H3a9 9 0 0 1 9 9v2H4v-3a2 2 0 0 0-2-2h-9v7z M-11 -10v-8m-6 0h12"/>
      <path d="M8 8c0 0-3 4-3 6a3 3 0 0 0 6 0c0-2-3-6-3-6z" stroke="var(--cold)" opacity=".8"/>
    </g>
    ${label(59,34,"Краны ГВС","label")}
    ${label(59,54,d.pumpRec == null ? "Нет данных" : d.recFlow ? "Рециркуляция идёт" : "Рециркуляция стоит","small")}
  </g>`;
  return node("water","Краны ГВС. Рециркуляция. "+pumpState(d.pumpRec),body,"",d.interactive ? 'data-nav="boiler"' : "");
}
function outside(d,x,y) {
  return `<g transform="translate(${x} ${y})"><path d="M3 13h13a4 4 0 0 0 0-8 6 6 0 0 0-10-2 5 5 0 0 0-3 10z" class="hardware"/>
    ${label(27,11,"Улица "+temp(d.out),"small")}</g>`;
}
function fitting(x,y,angle,type,open=false) {
  const cls = open ? "open-dot" : "idle-dot";
  const inner = type === "feed"
    ? ' <rect x="-4" y="-5" width="8" height="12" rx="2" class="inset"/>'
      + '<path d="M-2 -2H2M-2 1H2M-2 4H2" class="case-line"/>'
    : `<rect x="-7" y="-7" width="14" height="12" rx="3" class="case"/><circle r="2.1" class="${cls}"/>`;
  return `<g transform="translate(${x} ${y}) rotate(${angle})"><rect x="-8" y="-2" width="16" height="6" rx="1.8" class="port"/>${inner}</g>`;
}
function rail(x1,y1,x2,y2,kind) {
  const vertical=x1 === x2;
  const line = `x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"`;
  const top = vertical
    ? `x1="${x1-1.6}" y1="${y1}" x2="${x2-1.6}" y2="${y2}"`
    : `x1="${x1}" y1="${y1-1.6}" x2="${x2}" y2="${y2-1.6}"`;
  return `<line ${line} class="rail-edge"/><line ${line} class="rail ${kind}"/><line ${top} class="rail-gloss"/>
    ${coupling(x1,y1,vertical ? 90 : 0,.72)}${coupling(x2,y2,vertical ? 90 : 0,.72)}`;
}
function bracket(x,y,rotate=0) {
  return `<g transform="translate(${x} ${y}) rotate(${rotate})">
    <rect x="-7" y="-25" width="14" height="50" rx="4" class="mount"/>
    ${screw(0,-21)}${screw(0,21)}
  </g>`;
}

function railStatus(d) {
  return !d.zones.length ? "Зоны не настроены" : !d.connected ? "Нет данных о контурах" : d.floorFlow ? "Греют "+d.floorCount+" из "+d.zones.length : "Циркуляции по полу нет";
}

function roomCard(d,z,i,x,y,w,h) {
  const state = zoneState(d,z);
  const isOpen = zoneFlow(d,z);
  const dot = z.fault && d.connected ? "fault-dot" : isOpen ? "open-dot" : "idle-dot";
  const title = esc(z.name);
  const chart = d.charts.get(z);
  const tight=w<139;
  const graphTop=tight ? 64 : 45;
  const body = `<g transform="translate(${x} ${y})">
    <rect width="${w}" height="${h}" rx="10" class="zone-plate hit${isOpen ? " open" : ""}"/>
    <circle cx="11" cy="14" r="2.8" class="${dot}"/>
    <text x="19" y="18" class="label">${title}</text>
    ${label(tight ? 11 : w-10,tight ? 40 : 21,temp(z.cur),"zone-current",tight ? "start" : "end")}
    ${label(w-10,tight ? 40 : 37,"Цель "+temp(z.set),"micro","end")}
    ${label(11,tight ? 56 : 37,state,"micro")}
    ${spark(chart.points, {w:w-22, h:h-graphTop-17, pad:3, color:"heat", ref:chart.target,
      spans:chart.spans, embedded:{x:11, y:graphTop, id:`bn-plan-spark-${i}`}})}
    ${Number.isFinite(z.pow) ? `<rect x="11" y="${h-10}" width="${w-22}" height="2.5" rx="1.25" class="zone-bar"/>
      <rect x="11" y="${h-10}" width="${(w-22)*z.pow/100}" height="2.5" rx="1.25" class="zone-pwm"/>` : ""}
  </g>`;
  return node("zone-"+i,z.name+". "+temp(z.cur)+". "+state,body,"",chart.action);
}
const desktopFloor = {left:68,right:1116,sup:409,ret:441};
const desktopWidth = zones => Math.max(1160,148*zones+112);
const mobileFloor = {top:394,sup:23,ret:53,step:112};
const mobileFloorBottom = d => mobileFloor.top+d.zones.length*mobileFloor.step+9;
function manifoldDesktop(d) {
  const {left,right,sup,ret} = desktopFloor;
  const far=right+desktopWidth(d.zones.length)-1160;
  const step=(far-left)/Math.max(1,d.zones.length);
  const base=node("manifold","Гребёнки. "+railStatus(d),
    `<rect x="48" y="388" width="${far-29}" height="241" rx="16" class="plate hit"/>`);
  let behind="";
  const zones=d.zones.map((zone,i) => {
    const x=left+(i+.5)*step, w=step-27, inlet=x-23, outlet=x+23;
    const open=zoneFlow(d,zone);
    // Участок подачи проходит за обратной гребёнкой, без точки соединения.
    behind+=path(`M${inlet} ${sup} V${ret-3}`,"feed branch",open);
    return path(`M${inlet} ${ret+7} V473`,"feed branch",open)
      + path(`M${outlet} 473 V${ret}`,"ret branch",open)
      + `<g >${fitting(inlet,sup+13,0,"feed",open)}${fitting(outlet,ret+10,180,"return",open)}</g>`
      + roomCard(d,zone,i,x-w/2,473,w,134);
  }).join("");
  return base+`<g >${[94,(left+far)/2,far-24].map(x => bracket(x,(sup+ret)/2)).join("")}</g>`
    +behind+`<g class="${d.floorFlow ? "" : "stopped"}">
      ${rail(left,sup,far,sup,"supply")}${rail(left,ret,far,ret,"return")}
    </g>`+zones;
}
function manifoldMobile(d) {
  const {top,sup,ret,step}=mobileFloor, bottom=mobileFloorBottom(d);
  const base=node("manifold","Гребёнки. "+railStatus(d),
    `<rect x="11" y="${top-11}" width="54" height="${bottom-top+22}" rx="12" class="plate hit"/>`);
  let behind="";
  const zones=d.zones.map((zone,i) => {
    const y=top+43+i*step, inlet=y-5, outlet=y+29, open=zoneFlow(d,zone);
    behind+=path(`M${sup} ${inlet} H${ret-3}`,"feed branch",open);
    return path(`M${ret+7} ${inlet} H96`,"feed branch",open)
      +path(`M96 ${outlet} H${ret}`,"ret branch",open)
      +`<g >${fitting(36,inlet,-90,"feed",open)}${fitting(66,outlet,90,"return",open)}</g>`
      +roomCard(d,zone,i,96,y-23,288,101);
  }).join("");
  return base+`<g >${[top+14,(top+bottom)/2,bottom-14].map(y => bracket((sup+ret)/2,y,90)).join("")}</g>`
    +behind+`<g class="${d.floorFlow ? "" : "stopped"}">
      ${rail(sup,top,sup,bottom,"supply")}${rail(ret,top,ret,bottom,"return")}
    </g>`+zones;
}
function desktop(d) {
  const schedule = d.recFrom ? d.recMode+" · "+d.recFrom+"–"+d.recTo : "";
  const {left,sup,ret} = desktopFloor;
  const width=desktopWidth(d.zones.length);
  return `<svg class="heat-plan" viewBox="0 0 ${width} 640" style="width:${width/11.6}%" aria-label="Гидравлическая схема. Выберите узел, чтобы увидеть его состояние.">
    ${defs()}
    ${label(44,40,"Источник тепла","region")}
    ${label(598,40,"Бойлер косвенного нагрева","region")}
    ${outside(d,1026,24)}
    ${path("M559 296 Q559 308 547 308 H118","ret",d.tankFlow,[[489,308,180]])}
    ${path("M600 203 H571 Q559 203 559 215 V296","ret",d.tankFlow,[[559,247,90]])}
    ${path(`M${left} ${ret} H46 Q32 ${ret} 32 ${ret-14} V322 Q32 308 46 308 H118`,"ret",d.floorFlow,[[32,367,-90]])}
    ${path("M118 308 V272","ret",d.primaryFlow)}
    ${path(`M308 124 V294 C325 294 325 322 308 322 V343 Q308 356 295 356 H70 Q55 356 55 371 V396 Q55 ${sup} ${left} ${sup}`,
      "feed",d.floorFlow,[[308,236,90],[171,356,180]])}
    ${path("M192 124 H308","feed",d.primaryFlow,[[267,124,0]])}
    ${path("M308 124 H600","feed",d.tankFlow,[[516,124,0]])}
    ${path("M717 66 V64 Q717 56 725 56 H940 Q954 56 954 70 V102","hw",d.recFlow,[[857,56,0]])}
    ${path("M930 166 H902 Q890 166 890 178 Q890 190 878 190 H755","rec",d.recFlow,[[792,190,180]])}
    ${path("M897 279 H719 Q705 279 705 269 V265","cw",false,[[815,279,180]])}
    <circle cx="118" cy="308" r="3" fill="var(--cold)" opacity="${d.primaryFlow ? .88 : .43}"/>
    <circle cx="897" cy="279" r="3" fill="var(--cold)"/>
    ${label(850,267,"Ввод ХВС","small","middle")}
    ${label(892,46,"Горячая вода","small","middle")}
    ${label(329,174,"Трёхходовой клапан","small")}
    ${label(329,189,valveState(d),"micro")}
    ${label(209,328,d.delta == null ? "ΔT —" : "ΔT "+temp(d.delta)+"C","small")}
    ${manifoldDesktop(d)}
    ${boiler(d,43,91)}
    ${tank(d,600,66)}
    ${taps(d,930,102)}
    ${label(1015,213,schedule,"small","middle")}
    ${valve(d,308,124)}
    ${pump(d,"pumpBoiler",439,124,1,[439,153])}
    ${pump(d,"pumpFloor",220,356,1,[220,382])}
    ${pump(d,"pumpRec",846,190,.88,[846,214])}
    ${sensor(d,"sup",234,124,"Подача")}
    ${sensor(d,"ret",118,285,"Обратка","right")}
  </svg>`;
}
function handheld(d) {
  const bottom=mobileFloorBottom(d);
  const {top,sup,ret}=mobileFloor;
  return `<svg class="heat-plan" viewBox="0 0 400 ${bottom+38}" aria-label="Гидравлическая схема. Выберите узел, чтобы увидеть его состояние.">
    ${defs()}
    ${label(19,31,"Источник тепла","region")}
    ${outside(d,274,19)}
    ${path("M253 166 H231 Q222 166 222 175 V221 Q222 232 207 232","ret",d.tankFlow,[[222,199,90]])}
    ${path(`M${ret} ${top} V386 Q${ret} 375 65 375 H193 Q207 375 207 361 V232`,"ret",d.floorFlow,[[207,309,-90]])}
    ${path("M207 232 H83 Q71 232 71 220 V190","ret",d.primaryFlow,[[152,232,180]])}
    ${path(`M163 90 V201 Q163 215 149 215 H36 Q${sup} 215 ${sup} 228 V${top}`,"feed",d.floorFlow,[[117,215,180],[23,364,90]])}
    ${path("M122 90 H163","feed",d.primaryFlow)}
    ${path("M163 90 H237 Q243 90 243 95 Q243 111 253 111","feed",d.tankFlow)}
    ${path("M335 70 V61 Q335 54 343 54 H372 Q382 54 382 64 V259 Q382 271 370 271 H254 V283","hw",d.recFlow,[[382,123,90]])}
    ${path("M236 327 H226 Q215 327 215 315 V252 Q215 240 227 240 H358 Q370 240 370 228 V168 Q370 157 361.5 157",
      "rec",d.recFlow,[[334,240,0]])}
    ${path("M271 223 H319 Q326.5 223 326.5 214 V209.3","cw",false,[[298,223,0]])}
    <circle cx="207" cy="232" r="2.8" fill="var(--cold)" opacity="${d.primaryFlow ? .88 : .43}"/>
    <circle cx="271" cy="223" r="2.5" fill="var(--cold)"/>
    ${label(264,226,"ХВС","micro","end")}
    ${boiler(d,20,68,.68)}
    ${tank(d,253,70,.7)}
    ${label(252,60,"Бойлер","small")}
    ${valve(d,163,90,.78)}
    ${label(154,119,"Клапан","micro","end")}
    ${pump(d,"pumpBoiler",212,90,.72,[209,130])}
    ${pump(d,"pumpFloor",23,321,.78,[40,325,"Насос пола","start"])}
    ${taps(d,236,283,.70)}
    ${pump(d,"pumpRec",304,240,.72,[304,259])}
    ${sensor(d,"sup",139,90,"Подача")}
    ${sensor(d,"ret",96,232,"Обратка","below")}
    ${label(145,272,d.delta == null ? "ΔT —" : "ΔT "+temp(d.delta)+"C","small")}
    ${manifoldMobile(d)}
  </svg>`;
}

return (ctx, {compact, hist, interactive}) => {
  const data=readPlan(ctx,hist,interactive);
  return `${style}<div class="heat-plan-wrap">${compact ? handheld(data) : desktop(data)}</div>
    <div class="heat-plan-legend">
      <span><i style="color:var(--heat)"></i>Подача</span><span><i style="color:var(--cold)"></i>Обратка</span>
      <span><i style="color:var(--warn)"></i>Горячая вода</span><span class="rec"><i style="color:var(--accent)"></i>Рециркуляция</span>
      <span class="cw"><i style="color:var(--cold)"></i>ХВС</span>
    </div>`;
};
})();
