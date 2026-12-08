/*
 * Бойлерная: свои панели Home Assistant «Отопление» и «Водоочистка» + карточки для обычных панелей.
 *
 * Собирается из frontend/panel/*.js скриптом tools/build_panel.sh в
 * custom_components/boilernaya/www/boilernaya-panel.js (без сборщиков и зависимостей).
 *
 * Карточки:  custom:boilernaya-heating-scheme-card | custom:boilernaya-water-scheme-card
 *            custom:boilernaya-zone-card (zone: 1..7)
 */
const BNP_VERSION = "2.0.0";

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
  any(key) { return key.startsWith("B:") ? this.B(key.slice(2)) : key.startsWith("W:") ? this.W(key.slice(2)) : key.startsWith("S:") ? this.S(key.slice(2)) : key.startsWith("H:") ? this.H(key.slice(2)) : this.H(key); }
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
    const air = this.H(this.zkey(z, "sensor", "температура воздуха")), floor = this.H(this.zkey(z, "sensor", "температура пола"));
    const heatEid = this.hfind(`binary_sensor/${z.code} ${z.base}: реально греет`), powEid = this.hfind(`sensor/${z.code} ${z.base}: мощность нагрева`);
    return {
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

/* История за сутки для мини-графиков: один запрос на все сущности, обновление раз в 5 минут. */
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
      const r = await hass.callWS({type: "history/history_during_period", start_time: new Date(Date.now() - 24 * 3600e3).toISOString(),
        entity_ids: ids, minimal_response: true, no_attributes: true, significant_changes_only: false});
      for (const id of ids) this.data[id] = (r[id] || []).map(p => [((p.lu ?? p.lc) || 0) * 1000, p.s]);
      this.t = Date.now();
      return true;
    } catch (e) { console.warn("Бойлерная: история", e); return false; } finally { this.busy = false; }
  }
  series(eid, hass) { return toSeries(this.data[eid] || [], eid && hass.states[eid]); }
  onSpans(eid, hass) { return toSpans(this.data[eid] || [], eid && hass.states[eid]); }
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
async function chartData(hass, eid, hours) {
  const start = new Date(Date.now() - hours * 3600e3).toISOString();
  const isBin = eid.startsWith("binary_sensor.");
  if (hours > 48 && !isBin) {
    try {
      const r = await hass.callWS({type: "recorder/statistics_during_period", start_time: start, statistic_ids: [eid],
        period: hours > 24 * 8 ? "hour" : "5minute", types: ["mean", "min", "max", "state"], units: {}});
      const rows = r[eid] || [];
      if (rows.length > 3) {
        const pts = rows.map(x => [typeof x.start === "number" ? x.start : Date.parse(x.start), x.mean ?? x.state]).filter(p => Number.isFinite(p[1]));
        const band = rows.filter(x => x.min != null && x.max != null).map(x => [typeof x.start === "number" ? x.start : Date.parse(x.start), x.min, x.max]);
        const st = hass.states[eid]; const v = st ? parseFloat(st.state) : NaN;
        if (Number.isFinite(v)) pts.push([Date.now(), v]);
        return {pts, band, kind: "stat"};
      }
    } catch (e) { /* нет статистики - берём историю */ }
  }
  const r = await hass.callWS({type: "history/history_during_period", start_time: start, entity_ids: [eid],
    minimal_response: true, no_attributes: true, significant_changes_only: false});
  const raw = (r[eid] || []).map(p => [((p.lu ?? p.lc) || 0) * 1000, p.s]);
  return isBin ? {spans: toSpans(raw, hass.states[eid]), kind: "bin"} : {pts: toSeries(raw, hass.states[eid]), kind: "hist"};
}
