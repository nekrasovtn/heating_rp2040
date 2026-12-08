/* ================================================================== схема водоочистки */
function waterScheme(ctx, {compact = false, id = "ws"} = {}) {
  const W = k => ctx.W(k), S = k => ctx.S(k), p = id;
  const hasS = Object.keys((ctx.cfg.maps || {}).S || {}).length > 0;
  const flowO = ctx.num(W("sensor/Flow rate")) || 0, flowS = hasS ? (ctx.num(S("sensor/Flow rate")) || 0) : flowO;
  const regO = ctx.on(W("binary_sensor/Regenerating")), regS = hasS && ctx.on(S("binary_sensor/Regenerating"));
  const flowing = flowO > 0.05 || flowS > 0.05;
  const resO = ctx.num(W("sensor/Oxidizer resource")), resS = ctx.num(W("sensor/Softener resource"));
  const remO = ctx.num(W("sensor/Remaining volume")), remS = hasS ? ctx.num(S("sensor/Remaining volume")) : null;
  const dispO = ctx.txt(W("text_sensor/Display")), dispS = hasS ? ctx.txt(S("text_sensor/Display")) : null;
  const linkO = ctx.st(W("binary_sensor/Valve link")), linkS = hasS ? ctx.st(S("binary_sensor/Valve link")) : null;
  const bbIn = ctx.num(W("sensor/BB20 in resource")), bbOut = ctx.num(W("sensor/BB20 out resource"));
  const bypass = ctx.num(W("sensor/Bypass share"));
  const salt = ctx.num(W("sensor/Salt level")) ?? (hasS ? ctx.num(S("sensor/Salt level percent")) : null);
  const stO = ctx.txt(W("text_sensor/Regeneration stage")), stS = hasS ? ctx.txt(S("text_sensor/Regeneration stage")) : null;
  const G = compact ? {Wd: 420, Hd: 470, y0: 46, well: 396, bin: 352, ox: 268, so: 138, bout: 66, house: 18, cw: 52, ct: 120, cb: 330, tank: [172, 262, 62, 96], drain: 210, fs: 1}
    : {Wd: 1000, Hd: 520, y0: 60, well: 950, bin: 840, ox: 660, so: 340, bout: 170, house: 40, cw: 84, ct: 150, cb: 440, tank: [440, 300, 120, 150], drain: 490, fs: 1};
  const {y0, cw, ct, cb} = G;
  const col = (x, kind, res, reg, disp, link, rem, name) => {
    const top = ct, bot = cb, h = bot - top, fill = res == null ? 0.6 : clamp(res / 100, 0, 1);
    const c = kind === "ox" ? "color-mix(in srgb,var(--warn) 70%,#8a4a2a)" : "var(--cold)";
    const fy = top + 18 + (h - 30) * (1 - fill);
    const ok = !link || link.state === "on";
    return `<g class="${reg ? "on" : ""}">
      <ellipse cx="${x}" cy="${bot + 8}" rx="${cw * .62}" ry="6" class="shadow"/>
      <circle cx="${x}" cy="${(top + bot) / 2}" r="${cw * 1.3}" fill="url(#${p}${kind === "ox" ? "h" : "hc"})" class="halo glow"/>
      <rect x="${x - cw / 2}" y="${top}" width="${cw}" height="${h}" rx="${cw / 2}" fill="url(#${p}u)" class="unit"/>
      <rect x="${x - cw / 2 + 6}" y="${fy}" width="${cw - 12}" height="${bot - 10 - fy}" rx="${(cw - 12) / 2}" fill="${c}" opacity=".78" class="media"/>
      <rect x="${x - cw / 2 + 6}" y="${fy}" width="${cw - 12}" height="${bot - 10 - fy}" rx="${(cw - 12) / 2}" fill="url(#${p}beads)"/>
      ${flowing && !reg ? `<g opacity=".8">${[0, 1, 2].map(i => `<circle class="rise" cx="${x - 10 + i * 10}" cy="${bot - 16}" r="2" fill="#fff" style="animation-delay:${i * .8}s"/>`).join("")}</g>` : ""}
      <rect x="${x - cw / 2 + 8}" y="${top + 10}" width="${cw * .22}" height="${h - 20}" rx="${cw * .11}" fill="url(#${p}g)" opacity=".9"/>
      <rect x="${x - cw * .8}" y="${top - 46}" width="${cw * 1.6}" height="40" rx="12" fill="url(#${p}u)" class="unit"/>
      <rect x="${x - cw * .66}" y="${top - 38}" width="${cw * 1.32}" height="22" rx="5" class="lcd" opacity="${ok ? 1 : .4}"/>
      <text x="${x}" y="${top - 22.5}" text-anchor="middle" class="lcdt">${esc((ok ? disp : "нет связи") || "—").slice(0, 10)}</text>
      <text x="${x}" y="${bot + 32}" text-anchor="middle" class="uname">${name}</text>
      <text x="${x}" y="${bot + 48}" text-anchor="middle" class="ustate">${reg ? esc((kind === "ox" ? stO : stS) || "регенерация") : `${res != null ? fmt(res, 0) + " %" : "—"}${rem != null ? ` · ${fmtAuto(rem)} м³` : ""}`}</text></g>`;
  };
  const filt = (x, res, name) => {
    const f = res == null ? 0.5 : clamp(res / 100, 0, 1), top = y0 + 14, h = compact ? 64 : 92;
    return `<g><rect x="${x - 15}" y="${y0 - 10}" width="30" height="16" rx="5" fill="url(#${p}u)" class="unit"/>
      <rect x="${x - 13}" y="${top}" width="26" height="${h}" rx="11" fill="url(#${p}u)" class="unit"/>
      <rect x="${x - 8}" y="${top + 6 + (h - 12) * (1 - f)}" width="16" height="${(h - 12) * f}" rx="6" fill="${f < 0.15 ? "var(--bad)" : "var(--ok)"}" opacity=".55"/>
      <rect x="${x - 10}" y="${top + 4}" width="5" height="${h - 8}" rx="2.5" fill="url(#${p}g)"/>
      <text x="${x}" y="${top + h + 16}" text-anchor="middle" class="lbl">${name}</text>
      <text x="${x}" y="${top + h + 30}" text-anchor="middle" class="tval">${res != null ? fmt(res, 0) + " %" : "—"}</text></g>`;
  };
  const [tx, ty, tw, th] = G.tank;
  const sl = salt == null ? 0.5 : clamp(salt / 100, 0, 1);
  const tankG = hasS || resS != null ? `<g>
      <ellipse cx="${tx + tw / 2}" cy="${ty + th + 6}" rx="${tw * .5}" ry="5" class="shadow"/>
      <rect x="${tx}" y="${ty}" width="${tw}" height="${th}" rx="14" fill="url(#${p}u)" class="unit"/>
      <rect x="${tx + 7}" y="${ty + 10 + (th - 20) * (1 - sl)}" width="${tw - 14}" height="${(th - 20) * sl}" rx="8" fill="color-mix(in srgb,var(--muted) 18%,#fff)" stroke="color-mix(in srgb,var(--muted) 30%,transparent)"/>
      <clipPath id="${p}st"><rect x="${tx + 4}" y="${ty + 4}" width="${tw - 8}" height="${th - 8}" rx="11"/></clipPath>
      <g clip-path="url(#${p}st)"><path class="wave" d="M${tx} ${ty + th * .62} q10 -4 20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 V${ty + th} H${tx}Z" fill="var(--cold)" opacity=".22"/></g>
      <text x="${tx + tw / 2}" y="${ty - 8}" text-anchor="middle" class="cap">соль</text>
      <text x="${tx + tw / 2}" y="${ty + th / 2}" text-anchor="middle" class="mid">${salt != null ? fmt(salt, 0) + "%" : "—"}</text></g>` : "";
  const xO = G.ox, xS = G.so, hl = cw * .8;
  const drainY = cb + (compact ? 74 : 62);
  const houseG = `<g transform="translate(${G.house},${y0 - 18})"><path d="M2 16 L16 4 L30 16 V34 H2Z" fill="url(#${p}u)" class="unit"/><rect x="12" y="22" width="8" height="12" rx="2" fill="var(--cold)" opacity=".6"/></g>
    <text x="${G.house + 16}" y="${y0 + 34}" text-anchor="middle" class="cap">дом</text>`;
  const wellG = `<g transform="translate(${G.well - 16},${y0 - 18})"><circle cx="16" cy="18" r="15" fill="url(#${p}u)" class="unit"/><path d="M8 16q4-4 8 0t8 0M8 22q4-4 8 0t8 0" stroke="var(--cold)" stroke-width="2" fill="none" stroke-linecap="round"/></g>
    <text x="${G.well}" y="${y0 + 34}" text-anchor="middle" class="cap">скважина</text>`;
  return `<svg class="sch" viewBox="0 0 ${G.Wd} ${G.Hd}" xmlns="http://www.w3.org/2000/svg">${SCH_CSS}${schDefs(p)}
    ${pipe(`M${G.well - 16} ${y0}H${xO + hl - 8}V${ct - 30}`, "wat", flowing && !regO, {fast: flowO > 6})}
    ${pipe(`M${xO - hl + 8} ${ct - 30}V${y0}H${xS + hl - 8}V${ct - 30}`, "wat", flowing && !regO && !regS)}
    ${pipe(`M${xS - hl + 8} ${ct - 30}V${y0}H${G.house + 32}`, "wat", flowing && !regS, {fast: flowS > 6})}
    ${bypass != null ? pipe(`M${xO - hl - 20} ${y0}V${y0 - 30}H${xS + hl + 20}V${y0}`, "wat", (bypass || 0) > 1, {w: 4}) +
      `<g transform="translate(${(xO + xS) / 2},${y0 - 30})"><circle r="9" fill="url(#${p}pb)" class="unit"/><path d="M-5 -4L0 0L-5 4ZM5 -4L0 0L5 4Z" fill="var(--muted)"/></g><text x="${(xO + xS) / 2}" y="${y0 - 44}" text-anchor="middle" class="lbl">байпас ${bypass != null ? fmt(bypass, 0) + " %" : ""}</text>` : ""}
    ${pipe(`M${xO} ${cb + 14}V${drainY}H${G.drain}`, "drn", regO, {w: 4})}
    ${pipe(`M${xS} ${cb + 14}V${drainY}H${G.drain}`, "drn", regS, {w: 4})}
    ${tankG ? pipe(`M${xS + cw / 2 + 2} ${ct + 30}H${tx + tw / 2}V${ty}`, "wat", regS, {w: 3}) : ""}
    <g transform="translate(${G.drain},${drainY})"><rect x="-26" y="-6" width="52" height="12" rx="6" fill="url(#${p}m)" class="unit"/>${regO || regS ? `<circle class="drip" cx="-6" cy="8" r="2" fill="var(--cold)"/><circle class="drip" cx="8" cy="8" r="2" fill="var(--cold)" style="animation-delay:.6s"/>` : ""}</g>
    <text x="${G.drain}" y="${drainY + 26}" text-anchor="middle" class="cap">дренаж</text>
    ${tankG}
    ${col(xO, "ox", resO, regO, dispO, linkO, remO, "Оксидайзер")}
    ${hasS || resS != null ? col(xS, "so", resS, regS, dispS, linkS, remS, "Умягчитель") : ""}
    ${bbIn != null ? filt(G.bin, bbIn, "BB20 вход") : ""}
    ${bbOut != null ? filt(G.bout, bbOut, "BB20 выход") : ""}
    ${houseG}${wellG}
    ${flowing ? `<text x="${(G.bin + xO) / 2}" y="${y0 - 10}" text-anchor="middle" class="tval" fill="var(--cold)">${fmt(Math.max(flowO, flowS), 1)} л/мин</text>` : ""}
  </svg>`;
}
