/* ================================================================== схема водоочистки: три вида */
function waterData(ctx) {
  const W = k => ctx.W(k), S = k => ctx.S(k);
  const hasS = Object.keys((ctx.cfg.maps || {}).S || {}).length > 0;
  const d = {hasS};
  d.flowO = ctx.num(W("sensor/Flow rate")) || 0; d.flowS = hasS ? (ctx.num(S("sensor/Flow rate")) || 0) : 0;
  d.flowUnit = ctx.unit(W("sensor/Flow rate")) || "л/мин";
  d.flow = Math.max(d.flowO, d.flowS); d.flowing = d.flow > 0.05;
  const valve = (id, m, resKey, name) => {
    const K = k => (m === "W" ? W(k) : S(k));
    const link = ctx.st(K("binary_sensor/Valve link"));
    return {id, name, res: ctx.num(W(resKey)), rem: ctx.num(K("sensor/Remaining volume")), reg: ctx.on(K("binary_sensor/Regenerating")),
      disp: ctx.txt(K("text_sensor/Display")), stage: ctx.txt(K("text_sensor/Regeneration stage")), stN: ctx.num(K("sensor/Regeneration stage number")),
      left: ctx.num(K("sensor/Stage remaining")), link: !link || link.state === "on"};
  };
  d.ox = ctx.W("sensor/Remaining volume") ? valve("ox", "W", "sensor/Oxidizer resource", "Оксидайзер") : null;
  d.so = hasS || ctx.W("sensor/Softener resource") ? valve("so", hasS ? "S" : "W", "sensor/Softener resource", "Умягчитель") : null;
  d.bbIn = ctx.st(W("sensor/BB20 in resource")) ? {res: ctx.num(W("sensor/BB20 in resource")), days: ctx.num(W("sensor/BB20 in days left"))} : null;
  d.bbOut = ctx.st(W("sensor/BB20 out resource")) ? {res: ctx.num(W("sensor/BB20 out resource")), days: ctx.num(W("sensor/BB20 out days left"))} : null;
  d.salt = ctx.num(W("sensor/Salt level")) ?? (hasS ? ctx.num(S("sensor/Salt level percent")) : null);
  d.saltKg = ctx.num(W("sensor/Salt in tank")); d.saltEnough = ctx.txt(W("sensor/Salt enough for"));
  d.bypass = ctx.num(W("sensor/Bypass share"));
  d.day = ctx.num(ctx.B("water_ox_day")); d.dayUnit = ctx.unit(ctx.B("water_ox_day"));
  d.anyReg = !!((d.ox && d.ox.reg) || (d.so && d.so.reg));
  return d;
}
const OX_C = "color-mix(in srgb,var(--warn) 75%,var(--heat))";
const vcol = v => (v.id === "ox" ? OX_C : "var(--cold)");
const bbCol = r => (r != null && r < 10 ? "var(--bad)" : "var(--ok)");
function vsub(v) { return v.reg ? `${v.stage || "регенерация"}` : `${v.rem != null ? fmtAuto(v.rem) + " м³" : "—"}`; }
function waterScheme(ctx, {compact = false, kind = "flow"} = {}) {
  const d = waterData(ctx);
  const f = kind === "columns" ? (compact ? wsColsC : wsCols) : kind === "tiles" ? (compact ? wsTilesC : wsTiles) : (compact ? wsFlowC : wsFlow);
  return f(d);
}
/* узлы цепочки: [тип, данные] */
function wChain(d) {
  const c = [["well"]];
  if (d.bbIn) c.push(["bb", d.bbIn, "BB20 вход"]);
  if (d.ox) c.push(["v", d.ox]);
  if (d.so) c.push(["v", d.so]);
  if (d.bbOut) c.push(["bb", d.bbOut, "BB20 выход"]);
  c.push(["house"]);
  return c;
}
function wNode(n, x, y, k = 1) {
  const r = wNode0(n, x, y);
  if (k === 1) return r;
  return {...r, r: r.r * k, svg: r.svg.replace(`transform="translate(${x},${y})"`, `transform="translate(${x},${y}) scale(${k})"`)};
}
function wNode0(n, x, y) {
  const [t, v, name] = n;
  if (t === "well" || t === "house") return {r: 30, svg: `<g transform="translate(${x},${y})"><circle r="30" class="bg"/><g style="stroke:var(--cold)">${t === "well" ? ICONS_S.wave : ICONS_S.home}</g></g>`,
    name: t === "well" ? "Скважина" : "Дом", sub: ""};
  if (t === "bb") return {r: 34, svg: `<g transform="translate(${x},${y})" data-nav="w_filters" class="hot"><circle r="34" class="bg ${v.res != null && v.res < 10 ? "bad" : ""}"/>${ringS(27, v.res, bbCol(v.res), 5)}
      <text y="5" text-anchor="middle" class="n ${v.res != null && v.res < 10 ? "bc" : ""}">${v.res != null ? fmt(v.res, 0) + "%" : "—"}</text></g>`,
    name, sub: v.res != null && v.res < 10 ? "пора менять" : v.days != null ? `${fmt(v.days, 0)} дн` : "", subCls: v.res != null && v.res < 10 ? "bc" : ""};
  return {r: 54, svg: `<g transform="translate(${x},${y})" data-nav="w_regen" class="hot">${v.reg ? `<circle r="62" class="halo C"/>` : ""}<circle r="54" class="bg ${v.reg ? "onc" : !v.link ? "bad" : ""}"/>${ringS(46, v.res, vcol(v), 6)}
      ${v.reg ? `<g class="orbit"><circle r="58" fill="none" style="stroke:var(--cold)" stroke-width="2" stroke-dasharray="30 334" stroke-linecap="round"/></g>
        <text y="-2" text-anchor="middle" class="n cc">${v.stN ? `этап ${fmt(v.stN, 0)}` : "промывка"}</text><text y="16" text-anchor="middle" class="l">${v.left != null ? fmt(v.left, 0) + " мин" : ""}</text>` :
        `<text y="2" text-anchor="middle" class="vb">${v.res != null ? fmt(v.res, 0) + "%" : "—"}</text><text y="20" text-anchor="middle" class="l">${v.link ? "ресурс" : "нет связи"}</text>`}</g>`,
    name: v.name, sub: vsub(v), subCls: v.reg ? "cc" : ""};
}
/* --- А «Поток», компьютер: подписи над узлами, снизу соль и дренаж */
function wsFlow(d) {
  const c = wChain(d), Y = 190, X0 = 80, X1 = 920, Hh = 430;
  const xs = c.map((_, i) => X0 + (X1 - X0) * i / (c.length - 1));
  const nodes = c.map((n, i) => ({...wNode(n, xs[i], Y), x: xs[i], n}));
  let lines = "";
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i], b = nodes[i + 1], on = d.flowing && !(a.n[0] === "v" && a.n[1].reg) && !(b.n[0] === "v" && b.n[1].reg);
    lines += fl(`M${a.x + a.r} ${Y} H${b.x - b.r}`, "C", on, {fast: d.flow > 6});
  }
  let extra = "", labels = "";
  for (const nd of nodes) {
    const v = nd.n[0] === "v" ? nd.n[1] : null, up = v && v.reg;
    const ny = up ? 40 : Y - nd.r - 30;
    labels += `<text x="${nd.x}" y="${ny}" text-anchor="middle" class="n">${esc(nd.name)}</text>${nd.sub ? `<text x="${nd.x}" y="${ny + 16}" text-anchor="middle" class="l ${nd.subCls || ""}">${esc(nd.sub)}</text>` : ""}`;
    if (up) extra += fl(`M${nd.x - 74} ${Y} C ${nd.x - 74} ${Y - 118}, ${nd.x + 74} ${Y - 118}, ${nd.x + 74} ${Y}`, "C", d.flowing, {small: true});
  }
  const vO = nodes.find(nd => nd.n[1] === d.ox), vS = nodes.find(nd => nd.n[1] === d.so);
  if (vS && (d.salt != null)) {
    extra += fl(`M${vS.x} ${Y + 54} V${334}`, "M", vS.n[1].reg, {small: true, dash: !vS.n[1].reg});
    extra += `<g transform="translate(${vS.x},360)" data-nav="w_salt" class="hot"><circle r="26" class="bg ${d.salt < 15 ? "bad" : ""}"/>${ringS(20, d.salt, d.salt < 15 ? "var(--bad)" : "color-mix(in srgb,var(--muted) 80%,var(--cold))", 5)}
      <text y="4" text-anchor="middle" class="l" style="font-weight:750;fill:var(--ink)">${fmt(d.salt, 0)}%</text></g>
      <text x="${vS.x + 38}" y="356" class="n">Соль</text><text x="${vS.x + 38}" y="372" class="l">${d.saltKg != null ? fmt(d.saltKg, 0) + " кг" : ""}${d.saltEnough ? ` · на ${esc(d.saltEnough)} промывок` : ""}</text>`;
  }
  const regs = [vO, vS].filter(Boolean);
  if (regs.length) {
    const dx = regs.length === 2 ? (vO.x + vS.x) / 2 : regs[0].x - 130, dy = 372;
    for (const v of regs) {
      const sx = v.x + (v.x < dx ? 38 : -38), sy = Y + 38;
      extra += fl(`M${sx} ${sy} C ${sx + (dx - sx) * .2} ${dy - 40}, ${dx + (v.x < dx ? -60 : 60)} ${dy}, ${dx + (v.x < dx ? -22 : 22)} ${dy}`, "M", v.n[1].reg, {small: true, dash: !v.n[1].reg});
    }
    extra += `<g transform="translate(${dx},${dy})"><circle r="22" class="bg"/><g style="stroke:var(--muted)">${ICONS_S.drain}</g>${d.anyReg ? `<circle class="drip" cx="-3" cy="6" r="2" style="fill:var(--cold)"/><circle class="drip" cx="4" cy="6" r="2" style="fill:var(--cold);animation-delay:.6s"/>` : ""}</g>
      <text x="${dx}" y="${dy + 40}" text-anchor="middle" class="n">Дренаж</text>${d.anyReg ? `<text x="${dx}" y="${dy + 56}" text-anchor="middle" class="l">идёт сброс</text>` : ""}`;
  }
  const flowChip = d.flowing ? `<g transform="translate(${(nodes[0].x + nodes[1].x) / 2},${Y + 32})"><rect x="-52" y="-14" width="104" height="26" rx="13" class="chip"/><text y="4" text-anchor="middle" class="n cc">${fmt(d.flow, 1)} ${esc(d.flowUnit)}</text></g>` : "";
  return `<svg class="bs" viewBox="0 0 1000 ${Hh + 30}">${BS_CSS}${lines}${extra}${nodes.map(n => n.svg).join("")}${labels}${flowChip}</svg>`;
}
/* --- А «Поток», телефон: цепочка сверху вниз, подписи справа */
function wsFlowC(d) {
  const c = wChain(d), W = 420, X = 76, Y0 = 50, ST = 100, Hh = Y0 + (c.length - 1) * ST + 60;
  const nodes = c.map((n, i) => ({...wNode(n, X, Y0 + i * ST, n[0] === "v" ? .74 : .85), y: Y0 + i * ST, n}));
  let s = "";
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i], b = nodes[i + 1], on = d.flowing && !(a.n[0] === "v" && a.n[1].reg) && !(b.n[0] === "v" && b.n[1].reg);
    s += fl(`M${X} ${a.y + a.r} V${b.y - b.r}`, "C", on);
  }
  for (const nd of nodes) {
    const v = nd.n[0] === "v" ? nd.n[1] : null;
    if (v && v.reg) s += fl(`M${X} ${nd.y - 56} C ${X - 64} ${nd.y - 56}, ${X - 64} ${nd.y + 56}, ${X} ${nd.y + 56}`, "C", d.flowing, {small: true});
  }
  let lbl = nodes.map(nd => `<text x="${X + nd.r + 18}" y="${nd.y - 2}" class="n">${esc(nd.name)}</text>${nd.sub ? `<text x="${X + nd.r + 18}" y="${nd.y + 14}" class="l ${nd.subCls || ""}">${esc(nd.sub)}</text>` : ""}`).join("");
  const vS = nodes.find(nd => nd.n[1] === d.so);
  if (vS && d.salt != null) {
    s += fl(`M${X + vS.r} ${vS.y + 20} H${W - 76}`, "M", vS.n[1].reg, {small: true, dash: !vS.n[1].reg});
    lbl += `<g transform="translate(${W - 48},${vS.y + 20})" data-nav="w_salt" class="hot"><circle r="26" class="bg"/>${ringS(20, d.salt, "color-mix(in srgb,var(--muted) 80%,var(--cold))", 5)}<text y="4" text-anchor="middle" class="l" style="font-weight:750;fill:var(--ink)">${fmt(d.salt, 0)}%</text></g>
      <text x="${W - 48}" y="${vS.y + 62}" text-anchor="middle" class="l">соль</text>`;
  }
  if (d.flowing) lbl += `<text x="${W - 14}" y="22" text-anchor="end" class="n cc">${fmt(d.flow, 1)} ${esc(d.flowUnit)}</text>`;
  return `<svg class="bs" viewBox="0 0 ${W} ${Hh}">${BS_CSS}${s}${nodes.map(n => n.svg).join("")}${lbl}</svg>`;
}
/* --- Б «Колонны» */
const WATER_DEFS = id => `<defs>
  <pattern id="${id}g" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.5" style="fill:color-mix(in srgb,var(--ink) 22%,transparent)"/><circle cx="5.5" cy="5.5" r="1.2" style="fill:color-mix(in srgb,var(--ink) 14%,transparent)"/></pattern>
  <pattern id="${id}s" width="9" height="8" patternUnits="userSpaceOnUse"><rect x="1" y="1" width="3.6" height="3.6" rx="1" style="fill:color-mix(in srgb,var(--ink) 16%,var(--solid))"/><rect x="5.4" y="4.6" width="3" height="3" rx="1" style="fill:color-mix(in srgb,var(--ink) 10%,var(--solid))"/></pattern>
  <pattern id="${id}d" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".9" style="fill:color-mix(in srgb,var(--muted) 22%,transparent)"/></pattern>
</defs>`;
/** управляющая головка клапана: привод, корпус, экран, кнопки */
function headG(v, x, top, hw, k) {
  const bad = !v.link, y = top - 44 * k, h = 36 * k;
  return `<g data-nav="w_regen" class="hot">
    <rect x="${x - 12 * k}" y="${y - 10 * k}" width="${24 * k}" height="${12 * k}" rx="${4 * k}" class="bg"/>
    <rect x="${x - hw / 2}" y="${y}" width="${hw}" height="${h}" rx="${10 * k}" class="bg ${v.reg ? "onc" : bad ? "bad" : ""}"/>
    <rect x="${x - hw / 2 + 7 * k}" y="${y + 8 * k}" width="${hw - 26 * k}" height="${20 * k}" rx="${5 * k}" class="lcd" opacity="${bad ? .4 : 1}"/>
    <text x="${x - 6.5 * k}" y="${y + 22 * k}" text-anchor="middle" class="lcdt" style="font-size:${11 * k}px">${esc((bad ? "нет связи" : v.disp) || "—").slice(0, 9)}</text>
    <circle cx="${x + hw / 2 - 10 * k}" cy="${y + 12 * k}" r="${2.6 * k}" class="chip"/><circle cx="${x + hw / 2 - 10 * k}" cy="${y + 23 * k}" r="${2.6 * k}" class="chip"/></g>`;
}
/** колонна: баллон, загрузка (ресурс - нижняя цветная часть), гравий, водоподъёмная труба, направление потока */
function colG(v, x, top, bot, cw, id, flowing) {
  const r = cw / 2, m0 = top + r * .9, m1 = bot - 16, f = v.res == null ? .5 : clamp(v.res / 100, 0, 1), mh = m1 - m0, rh = mh * f;
  const cid = `${id}${v.id}c`, up = v.reg, arr = (yy, dir) => `<path d="M-4 ${dir * -3} L0 ${dir * 3} L4 ${dir * -3}" transform="translate(0,${yy})" fill="none" stroke-width="1.8" stroke-linecap="round" style="stroke:${up ? "var(--cold)" : "var(--ink)"};opacity:${up || flowing ? .7 : .25}"/>`;
  return `<g data-nav="w_regen" class="hot">
    <rect x="${x - r}" y="${top}" width="${cw}" height="${bot - top}" rx="${r}" class="bg ${v.reg ? "onc" : ""}"/>
    <clipPath id="${cid}"><rect x="${x - r + 5}" y="${top + 5}" width="${cw - 10}" height="${bot - top - 10}" rx="${r - 5}"/></clipPath>
    <g clip-path="url(#${cid})">
      <rect x="${x - r}" y="${m0}" width="${cw}" height="${mh}" style="fill:color-mix(in srgb,var(--muted) 16%,transparent)"/>
      <rect x="${x - r}" y="${m1 - rh}" width="${cw}" height="${rh}" style="fill:${vcol(v)};opacity:.55;transition:all .8s"/>
      <rect x="${x - r}" y="${m0}" width="${cw}" height="${mh}" fill="url(#${id}g)"/>
      <rect x="${x - r}" y="${m1}" width="${cw}" height="${bot - m1}" style="fill:color-mix(in srgb,var(--muted) 32%,transparent)"/>
      <path d="M${x - r} ${m0} H${x + r}" stroke-width="1" stroke-dasharray="3 3" style="stroke:var(--muted);opacity:.5"/>
    </g>
    <path d="M${x} ${top - 6} V${bot - 10}" stroke-width="3" stroke-linecap="round" style="stroke:color-mix(in srgb,var(--ink) 18%,transparent)"/>
    <g transform="translate(${x - r * .5},0)">${arr(m0 + mh * .3, up ? -1 : 1)}${arr(m0 + mh * .62, up ? -1 : 1)}</g>
    <g transform="translate(${x + r * .5},0)">${arr(m0 + mh * .3, up ? -1 : 1)}${arr(m0 + mh * .62, up ? -1 : 1)}</g>
    ${up ? `<circle class="rise" cx="${x - 5}" cy="${m1 - 6}" r="2" fill="#fff"/><circle class="rise" cx="${x + 6}" cy="${m1 - 10}" r="2" fill="#fff" style="animation-delay:.9s"/>` : ""}
    <rect x="${x - 19}" y="${top + 10}" width="38" height="18" rx="9" class="bg"/><text x="${x}" y="${top + 23}" text-anchor="middle" class="l" style="font-weight:750;fill:var(--ink)">${v.res != null ? fmt(v.res, 0) + "%" : "—"}</text></g>`;
}
/** корпус фильтра BB20 на магистрали: крышка на трубе, колба с картриджем */
function bbG(bb, x, y0, h, capW) {
  const f = bb.res == null ? .5 : clamp(bb.res / 100, 0, 1), ih = h - 14, bad = bb.res != null && bb.res < 10;
  return `<g data-nav="w_filters" class="hot">
    <rect x="${x - 12}" y="${y0 + 6}" width="24" height="${h}" rx="10" class="bg ${bad ? "bad" : ""}"/>
    <rect x="${x - 6}" y="${y0 + 13 + ih * (1 - f)}" width="12" height="${Math.max(5, ih * f - 4)}" rx="5" style="fill:${bbCol(bb.res)};opacity:.7"/>
    <rect x="${x - capW / 2}" y="${y0 - 9}" width="${capW}" height="18" rx="5" class="bg"/><path d="M${x} ${y0 - 9} V${y0 - 15}" stroke-width="3" stroke-linecap="round" style="stroke:color-mix(in srgb,var(--ink) 25%,transparent)"/></g>`;
}
/** солевой бак: крышка с датчиком, соль, рассол, рассольная шахта */
function saltG(d, x, y, w, h, id) {
  const sl = d.salt == null ? .5 : clamp(d.salt / 100, 0, 1), ih = h - 12, bw = .32, cid = `${id}st`, low = d.salt != null && d.salt < 15;
  return `<g data-nav="w_salt" class="hot">
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" class="bg ${low ? "bad" : ""}"/>
    <clipPath id="${cid}"><rect x="${x + 5}" y="${y + 6}" width="${w - 10}" height="${ih}" rx="10"/></clipPath>
    <g clip-path="url(#${cid})">
      <rect x="${x}" y="${y + 6 + ih * (1 - bw)}" width="${w}" height="${ih * bw}" style="fill:var(--cold);opacity:.2"/>
      <rect x="${x}" y="${y + 6 + ih * (1 - sl)}" width="${w}" height="${ih * sl}" fill="url(#${id}s)"/>
      <path class="wave" d="M${x} ${y + 6 + ih * (1 - bw)} q8 -3 16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0 V${y + h} H${x}Z" style="fill:var(--cold)" opacity=".18"/>
    </g>
    <rect x="${x + w - 20}" y="${y + 4}" width="10" height="${h - 10}" rx="5" style="fill:none;stroke:color-mix(in srgb,var(--ink) 22%,transparent)" stroke-width="1.5"/>
    <rect x="${x - 4}" y="${y - 7}" width="${w + 8}" height="9" rx="4" class="bg"/>
    <g transform="translate(${x + 18},${y - 7})"><rect x="-7" y="-6" width="14" height="7" rx="2" class="bg"/><path d="M-4 5 q4 3 8 0 M-6 9 q6 4 12 0" fill="none" stroke-width="1.2" style="stroke:var(--muted)"/></g>
    <text x="${x + (w - 20) / 2}" y="${y + 26}" text-anchor="middle" class="v ${low ? "bc" : ""}">${d.salt != null ? fmt(d.salt, 0) + "%" : "—"}</text>
    <text x="${x + (w - 20) / 2}" y="${y + 41}" text-anchor="middle" class="l">${d.saltKg != null ? fmt(d.saltKg, 0) + " кг" : "соль"}</text></g>`;
}
function drainG(x, y, on) {
  return `<g transform="translate(${x},${y})"><path d="M-18 -8 H18 L8 8 H-8Z" class="bg"/><path d="M-6 12 V22 M6 12 V22" stroke-width="2" stroke-linecap="round" style="stroke:var(--muted);opacity:.5"/>
    ${on ? `<circle class="drip" cx="-3" cy="10" r="2" style="fill:var(--cold)"/><circle class="drip" cx="4" cy="10" r="2" style="fill:var(--cold);animation-delay:.6s"/>` : ""}</g>`;
}
function wellG(x, y0, h, on) {
  return `<g><rect x="${x - 9}" y="${y0 - 6}" width="18" height="${h}" rx="6" class="bg"/>
    <rect x="${x - 5}" y="${y0 + h * .35}" width="10" height="${h * .65 - 10}" rx="3" style="fill:var(--cold);opacity:.22"/>
    <rect x="${x - 4}" y="${y0 + h - 30}" width="8" height="16" rx="3" style="fill:${on ? "var(--accent)" : "color-mix(in srgb,var(--muted) 60%,transparent)"}"/>
    <path d="M${x} ${y0} V${y0 + h - 30}" stroke-width="2" style="stroke:color-mix(in srgb,var(--ink) 20%,transparent)"/></g>`;
}
function houseG(x, y, k = 1) {
  return `<g transform="translate(${x},${y}) scale(${k})"><path d="M-14 2 L0 -11 L14 2 V15 H-14Z" class="bg" style="stroke:var(--cold);stroke-opacity:.6"/><rect x="-4" y="5" width="8" height="10" rx="2" style="fill:var(--cold);opacity:.35"/></g>`;
}
function wsColsGeo(d, G) {
  const v1 = d.so, v2 = d.ox, {y0, top, bot, cw, k} = G, hw = Math.max(cw, 64 * k) + 20 * k, id = G.id;
  const xO = G.xs.ox, xS = G.xs.so, capW = 30 * k, hy = top - 44 * k;
  const regO = d.ox && d.ox.reg, regS = d.so && d.so.reg;
  let s = "", lbl = "";
  // магистраль справа налево: скважина -> BB20 вход -> оксидайзер -> умягчитель -> BB20 выход -> дом; трубы заходят в головки сверху
  const pts = [];   // [x вход справа, x выход слева] для узлов на линии
  const seg = (x1, x2, cls, on) => { if (x1 - x2 > 1) s += pp(`M${x1} ${y0} H${x2}`, cls, on, {fast: d.flow > 6}); };
  const vin = x => x + hw / 2 - 16 * k, vout = x => x - hw / 2 + 16 * k;
  const drop = (x, cls, on, down) => pp(down ? `M${x + 12} ${y0} Q${x} ${y0} ${x} ${y0 + 12} V${hy}` : `M${x} ${hy} V${y0 + 12} Q${x} ${y0} ${x - 12} ${y0}`, cls, on);
  let cur = G.xs.well, cls = d.ox ? "R" : "C", on = d.flowing && !regO;
  if (d.bbIn) { seg(cur, G.xs.bbIn + capW / 2, cls, on); cur = G.xs.bbIn - capW / 2; }
  if (d.ox) { seg(cur, vin(xO) + 12, "R", on); s += drop(vin(xO), "R", on, true); s += drop(vout(xO), "C", d.flowing && !regO && !regS, false); cur = vout(xO) - 12; cls = "C"; on = d.flowing && !regO && !regS; }
  if (d.so) { seg(cur, vin(xS) + 12, cls, on); s += drop(vin(xS), cls, on, true); s += drop(vout(xS), "C", d.flowing && !regS, false); cur = vout(xS) - 12; cls = "C"; on = d.flowing && !regS; }
  if (d.bbOut) { seg(cur, G.xs.bbOut + capW / 2, cls, on); cur = G.xs.bbOut - capW / 2; }
  seg(cur, G.xs.house + 14 * k, cls, on);
  // дренаж от головок к воронке под баком
  const [tx, tw] = G.xs.tank, dc = d.so && d.ox ? tx + tw / 2 : (xO || xS) + (d.ox ? -90 : 90), dy = G.drainY;
  const dS = xS + G.dOff, dO = xO - G.dOff;
  if (d.so) s += pp(`M${xS + hw / 2} ${hy + 26 * k} H${dS} V${dy - 12} Q${dS} ${dy} ${dS + 12} ${dy} H${dc - 18}`, "M", regS);
  if (d.ox) s += pp(`M${xO - hw / 2} ${hy + 26 * k} H${dO} V${dy - 12} Q${dO} ${dy} ${dO - 12} ${dy} H${dc + 18}`, "M", regO);
  // рассол: от головки умягчителя к шахте бака
  if (d.so && d.salt != null) s += pp(`M${xS + hw / 2} ${hy + 10 * k} H${tx + tw - 27} Q${tx + tw - 15} ${hy + 10 * k} ${tx + tw - 15} ${hy + 22 * k} V${G.tankY - 7}`, "B", regS);
  lbl += drainG(dc, dy, d.anyReg) + `<text x="${dc}" y="${dy + 36}" text-anchor="middle" class="cap">дренаж${d.anyReg ? " · сброс" : ""}</text>`;
  if (d.so && d.salt != null) lbl += saltG(d, tx, G.tankY, tw - 10, G.tankH, id) + (G.compact ? "" : `<text x="${tx + (tw - 10) / 2}" y="${G.tankY + G.tankH + 18}" text-anchor="middle" class="cap">солевой бак</text>`);
  const vlabel = (v, x, reg) => `<text x="${x}" y="${bot + 22}" text-anchor="middle" class="n" ${G.compact ? `style="font-size:12px"` : ""}>${v.name}</text><text x="${x}" y="${bot + 38}" text-anchor="middle" class="l ${reg ? "cc" : ""}">${reg ? (G.compact ? "промывка" : esc((v.stage || "промывка").slice(0, 18))) : esc(vsub(v))}</text>${reg && !G.compact && v.left != null ? `<text x="${x}" y="${bot + 53}" text-anchor="middle" class="l cc">ещё ${fmt(v.left, 0)} мин</text>` : ""}`;
  if (d.ox) lbl += colG(d.ox, xO, top, bot, cw, id, d.flowing && !regO) + headG(d.ox, xO, top, hw, k) + vlabel(d.ox, xO, regO);
  if (d.so) lbl += colG(d.so, xS, top, bot, cw, id, d.flowing && !regS) + headG(d.so, xS, top, hw, k) + vlabel(d.so, xS, regS);
  const bbl = (bb, x, t) => bbG(bb, x, y0, G.cartH, capW) + `<text x="${x}" y="${y0 + G.cartH + 24}" text-anchor="middle" class="l">${t}</text><text x="${x}" y="${y0 + G.cartH + 40}" text-anchor="middle" class="n ${bb.res < 10 ? "bc" : ""}">${bb.res != null ? fmt(bb.res, 0) + "%" : "—"}</text>`;
  if (d.bbIn) lbl += bbl(d.bbIn, G.xs.bbIn, "BB20 вход");
  if (d.bbOut) lbl += bbl(d.bbOut, G.xs.bbOut, "BB20 выход");
  lbl += houseG(G.xs.house, y0 - 2, k) + `<text x="${G.xs.house}" y="${y0 + 32}" text-anchor="middle" class="cap">дом</text>`;
  lbl += wellG(G.xs.well, y0, G.wellH, d.flowing) + `<text x="${G.xs.well + 10}" y="${y0 - 16}" text-anchor="end" class="cap">скважина</text>`;
  const info = [d.flowing ? `${fmt(d.flow, 1)} ${esc(d.flowUnit)}` : "расхода нет", d.bypass != null ? `байпас ${fmt(d.bypass, 0)} %` : ""].filter(Boolean).join(" · ");
  lbl += `<text x="${G.flowX ?? (d.so && d.ox ? (xS + xO) / 2 : 500)}" y="${y0 - 16}" text-anchor="middle" class="n ${d.flowing ? "cc" : ""}" style="${d.flowing ? "" : "fill:var(--muted)"}">${info}</text>`;
  return `${WATER_DEFS(id)}<rect width="${G.W}" height="${G.H}" rx="16" fill="url(#${id}d)"/>` + s + lbl + planLegend(G.lx ?? 20, G.H - 14, [["R", "сырая вода"], ["C", "очищенная"], ["B", "рассол"], ["M", "дренаж"]]);
}
function wsCols(d) {
  return `<svg class="bs" viewBox="0 0 1000 486">${BS_CSS}${wsColsGeo(d, {W: 1000, H: 486, k: 1, y0: 70, top: 160, bot: 352, cw: 74, drainY: 424, cartH: 96, tankY: 236, tankH: 112, wellH: 130, id: "wcd", lx: 30, dOff: 72,
    xs: {house: 60, bbOut: 180, so: 340, tank: [452, 126], ox: 680, bbIn: 830, well: 940}})}</svg>`;
}
function wsColsC(d) {
  return `<svg class="bs" viewBox="0 0 420 452">${BS_CSS}${wsColsGeo(d, {W: 420, H: 452, k: .8, y0: 54, top: 132, bot: 300, cw: 50, drainY: 368, cartH: 60, tankY: 206, tankH: 92, wellH: 92, id: "wcc", flowX: 210, lx: 14, dOff: 44, compact: true,
    xs: {house: 24, bbOut: 64, so: 130, tank: [184, 68], ox: 298, bbIn: 354, well: 402}})}</svg>`;
}
/* --- В «Плитки» */
function wCard(kind, v, x, y, w, h, d) {
  if (kind === "in" || kind === "out") {
    const bb = kind === "in" ? d.bbIn : d.bbOut, title = kind === "in" ? "Скважина" : "В дом";
    return `<g transform="translate(${x},${y})"><rect width="${w}" height="${h}" rx="22" class="bg ${bb && bb.res < 10 ? "bad" : ""}"/>
      <g transform="translate(34,36)"><circle r="18" class="chipC"/><g style="stroke:var(--cold)" transform="scale(.7)">${kind === "in" ? ICONS_S.wave : ICONS_S.home}</g></g>
      <text x="62" y="32" class="n">${title}</text><text x="62" y="48" class="l">${kind === "in" ? (d.flowing ? `${fmt(d.flow, 1)} ${esc(d.flowUnit)}` : "расхода нет") : d.day != null ? `сегодня ${fmtAuto(d.day * (d.dayUnit === "м³" || d.dayUnit === "m³" ? 1000 : 1))} л` : ""}</text>
      ${bb ? `<text x="18" y="${h - 40}" class="l">${kind === "in" ? "BB20 вход" : "BB20 выход"}</text><text x="${w - 18}" y="${h - 40}" text-anchor="end" class="n ${bb.res < 10 ? "bc" : ""}">${bb.res != null ? fmt(bb.res, 0) + "%" : "—"}</text>
        <rect x="18" y="${h - 30}" width="${w - 36}" height="8" rx="4" class="chip"/><rect x="18" y="${h - 30}" width="${((w - 36) * clamp(bb.res || 0, 0, 100) / 100).toFixed(1)}" height="8" rx="4" style="fill:${bbCol(bb.res)}"/>` : ""}</g>`;
  }
  return `<g transform="translate(${x},${y})" data-nav="w_regen" class="hot"><rect width="${w}" height="${h}" rx="22" class="bg ${v.reg ? "onc" : !v.link ? "bad" : ""}"/>
    <text x="18" y="30" class="n">${v.name}</text><text x="${w - 18}" y="30" text-anchor="end" class="l ${v.reg ? "cc" : ""}">${v.reg ? "промывка" : v.link ? "в работе" : "нет связи"}</text>
    <g transform="translate(46,${h / 2 + 12})">${ringS(28, v.res, vcol(v), 6)}<text y="5" text-anchor="middle" class="n">${v.res != null ? fmt(v.res, 0) + "%" : "—"}</text></g>
    ${v.reg ? `<g transform="translate(46,${h / 2 + 12})"><g class="orbit"><circle r="36" fill="none" style="stroke:var(--cold)" stroke-width="2" stroke-dasharray="24 300" stroke-linecap="round"/></g></g>` : ""}
    <text x="92" y="${h / 2 + 6}" class="v">${v.reg ? (v.left != null ? fmt(v.left, 0) + " мин" : "") : v.rem != null ? fmtAuto(v.rem) + " м³" : "—"}</text>
    <text x="92" y="${h / 2 + 24}" class="l ${v.reg ? "cc" : ""}">${v.reg ? esc((v.stage || "регенерация").slice(0, 22)) : "до промывки"}</text></g>`;
}
function wsTiles(d) {
  const cards = [["in"], ...(d.ox ? [["v", d.ox]] : []), ...(d.so ? [["v", d.so]] : []), ["out"]];
  const gap = 34, w = (960 - gap * (cards.length - 1)) / cards.length, h = 150, y = 20;
  let s = "", c = "";
  cards.forEach(([k, v], i) => {
    const x = 20 + i * (w + gap);
    c += wCard(k, v, x, y, w, h, d);
    if (i < cards.length - 1) { const reg = (v && v.reg) || (cards[i + 1][1] && cards[i + 1][1].reg); s += fl(`M${x + w} ${y + h / 2} H${x + w + gap}`, "C", d.flowing && !reg); }
  });
  let Hh = y + h + 20;
  const si = cards.findIndex(([, v]) => v === d.so);
  if (si >= 0 && d.salt != null) {
    const x = 20 + si * (w + gap), sy = y + h + 30;
    s += fl(`M${x + w / 2} ${y + h} V${sy}`, "M", d.so.reg, {small: true, dash: !d.so.reg});
    c += `<g transform="translate(${x},${sy})" data-nav="w_salt" class="hot"><rect width="${w}" height="64" rx="18" class="bg ${d.salt < 15 ? "bad" : ""}"/>
      <text x="18" y="27" class="n">Соль</text><text x="${w - 18}" y="27" text-anchor="end" class="n ${d.salt < 15 ? "bc" : ""}">${fmt(d.salt, 0)}%</text>
      <rect x="18" y="40" width="${w - 36}" height="8" rx="4" class="chip"/><rect x="18" y="40" width="${((w - 36) * clamp(d.salt, 0, 100) / 100).toFixed(1)}" height="8" rx="4" style="fill:${d.salt < 15 ? "var(--bad)" : "color-mix(in srgb,var(--muted) 80%,var(--cold))"}"/></g>`;
    Hh = sy + 64 + 16;
  }
  return `<svg class="bs" viewBox="0 0 1000 ${Hh}">${BS_CSS}${s}${c}</svg>`;
}
function wsTilesC(d) {
  const cards = [["in"], ...(d.ox ? [["v", d.ox]] : []), ...(d.so ? [["v", d.so]] : []), ["out"]];
  const W = 420, X = 16, w = W - 40, h = 110, gap = 26;
  let s = "", c = "", y = 12, soMid = null;
  cards.forEach(([k, v], i) => {
    c += wCard(k, v, X, y, w, h, d);
    if (v === d.so) soMid = y + h / 2;
    if (i < cards.length - 1) { const reg = (v && v.reg) || (cards[i + 1][1] && cards[i + 1][1].reg); s += fl(`M${X + w / 2} ${y + h} V${y + h + gap}`, "C", d.flowing && !reg); }
    y += h + gap;
  });
  if (soMid != null && d.salt != null) {
    const sm = y + 28;
    s += fl(`M${X + w} ${soMid} H${W - 12} Q${W - 6} ${soMid} ${W - 6} ${soMid + 6} V${sm - 6} Q${W - 6} ${sm} ${W - 12} ${sm} H${X + w}`, "M", d.so.reg, {small: true, dash: !d.so.reg});
    c += `<g transform="translate(${X},${y})" data-nav="w_salt" class="hot"><rect width="${w}" height="56" rx="18" class="bg ${d.salt < 15 ? "bad" : ""}"/><text x="18" y="24" class="n">Соль</text><text x="${w - 18}" y="24" text-anchor="end" class="n">${fmt(d.salt, 0)}%</text>
      <rect x="18" y="34" width="${w - 36}" height="8" rx="4" class="chip"/><rect x="18" y="34" width="${((w - 36) * clamp(d.salt, 0, 100) / 100).toFixed(1)}" height="8" rx="4" style="fill:color-mix(in srgb,var(--muted) 80%,var(--cold))"/></g>`;
    y += 56 + gap;
  }
  return `<svg class="bs" viewBox="0 0 ${W} ${y - gap + 12}">${BS_CSS}${s}${c}</svg>`;
}
