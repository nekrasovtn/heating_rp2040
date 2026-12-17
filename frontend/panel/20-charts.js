/* ================================================================== графики */
let GID = 0;
let CHART_STYLE = "smooth";      // меняется настройками оформления
const COLOR = {heat: "var(--ch-heat)", cold: "var(--ch-cold)", acc: "var(--ch-acc)", warn: "var(--ch-warn)", ok: "var(--ch-ok)"};
const col = c => COLOR[c] || c || COLOR.acc;

/** Путь по точкам [[x,y]]: плавный (монотонный кубический) или ступенчатый. */
function linePath(P, smooth) {
  if (!P.length) return "";
  if (!smooth || P.length < 3) {
    let d = `M${P[0][0].toFixed(1)} ${P[0][1].toFixed(1)}`;
    for (let i = 1; i < P.length; i++) d += smooth ? `L${P[i][0].toFixed(1)} ${P[i][1].toFixed(1)}` : `H${P[i][0].toFixed(1)}V${P[i][1].toFixed(1)}`;
    return d;
  }
  // монотонная интерполяция Фрича-Карлсона: без выбросов за пределы точек
  const n = P.length, dx = [], m = [], t = [];
  for (let i = 0; i < n - 1; i++) { dx[i] = P[i + 1][0] - P[i][0] || 1e-6; m[i] = (P[i + 1][1] - P[i][1]) / dx[i]; }
  t[0] = m[0]; t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]);
  let d = `M${P[0][0].toFixed(1)} ${P[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += `C${(P[i][0] + h).toFixed(1)} ${(P[i][1] + t[i] * h).toFixed(1)},${(P[i + 1][0] - h).toFixed(1)} ${(P[i + 1][1] - t[i + 1] * h).toFixed(1)},${P[i + 1][0].toFixed(1)} ${P[i + 1][1].toFixed(1)}`;
  }
  return d;
}
/** Прореживание с сохранением экстремумов: усреднение здесь недопустимо —
  * оно стирает нули и пики импульсных сигналов. В каждой корзине оставляем
  * минимум и максимум в исходном хронологическом порядке. */
function thin(pts, max) {
  if (pts.length <= max) return pts;
  const t0 = pts[0][0], t1 = pts[pts.length - 1][0];
  const buckets = Math.max(1, Math.floor(max / 2)), step = (t1 - t0) / buckets, out = [];
  let i = 0;
  for (let b = 0; b < buckets; b++) {
    const end = t0 + (b + 1) * step, start = i;
    while (i < pts.length && (b === buckets - 1 ? pts[i][0] <= t1 : pts[i][0] < end)) i++;
    if (i === start) continue;
    let lo = pts[start], hi = pts[start];
    for (let j = start + 1; j < i; j++) {
      if (pts[j][1] < lo[1]) lo = pts[j];
      if (pts[j][1] > hi[1]) hi = pts[j];
    }
    if (lo === hi) out.push(lo);
    else if (lo[0] <= hi[0]) out.push(lo, hi); else out.push(hi, lo);
  }
  if (out[0] !== pts[0]) out.unshift(pts[0]);
  if (out[out.length - 1] !== pts[pts.length - 1]) out.push(pts[pts.length - 1]);
  return out;
}

/** Итоги именно за видимый период. Для сырых состояний среднее взвешивается
  * по длительности значения; для готовых средних статистики — по числу периодов. */
function chartSummary(pts, t0, t1, weighted) {
  const sorted = (pts || []).filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1])).sort((a, b) => a[0] - b[0]);
  const visible = sorted.filter(p => p[0] >= t0 && p[0] <= t1);
  const previous = [...sorted].reverse().find(p => p[0] < t0);
  const values = visible.map(p => p[1]);
  if (previous) values.push(previous[1]);
  if (!values.length) return {min: null, max: null, avg: null, current: null};
  let avg = values.reduce((a, b) => a + b, 0) / values.length;
  if (weighted) {
    const states = [...visible];
    if (previous) states.unshift([t0, previous[1]]);
    let area = 0, duration = 0;
    for (let i = 1; i < states.length; i++) {
      const a = Math.max(t0, states[i - 1][0]), b = Math.min(t1, states[i][0]);
      if (b > a) { area += states[i - 1][1] * (b - a); duration += b - a; }
    }
    if (states.length) {
      const last = states[states.length - 1], a = Math.max(t0, last[0]);
      if (t1 > a) { area += last[1] * (t1 - a); duration += t1 - a; }
    }
    avg = duration ? area / duration : null;
  }
  return {min: Math.min(...values), max: Math.max(...values), avg,
    current: sorted[sorted.length - 1][1]};
}

/** Мини-график плитки. */
function spark(pts, {w = 160, h = 40, color = "acc", ref = null, spans = null, min = null, max = null, pad = 5, hours = 24, embedded = null} = {}) {
  const c = col(color), t1 = Date.now(), t0 = t1 - hours * 3600e3;
  const placement = embedded
    ? `x="${embedded.x}" y="${embedded.y}" width="${w}" height="${h}" aria-hidden="true"`
    : `class="spark" style="height:${h}px"`;
  const svg = `<svg ${placement} viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">`;
  if (!pts || pts.length < 2) return `${svg}<path d="M0 ${h - 1}H${w}" stroke="var(--line)" stroke-width="1" fill="none"/></svg>`;
  const smooth = CHART_STYLE === "smooth";
  const P0 = smooth ? thin(pts.filter(p => p[0] >= t0 - 3600e3), 48) : pts;
  let lo = min ?? Math.min(...P0.map(p => p[1])), hi = max ?? Math.max(...P0.map(p => p[1]));
  if (ref != null) { lo = Math.min(lo, ref); hi = Math.max(hi, ref); }
  if (hi - lo < 0.5) { const m = (hi + lo) / 2; lo = m - 0.25; hi = m + 0.25; }
  const X = t => ((Math.max(t, t0) - t0) / (t1 - t0)) * w, Y = v => h - pad - ((v - lo) / (hi - lo)) * (h - pad * 2);
  const P = P0.map(([t, v]) => [X(t), Y(v)]);
  if (!smooth) P.push([w, P[P.length - 1][1]]);
  const d = linePath(P, smooth);
  const id = embedded?.id || `g${++GID}`;
  const sp = (spans || []).map(([a, b]) => `<rect x="${X(a).toFixed(1)}" y="${h - 3}" width="${Math.max(1.2, X(b) - X(a)).toFixed(1)}" height="3" rx="1" fill="var(--ch-heat)" opacity=".75"/>`).join("");
  const rl = ref != null ? `<path d="M0 ${Y(ref).toFixed(1)}H${w}" stroke="${c}" stroke-dasharray="3 3" stroke-width="1" opacity=".55" fill="none" vector-effect="non-scaling-stroke"/>` : "";
  return `${svg}
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".28"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient></defs>
    <path d="${d}L${P[P.length - 1][0].toFixed(1)} ${h}L${P[0][0].toFixed(1)} ${h}Z" fill="url(#${id})"/>${sp}
    <path d="${d}" stroke="${c}" stroke-width="1.7" fill="none" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/>${rl}</svg>`;
}

