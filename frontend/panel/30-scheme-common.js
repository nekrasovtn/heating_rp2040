/* ================================================================== схемы: общее */
const BS_CSS = `<style>
  .bs{width:100%;height:auto;display:block;overflow:visible}
  .bs text{font-family:inherit;fill:var(--ink)}
  .bs .l{font-size:11.5px;fill:var(--muted)} .bs .cap{font-size:10.5px;fill:var(--muted);letter-spacing:.09em;font-weight:700;text-transform:uppercase}
  .bs .n{font-size:13px;font-weight:700} .bs .v{font-size:15px;font-weight:780} .bs .vb{font-size:22px;font-weight:800;letter-spacing:-.02em}
  .bs .hc{fill:var(--heat)!important} .bs .cc{fill:var(--cold)!important} .bs .bc{fill:var(--bad)!important} .bs .wc{fill:var(--warn)!important} .bs .ac{fill:var(--accent)!important}
  .bs .ln{fill:none;stroke:color-mix(in srgb,var(--ink) 10%,transparent);stroke-width:3;stroke-linecap:round;stroke-linejoin:round}
  .bs .ln.dash{stroke-dasharray:3 7}
  .bs .pf{fill:none;stroke-width:3;stroke-linecap:round;stroke-linejoin:round;transition:opacity .6s}
  .bs .pf.off{opacity:.3}
  .bs .dt{fill:none;stroke-width:5.5;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:0 22;animation:bsmv 1.6s linear infinite}
  .bs .dt.f{animation-duration:1s} .bs .dt.s{stroke-width:4}
  @keyframes bsmv{to{stroke-dashoffset:-22}}
  .bs .H{stroke:var(--heat)} .bs .C{stroke:var(--cold)} .bs .D{stroke:color-mix(in srgb,var(--heat) 60%,var(--warn))} .bs .M{stroke:color-mix(in srgb,var(--muted) 70%,transparent)} .bs .A{stroke:var(--accent)} .bs .R{stroke:color-mix(in srgb,var(--warn) 55%,var(--cold))} .bs .B{stroke:color-mix(in srgb,var(--muted) 60%,var(--cold))}
  .bs .bg{fill:color-mix(in srgb,var(--solid) 72%,transparent);stroke:color-mix(in srgb,var(--ink) 9%,transparent);stroke-width:1}
  .bs .bg.on{stroke:color-mix(in srgb,var(--heat) 45%,transparent)} .bs .bg.onc{stroke:color-mix(in srgb,var(--cold) 50%,transparent)} .bs .bg.bad{stroke:color-mix(in srgb,var(--bad) 50%,transparent)}
  .bs .chip{fill:var(--chip)} .bs .chipH{fill:color-mix(in srgb,var(--heat) 13%,transparent)} .bs .chipC{fill:color-mix(in srgb,var(--cold) 14%,transparent)}
  .bs .halo{fill:none;stroke-width:10;opacity:.16;transform-box:fill-box;transform-origin:center;animation:bspulse 2.8s ease-in-out infinite}
  @keyframes bspulse{50%{opacity:.05;transform:scale(1.08)}}
  .bs .ic{fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
  .bs .spin{transform-box:fill-box;transform-origin:center;animation:bssp 1.4s linear infinite} @keyframes bssp{to{transform:rotate(360deg)}}
  .bs .orbit{transform-box:fill-box;transform-origin:center;animation:bssp 6s linear infinite}
  .bs .rbg{fill:none;stroke:color-mix(in srgb,var(--ink) 9%,transparent)} .bs .rg{fill:none;stroke-linecap:round;transition:stroke-dasharray .8s}
  .bs .wave{animation:bswv 5s linear infinite} @keyframes bswv{to{transform:translateX(-40px)}}
  .bs .rise{animation:bsrs 2.4s ease-in infinite;opacity:0} @keyframes bsrs{0%{transform:translateY(0);opacity:0}20%{opacity:.8}100%{transform:translateY(-36px);opacity:0}}
  .bs .drip{animation:bsdr 1.3s linear infinite} @keyframes bsdr{0%{transform:translateY(-4px);opacity:0}25%{opacity:.9}100%{transform:translateY(16px);opacity:0}}
  .bs .lcd{fill:#1e2b23} .bs .lcdt{font:700 11px ui-monospace,Menlo,Consolas,monospace;fill:#bff5cc;letter-spacing:.08em}
  .bs .hot{cursor:pointer}
  .anim-off .bs *{animation:none!important} .anim-soft .bs .dt{animation-duration:2.6s} .anim-soft .bs .halo,.anim-soft .bs .rise{animation:none}
</style>`;
const HEAT_SCHEMES = [["flow", "Поток"], ["plan", "Чертёж"], ["tiles", "Плитки"]];
const WATER_SCHEMES = [["flow", "Поток"], ["columns", "Колонны"], ["tiles", "Плитки"]];
const T1 = v => (v == null ? "—" : fmt(v, 1) + "°");
/** Линия: подложка + (если идёт поток) бегущие точки. */
function fl(d, cls, on, {fast = false, dash = false, small = false} = {}) {
  return `<path class="ln ${dash ? "dash" : ""}" d="${d}"/>${on ? `<path class="dt ${cls} ${fast ? "f" : ""} ${small ? "s" : ""}" d="${d}"/>` : ""}`;
}
/** Труба чертежа: цветная, бледная без потока, точки при потоке. */
function pp(d, cls, on, {fast = false} = {}) {
  return `<path class="pf ${cls} ${on ? "" : "off"}" d="${d}"/>${on ? `<path class="dt s ${cls} ${fast ? "f" : ""}" d="${d}"/>` : ""}`;
}
/** Легенда цветных труб на схеме. */
function planLegend(x, y, items) {
  let cx = x;
  return items.map(([cls, label, dash]) => {
    const item = `<g transform="translate(${cx},${y})"><path d="M0 0 H22" class="pf ${cls}" ${dash ? `stroke-dasharray="4 4"` : ""}/><text x="28" y="4" class="l">${label}</text></g>`;
    cx += 40 + label.length * 6.6;
    return item;
  }).join("");
}
/** Кольцо прогресса (0..100). */
function ringS(r, pct, color, w = 6) {
  const p = clamp(pct ?? 0, 0, 100);
  return `<circle r="${r}" class="rbg" stroke-width="${w}"/><circle r="${r}" class="rg" stroke-width="${w}" style="stroke:${color}" pathLength="100" stroke-dasharray="${p.toFixed(1)} 100" transform="rotate(-90)"/>`;
}
const ICONS_S = {
  bolt: `<path class="ic" d="M3 -18 L-9 3 h8 l-3 15 L12 -6 h-8 l3 -12z"/>`,
  drop: `<path class="ic" d="M0 -16 C 8 -6, 12 0, 12 5 a12 12 0 0 1 -24 0 C -12 0, -8 -6, 0 -16Z"/>`,
  wave: `<path class="ic" d="M-12 -3 q6 -6 12 0 t12 0 M-12 5 q6 -6 12 0 t12 0"/>`,
  home: `<path class="ic" d="M-11 2 L0 -9 L11 2 V11 H-11Z"/>`,
  filter: `<path class="ic" d="M-11 -9 h22 l-8 10 v8 l-6 3 v-11z"/>`,
  salt: `<path class="ic" d="M-8 12 h16 l-2 -16 h-12z M-4 -4 v-5 a4 4 0 0 1 8 0 v5"/>`,
  drain: `<path class="ic" d="M-10 -4 h20 M-6 2 h12"/>`,
  cloud: `<path d="M-10 6h18a5 5 0 0 0 0-10 7 7 0 0 0-13 2 4 4 0 0 0-5 8Z" fill="color-mix(in srgb,var(--muted) 55%,transparent)"/>`,
  sun: `<circle r="8" fill="var(--warn)" opacity=".9"/>`,
};
/** Крыльчатка насоса (вращается, если работает). */
function impeller(on, color = "var(--accent)", s = 1) {
  const b = `M0 -4 C 4 -14, 14 -14, 16 -8 C 10 -6, 6 -4, 0 -4Z`;
  const c = on ? color : "color-mix(in srgb,var(--muted) 70%,transparent)";
  return `<g transform="scale(${s})"><g class="${on ? "spin" : ""}"><path d="${b}" style="fill:${c}"/><path d="${b}" style="fill:${c}" transform="rotate(120)"/><path d="${b}" style="fill:${c}" transform="rotate(240)"/></g><circle r="4" fill="var(--solid)" style="stroke:${c}" stroke-width="2"/></g>`;
}
function weatherChip(x, y, out, sun, nav = true) {
  const sunny = sun != null && sun > 0.05;
  return `<g transform="translate(${x},${y})" ${nav ? `data-nav="climate" class="hot"` : ""}><circle cx="16" cy="16" r="16" class="chip"/><g transform="translate(16,17)">${sunny ? ICONS_S.sun : ICONS_S.cloud}</g>
    <text x="42" y="15" class="v">${T1(out)}</text><text x="42" y="31" class="l">улица${sunny ? ` · солнце ${fmt(sun * 100, 0)} %` : ""}</text></g>`;
}
