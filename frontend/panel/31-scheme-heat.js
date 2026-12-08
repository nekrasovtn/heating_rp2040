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
/* --- Б «Чертёж»: подача и обратка, коллектор блоком, бойлер между трубами (без пересечений) */
function planRoom(z, x, y, w) {
  const s = zst(z);
  return `<g transform="translate(${x},${y})" data-act="zone" class="hot" style="${s === "off" ? "opacity:.55" : ""}"><rect width="${w}" height="56" rx="16" class="bg ${s === "on" ? "on" : ""}"/>
    <rect x="0" y="12" width="4" height="32" rx="2" style="fill:${s === "on" ? "var(--heat)" : "color-mix(in srgb,var(--ink) 12%,transparent)"}"/>
    <text x="18" y="24" class="n">${esc(z.name)}</text><text x="18" y="42" class="l">${zsub(z)}${z.floorV != null && z.airV != null ? ` · пол ${fmt(z.floorV, 1)}°` : ""}</text>
    <text x="${w - 18}" y="27" text-anchor="end" class="v">${T1(z.cur)}</text><text x="${w - 18}" y="43" text-anchor="end" class="l">→ ${T1(z.set)}</text></g>`;
}
function planTank(d, x, y, w, h) {
  const lvl = d.tankPct == null ? 0 : d.tankPct / 100, bh = h - 36;
  return `<g transform="translate(${x},${y})" data-nav="boiler" class="hot"><rect width="${w}" height="${h}" rx="${Math.min(30, w / 3)}" class="bg ${d.dhwFlow ? "on" : ""}"/>
    <rect x="${w - 18}" y="18" width="6" height="${bh}" rx="3" class="chip"/><rect x="${w - 18}" y="${18 + bh * (1 - lvl)}" width="6" height="${bh * lvl}" rx="3" style="fill:var(--heat)"/>
    <text x="${(w - 18) / 2}" y="${h / 2 - 6}" text-anchor="middle" class="v">${T1(d.tank)}</text><text x="${(w - 18) / 2}" y="${h / 2 + 10}" text-anchor="middle" class="l">${d.tankSet != null ? `из ${fmt(d.tankSet, 0)}°` : ""}</text>
    <text x="${(w - 18) / 2}" y="${h - 16}" text-anchor="middle" class="n">Бойлер</text></g>`;
}
function planBoiler(d, x, y, w, h, temps = false) {
  return `<g transform="translate(${x},${y})"><rect width="${w}" height="${h}" rx="18" class="bg ${d.demand ? "on" : ""}"/>
    <text x="${w / 2}" y="28" text-anchor="middle" class="n">Котёл</text>
    <rect x="${w * .17}" y="42" width="${w * .66}" height="50" rx="10" class="chip"/>
    ${[56, 67, 78].map(yy => `<path d="M${w * .28} ${yy} H${w * .72}" fill="none" style="stroke:${d.demand ? "var(--heat)" : "color-mix(in srgb,var(--muted) 55%,transparent)"}" stroke-width="3" stroke-linecap="round"/>`).join("")}
    <text x="${w / 2}" y="${116}" text-anchor="middle" class="l ${d.demand ? "hc" : ""}" style="font-weight:700">${d.demand ? "греет" : "ожидание"}</text>
    <text x="${w / 2}" y="${132}" text-anchor="middle" class="l">${esc(d.power || "")}</text>
    ${temps ? `<text x="${w / 2}" y="${h - 14}" text-anchor="middle" class="l"><tspan class="hc" style="font-weight:700">${T1(d.sup)}</tspan> / <tspan class="cc" style="font-weight:700">${T1(d.ret)}</tspan></text>` : ""}</g>`;
}
function planPump(on, x, y, r = 13) { return `<g transform="translate(${x},${y})"><circle r="${r}" class="bg"/>${impeller(on, "var(--accent)", r / 22)}</g>`; }
function planValve(prio, x, y) { return `<g transform="translate(${x},${y})"><path d="M-12 -8 L0 0 L-12 8Z M12 -8 L0 0 L12 8Z M-8 12 L0 0 L8 12Z" style="fill:var(--solid);stroke:${prio ? "var(--warn)" : "var(--muted)"}" stroke-width="1.5" stroke-linejoin="round"/></g>`; }
function hsPlan(d) {
  const n = Math.max(d.zones.length, 1), R0 = 44, RS = 72, RX = 620, RW = 340;
  const rowsEnd = R0 + (n - 1) * RS + 56;
  const yS = 108, yR = Math.max(326, rowsEnd - 10), Hh = Math.max(400, rowsEnd + 30, yR + 50);
  const BX0 = 44, BX1 = 150, VX = 318, TX = 360, TW = 88, TY = yS + 40, TH = 140, MX0 = 540, MX1 = 592;
  const BY0 = yS - 34, BH = Math.min(yR - yS + 68, 240), BXC = (BX0 + BX1) / 2;
  const mTop = Math.min(R0 + 8, yS - 20), mBot = Math.max(rowsEnd - 8, yR + 20);
  const rows = d.zones.map((z, i) => { const ry = R0 + i * RS, on = d.floorFlow && z.real && z.mode !== "off";
    return pp(`M${MX1} ${ry + 18} H${RX}`, "H", on) + pp(`M${RX} ${ry + 38} H${MX1}`, "C", on); }).join("");
  return `<svg class="bs" viewBox="0 0 1000 ${Hh}">${BS_CSS}
    ${weatherChip(40, 20, d.out, d.sun)}
    ${BY0 + BH >= yR + 20 ? pp(`M${MX0} ${yR} H${BX1}`, "C", d.floorFlow || d.dhwFlow) : pp(`M${MX0} ${yR} H${BXC + 12} Q${BXC} ${yR} ${BXC} ${yR - 12} V${BY0 + BH}`, "C", d.floorFlow || d.dhwFlow)}
    ${pp(`M${TX + TW / 2} ${TY + TH} V${yR}`, "C", d.dhwFlow)}
    ${pp(`M${BX1} ${yS} H${VX - 12}`, "H", d.any, {fast: true})}
    ${pp(`M${VX} ${yS + 12} V${TY + 30} Q${VX} ${TY + 44} ${VX + 14} ${TY + 44} H${TX}`, "D", d.dhwFlow)}
    ${pp(`M${VX + 12} ${yS} H${MX0}`, "H", d.floorFlow)}
    ${pp(`M${TX + TW} ${TY + 30} H${TX + TW + 52}`, "D", d.pumpRec)}
    <path d="M${TX + TW + 52} ${TY + 30} h6 a5 5 0 0 1 5 5 v5" fill="none" stroke-width="3" stroke-linecap="round" style="stroke:color-mix(in srgb,var(--muted) 70%,transparent)"/>${d.pumpRec ? `<circle class="drip" cx="${TX + TW + 63}" cy="${TY + 46}" r="2" style="fill:var(--cold)"/>` : ""}
    ${rows}
    <rect x="${MX0}" y="${mTop}" width="${MX1 - MX0}" height="${mBot - mTop}" rx="14" class="bg"/>
    <path d="M${MX0 + 16} ${mTop + 14} V${mBot - 14} M${MX1 - 16} ${mTop + 14} V${mBot - 14}" fill="none" stroke-width="4" stroke-linecap="round" style="stroke:color-mix(in srgb,var(--ink) 8%,transparent)"/>
    <text x="${(MX0 + MX1) / 2}" y="${mTop - 10}" text-anchor="middle" class="cap">коллектор</text>
    ${planBoiler(d, BX0, BY0, BX1 - BX0, BH)}
    ${planValve(d.prio, VX, yS)}
    ${planTank(d, TX, TY, TW, TH)}
    ${planPump(d.pumpBoiler, VX, TY + 6, 12)}
    ${planPump(d.pumpFloor, 466, yS, 14)}<text x="466" y="${yS + 32}" text-anchor="middle" class="l">насос пола</text>
    ${planPump(d.pumpRec, TX + TW + 26, TY + 30, 10)}<text x="${TX + TW + 26}" y="${TY + 56}" text-anchor="middle" class="l">ГВС</text>
    <text x="172" y="${yS - 12}" class="l">подача <tspan class="hc" style="font-weight:750;font-size:13px">${T1(d.sup)}</tspan></text>
    <text x="${BY0 + BH >= yR + 20 ? 172 : BXC + 14}" y="${yR + 24}" class="l">обратка <tspan class="cc" style="font-weight:750;font-size:13px">${T1(d.ret)}</tspan></text>
    ${d.zones.map((z, i) => planRoom(z, RX, R0 + i * RS, RW)).join("")}
  </svg>`;
}
function hsPlanC(d) {
  const n = Math.max(d.zones.length, 1), W = 420, yS = 48, yR = 214, R0 = 258, RS = 66, CX = 72, CW = W - CX - 16;
  const rowsEnd = R0 + (n - 1) * RS + 56, Hh = rowsEnd + 14, MX0 = 16, MX1 = 56, mTop = 244;
  const rows = d.zones.map((z, i) => { const ry = R0 + i * RS, on = d.floorFlow && z.real && z.mode !== "off";
    return pp(`M${MX1} ${ry + 18} H${CX}`, "H", on) + pp(`M${CX} ${ry + 38} H${MX1}`, "C", on); }).join("");
  return `<svg class="bs" viewBox="0 0 ${W} ${Hh}">${BS_CSS}
    <text x="${W - 14}" y="22" text-anchor="end" class="l">улица <tspan style="font-weight:750;fill:var(--ink)">${T1(d.out)}</tspan></text>
    ${pp(`M24 ${mTop} V${yR} H60`, "C", d.floorFlow)}
    ${pp(`M196 180 V${yR} H60`, "C", d.dhwFlow)}
    ${pp(`M60 ${yR} V184`, "C", d.floorFlow || d.dhwFlow)}
    ${pp(`M104 ${yS} H130`, "H", d.any, {fast: true})}
    ${pp(`M142 ${yS + 12} V96 Q142 108 154 108 H158`, "D", d.dhwFlow)}
    ${pp(`M154 ${yS} H${W - 24} V${yR + 14} H44 V${mTop}`, "H", d.floorFlow)}
    ${rows}
    <rect x="${MX0}" y="${mTop}" width="${MX1 - MX0}" height="${rowsEnd - mTop - 4}" rx="12" class="bg"/>
    ${planBoiler(d, 14, 24, 92, 160, true)}
    ${planValve(d.prio, 142, yS)}
    ${planTank(d, 158, 72, 76, 108)}
    ${planPump(d.pumpBoiler, 142, 82, 10)}
    ${planPump(d.pumpFloor, 290, yS, 13)}
    ${d.zones.map((z, i) => planRoom(z, CX, R0 + i * RS, CW)).join("")}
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
