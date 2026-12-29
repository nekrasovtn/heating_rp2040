/*
 * Бойлерная: свои панели Home Assistant «Отопление» и «Водоочистка» + карточки для обычных панелей.
 *
 * Собирается из frontend/panel/*.js скриптом tools/build_panel.sh в
 * custom_components/boilernaya/www/boilernaya-panel.js (без сборщиков и зависимостей).
 *
 * Карточки:  custom:boilernaya-heating-scheme-card | custom:boilernaya-water-scheme-card
 *            custom:boilernaya-zone-card (zone: 1..7)
 */
const BNP_VERSION = "2.1.6";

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

/* ================================================================== мелочи */
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));
const BAD = new Set(["unknown", "unavailable", "", undefined, null]);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function fmt(v, d = 1) {
  if (v == null || !Number.isFinite(v)) return "—";
  return v.toLocaleString("ru", {minimumFractionDigits: d, maximumFractionDigits: d});
}
function fmtAuto(v) { return v == null ? "—" : fmt(v, Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2); }
function when(iso) {
  if (!iso || BAD.has(iso)) return "—";
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  const now = new Date(), d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.floor((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - d0) / 86400000);
  const t = d.toLocaleTimeString("ru", {hour: "2-digit", minute: "2-digit"});
  if (diff === 0) return `сегодня в ${t}`;
  if (diff === 1) return `завтра в ${t}`;
  if (diff === -1) return `вчера в ${t}`;
  if (diff > 1 && diff < 7) return `${d.toLocaleDateString("ru", {weekday: "long"})} в ${t}`;
  return d.toLocaleDateString("ru", {day: "numeric", month: "long"}) + ` в ${t}`;
}
const UNITS = {kWh: "кВт·ч", Wh: "Вт·ч", kW: "кВт", W: "Вт", RUB: "₽", "m/s": "м/с", hPa: "гПа", L: "л", h: "ч", min: "мин", d: "дн", "L/min": "л/мин", "m³/h": "м³/ч", days: "дн"};
const ICON = {
  menu: "M3 6h18M3 12h18M3 18h18", gear: "M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm7.4-2.6.1-.9-.1-.9 2-1.5-2-3.4-2.3.9a7 7 0 0 0-1.6-.9L15 3h-4l-.5 2.3c-.6.2-1.1.5-1.6.9L6.6 5.3l-2 3.4 2 1.5-.1.9.1.9-2 1.5 2 3.4 2.3-.9c.5.4 1 .7 1.6.9L11 21h4l.5-2.3c.6-.2 1.1-.5 1.6-.9l2.3.9 2-3.4-2-1.5Z",
  lock: "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z", unlock: "M7 11V8a5 5 0 0 1 9.6-2M5 11h14v10H5z",
  flame: "M12 3c1 3 4 4.5 4 8.5A4 4 0 0 1 8 11.5C8 9 9.5 8 10 6c1 1 1.4 2 1.5 3C13 7.5 12.6 5 12 3Z",
  drop: "M12 3s6 6.4 6 10.5A6 6 0 0 1 6 13.5C6 9.4 12 3 12 3Z", sun: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0-14v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  wind: "M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h7", cloud: "M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 18Z",
  home: "M3 11 12 4l9 7v9h-6v-6H9v6H3z", bolt: "M13 2 4 14h7l-1 8 9-12h-7z", thermo: "M14 14.8V5a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0Z",
  alert: "M12 3 2 20h20L12 3Zm0 6v5m0 3v.5", check: "M5 12.5 10 17 19 7", power: "M12 3v9M6.3 6.3a8 8 0 1 0 11.4 0",
  plus: "M12 5v14M5 12h14", minus: "M5 12h14", close: "M6 6l12 12M18 6 6 18", image: "M4 5h16v14H4zM4 15l5-5 4 4 3-3 4 4",
  salt: "M7 21h10l-1.5-12h-7zM9 9V6a3 3 0 0 1 6 0v3M10 13h.01M14 15h.01M12 17h.01", filter: "M4 5h16l-6 8v6l-4 2v-8z",
  regen: "M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3M18 3v4h-4M6 21v-4h4", gauge: "M12 14l4-4M4 18a9 9 0 1 1 16 0",
  up: "M6 15l6-6 6 6", down: "M6 9l6 6 6-6", back: "M15 6l-6 6 6 6", stop: "M7 7h10v10H7z", calendar: "M4 6h16v14H4zM4 10h16M9 3v4M15 3v4",
  septic: "M3 10h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM7 10V6h10v4", chart: "M4 19V5M4 19h16M8 15l3-4 3 2 4-6",
  fan: "M10.827 16.379a6.085 6.085 0 0 1-8.618-7.002l5.412 1.45a6.082 6.082 0 0 1 7.002-8.618l-1.45 5.412a6.082 6.082 0 0 1 8.618 7.002l-5.412-1.45a6.082 6.082 0 0 1-7.002 8.618l1.45-5.412ZM12 12v.01",
};
const ico = (n, cls = "") => `<svg class="i ${cls}" viewBox="0 0 24 24"><path d="${ICON[n] || ""}"/></svg>`;

/* ================================================================== морфинг DOM: обновляем только изменившееся */
function morphAttrs(a, b) {
  for (const at of [...a.attributes]) if (!b.hasAttribute(at.name)) a.removeAttribute(at.name);
  for (const at of [...b.attributes]) if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value);
}
function morphNode(a, b) {
  if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) { a.replaceWith(b.cloneNode(true)); return; }
  if (a.nodeType === 3 || a.nodeType === 8) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  if (a.nodeType !== 1) return;
  if (b.hasAttribute("data-sig") && a.getAttribute("data-sig") === b.getAttribute("data-sig")) return;   // поддерево не изменилось
  if ((a.tagName === "INPUT" || a.tagName === "SELECT" || a.tagName === "TEXTAREA") && a.matches(":focus")) return;
  morphAttrs(a, b);
  if (a.tagName === "INPUT") { if (a.type === "checkbox") a.checked = b.hasAttribute("checked"); else if (a.value !== (b.getAttribute("value") ?? "")) a.value = b.getAttribute("value") ?? ""; }
  morphChildren(a, b);
  if (a.tagName === "SELECT") { const sel = b.querySelector("option[selected]"); if (sel) a.value = sel.value || sel.textContent; }
}
function morphChildren(a, b) {
  const ac = [...a.childNodes], bc = [...b.childNodes];
  const n = Math.max(ac.length, bc.length);
  for (let i = 0; i < n; i++) {
    if (i >= bc.length) { ac[i].remove(); continue; }
    if (i >= ac.length) { a.appendChild(bc[i].cloneNode(true)); continue; }
    const ka = ac[i].nodeType === 1 && ac[i].getAttribute("data-k"), kb = bc[i].nodeType === 1 && bc[i].getAttribute("data-k");
    if (ka !== kb) { ac[i].replaceWith(bc[i].cloneNode(true)); continue; }
    morphNode(ac[i], bc[i]);
  }
}
function morph(el, html) {
  const t = document.createElement("template");
  t.innerHTML = html;
  morphChildren(el, t.content);
}

/* ================================================================== данные */
let UI_CACHE = null, UI_PROMISE = null;
function loadUi(hass, force = false) {
  if (UI_CACHE && !force) return Promise.resolve(UI_CACHE);
  if (UI_PROMISE && !force) return UI_PROMISE;
  UI_PROMISE = hass.callWS({type: "boilernaya/ui"}).then(r => (UI_CACHE = r)).finally(() => { UI_PROMISE = null; });
  return UI_PROMISE;
}

/** Обёртка над hass + картой сущностей «домен/имя на ESP» -> состояние. */
class Ctx {
  constructor(hass, cfg, used) { this.hass = hass; this.cfg = cfg; this.used = used || new Set(); }
  eid(map, key) { return ((this.cfg.maps || {})[map] || {})[key] || null; }
  H(key) { return this.eid("H", key); }
  W(key) { return this.eid("W", key); }
  S(key) { return this.eid("S", key); }
  B(key) { return this.eid("B", key); }
  V(key) { return this.eid("V", key); }   // вентиляция: ключ целиком ("select/V02 Режим вентиляции") или поиск по началу
  vfind(prefix) { const k = Object.keys((this.cfg.maps || {}).V || {}).find(x => x.startsWith(prefix)); return k ? this.V(k) : null; }
  any(key) { return key.startsWith("V:") ? this.eid("V", key.slice(2)) : key.startsWith("B:") ? this.B(key.slice(2)) : key.startsWith("W:") ? this.W(key.slice(2)) : key.startsWith("S:") ? this.S(key.slice(2)) : key.startsWith("H:") ? this.H(key.slice(2)) : this.H(key); }
  st(eid) { if (!eid) return null; this.used.add(eid); return this.hass.states[eid] || null; }
  num(eid) { const s = this.st(eid); if (!s || BAD.has(s.state)) return null; const v = parseFloat(s.state); return Number.isFinite(v) ? v : null; }
  on(eid) { const s = this.st(eid); return !!s && s.state === "on"; }
  txt(eid) { const s = this.st(eid); return s && !BAD.has(s.state) ? s.state : null; }
  unit(eid) { const s = this.st(eid); const u = (s && s.attributes.unit_of_measurement) || ""; return UNITS[u] ?? u; }
  zones() { return (this.cfg.zones || []).filter(z => !z.inactive); }
  zkey(z, dom, suffix) { return `${dom}/${z.code} ${z.base}${suffix ? ": " + suffix : ""}`; }
  hfind(prefix) { const k = Object.keys((this.cfg.maps || {}).H || {}).find(x => x.startsWith(prefix)); return k ? this.H(k) : null; }
  zone(z) {
    const clim = this.H(this.zkey(z, "climate")), c = this.st(clim);
    const held = (this.txt(this.H("text_sensor/SN Удержание температуры")) || "").split(", ");
    const air = this.H(this.zkey(z, "sensor", "температура воздуха")), floor = this.H(this.zkey(z, "sensor", "температура пола"));
    const heatEid = this.hfind(`binary_sensor/${z.code} ${z.base}: реально греет`), powEid = this.hfind(`sensor/${z.code} ${z.base}: мощность нагрева`);
    return {
      airHeld: held.includes(`Z${z.n} воздух`), floorHeld: held.includes(`Z${z.n} пол`),
      ...z, clim, c, air, floor, airV: this.num(air), floorV: this.num(floor),
      cur: c && c.attributes.current_temperature != null ? +c.attributes.current_temperature : null,
      set: c && c.attributes.temperature != null ? +c.attributes.temperature : null,
      mode: c ? c.state : "unavailable", action: c ? c.attributes.hvac_action : null,
      preset: c ? c.attributes.preset_mode : null, presets: (c && c.attributes.preset_modes) || [],
      min: c ? c.attributes.min_temp : 15, max: c ? c.attributes.max_temp : 32, step: (c && c.attributes.target_temp_step) || 0.1,
      heatEid, real: heatEid ? this.on(heatEid) : false, powEid, pow: powEid ? this.num(powEid) : null,
      applied: this.txt(this.H(this.zkey(z, "text_sensor", "применённый режим"))),
      fault: this.on(this.H(`binary_sensor/Зона ${z.n}: неисправность ${12 + z.n}`)),
    };
  }
}

// Shared recorder reader for the HA panels and the mobile dashboard.
// Preserve on/off samples for binary spans. Only numeric sensors have a statistics fallback.
async function recorderBatch(hass, ids, hours) {
  const start_time = new Date(Date.now() - hours * 3600e3).toISOString();
  const read = async msg => {
    let timer;
    try {
      return await Promise.race([hass.callWS(msg), new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("История не ответила")), 15000);
      })]);
    } finally { clearTimeout(timer); }
  };
  const time = v => Number.isFinite(+v) ? +v * (+v < 1e11 ? 1000 : 1) : Date.parse(v);
  const history = await read({type: "history/history_during_period", start_time, entity_ids: ids,
    minimal_response: true, no_attributes: true, significant_changes_only: false}).catch(() => null);
  const series = {};
  for (const id of ids) {
    const rows = history?.[id];
    series[id] = (Array.isArray(rows) ? rows : []).map(p =>
      [time(p.lu ?? p.lc ?? p.last_updated ?? p.last_changed), p.s ?? p.state])
      .filter(p => Number.isFinite(p[0])).sort((a,b) => a[0] - b[0]);
  }
  const missing = ids.filter(id => hours >= 24 && id.startsWith("sensor.") &&
    !series[id].some(p => Number.isFinite(parseFloat(p[1]))));
  const stats = missing.length && await read({type: "recorder/statistics_during_period", start_time,
    statistic_ids: missing, period: hours === 24 ? "5minute" : "hour", types: ["mean","state"], units: {}}).catch(() => null);
  const estimated = new Set();
  for (const id of missing) {
    if (!Array.isArray(stats?.[id])) continue;
    const points = stats[id].map(p => [time(p.start), p.mean ?? p.state]).filter(p => p.every(Number.isFinite));
    if (points.length) {
      series[id] = points.sort((a,b) => a[0] - b[0]);
      estimated.add(id);
    }
  }
  return {series, estimated, failed: !history};
}

