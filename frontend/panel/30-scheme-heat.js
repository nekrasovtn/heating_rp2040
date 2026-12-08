/* ================================================================== общие детали схем (объём, анимация) */
const SCH_CSS = `<style>
  .sch{width:100%;height:auto;display:block;overflow:visible}
  .sch text{font-family:inherit;fill:var(--ink)} .sch .lbl{font-size:11px;fill:var(--muted)} .sch .cap{font-size:10px;fill:var(--muted);letter-spacing:.08em;text-transform:uppercase;font-weight:700}
  .sch .pc{fill:none;stroke:color-mix(in srgb,var(--ink) 14%,transparent);stroke-linecap:round;stroke-linejoin:round}
  .sch .pb{fill:none;stroke:var(--solid);stroke-linecap:round;stroke-linejoin:round}
  .sch .pf{fill:none;stroke-linecap:round;stroke-linejoin:round;transition:opacity .6s}
  .sch .pf.off{opacity:.28}
  .sch .pp{fill:none;stroke:#fff;stroke-opacity:.85;stroke-linecap:round;stroke-dasharray:.1 16;animation:bnflow 1.25s linear infinite}
  .sch .pp.fast{animation-duration:.8s}
  @keyframes bnflow{to{stroke-dashoffset:-16.1}}
  .sch .sup{stroke:var(--heat)} .sch .ret{stroke:var(--cold)} .sch .dhw{stroke:color-mix(in srgb,var(--heat) 65%,var(--warn))} .sch .wat{stroke:var(--cold)} .sch .drn{stroke:color-mix(in srgb,var(--muted) 70%,var(--cold))}
  .sch .unit{stroke:color-mix(in srgb,var(--ink) 10%,transparent);stroke-width:1}
  .sch .shadow{fill:#000;opacity:.12;filter:blur(6px)}
  .sch .on .halo{opacity:.55} .sch .halo{opacity:0;transition:opacity .8s}
  .sch .uname{font-size:13px;font-weight:750} .sch .ustate{font-size:11.5px;fill:var(--muted)} .sch .on .ustate{fill:var(--heat);font-weight:700}
  .sch .big{font-size:20px;font-weight:800} .sch .mid{font-size:15px;font-weight:800} .sch .tval{font-size:12.5px;font-weight:750}
  .sch .coilw{fill:none;stroke-width:3;stroke-linecap:round;stroke:color-mix(in srgb,var(--muted) 45%,transparent);transition:stroke .8s}
  .sch .on .coilw{stroke:var(--heat)}
  .sch .on .glow{animation:bnglow 2.4s ease-in-out infinite}
  @keyframes bnglow{50%{opacity:.45}}
  .sch .imp{transform-box:fill-box;transform-origin:center}
  .sch .pump.on .imp{animation:bnspin 1.1s linear infinite}
  @keyframes bnspin{to{transform:rotate(360deg)}}
  .sch .pump .ring{fill:none;stroke-width:2;stroke:color-mix(in srgb,var(--ink) 12%,transparent);transition:stroke .5s}
  .sch .pump.on .ring{stroke:var(--accent)}
  .sch .pump .blades{fill:color-mix(in srgb,var(--muted) 60%,transparent)} .sch .pump.on .blades{fill:var(--accent)}
  .sch .wave{animation:bnwave 6s linear infinite} @keyframes bnwave{to{transform:translateX(-60px)}}
  .sch .bub{animation:bnbub 3.2s ease-in infinite;opacity:0} .sch .bub:nth-child(2){animation-delay:1.1s} .sch .bub:nth-child(3){animation-delay:2.1s} .sch .bub:nth-child(4){animation-delay:.6s}
  @keyframes bnbub{0%{transform:translateY(0);opacity:0}15%{opacity:.7}100%{transform:translateY(-90px);opacity:0}}
  .sch .zrow{cursor:pointer} .sch .zrow .zbox{stroke:color-mix(in srgb,var(--ink) 9%,transparent)} .sch .zrow.on .zbox{stroke:color-mix(in srgb,var(--heat) 50%,transparent)}
  .sch .zrow.off{opacity:.55} .sch .zname{font-size:13px;font-weight:700} .sch .zsub{font-size:10.5px;fill:var(--muted)} .sch .ztemp{font-size:16px;font-weight:800} .sch .zset{font-size:10.5px;fill:var(--muted)}
  .sch .loop{fill:none;stroke-width:2;stroke-linecap:round;stroke:color-mix(in srgb,var(--muted) 35%,transparent);transition:stroke .8s} .sch .zrow.on .loop{stroke:var(--heat)}
  .sch .head{fill:color-mix(in srgb,var(--muted) 30%,var(--solid));stroke:color-mix(in srgb,var(--ink) 12%,transparent)} .sch .zrow.on .head,.sch .head.on{fill:var(--heat)}
  .sch .media{transition:opacity .6s} .sch .lcd{fill:#1d2a22} .sch .lcdt{font:700 12px ui-monospace,Menlo,Consolas,monospace;fill:#b9f5c8;letter-spacing:.06em}
  .sch .drip{animation:bndrip 1.4s linear infinite} @keyframes bndrip{0%{transform:translateY(0);opacity:0}20%{opacity:.8}100%{transform:translateY(22px);opacity:0}}
  .sch .rise{animation:bnrise 2.6s linear infinite} @keyframes bnrise{to{transform:translateY(-140px)}}
  .anim-off .sch *{animation:none!important} .anim-soft .sch .pp{animation-duration:2.4s} .anim-soft .sch .bub,.anim-soft .sch .rise{display:none}
</style>`;
let SID = 0;
/** Общие градиенты: объём корпуса, металл, вода, стекло. id уникальны на каждую схему. */
function schDefs(p) {
  return `<defs>
    <linearGradient id="${p}u" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:color-mix(in srgb,var(--solid) var(--hlp,70%),#fff)"/><stop offset=".55" style="stop-color:var(--solid)"/><stop offset="1" style="stop-color:color-mix(in srgb,var(--solid) 88%,var(--ink))"/></linearGradient>
    <linearGradient id="${p}m" x1="0" y1="0" x2="1" y2="0"><stop offset="0" style="stop-color:color-mix(in srgb,var(--muted) 30%,var(--solid))"/><stop offset=".45" style="stop-color:color-mix(in srgb,var(--solid) var(--hlp,70%),#fff)"/><stop offset="1" style="stop-color:color-mix(in srgb,var(--muted) 40%,var(--solid))"/></linearGradient>
    <linearGradient id="${p}g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".25" stop-color="#fff" stop-opacity=".35"/><stop offset=".4" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <linearGradient id="${p}w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--heat)" stop-opacity=".95"/><stop offset="1" style="stop-color:var(--cold)" stop-opacity=".9"/></linearGradient>
    <linearGradient id="${p}c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:color-mix(in srgb,var(--cold) 55%,#fff)"/><stop offset="1" style="stop-color:var(--cold)"/></linearGradient>
    <radialGradient id="${p}h"><stop offset="0" style="stop-color:var(--heat)" stop-opacity=".55"/><stop offset="1" style="stop-color:var(--heat)" stop-opacity="0"/></radialGradient>
    <radialGradient id="${p}hc"><stop offset="0" style="stop-color:var(--cold)" stop-opacity=".45"/><stop offset="1" style="stop-color:var(--cold)" stop-opacity="0"/></radialGradient>
    <radialGradient id="${p}pb" cx=".35" cy=".3" r=".8"><stop offset="0" style="stop-color:color-mix(in srgb,var(--solid) var(--hlp,70%),#fff)"/><stop offset="1" style="stop-color:color-mix(in srgb,var(--solid) 85%,var(--ink))"/></radialGradient>
    <pattern id="${p}beads" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="3.5" cy="3.5" r="2.2" fill="#fff" fill-opacity=".28"/></pattern>
    <clipPath id="${p}tk"><rect x="0" y="0" width="100" height="180" rx="44"/></clipPath>
  </defs>`;
}
/** Труба: кожух, цветная жила и бегущие капли потока; bridge - разрыв на пересечении. */
function pipe(d, kind, on, {w = 6, bridge = false, fast = false} = {}) {
  return `${bridge ? `<path d="${d}" class="pb" stroke-width="${w + 8}"/>` : ""}<path d="${d}" class="pc" stroke-width="${w + 4}"/><path d="${d}" class="pf ${kind} ${on ? "" : "off"}" stroke-width="${w}"/>${on ? `<path d="${d}" class="pp ${fast ? "fast" : ""}" stroke-width="${Math.max(2.4, w - 2.5)}"/>` : ""}`;
}
function pumpG(p, x, y, on, label = "", r = 15) {
  const b = [0, 90, 180, 270].map(a => `<path d="M0 0 C${r * .25} ${-r * .2},${r * .55} ${-r * .35},${r * .62} ${-r * .05} L${r * .1} ${r * .08}Z" transform="rotate(${a})"/>`).join("");
  return `<g class="pump ${on ? "on" : ""}" transform="translate(${x},${y})">
    <ellipse cx="0" cy="${r + 4}" rx="${r}" ry="3.5" class="shadow"/>
    <circle r="${r}" fill="url(#${p}pb)" class="unit"/><circle r="${r - 3}" class="ring"/>
    <g class="imp"><g class="blades">${b}</g><circle r="2.6" fill="var(--solid)"/></g>
    ${label ? `<text y="${r + 18}" text-anchor="middle" class="lbl">${label}</text>` : ""}</g>`;
}

