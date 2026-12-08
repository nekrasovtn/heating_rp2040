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
function colG(v, x, top, bot, cw) {
  const h = bot - top, inner = h - 24, f = v.res == null ? .5 : clamp(v.res / 100, 0, 1), fh = Math.max(cw - 24, inner * f);
  return `<g data-nav="w_regen" class="hot">
    <rect x="${x - Math.max(cw, 64) / 2 - 10}" y="${top - 40}" width="${Math.max(cw, 64) + 20}" height="30" rx="10" class="bg ${v.reg ? "onc" : !v.link ? "bad" : ""}"/>
    <rect x="${x - Math.max(cw, 64) / 2}" y="${top - 34}" width="${Math.max(cw, 64)}" height="18" rx="5" class="lcd" opacity="${v.link ? 1 : .4}"/><text x="${x}" y="${top - 21}" text-anchor="middle" class="lcdt">${esc((v.link ? v.disp : "нет связи") || "—").slice(0, 9)}</text>
    <rect x="${x - cw / 2}" y="${top}" width="${cw}" height="${h}" rx="${cw / 2}" class="bg ${v.reg ? "onc" : ""}"/>
    <rect x="${x - cw / 2 + 12}" y="${bot - 12 - fh}" width="${cw - 24}" height="${fh}" rx="${(cw - 24) / 2}" style="fill:${vcol(v)};opacity:.75;transition:all .8s"/>
    ${!v.reg ? `<circle class="rise" cx="${x - 6}" cy="${bot - 26}" r="2" fill="#fff"/><circle class="rise" cx="${x + 7}" cy="${bot - 30}" r="2" fill="#fff" style="animation-delay:.9s"/>` : ""}</g>`;
}
function cartG(bb, x, y0, h) {
  const f = bb.res == null ? .5 : clamp(bb.res / 100, 0, 1), ih = h - 20;
  return `<g data-nav="w_filters" class="hot"><rect x="${x - 12}" y="${y0}" width="24" height="${h}" rx="12" class="bg ${bb.res != null && bb.res < 10 ? "bad" : ""}"/>
    <rect x="${x - 6}" y="${y0 + 10 + ih * (1 - f)}" width="12" height="${Math.max(6, ih * f)}" rx="6" style="fill:${bbCol(bb.res)};opacity:.75"/></g>`;
}
function saltTankG(d, x, y, w, h, id) {
  const sl = d.salt == null ? .5 : clamp(d.salt / 100, 0, 1), ih = h - 12;
  return `<g data-nav="w_salt" class="hot"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="18" class="bg ${d.salt != null && d.salt < 15 ? "bad" : ""}"/>
    <clipPath id="${id}"><rect x="${x + 6}" y="${y + 6}" width="${w - 12}" height="${ih}" rx="13"/></clipPath>
    <g clip-path="url(#${id})"><rect x="${x + 6}" y="${y + 6 + ih * (1 - sl)}" width="${w - 12}" height="${ih * sl}" style="fill:color-mix(in srgb,var(--muted) 22%,transparent)"/>
      <path class="wave" d="M${x} ${y + h * .62} q10 -4 20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 V${y + h} H${x}Z" style="fill:var(--cold)" opacity=".25"/></g>
    <text x="${x + w / 2}" y="${y + 30}" text-anchor="middle" class="v">${d.salt != null ? fmt(d.salt, 0) + "%" : "—"}</text></g>`;
}
function wsColsGeo(d, G) {
  // G: W, y0 (магистраль), top, bot (колонны), cw, xs: {house, bbOut, so, tank:[x,w], ox, bbIn, well}, drainY, cartH, id
  const v1 = d.so, v2 = d.ox, {y0, top, bot, cw} = G, hx = cw / 2 + 10;
  const xO = G.xs.ox, xS = G.xs.so;
  let s = "", lbl = "";
  const regO = d.ox && d.ox.reg, regS = d.so && d.so.reg;
  // магистраль: скважина -> оксидайзер -> умягчитель -> дом (входы в головки сверху, без разрывов)
  const xin = d.ox ? xO + hx - 14 : null, xout = d.ox ? xO - hx + 14 : null;
  if (d.ox) {
    s += pp(`M${G.xs.well} ${y0} H${xin + 12} Q${xin} ${y0} ${xin} ${y0 + 12} V${top - 40}`, "C", d.flowing && !regO, {fast: d.flow > 6});
    const target = d.so ? xS + hx - 14 : G.xs.house;
    s += d.so ? pp(`M${xout} ${top - 40} V${y0 + 12} Q${xout} ${y0} ${xout - 12} ${y0} H${target + 12} Q${target} ${y0} ${target} ${y0 + 12} V${top - 40}`, "C", d.flowing && !regO && !regS)
      : pp(`M${xout} ${top - 40} V${y0 + 12} Q${xout} ${y0} ${xout - 12} ${y0} H${G.xs.house}`, "C", d.flowing && !regO);
  }
  if (d.so) { const so = xS - hx + 14; s += pp(`M${so} ${top - 40} V${y0 + 12} Q${so} ${y0} ${so - 12} ${y0} H${G.xs.house}`, "C", d.flowing && !regS, {fast: d.flow > 6}); }
  // дренаж
  const dc = d.so && d.ox ? (xO + xS) / 2 : (xO || xS);
  if (d.ox) s += pp(`M${xO} ${bot} V${G.drainY - 12} Q${xO} ${G.drainY} ${xO + (dc < xO ? -12 : 12)} ${G.drainY} H${dc}`, "M", regO);
  if (d.so) s += pp(`M${xS} ${bot} V${G.drainY - 12} Q${xS} ${G.drainY} ${xS + (dc < xS ? -12 : 12)} ${G.drainY} H${dc}`, "M", regS);
  // солевой бак: связь от колонны умягчителя
  const [tx, tw] = G.xs.tank;
  if (d.so && d.salt != null) s += pp(`M${xS + cw / 2} ${top + 40} H${tx + tw / 2 - 12} Q${tx + tw / 2} ${top + 40} ${tx + tw / 2} ${top + 52} V${G.tankY}`, "C", regS);
  lbl += `<g transform="translate(${dc},${G.drainY})"><rect x="-28" y="-8" width="56" height="16" rx="8" class="chip"/>${d.anyReg ? `<circle class="drip" cx="-6" cy="10" r="2" style="fill:var(--cold)"/><circle class="drip" cx="7" cy="10" r="2" style="fill:var(--cold);animation-delay:.6s"/>` : ""}</g>
    <text x="${dc}" y="${G.drainY + 30}" text-anchor="middle" class="cap">дренаж</text>`;
  if (d.so && d.salt != null) lbl += saltTankG(d, tx, G.tankY, tw, G.tankH, G.id + "st") + (G.flowX ? `<text x="${tx + tw / 2}" y="${G.tankY + 48}" text-anchor="middle" class="l">${d.saltKg != null ? fmt(d.saltKg, 0) + " кг" : "соль"}</text>` :
    `<text x="${tx + tw / 2}" y="${G.tankY + G.tankH + 18}" text-anchor="middle" class="l">соль${d.saltKg != null ? " · " + fmt(d.saltKg, 0) + " кг" : ""}</text>`);
  if (d.ox) lbl += colG(d.ox, xO, top, bot, cw) + `<text x="${xO}" y="${bot + 24}" text-anchor="middle" class="n">Оксидайзер</text><text x="${xO}" y="${bot + 40}" text-anchor="middle" class="l ${regO ? "cc" : ""}">${d.ox.res != null && !regO ? fmt(d.ox.res, 0) + " % · " : ""}${esc(vsub(d.ox))}</text>`;
  if (d.so) lbl += colG(d.so, xS, top, bot, cw) + `<text x="${xS}" y="${bot + 24}" text-anchor="middle" class="n">Умягчитель</text><text x="${xS}" y="${bot + 40}" text-anchor="middle" class="l ${regS ? "cc" : ""}">${d.so.res != null && !regS ? fmt(d.so.res, 0) + " % · " : ""}${esc(vsub(d.so))}</text>`;
  if (d.bbIn) lbl += cartG(d.bbIn, G.xs.bbIn, y0 + 10, G.cartH) + `<text x="${G.xs.bbIn}" y="${y0 + G.cartH + 30}" text-anchor="middle" class="l">BB20 вход</text><text x="${G.xs.bbIn}" y="${y0 + G.cartH + 46}" text-anchor="middle" class="n ${d.bbIn.res < 10 ? "bc" : ""}">${d.bbIn.res != null ? fmt(d.bbIn.res, 0) + "%" : "—"}</text>`;
  if (d.bbOut) lbl += cartG(d.bbOut, G.xs.bbOut, y0 + 10, G.cartH) + `<text x="${G.xs.bbOut}" y="${y0 + G.cartH + 30}" text-anchor="middle" class="l">BB20 выход</text><text x="${G.xs.bbOut}" y="${y0 + G.cartH + 46}" text-anchor="middle" class="n ${d.bbOut.res < 10 ? "bc" : ""}">${d.bbOut.res != null ? fmt(d.bbOut.res, 0) + "%" : "—"}</text>`;
  lbl += `<text x="${G.xs.house}" y="${y0 - 14}" class="cap">дом</text><text x="${G.xs.well}" y="${y0 - 14}" text-anchor="end" class="cap">скважина</text>`;
  if (d.flowing) lbl += `<text x="${G.flowX ?? (d.ox ? (G.xs.bbIn + xin) / 2 : (G.xs.well + G.xs.bbIn) / 2)}" y="${y0 - 14}" text-anchor="middle" class="n cc">${fmt(d.flow, 1)} ${esc(d.flowUnit)}</text>`;
  return s + lbl;
}
function wsCols(d) {
  return `<svg class="bs" viewBox="0 0 1000 450">${BS_CSS}${wsColsGeo(d, {y0: 60, top: 140, bot: 340, cw: 72, drainY: 400, cartH: 96, tankY: 240, tankH: 110, id: "wcd",
    xs: {house: 60, bbOut: 170, so: 340, tank: [460, 100], ox: 680, bbIn: 830, well: 940}})}</svg>`;
}
function wsColsC(d) {
  return `<svg class="bs" viewBox="0 0 420 430">${BS_CSS}${wsColsGeo(d, {y0: 48, top: 130, bot: 300, cw: 50, drainY: 368, cartH: 64, tankY: 220, tankH: 84, id: "wcc", flowX: 210,
    xs: {house: 14, bbOut: 50, so: 132, tank: [176, 66], ox: 290, bbIn: 372, well: 406}})}</svg>`;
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