/* История за сутки для мини-графиков. */
class History {
  constructor() { this.data = {}; this.t = 0; this.busy = false; this.want = new Set(); }
  need(eid) { if (eid) this.want.add(eid); }
  async refresh(hass, force = false) {
    const ids = [...this.want].filter(Boolean);
    if (!ids.length || this.busy) return false;
    const missing = ids.some(i => !(i in this.data));
    if (!force && !missing && Date.now() - this.t < 300000) return false;
    this.busy = true;
    try {
      for (let i = 0; i < ids.length; i += 12) {
        const {series} = await recorderBatch(hass, ids.slice(i, i + 12), 24);
        for (const [id, rows] of Object.entries(series)) {
          if (rows.length || !this.data[id]) this.data[id] = rows;
        }
      }
      this.t = Date.now();
      return true;
    } catch (e) { console.warn("Бойлерная: история", e); return false; } finally { this.busy = false; }
  }
  series(eid, hass) { return toSeries(this.data[eid] || [], eid && hass.states[eid]); }
  onSpans(eid, hass) { return toSpans(this.data[eid] || [], eid && hass.states[eid]); }
}
function rinseTime(minutes) {
  const sec = Math.max(0, Math.round(minutes * 60));
  return Math.floor(sec / 60) + " мин" + (sec % 60 ? " " + sec % 60 + " с" : "");
}
function toSeries(raw, st) {
  const out = [];
  for (const [t, s] of raw) { const v = parseFloat(s); if (Number.isFinite(v)) out.push([t, v]); }
  if (st) { const v = parseFloat(st.state); if (Number.isFinite(v)) out.push([Date.now(), v]); }
  return out;
}
function toSpans(raw, st) {
  raw = [...raw]; if (st) raw.push([Date.now(), st.state]);
  const spans = []; let from = null;
  for (const [t, s] of raw) {
    if (s === "on" && from == null) from = t;
    else if (s !== "on" && from != null) { spans.push([from, t]); from = null; }
  }
  if (from != null) spans.push([from, Date.now()]);
  return spans;
}
/** Данные увеличенного графика за период: до 2 суток - история, дольше - долгосрочная статистика (если есть). */
async function chartData(hass, eid, hours, hourly = false) {
  const start = new Date(Date.now() - hours * 3600e3).toISOString();
  const isBin = eid.startsWith("binary_sensor.");
  if ((hours > 48 || hourly) && !isBin) {
    try {
      const r = await hass.callWS({type: "recorder/statistics_during_period", start_time: start, statistic_ids: [eid],
        period: hourly ? "hour" : hours > 24 * 8 ? "hour" : "5minute", types: ["mean", "min", "max", "state"], units: {}});
      const rows = r[eid] || [];
      if (rows.length > (hourly ? 0 : 3)) {
        const pts = rows.map(x => [typeof x.start === "number" ? x.start : Date.parse(x.start), x.mean ?? x.state]).filter(p => Number.isFinite(p[1]));
        const band = rows.filter(x => x.min != null && x.max != null).map(x => [typeof x.start === "number" ? x.start : Date.parse(x.start), x.min, x.max]);
        const st = hass.states[eid]; const v = st ? parseFloat(st.state) : NaN;
        if (!hourly && Number.isFinite(v)) pts.push([Date.now(), v]);
        return {pts, band, kind: "stat"};
      }
    } catch (e) { /* нет статистики - берём историю */ }
  }
  const {series, estimated} = await recorderBatch(hass, [eid], hours);
  const raw = series[eid];
  return isBin ? {spans: toSpans(raw, hass.states[eid]), kind: "bin"} :
    {pts: toSeries(raw, hass.states[eid]), kind: estimated.has(eid) ? "stat" : "hist"};
}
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
function heatingScheme(ctx, {compact = false, kind = "flow", hist = null, interactive = false} = {}) {
  if (kind === "plan") return renderHeatingPlan(ctx, {compact, hist, interactive});
  const d = heatData(ctx);
  const f = kind === "tiles" ? (compact ? hsTilesC : hsTiles) : (compact ? hsFlowC : hsFlow);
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
        <text y="-2" text-anchor="middle" class="n cc">${v.stN ? `этап ${fmt(v.stN, 0)}` : "промывка"}</text><text y="16" text-anchor="middle" class="l">${v.left != null ? rinseTime(v.left) : ""}</text>` :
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
  const vlabel = (v, x, reg) => `<text x="${x}" y="${bot + 22}" text-anchor="middle" class="n" ${G.compact ? `style="font-size:12px"` : ""}>${v.name}</text><text x="${x}" y="${bot + 38}" text-anchor="middle" class="l ${reg ? "cc" : ""}">${reg ? (G.compact ? "промывка" : esc((v.stage || "промывка").slice(0, 18))) : esc(vsub(v))}</text>${reg && !G.compact && v.left != null ? `<text x="${x}" y="${bot + 53}" text-anchor="middle" class="l cc">ещё ${rinseTime(v.left)}</text>` : ""}`;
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
    <text x="92" y="${h / 2 + 6}" class="v">${v.reg ? (v.left != null ? rinseTime(v.left) : "") : v.rem != null ? fmtAuto(v.rem) + " м³" : "—"}</text>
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
/* ================================================================== стили */
const STYLE = `
:host{display:block;min-height:100vh;font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;-webkit-font-smoothing:antialiased}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
.wrap{--glass2:color-mix(in srgb,var(--solid) 62%,transparent);min-height:100vh;background:var(--bgimg);background-attachment:fixed;color:var(--ink)}
.i{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
.top{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:10px;padding:12px 20px;backdrop-filter:blur(14px) saturate(1.2);-webkit-backdrop-filter:blur(14px);background:color-mix(in srgb,var(--bg) 55%,transparent);border-bottom:1px solid var(--line)}
.top h1{font-size:19px;margin:0;font-weight:750;letter-spacing:-.01em}
.top .sp{flex:1}
.ib{width:38px;height:38px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--ink);display:grid;place-items:center;cursor:pointer;transition:background .2s,transform .15s}
.ib:hover{background:var(--chip)}.ib:active{transform:scale(.95)}
.chipsT{display:flex;gap:6px;flex-wrap:wrap}
.chip{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:var(--chip);font-size:12.5px;color:var(--muted);white-space:nowrap}
.chip b{color:var(--ink);font-weight:650}.chip .d{width:7px;height:7px;border-radius:50%;background:var(--muted)}
.chip.ok .d{background:var(--ok)}.chip.bad{background:color-mix(in srgb,var(--bad) 14%,transparent);color:var(--bad)}.chip.bad .d{background:var(--bad)}
.chip.heat .d{background:var(--heat)}.chip.cold .d{background:var(--cold)}
.tabs{display:flex;gap:4px;padding:10px 20px 0;overflow-x:auto;scrollbar-width:none;max-width:1320px;margin:0 auto;position:relative}
.tabs::-webkit-scrollbar{display:none}
.tab{border:1px solid transparent;background:transparent;color:var(--muted);font:inherit;font-weight:650;padding:8px 14px;border-radius:12px;cursor:pointer;white-space:nowrap;transition:color .2s,background .25s,border-color .25s}
.tab:hover{color:var(--ink)}
.tab.on{background:var(--card);color:var(--ink);box-shadow:0 1px 2px rgba(0,0,0,.05);border-color:var(--line)}
main{max-width:1320px;margin:0 auto;padding:14px 20px 60px}
.pg{animation:pgin .32s cubic-bezier(.2,.7,.2,1) both}
@keyframes pgin{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
.anim-soft .pg{animation-duration:.18s}.anim-soft .pg{animation-name:pgfade}@keyframes pgfade{from{opacity:0}}
.anim-off *,.anim-off *:before,.anim-off *:after{animation:none!important;transition:none!important}
.grid{display:grid;gap:14px}
.g-hero{grid-template-columns:repeat(auto-fit,minmax(160px,1fr))}
.g-overview{grid-template-columns:repeat(3,minmax(0,1fr))}
@media(min-width:1350px){.g-overview{grid-template-columns:repeat(6,minmax(0,1fr))}}
.g-hero .val{overflow-wrap:anywhere}
.g-z{grid-template-columns:repeat(auto-fill,minmax(260px,1fr))}
.g-2{grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))}
.g-3{grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr))}
.card{background:var(--card);border:1px solid var(--line);border-radius:20px;padding:16px;backdrop-filter:blur(var(--blur)) saturate(1.15);-webkit-backdrop-filter:blur(var(--blur)) saturate(1.15);box-shadow:0 1px 2px rgba(0,0,0,.03),0 8px 24px -16px rgba(0,0,0,.18);transition:border-color .4s,box-shadow .3s,transform .2s}
.card h3{margin:0 0 10px;font-size:14px;font-weight:700;display:flex;align-items:center;gap:8px}
.card h3 .muted{font-weight:500}.card h3 .sp{flex:1}
.click{cursor:pointer}.click:hover{box-shadow:0 1px 2px rgba(0,0,0,.04),0 12px 28px -14px rgba(0,0,0,.25)}
.click:active{transform:scale(.99)}
.sec{margin:22px 0 10px;font-size:12.5px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.07em}
.sec:first-child{margin-top:4px}
.muted{color:var(--muted)}
.tile{display:flex;flex-direction:column;gap:2px;padding:14px 14px 10px;position:relative;overflow:hidden}
.tile .lbl{display:flex;align-items:center;gap:7px;color:var(--muted);font-size:12.5px;font-weight:600}
.tile .lbl .i{width:16px;height:16px}
.tile .val{font-size:24px;font-weight:780;letter-spacing:-.02em;line-height:1.15}
.tile .val small{font-size:13px;font-weight:600;color:var(--muted);margin-left:3px}
.tile .sub{font-size:12px;color:var(--muted);min-height:16px}
.tile .spark{width:100%;height:38px;display:block;margin-top:6px}
.tile.hot .val{color:var(--heat)}.tile.cold .val{color:var(--cold)}.tile.alarm{border-color:color-mix(in srgb,var(--bad) 45%,var(--line))}
.zc{padding:14px;display:flex;flex-direction:column;gap:8px}
.zc.on{border-color:color-mix(in srgb,var(--heat) 45%,var(--line))}
.zc.off{opacity:.62}
.zt{display:flex;align-items:center;gap:8px}.zt b{font-size:15px}.zt .sp{flex:1}
.badge{font-size:11.5px;font-weight:700;padding:3px 9px;border-radius:999px;background:var(--chip);color:var(--muted);white-space:nowrap;transition:background .4s,color .4s}
.badge.on{background:color-mix(in srgb,var(--heat) 16%,transparent);color:var(--heat)}
.badge.cold{background:color-mix(in srgb,var(--cold) 16%,transparent);color:var(--cold)}
.badge.bad{background:color-mix(in srgb,var(--bad) 15%,transparent);color:var(--bad)}
.badge.ok{background:color-mix(in srgb,var(--ok) 15%,transparent);color:var(--ok)}
.badge.warn{background:color-mix(in srgb,var(--warn) 18%,transparent);color:color-mix(in srgb,var(--warn) 80%,var(--ink))}
.zm{display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-width:0}.zm .zn{min-width:0}.zm .zd{font-size:12px;margin-top:3px;white-space:nowrap}.zm .stepper{flex:0 0 auto;margin-left:auto}
.zm .now{font-size:34px;font-weight:800;letter-spacing:-.03em;line-height:1}
.zm .now small{font-size:16px;color:var(--muted);font-weight:600}
.zm .sp{flex:1}
.stepper{display:flex;align-items:center;gap:4px;background:var(--chip);border-radius:14px;padding:3px}
.stepper button{width:32px;height:32px;border:0;border-radius:11px;background:var(--glass2);color:var(--ink);cursor:pointer;display:grid;place-items:center;transition:transform .12s,background .2s}
.stepper button:hover{background:color-mix(in srgb,var(--accent) 12%,var(--solid))}
.stepper button:active{transform:scale(.9)}
.stepper button .i{width:16px;height:16px}
.stepper .sv{min-width:50px;text-align:center;font-weight:750;font-size:15px;transition:color .3s}
.stepper .sv.pend{color:var(--accent)}
.spark{width:100%;display:block}
.chartable{cursor:zoom-in;border-radius:8px;transition:background .2s}.chartable:hover{background:color-mix(in srgb,var(--chip) 60%,transparent)}
.zfoot{display:flex;gap:10px;font-size:12px;color:var(--muted);flex-wrap:wrap}
.bar{height:4px;border-radius:9px;background:var(--line);overflow:hidden}.bar i{display:block;height:100%;background:var(--heat);border-radius:9px;transition:width .6s}
.bar.big{height:8px}
.banner{display:flex;gap:12px;align-items:flex-start;padding:12px 16px;border-radius:16px;background:color-mix(in srgb,var(--bad) 12%,var(--card));border:1px solid color-mix(in srgb,var(--bad) 35%,transparent);margin-bottom:14px}
.banner .i{color:var(--bad)}.banner.info{background:color-mix(in srgb,var(--warn) 12%,var(--card));border-color:color-mix(in srgb,var(--warn) 35%,transparent)}.banner.info .i{color:var(--warn)}
.vstat{margin-bottom:14px;display:flex;align-items:center;gap:14px;flex-wrap:wrap}.vstat .vs{display:flex;align-items:center;gap:10px}
.rng{display:flex;align-items:center;gap:10px;font-size:12px}.rng input{flex:1;min-width:0}
.schcard{padding:10px}.schcard.cmp>svg{display:block;max-width:500px;margin:0 auto}
.rows .r{display:flex;align-items:center;gap:12px;padding:10px 2px;border-bottom:1px solid var(--line)}
.rows .r:last-child{border-bottom:0}.rows .r .k{flex:1;min-width:0}.rows .r .k small{display:block;color:var(--muted);font-size:12px}
.rows .r .v{font-weight:650;text-align:right}
input[type=range]{accent-color:var(--accent)}
select,input[type=time],input[type=number]{font:inherit;color:var(--ink);background:var(--glass2);border:1px solid var(--line);border-radius:10px;padding:6px 9px}
.tg{position:relative;width:44px;height:26px;flex:none;display:inline-block}.tg input{opacity:0;width:0;height:0}
.tg i{position:absolute;inset:0;background:color-mix(in srgb,var(--muted) 35%,transparent);border-radius:999px;transition:.25s;cursor:pointer}
.tg i:before{content:"";position:absolute;width:20px;height:20px;left:3px;top:3px;background:#fff;border-radius:50%;transition:.25s cubic-bezier(.3,.7,.3,1.3);box-shadow:0 1px 2px rgba(0,0,0,.2)}
.tg input:checked+i{background:var(--accent)}.tg input:checked+i:before{transform:translateX(18px)}
.tg input:disabled+i{opacity:.5;cursor:default}
.btn{font:inherit;font-weight:650;border:1px solid var(--line);background:var(--glass2);color:var(--ink);border-radius:12px;padding:7px 14px;cursor:pointer;transition:background .2s,transform .12s;display:inline-flex;align-items:center;gap:6px}
.btn:hover{background:color-mix(in srgb,var(--accent) 10%,var(--solid))}.btn:active{transform:scale(.97)}
.btn.pri{background:var(--accent);color:#fff;border-color:transparent}.btn.pri:hover{background:color-mix(in srgb,var(--accent) 88%,#000)}
.btn.warn{color:var(--bad)}
.btn:disabled{opacity:.5;cursor:default}
.btn .i{width:16px;height:16px}
.pills{display:flex;gap:6px;flex-wrap:wrap}
.pill{font:inherit;font-size:12.5px;font-weight:650;border:1px solid var(--line);background:var(--glass2);color:var(--ink);border-radius:999px;padding:5px 12px;cursor:pointer;transition:background .2s,color .2s,border-color .2s}
.pill.on{background:var(--accent);border-color:transparent;color:#fff}
.lockbar{display:flex;align-items:center;gap:12px;padding:12px 16px;margin-bottom:14px}.lockbar .sp{flex:1}
.ov{position:fixed;inset:0;z-index:20;background:rgba(0,0,0,.18);display:flex;justify-content:flex-end;animation:ovin .2s both}
@keyframes ovin{from{background:rgba(0,0,0,0)}}
.drawer{width:min(440px,100%);height:100%;overflow:auto;background:var(--card);backdrop-filter:blur(calc(var(--blur) + 14px)) saturate(1.2);-webkit-backdrop-filter:blur(calc(var(--blur) + 14px)) saturate(1.2);border-left:1px solid var(--line);padding:18px 18px 40px;box-shadow:-10px 0 40px rgba(0,0,0,.12);animation:drin .3s cubic-bezier(.2,.7,.2,1) both}
@keyframes drin{from{transform:translateX(40px);opacity:0}}
.drawer h2{margin:0 0 4px;font-size:18px;display:flex;align-items:center}.drawer h2 .sp{flex:1}
.opt{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin:8px 0 6px}
.opt.o3{grid-template-columns:repeat(3,1fr)}
.sw{border:2px solid var(--line);border-radius:16px;overflow:hidden;cursor:pointer;background:var(--glass2);transition:border-color .2s,transform .15s}
.sw:hover{transform:translateY(-1px)}.sw.on{border-color:var(--accent)}
.sw .pv{height:64px;position:relative}
.sw .pv i{position:absolute;left:10px;right:10px;bottom:10px;height:20px;border-radius:8px;background:var(--card);border:1px solid var(--line)}
.sw span{display:block;padding:6px 10px;font-size:12.5px;font-weight:650}
button.sw{color:var(--ink);font:inherit;text-align:center;padding:8px;min-height:58px}
button.sw:disabled{opacity:.5;cursor:default;transform:none}
.dots{display:flex;gap:10px;flex-wrap:wrap;margin:8px 0}
.dot{width:34px;height:34px;border-radius:50%;border:3px solid var(--solid);box-shadow:0 0 0 1px var(--line);cursor:pointer;transition:transform .15s,box-shadow .2s;position:relative}
.dot.on{box-shadow:0 0 0 2px var(--ink)}.dot:hover{transform:scale(1.08)}
.dot.theme{background:conic-gradient(var(--accent) 0 50%,var(--chip) 50%)}
.pal{display:flex;height:18px;border-radius:6px;overflow:hidden;margin:8px 10px 0}.pal i{flex:1}
.empty{padding:40px;text-align:center;color:var(--muted)}
/* увеличенный график */
.cm{position:fixed;inset:0;z-index:30;background:rgba(0,0,0,.2);display:grid;place-items:center;padding:16px;animation:ovin .22s both}
.cmc{width:min(980px,100%);max-height:calc(100vh - 32px);overflow:auto;background:var(--card);backdrop-filter:blur(calc(var(--blur) + 14px)) saturate(1.2);-webkit-backdrop-filter:blur(calc(var(--blur) + 14px)) saturate(1.2);border:1px solid var(--line);border-radius:24px;padding:18px 18px 14px;box-shadow:0 30px 80px -30px rgba(0,0,0,.45);transform-origin:top left}
.cmh{display:flex;align-items:flex-start;gap:12px;margin-bottom:8px}.cmh .sp{flex:1}
.cmh .t{font-size:13px;color:var(--muted);font-weight:650}.cmh .v{font-size:30px;font-weight:800;letter-spacing:-.02em}
.cmb{position:relative}
.cmb svg.big{width:100%;height:auto;display:block;touch-action:pan-y}
.cmb .gl{stroke:var(--line);stroke-width:1}.cmb .ax{font-size:11px;fill:var(--muted)}
.cmb{transition:opacity .2s}.cmb.busy{opacity:.45}
.cmb .line{animation:fadein .42s ease-out both}.cmb .area{animation:ovin .6s both;animation-name:fadein}

@keyframes fadein{from{opacity:0}}
.tip{position:absolute;left:0;top:0;pointer-events:none;background:color-mix(in srgb,var(--ink) 82%,transparent);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);color:var(--solid);padding:6px 10px;border-radius:10px;font-size:12px;opacity:0;transition:opacity .15s;width:120px;text-align:center}
.tip b{display:block;font-size:14px}.tip span{opacity:.8}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;margin-top:10px}
.stats div{background:var(--chip);border-radius:12px;padding:8px 12px}.stats small{display:block;color:var(--muted);font-size:11.5px;font-weight:650}.stats b{font-size:15px}

/* септик */
.sept{padding:10px 4px 8px;margin:0 -4px;border-radius:12px}
.sept+.sept{border-top:1px solid var(--line)}
.sept .sh{display:flex;align-items:flex-end;gap:10px}.sept .sh .sp{flex:1}.sept .sh .muted{font-size:11.5px;margin-top:1px}
.sept .sv{white-space:nowrap}.sept .sv b{font-size:20px;letter-spacing:-.02em}
.sbar{position:relative;height:10px;border-radius:9px;background:var(--line);margin-top:8px}
.sbar i{position:absolute;left:0;top:0;bottom:0;border-radius:9px;transition:width .8s}
.sbar em{position:absolute;top:-4px;bottom:-4px;width:3px;border-radius:2px;transform:translateX(-1.5px);box-shadow:0 0 0 2px var(--card-solid,var(--solid))}
.sbar em.w{background:var(--warn)}.sbar em.m{background:var(--bad)}
.slab{display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:7px;font-size:11.5px;color:var(--muted)}
.slab span{display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.slab i{width:8px;height:8px;border-radius:3px;display:inline-block}.slab .dw{background:var(--warn)}.slab .dm{background:var(--bad)}
/* погода */
.wx{display:grid;grid-template-columns:170px 1fr;gap:12px;align-items:center}
.wx svg.art{width:170px;height:127px}
.wx .wt{font-size:40px;font-weight:800;letter-spacing:-.03em;line-height:1}
.wx .wd{color:var(--muted);margin:4px 0 10px;font-weight:600}
.fc{display:grid;grid-template-columns:repeat(6,1fr);gap:6px;margin-top:14px;padding-top:12px;border-top:1px solid var(--line);text-align:center}
.fc div{display:flex;flex-direction:column;align-items:center;gap:2px}.fc small{color:var(--muted);font-size:11.5px}.fc b{font-size:14px}
.fc svg.art.mini{width:46px;height:34px}
.wx .wf{display:flex;gap:14px;flex-wrap:wrap;font-size:12.5px;color:var(--muted)}.wx .wf b{color:var(--ink)}
.art .cl{animation:cldrift 9s ease-in-out infinite alternate}.art .cl2{animation:cldrift 12s ease-in-out infinite alternate-reverse}
@keyframes cldrift{to{transform:translateX(10px)}}
.art .rays{transform-box:fill-box;transform-origin:center;animation:bnspin 40s linear infinite}
.art .rain{animation:rain 1.1s linear infinite}.art .rain:nth-child(2n){animation-delay:.35s}.art .rain:nth-child(3n){animation-delay:.7s}
@keyframes rain{0%{transform:translate(0,-6px);opacity:0}20%{opacity:.9}100%{transform:translate(-4px,26px);opacity:0}}
.art .snow{animation:snow 3.2s linear infinite}.art .snow:nth-child(2n){animation-delay:1s}.art .snow:nth-child(3n){animation-delay:2s}
@keyframes snow{0%{transform:translate(0,-6px);opacity:0}20%{opacity:.95}100%{transform:translate(6px,30px);opacity:0}}
.art .fog{animation:cldrift 6s ease-in-out infinite alternate}
.art .flash{animation:flash 4s infinite}@keyframes flash{0%,88%,100%{opacity:0}90%,94%{opacity:1}}
.art .tw{animation:tw 3s ease-in-out infinite}.art .tw:nth-child(2n){animation-delay:1.4s}@keyframes tw{50%{opacity:.2}}
.art .gust{stroke-dasharray:30 60;animation:gust 2.4s linear infinite}@keyframes gust{to{stroke-dashoffset:-90}}
@keyframes bnspin{to{transform:rotate(360deg)}}
/* бойлер */
.boil{display:grid;grid-template-columns:170px 1fr;gap:18px;align-items:center}
.boil svg{width:170px;height:250px}
.boil .bt{font-size:44px;font-weight:800;letter-spacing:-.03em;line-height:1}
.boil .bwave{animation:bnwave2 5s linear infinite}@keyframes bnwave2{to{transform:translateX(-56px)}}
.boil .bub{animation:bub2 3s ease-in infinite;opacity:0}.boil .bub:nth-child(2){animation-delay:1s}.boil .bub:nth-child(3){animation-delay:2s}
@keyframes bub2{0%{transform:translateY(0);opacity:0}20%{opacity:.7}100%{transform:translateY(-120px);opacity:0}}
/* клапан водоочистки */
.lcd{background:#1d2a22;border-radius:12px;padding:12px 14px;font:700 22px ui-monospace,Menlo,Consolas,monospace;color:#b9f5c8;letter-spacing:.08em;text-align:center;box-shadow:inset 0 2px 8px rgba(0,0,0,.4);min-height:52px;display:flex;align-items:center;justify-content:center;gap:10px}
.lcd small{font-size:11px;opacity:.7;letter-spacing:.04em}
.keys{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:10px}
.keys .btn{justify-content:center;padding:10px 6px;font-size:13px}
.ring{width:120px;height:120px}
.vc{display:grid;grid-template-columns:120px 1fr;gap:16px;align-items:center}
@media (max-width:700px){
  .top{padding:10px 12px}.tabs{padding:8px 12px 0}main{padding:12px 12px 60px}
  .g-hero{grid-template-columns:repeat(2,1fr)}.tile .val{font-size:21px}.top .chipsT{display:none}
  .card{border-radius:18px}.cmc{padding:14px 12px;border-radius:20px}.cmh .v{font-size:24px}
  .wx{grid-template-columns:110px 1fr}.wx svg.art{width:110px;height:84px}.wx .wt{font-size:32px}
  .boil{grid-template-columns:120px 1fr}.boil svg{width:120px;height:180px}.boil .bt{font-size:34px}
  .vc{grid-template-columns:96px 1fr}.ring{width:96px;height:96px}
}`;

/* ================================================================== погода: анимированная картинка */
const WX_RU = {"clear-night": "Ясно", cloudy: "Облачно", exceptional: "Непогода", fog: "Туман", hail: "Град", lightning: "Гроза",
  "lightning-rainy": "Гроза с дождём", partlycloudy: "Переменная облачность", pouring: "Ливень", rainy: "Дождь", snowy: "Снег",
  "snowy-rainy": "Мокрый снег", sunny: "Солнечно", windy: "Ветрено", "windy-variant": "Ветрено, облачно"};
function weatherArt(cond, night) {
  const cloud = (x, y, s, cls, op = 1) => `<g class="${cls}" opacity="${op}"><path transform="translate(${x},${y}) scale(${s})" d="M14 40h44a14 14 0 0 0 2-27.9A20 20 0 0 0 22 16 12 12 0 0 0 14 40Z" fill="color-mix(in srgb,var(--muted) 30%,var(--solid))" stroke="color-mix(in srgb,var(--ink) 10%,transparent)"/></g>`;
  const sun = (x, y, r) => `<g><g class="rays" stroke="var(--warn)" stroke-width="2.5" stroke-linecap="round" opacity=".8">${[...Array(8)].map((_, i) => { const a = i * Math.PI / 4; return `<line x1="${x + Math.cos(a) * (r + 6)}" y1="${y + Math.sin(a) * (r + 6)}" x2="${x + Math.cos(a) * (r + 12)}" y2="${y + Math.sin(a) * (r + 12)}"/>`; }).join("")}</g>
    <circle cx="${x}" cy="${y}" r="${r}" fill="var(--warn)" opacity=".9"/></g>`;
  const moon = (x, y) => `<g><path d="M${x + 6} ${y - 18}a18 18 0 1 0 14 28a14 14 0 1 1 -14 -28Z" fill="color-mix(in srgb,var(--warn) 55%,var(--solid))"/><g fill="var(--muted)"><circle class="tw" cx="${x + 40}" cy="${y - 14}" r="1.6"/><circle class="tw" cx="${x + 52}" cy="${y + 6}" r="1.2"/><circle class="tw" cx="${x - 22}" cy="${y - 20}" r="1.3"/></g></g>`;
  const drops = (n, cls, ch) => `<g>${[...Array(n)].map((_, i) => cls === "snow" ? `<circle class="snow" cx="${44 + i * 13}" cy="${80 + (i % 2) * 6}" r="2.2" fill="var(--cold)" style="animation-delay:${(i * .45).toFixed(2)}s"/>` :
    `<line class="rain" x1="${46 + i * 12}" y1="${78 + (i % 2) * 5}" x2="${43 + i * 12}" y2="${87 + (i % 2) * 5}" stroke="var(--cold)" stroke-width="2.4" stroke-linecap="round" style="animation-delay:${(i * .22).toFixed(2)}s"/>`).join("")}</g>`;
  let body = "";
  const big = (op = 1) => cloud(22, 22, 1.25, "cl", op);
  switch (cond) {
    case "sunny": body = sun(75, 52, 22); break;
    case "clear-night": body = moon(70, 52); break;
    case "partlycloudy": body = (night ? moon(58, 38) : sun(56, 38, 16)) + cloud(36, 38, 1.05, "cl"); break;
    case "cloudy": body = cloud(8, 18, .9, "cl2", .7) + big(); break;
    case "rainy": body = big() + drops(5, "rain"); break;
    case "pouring": body = big() + drops(7, "rain"); break;
    case "snowy": body = big() + drops(5, "snow"); break;
    case "snowy-rainy": body = big() + drops(3, "rain") + `<g transform="translate(6,0)">${drops(3, "snow")}</g>`; break;
    case "hail": body = big() + drops(5, "snow"); break;
    case "lightning": case "lightning-rainy": body = big() + `<path class="flash" d="M78 72l-10 16h9l-5 14 14-20h-9l6-10z" fill="var(--warn)"/>` + (cond === "lightning-rainy" ? drops(4, "rain") : ""); break;
    case "fog": body = cloud(22, 14, 1.1, "cl", .8) + [0, 1, 2].map(i => `<line class="fog" x1="${30 + i * 6}" x2="${120 - i * 8}" y1="${78 + i * 9}" y2="${78 + i * 9}" stroke="var(--muted)" stroke-width="3" stroke-linecap="round" opacity=".5" style="animation-delay:${i * .8}s"/>`).join(""); break;
    case "windy": case "windy-variant": body = (cond === "windy-variant" ? cloud(40, 10, .9, "cl", .8) : "") + [0, 1, 2].map(i => `<path class="gust" d="M20 ${50 + i * 16} h70 a10 10 0 1 0 -10 -10" fill="none" stroke="var(--muted)" stroke-width="3" stroke-linecap="round" style="animation-delay:${i * .5}s"/>`).join(""); break;
    default: body = big(.9);
  }
  return `<svg class="art" viewBox="0 0 150 112">${body}</svg>`;
}

/* ================================================================== общие куски интерфейса */
function tileHtml(ctx, hist, o) {
  // o: {eid, label, icon, unit, d, color, cls, sub, ref, val, spans, nav, chart(true)}
  if (o.eid) hist.need(o.eid);
  const v = o.val != null ? o.val : ctx.num(o.eid);
  const u = o.unit ?? (o.eid ? ctx.unit(o.eid) : "");
  const pts = o.eid ? hist.series(o.eid, ctx.hass) : null;
  const act = o.nav ? `data-nav="${o.nav}"` : o.eid && o.chart !== false ? `data-chart="${o.eid}" data-color="${o.color || "acc"}" data-title="${esc(o.label)}"${o.ref != null ? ` data-ref="${o.ref}"` : ""}${o.spansEid ? ` data-spans="${o.spansEid}"` : ""}` : "";
  return `<div class="card tile ${o.cls || ""} ${act ? "click" : ""}" ${act}>
    <div class="lbl">${o.icon ? ico(o.icon) : ""}${esc(o.label)}</div>
    <div class="val">${typeof v === "string" ? esc(v) : fmt(v, o.d ?? 1)}<small>${esc(u)}</small></div>
    <div class="sub">${o.sub || ""}</div>
    ${o.eid ? spark(pts, {color: o.color || "acc", ref: o.ref, spans: o.spans}) : ""}
  </div>`;
}
function zoneCardHtml(ctx, hist, z, {big = false, pend = null} = {}) {
  const byFloor = z.floorV != null && (z.airV == null || /^(по )?пол(у)?$/i.test(z.applied || z.preset || ""));
  const t = byFloor ? z.floor : z.air;
  const reading = Number.isFinite(z.cur) ? z.cur : byFloor ? z.floorV : z.airV;
  const fallback = reading != null && !Number.isFinite(z.cur);
  hist.need(t); if (z.heatEid) hist.need(z.heatEid);
  const setv = pend != null ? pend : z.set, off = z.mode === "off";
  const state = off ? "off" : z.real ? "on" : "idle";
  const diff = Number.isFinite(z.cur) && z.set != null ? z.cur - z.set : null;
  return `<div class="card zc ${state}" data-k="z${z.n}">
    <div class="zt"><b>${esc(z.name)}</b><span class="sp"></span>
      ${z.fault ? `<span class="badge bad">неисправность</span>` : ""}
      <span class="badge ${state === "on" ? "on" : ""}">${off ? "выключена" : z.real ? "греет" : "ожидание"}</span></div>
    <div class="zm"><div class="zn"><div class="now">${reading == null ? "—" : fmt(reading, 1)+"<small>°</small>"}</div>
      <div class="muted zd">${fallback ? (byFloor ? "датчик пола" : "датчик воздуха") : diff == null || off ? "&nbsp;" : Math.abs(diff) < 0.15 ? "в норме" : diff > 0 ? `+${fmt(diff, 1)}° к цели` : `${fmt(diff, 1)}° к цели`}</div></div>
      <span class="sp"></span>
      ${off ? `<button class="btn" data-act="hvac" data-eid="${z.clim}" data-mode="heat">${ico("power")}Включить</button>` :
        `<div class="stepper"><button data-act="step" data-eid="${z.clim}" data-d="-1">${ico("minus")}</button><div class="sv ${pend != null ? "pend" : ""}">${fmt(setv, 1)}°</div><button data-act="step" data-eid="${z.clim}" data-d="1">${ico("plus")}</button></div>`}
    </div>
    <div class="chartable" data-chart="${t || ""}" data-color="heat" data-title="${esc(z.name)}" data-ref="${z.set ?? ""}" data-spans="${z.heatEid || ""}">
      ${spark(hist.series(t, ctx.hass), {h: big ? 100 : 42, color: "heat", ref: z.set, spans: z.heatEid ? hist.onSpans(z.heatEid, ctx.hass) : null})}</div>
    <div class="bar"><i style="width:${clamp(z.pow || 0, 0, 100)}%"></i></div>
    <div class="zfoot">${z.airV != null ? `<span>воздух ${fmt(z.airV, 1)}°${z.airHeld ? " (последнее)" : ""}</span>` : ""}${z.floorV != null ? `<span>пол ${fmt(z.floorV, 1)}°${z.floorHeld ? " (последнее)" : ""}</span>` : ""}
      <span>мощность ${fmt(z.pow, 0)} %</span>${z.preset ? `<span>по: ${esc(z.preset.toLowerCase())}</span>` : ""}</div>
    ${big ? `<div class="zt" style="margin-top:4px"><div class="pills">${z.presets.map(p => `<button class="pill ${p === z.preset ? "on" : ""}" data-act="preset" data-eid="${z.clim}" data-v="${esc(p)}">${esc(p)}</button>`).join("")}</div><span class="sp"></span>
      <label class="tg" title="Вкл/выкл"><input type="checkbox" data-act="hvacT" data-eid="${z.clim}" ${off ? "" : "checked"}><i></i></label></div>` : ""}
  </div>`;
}
/** Кольцо ресурса (водоочистка). */
function ringSvg(pct, color, label) {
  const r = 50, c = 2 * Math.PI * r, f = clamp((pct ?? 0) / 100, 0, 1);
  return `<svg class="ring" viewBox="0 0 120 120"><circle cx="60" cy="60" r="${r}" fill="none" stroke="var(--line)" stroke-width="10"/>
    <circle cx="60" cy="60" r="${r}" fill="none" stroke="${color}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${(c * f).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 60 60)" style="transition:stroke-dasharray .8s"/>
    <text x="60" y="62" text-anchor="middle" style="font-size:24px;font-weight:800;fill:var(--ink)">${pct == null ? "—" : fmt(pct, 0)}<tspan style="font-size:13px;fill:var(--muted)">%</tspan></text>
    <text x="60" y="80" text-anchor="middle" style="font-size:10.5px;fill:var(--muted)">${esc(label || "")}</text></svg>`;
}
/* ================================================================== панель */
const PAGES = {
  ventilation: [["v_overview", "Обзор"], ["v_controls", "Настройки"]],
  heating: [["overview", "Обзор"], ["scheme", "Схема"], ["zones", "Зоны"], ["climate", "Климат"], ["boiler", "Бойлер"],
    ["energy", "Энергия"], ["diag", "Диагностика"], ["settings", "Настройки"]],
  water: [["w_overview", "Обзор"], ["w_scheme", "Схема"], ["w_regen", "Регенерации"], ["w_salt", "Соль"], ["w_use", "Потребление"],
    ["w_filters", "Фильтры"], ["w_septic", "Септик"], ["w_diag", "Диагностика"], ["w_settings", "Настройки"]],
};

function ventilationHourlySeries(points) {
  const sorted = (points || []).filter(([t, v]) => Number.isFinite(t) && Number.isFinite(v))
    .sort((a, b) => a[0] - b[0]);
  /* Одна точка на календарный час. Мгновенные состояния интегрируем по
     длительности; готовые средние NVS добавляются отдельно, без повторного усреднения. */
  const hours = new Map();
  for (let i = 1; i < sorted.length; i++) {
    const value = sorted[i - 1][1], end = sorted[i][0];
    let t = sorted[i - 1][0];
    while (t < end) {
      const hour = Math.floor(t / 3600000) * 3600000;
      const next = Math.min(end, hour + 3600000);
      const row = hours.get(hour) || {area: 0, duration: 0};
      row.area += value * (next - t); row.duration += next - t;
      hours.set(hour, row); t = next;
    }
  }
  return [...hours.entries()].filter(([, row]) => row.duration > 0)
    .map(([hour, row]) => [hour, row.area / row.duration]);
}

const VENT_MODE_ORDER = ["Импульсный", "По времени", "По активности", "По присутствию", "По влажности"];
function ventilationModeSet(mode) {
  if (!mode || mode === "Выключено") return new Set();
  if (mode === "Непрерывно") return new Set([mode]);
  return new Set(String(mode).split(" + ").filter(m => VENT_MODE_ORDER.includes(m)));
}
function ventilationModeValue(modes) {
  if (modes.has("Непрерывно")) return "Непрерывно";
  const selected = VENT_MODE_ORDER.filter(m => modes.has(m));
  return selected.length ? selected.join(" + ") : "Выключено";
}

function mergeVentilationHistory(points, localPoints) {
  const rows = new Map();
  for (const point of localPoints || []) if (Number.isFinite(point[0]) && Number.isFinite(point[1])) rows.set(point[0], point);
  for (const point of points || []) if (Number.isFinite(point[0]) && Number.isFinite(point[1])) rows.set(point[0], point);
  return [...rows.values()].sort((a, b) => a[0] - b[0]);
}

function ventilationShareSeries(ventilation, heating) {
  const events = [
    ...(ventilation || []).map(([t, value]) => [t, "ventilation", value]),
    ...(heating || []).map(([t, value]) => [t, "heating", value]),
  ].filter(([t, _kind, value]) => Number.isFinite(t) && Number.isFinite(value))
    .sort((a, b) => a[0] - b[0]);
  let ventLoss = null, heatingLoss = null;
  const points = [];
  for (const [t, kind, value] of events) {
    if (kind === "ventilation") ventLoss = value;
    else heatingLoss = value;
    if (ventLoss != null && ventLoss >= 0 && heatingLoss != null && heatingLoss > 0) {
      const share = ventLoss / heatingLoss * 100;
      if (points.length && points[points.length - 1][0] === t) points[points.length - 1][1] = share;
      else points.push([t, share]);
    }
  }
  return points;
}

class BoilernayaPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({mode: "open"});
    this._page = (location.hash || "").replace("#", "");
    this._used = new Set(); this._sig = ""; this._hist = new History(); this._pend = {}; this._timers = {};
    this._unlocked = 0; this._drawer = false; this._chart = null; this._compact = false;
    this._ventLocal = {}; this._ventStats = {}; this._ventLocalKey = ""; this._ventLocalT = 0; this._ventLocalBusy = false;
    this.shadowRoot.innerHTML = `<style>${STYLE}</style><div class="root"></div>`;
    this._root = this.shadowRoot.querySelector(".root");
    this.shadowRoot.addEventListener("click", e => this._click(e));
    this.shadowRoot.addEventListener("keydown", e => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const el = e.composedPath()[0];
      if (!el.matches?.(".heat-plan [role=button], [role=button][data-chart]")) return;
      e.preventDefault();
      this._click(e);
    });
    this.shadowRoot.addEventListener("change", e => this._change(e));
    this.shadowRoot.addEventListener("input", e => { const el = e.composedPath()[0], a = el.dataset && el.dataset.act; if (a === "blur" || a === "glass") this._liveGlass(a, el.value); });
    this.shadowRoot.addEventListener("pointermove", e => this._hover(e));
    this.shadowRoot.addEventListener("pointerleave", e => this._hover(e), true);
    this._esc = e => { if (e.key === "Escape") { if (this._chart) this._closeChart(); else if (this._drawer) { this._drawer = false; this._render(); } } };
  }
  set panel(p) { this._panel = p; }
  get kind() { return (this._panel && this._panel.config && this._panel.config.kind) || "heating"; }
  set narrow(v) { if (this._narrow !== v) { this._narrow = v; this._queue(true); } }
  set hass(h) {
    this._hass = h;
    this._fresh(h);
    if (!this._cfg && !this._loading) this._load();
    this._queue();
  }
  /** Перезагружает открытую вкладку после обновления скрипта панели. */
  _fresh(h) {
    const now = Date.now();
    if (now - (this._freshT || 0) < 60000) return;
    const moduleUrl = h.panels?.[this._panel?.url_path]?.config?._panel_custom?.module_url;
    if (!moduleUrl) return;
    this._freshT = now;
    try {
      const want = new URL(moduleUrl, import.meta.url).searchParams.get("v");
      const mine = new URL(import.meta.url).searchParams.get("v");
      if (!want || !mine || want === mine || sessionStorage.getItem("bn_reload") === want) return;
      sessionStorage.setItem("bn_reload", want);
      location.reload();
    } catch (e) { /* Хранилище вкладки может быть недоступно. */ }
  }
  connectedCallback() {
    this._ro = new ResizeObserver(() => { if (this._calcCompact()) this._queue(true); });
    this._ro.observe(this);
    this._iv = setInterval(() => this._refreshHist(), 60000);
    window.addEventListener("keydown", this._esc);
  }
  disconnectedCallback() { this._ro && this._ro.disconnect(); clearInterval(this._iv); window.removeEventListener("keydown", this._esc); }
  async _load() {
    this._loading = true;
    try {
      this._cfg = await loadUi(this._hass, true); this._err = null;
      if (!this._evt) {
        this._evt = true;
        this._hass.connection.subscribeEvents(() => loadUi(this._hass, true).then(c => { this._cfg = c; this._queue(true); }), "boilernaya_ui_updated").catch(() => {});
      }
    } catch (e) { this._err = e.message || String(e); }
    this._loading = false; this._queue(true);
  }
  async _refreshHist(force) {
    if (!this._hass) return;
    const [haChanged, localChanged] = await Promise.all([
      this._hist.refresh(this._hass, force), this._refreshVentLocal(force),
    ]);
    if (haChanged || localChanged) this._queue(true);
  }
  /** Почасовой журнал ESP нужен и мини-карточкам, не только увеличенным графикам. */
  async _refreshVentLocal(force) {
    const ctx = this._ctx;
    if (!ctx || this.kind !== "ventilation" || this._page !== "v_overview" || this._ventLocalBusy) return false;
    const flow = ctx.vfind("sensor/V12"), ach = ctx.vfind("sensor/V13");
    const loss = ctx.cfg.maps.B?.ventilation_heat_loss || ctx.vfind("sensor/V14");
    const house = ctx.hfind("sensor/K4 Дом: теряет сейчас");
    const ids = [...new Set([flow, ach, loss].filter(Boolean))];
    const statIds = [...new Set([...ids, house].filter(Boolean))];
    if (!ids.length) return false;
    const key = statIds.join("|");
    if (!force && key === this._ventLocalKey && Date.now() - this._ventLocalT < 60000) return false;
    this._ventLocalKey = key; this._ventLocalT = Date.now(); this._ventLocalBusy = true;
    try {
      const start = new Date(Date.now() - 24 * 3600000).toISOString();
      const [rows, statistics] = await Promise.all([
        Promise.all(ids.map(entity_id => this._hass.callWS({
          type: "boilernaya/ventilation_history", entity_id, hours: 24,
        }).catch(() => null))),
        Promise.all(statIds.map(async eid => {
          const r = await this._hass.callWS({type: "recorder/statistics_during_period", start_time: start,
            statistic_ids: [eid], period: "hour", types: ["mean"], units: {}}).catch(() => null);
          return (r?.[eid] || []).map(x => [typeof x.start === "number" ? x.start : Date.parse(x.start), x.mean])
            .filter(([t, v]) => Number.isFinite(t) && Number.isFinite(v));
        })),
      ]);
      if (key !== this._ventLocalKey) return false;
      this._ventLocal = Object.fromEntries(ids.map((eid, i) => [eid, rows[i]?.points || []]));
      this._ventStats = Object.fromEntries(statIds.map((eid, i) => [eid, statistics[i]]));
      return true;
    } finally { this._ventLocalBusy = false; }
  }
  _queue(force) {
    if (force) this._sig = "";
    if (this._raf) return;
    this._raf = setTimeout(() => { this._raf = null; this._maybeRender(); }, 200);
  }
  /** ширина панели: компактные схемы до 820 px (ширину берём при каждой отрисовке - наблюдатель мог сработать до раскладки) */
  _calcCompact() { const w = this.getBoundingClientRect().width; if (!w) return false; const c = w < 820; if (c === this._compact) return false; this._compact = c; return true; }
  _sigOf() {
    const s = this._hass.states;
    let g = [this._page, this._drawer, this._unlocked, this._compact, this._narrow, this._chart && this._chart.stamp].join("|");
    for (const e of this._used) {
      const x = s[e];
      g += x ? x.state + "|" + (x.attributes.temperature ?? "") + (x.attributes.current_temperature ?? "")
        + (x.attributes.hvac_action ?? "") + (x.attributes.preset_mode ?? "")
        + "|" + (x.attributes.cost_at_current_tariff ?? "") : "-";
    }
    return g;
  }
  _maybeRender() {
    if (!this._hass) return;
    this._calcCompact();
    if (this._sig && this._sigOf() === this._sig) return;
    if (this._editing && Date.now() - this._editing < 4000) { this._queue(); return; }
    this._render();
  }
  get _ui() { return (this._cfg && this._cfg.ui) || {}; }
  _render() {
    this._calcCompact();
    this._used = new Set();
    const h = this._hass;
    if (this._err || !this._cfg) {
      const tv = themeVars({}, h && h.themes && h.themes.darkMode);
      this._root.innerHTML = `<div class="wrap" style="${tv.css}"><div class="empty">${this._err ? `Бойлерная: ${esc(this._err)}.<br>Проверьте, что компонент «Бойлерная» настроен.` : "Загрузка…"}</div></div>`;
      return;
    }
    CHART_STYLE = this._ui.chart || "smooth";
    const ctx = new Ctx(h, this._cfg, this._used); this._ctx = ctx;
    const pages = PAGES[this.kind] || PAGES.heating;
    if (!pages.some(p => p[0] === this._page)) this._page = pages[0][0];
    const fn = this[`_p_${this._page}`];
    let body = "";
    try { body = fn ? fn.call(this, ctx) : ""; } catch (e) { console.error(e); body = `<div class="empty">Ошибка страницы: ${esc(e.message)}</div>`; }
    const tv = themeVars(this._ui, h.themes && h.themes.darkMode);
    const anim = this._ui.anim || "full";
    const html = `<div class="wrap anim-${anim}" style="${tv.css}">
        <div class="top">
          ${this._narrow ? `<button class="ib" data-act="menu" title="Меню">${ico("menu")}</button>` : ""}
          <h1>${this.kind === "ventilation" ? "Вентиляция" : this.kind === "water" ? "Водоочистка" : "Отопление"}</h1>
          <div class="chipsT">${this.kind === "ventilation" ? "" : this.kind === "water" ? this._chipsW(ctx) : this._chips(ctx)}</div><div class="sp"></div>
          <button class="ib" data-act="drawer" title="Оформление">${ico("gear")}</button>
        </div>
        <div class="tabs">${pages.map(([id, t]) => `<button class="tab ${id === this._page ? "on" : ""}" data-page="${id}">${t}</button>`).join("")}</div>
        <main class="pg" data-k="pg-${this._page}">${body}</main>
        ${this._drawer ? this._drawerHtml(tv) : ""}
        ${this._chart ? this._chartHtml() : ""}
      </div>`;
    morph(this._root, html);
    this._sig = this._sigOf();
    if (this._chart && this._chart.flip) { const r = this._chart.flip; this._chart.flip = null; this._flip(r); }
    this._refreshHist();
  }

  /* --- увеличенный график */
  async _openChart(el) {
    const d = el.dataset;
    if (!d.chart) return;
    const st = this._hass.states[d.chart];
    const unit = st ? (UNITS[st.attributes.unit_of_measurement] ?? st.attributes.unit_of_measurement ?? "") : "";
    this._chartEl = el;
    this._chart = {eid: d.chart, title: d.title || (st && st.attributes.friendly_name) || "", color: d.color || "acc",
      ref: d.ref !== undefined && d.ref !== "" ? +d.ref : null, spansEid: d.spans || null,
      derived: d.derived || null, secondaryEid: d.secondary || null,
      current: d.value !== undefined && d.value !== "" ? +d.value : null, unit: d.unit ?? unit, hours: this._lastHours || 24,
      localHistory: d.localHistory === "1",
      data: null, loading: true, stamp: Date.now(), flip: this._ui.anim === "off" ? null : el.getBoundingClientRect()};
    this._render();
    this._loadChart();
  }
  _closeChart() {
    const c = this._chart; if (!c) return;
    const card = this._root.querySelector(".cmc"), ov = this._root.querySelector(".cm");
    const el = this._chartEl && this._chartEl.isConnected ? this._chartEl : null;
    const done = () => { this._chart = null; this._chartEl = null; this._render(); };
    if (!card || !card.animate || this._ui.anim === "off") return done();
    const f = card.getBoundingClientRect(), r = el ? el.getBoundingClientRect() : null;
    const dur = this._ui.anim === "soft" ? 160 : 280;
    const to = r && r.width ? `translate(${r.left - f.left}px,${r.top - f.top}px) scale(${r.width / f.width},${r.height / f.height})` : "scale(.96)";
    card.animate([{transform: "none", opacity: 1}, {transform: to, opacity: 0}], {duration: dur, easing: "cubic-bezier(.4,0,.6,1)", fill: "forwards"});
    if (ov) ov.animate([{background: "rgba(0,0,0,.32)"}, {background: "rgba(0,0,0,0)"}], {duration: dur, fill: "forwards"});
    setTimeout(done, dur);
  }
  async _loadChart() {
    const c = this._chart; if (!c) return;
    c.loading = true; c.stamp = Date.now(); this._render();
    try {
      const hourly = c.derived?.includes("average");
      let [data, sp, secondary, local] = await Promise.all([
        chartData(this._hass, c.eid, c.hours, hourly),
        c.spansEid ? chartData(this._hass, c.spansEid, c.hours) : null,
        c.secondaryEid ? chartData(this._hass, c.secondaryEid, c.hours, hourly) : null,
        hourly && c.localHistory ? this._hass.callWS({type: "boilernaya/ventilation_history", entity_id: c.eid, hours: c.hours}).catch(() => null) : null,
      ]);
      if (this._chart !== c) return;
      if (c.derived) {
        let points = data.pts || [];
        if (hourly) {
          if (data.kind !== "stat") points = ventilationHourlySeries(points);
          points = mergeVentilationHistory(points, local?.points);
        }
        if (c.derived.includes("share")) {
          const unit = this._hass.states[c.secondaryEid]?.attributes?.unit_of_measurement;
          const factor = unit === "kW" ? 1000 : 1;
          let secondaryPoints = secondary?.pts || [];
          if (hourly && secondary?.kind !== "stat") secondaryPoints = ventilationHourlySeries(secondaryPoints);
          points = ventilationShareSeries(points, secondaryPoints.map(([t, v]) => [t, v * factor]));
        }
        data = {...data, pts: points, band: null, kind: "hist"};
      }
      c.data = data; c.spans = sp ? sp.spans : null; c.dataHours = c.hours;
    } catch (e) { c.data = {pts: [], kind: "hist", err: e.message}; }
    c.loading = false; c.stamp = Date.now(); this._render();
  }
  _chartHtml() {
    const c = this._chart, st = this._hass.states[c.eid];
    let cur = c.current != null ? c.current : st ? st.state : "—"; const n = parseFloat(cur);
    if (c.current != null) cur = fmtAuto(c.current);
    else if (st && c.eid.startsWith("binary_sensor.")) cur = st.state === "on" ? "вкл" : "выкл";
    else if (Number.isFinite(n)) cur = fmtAuto(n);
    // размер графика не меняется между загрузкой и данными - ничего не прыгает
    const W = Math.min(980, Math.max(320, (this.clientWidth || 900) - 70)), Hc = W < 500 ? 240 : 300;
    let body, stats;
    if (c.data) { const r = bigChart(c.data, {color: c.color, ref: c.ref, hours: c.dataHours || c.hours, unit: c.unit, spans: c.spans, W, H: Hc, hourly: c.derived?.includes("average")}); body = r.svg; stats = r.stats; }
    else { body = `<svg viewBox="0 0 ${W} ${Hc}" class="big"><text x="${W / 2}" y="${Hc / 2}" text-anchor="middle" class="ax">Загрузка…</text></svg>`; stats = [["Мин", "—"], ["Макс", "—"], ["Среднее", "—"], ["Сейчас", "—"]]; }
    return `<div class="cm" data-act="chartclose"><div class="cmc" data-stop="1">
      <div class="cmh"><div><div class="t">${esc(c.title)}</div><div class="v">${esc(cur)} <span class="muted" style="font-size:16px">${esc(c.unit)}</span></div></div><span class="sp"></span>
        <button class="ib" data-act="chartclose2">${ico("close")}</button></div>
      <div class="pills" style="margin-bottom:10px">${PERIODS.map(([hh, t]) => `<button class="pill ${hh === c.hours ? "on" : ""}" data-act="period" data-v="${hh}">${t}</button>`).join("")}</div>
      <div class="cmb ${c.loading && c.data ? "busy" : ""}" data-sig="${c.stamp}${c.loading ? "l" : ""}">${body}<div class="tip"></div></div>
      <div class="stats">${(stats.length ? stats : [["", ""]]).map(([k, v]) => `<div><small>${k || "&nbsp;"}</small><b>${esc(v) || "&nbsp;"}</b></div>`).join("")}</div>
      ${c.data && c.data.kind === "stat" ? `<div class="muted" style="font-size:12px;margin-top:8px">Средние значения по долгосрочной статистике; полоса — разброс от минимума до максимума.</div>` : ""}
    </div></div>`;
  }
  _flip(r) {
    const card = this._root.querySelector(".cmc"); if (!card || !card.animate) return;
    const f = card.getBoundingClientRect();
    if (!f.width) return;
    const sx = r.width / f.width, sy = r.height / f.height;
    card.animate([{transform: `translate(${r.left - f.left}px,${r.top - f.top}px) scale(${sx},${sy})`, opacity: .4, borderRadius: "20px"},
      {transform: "none", opacity: 1}], {duration: this._ui.anim === "soft" ? 180 : 340, easing: "cubic-bezier(.2,.7,.2,1)"});
  }
  _hover(e) {
    if (!this._chart) return;
    const svg = e.composedPath().find(n => n.tagName === "svg" && n.dataset && n.dataset.hover);
    const tip = this._root.querySelector(".cmb .tip");
    if (!tip) return;
    if (!svg || e.type === "pointerleave") { const hv = this._root.querySelector(".cmb .hov"); if (hv) hv.style.display = "none"; tip.style.opacity = 0; return; }
    chartHover(svg, e, tip);
  }

  /* --- оформление */
  _drawerHtml(tv) {
    const ui = this._ui, dark = tv.theme.dark;
    const th = ui.theme || "auto", bg = ui.bg || "mist";
    const pv = (t, b) => { const x = themeVars({...ui, theme: t, bg: b}, this._hass.themes && this._hass.themes.darkMode); return `${x.css};background:var(--bgimg)`; };
    const accDot = ([id, n, c]) => `<div class="dot ${c ? "" : "theme"} ${(ui.accent || "theme") === id ? "on" : ""}" title="${n}" data-act="ui" data-k="accent" data-v="${id}" style="${c ? `background:${c[dark ? 1 : 0]}` : ""}"></div>`;
    const palSw = ([id, n, c]) => { const cols = c ? c[dark ? 1 : 0] : ["var(--heat)", "var(--cold)", "var(--accent)", "var(--warn)", "var(--ok)"];
      return `<div class="sw ${(ui.palette || "theme") === id ? "on" : ""}" data-act="ui" data-k="palette" data-v="${id}"><div class="pal">${cols.map(x => `<i style="background:${x}"></i>`).join("")}</div><span>${n}</span></div>`; };
    const pills = (k, list, cur) => `<div class="pills">${list.map(([id, n]) => `<button class="pill ${cur === id ? "on" : ""}" data-act="ui" data-k="${k}" data-v="${id}">${n}</button>`).join("")}</div>`;
    return `<div class="ov" data-act="close"><div class="drawer" data-stop="1">
      <h2>Оформление <span class="sp"></span><button class="ib" data-act="close2">${ico("close")}</button></h2>
      <div class="muted">Общее для приложения и панелей на всех устройствах.</div>
      <div class="sec">Тема</div>
      <div class="opt">${THEME_LIST.map(([id, n]) => `<div class="sw ${id === th ? "on" : ""}" data-act="ui" data-k="theme" data-v="${id}"><div class="pv" style="${pv(id, "aurora")}"><i></i></div><span>${n}</span></div>`).join("")}</div>
      <div class="sec">Кнопки и переключатели</div>
      <div class="dots">${ACCENTS.map(accDot).join("")}</div>
      <div class="sec">Фон</div>
      <div class="opt o3">${BGS.map(([id, n]) => `<div class="sw ${id === bg ? "on" : ""}" data-act="ui" data-k="bg" data-v="${id}"><div class="pv" style="${pv(th, id)}"></div><span>${n}</span></div>`).join("")}</div>
      <label class="btn">${ico("image")} Загрузить свою картинку<input type="file" accept="image/*" data-act="upload" hidden></label>
      <div class="sec">Схемы</div>
      <div class="muted" style="font-size:12.5px;margin-bottom:6px">Отопление</div>${pills("scheme_heat", HEAT_SCHEMES, ui.scheme_heat || "flow")}
      <div class="muted" style="font-size:12.5px;margin:10px 0 6px">Водоочистка</div>${pills("scheme_water", WATER_SCHEMES, ui.scheme_water || "flow")}
      <div class="sec">Графики</div>
      ${pills("chart", CHARTS, ui.chart || "smooth")}
      <div class="opt o3" style="margin-top:10px">${PALETTES.map(palSw).join("")}</div>
      <div class="sec">Анимации</div>
      ${pills("anim", ANIMS, ui.anim || "full")}
      <div class="sec">Прозрачность карточек</div>
      <div class="rng"><span class="muted">плотные</span><input type="range" min="0" max="90" step="5" value="${ui.glass ?? 28}" data-act="glass"><span class="muted">прозрачные</span></div>
      <div class="sec">Размытие фона под карточками</div>
      <div class="rng"><span class="muted">чётко</span><input type="range" min="0" max="40" value="${ui.blur ?? 18}" data-act="blur"><span class="muted">сильно</span></div>
      <div class="muted" style="margin-top:18px;font-size:12px">Панель «Бойлерной» ${BNP_VERSION}. Обычные панели «Отопление» и «Вода» остаются на месте.</div>
    </div></div>`;
  }
  _liveGlass(a, v) {
    const w = this._root.querySelector(".wrap"); if (!w) return;
    if (a === "blur") w.style.setProperty("--blur", v + "px");
    else w.style.setProperty("--card", `color-mix(in srgb,var(--solid) ${100 - clamp(+v, 0, 90)}%,transparent)`);
  }
  async _saveUi(patch) {
    this._cfg = {...this._cfg, ui: {...this._ui, ...patch}}; this._queue(true);   // сразу показываем
    try {
      const r = await this._hass.callWS({type: "boilernaya/ui_set", ui: patch});
      this._cfg = {...this._cfg, ui: r}; if (UI_CACHE) UI_CACHE.ui = r; this._queue(true);
    } catch (e) { alert("Не удалось сохранить: " + (e.message || e)); }
  }

  /* --- события */
  _go(page) {
    this._page = page; history.replaceState(null, "", "#" + page);
    const top = this._root.querySelector(".tabs"); if (top && window.scrollY > top.offsetTop) window.scrollTo({top: 0, behavior: this._ui.anim === "off" ? "auto" : "smooth"});
    this._render();
  }
  _click(e) {
    const path = e.composedPath();
    const el = path.find(n => n.dataset && (n.dataset.act || n.dataset.page || n.dataset.nav || n.dataset.chart));
    if (!el) return;
    const d = el.dataset, h = this._hass;
    if (d.page) return this._go(d.page);
    if (d.nav && !d.act) return this._go(d.nav);
    if (d.chart && !d.act) return this._openChart(el);
    switch (d.act) {
      case "menu": this.dispatchEvent(new Event("hass-toggle-menu", {bubbles: true, composed: true})); break;
      case "heat-topic": this._heatTopic=Number(d.v); this._render(); break;
      case "drawer": this._drawer = true; this._render(); break;
      case "close": if (path[0] !== el) return; this._drawer = false; this._render(); break;
      case "close2": this._drawer = false; this._render(); break;
      case "chartclose": if (path[0] !== el) return; this._closeChart(); break;
      case "chartclose2": this._closeChart(); break;
      case "period": this._chart.hours = this._lastHours = +d.v; this._loadChart(); break;
      case "ui": if (d.k === "bg" && d.v === "image" && !this._ui.bg_image) { this._root.querySelector('[data-act="upload"]').click(); break; } this._saveUi({[d.k]: d.v}); break;
      case "zone": this._go("zones"); break;
      case "step": {
        const s = h.states[d.eid]; if (!s) break;
        const step = s.attributes.target_temp_step || 0.1;
        const base = this._pend[d.eid] ?? +s.attributes.temperature;
        const v = Math.round(clamp(base + step * +d.d, s.attributes.min_temp, s.attributes.max_temp) * 10) / 10;
        this._pend[d.eid] = v; this._editing = Date.now(); this._render();
        clearTimeout(this._timers[d.eid]);
        this._timers[d.eid] = setTimeout(async () => {
          try { await h.callService("climate", "set_temperature", {entity_id: d.eid, temperature: v}); } catch (err) { alert(err.message || err); }
          setTimeout(() => { delete this._pend[d.eid]; this._editing = 0; this._queue(true); }, 2500);
        }, 900);
        break;
      }
      case "hvac": h.callService("climate", "set_hvac_mode", {entity_id: d.eid, hvac_mode: d.mode}); break;
      case "preset": h.callService("climate", "set_preset_mode", {entity_id: d.eid, preset_mode: d.v}); break;
      case "select": if (el.tagName === "BUTTON") h.callService("select", "select_option", {entity_id: d.eid, option: d.v}); break;
      case "vmode": {
        const current = ventilationModeSet(h.states[d.eid]?.state);
        if (d.v === "Выключено" || d.v === "Непрерывно") {
          current.clear();
          if (d.v !== "Выключено") current.add(d.v);
        } else if (current.has(d.v)) current.delete(d.v);
        else { current.delete("Непрерывно"); current.add(d.v); }
        h.callService("select", "select_option", {entity_id: d.eid, option: ventilationModeValue(current)});
        break;
      }
      case "press": if (!d.confirm || confirm(d.confirm)) h.callService("button", "press", {entity_id: d.eid}); break;
      case "lock":
        if (d.eid) h.callService("switch", d.v === "on" ? "turn_on" : "turn_off", {entity_id: d.eid});
        else { this._unlocked = d.v === "off" ? Date.now() + 10 * 60000 : 0; this._render(); }
        break;
    }
  }
  _change(e) {
    const el = e.composedPath()[0]; const d = el.dataset || {}; const h = this._hass;
    switch (d.act) {
      case "toggle": h.callService(d.eid.split(".")[0], el.checked ? "turn_on" : "turn_off", {entity_id: d.eid}); break;
      case "hvacT": h.callService("climate", "set_hvac_mode", {entity_id: d.eid, hvac_mode: el.checked ? "heat" : "off"}); break;
      case "select": h.callService("select", "select_option", {entity_id: d.eid, option: el.value}); break;
      case "number": h.callService("number", "set_value", {entity_id: d.eid, value: +el.value}); break;
      case "time": h.callService("time", "set_value", {entity_id: d.eid, time: el.value + ":00"}); break;
      case "blur": this._saveUi({blur: +el.value}); break;
      case "glass": this._saveUi({glass: +el.value}); break;
      case "upload": {
        const f = el.files && el.files[0]; if (!f) break;
        const img = new Image(), url = URL.createObjectURL(f);
        img.onload = () => {
          const k = Math.min(1, 2200 / Math.max(img.width, img.height));
          const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          this._saveUi({bg_image_data: c.toDataURL("image/jpeg", 0.85)});
          URL.revokeObjectURL(url);
        };
        img.src = url;
        break;
      }
    }
  }

  /* --- общие элементы страниц */
  _p_v_overview(ctx) {
    if (!Object.keys(ctx.cfg.maps.V || {}).length) return `<div class="card"><h3>Вентиляция</h3><div class="muted">Устройство вентиляции не найдено.</div></div>`;
    const req = ctx.vfind("binary_sensor/V11");            // запрос вентиляции
    const flow = ctx.vfind("sensor/V12"), ach = ctx.vfind("sensor/V13");
    const firmwareLoss = ctx.vfind("sensor/V14");
    const loss = ctx.cfg.maps.B?.ventilation_heat_loss || firmwareLoss;
    const houseLoss = ctx.hfind("sensor/K4 Дом: теряет сейчас");
    for (const eid of [req, flow, ach, loss, houseLoss]) if (eid) this._hist.need(eid);
    const modeEid = ctx.vfind("select/V02"), methodEid = ctx.vfind("select/V18");
    const mode = modeEid ? (ctx.st(modeEid) || {}).state : null;
    const method = methodEid ? (ctx.st(methodEid) || {}).state : null;
    const request = req ? (ctx.st(req) || {}).state : null;
    const requestLabel = request === "on" ? "запрошено" : request === "off" ? "не запрошено" : "нет данных";
    const requestClass = request === "on" ? "heat" : request === "off" ? "ok" : "";
    const flowSeries = flow ? this._hist.series(flow, this._hass) : [];
    const achSeries = ach ? this._hist.series(ach, this._hass) : [];
    const lossNow = loss ? ctx.num(loss) : null;
    const lossSeries = loss ? this._hist.series(loss, this._hass) : [];
    const hourly = (eid, raw) => mergeVentilationHistory(
      this._ventStats?.[eid]?.length ? this._ventStats[eid] : ventilationHourlySeries(raw), this._ventLocal?.[eid]);
    const flowHours = flow ? hourly(flow, flowSeries) : [];
    const achHours = ach ? hourly(ach, achSeries) : [];
    const lossHours = loss ? hourly(loss, lossSeries) : [];
    const houseState = houseLoss ? ctx.st(houseLoss) : null;
    const houseFactor = houseState?.attributes?.unit_of_measurement === "kW" ? 1000
      : houseState?.attributes?.unit_of_measurement === "W" ? 1 : null;
    const houseSeries = houseLoss && houseFactor != null
      ? this._hist.series(houseLoss, this._hass).map(([t, v]) => [t, v * houseFactor]) : [];
    const shareSeries = ventilationShareSeries(lossSeries, houseSeries);
    const houseHours = houseLoss && this._ventStats?.[houseLoss]?.length ? this._ventStats[houseLoss].map(([t, v]) => [t, v * houseFactor])
      : ventilationHourlySeries(houseSeries);
    const shareHours = ventilationShareSeries(lossHours, houseHours);
    const houseNow = houseLoss ? ctx.num(houseLoss) : null;
    const shareNow = lossNow != null && houseNow != null && houseFactor != null && houseNow > 0
      ? lossNow / (houseNow * houseFactor) * 100 : null;
    const metrics = [
      {key: "flow", eid: flow, label: "Расход воздуха", icon: "fan", color: "acc", unit: flow ? ctx.unit(flow) : "", d: 1,
        now: flow ? ctx.num(flow) : null, series: flowSeries, hourly: flowHours},
      {key: "ach", eid: ach, label: "Кратность воздухообмена", icon: "wind", color: "acc", unit: ach ? ctx.unit(ach) : "", d: 2,
        now: ach ? ctx.num(ach) : null, series: achSeries, hourly: achHours},
      {key: "loss", eid: loss, label: "Теплопотери на вентиляцию", icon: "flame", color: "heat", unit: loss ? ctx.unit(loss) : "Вт", d: 0,
        now: lossNow, series: lossSeries, hourly: lossHours, spans: req ? this._hist.onSpans(req, this._hass) : null},
      {key: "share", eid: null, label: "Доля потерь на вентиляцию", icon: "chart", color: "warn", unit: "%", d: 1,
        now: shareNow, series: shareSeries, hourly: shareHours},
    ];
    const chartCard = (metric, hourly) => {
      const points = hourly ? metric.hourly : metric.series;
      const value = hourly ? (points.length ? points[points.length - 1][1] : null) : metric.now;
      const source = metric.key === "share" ? loss : metric.eid;
      const available = source && (metric.key !== "share" || houseLoss);
      const action = available
        ? `data-chart="${source}" data-color="${metric.color}" data-title="${esc(metric.label + (hourly ? " · среднее за час" : ""))}"
           data-value="${value ?? ""}" data-unit="${esc(metric.unit)}" data-derived="${metric.key === "share" ? hourly ? "average-share" : "share" : hourly ? "average" : ""}"
           ${metric.key === "share" ? `data-secondary="${houseLoss}"` : ""} data-local-history="1" role="button" tabindex="0" aria-label="Открыть историю: ${esc(metric.label)}"` : "";
      const currentHour = Math.floor(Date.now() / 3600000) * 3600000;
      const hourlyLabel = points.length && points[points.length - 1][0] === currentHour ? "Среднее с начала текущего часа" : "Среднее за завершённый час";
      const sub = metric.key === "share" && !houseLoss ? "Для сравнения нужен датчик K4 «Дом: теряет сейчас»"
        : hourly && !points.length ? "Нет почасовых данных"
        : (hourly ? hourlyLabel : "Мгновенное значение") + (available ? " · нажмите для истории" : "");
      return `<div class="card tile ${action ? "click" : ""}" data-vent-chart="${hourly ? "hourly" : "instant"}" data-vent-metric="${metric.key}" ${action}>
        <div class="lbl">${ico(metric.icon)}${esc(metric.label)}</div>
        <div class="val">${fmt(value, metric.d)}<small>${esc(metric.unit)}</small></div><div class="sub">${sub}</div>
        ${spark(points, {color: metric.color, hours: 24, spans: hourly ? null : metric.spans})}</div>`;
    };
    // прочие сенсоры устройства (кроме основных графиков и запроса) - строками
    const extra = Object.entries(ctx.cfg.maps.V).filter(([k]) => /^(sensor|binary_sensor)\/V\d+ /.test(k) && ![flow, ach, firmwareLoss, req].includes(ctx.V(k)));
    return `
      <div class="card vstat"><div class="chipsT">
        <span class="chip ${requestClass}"><i class="d"></i>Запрос реле <b>${requestLabel}</b></span>
        ${mode ? `<span class="chip"><i class="d"></i>Режим <b>${esc(mode)}</b></span>` : ""}
        ${method && method !== "Не выбран" ? `<span class="chip"><i class="d"></i>Расход <b>${esc(method)}</b></span>` : ""}
      </div><div class="muted">Запрос показывает команду реле, но не подтверждает вращение вентилятора.</div></div>
      ${loss && lossNow == null ? `<div class="card"><b>Теплопотери пока не рассчитаны</b><div class="muted">Выберите датчики температуры внутри помещения и на улице, а также подходящий источник расхода в приложении «Бойлерная» → «Настройки вентиляции».</div></div>` : ""}
      ${ctx.vfind("select/R01 ") && ctx.st(ctx.vfind("select/R01 "))?.state!=="Выключено" ? `
        <div class="sec">Рекуператор · явное тепло</div>
        <div class="card"><div class="muted">Расчёт отдельно от вытяжного реле. Нагрузка после теплообменника учитывает преднагрев.</div>
        <div class="rows">${Object.entries(ctx.cfg.maps.V).filter(([k])=>/^(text_sensor|sensor)\/R(09|1[0-7]|19|2[01]) /.test(k))
          .sort(([a],[b])=>a.split("/")[1].localeCompare(b.split("/")[1])).map(([k,e])=>this._row(ctx,e,k.split("/")[1].slice(4))).join("")}</div></div>`:""}
      <div class="sec">Мгновенные значения · история за 24 часа</div>
      <div class="grid g-hero" data-vent-charts="instant">${metrics.map(metric => chartCard(metric, false)).join("")}</div>
      <div class="sec">Средние по часам · история за 24 часа</div>
      <div class="grid g-hero" data-vent-charts="hourly">${metrics.map(metric => chartCard(metric, true)).join("")}</div>
      <div class="card muted">Контроллер хранит почасовую историю расхода, кратности и теплопотерь в своей flash-памяти 30 суток и дополняет ею часовые графики после перерыва связи с Home Assistant.</div>
      ${extra.length ? `
      <div class="sec">Датчики</div>
      <div class="card">${extra.map(([key, eid]) => this._row(ctx, eid, key.split("/")[1].replace(/^V\d+ /, ""))).join("")}</div>` : ""}`;
  }
  _p_v_controls(ctx) {
    const lock = this._lockbar(ctx);
    const maps = ctx.cfg.maps.V || {};
    const key = Object.keys(maps).find(k => k.startsWith("select/V02 "));
    if (!key) return lock.html + `<div class="card"><h3>Настройки</h3><div class="muted">Режим вентиляции не найден.</div></div>`;
    const eid = maps[key], mode = ctx.st(eid)?.state, selected = ventilationModeSet(mode);
    const tiles = ["Выключено", "Непрерывно", ...VENT_MODE_ORDER].map(m => {
      const on = m === "Выключено" ? !selected.size : selected.has(m);
      return `<button class="sw ${on ? "on" : ""}" data-act="vmode" data-eid="${eid}" data-v="${m}" aria-pressed="${on}" ${lock.locked ? "disabled" : ""}>${m}</button>`;
    }).join("");
    const vkey = prefix => { const k = Object.keys(maps).find(x => x.startsWith(prefix)); return k ? "V:" + k : null; };
    const sections = [
      ["Рекуператор · расчёт без управления реле", ["select/R01 ", "number/R04 ", "number/R05 "].map(vkey).filter(Boolean)],
      ["Вентиляторы · расчёт заданий", ["select/R02 ", "number/R06 ", "select/R03 ", "number/R07 "].map(vkey).filter(Boolean)],
      ["Расход и помещение", ["select/V18 ", "number/V03 ", "number/V04 ", "number/V05 ", "number/V06 "].map(vkey).filter(Boolean)],
      ["Расписание и влажность", ["number/V07 ", "number/V08 ", "number/V09 ", "number/V10 ", "number/V19 ", "number/V20 "].map(vkey).filter(Boolean)],
    ];
    return lock.html + `<div class="card"><h3>Режимы работы</h3><div class="opt o3">${tiles}</div>
      <div class="muted">Нажимайте плитки, чтобы включить один или несколько режимов. Выбранные автоматические режимы объединяются по «ИЛИ»: вытяжка работает, если сработал хотя бы один. «Непрерывно» и «Выключено» отменяют остальные. «Импульсный + По времени» даёт импульсы только внутри расписания. «По влажности» включает вытяжку выше порога и выключает её ниже порога минус гистерезис. При потере связи с Home Assistant режимы и последние состояния внешних датчиков сохраняются; новые показания появятся после восстановления связи.</div></div>
      ${this._settingsGrid(ctx, sections, lock.locked)}
      <div class="card muted">Датчик влажности и остальные источники выбираются в приложении «Бойлерная» → «Настройки вентиляции».</div>`;
  }
  _tile(ctx, o) { return tileHtml(ctx, this._hist, o); }
  _row(ctx, eid, label, kind = "") {
    const s = ctx.st(eid);
    if (!s) return "";
    let v = s.state;
    if (BAD.has(v)) v = "—";
    else if (eid.startsWith("binary_sensor.")) {
      const on = v === "on";
      const txt = kind === "alarm" ? (on ? "да" : "нет") : kind === "link" ? (on ? "на связи" : "нет связи") : kind === "lock" ? (on ? "заблокирован" : "разблокирован") : on ? "работает" : "стоит";
      const cls = kind === "alarm" ? (on ? "bad" : "ok") : kind === "link" ? (on ? "ok" : "bad") : on ? "on" : "";
      return `<div class="r"><div class="k">${esc(label)}</div><span class="badge ${cls}">${txt}</span></div>`;
    } else if (/^-?\d+(\.\d+)?$/.test(v)) { const n = parseFloat(v), u = s.attributes.unit_of_measurement || ""; v = fmtAuto(n) + " " + (UNITS[u] ?? u); }
    else if (/^\d{4}-\d\d-\d\dT/.test(v)) v = when(v);
    const clickable = eid.startsWith("sensor.") && /^-?\d/.test(s.state);
    return `<div class="r ${clickable ? "chartable" : ""}" ${clickable ? `data-chart="${eid}" data-title="${esc(label)}"` : ""}><div class="k">${esc(label)}</div><div class="v">${esc(v)}</div></div>`;
  }
  _ctl(ctx, key, locked, label) {
    const e = ctx.any(key);
    const s = ctx.st(e);
    if (!s) return "";
    const name = label || (key.startsWith("B:") ? (s.attributes.friendly_name || key).replace(/^(Бойлерная|Отопление|Водоочистка)\s*/, "") : (k => LABELS_W[k] || k)(key.replace(/^[A-Z]:/, "").split("/")[1].replace(/^K\d+ /, "")));
    const dom = e.split(".")[0], dis = locked ? "disabled" : "";
    let c = "";
    if (dom === "switch" || dom === "input_boolean") c = `<label class="tg"><input type="checkbox" data-act="toggle" data-eid="${e}" ${s.state === "on" ? "checked" : ""} ${dis}><i></i></label>`;
    else if (dom === "select") c = `<select data-act="select" data-eid="${e}" ${dis}>${(s.attributes.options || []).map(o => `<option ${o === s.state ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>`;
    else if (dom === "number") { const u = s.attributes.unit_of_measurement || ""; c = `<input type="number" data-act="number" data-eid="${e}" value="${esc(s.state)}" min="${s.attributes.min}" max="${s.attributes.max}" step="${s.attributes.step}" style="width:96px;text-align:right" ${dis}> <span class="muted">${esc(UNITS[u] ?? u)}</span>`; }
    else if (dom === "time") c = `<input type="time" data-act="time" data-eid="${e}" value="${esc(String(s.state).slice(0, 5))}" ${dis}>`;
    else if (dom === "button") c = `<button class="btn" data-act="press" data-eid="${e}" data-confirm="${esc(name)}?" ${dis}>Выполнить</button>`;
    else { let v = s.state; if (/^-?\d+(\.\d+)?$/.test(v)) v = fmtAuto(+v) + " " + (UNITS[s.attributes.unit_of_measurement] ?? s.attributes.unit_of_measurement ?? ""); c = `<div class="v">${esc(BAD.has(s.state) ? "—" : v)}</div>`; }
    return `<div class="r"><div class="k">${esc(name)}</div>${c}</div>`;
  }
  _lockbar(ctx) {
    const lockE = ctx.B("settings_lock");
    const locked = lockE ? ctx.on(lockE) : Date.now() > this._unlocked;
    const admin = this._cfg.admin;
    return {locked: locked || !admin, html: `<div class="card lockbar">${ico(locked ? "lock" : "unlock")}<div><b>${locked ? "Настройки заблокированы" : "Настройки открыты"}</b><div class="muted">${admin ? "Защита от случайных изменений. Блокировка общая с обычными панелями." : "Менять настройки может только администратор."}</div></div><span class="sp"></span>
      ${admin ? `<button class="btn ${locked ? "pri" : ""}" data-act="lock" data-eid="${lockE || ""}" data-v="${locked ? "off" : "on"}">${ico(locked ? "unlock" : "lock")}${locked ? "Разблокировать" : "Заблокировать"}</button>` : ""}</div>`};
  }
  _settingsGrid(ctx, sections, locked) {
    return `<div class="grid g-2">${sections.map(([title, keys]) => {
      const rows = keys.map(k => Array.isArray(k) ? this._ctl(ctx, k[0], locked, k[1]) : this._ctl(ctx, k, locked)).filter(Boolean).join("");
      return rows ? `<div class="card"><h3>${esc(title)}</h3><div class="rows">${rows}</div></div>` : "";
    }).join("")}</div>`;
  }
}
/* ================================================================== страницы «Отопление» */
const SETTINGS_HEAT = [
  ["Общие", ["switch/Отопление: общий выключатель", "select/Сценарий отопления", "select/Счётчик энергии: мощность котла", "switch/Диагностика: включена"]],
  ["Климат и прогноз", ["select/K10 Климат: режим", "select/K11 Солнце: источник", "switch/K14 Климат: термоголовки установлены",
    "number/K12 Климат: горизонт прогноза", "number/K13 Климат: вес подпитки по погоде", "number/Прогноз 1: вес, %",
    "number/Прогноз 2: макс. изменение, °C", "number/Ветер 3: поправка температуры", "B:forecast_enabled", "B:forecast_auto",
    "sensor/K9 Климат: обучение", "button/K15 Климат: сбросить обучение"]],
  ["Бойлер и ГВС", ["number/Бойлер: гистерезис", "switch/K19 Бойлер: ограничение ГВС", "select/Рециркуляция: режим",
    "number/Рециркуляция: период", "number/Рециркуляция: длительность импульса", "time/Рециркуляция: начало", "time/Рециркуляция: конец",
    "switch/K23 Стерилизация: раз в неделю", "select/K24 Стерилизация: день недели", "time/K25 Стерилизация: время начала",
    "button/K26 Стерилизация: запустить сейчас", "button/K27 Стерилизация: отменить"]],
  ["Тревоги и уведомления", ["number/Тревога 3: бойлер холоднее, °C", "number/Тревога 4: бойлер холодный дольше, мин",
    "number/Тревога 5: зона ниже уставки на, °C", "number/Тревога 6: зона ниже уставки дольше, мин", "B:notify_faults",
    "B:notify_alerts", "B:notify_load", "B:load_threshold", "B:notify_phones", "B:alice_voice", "B:alice_from", "B:alice_to", "B:test_notify"]],
  ["Циклы и вентиляция", ["switch/A11 Отопление: длинный цикл", "number/A12 Вентиляция: адрес RTU"]],
  ["ПИД зон", ["number/ПИД зон: Kp", "number/ПИД зон: Ki", "number/ПИД зон: Kd", "number/ПИД зон: мин. скважность"]],
  ["Энергия", ["number/Счётчик энергии: цена за кВт·ч", "button/Счётчик энергии: сбросить"]],
];
const RP_LINK_FAULT = "binary_sensor/Связь: RP2040 8";
const FAULTS = [[RP_LINK_FAULT, "Связь с RP2040"], ["binary_sensor/Связь: плата гальваноразвязки 7", "Связь с платой гальваноразвязки"],
  ["binary_sensor/Бойлер: датчик неисправен 9", "Датчик бойлера"], ["binary_sensor/Датчики подача-обратка 10", "Датчики подачи/обратки"],
  ["binary_sensor/Насос пола: неисправность 11", "Насос тёплого пола"], ["binary_sensor/Насос бойлера: неисправность 12", "Насос бойлера"]];

/** Бойлер - карточка того же вида, что термостат зоны. */
function boilerCardHtml(ctx, hist, pend) {
  const H = k => ctx.H(k);
  const ce = H("climate/Boiler Бойлер"), c = ctx.st(ce);
  if (!c) return "";
  const cur = c.attributes.current_temperature != null ? +c.attributes.current_temperature : null;
  const set0 = c.attributes.temperature != null ? +c.attributes.temperature : null, setv = pend ?? set0;
  const off = c.state === "off", charging = ctx.on(H("binary_sensor/Бойлер: идёт зарядка 5"));
  const rec = ctx.on(H("binary_sensor/Насос: рециркуляция ГВС 3")), alarm = ctx.on(H("binary_sensor/Тревога 1: нет горячей воды"));
  const tE = H("sensor/Boiler Бойлер: температура"), chg = H("binary_sensor/Бойлер: идёт зарядка 5");
  hist.need(tE); if (chg) hist.need(chg);
  const diff = cur != null && set0 != null ? cur - set0 : null;
  const pct = cur != null && set0 ? clamp(cur / set0 * 100, 0, 100) : 0;
  return `<div class="card zc ${charging ? "on" : off ? "off" : "idle"}" data-k="boiler">
    <div class="zt">${ico("drop")}<b>Горячая вода</b><span class="sp"></span>
      ${alarm ? `<span class="badge bad">нет горячей воды</span>` : ""}<span class="badge ${charging ? "on" : ""}">${off ? "выключен" : charging ? "греется" : "готов"}</span></div>
    <div class="zm"><div class="now">${fmt(cur, 1)}<small>°</small></div>
      <div class="muted" style="padding-bottom:4px">${diff == null || off ? "" : Math.abs(diff) < 1 ? "в норме" : diff > 0 ? `+${fmt(diff, 1)}°` : `${fmt(diff, 1)}°`}</div><span class="sp"></span>
      ${off ? `<button class="btn" data-act="hvac" data-eid="${ce}" data-mode="heat">${ico("power")}Включить</button>` :
        `<div class="stepper"><button data-act="step" data-eid="${ce}" data-d="-1">${ico("minus")}</button><div class="sv ${pend != null ? "pend" : ""}">${fmt(setv, 1)}°</div><button data-act="step" data-eid="${ce}" data-d="1">${ico("plus")}</button></div>`}</div>
    <div class="chartable" data-chart="${tE || ""}" data-color="heat" data-title="Горячая вода" data-ref="${set0 ?? ""}" data-spans="${chg || ""}">
      ${spark(hist.series(tE, ctx.hass), {h: 100, color: "heat", ref: set0, spans: chg ? hist.onSpans(chg, ctx.hass) : null})}</div>
    <div class="bar"><i style="width:${pct}%"></i></div>
    <div class="zfoot"><span>до уставки ${set0 != null && cur != null ? fmt(Math.max(0, set0 - cur), 1) + "°" : "—"}</span><span>рециркуляция ${rec ? "работает" : "стоит"}</span>${c.attributes.preset_mode ? `<span>режим: ${esc(String(c.attributes.preset_mode).toLowerCase())}</span>` : ""}</div>
    <div class="zt" style="margin-top:4px"><div class="pills">${(c.attributes.preset_modes || []).map(p => `<button class="pill ${c.attributes.preset_mode === p ? "on" : ""}" data-act="preset" data-eid="${ce}" data-v="${esc(p)}">${esc(p)}</button>`).join("")}</div><span class="sp"></span>
      <label class="tg" title="Нагрев бойлера"><input type="checkbox" data-act="hvacT" data-eid="${ce}" ${off ? "" : "checked"}><i></i></label></div>
  </div>`;
}

Object.assign(BoilernayaPanel.prototype, {
  _chips(ctx) {
    const H = k => ctx.H(k);
    const link = ctx.txt(H(RP_LINK_FAULT));
    const linkText = link === "off" ? "на связи" : link === "on" ? "нет связи с RP2040" : "связь: нет данных";
    const demand = link === "off" ? ctx.txt(H("binary_sensor/Котёл: запрос тепла 6")) : null;
    const out = ctx.num(H("sensor/K1 Улица: температура"));
    const al = this._alarms(ctx);
    return `<span class="chip ${link === "off" ? "ok" : "bad"}"><i class="d"></i>${linkText}</span>
      <span class="chip ${demand === "on" ? "heat" : ""}"><i class="d"></i>котёл ${demand === "on" ? "<b>запрос тепла</b>" : demand === "off" ? "ожидает" : "· нет данных"}</span>
      ${out != null ? `<span class="chip">улица · контроллер <b>${fmt(out, 1)}°</b></span>` : ""}
      ${al.length ? `<span class="chip bad"><i class="d"></i>${al.length} ${al.length === 1 ? "проблема" : "проблемы"}</span>` : ""}`;
  },
  _alarms(ctx) {
    const out = [];
    for (const [k, t] of FAULTS) if (ctx.on(ctx.H(k))) out.push(t);
    if (ctx.on(ctx.H("binary_sensor/Тревога 1: нет горячей воды"))) out.push("Нет горячей воды");
    if (ctx.on(ctx.H("binary_sensor/Тревога 2: дом не прогревается"))) out.push("Дом не прогревается");
    for (const z of ctx.zones()) if (ctx.on(ctx.H(`binary_sensor/Зона ${z.n}: неисправность ${12 + z.n}`))) out.push(`${z.name}: неисправность`);
    return out;
  },
  _p_overview(ctx) {
    const H = k => ctx.H(k), B = k => ctx.B(k);
    const al = this._alarms(ctx);
    const tank = H("sensor/Boiler Бойлер: температура"), demand = H("binary_sensor/Котёл: запрос тепла 6");
    if (demand) this._hist.need(demand);
    const bc = ctx.st(H("climate/Boiler Бойлер")), charging = ctx.on(H("binary_sensor/Бойлер: идёт зарядка 5"));
    const ahead = ctx.num(B("wx_outdoor_ahead"));
    return `${al.length ? `<div class="banner">${ico("alert")}<div><b>Требует внимания</b><div class="muted">${al.map(esc).join(" · ")}</div></div></div>` : ""}
      <div class="grid g-hero g-overview">
        ${this._tile(ctx, {eid: H("sensor/K1 Улица: температура"), label: "Улица", icon: "thermo", color: "cold", cls: "cold", sub: ahead != null ? `по прогнозу ${fmt(ahead, 1)}°` : "", nav: "climate"})}
        ${this._tile(ctx, {eid: H("sensor/K8 Дом: средняя температура"), label: "Дом в среднем", icon: "home", color: "heat", nav: "zones"})}
        ${this._tile(ctx, {eid: tank, label: "Горячая вода", icon: "drop", color: "heat", ref: bc && bc.attributes.temperature, sub: charging ? "греется" : bc ? `уставка ${fmt(+bc.attributes.temperature, 0)}°` : "", nav: "boiler"})}
        ${this._tile(ctx, {eid: H("sensor/K4 Дом: теряет сейчас"), label: "Дом теряет", icon: "flame", color: "heat", spans: demand ? this._hist.onSpans(demand, this._hass) : null, sub: ctx.on(demand) ? (charging ? "запрос ГВС" : "есть запрос тепла") : ctx.txt(demand)==="off" ? "нет запроса" : "нет данных о запросе", nav: "climate"})}
        ${this._tile(ctx, {eid: B("kwh_day"), label: "Сегодня", icon: "bolt", sub: ctx.num(B("rub_day")) != null ? `${fmt(ctx.num(B("rub_day")), 0)} ₽` : "", nav: "energy"})}
        ${this._tile(ctx, {eid: B("kwh_month"), label: "За месяц", icon: "bolt", d: 0, sub: ctx.num(B("rub_month")) != null ? `${fmt(ctx.num(B("rub_month")), 0)} ₽` : "", nav: "energy"})}
      </div>
      <div class="sec">Комнаты</div>
      <div class="grid g-z">${ctx.zones().map(z => zoneCardHtml(ctx, this._hist, ctx.zone(z), {pend: this._pend[ctx.H(ctx.zkey(z, "climate"))]})).join("")}</div>
      <div class="sec">Схема</div>
      <div class="card schcard${this._compact ? " cmp" : ""} click" data-nav="scheme">${heatingScheme(ctx, {compact: this._compact, kind: this._ui.scheme_heat || "flow", hist: this._hist})}</div>`;
  },
  _p_scheme(ctx) {
    const H = k => ctx.H(k);
    const rec = ctx.txt(H("select/Рециркуляция: режим"));
    const k = this._ui.scheme_heat || "flow";
    return `<div class="pills" style="margin-bottom:10px">${HEAT_SCHEMES.map(([id, t]) => `<button class="pill ${id === k ? "on" : ""}" data-act="ui" data-k="scheme_heat" data-v="${id}">${t}</button>`).join("")}</div>
      <div class="card schcard${this._compact ? " cmp" : ""}">${heatingScheme(ctx, {compact: this._compact, kind: k, hist: this._hist, interactive: true})}</div>
      <div class="grid g-hero" style="margin-top:14px">
        ${k === "plan" ? "" : `
          ${this._tile(ctx, {eid: H("sensor/Подача (общая)"), label: "Подача", icon: "thermo", color: "heat", cls: "hot"})}
          ${this._tile(ctx, {eid: H("sensor/Обратка (общая)"), label: "Обратка", icon: "thermo", color: "cold", cls: "cold"})}`}
        ${this._tile(ctx, {eid: H("sensor/K4 Дом: теряет сейчас"), label: "Дом теряет сейчас", icon: "flame", color: "heat"})}
        ${this._tile(ctx, {eid: H("sensor/Boiler Бойлер: температура"), label: "Бойлер", icon: "drop", color: "heat"})}
        ${this._tile(ctx, {label: "Рециркуляция ГВС", icon: "regen", val: rec || "—", unit: "", sub: ctx.on(H("binary_sensor/Насос: рециркуляция ГВС 3")) ? "насос работает" : "насос стоит"})}
      </div>`;
  },
  _p_zones(ctx) {
    return `<div class="grid g-2">${ctx.zones().map(z => zoneCardHtml(ctx, this._hist, ctx.zone(z), {big: true, pend: this._pend[ctx.H(ctx.zkey(z, "climate"))]})).join("")}</div>`;
  },
  _weatherCard(ctx) {
    const B = k => ctx.B(k);
    const we = this._cfg.weather, w = we ? ctx.st(we) : null;
    const cond = w ? w.state : (ctx.num(B("wx_cloud")) > 70 ? "cloudy" : "partlycloudy");
    const sunEl = ctx.num(B("wx_sun_elevation")), night = sunEl != null ? sunEl < 0 : (new Date().getHours() < 7 || new Date().getHours() > 19);
    const fromHA = w && ctx.txt(we) && w.attributes.temperature != null && Number.isFinite(+w.attributes.temperature);
    const t = fromHA ? +w.attributes.temperature : ctx.num(ctx.H("sensor/K1 Улица: температура"));
    const hum = w ? w.attributes.humidity : ctx.num(B("wx_humidity")), wind = ctx.num(B("wx_wind_now")) ?? (w ? w.attributes.wind_speed : null);
    const pres = ctx.num(B("wx_pressure")) ?? (w ? w.attributes.pressure : null), ahead = ctx.num(B("wx_outdoor_ahead"));
    return `<div class="card"><div class="wx">${weatherArt(cond === "sunny" && night ? "clear-night" : cond, night)}
      <div><div class="muted">${fromHA ? "Погода Home Assistant" : "Улица · контроллер"}</div><div class="wt">${fmt(t, 1)}°</div><div class="wd">${esc(WX_RU[cond] || cond || "")}${ahead != null ? ` · через ${Number(ctx.st(ctx.B("wx_outdoor_ahead"))?.attributes?.через_часов) || this._cfg.forecast_hours || 3} ч ${fmt(ahead, 1)}°` : ""}</div>
        <div class="wf">${hum != null ? `<span>влажность <b>${fmt(+hum, 0)} %</b></span>` : ""}${wind != null ? `<span>ветер <b>${fmt(+wind, 1)} м/с</b></span>` : ""}${pres != null ? `<span>давление <b>${fmt(+pres * 0.750062, 0)} мм</b></span>` : ""}</div></div></div>
      ${this._fcStrip()}</div>`;
  },
  _fcStrip() {
    const we = this._cfg.weather;
    if (!we) return "";
    if (!this._fcSub && this._hass.connection) {
      this._fcSub = true;
      this._hass.connection.subscribeMessage(m => { this._fc = (m.forecast || []).slice(0, 12); this._queue(true); },
        {type: "weather/subscribe_forecast", entity_id: we, forecast_type: "hourly"}).catch(() => { this._fc = []; });
    }
    const fc = (this._fc || []).filter((_, i) => i % 2 === 0).slice(0, 6);
    if (!fc.length) return "";
    return `<div class="fc">${fc.map(f => { const d = new Date(f.datetime), hh = d.getHours();
      return `<div><small>${String(hh).padStart(2, "0")}:00</small>${weatherArt(f.condition, hh < 7 || hh > 19).replace('class="art"', 'class="art mini"')}<b>${fmt(+f.temperature, 0)}°</b>${f.precipitation ? `<small>${fmt(+f.precipitation, 1)} мм</small>` : ""}</div>`; }).join("")}</div>`;
  },
  _p_climate(ctx) {
    const H = k => ctx.H(k), B = k => ctx.B(k);
    const fc = ctx.st(B("wx_delta"))?.attributes || {};
    const fh = Math.max(1, Math.min(6, Number(fc.через_часов) || Number(this._cfg.forecast_hours) || 3));
    const at = Date.parse(fc.выпущен || fc.получен);
    const age = Math.floor((Date.now() - at) / 60000);
    const freshness = !Number.isFinite(age) || age < 0 ? "" : age >= 180 ? "Данные устарели"
      : (fc.выпущен ? "Выпущен" : "Получен") + (age ? ` ${age} мин назад` : " сейчас");
    const horizon = H("sensor/A8 Горизонт по комнатам");
    const hasResponse = ctx.num(H("sensor/A9 Запросы котлу с запуска")) != null && !ctx.on(H(RP_LINK_FAULT));
    const vent = ctx.txt(H("text_sensor/A10 Контур вентиляции"));
    const ff = ctx.zones().map(z => {
      const tp = ctx.num(H(ctx.zkey(z, "sensor", "прогноз температуры [Tpred]"))), f = ctx.num(H(ctx.zkey(z, "sensor", "подпитка по погоде [FF]")));
      const sun = ctx.num(H(ctx.zkey(z, "sensor", "ожидаемый рост от солнца [SUN]"))), dt = ctx.num(H(ctx.zkey(z, "sensor", "скорость изменения [dT]")));
      return `<div class="r"><div class="k"><b>${esc(z.name)}</b><small>через ${fmt(ctx.num(H("number/K12 Климат: горизонт прогноза")),0)} мин · ${fmt(tp, 1)}° · скорость ${fmt(dt, 2)}°/ч</small></div><div class="v">${f != null ? `${fmt(f, 0)} %` : "—"}<small class="muted" style="display:block;font-weight:500">солнце +${fmt(sun, 1)}°</small></div></div>`;
    }).join("");
    const learn = ctx.num(H("sensor/K9 Климат: обучение"));
    return `<div class="grid g-2">
        ${this._weatherCard(ctx)}
        <div class="card"><h3>${ico("chart")} Обучение климата</h3>
          <div class="zm"><div class="now">${fmt(learn, 0)}<small>%</small></div></div>
          <div class="bar big" style="margin:10px 0"><i style="width:${clamp(learn || 0, 0, 100)}%;background:var(--accent)"></i></div>
          <div class="muted" style="font-size:12.5px">Доля часов суток, по которым контроллер набрал замеры остывания и прогрева от солнца. Растёт, когда пол не греет дольше 40 минут — зимой медленно.</div>
          <div class="rows" style="margin-top:6px">${this._row(ctx, H("text_sensor/K17 Солнце: источник данных"), "Источник солнца")}${this._row(ctx, H("text_sensor/K16 Улица: источник температуры"), "Улица")}${this._row(ctx, H("text_sensor/K18 Дом: статус оценки потерь"), "Оценка потерь")}</div></div>
      </div>
      ${horizon ? `<div class="sec">Почему меняется нагрев</div>
      <div class="grid g-hero">
        ${ctx.num(horizon)==null ? this._tile(ctx,{label:"Рекомендация дома",icon:"clock",val:hasResponse?"Сбор данных":"Нет данных",sub:hasResponse?"Нужна оценка нагрева и остывания хотя бы одной комнаты":"Проверьте связь с контроллером"}) :
          this._tile(ctx,{eid:horizon,label:"Рекомендация дома",icon:"clock",d:0,sub:fc.по_комнатам?"Применена к прогнозу":"Прогноз по настройке"})}
        ${this._tile(ctx,{eid:H("sensor/A9 Запросы котлу с запуска"),label:"Запросы с запуска RP",icon:"flame",d:0,sub:"Включая ГВС"})}
        ${this._tile(ctx,{chart:false,label:"Водяной преднагрев",icon:"fan",val:vent||"—",sub:vent==="Нет сигнала"?"Проверяйте связь, если подключён водяной контур":"Сигнал от вентиляции"})}
      </div>
      <div class="card"><div class="rows">${ctx.zones().map(z=>{
        const eid=H(`text_sensor/A${z.n} Отклик зоны ${z.n}`);
        return eid?`<div class="r"><div class="k"><b>${esc(z.name)}</b><small>${esc(ctx.txt(eid)||"—")}</small></div></div>`:"";
      }).join("")}</div><div class="muted">Процент показывает расчётную долю нагрева. Время на 1 °C оценено по воздуху. Для рекомендации нужны обе скорости и R² от 45%. Это отдельная оценка от общего прогресса обучения. При резком изменении температуры обучение комнаты временно приостанавливается.</div></div>` : ""}
      <div class="sec">Погода для контроллера</div>
      <div class="grid g-hero">
        ${this._tile(ctx, {eid: H("sensor/K1 Улица: температура"), label: "Улица", icon: "thermo", color: "cold", cls: "cold"})}
        ${this._tile(ctx, {eid: B("wx_outdoor_ahead"), label: `Через ${fh} ч по прогнозу`, icon: "thermo", color: "cold"})}
        ${this._tile(ctx, {eid: B("wx_delta"), label: `Изменение за ${fh} ч`, icon: "thermo", color: "acc", sub: freshness})}
        ${this._tile(ctx, {eid: B("wx_wind_now"), label: "Ветер", icon: "wind", color: "acc", sub: ctx.num(B("wx_wind_ahead")) != null ? `через ${fh} ч ${fmt(ctx.num(B("wx_wind_ahead")), 1)} м/с` : ""})}
        ${this._tile(ctx, {eid: B("wx_solar"), label: "Солнце", icon: "sun", color: "warn", d: 0, sub: ctx.num(B("wx_cloud")) != null ? `облачность ${fmt(ctx.num(B("wx_cloud")), 0)} %` : ""})}
        ${this._tile(ctx, {eid: B("wx_humidity"), label: "Влажность", icon: "drop", color: "cold", d: 0})}
      </div>
      <div class="sec">Дом</div>
      <div class="grid g-hero">
        ${this._tile(ctx, {eid: H("sensor/K4 Дом: теряет сейчас"), label: "Теряет сейчас", icon: "flame", color: "heat"})}
        ${this._tile(ctx, {eid: H("sensor/K6 Дом: потери за 24 ч (средние)"), label: "Потери, среднее за сутки", icon: "flame", color: "heat"})}
        ${this._tile(ctx, {eid: H("sensor/K7 Дом: тепла на отопление за 24 ч"), label: "Тепло за сутки", icon: "bolt", color: "acc"})}
        ${this._tile(ctx, {eid: H("sensor/K5 Дом: коэффициент потерь"), label: "Коэффициент потерь", icon: "home", color: "acc", d: 0})}
        ${this._tile(ctx, {eid: H("sensor/Упреждение 2: сдвиг температуры, °C"), label: "Упреждение", icon: "thermo", color: "acc", d: 2})}
        ${this._tile(ctx, {eid: H("sensor/Прогноз 7: доверие, %"), label: "Доверие к прогнозу", icon: "check", color: "ok", d: 0})}
      </div>
      <div class="card" style="margin-top:14px"><h3>Прогноз по комнатам <span class="muted">· подпитка по погоде</span></h3><div class="rows">${ff}</div></div>`;
  },
  _p_boiler(ctx) {
    const H = k => ctx.H(k);
    const ce = H("climate/Boiler Бойлер"), c = ctx.st(ce), set = c ? +c.attributes.temperature : null;
    const chg = H("binary_sensor/Бойлер: идёт зарядка 5"); if (chg) this._hist.need(chg);
    return `<div class="grid g-2">
      ${boilerCardHtml(ctx, this._hist, this._pend[ce])}
      <div class="grid" style="align-content:start">
        <div class="card"><div class="rows">
          ${this._row(ctx, H("binary_sensor/Насос: бойлер 2"), "Насос бойлера")}
          ${this._row(ctx, H("binary_sensor/Насос: рециркуляция ГВС 3"), "Насос рециркуляции")}
          ${this._row(ctx, H("binary_sensor/Тревога 1: нет горячей воды"), "Тревога «нет горячей воды»", "alarm")}
          ${this._row(ctx, H("sensor/K20 Бойлер: доля времени ГВС за час"), "Доля времени ГВС за час")}
          ${this._row(ctx, H("sensor/K21 Бойлер: сколько раз уступил отоплению"), "Уступил отоплению")}
          ${this._row(ctx, H("text_sensor/K22 Бойлер: ограничитель ГВС"), "Ограничитель ГВС")}
          ${this._row(ctx, H("sensor/K28 Стерилизация: дней с последней"), "Дней со стерилизации")}
          ${this._row(ctx, H("text_sensor/K29 Стерилизация: статус"), "Стерилизация")}
        </div></div>
      </div></div>`;
  },
  _p_energy(ctx) {
    const B = k => ctx.B(k), H = k => ctx.H(k);
    const now = new Date(), dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const part = (now.getDate() - 1 + (now.getHours() + now.getMinutes() / 60) / 24) / dim;
    const rubM = ctx.num(B("rub_month")), kwhM = ctx.num(B("kwh_month"));
    const costAtTariff = eid => {
      const cost = ctx.st(eid)?.attributes.cost_at_current_tariff;
      return Number.isFinite(cost) ? `≈ ${fmt(cost, 0)} ₽ по текущему тарифу` : "";
    };
    const fc = part > 0.03 && rubM != null ? rubM / part : null, fck = part > 0.03 && kwhM != null ? kwhM / part : null;
    const lvl = H("select/Счётчик энергии: мощность котла"), ls = ctx.st(lvl);
    return `<div class="grid g-hero">
        ${this._tile(ctx, {eid: B("kwh_day"), label: "Энергия сегодня", icon: "bolt", sub: ctx.num(B("rub_day")) != null ? `${fmt(ctx.num(B("rub_day")), 0)} ₽` : ""})}
        ${this._tile(ctx, {eid: B("kwh_month"), label: "Энергия за месяц", icon: "bolt", d: 0, sub: rubM != null ? `${fmt(rubM, 0)} ₽` : ""})}
        ${this._tile(ctx, {label: "Прогноз на месяц", icon: "calendar", val: fc != null ? Math.round(fc) : null, d: 0, unit: " ₽", sub: fck != null ? `≈ ${fmt(fck, 0)} кВт·ч` : "мало данных"})}
        ${this._tile(ctx, {eid: B("boiler_load_24h"), label: "Загрузка котла за сутки", icon: "flame", color: "heat", d: 0})}
        ${this._tile(ctx, {eid: B("energy_heat"), label: "Отопление, всего", icon: "flame", color: "heat", d: 0, sub: costAtTariff(B("energy_heat"))})}
        ${this._tile(ctx, {eid: B("energy_dhw"), label: "Горячая вода, всего", icon: "drop", color: "cold", d: 0, sub: costAtTariff(B("energy_dhw"))})}
      </div>
      ${ls ? `<div class="card" style="margin-top:14px"><h3>${ico("bolt")} Мощность котла</h3><div class="pills">${(ls.attributes.options || []).map(o => `<button class="pill ${o === ls.state ? "on" : ""}" data-act="select" data-eid="${lvl}" data-v="${esc(o)}">${esc(o)}</button>`).join("")}</div>
        <div class="muted" style="margin-top:8px">Укажите ступень, на которую включены автоматы котла, — по ней считается энергия.</div></div>` : ""}`;
  },
  _temperatureDiagnostics(ctx) {
    const slots = ctx.cfg.temperatureSlots || [];
    const zones = ctx.cfg.zones || [];
    const rows = [];
    let noData = false;
    slots.forEach(([n, kind], slot) => {
      const info = ctx.txt(ctx.H(`text_sensor/SN Диагностика ${slot}`));
      if (!info || info === "Не назначен") return;
      if (info === "Нет диагностики RP") { noData = true; return; }
      const [level, ...details] = info.split(" · ");
      const zone = zones.find(z => z.n === n);
      const label = n ? `${zone?.name || "Зона " + n} · ${kind}` : kind;
      const rank = ["Нет показаний", "Данные устарели"].includes(level) ? 0
        : level === "Нестабильно" ? 1 : level === "Норма" ? 3 : 2;
      rows.push({rank, html: `<div class="r" style="flex-wrap:wrap;gap:4px 10px">
        <div class="k" style="flex-basis:160px;overflow-wrap:anywhere">${esc(label)} <span class="muted">SL${slot}</span></div>
        <span class="badge ${["bad","warn","warn","ok"][rank]}">${esc(level)}</span>
        ${details.length ? `<small class="muted" style="flex-basis:100%">${esc(details.join(" · "))}</small>` : ""}
      </div>`});
    });
    if (!rows.length && !(noData && /^7\.4\.[7-9]/.test(ctx.txt(ctx.H("text_sensor/RP прошивка: версия")) || ""))) return "";
    const held = ctx.txt(ctx.H("text_sensor/SN Удержание температуры"));
    return `<div class="card" style="grid-column:1/-1"><h3>${ico("thermo")} Датчики температуры</h3>
      ${rows.length ? `<div class="muted">Сбои при первом чтении за последние 32 опроса. От 4 сбоев — нестабильная связь. Счётчики повторов и потерь ведутся с запуска RP или смены датчика.</div>
        ${held?.startsWith("Z") ? `<p>Показано последнее подтверждённое значение до 6 с · ${esc(held)}</p>` : ""}
        <div class="rows">${rows.sort((a,b) => a.rank - b.rank).map(r => r.html).join("")}</div>`
        : '<div class="muted">Нет свежих данных диагностики от RP2040.</div>'}
    </div>`;
  },
  _p_diag(ctx) {
    const H = k => ctx.H(k);
    const faultRow = (key, label, problem, note = "") => {
      const state = ctx.txt(H(key));
      const badge = state === "on" ? "bad" : state === "off" ? "ok" : "";
      const text = state === "on" ? problem : state === "off" ? (note || "в порядке") : "нет данных";
      return `<div class="r"><div class="k">${esc(label)}</div><span class="badge ${note && state === "off" ? "" : badge}">${esc(text)}</span></div>`;
    };
    const rows = FAULTS.map(([key, label]) => faultRow(key, label, "проблема")).join("");
    const zrows = ctx.zones().map(z => {
      const info = ctx.txt(H(`text_sensor/A${z.n} Отклик зоны ${z.n}`)) || "";
      const reason = info.split(" · ")[1];
      const note = info === "Нет связи с RP" ? info : ["Предел пола","Зона отключена","Отопление отключено","Датчик","ГВС или переход","Приток тепла","Восстановление","Резкое охлаждение","Скачок показаний"].includes(reason) ? reason : "";
      return faultRow(`binary_sensor/Зона ${z.n}: неисправность ${12 + z.n}`, z.name, "неисправность", note);
    }).join("");
    return `<div class="grid g-2">
      <div class="card"><h3>${ico("alert")} Неисправности</h3><div class="rows">${rows}
        ${this._row(ctx, H("binary_sensor/Тревога 1: нет горячей воды"), "Нет горячей воды", "alarm")}
        ${this._row(ctx, H("binary_sensor/Тревога 2: дом не прогревается"), "Дом не прогревается", "alarm")}</div></div>
      <div class="card"><h3>${ico("home")} Зоны</h3><div class="rows">${zrows}</div></div>
      <div class="card"><h3>${ico("bolt")} Контроллер</h3><div class="rows">
        ${this._row(ctx, H("text_sensor/RP прошивка: версия"), "Прошивка RP2040")}
        ${this._row(ctx, H("sensor/ESP: уровень сигнала Wi-Fi"), "Wi-Fi ESP")}
        ${this._row(ctx, H("sensor/ESP: аптайм"), "Аптайм ESP")}
        ${this._row(ctx, H("text_sensor/ESP reset reason"), "Причина перезапуска ESP")}
        ${this._row(ctx, H("sensor/Аптайм контроллера"), "Аптайм RP2040")}
        ${this._row(ctx, H("binary_sensor/Настройки: эхо от RP2040 получено 34"), "Настройки дошли до RP2040")}
      </div></div>
      <div class="grid" style="align-content:start">
        ${this._tile(ctx, {eid: H("sensor/Подача (общая)"), label: "Подача", icon: "thermo", color: "heat"})}
        ${this._tile(ctx, {eid: H("sensor/Обратка (общая)"), label: "Обратка", icon: "thermo", color: "cold"})}
      </div>
      ${this._temperatureDiagnostics(ctx)}</div>`;
  },
  _p_settings(ctx) {
    const lb = this._lockbar(ctx);
    const topics = SETTINGS_HEAT.map(([title,keys],i)=>({title,i,
      rows:keys.map(k=>this._ctl(ctx,k,lb.locked)).filter(Boolean)})).filter(t=>t.rows.length);
    const current=topics.find(t=>t.i===this._heatTopic);
    const guide=["Сценарии и мощность","Солнце, улица и ветер","Нагрев и расписание","Защита и сообщения",
      "Котёл и преднагреватель","Коэффициенты регулирования","Тариф и счётчик"];
    if(current)return lb.html+`<button class="btn" data-act="heat-topic" data-v="-1">‹ Все темы</button>
      <div class="card" style="margin-top:12px"><h3>${esc(current.title)}</h3>
      ${current.i===4?'<div class="muted">Длинный цикл объединяет запросы, возможны большие колебания температуры. Адрес 0 для передачи через HA, 214–216 для собственного узла RTU. Сигнал не включает котёл.</div>':""}
      <div class="rows">${current.rows.join("")}</div></div>`;
    return lb.html+`<div class="grid g-2">${topics.map(t=>`<button class="card" style="text-align:left;color:inherit;font:inherit;cursor:pointer" data-act="heat-topic" data-v="${t.i}">
      <h3>${ico(["flame","wind","drop","alert","fan","chart","bolt"][t.i])} ${esc(t.title)} ›</h3>
      <span class="muted">${guide[t.i]} · ${t.rows.length}</span></button>`).join("")}</div>`;
  },
});
/* ================================================================== страницы «Водоочистка» */
const VALVES = [
  {id: "ox", m: "W", name: "Оксидайзер", sub: "обезжелезивание", color: "color-mix(in srgb,var(--warn) 75%,var(--heat))", res: "W:sensor/Oxidizer resource",
    cap: "W:sensor/Oxidizer capacity", days: "W:sensor/Oxidizer days to regeneration", next: "W:text_sensor/Oxidizer next regeneration",
    prog: "W:sensor/Oxidizer regeneration progress", left: "W:sensor/Oxidizer regeneration left", day: "B:water_ox_day", month: "B:water_ox_month",
    regen30: "B:regen_ox_30d", stages: "Oxidizer", used24: "W:sensor/Oxidizer used 24h"},
  {id: "so", m: "S", name: "Умягчитель", sub: "смягчение", color: "var(--cold)", res: "W:sensor/Softener resource",
    cap: "W:sensor/Softener capacity", days: "W:sensor/Softener days to regeneration", next: "W:text_sensor/Softener next regeneration",
    prog: "W:sensor/Softener regeneration progress", left: "W:sensor/Softener regeneration left", day: "B:water_so_day", month: "B:water_so_month",
    regen30: "B:regen_so_30d", stages: "Softener", used24: "W:sensor/Softener used 24h"},
];
const LABELS_W = {"Salt full tank": "Соли в полном баке", "Salt per regeneration": "Соли за регенерацию", "Salt set now": "Сейчас соли в баке",
  "Brine refill control": "Набор солевого бака", "Softener column": "Колонна", "Softener injector": "Инжектор", "Softener media volume": "Объём смолы",
  "Salt per liter of media": "Соли на литр смолы", "Brine concentration min": "Концентрация, мин", "Brine concentration max": "Концентрация, макс",
  "Regeneration speed min": "Скорость регенерации, мин", "Regeneration speed max": "Скорость регенерации, макс", "Inlet water pressure": "Давление на входе",
  "Extra water after dry salt": "Добавка воды после сухой соли", "Brine flow pulses per liter": "Датчик протока: импульсов на литр",
  "Inlet meter pulses per liter": "Счётчик на входе: импульсов на литр", "Salt tank depth": "Глубина солевого бака", "Salt full level": "Уровень полного бака",
  "BB20 in resource m3": "BB20 вход: ресурс, м³", "BB20 in resource days": "BB20 вход: ресурс, дней", "BB20 out resource m3": "BB20 выход: ресурс, м³",
  "BB20 out resource days": "BB20 выход: ресурс, дней", "Oxidizer drain flow": "Сброс оксидайзера при промывке", "Septic present": "Есть септик",
  "Septic 1h warning": "Септик: предупреждение за час", "Septic 1h maximum": "Септик: максимум за час", "Septic 24h warning": "Септик: предупреждение за сутки",
  "Septic 24h maximum": "Септик: максимум за сутки", "Notify valve link": "Потеря связи с клапаном", "Notify regeneration start end": "Начало и конец регенерации",
  "Notify regeneration forecast": "Прогноз регенерации", "Notify resource exhausted": "Ресурс исчерпан", "Notify salt": "Мало соли", "Notify BB20": "Замена картриджей",
  "Notify brine refill": "Набор солевого бака", "Notify brine regeneration quality": "Качество регенерации", "Notify salt sensor": "Датчик соли",
  "Oxidizer stage times auto": "Автоматически по экрану клапана", "Softener stage times auto": "Автоматически по экрану клапана"};
const STAGE_RU = {2: "обратная промывка", 3: "забор раствора, медленная промывка", 4: "набор воды в солевой бак", 5: "быстрая промывка"};

Object.assign(BoilernayaPanel.prototype, {
  _valves(ctx) {
    const hasS = Object.keys((this._cfg.maps || {}).S || {}).length > 0;
    return VALVES.filter(v => v.id === "ox" ? !!ctx.W("sensor/Remaining volume") : hasS || ctx.W("sensor/Softener resource"));
  },
  _vk(ctx, v, key) { return ctx.any(`${v.m}:${key}`); },   // сущность платы этого клапана
  _chipsW(ctx) {
    const out = [];
    for (const v of this._valves(ctx)) {
      const l = ctx.st(this._vk(ctx, v, "binary_sensor/Valve link")), reg = ctx.on(this._vk(ctx, v, "binary_sensor/Regenerating"));
      out.push(`<span class="chip ${l && l.state === "off" ? "bad" : reg ? "cold" : "ok"}"><i class="d"></i>${v.name.toLowerCase()} ${l && l.state === "off" ? "нет связи" : reg ? "<b>промывка</b>" : "в работе"}</span>`);
    }
    const salt = ctx.num(ctx.W("sensor/Salt level"));
    if (salt != null) out.push(`<span class="chip ${salt < 15 ? "bad" : ""}">соль <b>${fmt(salt, 0)} %</b></span>`);
    return out.join("");
  },
  _alertsW(ctx) {
    const out = [];
    for (const v of this._valves(ctx)) {
      const l = ctx.st(this._vk(ctx, v, "binary_sensor/Valve link"));
      if (l && l.state === "off") out.push(`${v.name}: нет связи с клапаном`);
    }
    const salt = ctx.num(ctx.W("sensor/Salt level")); if (salt != null && salt < 15) out.push("Мало соли");
    for (const [k, n] of [["W:sensor/BB20 in resource", "BB20 вход"], ["W:sensor/BB20 out resource", "BB20 выход"]]) { const r = ctx.num(ctx.any(k)); if (r != null && r < 10) out.push(`${n}: пора менять картридж`); }
    return out;
  },
  _valveCard(ctx, v) {
    const E = k => ctx.any(k), K = k => this._vk(ctx, v, k);
    const res = ctx.num(E(v.res)), rem = ctx.num(K("sensor/Remaining volume")), cap = ctx.num(E(v.cap));
    const reg = ctx.on(K("binary_sensor/Regenerating")), link = ctx.st(K("binary_sensor/Valve link"));
    const prog = ctx.num(E(v.prog)), left = ctx.num(E(v.left)), stage = ctx.txt(K("text_sensor/Regeneration stage"));
    const flow = K("sensor/Flow rate"); this._hist.need(flow);
    const day = ctx.num(E(v.day));
    return `<div class="card" data-k="v${v.id}"><h3>${ico(v.id === "ox" ? "filter" : "drop")} ${v.name} <span class="muted">· ${v.sub}</span><span class="sp"></span>
        ${link && link.state === "off" ? `<span class="badge bad">нет связи</span>` : reg ? `<span class="badge cold">регенерация</span>` : `<span class="badge ok">в работе</span>`}</h3>
      <div class="vc">${ringSvg(res, v.color, "ресурс")}
        <div class="rows">
          <div class="r"><div class="k">Осталось до промывки</div><div class="v">${rem != null ? fmtAuto(rem) + " м³" : "—"}${cap != null ? `<small class="muted" style="display:block;font-weight:500">из ${fmtAuto(cap)} м³</small>` : ""}</div></div>
          <div class="r"><div class="k">Следующая регенерация</div><div class="v">${esc(when(ctx.txt(E(v.next))))}</div></div>
          <div class="r chartable" data-chart="${E(v.day) || ""}" data-title="${v.name}: вода за сутки"><div class="k">Сегодня</div><div class="v">${day != null ? fmtAuto(day * (ctx.unit(E(v.day)) === "м³" || ctx.unit(E(v.day)) === "m³" ? 1000 : 1)) + " л" : "—"}</div></div>
        </div></div>
      ${reg ? `<div style="margin-top:12px"><div class="zt"><b style="font-size:13px">${esc(stage || "регенерация")}</b><span class="sp"></span><span class="muted">${left != null ? `осталось ${rinseTime(left)}` : ""}</span></div>
        <div class="bar big" style="margin-top:6px"><i style="width:${clamp(prog || 0, 0, 100)}%;background:var(--cold)"></i></div></div>` : ""}
      <div class="chartable" style="margin-top:8px" data-chart="${flow || ""}" data-color="cold" data-title="${v.name}: расход">${spark(this._hist.series(flow, this._hass), {color: "cold", h: 36})}</div>
      <div class="zfoot"><span>расход сейчас ${fmtAuto(ctx.num(flow))} ${esc(ctx.unit(flow))}</span>${ctx.num(E(v.regen30)) != null ? `<span>регенераций за 30 дней: ${fmt(ctx.num(E(v.regen30)), 0)}</span>` : ""}</div>
    </div>`;
  },
  _saltCard(ctx) {
    const W = k => ctx.W(k);
    const lvl = W("sensor/Salt level"); if (!ctx.st(lvl)) return "";
    this._hist.need(lvl);
    const v = ctx.num(lvl), kg = ctx.num(W("sensor/Salt in tank")), enough = ctx.txt(W("sensor/Salt enough for"));
    return `<div class="card"><h3>${ico("salt")} Соль <span class="sp"></span>${v != null && v < 15 ? `<span class="badge bad">мало</span>` : ""}</h3>
      <div class="vc">${ringSvg(v, v != null && v < 15 ? "var(--bad)" : "color-mix(in srgb,var(--muted) 60%,var(--cold))", kg != null ? `${fmt(kg, 1)} кг` : "")}
        <div class="rows">
          <div class="r"><div class="k">Хватит на</div><div class="v">${enough != null ? esc(enough) + " " + esc(ctx.unit(W("sensor/Salt enough for")) || "") : "—"}</div></div>
          ${this._row(ctx, W("sensor/Softener regenerations since salt"), "Регенераций с засыпки")}
          <div class="r"><div class="k">Засыпали соль?</div><button class="btn" data-act="press" data-eid="${W("button/Salt filled") || ""}" data-confirm="Отметить, что соль засыпана до полного бака?">${ico("check")}Соль засыпана</button></div>
        </div></div>
      <div class="chartable" style="margin-top:8px" data-chart="${lvl}" data-color="acc" data-title="Уровень соли">${spark(this._hist.series(lvl, this._hass), {h: 34})}</div></div>`;
  },
  _filtersCard(ctx) {
    const W = k => ctx.W(k);
    const rows = [["in", "BB20 вход"], ["out", "BB20 выход"]].filter(([k]) => ctx.st(W(`sensor/BB20 ${k} resource`))).map(([k, n]) => {
      const r = ctx.num(W(`sensor/BB20 ${k} resource`)), d = ctx.num(W(`sensor/BB20 ${k} days left`));
      return `<div class="r"><div class="k"><b>${n}</b><small>${d != null ? `ещё ${fmt(d, 0)} дн` : ""}</small><div class="bar" style="margin-top:6px"><i style="width:${clamp(r || 0, 0, 100)}%;background:${r != null && r < 10 ? "var(--bad)" : "var(--ok)"}"></i></div></div><div class="v">${r != null ? fmt(r, 0) + " %" : "—"}</div></div>`;
    }).join("");
    if (!rows) return "";
    const bp = ctx.num(W("sensor/Bypass share"));
    return `<div class="card click" data-nav="w_filters"><h3>${ico("filter")} Картриджи и байпас</h3><div class="rows">${rows}${bp != null ? `<div class="r"><div class="k">Через байпас</div><div class="v">${fmt(bp, 0)} %</div></div>` : ""}</div></div>`;
  },
  _septicCard(ctx, full = false) {
    const W = k => ctx.W(k), B = k => ctx.B(k);
    const pres = ctx.st(W("switch/Septic present"));
    if (!ctx.st(W("sensor/Septic 24h")) || (pres && pres.state === "off")) return "";
    const bar = (label, hint, eid, warnK, maxK) => {
      if (!eid || !ctx.st(eid)) return "";
      const v = ctx.num(eid), wv = ctx.num(W(warnK)), mx = ctx.num(W(maxK));
      // шкала с запасом за максимумом, чтобы метка «макс» не прилипала к краю
      const top = Math.max((mx || wv || 0) * 1.15, v || 0) || 1, pc = x => clamp(x / top * 100, 0, 100).toFixed(1);
      const lvl = mx != null && v >= mx ? "bad" : wv != null && v >= wv ? "warn" : "ok";
      const col = lvl === "bad" ? "var(--bad)" : lvl === "warn" ? "var(--warn)" : "var(--ok)";
      const fill = lvl === "ok" ? "var(--ok)" : `linear-gradient(90deg,var(--ok),${col})`;
      this._hist.need(eid);
      return `<div class="sept chartable" data-chart="${eid}" data-color="${lvl === "ok" ? "ok" : "warn"}" data-title="Септик: ${esc(label.toLowerCase())}"${mx != null ? ` data-ref="${mx}"` : ""}>
        <div class="sh"><div><b>${label}</b><div class="muted">${hint}</div></div><span class="sp"></span>
          <div class="sv"><b style="color:${lvl === "ok" ? "var(--ink)" : col}">${fmt(v, 0)}</b> <span class="muted">л${mx != null ? ` · ${Math.round((v || 0) / mx * 100)} %` : ""}</span></div></div>
        <div class="sbar"><i style="width:${pc(v || 0)}%;background:${fill}"></i>
          ${wv != null ? `<em class="w" style="left:${pc(wv)}%"></em>` : ""}${mx != null ? `<em class="m" style="left:${pc(mx)}%"></em>` : ""}</div>
        <div class="slab">${wv != null ? `<span><i class="dw"></i>предупреждение ${fmt(wv, 0)} л</span>` : ""}${mx != null ? `<span><i class="dm"></i>максимум ${fmt(mx, 0)} л</span>` : ""}</div></div>`;
    };
    const day = ctx.num(B("septic_day")), mon = ctx.num(B("septic_month"));
    return `<div class="card"><h3>${ico("septic")} Септик <span class="sp"></span>${mon != null ? `<span class="muted" style="font-weight:600">за месяц ${fmt(mon / 1000, 1)} м³</span>` : ""}</h3>
      ${bar("Залп за 1 ч", "разовый сброс", W("sensor/Septic 1h"), "number/Septic 1h warning", "number/Septic 1h maximum")}
      ${bar("Нагрузка за 24 ч", "скользящие сутки", W("sensor/Septic 24h"), "number/Septic 24h warning", "number/Septic 24h maximum")}
      ${bar("С полуночи", "по нему суточные уведомления", W("sensor/Septic today") || B("septic_day"), "number/Septic 24h warning", "number/Septic 24h maximum")}</div>`;
  },
  _p_w_overview(ctx) {
    const al = this._alertsW(ctx), vs = this._valves(ctx);
    const regs = vs.filter(v => ctx.on(this._vk(ctx, v, "binary_sensor/Regenerating")));
    return `${al.length ? `<div class="banner">${ico("alert")}<div><b>Требует внимания</b><div class="muted">${al.map(esc).join(" · ")}</div></div></div>` : ""}
      ${regs.length ? `<div class="banner info">${ico("regen")}<div><b>Идёт регенерация: ${regs.map(v => v.name.toLowerCase()).join(", ")}</b><div class="muted">Вода в дом идёт через байпас клапана. Управление — на вкладке «Регенерации».</div></div></div>` : ""}
      <div class="grid g-2">${vs.map(v => this._valveCard(ctx, v)).join("")}</div>
      <div class="grid g-3" style="margin-top:14px">${this._saltCard(ctx)}${this._septicCard(ctx)}${this._filtersCard(ctx)}</div>
      <div class="sec">Схема</div>
      <div class="card schcard${this._compact ? " cmp" : ""} click" data-nav="w_scheme">${waterScheme(ctx, {compact: this._compact, kind: this._ui.scheme_water || "flow"})}</div>`;
  },
  _p_w_scheme(ctx) {
    const W = k => ctx.W(k), S = k => ctx.S(k);
    const k = this._ui.scheme_water || "flow";
    return `<div class="pills" style="margin-bottom:10px">${WATER_SCHEMES.map(([id, t]) => `<button class="pill ${id === k ? "on" : ""}" data-act="ui" data-k="scheme_water" data-v="${id}">${t}</button>`).join("")}</div>
      <div class="card schcard${this._compact ? " cmp" : ""}">${waterScheme(ctx, {compact: this._compact, kind: k})}</div>
      <div class="grid g-hero" style="margin-top:14px">
        ${this._tile(ctx, {eid: W("sensor/Flow rate"), label: "Расход: оксидайзер", icon: "drop", color: "cold"})}
        ${S("sensor/Flow rate") ? this._tile(ctx, {eid: S("sensor/Flow rate"), label: "Расход: умягчитель", icon: "drop", color: "cold"}) : ""}
        ${this._tile(ctx, {eid: ctx.B("water_ox_day"), label: "Вода сегодня", icon: "drop", color: "acc"})}
        ${W("sensor/Bypass share") ? this._tile(ctx, {eid: W("sensor/Bypass share"), label: "Через байпас", icon: "filter", color: "warn", d: 0}) : ""}
      </div>`;
  },
  _p_w_regen(ctx) {
    const vs = this._valves(ctx);
    const card = v => {
      const K = k => this._vk(ctx, v, k), E = k => ctx.any(k);
      const disp = ctx.txt(K("text_sensor/Display")), reg = ctx.on(K("binary_sensor/Regenerating"));
      const st = ctx.num(K("sensor/Regeneration stage number")), rem = ctx.num(K("sensor/Stage remaining"));
      const ctl = ctx.txt(K("text_sensor/Regeneration control")), locked = ctx.on(K("binary_sensor/Keypad locked"));
      const key = (k, label, icn, conf = "") => { const e = K(`button/${k}`); return e ? `<button class="btn ${conf ? "warn" : ""}" data-act="press" data-eid="${e}" ${conf ? `data-confirm="${esc(conf)}"` : ""}>${ico(icn)}${label}</button>` : ""; };
      const regE = K("binary_sensor/Regenerating"); if (regE) this._hist.need(regE);
      const stages = [2, 3, 4, 5].map(i => { const n = ctx.num(ctx.W(`number/${v.stages} stage ${i}`)); return n != null ? `<div class="r"><div class="k">Этап ${i}<small>${STAGE_RU[i]}</small></div><div class="v ${reg && st === i ? "" : ""}">${reg && st === i ? `<span class="badge cold">идёт · ${fmt(rem, 1)} мин</span>` : fmt(n, 0) + " мин"}</div></div>` : ""; }).join("");
      return `<div class="card"><h3>${ico("regen")} ${v.name}<span class="sp"></span>${reg ? `<span class="badge cold">регенерация</span>` : locked ? `<span class="badge">${ico("lock")}</span>` : ""}</h3>
        <div class="lcd">${esc(disp || "—")}${reg && st ? `<small>этап ${fmt(st, 0)}</small>` : ""}</div>
        <div class="keys">${key("Valve key Unlock", "Разблок.", "unlock")}${key("Valve key Up", "Вверх", "up")}${key("Valve key Menu", "Меню", "menu")}
          ${key("Valve key Back", "Назад", "back", "Нажать «Назад»? На главном экране это запустит регенерацию, во время регенерации — следующий этап.")}${key("Valve key Down", "Вниз", "down")}
          ${key("Valve abort regeneration", "Прервать", "stop", "Прервать регенерацию? Её повторят завтра во время регенерации клапана.")}</div>
        ${ctl ? `<div class="muted" style="margin-top:10px;font-size:12.5px">${esc(ctl)}</div>` : ""}
        <div class="rows" style="margin-top:6px">
          <div class="r"><div class="k">Следующая</div><div class="v">${esc(when(ctx.txt(E(v.next))))}</div></div>
          ${regE ? `<div class="r chartable" data-chart="${regE}" data-color="cold" data-title="${v.name}: регенерации"><div class="k">История регенераций</div><div class="v muted">${ico("chart")}</div></div>` : ""}
          ${stages}
        </div></div>`;
    };
    return `<div class="grid g-2">${vs.map(card).join("")}</div>`;
  },
  _p_w_salt(ctx) {
    const S = k => ctx.S(k);
    const t = (k, label, icon, color = "acc", d = 1) => S(k) ? this._tile(ctx, {eid: S(k), label, icon, color, d}) : "";
    const status = ctx.txt(S("text_sensor/Brine refill status"));
    return `<div class="grid g-2">${this._saltCard(ctx)}
        ${S("button/Measure salt level") ? `<div class="card"><h3>${ico("gauge")} Солевой бак</h3><div class="muted" style="font-size:12.5px">${esc(status || "Датчики солевого бака измеряют уровень соли и набор воды.")}</div>
          <div style="margin-top:10px"><button class="btn" data-act="press" data-eid="${S("button/Measure salt level")}">${ico("gauge")}Измерить уровень соли</button></div>
          <div class="rows" style="margin-top:6px">${this._row(ctx, S("sensor/Salt level"), "Уровень соли (датчик)")}${this._row(ctx, S("sensor/Salt level percent"), "Заполнение")}</div></div>` : ""}</div>
      ${S("sensor/Brine refill volume") ? `<div class="sec">Раствор</div><div class="grid g-hero">
        ${t("sensor/Brine refill volume", "Налито в бак", "drop", "cold")}${t("sensor/Brine refill target", "Нужно налить", "drop", "cold")}
        ${t("sensor/Salt used last regeneration", "Соли за промывку", "salt")}${t("sensor/Salt dose target", "Доза соли", "salt")}
        ${t("sensor/Brine concentration", "Концентрация", "chart", "warn")}${t("sensor/Regeneration speed", "Скорость регенерации", "gauge", "ok")}
        ${t("sensor/Brine refill rate", "Скорость набора", "drop", "cold")}${t("sensor/Brine refill time", "Время набора", "calendar")}
        ${t("sensor/Brine draw flow", "Забор раствора", "drop", "cold")}${t("sensor/Brine draw time", "Время забора", "calendar")}
        ${t("sensor/Slow rinse water flow", "Вода медленной промывки", "drop", "cold")}
      </div>` : ""}`;
  },
  _p_w_use(ctx) {
    const B = k => ctx.B(k), W = k => ctx.W(k), S = k => ctx.S(k);
    return `<div class="grid g-hero">
        ${this._tile(ctx, {eid: B("water_ox_day"), label: "Вся вода сегодня", icon: "drop", color: "cold"})}
        ${this._tile(ctx, {eid: B("water_ox_month"), label: "Вся вода за месяц", icon: "calendar", color: "cold"})}
        ${B("water_so_day") ? this._tile(ctx, {eid: B("water_so_day"), label: "Умягчённой сегодня", icon: "drop", color: "acc"}) : ""}
        ${B("water_so_month") ? this._tile(ctx, {eid: B("water_so_month"), label: "Умягчённой за месяц", icon: "calendar", color: "acc"}) : ""}
        ${this._tile(ctx, {eid: W("sensor/Flow rate"), label: "Расход: оксидайзер", icon: "gauge", color: "cold"})}
        ${S("sensor/Flow rate") ? this._tile(ctx, {eid: S("sensor/Flow rate"), label: "Расход: умягчитель", icon: "gauge", color: "acc"}) : ""}
        ${W("sensor/Bypass share") ? this._tile(ctx, {eid: W("sensor/Bypass share"), label: "Через байпас", icon: "filter", color: "warn", d: 0}) : ""}
        ${W("sensor/Bypass 24h") ? this._tile(ctx, {eid: W("sensor/Bypass 24h"), label: "Байпас за сутки", icon: "filter", color: "warn"}) : ""}
        ${this._tile(ctx, {eid: W("sensor/Water used"), label: "Счётчик оксидайзера", icon: "gauge", color: "acc", d: 2})}
        ${S("sensor/Water used") ? this._tile(ctx, {eid: S("sensor/Water used"), label: "Счётчик умягчителя", icon: "gauge", color: "acc", d: 2}) : ""}
      </div>`;
  },
  _p_w_filters(ctx) {
    const W = k => ctx.W(k);
    const card = (k, n) => {
      if (!ctx.st(W(`sensor/BB20 ${k} resource`))) return "";
      const r = ctx.num(W(`sensor/BB20 ${k} resource`));
      return `<div class="card"><h3>${ico("filter")} ${n}<span class="sp"></span>${r != null && r < 10 ? `<span class="badge bad">пора менять</span>` : ""}</h3>
        <div class="vc">${ringSvg(r, r != null && r < 10 ? "var(--bad)" : "var(--ok)", "ресурс")}
          <div class="rows">${this._row(ctx, W(`sensor/BB20 ${k} left`), "Осталось")}${this._row(ctx, W(`sensor/BB20 ${k} days left`), "Дней осталось")}
            ${this._row(ctx, W(`sensor/BB20 ${k} used`), "Пропущено")}${this._row(ctx, W(`text_sensor/BB20 ${k} replaced on`), "Заменён")}</div></div>
        <div style="margin-top:10px"><button class="btn" data-act="press" data-eid="${W(`button/BB20 ${k} replaced`) || ""}" data-confirm="Отметить, что картридж ${n} заменён сегодня?">${ico("check")}Картридж заменён</button></div></div>`;
    };
    return `<div class="grid g-2">${card("in", "BB20 вход")}${card("out", "BB20 выход")}</div>`;
  },
  _p_w_septic(ctx) {
    const W = k => ctx.W(k), B = k => ctx.B(k);
    const present = ctx.st(W("switch/Septic present"));
    if (present && present.state === "off") return `<div class="card empty">Септик выключен в настройках («Есть септик»).</div>`;
    return `${this._septicCard(ctx, true)}<div class="grid g-hero" style="margin-top:14px">
      ${this._tile(ctx, {eid: B("septic_day"), label: "Сброс сегодня", icon: "septic", color: "acc", d: 0})}
      ${this._tile(ctx, {eid: B("septic_month"), label: "Сброс за месяц", icon: "calendar", color: "acc", d: 0})}
      ${this._tile(ctx, {eid: W("sensor/Septic 1h"), label: "За последний час", icon: "septic", color: "warn", d: 0})}
      ${this._tile(ctx, {eid: W("sensor/Septic 24h"), label: "За 24 часа", icon: "septic", color: "warn", d: 0})}
    </div><div class="muted" style="margin-top:12px;font-size:12.5px">Учитывается вся вода дома и сброс при регенерациях. Пороги уведомлений — на вкладке «Настройки».</div>`;
  },
  _p_w_diag(ctx) {
    const card = v => { const K = k => this._vk(ctx, v, k);
      return `<div class="card"><h3>${ico("gauge")} ${v.name}</h3><div class="rows">
        ${this._row(ctx, K("binary_sensor/Valve link"), "Связь с клапаном", "link")}${this._row(ctx, K("binary_sensor/Keypad locked"), "Клавиатура", "lock")}
        ${this._row(ctx, K("binary_sensor/Menu active"), "Открыто меню")}${this._row(ctx, K("text_sensor/Screen mode"), "Экран")}
        ${this._row(ctx, K("text_sensor/Display"), "На экране")}${this._row(ctx, K("sensor/Checksum errors"), "Ошибок контрольной суммы")}</div></div>`; };
    return `<div class="grid g-2">${this._valves(ctx).map(card).join("")}</div>`;
  },
  _p_w_settings(ctx) {
    const lb = this._lockbar(ctx);
    const st = p => [`W:switch/${p} stage times auto`, ...[2, 3, 4, 5].map(i => [`W:number/${p} stage ${i}`, `Этап ${i}: ${STAGE_RU[i]}`])];
    const secs = [
      ["Оксидайзер: длительность этапов", st("Oxidizer")],
      ["Умягчитель: длительность этапов", st("Softener")],
      ["Соль", ["W:number/Salt full tank", "W:number/Salt per regeneration", "W:number/Salt set now"]],
      ["Солевой бак: датчики", ["S:select/Brine refill control", "S:select/Softener column", "S:select/Softener injector", "S:number/Softener media volume",
        "S:number/Salt per liter of media", "S:number/Brine concentration min", "S:number/Brine concentration max", "S:number/Regeneration speed min",
        "S:number/Regeneration speed max", "S:number/Inlet water pressure", "S:number/Extra water after dry salt", "S:number/Brine flow pulses per liter",
        "S:number/Inlet meter pulses per liter", "S:number/Salt tank depth", "S:number/Salt full level"]],
      ["Картриджи BB20", ["W:number/BB20 in resource m3", "W:number/BB20 in resource days", "W:number/BB20 out resource m3", "W:number/BB20 out resource days", "W:number/Oxidizer drain flow"]],
      ["Септик", ["W:switch/Septic present", "W:number/Septic 1h warning", "W:number/Septic 1h maximum", "W:number/Septic 24h warning", "W:number/Septic 24h maximum"]],
      ["Уведомления", ["W:switch/Notify valve link", "W:switch/Notify regeneration start end", "W:switch/Notify regeneration forecast", "W:switch/Notify resource exhausted",
        "W:switch/Notify salt", "W:switch/Notify BB20", "S:switch/Notify brine refill", "S:switch/Notify brine regeneration quality", "S:switch/Notify salt sensor", "B:notify_water", "B:notify_phones", "B:alice_voice", "B:test_notify"]],
    ];
    return lb.html + this._settingsGrid(ctx, secs, lb.locked);
  },
});
if (!customElements.get("boilernaya-panel")) customElements.define("boilernaya-panel", BoilernayaPanel);

// The generated HA dashboard hosts the same themed panel as the sidebar.
if (!customElements.get("boilernaya-ventilation-panel")) {
  class VentilationDashboard extends BoilernayaPanel {
    get kind() { return "ventilation"; }
    setConfig() {}
    getCardSize() { return 12; }
  }
  customElements.define("boilernaya-ventilation-panel", VentilationDashboard);
}

/* ================================================================== карточки для обычных панелей HA */
class BnCardBase extends HTMLElement {
  setConfig(c) { this._c = c || {}; if (!this.shadowRoot) { this.attachShadow({mode: "open"}); this.shadowRoot.innerHTML = `<style>${STYLE}:host{min-height:0}.wrap{min-height:0;background:none}</style><div class="root"></div>`; this._root = this.shadowRoot.querySelector(".root"); } }
  getCardSize() { return 6; }
  set hass(h) {
    this._h = h;
    if (!this._cfg) {
      if (!this._loading) { this._loading = true; loadUi(h).then(c => { this._cfg = c; this._r(); }).catch(e => { this._root.innerHTML = `<ha-card style="padding:16px">Бойлерная: ${esc(e.message || e)}</ha-card>`; }); }
      return;
    }
    clearTimeout(this._t); this._t = setTimeout(() => this._r(), 250);
  }
  _vars() {
    const ui = {...(this._cfg.ui || {}), bg: "plain"};
    if (this._c.theme) ui.theme = this._c.theme;
    return themeVars(ui, this._h.themes && this._h.themes.darkMode).css;
  }
  _r() {
    if (!this._cfg || !this._h) return;
    CHART_STYLE = (this._cfg.ui || {}).chart || "smooth";
    const ctx = new Ctx(this._h, this._cfg);
    morph(this._root, `<div class="wrap anim-${(this._cfg.ui || {}).anim || "full"}" style="${this._vars()}">${this._body(ctx)}</div>`);
  }
}
class BoilernayaHeatingSchemeCard extends BnCardBase {
  static getStubConfig() { return {}; }
  _body(ctx) {
    const kind = this._c.kind || (this._cfg.ui || {}).scheme_heat || "flow";
    const hist = kind === "plan" ? (this._planHist ??= new History()) : null;
    const scheme = heatingScheme(ctx, {compact: (this.clientWidth || 600) < (kind === "plan" ? 740 : 560) || this._c.compact, kind, hist});
    if (hist) queueMicrotask(async () => { if (await hist.refresh(this._h)) this._r(); });
    return `<div class="card schcard">${this._c.title ? `<h3>${esc(this._c.title)}</h3>` : ""}${scheme}</div>`;
  }
}
class BoilernayaWaterSchemeCard extends BnCardBase {
  static getStubConfig() { return {}; }
  _body(ctx) { return `<div class="card schcard">${this._c.title ? `<h3>${esc(this._c.title)}</h3>` : ""}${waterScheme(ctx, {compact: (this.clientWidth || 600) < 560 || this._c.compact, kind: this._c.kind || (this._cfg.ui || {}).scheme_water || "flow"})}</div>`; }
}
/** Термостат зоны - такой же, как на панели «Отопление». */
class BoilernayaZoneCard extends BnCardBase {
  static getStubConfig() { return {zone: 1}; }
  getCardSize() { return 4; }
  constructor() {
    super(); this._hist = new History(); this._pend = {};
    this.addEventListener("click", e => {
      const el = e.composedPath().find(n => n.dataset && n.dataset.act); if (!el) return;
      const d = el.dataset, h = this._h;
      if (d.act === "step") {
        const s = h.states[d.eid]; if (!s) return;
        const v = Math.round(clamp((this._pend[d.eid] ?? +s.attributes.temperature) + (s.attributes.target_temp_step || .1) * +d.d, s.attributes.min_temp, s.attributes.max_temp) * 10) / 10;
        this._pend[d.eid] = v; this._r(); clearTimeout(this._tt);
        this._tt = setTimeout(() => { h.callService("climate", "set_temperature", {entity_id: d.eid, temperature: v}); setTimeout(() => { delete this._pend[d.eid]; this._r(); }, 2500); }, 900);
      } else if (d.act === "hvac") h.callService("climate", "set_hvac_mode", {entity_id: d.eid, hvac_mode: d.mode});
      else if (d.act === "preset") h.callService("climate", "set_preset_mode", {entity_id: d.eid, preset_mode: d.v});
    });
    this.addEventListener("change", e => { const el = e.composedPath()[0]; if (el.dataset && el.dataset.act === "hvacT") this._h.callService("climate", "set_hvac_mode", {entity_id: el.dataset.eid, hvac_mode: el.checked ? "heat" : "off"}); });
  }
  _body(ctx) {
    const z0 = (this._cfg.zones || []).find(z => z.n === +(this._c.zone || 1));
    if (!z0) return `<div class="card">Зона ${esc(this._c.zone)} не найдена</div>`;
    const z = ctx.zone(z0);
    if (!this._histReq) { this._histReq = true; setTimeout(() => this._hist.refresh(this._h).then(ok => ok && this._r()), 0); setInterval(() => this._hist.refresh(this._h).then(ok => ok && this._r()), 300000); }
    return zoneCardHtml(ctx, this._hist, z, {big: !!this._c.full, pend: this._pend[z.clim]});
  }
}
const BN_CARDS = [["boilernaya-heating-scheme-card", BoilernayaHeatingSchemeCard, "Бойлерная: схема отопления", "Живая схема: котёл, бойлер, насосы и зоны"],
  ["boilernaya-water-scheme-card", BoilernayaWaterSchemeCard, "Бойлерная: схема водоочистки", "Скважина, фильтры, колонны, солевой бак"],
  ["boilernaya-zone-card", BoilernayaZoneCard, "Бойлерная: термостат зоны", "Температура, уставка, график за сутки (zone: 1–7)"]];
window.customCards = window.customCards || [];
for (const [tag, cls, name, description] of BN_CARDS) {
  if (customElements.get(tag)) continue;
  customElements.define(tag, cls);
  window.customCards.push({type: tag, name, description, preview: false});
}
