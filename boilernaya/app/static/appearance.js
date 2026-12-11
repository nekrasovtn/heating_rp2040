// Собрано из frontend/panel/09-appearance.js. Правьте исходник.
(function () {
/* ================================================================== темы, акценты, палитры, фоны */
const THEMES = {
  warm: {name: "Светлая тёплая", dark: false, v: {
    bg: "#f5f1eb", card: "rgba(255,253,250,.74)", solid: "#fffdfa", ink: "#2b2622", muted: "#857b71",
    line: "rgba(80,60,40,.10)", chip: "rgba(120,95,70,.08)", accent: "#b9825a", heat: "#d98b5f",
    cold: "#6d97bf", ok: "#6c9f7c", warn: "#c89a4b", bad: "#c96e6e", g1: "#f3dcc7", g2: "#e8e2f0", g3: "#dbe8e2", hlp: "70%"}},
  nord: {name: "Северная", dark: false, v: {
    bg: "#eef2f6", card: "rgba(252,253,255,.72)", solid: "#fbfcfe", ink: "#24303c", muted: "#6c7a88",
    line: "rgba(40,60,90,.10)", chip: "rgba(70,100,140,.08)", accent: "#5e81ac", heat: "#cf8a6c",
    cold: "#6f96bf", ok: "#7fa67a", warn: "#c9a35c", bad: "#bf6a72", g1: "#d7e3f0", g2: "#e4e0ef", g3: "#d9ebe8", hlp: "70%"}},
  graphite: {name: "Тёмная графитовая", dark: true, v: {
    bg: "#14171b", card: "rgba(33,37,43,.66)", solid: "#20242a", ink: "#e6e9ed", muted: "#99a3ad",
    line: "rgba(255,255,255,.08)", chip: "rgba(255,255,255,.06)", accent: "#8fb0d6", heat: "#e0976a",
    cold: "#7ea6d3", ok: "#86bd98", warn: "#d8b36a", bad: "#df8080", g1: "#22303d", g2: "#2c2636", g3: "#1f3330", hlp: "90%"}},
};
const THEME_LIST = [["auto", "Авто по системе"], ["warm", THEMES.warm.name], ["nord", THEMES.nord.name], ["graphite", THEMES.graphite.name]];
// цвет кнопок и переключателей; у каждого - вариант для светлой и тёмной темы
const ACCENTS = [["theme", "Как в теме", null], ["terracotta", "Терракота", ["#b9825a", "#dba57c"]],
  ["sage", "Шалфей", ["#6f9a7e", "#92c1a1"]], ["ocean", "Океан", ["#4f86b5", "#88b4dd"]],
  ["lavender", "Лаванда", ["#8577b5", "#b2a6df"]], ["slate", "Сланец", ["#5d6b79", "#a9b6c3"]],
  ["amber", "Янтарь", ["#b98a3e", "#dcb46a"]]];
// палитры графиков: тепло, холод, нейтральный, внимание, норма
const PALETTES = [["theme", "Как в теме", null],
  ["ember", "Угли", [["#d9805a", "#c76b7e", "#b98a62", "#d6a24a", "#7fa082"], ["#eb9a72", "#dd8a9a", "#d2a882", "#e4bd6a", "#9cc4a0"]]],
  ["ocean", "Океан", [["#5f8fbf", "#4ea3a8", "#6d7fb8", "#c99a52", "#5f9e87"], ["#86b1dd", "#73c3c6", "#9aa9dc", "#dcb46e", "#88c5ab"]]],
  ["meadow", "Луг", [["#8a9a4f", "#5e9a8a", "#6f8d6a", "#c3a34f", "#5e9a6a"], ["#b0c06f", "#86c0b0", "#97b591", "#dcc274", "#8cc59a"]]],
  ["dusk", "Сумерки", [["#b47aa0", "#7b85c4", "#9b84b8", "#c99567", "#78a496"], ["#d7a0c4", "#a4aee6", "#bfa9dc", "#e2b58a", "#9ccab9"]]],
  ["mono", "Монохром", [["#4b5560", "#7d8894", "#606b77", "#9a7f5a", "#6e8a78"], ["#d4dbe2", "#9aa6b2", "#b8c2cc", "#d8bf94", "#a8c4b2"]]]];
const BGS = [["plain", "Однотонный"], ["mist", "Туман"], ["dawn", "Рассвет"], ["aurora", "Сияние"], ["dunes", "Дюны"],
  ["dusk", "Сумерки"], ["mesh", "Акварель"], ["ribbons", "Ленты"], ["hills", "Холмы"], ["orbs", "Сферы"], ["contour", "Рельеф"], ["grain", "Зерно"], ["image", "Своя картинка"]];
const ANIMS = [["full", "Плавные"], ["soft", "Сдержанные"], ["off", "Выключены"]];
const CHARTS = [["smooth", "Плавные линии"], ["step", "Точные (ступеньки)"]];

/** Фоны-абстракции: мягкие формы цветами темы (собираются в SVG и кешируются). */
const BG_CACHE = {};
function bgPattern(id, v, dark) {
  const key = id + "|" + v.bg + v.accent + v.g1 + v.g2 + v.g3 + v.heat + v.cold + dark;
  if (key in BG_CACHE) return BG_CACHE[key];
  const W = 1600, H = 1000, A = dark ? 1 : 0.85;
  let body = "", defs = "";
  const rnd = (seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647)(id.length * 9973 + 17);
  if (id === "mesh") {
    defs = `<filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="90"/></filter>`;
    body = `<g filter="url(#b)" opacity="${A}">${[[220, 160, 420, v.g1, .95], [1350, 220, 380, v.g2, .95], [820, 520, 360, v.accent, dark ? .22 : .16], [260, 860, 420, v.g3, .9], [1380, 880, 360, v.heat, dark ? .16 : .12], [760, 40, 260, v.cold, dark ? .14 : .1]]
      .map(([x, y, r, c, o]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" fill-opacity="${o}"/>`).join("")}</g>`;
  } else if (id === "ribbons") {
    defs = `<linearGradient id="r1" x1="0" x2="1"><stop offset="0" stop-color="${v.accent}" stop-opacity="${dark ? .28 : .2}"/><stop offset="1" stop-color="${v.g2}" stop-opacity="${dark ? .55 : .7}"/></linearGradient>
      <linearGradient id="r2" x1="0" x2="1"><stop offset="0" stop-color="${v.g1}" stop-opacity="${dark ? .6 : .8}"/><stop offset="1" stop-color="${v.heat}" stop-opacity="${dark ? .18 : .12}"/></linearGradient>
      <linearGradient id="r3" x1="0" x2="1"><stop offset="0" stop-color="${v.g3}" stop-opacity="${dark ? .6 : .8}"/><stop offset="1" stop-color="${v.cold}" stop-opacity="${dark ? .18 : .12}"/></linearGradient>
      <filter id="s"><feGaussianBlur stdDeviation="1.2"/></filter>`;
    const band = (y, a, th, g) => `<path d="M-100 ${y} C 300 ${y - a}, 700 ${y + a}, 1100 ${y - a * .3} S 1500 ${y - a}, 1800 ${y} V ${y + th} C 1500 ${y + th - a * .8}, 1200 ${y + th + a * .6}, 800 ${y + th + a * .2} S 200 ${y + th - a * .6}, -100 ${y + th} Z" fill="url(#${g})"/>
      <path d="M-100 ${y} C 300 ${y - a}, 700 ${y + a}, 1100 ${y - a * .3} S 1500 ${y - a}, 1800 ${y}" fill="none" stroke="#fff" stroke-opacity="${dark ? .06 : .35}" stroke-width="1.5" filter="url(#s)"/>`;
    body = band(180, 120, 160, "r2") + band(470, 160, 140, "r1") + band(760, 120, 180, "r3");
  } else if (id === "hills") {
    defs = `<filter id="b"><feGaussianBlur stdDeviation="40"/></filter>`;
    const hill = (y, a, c, o, ph) => `<path d="M0 ${y} C 300 ${y - a}, 500 ${y + a * .4}, 800 ${y - a * .5} S 1300 ${y + a * .3}, 1600 ${y - a * ph} V1000 H0Z" fill="${c}" fill-opacity="${o}"/>`;
    body = `<circle cx="1180" cy="260" r="150" fill="${v.warn || v.heat}" fill-opacity="${dark ? .12 : .18}" filter="url(#b)"/>` +
      hill(560, 120, v.g2, dark ? .55 : .7, .2) + hill(680, 140, v.g3, dark ? .6 : .75, .6) + hill(800, 110, v.g1, dark ? .7 : .85, .1) + hill(900, 90, v.accent, dark ? .14 : .1, .4);
  } else if (id === "orbs") {
    defs = [[v.g1, "o1"], [v.g2, "o2"], [v.g3, "o3"], [v.accent, "o4"]].map(([c, i]) => `<radialGradient id="${i}" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#fff" stop-opacity="${dark ? .12 : .7}"/><stop offset=".45" stop-color="${c}" stop-opacity="${i === "o4" ? (dark ? .3 : .22) : .9}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`).join("") + `<filter id="b"><feGaussianBlur stdDeviation="6"/></filter>`;
    body = [[260, 220, 230, "o1"], [1340, 180, 180, "o2"], [1120, 780, 280, "o3"], [520, 820, 150, "o4"], [880, 330, 90, "o2"]].map(([x, y, r, g], i) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#${g})" ${i % 2 ? `filter="url(#b)"` : ""}/>`).join("");
  } else if (id === "contour") {
    const loop = (cx, cy, R, k) => { let d = ""; for (let i = 0; i <= 72; i++) { const t = i / 72 * Math.PI * 2, r = R * (1 + .08 * Math.sin(3 * t + k) + .05 * Math.sin(5 * t + k * 2) + .03 * Math.cos(7 * t + k)); d += `${i ? "L" : "M"}${(cx + r * Math.cos(t) * 1.25).toFixed(1)} ${(cy + r * Math.sin(t)).toFixed(1)}`; } return d + "Z"; };
    let p = ""; for (let i = 1; i <= 12; i++) { p += `<path d="${loop(380, 320, i * 34, i * .4)}"/>`; if (i <= 9) p += `<path d="${loop(1260, 760, i * 38, i * .5 + 1)}"/>`; }
    body = `<rect width="${W}" height="${H}" fill="${v.g1}" fill-opacity="${dark ? .25 : .35}"/><g fill="none" stroke="${v.ink}" stroke-opacity="${dark ? .09 : .08}" stroke-width="1.3">${p}</g>`;
  } else if (id === "grain") {
    defs = `<filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 ${dark ? 1 : 0}  0 0 0 0 ${dark ? 1 : 0}  0 0 0 0 ${dark ? 1 : 0}  0 0 0 ${dark ? .05 : .07} 0"/></filter>
      <radialGradient id="g1"><stop offset="0" stop-color="${v.g1}"/><stop offset="1" stop-color="${v.g1}" stop-opacity="0"/></radialGradient><radialGradient id="g2"><stop offset="0" stop-color="${v.g2}"/><stop offset="1" stop-color="${v.g2}" stop-opacity="0"/></radialGradient>`;
    body = `<circle cx="200" cy="150" r="700" fill="url(#g1)"/><circle cx="1450" cy="900" r="750" fill="url(#g2)"/><rect width="${W}" height="${H}" filter="url(#n)"/>`;
  }
  const svg = body ? `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice"><defs>${defs}</defs>${body}</svg>` : "";
  BG_CACHE[key] = svg ? `url('data:image/svg+xml,${encodeURIComponent(svg).replace(/'/g, "%27")}')` : "";
  return BG_CACHE[key];
}
function bgCss(id, img, theme) {
  const base = {
    plain: "var(--bg)",
    mist: "linear-gradient(165deg,var(--g1) 0%,var(--bg) 45%,var(--bg) 60%,var(--g2) 100%)",
    dawn: "linear-gradient(200deg,var(--g3) 0%,var(--bg) 50%,var(--g1) 100%)",
    aurora: "radial-gradient(42% 52% at 12% 18%,var(--g1) 0%,transparent 70%),radial-gradient(38% 46% at 88% 22%,var(--g2) 0%,transparent 72%),radial-gradient(46% 50% at 62% 96%,var(--g3) 0%,transparent 70%),var(--bg)",
    dunes: "radial-gradient(120% 60% at 50% 115%,var(--g1) 0%,transparent 60%),radial-gradient(90% 50% at 0% 100%,var(--g2) 0%,transparent 55%),var(--bg)",
    dusk: "radial-gradient(60% 60% at 100% 0%,var(--g2) 0%,transparent 65%),radial-gradient(55% 55% at 0% 30%,var(--g3) 0%,transparent 65%),var(--bg)",
  };
  if (base[id]) return base[id];
  if (id === "image") return img ? `linear-gradient(color-mix(in srgb,var(--bg) 35%,transparent),color-mix(in srgb,var(--bg) 35%,transparent)),url('${String(img).replace(/'/g, "%27")}') center/cover` : base.mist;
  const pat = bgPattern(id, theme.v, theme.dark);
  return pat ? `${pat} center/cover no-repeat,var(--bg)` : base.mist;
}
/** Все CSS-переменные оформления для выбранных темы/акцента/палитры. */
function themeVars(ui, darkMode) {
  ui = ui || {};
  let t = ui.theme || "auto";
  if (t === "auto") t = darkMode ? "graphite" : "warm";
  const th = THEMES[t] || THEMES.warm, v = {...th.v};
  const acc = ACCENTS.find(a => a[0] === ui.accent);
  if (acc && acc[2]) v.accent = acc[2][th.dark ? 1 : 0];
  const pal = PALETTES.find(p => p[0] === ui.palette);
  const P = pal && pal[2] ? pal[2][th.dark ? 1 : 0] : [v.heat, v.cold, v.accent, v.warn, v.ok];
  const out = Object.entries(v).map(([k, x]) => `--${k}:${x}`);
  ["heat", "cold", "acc", "warn", "ok"].forEach((k, i) => out.push(`--ch-${k}:${P[i]}`));
  // прозрачность карточек 0..90 % (по умолчанию - как в теме); заодно чуть сильнее граница, чтобы карточка читалась
  if (ui.glass != null) { const g = clamp(+ui.glass, 0, 90); out.push(`--card:color-mix(in srgb,var(--solid) ${100 - g}%,transparent)`); }
  out.push(`--blur:${ui.blur ?? 18}px`, `--bgimg:${bgCss(ui.bg || "mist", ui.bg_image, {v, dark: th.dark})}`);
  return {css: out.join(";"), theme: th, name: t};
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
window.BoilernayaAppearance = {themeVars, THEME_LIST, BGS, ACCENTS, PALETTES, ANIMS};
})();