const PERIODS = [[6, "6 ч"], [24, "Сутки"], [72, "3 дня"], [168, "Неделя"], [720, "Месяц"]];
/** Большой график с осями; точки для подсказки сохраняются в CHART_HOVER. */
let CHART_HOVER = null;
function bigChart(data, {color = "acc", ref = null, hours = 24, unit = "", spans = null, W = 900, H = 280, hourly = false} = {}) {
  const c = col(color), t1 = Date.now(), t0 = t1 - hours * 3600e3;
  const L = 44, R = 12, T = 14, B = 26, iw = W - L - R, ih = H - T - B;
  const X = t => L + ((clamp(t, t0, t1) - t0) / (t1 - t0)) * iw;
  // ось времени
  const ticks = [];
  const stepH = hours <= 6 ? 1 : hours <= 24 ? 3 : hours <= 72 ? 12 : hours <= 168 ? 24 : 24 * 5;
  const s0 = new Date(t0); s0.setMinutes(0, 0, 0);
  if (stepH >= 24) s0.setHours(0);
  for (let t = s0.getTime(); t <= t1; t += stepH * 3600e3) if (t >= t0) ticks.push(t);
  const tl = t => { const d = new Date(t); return stepH >= 24 ? d.toLocaleDateString("ru", {day: "numeric", month: "short"}) : d.toLocaleTimeString("ru", {hour: "2-digit", minute: "2-digit"}); };
  const xAxis = ticks.map(t => `<line x1="${X(t).toFixed(1)}" x2="${X(t).toFixed(1)}" y1="${T}" y2="${T + ih}" class="gl"/><text x="${X(t).toFixed(1)}" y="${H - 8}" text-anchor="middle" class="ax">${tl(t)}</text>`).join("");
  if (data.kind === "bin") {
    const sp = (data.spans || []).map(([a, b]) => `<rect x="${X(a).toFixed(1)}" y="${T + ih * 0.25}" width="${Math.max(1.5, X(b) - X(a)).toFixed(1)}" height="${ih * 0.5}" rx="4" fill="${c}" opacity=".8"/>`).join("");
    const total = (data.spans || []).reduce((s, [a, b]) => s + (Math.min(b, t1) - Math.max(a, t0)), 0);
    CHART_HOVER = null;
    return {svg: `<svg viewBox="0 0 ${W} ${H}" class="big">${xAxis}<rect x="${L}" y="${T + ih * 0.25}" width="${iw}" height="${ih * 0.5}" rx="6" fill="var(--chip)"/>${sp}</svg>`,
      stats: [["Включено", `${fmt(total / 3600e3, 1)} ч`], ["Доля", `${fmt(total / (t1 - t0) * 100, 0)} %`], ["Включений", String((data.spans || []).length)]]};
  }
  const pts = (data.pts || []).filter(p => p[0] >= t0 - 3600e3);
  if (pts.length < 2) { CHART_HOVER = null; return {svg: `<svg viewBox="0 0 ${W} ${H}" class="big">${xAxis}<text x="${W / 2}" y="${H / 2}" text-anchor="middle" class="ax">нет данных за период</text></svg>`, stats: []}; }
  let lo = Math.min(...pts.map(p => p[1])), hi = Math.max(...pts.map(p => p[1]));
  for (const b of data.band || []) { lo = Math.min(lo, b[1]); hi = Math.max(hi, b[2]); }
  if (ref != null) { lo = Math.min(lo, ref); hi = Math.max(hi, ref); }
  if (hi - lo < 0.5) { const m = (hi + lo) / 2; lo = m - 0.25; hi = m + 0.25; }
  const span = hi - lo; lo -= span * 0.08; hi += span * 0.08;
  const Y = v => T + ih - ((v - lo) / (hi - lo)) * ih;
  const yt = []; const nice = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
  const ys = nice.find(s => (hi - lo) / s <= 5) || 10000;
  for (let v = Math.ceil(lo / ys) * ys; v <= hi; v += ys) yt.push(v);
  const yAxis = yt.map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="gl"/><text x="${L - 6}" y="${(Y(v) + 3.5).toFixed(1)}" text-anchor="end" class="ax">${fmt(Math.abs(v) < ys / 1e6 ? 0 : v, ys < 1 ? 1 : 0)}</text>`).join("");
  const smooth = CHART_STYLE === "smooth";
  const P0 = smooth ? thin(pts, Math.min(160, Math.round(iw / 5))) : pts;
  const P = P0.map(([t, v]) => [X(t), Y(v)]);
  if (!smooth) P.push([X(t1), P[P.length - 1][1]]);
  const d = linePath(P, smooth), id = `bg${++GID}`;
  const band = (data.band || []).length > 2 ? `<path d="${data.band.map((b, i) => `${i ? "L" : "M"}${X(b[0]).toFixed(1)} ${Y(b[2]).toFixed(1)}`).join("")}${[...data.band].reverse().map(b => `L${X(b[0]).toFixed(1)} ${Y(b[1]).toFixed(1)}`).join("")}Z" fill="${c}" opacity=".12"/>` : "";
  const sp = (spans || []).map(([a, b]) => `<rect x="${X(a).toFixed(1)}" y="${T + ih - 4}" width="${Math.max(1.5, X(b) - X(a)).toFixed(1)}" height="4" rx="2" fill="var(--ch-heat)" opacity=".75"/>`).join("");
  const rl = ref != null ? `<line x1="${L}" x2="${W - R}" y1="${Y(ref).toFixed(1)}" y2="${Y(ref).toFixed(1)}" stroke="${c}" stroke-dasharray="5 4" opacity=".6"/>` : "";
  CHART_HOVER = {pts, X, Y, L, R: W - R, T, ih, unit, W, H, t0, t1};
  const summary = chartSummary(pts, t0, t1, !hourly && data.kind === "hist");
  return {svg: `<svg viewBox="0 0 ${W} ${H}" class="big" data-hover="1">
      <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".30"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient></defs>
      ${yAxis}${xAxis}${band}
      <path d="${d}L${P[P.length - 1][0].toFixed(1)} ${T + ih}L${P[0][0].toFixed(1)} ${T + ih}Z" fill="url(#${id})" class="area"/>
      <path d="${d}" stroke="${c}" stroke-width="2.2" fill="none" stroke-linejoin="round" stroke-linecap="round" class="line"/>${rl}${sp}
      <g class="hov" style="display:none"><line class="hl" y1="${T}" y2="${T + ih}" stroke="var(--muted)" stroke-dasharray="3 3"/><circle r="5" fill="var(--solid)" stroke="${c}" stroke-width="2.5"/></g>
    </svg>`,
    stats: [["Мин", `${fmtAuto(summary.min)} ${unit}`], ["Макс", `${fmtAuto(summary.max)} ${unit}`], ["Среднее", `${fmtAuto(summary.avg)} ${unit}`], [hourly ? "Последний час" : "Сейчас", `${fmtAuto(summary.current)} ${unit}`]]};
}
/** Подсказка под пальцем/мышью: двигаем элементы напрямую, без перерисовки. */
function chartHover(svg, ev, tip) {
  const H = CHART_HOVER; if (!H || !svg) return;
  const r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * H.W;
  if (x < H.L || x > H.R) { svg.querySelector(".hov").style.display = "none"; tip.style.opacity = 0; return; }
  const t = H.t0 + (x - H.L) / (H.R - H.L) * (H.t1 - H.t0);
  let best = H.pts[0]; for (const p of H.pts) if (Math.abs(p[0] - t) < Math.abs(best[0] - t)) best = p;
  const px = H.X(best[0]), py = H.Y(best[1]);
  const g = svg.querySelector(".hov"); g.style.display = "";
  g.querySelector("line").setAttribute("x1", px); g.querySelector("line").setAttribute("x2", px);
  g.querySelector("circle").setAttribute("cx", px); g.querySelector("circle").setAttribute("cy", py);
  const d = new Date(best[0]);
  tip.innerHTML = `<b>${fmtAuto(best[1])} ${esc(H.unit)}</b><span>${d.toLocaleDateString("ru", {day: "numeric", month: "short"})}, ${d.toLocaleTimeString("ru", {hour: "2-digit", minute: "2-digit"})}</span>`;
  tip.style.opacity = 1;
  const left = px / H.W * r.width, top = py / H.H * r.height;
  tip.style.transform = `translate(${clamp(left - 60, 0, r.width - 120)}px, ${Math.max(0, top - 52)}px)`;
}
