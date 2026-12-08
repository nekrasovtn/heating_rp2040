/* ================================================================== схема отопления: три вида */
function heatData(ctx) {
  const H = k => ctx.H(k);
  const d = {
    pumpFloor: ctx.on(H("binary_sensor/Насос: тёплый пол 1")), pumpBoiler: ctx.on(H("binary_sensor/Насос: бойлер 2")),
    pumpRec: ctx.on(H("binary_sensor/Насос: рециркуляция ГВС 3")), prio: ctx.on(H("binary_sensor/Бойлер: приоритет активен 4")),
    demand: ctx.on(H("binary_sensor/Котёл: запрос тепла 6")), charging: ctx.on(H("binary_sensor/Бойлер: идёт зарядка 5")),
    sup: ctx.num(H("sensor/Подача (общая)")), ret: ctx.num(H("sensor/Обратка (общая)")),
    out: ctx.num(H("sensor/K1 Улица: температура")), sun: ctx.num(H("sensor/K2 Солнце: индекс")),
    tank: ctx.num(H("sensor/Boiler Бойлер: температура")), power: ctx.txt(H("select/Счётчик энергии: мощность котла")),
    zones: ctx.zones().map(z => ctx.zone(z)),
  };
  d.recMode = ctx.txt(H("select/Рециркуляция: режим"));
  d.recFrom = (ctx.txt(H("time/Рециркуляция: начало")) || "").slice(0, 5); d.recTo = (ctx.txt(H("time/Рециркуляция: конец")) || "").slice(0, 5);
  const bc = ctx.st(H("climate/Boiler Бойлер"));
  d.tankSet = bc && bc.attributes.temperature != null ? +bc.attributes.temperature : null;
  d.floorFlow = d.pumpFloor && !d.prio; d.dhwFlow = d.pumpBoiler || d.prio; d.any = d.floorFlow || d.dhwFlow || d.demand;
  d.tankPct = d.tank != null && d.tankSet ? clamp(d.tank / d.tankSet * 100, 0, 100) : null;
  d.tankState = d.charging || d.dhwFlow ? "греется" : "готов";
  d.heating = d.zones.filter(z => z.real && z.mode !== "off").length;
  return d;
}
function zst(z) { return z.mode === "off" ? "off" : z.real ? "on" : "idle"; }
function zsub(z) { const s = zst(z); return s === "off" ? "выключена" : s === "on" ? `греет · ${fmt(clamp(z.pow || 0, 0, 100), 0)} %` : "ожидание"; }
function heatingScheme(ctx, {compact = false, kind = "flow"} = {}) {
  const d = heatData(ctx);
  const f = kind === "plan" ? (compact ? hsPlanC : hsPlan) : kind === "tiles" ? (compact ? hsTilesC : hsTiles) : (compact ? hsFlowC : hsFlow);
  return f(d);
}
/* --- общие элементы «Потока» */
function nodeBoiler(d, x, y, r = 48) {
  return `<g transform="translate(${x},${y})">${d.demand ? `<circle r="${r + 8}" class="halo H"/>` : ""}<circle r="${r}" class="bg ${d.demand ? "on" : ""}"/>
    <g style="stroke:${d.demand ? "var(--heat)" : "var(--muted)"}" transform="scale(${r / 48})">${ICONS_S.bolt}</g></g>`;
}
function nodeTank(d, x, y, r = 48) {
  return `<g transform="translate(${x},${y})" data-nav="boiler" class="hot"><circle r="${r}" class="bg ${d.dhwFlow ? "on" : ""}"/>${ringS(r - 8, d.tankPct, "var(--heat)", 6)}
    <text y="4" text-anchor="middle" class="v">${T1(d.tank)}</text><text y="20" text-anchor="middle" class="l">${d.tankSet != null ? `из ${fmt(d.tankSet, 0)}°` : ""}</text></g>`;
}
function nodePump(d, x, y, r = 48) {
  return `<g transform="translate(${x},${y})">${d.floorFlow ? `<circle r="${r + 8}" class="halo A"/>` : ""}<circle r="${r}" class="bg"/>
    <circle r="${r * .46}" fill="none" style="stroke:color-mix(in srgb,var(--accent) 28%,transparent)" stroke-width="2"/>${impeller(d.pumpFloor, "var(--accent)", r / 48)}</g>`;
}
function roomChip(z, x, y, w) {
  const s = zst(z);
  return `<g transform="translate(${x},${y})" data-act="zone" class="hot" style="${s === "off" ? "opacity:.55" : ""}"><rect width="${w}" height="48" rx="24" class="bg ${s === "on" ? "on" : ""}"/>
    <circle cx="24" cy="24" r="6" style="fill:${s === "on" ? "var(--heat)" : "color-mix(in srgb,var(--muted) 45%,transparent)"}"/>
    <text x="40" y="21" class="n">${esc(z.name)}</text><text x="40" y="37" class="l">${zsub(z)}${z.floorV != null && z.airV != null ? ` · пол ${fmt(z.floorV, 1)}°` : ""}</text>
    <text x="${w - 18}" y="23" text-anchor="end" class="v">${T1(z.cur)}</text><text x="${w - 18}" y="38" text-anchor="end" class="l">→ ${T1(z.set)}</text></g>`;
}
/* --- А «Поток», компьютер */
function hsFlow(d) {
  const n = Math.max(d.zones.length, 1), colH = n * 62 - 14, Hh = Math.max(420, colH + 60);
  const vy = Math.round(Hh / 2), tankY = 100, floorY = Hh - 120, BX = 120, VX = 330, NX = 520, RX = 712, RW = 252;
  const top = Math.round((Hh - colH) / 2);
  const rooms = d.zones.map((z, i) => {
    const ry = top + i * 62 + 24, on = d.floorFlow && z.real && z.mode !== "off";
    return fl(`M${NX + 48} ${floorY} C ${NX + 120} ${floorY}, ${RX - 72} ${ry}, ${RX} ${ry}`, "H", on);
  }).join("");
  return `<svg class="bs" viewBox="0 0 1000 ${Hh}">${BS_CSS}
    ${weatherChip(36, 24, d.out, d.sun)}
    ${fl(`M${BX + 48} ${vy} H${VX - 14}`, "H", d.any, {fast: true})}
    ${fl(`M${VX + 14} ${vy} C ${VX + 80} ${vy}, ${NX - 110} ${tankY}, ${NX - 48} ${tankY}`, "D", d.dhwFlow)}
    ${fl(`M${VX + 14} ${vy} C ${VX + 80} ${vy}, ${NX - 110} ${floorY}, ${NX - 48} ${floorY}`, "H", d.floorFlow)}
    ${rooms}
    ${nodeBoiler(d, BX, vy)}
    <text x="${BX}" y="${vy + 76}" text-anchor="middle" class="n">Котёл</text><text x="${BX}" y="${vy + 92}" text-anchor="middle" class="l">${esc(d.power || "")}${d.power ? " · " : ""}${d.demand ? "греет" : "ожидание"}</text>
    <text x="${BX + 66}" y="${vy - 12}" class="v hc">${T1(d.sup)}</text><text x="${BX + 66}" y="${vy + 24}" class="l">обратка ${T1(d.ret)}</text>
    <g transform="translate(${VX},${vy})"><circle r="14" class="bg"/><path class="ic" style="stroke:${d.prio ? "var(--warn)" : "var(--muted)"}" d="M-6 -4 L0 0 L-6 4 M6 -4 L0 0 L6 4"/></g>
    <text x="${VX}" y="${vy + 34}" text-anchor="middle" class="l">${d.prio ? "приоритет ГВС" : "клапан"}</text>
    ${nodeTank(d, NX, tankY)}
    <text x="${NX}" y="${tankY + 68}" text-anchor="middle" class="n">Бойлер</text><text x="${NX}" y="${tankY + 84}" text-anchor="middle" class="l">${d.tankState}${d.pumpRec ? " · рециркуляция" : ""}</text>
    ${nodePump(d, NX, floorY)}
    <text x="${NX}" y="${floorY + 70}" text-anchor="middle" class="n">Тёплый пол</text><text x="${NX}" y="${floorY + 86}" text-anchor="middle" class="l">${d.pumpFloor ? "насос работает" : "насос стоит"}</text>
    ${d.zones.map((z, i) => roomChip(z, RX, top + i * 62, RW)).join("")}
  </svg>`;
}
/* --- А «Поток», телефон */
function hsFlowC(d) {
  const n = Math.max(d.zones.length, 1), Y = 112, PY = 236, R0 = 316, W = 420, Hh = R0 + n * 58 + 8;
  const rooms = d.zones.map((z, i) => { const ry = R0 + i * 58 + 24, on = d.floorFlow && z.real && z.mode !== "off";
    return fl(`M24 ${ry} H52`, "H", on); }).join("");
  const last = R0 + (n - 1) * 58 + 24;
  return `<svg class="bs" viewBox="0 0 ${W} ${Hh}">${BS_CSS}
    ${weatherChip(14, 10, d.out, d.sun)}
    ${fl(`M108 ${Y} H186`, "H", d.any, {fast: true})}
    ${fl(`M214 ${Y} H298`, "D", d.dhwFlow)}
    ${fl(`M200 ${Y + 14} V${PY - 38}`, "H", d.floorFlow)}
    ${fl(`M200 ${PY + 38} V${R0 - 30} Q200 ${R0 - 18} 188 ${R0 - 18} H36 Q24 ${R0 - 18} 24 ${R0 - 6} V${last}`, "H", d.floorFlow)}
    ${rooms}
    ${nodeBoiler(d, 70, Y, 38)}<text x="70" y="${Y + 58}" text-anchor="middle" class="n">Котёл</text><text x="70" y="${Y + 74}" text-anchor="middle" class="l">${d.demand ? "греет" : "ожидание"}</text>
    <text x="146" y="${Y - 12}" text-anchor="middle" class="n hc">${T1(d.sup)}</text>
    <g transform="translate(200,${Y})"><circle r="14" class="bg"/><path class="ic" style="stroke:${d.prio ? "var(--warn)" : "var(--muted)"}" d="M-6 -4 L0 0 L-6 4 M6 -4 L0 0 L6 4"/></g>
    ${nodeTank(d, 338, Y, 40)}<text x="338" y="${Y + 60}" text-anchor="middle" class="n">Бойлер</text><text x="338" y="${Y + 76}" text-anchor="middle" class="l">${d.tankState}</text>
    ${nodePump(d, 200, PY, 38)}<text x="252" y="${PY - 4}" class="n">Тёплый пол</text><text x="252" y="${PY + 12}" class="l">обратка ${T1(d.ret)}</text>
    ${d.zones.map((z, i) => roomChip(z, 52, R0 + i * 58, W - 64)).join("")}
  </svg>`;
}
/* --- Б «Чертёж»: технологическая схема - подача/обратка, датчики, змеевик бойлера, ГВС с рециркуляцией, коллектор */
const PLAN_DEFS = `<defs>
  <pattern id="bsgrid" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".9" style="fill:color-mix(in srgb,var(--muted) 22%,transparent)"/></pattern>
  <linearGradient id="bstank" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:color-mix(in srgb,var(--heat) 30%,transparent)"/><stop offset=".55" style="stop-color:color-mix(in srgb,var(--heat) 12%,transparent)"/><stop offset="1" style="stop-color:color-mix(in srgb,var(--cold) 20%,transparent)"/></linearGradient>
</defs>`;
function planGrid(w, h) { return `<rect x="0" y="0" width="${w}" height="${h}" rx="16" fill="url(#bsgrid)"/>`; }
/** датчик температуры на трубе: кружок с риской и значение */
function tSens(x, y, v, cls, dy = -12, anchor = "middle") {
  return `<g transform="translate(${x},${y})"><circle r="6" class="bg" style="stroke:var(--ink);stroke-opacity:.35"/><path d="M0 -3 V2" style="stroke:var(--ink)" stroke-width="1.6" stroke-linecap="round"/></g>
    <text x="${x}" y="${y + dy}" text-anchor="${anchor}" class="n ${cls}" style="font-size:12.5px">${T1(v)}</text>`;
}
/** стрелка направления на трубе */
function chev(x, y, dir, on) {
  const r = {r: 0, l: 180, d: 90, u: -90}[dir] || 0;
  return `<path d="M-3 -4 L2 0 L-3 4" transform="translate(${x},${y}) rotate(${r})" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="stroke:var(--ink);opacity:${on ? .55 : .25}"/>`;
}
function planRoom(z, x, y, w) {
  const s = zst(z), p = clamp(z.pow || 0, 0, 100);
  return `<g transform="translate(${x},${y})" data-act="zone" class="hot" style="${s === "off" ? "opacity:.55" : ""}"><rect width="${w}" height="52" rx="14" class="bg ${s === "on" ? "on" : ""}"/>
    <text x="14" y="21" class="n">${esc(z.name)}</text><text x="14" y="38" class="l">${zsub(z)}${z.floorV != null && z.airV != null ? ` · пол ${fmt(z.floorV, 1)}°` : ""}</text>
    <text x="${w - 14}" y="23" text-anchor="end" class="v">${T1(z.cur)}</text><text x="${w - 14}" y="39" text-anchor="end" class="l">→ ${T1(z.set)}</text>
    <rect x="14" y="45" width="${w - 28}" height="3" rx="1.5" class="chip"/><rect x="14" y="45" width="${((w - 28) * p / 100).toFixed(1)}" height="3" rx="1.5" style="fill:var(--heat);opacity:${s === "on" ? .9 : .35}"/></g>`;
}
/** бойлер косвенного нагрева: слои воды (горячая сверху), змеевик, шкала, уставка */
function planTank(d, x, y, w, h) {
  const lvl = d.tankPct == null ? 0 : d.tankPct / 100, bh = h - 40, cx0 = 14, cx1 = w - 34;
  const turns = Math.max(3, Math.floor((h - 90) / 18)), cy0 = 40;
  let coil = `M0 ${cy0} H${cx0}`;
  for (let i = 0; i < turns; i++) { const yy = cy0 + i * 18; coil += ` H${cx1} Q${cx1 + 9} ${yy} ${cx1 + 9} ${yy + 9} Q${cx1 + 9} ${yy + 18} ${cx1} ${yy + 18} H${cx0}`; }
  const cyE = cy0 + turns * 18;
  coil += ` V${h}`;
  return `<g transform="translate(${x},${y})" data-nav="boiler" class="hot">
    <rect width="${w}" height="${h}" rx="${Math.min(24, w / 3)}" class="bg ${d.dhwFlow ? "on" : ""}"/>
    <rect x="4" y="4" width="${w - 8}" height="${h - 8}" rx="${Math.min(20, w / 3 - 4)}" fill="url(#bstank)"/>
    <path d="${coil}" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="stroke:${d.dhwFlow ? "var(--heat)" : "color-mix(in srgb,var(--muted) 55%,transparent)"};${d.dhwFlow ? "" : "opacity:.7"}"/>
    <rect x="${w - 16}" y="20" width="6" height="${bh}" rx="3" class="chip"/><rect x="${w - 16}" y="${20 + bh * (1 - lvl)}" width="6" height="${bh * lvl}" rx="3" style="fill:var(--heat)"/>
    <g transform="translate(${(w - 18) / 2},${Math.min(cyE + 22, h - 30)})"><rect x="-30" y="-15" width="60" height="34" rx="9" class="bg"/>
      <text y="1" text-anchor="middle" class="v">${T1(d.tank)}</text><text y="14" text-anchor="middle" class="l" style="font-size:10px">${d.tankSet != null ? `из ${fmt(d.tankSet, 0)}°` : ""}</text></g>
    <text x="${w / 2}" y="${-10}" text-anchor="middle" class="n">Бойлер</text></g>`;
}
/** котёл: теплообменник и горелка/ТЭН */
function planBoiler(d, x, y, w, h, temps = false) {
  const on = d.demand, c = on ? "var(--heat)" : "color-mix(in srgb,var(--muted) 55%,transparent)", hx = w * .2, hw = w * .6, q = hw / 8;
  const wave = yy => `M${hx} ${yy} q${q} -9 ${2 * q} 0 t${2 * q} 0 t${2 * q} 0 t${2 * q} 0`;
  return `<g transform="translate(${x},${y})"><rect width="${w}" height="${h}" rx="18" class="bg ${on ? "on" : ""}"/>
    <text x="${w / 2}" y="24" text-anchor="middle" class="n">Котёл</text>
    <rect x="${hx - 8}" y="36" width="${hw + 16}" height="58" rx="10" class="${on ? "chipH" : "chip"}"/>
    <path d="${wave(54)} ${wave(68)}" fill="none" stroke-width="2.2" stroke-linecap="round" style="stroke:${c}"/>
    <path d="M${hx} 84 H${hx + hw}" stroke-width="3.2" stroke-linecap="round" style="stroke:${c};${on ? "" : "opacity:.6"}"/>
    ${on ? `<circle class="rise" cx="${w / 2 - 10}" cy="62" r="2" style="fill:var(--heat)"/><circle class="rise" cx="${w / 2 + 8}" cy="66" r="2" style="fill:var(--heat);animation-delay:.8s"/>` : ""}
    <text x="${w / 2}" y="114" text-anchor="middle" class="l ${on ? "hc" : ""}" style="font-weight:700">${on ? "греет" : "ожидание"}</text>
    ${d.power ? `<text x="${w / 2}" y="130" text-anchor="middle" class="l">${esc(d.power)}</text>` : ""}
    ${temps ? `<text x="${w / 2}" y="${h - 12}" text-anchor="middle" class="l"><tspan class="hc" style="font-weight:700">${T1(d.sup)}</tspan> / <tspan class="cc" style="font-weight:700">${T1(d.ret)}</tspan></text>` : ""}</g>`;
}
function planPump(on, x, y, r = 13) { return `<g transform="translate(${x},${y})"><circle r="${r}" class="bg"/>${impeller(on, "var(--accent)", r / 22)}</g>`; }
function planValve(prio, x, y) {
  const c = prio ? "var(--warn)" : "var(--muted)";
  return `<g transform="translate(${x},${y})"><path d="M-12 -8 L0 0 L-12 8Z M12 -8 L0 0 L12 8Z M-8 12 L0 0 L8 12Z" style="fill:var(--solid);stroke:${c}" stroke-width="1.5" stroke-linejoin="round"/>
    <rect x="-6" y="-20" width="12" height="9" rx="2" style="fill:var(--solid);stroke:${c}" stroke-width="1.4"/><path d="M0 -11 V0" style="stroke:${c}" stroke-width="1.4"/></g>`;
}
/** точки разбора ГВС + рециркуляция */
function planTaps(d, x, y, w, h) {
  const rec = d.recMode && d.recMode !== "Выключено", sched = /Расписание/.test(d.recMode || "") && d.recFrom;
  return `<g transform="translate(${x},${y})" data-nav="boiler" class="hot"><rect width="${w}" height="${h}" rx="16" class="bg ${d.pumpRec ? "on" : ""}"/>
    <g transform="translate(22,24)" style="stroke:var(--heat)"><path class="ic" d="M-8 -6 h10 a4 4 0 0 1 4 4 v3 M-8 -9 v6 M-11 -9 h6 M6 4 v2"/>${d.pumpRec ? `<circle class="drip" cx="6" cy="8" r="1.8" style="fill:var(--cold)"/>` : ""}</g>
    <text x="40" y="22" class="n">Краны ГВС</text><text x="40" y="37" class="l">горячая вода</text>
    <text x="14" y="${h - 30}" class="l" style="font-weight:700;fill:${rec ? "var(--ink)" : "var(--muted)"}">рециркуляция</text>
    <text x="14" y="${h - 14}" class="l ${d.pumpRec ? "hc" : ""}">${rec ? esc((d.recMode || "").toLowerCase()) + (d.pumpRec ? " · идёт" : "") : "выключена"}${sched ? ` · ${d.recFrom}–${d.recTo}` : ""}</text></g>`;
}
function planLegend(x, y, items) {
  let cx = x;
  return items.map(([cls, t, dash]) => { const s = `<g transform="translate(${cx},${y})"><path d="M0 0 H22" class="pf ${cls}" ${dash ? `stroke-dasharray="4 4"` : ""}/><text x="28" y="4" class="l">${t}</text></g>`; cx += 40 + t.length * 6.6; return s; }).join("");
}
function hsPlan(d) {
  const n = Math.max(d.zones.length, 1), RS = 62, RH = 52, MX0 = 618, MX1 = 664, RX = 692, RW = 280;
  const yS = 112, BX0 = 40, BX1 = 170, BXC = (BX0 + BX1) / 2, BY0 = 70, BH = 180;
  const VX = 290, TX = 330, TW = 112, TY = 196, TH = 196, yR = TY + TH + 46, PX = 528;
  const rowsH = n * RS - (RS - RH), R0 = Math.max(24, Math.round((yS + yR) / 2 - rowsH / 2)), rowsEnd = R0 + rowsH;
  const mTop = Math.min(yS - 26, R0 - 6), mBot = Math.max(yR + 26, rowsEnd + 6), LY = Math.max(mBot, BY0 + BH) + 36, Hh = LY + 22;
  const AX = 478, AW = 120, AY = TY + 6, AH = 132, hotY = TY + 34, recY = AY + AH - 28, cwY = TY + TH - 24;
  const sup = d.floorFlow || d.dhwFlow, ret = d.floorFlow || d.dhwFlow;
  const rows = d.zones.map((z, i) => { const ry = R0 + i * RS, on = d.floorFlow && z.real && z.mode !== "off";
    return pp(`M${MX1} ${ry + 16} H${RX}`, "H", on) + pp(`M${RX} ${ry + 36} H${MX1}`, "C", on) +
      `<rect x="${MX1 - 18}" y="${ry + 10}" width="12" height="12" rx="3" style="fill:${on ? "var(--heat)" : "var(--chip)"};stroke:color-mix(in srgb,var(--ink) 14%,transparent)"/>`; }).join("");
  return `<svg class="bs" viewBox="0 0 1000 ${Hh}">${BS_CSS}${PLAN_DEFS}${planGrid(1000, Hh)}
    ${weatherChip(BX0, 18, d.out, d.sun)}
    ${pp(`M${MX0} ${yR} H${BXC + 14} Q${BXC} ${yR} ${BXC} ${yR - 14} V${BY0 + BH}`, "C", ret)}
    ${pp(`M${TX + 14} ${TY + TH} V${yR}`, "C", d.dhwFlow)}
    ${pp(`M${BX1} ${yS} H${VX - 12}`, "H", sup, {fast: true})}
    ${pp(`M${VX} ${yS + 12} V${TY + 28} Q${VX} ${TY + 40} ${VX + 12} ${TY + 40} H${TX}`, "D", d.dhwFlow)}
    ${pp(`M${VX + 12} ${yS} H${MX0}`, "H", d.floorFlow)}
    ${pp(`M${TX + TW} ${hotY} H${AX}`, "D", d.pumpRec)}
    ${pp(`M${AX} ${recY} H${TX + TW}`, "D", d.pumpRec)}
    ${pp(`M${AX + 44} ${cwY} H${TX + TW}`, "C", false)}<circle cx="${AX + 44}" cy="${cwY}" r="4" class="bg" style="stroke:var(--cold)"/>
    ${chev(220, yS, "r", sup)}${chev(VX + 60, yS, "r", d.floorFlow)}${chev(VX, TY + 4, "d", d.dhwFlow)}${chev(470, yR, "l", ret)}${chev(TX + TW + 14, hotY, "r", d.pumpRec)}${chev(AX - 8, recY, "l", d.pumpRec)}
    ${rows}
    <rect x="${MX0}" y="${mTop}" width="${MX1 - MX0}" height="${mBot - mTop}" rx="13" class="bg"/>
    <path d="M${MX0 + 13} ${mTop + 14} V${mBot - 14}" fill="none" stroke-width="5" stroke-linecap="round" style="stroke:color-mix(in srgb,var(--heat) ${d.floorFlow ? 45 : 14}%,transparent)"/>
    <path d="M${MX0 + 26} ${mTop + 14} V${mBot - 14}" fill="none" stroke-width="5" stroke-linecap="round" style="stroke:color-mix(in srgb,var(--cold) ${d.floorFlow ? 45 : 14}%,transparent)"/>
    <text x="${(MX0 + MX1) / 2}" y="${mTop - 10}" text-anchor="middle" class="cap">коллектор</text>
    ${planBoiler(d, BX0, BY0, BX1 - BX0, BH)}
    ${planValve(d.prio, VX, yS)}<text x="${VX}" y="${yS - 28}" text-anchor="middle" class="l">${d.prio ? "приоритет ГВС" : "3-ход. клапан"}</text>
    ${planTank(d, TX, TY, TW, TH)}
    ${planPump(d.pumpBoiler, VX, TY - 18, 11)}<text x="${VX - 18}" y="${TY - 14}" text-anchor="end" class="l">насос</text>
    ${planPump(d.pumpFloor, PX, yS, 14)}<text x="${PX}" y="${yS + 32}" text-anchor="middle" class="l">насос пола</text>
    ${planTaps(d, AX, AY, AW, AH)}
    ${planPump(d.pumpRec, (TX + TW + AX) / 2, recY, 10)}
    <text x="${AX + 54}" y="${cwY + 4}" class="l cc" style="font-weight:700">ХВС</text>
    ${tSens(210, yS, d.sup, "hc")}${tSens(230, yR, d.ret, "cc", 22)}
    <text x="${BX1 + 8}" y="${yS + 22}" class="l">подача</text><text x="${BX1 + 70}" y="${yR - 10}" class="l">обратка</text>
    ${d.zones.map((z, i) => planRoom(z, RX, R0 + i * RS, RW)).join("")}
    ${planLegend(BX0, LY, [["H", "подача"], ["C", "обратка"], ["D", "контур бойлера и ГВС"]])}
  </svg>`;
}
function hsPlanC(d) {
  const n = Math.max(d.zones.length, 1), W = 420, yS = 56, BX0 = 14, BW = 92, BY0 = 40, BH = 160;
  const VX = 138, TX = 164, TW = 84, TY = 92, TH = 130, yR = TY + TH + 30, yF = yR + 16, mTop = yF + 26;
  const AX = 286, AW = 120, AY = TY, AH = 98, hotY = TY + 22, recY = AY + AH - 24, cwY = TY + TH - 16;
  const RS = 62, R0 = mTop + 16, CX = 74, CW = W - CX - 14, rowsEnd = R0 + (n - 1) * RS + 52, LY = rowsEnd + 30, Hh = LY + 16;
  const MX0 = 16, MX1 = 58, sup = d.floorFlow || d.dhwFlow;
  const rows = d.zones.map((z, i) => { const ry = R0 + i * RS, on = d.floorFlow && z.real && z.mode !== "off";
    return pp(`M${MX1} ${ry + 16} H${CX}`, "H", on) + pp(`M${CX} ${ry + 36} H${MX1}`, "C", on) +
      `<rect x="${MX1 - 12}" y="${ry + 11}" width="10" height="10" rx="3" style="fill:${on ? "var(--heat)" : "var(--chip)"};stroke:color-mix(in srgb,var(--ink) 14%,transparent)"/>`; }).join("");
  return `<svg class="bs" viewBox="0 0 ${W} ${Hh}">${BS_CSS}${PLAN_DEFS}${planGrid(W, Hh)}
    <text x="14" y="22" class="l">улица <tspan style="font-weight:750;fill:var(--ink)">${T1(d.out)}</tspan></text>
    ${pp(`M28 ${mTop} V${yR} H${BX0 + BW / 2}`, "C", d.floorFlow)}
    ${pp(`M${TX + 14} ${TY + TH} V${yR} H${BX0 + BW / 2}`, "C", d.dhwFlow)}
    ${pp(`M${BX0 + BW / 2} ${yR} V${BY0 + BH}`, "C", sup)}
    ${pp(`M${BX0 + BW} ${yS} H${VX - 12}`, "H", sup, {fast: true})}
    ${pp(`M${VX} ${yS + 12} V${TY + 16} Q${VX} ${TY + 28} ${VX + 12} ${TY + 28} H${TX}`, "D", d.dhwFlow)}
    ${pp(`M${VX + 12} ${yS} H${W - 24} Q${W - 12} ${yS} ${W - 12} ${yS + 12} V${yF - 12} Q${W - 12} ${yF} ${W - 24} ${yF} H${48 + 12} Q48 ${yF} 48 ${yF + 12} V${mTop}`, "H", d.floorFlow)}
    ${pp(`M${TX + TW} ${hotY} H${AX}`, "D", d.pumpRec)}
    ${pp(`M${AX} ${recY} H${TX + TW}`, "D", d.pumpRec)}
    ${pp(`M${TX + TW - 18} ${TY + TH} V${cwY + 30}`, "C", false)}
    ${rows}
    <rect x="${MX0}" y="${mTop}" width="${MX1 - MX0}" height="${rowsEnd - mTop + 4}" rx="12" class="bg"/>
    ${planBoiler(d, BX0, BY0, BW, BH, true)}
    ${planValve(d.prio, VX, yS)}
    ${planTank(d, TX, TY, TW, TH)}
    ${planPump(d.pumpBoiler, VX, TY - 8, 9)}
    ${planPump(d.pumpFloor, 336, yS, 12)}<text x="336" y="${yS - 18}" text-anchor="middle" class="l">насос пола</text>
    ${planTaps(d, AX, AY, AW, AH)}
    ${planPump(d.pumpRec, (TX + TW + AX) / 2, recY, 9)}
    <text x="${TX + TW - 12}" y="${cwY + 30}" class="l cc" style="font-weight:700">ХВС</text>
    ${d.zones.map((z, i) => planRoom(z, CX, R0 + i * RS, CW)).join("")}
    ${planLegend(14, LY, [["H", "подача"], ["C", "обратка"], ["D", "бойлер и ГВС"]])}
  </svg>`;
}
/* --- В «Плитки»: карточки устройств с короткими соединениями */
function tileBoiler(d, x, y, w, h) {
  return `<g transform="translate(${x},${y})"><rect width="${w}" height="${h}" rx="22" class="bg ${d.demand ? "on" : ""}"/>
    <g transform="translate(36,38)"><circle r="18" class="${d.demand ? "chipH" : "chip"}"/><g style="stroke:${d.demand ? "var(--heat)" : "var(--muted)"}" transform="scale(.6)">${ICONS_S.bolt}</g></g>
    <text x="64" y="34" class="n">Котёл</text><text x="64" y="50" class="l">${esc(d.power || "")}${d.power ? " · " : ""}${d.demand ? "греет" : "ожидание"}</text>
    <text x="20" y="${h - 36}" class="vb hc">${T1(d.sup)}</text><text x="20" y="${h - 16}" class="l">подача · обратка ${T1(d.ret)}</text></g>`;
}
function tileDist(d, x, y, w, h) {
  const pill = (yy, label, on, state, icon) => `<g transform="translate(20,${yy})"><rect width="${w - 40}" height="28" rx="14" class="${on ? "chipH" : "chip"}"/>
    <text x="14" y="18" class="l ${on ? "hc" : ""}" style="${on ? "font-weight:700" : ""}">${label}</text>${icon ? `<g transform="translate(${w - 58},14)">${impeller(on, "var(--heat)", .5)}</g>` : `<text x="${w - 54}" y="18" text-anchor="end" class="l">${state}</text>`}</g>`;
  return `<g transform="translate(${x},${y})"><rect width="${w}" height="${h}" rx="22" class="bg"/>
    <text x="20" y="32" class="n">Распределение</text>
    ${pill(h - 80, "бойлер", d.dhwFlow, d.dhwFlow ? "греется" : "ждёт")}${pill(h - 44, "тёплый пол", d.floorFlow, "", true)}</g>`;
}
function tileTank(d, x, y, w, h) {
  const bw = Math.min(140, w - 220), p = d.tankPct ?? 0;
  return `<g transform="translate(${x},${y})" data-nav="boiler" class="hot"><rect width="${w}" height="${h}" rx="22" class="bg ${d.dhwFlow ? "on" : ""}"/>
    <text x="20" y="32" class="n">Бойлер</text><text x="${w - 20}" y="32" text-anchor="end" class="l">${d.tankState}${d.pumpRec ? " · рециркуляция" : ""}</text>
    <text x="20" y="${h - 22}" class="vb">${T1(d.tank)}</text><text x="104" y="${h - 22}" class="l">${d.tankSet != null ? `из ${fmt(d.tankSet, 0)}°` : ""}</text>
    ${bw > 40 ? `<rect x="${w - 20 - bw}" y="${h - 36}" width="${bw}" height="10" rx="5" class="chip"/><rect x="${w - 20 - bw}" y="${h - 36}" width="${(bw * p / 100).toFixed(1)}" height="10" rx="5" style="fill:var(--heat)"/>` : ""}</g>`;
}
function tileRooms(d, x, y, w, cols) {
  const cw = (w - 40 - (cols - 1) * 8) / cols, rows = Math.ceil(Math.max(d.zones.length, 1) / cols), h = 56 + rows * 50;
  const chips = d.zones.map((z, i) => { const s = zst(z), cx = 20 + (i % cols) * (cw + 8), cy = 46 + Math.floor(i / cols) * 50;
    return `<g transform="translate(${cx},${cy})" data-act="zone" class="hot" style="${s === "off" ? "opacity:.55" : ""}"><rect width="${cw}" height="42" rx="13" class="${s === "on" ? "chipH" : "chip"}"/>
      <text x="11" y="17" class="l">${esc(z.name)}</text><text x="11" y="34" class="n">${T1(z.cur)} <tspan class="l" style="font-weight:500">→ ${T1(z.set)}</tspan></text></g>`; }).join("");
  return {h, svg: `<g transform="translate(${x},${y})"><rect width="${w}" height="${h}" rx="22" class="bg ${d.heating ? "on" : ""}"/>
    <text x="20" y="30" class="n">Комнаты</text><text x="${w - 20}" y="30" text-anchor="end" class="l">${d.heating ? `${d.heating} из ${d.zones.length} греют` : "не греют"}</text>${chips}</g>`};
}
function hsTiles(d) {
  const rooms = tileRooms(d, 620, 150, 340, 3), Hh = Math.max(300, 150 + rooms.h + 20), cy = Math.round((Hh) / 2);
  const ry = 150 + rooms.h / 2;
  return `<svg class="bs" viewBox="0 0 1000 ${Hh}">${BS_CSS}
    ${weatherChip(30, 18, d.out, d.sun)}
    ${fl(`M210 ${cy} H300`, "H", d.any, {fast: true})}
    ${fl(`M500 ${cy - 30} H540 C 580 ${cy - 30}, 580 70, 620 70`, "D", d.dhwFlow)}
    ${fl(`M500 ${cy + 30} H540 C 580 ${cy + 30}, 580 ${ry}, 620 ${ry}`, "H", d.floorFlow)}
    ${tileBoiler(d, 30, cy - 70, 180, 140)}${tileDist(d, 300, cy - 70, 200, 140)}${tileTank(d, 620, 20, 340, 100)}${rooms.svg}
  </svg>`;
}
function hsTilesC(d) {
  const W = 420, X = 44, CW = W - X - 16;
  const RY = 418, rooms = tileRooms(d, X, RY, CW, 2), Hh = RY + rooms.h + 12;
  const cx = X + CW / 2, dm = 160 + 62;
  return `<svg class="bs" viewBox="0 0 ${W} ${Hh}">${BS_CSS}
    ${fl(`M${cx} 132 V160`, "H", d.any, {fast: true})}
    ${fl(`M${cx} 284 V310`, "D", d.dhwFlow)}
    ${fl(`M${X} ${dm} H${X - 18} Q${X - 26} ${dm} ${X - 26} ${dm + 8} V${RY + rooms.h / 2 - 8} Q${X - 26} ${RY + rooms.h / 2} ${X - 18} ${RY + rooms.h / 2} H${X}`, "H", d.floorFlow)}
    ${tileBoiler(d, X, 12, CW, 120)}${tileDist(d, X, 160, CW, 124)}${tileTank(d, X, 310, CW, 96)}${rooms.svg}
  </svg>`;
}