/* ================================================================== схема отопления */
function heatingScheme(ctx, {compact = false, id = "hs"} = {}) {
  const H = k => ctx.H(k), p = id;
  const pumpFloor = ctx.on(H("binary_sensor/Насос: тёплый пол 1")), pumpBoiler = ctx.on(H("binary_sensor/Насос: бойлер 2"));
  const pumpRec = ctx.on(H("binary_sensor/Насос: рециркуляция ГВС 3")), prio = ctx.on(H("binary_sensor/Бойлер: приоритет активен 4"));
  const demand = ctx.on(H("binary_sensor/Котёл: запрос тепла 6")), charging = ctx.on(H("binary_sensor/Бойлер: идёт зарядка 5"));
  const sup = ctx.num(H("sensor/Подача (общая)")), ret = ctx.num(H("sensor/Обратка (общая)"));
  const out = ctx.num(H("sensor/K1 Улица: температура")), sun = ctx.num(H("sensor/K2 Солнце: индекс"));
  const tank = ctx.num(H("sensor/Boiler Бойлер: температура"));
  const bc = ctx.st(H("climate/Boiler Бойлер")), tankSet = bc ? +bc.attributes.temperature : null;
  const power = ctx.txt(H("select/Счётчик энергии: мощность котла"));
  const zones = ctx.zones().map(z => ctx.zone(z));
  const floorFlow = pumpFloor && !prio, dhwFlow = pumpBoiler || prio, anyFlow = floorFlow || dhwFlow;
  const T = v => (v == null ? "—" : fmt(v, 1) + "°");
  const boiler = (x, y, s = 1) => `<g class="boiler ${demand ? "on" : ""}" transform="translate(${x},${y}) scale(${s})">
      <ellipse cx="65" cy="214" rx="58" ry="7" class="shadow"/>
      <circle cx="65" cy="110" r="90" fill="url(#${p}h)" class="halo glow"/>
      <rect width="130" height="210" rx="22" fill="url(#${p}u)" class="unit"/>
      <text x="65" y="30" text-anchor="middle" class="uname">Котёл</text>
      <rect x="22" y="44" width="86" height="96" rx="14" fill="color-mix(in srgb,var(--ink) 6%,var(--solid))" class="unit"/>
      <path d="M36 62 h58 v12 h-58 v12 h58 v12 h-58 v12 h58 v12 h-58" class="coilw glow"/>
      <circle cx="104" cy="158" r="4" fill="${demand ? "var(--heat)" : "color-mix(in srgb,var(--muted) 50%,transparent)"}"/>
      <text x="65" y="166" text-anchor="middle" class="ustate">${demand ? "греет" : "ожидание"}</text>
      <text x="65" y="186" text-anchor="middle" class="lbl">${esc(power || "электрокотёл")}</text></g>`;
  const tankG = (x, y, s = 1) => {
    const lvl = tank == null ? 0.5 : clamp((tank - 15) / 55, 0.12, 1);
    const wy = 180 - 180 * lvl;
    return `<g class="tank ${charging || dhwFlow ? "on" : ""}" transform="translate(${x},${y}) scale(${s})" data-nav="boiler" style="cursor:pointer">
      <ellipse cx="50" cy="186" rx="44" ry="6" class="shadow"/>
      <rect width="100" height="180" rx="44" fill="url(#${p}u)" class="unit"/>
      <g clip-path="url(#${p}tk)">
        <rect x="0" y="${wy}" width="100" height="${180 - wy}" fill="url(#${p}w)" opacity=".55"/>
        <path class="wave" d="M0 ${wy} q15 -5 30 0 t30 0 t30 0 t30 0 t30 0 V180 H0Z" fill="var(--heat)" opacity=".18"/>
        <g opacity="${charging ? 1 : 0}"><circle class="bub" cx="30" cy="170" r="3" fill="#fff"/><circle class="bub" cx="58" cy="172" r="2.4" fill="#fff"/><circle class="bub" cx="72" cy="168" r="2" fill="#fff"/><circle class="bub" cx="44" cy="174" r="2.6" fill="#fff"/></g>
        <path d="M22 120 q14 -10 28 0 t28 0 M22 136 q14 -10 28 0 t28 0 M22 152 q14 -10 28 0 t28 0" class="coilw" opacity=".9"/>
      </g>
      <rect x="10" y="14" width="22" height="152" rx="11" fill="url(#${p}g)" opacity=".55"/>
      <text x="50" y="34" text-anchor="middle" class="uname">Бойлер</text>
      <text x="50" y="70" text-anchor="middle" class="big">${T(tank)}</text>
      <text x="50" y="88" text-anchor="middle" class="lbl">${tankSet != null ? `уставка ${fmt(tankSet, 0)}°` : ""}</text></g>`;
  };
  const valveG = (x, y, up = true) => `<g transform="translate(${x},${y})"><circle r="15" fill="url(#${p}pb)" class="unit"/><path d="M-9 -6 L0 0 L-9 6Z M9 -6 L0 0 L9 6Z M-6 ${up ? -9 : 9} L0 0 L6 ${up ? -9 : 9}Z" fill="color-mix(in srgb,var(--muted) 70%,transparent)"/><circle r="3" fill="${prio ? "var(--warn)" : "var(--accent)"}"/></g>`;
  const weatherG = (x, y) => `<g transform="translate(${x},${y})" data-nav="climate" style="cursor:pointer"><rect width="150" height="64" rx="16" fill="url(#${p}u)" class="unit"/>
      ${sun != null && sun > 0.05 ? `<circle cx="28" cy="32" r="10" fill="var(--warn)" opacity=".85"/>` : `<path d="M16 40h22a7 7 0 0 0 1-14 10 10 0 0 0-19 3 6 6 0 0 0-4 11Z" fill="color-mix(in srgb,var(--muted) 45%,transparent)"/>`}
      <text x="54" y="32" class="mid">${T(out)}</text><text x="54" y="48" class="lbl">улица${sun != null && sun > 0.05 ? ` · солнце ${fmt(sun * 100, 0)} %` : ""}</text></g>`;
  const tap = (x, y) => `<g transform="translate(${x},${y})"><path d="M0 0h14a6 6 0 0 1 6 6v6" fill="none" stroke="var(--muted)" stroke-width="4" stroke-linecap="round"/>${pumpRec ? `<circle class="drip" cx="20" cy="16" r="2.2" fill="var(--cold)"/>` : ""}</g>`;
  const zrow = (z, x, y, wz) => {
    const st = z.mode === "off" ? "off" : z.real ? "on" : "idle", pw = clamp(z.pow || 0, 0, 100);
    return `<g class="zrow ${st}" transform="translate(${x},${y})" data-act="zone" data-zone="${z.n}">
      <rect class="zbox" width="${wz}" height="44" rx="14" fill="url(#${p}u)"/>
      <path class="loop" d="M12 12 h22 v5 h-22 v5 h22 v5 h-22 v5 h22"/>
      <text x="46" y="19" class="zname">${esc(z.name)}</text>
      <text x="46" y="34" class="zsub">${st === "off" ? "выключена" : st === "on" ? `греет · ${fmt(pw, 0)} %` : "ожидание"}${z.floorV != null && z.airV != null ? ` · пол ${fmt(z.floorV, 1)}°` : ""}</text>
      <text x="${wz - 12}" y="21" class="ztemp" text-anchor="end">${T(z.cur)}</text>
      <text x="${wz - 12}" y="35" class="zset" text-anchor="end">→ ${T(z.set)}</text>
      <rect x="46" y="39" width="${wz - 60}" height="2.5" rx="1.2" fill="var(--line)"/><rect x="46" y="39" width="${((wz - 60) * pw / 100).toFixed(1)}" height="2.5" rx="1.2" fill="var(--heat)"/></g>`;
  };
  if (!compact) {
    const n = Math.max(zones.length, 1), gap = 54, zTop = 22, MS = 572, MR = 600, ZX = 640, WZ = 340;
    const zc = i => zTop + i * gap + 22, ys = 180, yr = Math.max(320, zc(n - 1) + 30);
    const sTop = Math.min(ys, zc(0) - 7), sBot = Math.max(ys, zc(n - 1) - 7), rTop = zc(0) + 7, rBot = Math.max(yr, zc(n - 1) + 7);
    const Hh = Math.max(zTop + n * gap + 20, yr + 60, 380);
    const zp = zones.map((z, i) => { const on = z.mode !== "off" && floorFlow && z.real;
      return pipe(`M${MS} ${zc(i) - 7}H${ZX}`, "sup", on, {w: 4}) + pipe(`M${ZX} ${zc(i) + 7}H${MR}`, "ret", on, {w: 4}) +
        `<circle cx="${MS}" cy="${zc(i) - 7}" r="5" class="head ${on ? "on" : ""}"/>`; }).join("");
    return `<svg class="sch" viewBox="0 0 1000 ${Hh}" xmlns="http://www.w3.org/2000/svg">${SCH_CSS}${schDefs(p)}
      ${weatherG(400, 250)}
      ${pipe(`M250 200H200V${yr}H170`, "ret", dhwFlow)}
      ${pipe(`M${MR} ${rBot}V${yr}H170`, "ret", floorFlow)}
      ${pipe("M170 180H215", "sup", demand || anyFlow, {fast: true})}
      ${pipe("M230 165V90H250", "dhw", dhwFlow)}
      ${pipe(`M245 180H${MS}`, "sup", floorFlow, {bridge: true})}
      ${pipe("M350 54H470M470 84H350", "dhw", pumpRec, {w: 4})}
      <rect x="${MS - 9}" y="${sTop - 14}" width="18" height="${sBot - sTop + 28}" rx="8" fill="url(#${p}m)" class="unit"/>
      <rect x="${MR - 9}" y="${rTop - 14}" width="18" height="${rBot - rTop + 28}" rx="8" fill="url(#${p}m)" class="unit"/>
      ${zp}
      ${boiler(40, 130)}
      ${valveG(230, 180)}
      ${prio ? `<text x="258" y="226" class="lbl" fill="var(--warn)">приоритет ГВС</text>` : ""}
      ${tankG(250, 24)}
      ${pumpG(p, 230, 126, pumpBoiler)}
      ${pumpG(p, 430, 69, pumpRec, "", 12)}${tap(476, 62)}<text x="476" y="100" class="lbl">ГВС в дом</text>
      ${pumpG(p, 470, 180, pumpFloor, "тёплый пол")}
      <text x="176" y="160" class="lbl">подача</text><text x="176" y="174" class="tval" fill="var(--heat)">${T(sup)}</text>
      <text x="${MR + 16}" y="${yr + 4}" class="tval" fill="var(--cold)">${T(ret)}</text><text x="${MR + 16}" y="${yr + 18}" class="lbl">обратка</text>
      <text x="${MS - 10}" y="${sTop - 22}" class="cap">коллектор</text>
      ${zones.map((z, i) => zrow(z, ZX, zTop + i * gap, WZ)).join("")}
    </svg>`;
  }
  // телефон: котёл и бойлер сверху, зоны списком
  const n = Math.max(zones.length, 1), gap = 52, top = 250, W = 420;
  const zc = i => top + i * gap + 22, Hh = top + n * gap + 14;
  const zp = zones.map((z, i) => { const on = z.mode !== "off" && floorFlow && z.real;
    return pipe(`M30 ${zc(i) - 7}H72`, "sup", on, {w: 4}) + pipe(`M72 ${zc(i) + 7}H50`, "ret", on, {w: 4}); }).join("");
  return `<svg class="sch" viewBox="0 0 ${W} ${Hh}" xmlns="http://www.w3.org/2000/svg">${SCH_CSS}${schDefs(p)}
    ${pipe("M262 148V196H122V150H100", "ret", dhwFlow)}
    ${pipe(`M50 ${zc(n - 1) + 7}V196H122`, "ret", floorFlow)}
    ${pipe("M100 60H140", "sup", demand || anyFlow, {fast: true})}
    ${pipe("M160 60H262", "dhw", dhwFlow)}
    ${pipe(`M150 75V218H30V${zc(n - 1) - 7}`, "sup", floorFlow, {bridge: true})}
    <rect x="21" y="${zc(0) - 20}" width="18" height="${zc(n - 1) - zc(0) + 26}" rx="8" fill="url(#${p}m)" class="unit"/>
    <rect x="41" y="${zc(0) - 6}" width="18" height="${zc(n - 1) - zc(0) + 26}" rx="8" fill="url(#${p}m)" class="unit"/>
    ${zp}
    ${boiler(14, 18, 0.66)}
    ${valveG(150, 60, false)}
    ${tankG(262, 8, 0.78)}
    ${pumpG(p, 210, 60, pumpBoiler, "", 12)}
    ${pumpG(p, 92, 218, pumpFloor, "", 12)}
    <text x="102" y="48" class="tval" fill="var(--heat)">${T(sup)}</text><text x="170" y="214" class="tval" fill="var(--cold)">${T(ret)}</text>
    <text x="410" y="236" text-anchor="end" class="lbl">улица ${T(out)}</text>
    ${zones.map((z, i) => zrow(z, 72, top + i * gap, W - 82)).join("")}
  </svg>`;
}
