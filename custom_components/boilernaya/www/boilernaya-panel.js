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
  ["dusk", "Сумерки"], ["waves", "Волны"], ["topo", "Рельеф"], ["rings", "Круги"], ["petals", "Лепестки"], ["image", "Своя картинка"]];
const ANIMS = [["full", "Плавные"], ["soft", "Сдержанные"], ["off", "Выключены"]];
const CHARTS = [["smooth", "Плавные линии"], ["step", "Точные (ступеньки)"]];

/** Рисунки фона: тонкие линии цветом текста, почти незаметные. */
function bgPattern(id, ink, dark) {
  const op = dark ? 0.09 : 0.08, s = `stroke="${ink}" stroke-opacity="${op}" fill="none"`;
  let svg = "";
  if (id === "waves") {
    let p = ""; for (let i = 0; i < 9; i++) { const y = 40 + i * 70; p += `<path d="M-50 ${y} C 150 ${y - 40}, 350 ${y + 40}, 550 ${y} S 950 ${y - 40}, 1250 ${y}" ${s} stroke-width="1.4"/>`; }
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="640" viewBox="0 0 1200 640">${p}</svg>`;
  } else if (id === "topo") {
    let p = ""; for (let i = 1; i < 9; i++) { const r = i * 34; p += `<ellipse cx="260" cy="210" rx="${r * 1.25}" ry="${r}" ${s} stroke-width="1.2" transform="rotate(${i * 4} 260 210)"/><ellipse cx="900" cy="560" rx="${r * 1.1}" ry="${r * 0.8}" ${s} stroke-width="1.2" transform="rotate(${-i * 5} 900 560)"/>`; }
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">${p}</svg>`;
  } else if (id === "rings") {
    let p = ""; [[160, 140, 120], [980, 220, 180], [620, 700, 220], [1100, 760, 90]].forEach(([x, y, r]) => { for (let k = 0; k < 3; k++) p += `<circle cx="${x}" cy="${y}" r="${r + k * 26}" ${s} stroke-width="1.3"/>`; });
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" viewBox="0 0 1200 900">${p}</svg>`;
  } else if (id === "petals") {
    let p = ""; for (let i = 0; i < 12; i++) { const a = i * 30; p += `<ellipse cx="0" cy="-90" rx="34" ry="90" ${s} stroke-width="1.2" transform="translate(1000 180) rotate(${a})"/>`; }
    for (let i = 0; i < 8; i++) { const a = i * 45; p += `<ellipse cx="0" cy="-60" rx="22" ry="60" ${s} stroke-width="1.2" transform="translate(180 720) rotate(${a})"/>`; }
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" viewBox="0 0 1200 900">${p}</svg>`;
  }
  return svg ? `url('data:image/svg+xml,${encodeURIComponent(svg).replace(/'/g, "%27")}')` : "";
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
  const pat = bgPattern(id, theme.v.ink, theme.dark);
  return pat ? `${pat} center/cover no-repeat,${base.mist}` : base.mist;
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
  out.push(`--blur:${ui.blur ?? 18}px`, `--bgimg:${bgCss(ui.bg || "mist", ui.bg_image, th)}`);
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
/** Прореживание: не больше max точек (по среднему в корзине), чтобы плавная линия не дрожала. */
function thin(pts, max) {
  if (pts.length <= max) return pts;
  const t0 = pts[0][0], t1 = pts[pts.length - 1][0], step = (t1 - t0) / max, out = [];
  let i = 0;
  for (let b = 0; b < max; b++) {
    const end = t0 + (b + 1) * step; let s = 0, c = 0, tt = 0;
    while (i < pts.length && pts[i][0] <= end) { s += pts[i][1]; tt += pts[i][0]; c++; i++; }
    if (c) out.push([tt / c, s / c]);
  }
  if (out.length && out[out.length - 1][0] < t1) out.push(pts[pts.length - 1]);
  return out;
}

/** Мини-график плитки. */
function spark(pts, {w = 160, h = 40, color = "acc", ref = null, spans = null, min = null, max = null, pad = 5, hours = 24} = {}) {
  const c = col(color), t1 = Date.now(), t0 = t1 - hours * 3600e3;
  if (!pts || pts.length < 2) return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="height:${h}px"><path d="M0 ${h - 1}H${w}" stroke="var(--line)" stroke-width="1" fill="none"/></svg>`;
  const smooth = CHART_STYLE === "smooth";
  const P0 = smooth ? thin(pts.filter(p => p[0] >= t0 - 3600e3), 48) : pts;
  let lo = min ?? Math.min(...P0.map(p => p[1])), hi = max ?? Math.max(...P0.map(p => p[1]));
  if (ref != null) { lo = Math.min(lo, ref); hi = Math.max(hi, ref); }
  if (hi - lo < 0.5) { const m = (hi + lo) / 2; lo = m - 0.25; hi = m + 0.25; }
  const X = t => ((Math.max(t, t0) - t0) / (t1 - t0)) * w, Y = v => h - pad - ((v - lo) / (hi - lo)) * (h - pad * 2);
  const P = P0.map(([t, v]) => [X(t), Y(v)]);
  if (!smooth) P.push([w, P[P.length - 1][1]]);
  const d = linePath(P, smooth);
  const id = `g${++GID}`;
  const sp = (spans || []).map(([a, b]) => `<rect x="${X(a).toFixed(1)}" y="${h - 3}" width="${Math.max(1.2, X(b) - X(a)).toFixed(1)}" height="3" rx="1" fill="var(--ch-heat)" opacity=".75"/>`).join("");
  const rl = ref != null ? `<path d="M0 ${Y(ref).toFixed(1)}H${w}" stroke="${c}" stroke-dasharray="3 3" stroke-width="1" opacity=".55" fill="none" vector-effect="non-scaling-stroke"/>` : "";
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="height:${h}px">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".28"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient></defs>
    <path d="${d}L${P[P.length - 1][0].toFixed(1)} ${h}L${P[0][0].toFixed(1)} ${h}Z" fill="url(#${id})"/>${sp}
    <path d="${d}" stroke="${c}" stroke-width="1.7" fill="none" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/>${rl}</svg>`;
}

const PERIODS = [[6, "6 ч"], [24, "Сутки"], [72, "3 дня"], [168, "Неделя"], [720, "Месяц"]];
/** Большой график с осями; точки для подсказки сохраняются в CHART_HOVER. */
let CHART_HOVER = null;
function bigChart(data, {color = "acc", ref = null, hours = 24, unit = "", spans = null, W = 900, H = 280} = {}) {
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
  const span = hi - lo || 1; lo -= span * 0.08; hi += span * 0.08;
  const Y = v => T + ih - ((v - lo) / (hi - lo)) * ih;
  const yt = []; const nice = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
  const ys = nice.find(s => (hi - lo) / s <= 5) || 10000;
  for (let v = Math.ceil(lo / ys) * ys; v <= hi; v += ys) yt.push(v);
  const yAxis = yt.map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="gl"/><text x="${L - 6}" y="${(Y(v) + 3.5).toFixed(1)}" text-anchor="end" class="ax">${fmt(v, ys < 1 ? 1 : 0)}</text>`).join("");
  const smooth = CHART_STYLE === "smooth";
  const P0 = smooth ? thin(pts, Math.min(160, Math.round(iw / 5))) : pts;
  const P = P0.map(([t, v]) => [X(t), Y(v)]);
  if (!smooth) P.push([X(t1), P[P.length - 1][1]]);
  const d = linePath(P, smooth), id = `bg${++GID}`;
  const band = (data.band || []).length > 2 ? `<path d="${data.band.map((b, i) => `${i ? "L" : "M"}${X(b[0]).toFixed(1)} ${Y(b[2]).toFixed(1)}`).join("")}${[...data.band].reverse().map(b => `L${X(b[0]).toFixed(1)} ${Y(b[1]).toFixed(1)}`).join("")}Z" fill="${c}" opacity=".12"/>` : "";
  const sp = (spans || []).map(([a, b]) => `<rect x="${X(a).toFixed(1)}" y="${T + ih - 4}" width="${Math.max(1.5, X(b) - X(a)).toFixed(1)}" height="4" rx="2" fill="var(--ch-heat)" opacity=".75"/>`).join("");
  const rl = ref != null ? `<line x1="${L}" x2="${W - R}" y1="${Y(ref).toFixed(1)}" y2="${Y(ref).toFixed(1)}" stroke="${c}" stroke-dasharray="5 4" opacity=".6"/>` : "";
  CHART_HOVER = {pts, X, Y, L, R: W - R, T, ih, unit, W, H, t0, t1};
  const vals = pts.map(p => p[1]);
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  return {svg: `<svg viewBox="0 0 ${W} ${H}" class="big" data-hover="1">
      <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".30"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient></defs>
      ${yAxis}${xAxis}${band}
      <path d="${d}L${P[P.length - 1][0].toFixed(1)} ${T + ih}L${P[0][0].toFixed(1)} ${T + ih}Z" fill="url(#${id})" class="area"/>
      <path d="${d}" stroke="${c}" stroke-width="2.2" fill="none" stroke-linejoin="round" stroke-linecap="round" class="line"/>${rl}${sp}
      <g class="hov" style="display:none"><line class="hl" y1="${T}" y2="${T + ih}" stroke="var(--muted)" stroke-dasharray="3 3"/><circle r="5" fill="var(--solid)" stroke="${c}" stroke-width="2.5"/></g>
    </svg>`,
    stats: [["Мин", `${fmtAuto(Math.min(...vals))} ${unit}`], ["Макс", `${fmtAuto(Math.max(...vals))} ${unit}`], ["Среднее", `${fmtAuto(avg)} ${unit}`], ["Сейчас", `${fmtAuto(vals[vals.length - 1])} ${unit}`]]};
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
/* ================================================================== общие детали схем (объём, анимация) */
const SCH_CSS = `<style>
  .sch{width:100%;height:auto;display:block;overflow:visible}
  .sch text{font-family:inherit;fill:var(--ink)} .sch .lbl{font-size:11px;fill:var(--muted)} .sch .cap{font-size:10px;fill:var(--muted);letter-spacing:.08em;text-transform:uppercase;font-weight:700}
  .sch .pc{fill:none;stroke:color-mix(in srgb,var(--ink) 14%,transparent);stroke-linecap:round;stroke-linejoin:round}
  .sch .pb{fill:none;stroke:var(--solid);stroke-linecap:round;stroke-linejoin:round}
  .sch .pf{fill:none;stroke-linecap:round;stroke-linejoin:round;transition:opacity .6s}
  .sch .pf.off{opacity:.28}
  .sch .pp{fill:none;stroke:#fff;stroke-opacity:.85;stroke-linecap:round;stroke-dasharray:.1 16;animation:bnflow 1.25s linear infinite}
  .sch .pp.fast{animation-duration:.8s}
  @keyframes bnflow{to{stroke-dashoffset:-16.1}}
  .sch .sup{stroke:var(--heat)} .sch .ret{stroke:var(--cold)} .sch .dhw{stroke:color-mix(in srgb,var(--heat) 65%,var(--warn))} .sch .wat{stroke:var(--cold)} .sch .drn{stroke:color-mix(in srgb,var(--muted) 70%,var(--cold))}
  .sch .unit{stroke:color-mix(in srgb,var(--ink) 10%,transparent);stroke-width:1}
  .sch .shadow{fill:#000;opacity:.12;filter:blur(6px)}
  .sch .on .halo{opacity:.55} .sch .halo{opacity:0;transition:opacity .8s}
  .sch .uname{font-size:13px;font-weight:750} .sch .ustate{font-size:11.5px;fill:var(--muted)} .sch .on .ustate{fill:var(--heat);font-weight:700}
  .sch .big{font-size:20px;font-weight:800} .sch .mid{font-size:15px;font-weight:800} .sch .tval{font-size:12.5px;font-weight:750}
  .sch .coilw{fill:none;stroke-width:3;stroke-linecap:round;stroke:color-mix(in srgb,var(--muted) 45%,transparent);transition:stroke .8s}
  .sch .on .coilw{stroke:var(--heat)}
  .sch .on .glow{animation:bnglow 2.4s ease-in-out infinite}
  @keyframes bnglow{50%{opacity:.45}}
  .sch .imp{transform-box:fill-box;transform-origin:center}
  .sch .pump.on .imp{animation:bnspin 1.1s linear infinite}
  @keyframes bnspin{to{transform:rotate(360deg)}}
  .sch .pump .ring{fill:none;stroke-width:2;stroke:color-mix(in srgb,var(--ink) 12%,transparent);transition:stroke .5s}
  .sch .pump.on .ring{stroke:var(--accent)}
  .sch .pump .blades{fill:color-mix(in srgb,var(--muted) 60%,transparent)} .sch .pump.on .blades{fill:var(--accent)}
  .sch .wave{animation:bnwave 6s linear infinite} @keyframes bnwave{to{transform:translateX(-60px)}}
  .sch .bub{animation:bnbub 3.2s ease-in infinite;opacity:0} .sch .bub:nth-child(2){animation-delay:1.1s} .sch .bub:nth-child(3){animation-delay:2.1s} .sch .bub:nth-child(4){animation-delay:.6s}
  @keyframes bnbub{0%{transform:translateY(0);opacity:0}15%{opacity:.7}100%{transform:translateY(-90px);opacity:0}}
  .sch .zrow{cursor:pointer} .sch .zrow .zbox{stroke:color-mix(in srgb,var(--ink) 9%,transparent)} .sch .zrow.on .zbox{stroke:color-mix(in srgb,var(--heat) 50%,transparent)}
  .sch .zrow.off{opacity:.55} .sch .zname{font-size:13px;font-weight:700} .sch .zsub{font-size:10.5px;fill:var(--muted)} .sch .ztemp{font-size:16px;font-weight:800} .sch .zset{font-size:10.5px;fill:var(--muted)}
  .sch .loop{fill:none;stroke-width:2;stroke-linecap:round;stroke:color-mix(in srgb,var(--muted) 35%,transparent);transition:stroke .8s} .sch .zrow.on .loop{stroke:var(--heat)}
  .sch .head{fill:color-mix(in srgb,var(--muted) 30%,var(--solid));stroke:color-mix(in srgb,var(--ink) 12%,transparent)} .sch .zrow.on .head,.sch .head.on{fill:var(--heat)}
  .sch .media{transition:opacity .6s} .sch .lcd{fill:#1d2a22} .sch .lcdt{font:700 12px ui-monospace,Menlo,Consolas,monospace;fill:#b9f5c8;letter-spacing:.06em}
  .sch .drip{animation:bndrip 1.4s linear infinite} @keyframes bndrip{0%{transform:translateY(0);opacity:0}20%{opacity:.8}100%{transform:translateY(22px);opacity:0}}
  .sch .rise{animation:bnrise 2.6s linear infinite} @keyframes bnrise{to{transform:translateY(-140px)}}
  .anim-off .sch *{animation:none!important} .anim-soft .sch .pp{animation-duration:2.4s} .anim-soft .sch .bub,.anim-soft .sch .rise{display:none}
</style>`;
let SID = 0;
/** Общие градиенты: объём корпуса, металл, вода, стекло. id уникальны на каждую схему. */
function schDefs(p) {
  return `<defs>
    <linearGradient id="${p}u" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:color-mix(in srgb,var(--solid) var(--hlp,70%),#fff)"/><stop offset=".55" style="stop-color:var(--solid)"/><stop offset="1" style="stop-color:color-mix(in srgb,var(--solid) 88%,var(--ink))"/></linearGradient>
    <linearGradient id="${p}m" x1="0" y1="0" x2="1" y2="0"><stop offset="0" style="stop-color:color-mix(in srgb,var(--muted) 30%,var(--solid))"/><stop offset=".45" style="stop-color:color-mix(in srgb,var(--solid) var(--hlp,70%),#fff)"/><stop offset="1" style="stop-color:color-mix(in srgb,var(--muted) 40%,var(--solid))"/></linearGradient>
    <linearGradient id="${p}g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".25" stop-color="#fff" stop-opacity=".35"/><stop offset=".4" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <linearGradient id="${p}w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--heat)" stop-opacity=".95"/><stop offset="1" style="stop-color:var(--cold)" stop-opacity=".9"/></linearGradient>
    <linearGradient id="${p}c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:color-mix(in srgb,var(--cold) 55%,#fff)"/><stop offset="1" style="stop-color:var(--cold)"/></linearGradient>
    <radialGradient id="${p}h"><stop offset="0" style="stop-color:var(--heat)" stop-opacity=".55"/><stop offset="1" style="stop-color:var(--heat)" stop-opacity="0"/></radialGradient>
    <radialGradient id="${p}hc"><stop offset="0" style="stop-color:var(--cold)" stop-opacity=".45"/><stop offset="1" style="stop-color:var(--cold)" stop-opacity="0"/></radialGradient>
    <radialGradient id="${p}pb" cx=".35" cy=".3" r=".8"><stop offset="0" style="stop-color:color-mix(in srgb,var(--solid) var(--hlp,70%),#fff)"/><stop offset="1" style="stop-color:color-mix(in srgb,var(--solid) 85%,var(--ink))"/></radialGradient>
    <pattern id="${p}beads" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="3.5" cy="3.5" r="2.2" fill="#fff" fill-opacity=".28"/></pattern>
    <clipPath id="${p}tk"><rect x="0" y="0" width="100" height="180" rx="44"/></clipPath>
  </defs>`;
}
/** Труба: кожух, цветная жила и бегущие капли потока; bridge - разрыв на пересечении. */
function pipe(d, kind, on, {w = 6, bridge = false, fast = false} = {}) {
  return `${bridge ? `<path d="${d}" class="pb" stroke-width="${w + 8}"/>` : ""}<path d="${d}" class="pc" stroke-width="${w + 4}"/><path d="${d}" class="pf ${kind} ${on ? "" : "off"}" stroke-width="${w}"/>${on ? `<path d="${d}" class="pp ${fast ? "fast" : ""}" stroke-width="${Math.max(2.4, w - 2.5)}"/>` : ""}`;
}
function pumpG(p, x, y, on, label = "", r = 15) {
  const b = [0, 90, 180, 270].map(a => `<path d="M0 0 C${r * .25} ${-r * .2},${r * .55} ${-r * .35},${r * .62} ${-r * .05} L${r * .1} ${r * .08}Z" transform="rotate(${a})"/>`).join("");
  return `<g class="pump ${on ? "on" : ""}" transform="translate(${x},${y})">
    <ellipse cx="0" cy="${r + 4}" rx="${r}" ry="3.5" class="shadow"/>
    <circle r="${r}" fill="url(#${p}pb)" class="unit"/><circle r="${r - 3}" class="ring"/>
    <g class="imp"><g class="blades">${b}</g><circle r="2.6" fill="var(--solid)"/></g>
    ${label ? `<text y="${r + 18}" text-anchor="middle" class="lbl">${label}</text>` : ""}</g>`;
}

/* ================================================================== схема отопления */
function heatingScheme(ctx, {compact = false, id = "hs"} = {}) {
  const H = k => ctx.H(k), p = id;
  const pumpFloor = ctx.on(H("binary_sensor/Насос: тёплый пол 1")), pumpBoiler = ctx.on(H("binary_sensor/Насос: бойлер 2"));
  const pumpRec = ctx.on(H("binary_sensor/Насос: рециркуляция ГВС 3")), prio = ctx.on(H("binary_sensor/Бойлер: приоритет активен 4"));
  const demand = ctx.on(H("binary_sensor/Котёл: запрос тепла 6")), charging = ctx.on(H("binary_sensor/Бойлер: идёт зарядка 5"));
  const sup = ctx.num(H("sensor/Подача (общая)")), ret = ctx.num(H("sensor/Обратка (общая)"));
  const out = ctx.num(H("sensor/K1 Улица: температура")), sun = ctx.num(H("sensor/K2 Солнце: индекс"));
  const tank = ctx.num(H("sensor/Boiler Бойлер: температура"));
  const bc = ctx.st(H("climate/Boiler Бойлер")), tankSet = bc ? +bc.attributes.temperature : null;
  const power = ctx.txt(H("select/Счётчик энергии: мощность котла"));
  const zones = ctx.zones().map(z => ctx.zone(z));
  const floorFlow = pumpFloor && !prio, dhwFlow = pumpBoiler || prio, anyFlow = floorFlow || dhwFlow;
  const T = v => (v == null ? "—" : fmt(v, 1) + "°");
  const boiler = (x, y, s = 1) => `<g class="boiler ${demand ? "on" : ""}" transform="translate(${x},${y}) scale(${s})">
      <ellipse cx="65" cy="214" rx="58" ry="7" class="shadow"/>
      <circle cx="65" cy="110" r="90" fill="url(#${p}h)" class="halo glow"/>
      <rect width="130" height="210" rx="22" fill="url(#${p}u)" class="unit"/>
      <text x="65" y="30" text-anchor="middle" class="uname">Котёл</text>
      <rect x="22" y="44" width="86" height="96" rx="14" fill="color-mix(in srgb,var(--ink) 6%,var(--solid))" class="unit"/>
      <path d="M36 62 h58 v12 h-58 v12 h58 v12 h-58 v12 h58 v12 h-58" class="coilw glow"/>
      <circle cx="104" cy="158" r="4" fill="${demand ? "var(--heat)" : "color-mix(in srgb,var(--muted) 50%,transparent)"}"/>
      <text x="65" y="166" text-anchor="middle" class="ustate">${demand ? "греет" : "ожидание"}</text>
      <text x="65" y="186" text-anchor="middle" class="lbl">${esc(power || "электрокотёл")}</text></g>`;
  const tankG = (x, y, s = 1) => {
    const lvl = tank == null ? 0.5 : clamp((tank - 15) / 55, 0.12, 1);
    const wy = 180 - 180 * lvl;
    return `<g class="tank ${charging || dhwFlow ? "on" : ""}" transform="translate(${x},${y}) scale(${s})" data-nav="boiler" style="cursor:pointer">
      <ellipse cx="50" cy="186" rx="44" ry="6" class="shadow"/>
      <rect width="100" height="180" rx="44" fill="url(#${p}u)" class="unit"/>
      <g clip-path="url(#${p}tk)">
        <rect x="0" y="${wy}" width="100" height="${180 - wy}" fill="url(#${p}w)" opacity=".55"/>
        <path class="wave" d="M0 ${wy} q15 -5 30 0 t30 0 t30 0 t30 0 t30 0 V180 H0Z" fill="var(--heat)" opacity=".18"/>
        <g opacity="${charging ? 1 : 0}"><circle class="bub" cx="30" cy="170" r="3" fill="#fff"/><circle class="bub" cx="58" cy="172" r="2.4" fill="#fff"/><circle class="bub" cx="72" cy="168" r="2" fill="#fff"/><circle class="bub" cx="44" cy="174" r="2.6" fill="#fff"/></g>
        <path d="M22 120 q14 -10 28 0 t28 0 M22 136 q14 -10 28 0 t28 0 M22 152 q14 -10 28 0 t28 0" class="coilw" opacity=".9"/>
      </g>
      <rect x="10" y="14" width="22" height="152" rx="11" fill="url(#${p}g)" opacity=".55"/>
      <text x="50" y="34" text-anchor="middle" class="uname">Бойлер</text>
      <text x="50" y="70" text-anchor="middle" class="big">${T(tank)}</text>
      <text x="50" y="88" text-anchor="middle" class="lbl">${tankSet != null ? `уставка ${fmt(tankSet, 0)}°` : ""}</text></g>`;
  };
  const valveG = (x, y, up = true) => `<g transform="translate(${x},${y})"><circle r="15" fill="url(#${p}pb)" class="unit"/><path d="M-9 -6 L0 0 L-9 6Z M9 -6 L0 0 L9 6Z M-6 ${up ? -9 : 9} L0 0 L6 ${up ? -9 : 9}Z" fill="color-mix(in srgb,var(--muted) 70%,transparent)"/><circle r="3" fill="${prio ? "var(--warn)" : "var(--accent)"}"/></g>`;
  const weatherG = (x, y) => `<g transform="translate(${x},${y})" data-nav="climate" style="cursor:pointer"><rect width="150" height="64" rx="16" fill="url(#${p}u)" class="unit"/>
      ${sun != null && sun > 0.05 ? `<circle cx="28" cy="32" r="10" fill="var(--warn)" opacity=".85"/>` : `<path d="M16 40h22a7 7 0 0 0 1-14 10 10 0 0 0-19 3 6 6 0 0 0-4 11Z" fill="color-mix(in srgb,var(--muted) 45%,transparent)"/>`}
      <text x="54" y="32" class="mid">${T(out)}</text><text x="54" y="48" class="lbl">улица${sun != null && sun > 0.05 ? ` · солнце ${fmt(sun * 100, 0)} %` : ""}</text></g>`;
  const tap = (x, y) => `<g transform="translate(${x},${y})"><path d="M0 0h14a6 6 0 0 1 6 6v6" fill="none" stroke="var(--muted)" stroke-width="4" stroke-linecap="round"/>${pumpRec ? `<circle class="drip" cx="20" cy="16" r="2.2" fill="var(--cold)"/>` : ""}</g>`;
  const zrow = (z, x, y, wz) => {
    const st = z.mode === "off" ? "off" : z.real ? "on" : "idle", pw = clamp(z.pow || 0, 0, 100);
    return `<g class="zrow ${st}" transform="translate(${x},${y})" data-act="zone" data-zone="${z.n}">
      <rect class="zbox" width="${wz}" height="44" rx="14" fill="url(#${p}u)"/>
      <path class="loop" d="M12 12 h22 v5 h-22 v5 h22 v5 h-22 v5 h22"/>
      <text x="46" y="19" class="zname">${esc(z.name)}</text>
      <text x="46" y="34" class="zsub">${st === "off" ? "выключена" : st === "on" ? `греет · ${fmt(pw, 0)} %` : "ожидание"}${z.floorV != null && z.airV != null ? ` · пол ${fmt(z.floorV, 1)}°` : ""}</text>
      <text x="${wz - 12}" y="21" class="ztemp" text-anchor="end">${T(z.cur)}</text>
      <text x="${wz - 12}" y="35" class="zset" text-anchor="end">→ ${T(z.set)}</text>
      <rect x="46" y="39" width="${wz - 60}" height="2.5" rx="1.2" fill="var(--line)"/><rect x="46" y="39" width="${((wz - 60) * pw / 100).toFixed(1)}" height="2.5" rx="1.2" fill="var(--heat)"/></g>`;
  };
  if (!compact) {
    const n = Math.max(zones.length, 1), gap = 54, zTop = 22, MS = 572, MR = 600, ZX = 640, WZ = 340;
    const zc = i => zTop + i * gap + 22, ys = 180, yr = Math.max(320, zc(n - 1) + 30);
    const sTop = Math.min(ys, zc(0) - 7), sBot = Math.max(ys, zc(n - 1) - 7), rTop = zc(0) + 7, rBot = Math.max(yr, zc(n - 1) + 7);
    const Hh = Math.max(zTop + n * gap + 20, yr + 60, 380);
    const zp = zones.map((z, i) => { const on = z.mode !== "off" && floorFlow && z.real;
      return pipe(`M${MS} ${zc(i) - 7}H${ZX}`, "sup", on, {w: 4}) + pipe(`M${ZX} ${zc(i) + 7}H${MR}`, "ret", on, {w: 4}) +
        `<circle cx="${MS}" cy="${zc(i) - 7}" r="5" class="head ${on ? "on" : ""}"/>`; }).join("");
    return `<svg class="sch" viewBox="0 0 1000 ${Hh}" xmlns="http://www.w3.org/2000/svg">${SCH_CSS}${schDefs(p)}
      ${weatherG(400, 250)}
      ${pipe(`M250 200H200V${yr}H170`, "ret", dhwFlow)}
      ${pipe(`M${MR} ${rBot}V${yr}H170`, "ret", floorFlow)}
      ${pipe("M170 180H215", "sup", demand || anyFlow, {fast: true})}
      ${pipe("M230 165V90H250", "dhw", dhwFlow)}
      ${pipe(`M245 180H${MS}`, "sup", floorFlow, {bridge: true})}
      ${pipe("M350 54H470M470 84H350", "dhw", pumpRec, {w: 4})}
      <rect x="${MS - 9}" y="${sTop - 14}" width="18" height="${sBot - sTop + 28}" rx="8" fill="url(#${p}m)" class="unit"/>
      <rect x="${MR - 9}" y="${rTop - 14}" width="18" height="${rBot - rTop + 28}" rx="8" fill="url(#${p}m)" class="unit"/>
      ${zp}
      ${boiler(40, 130)}
      ${valveG(230, 180)}
      ${prio ? `<text x="258" y="226" class="lbl" fill="var(--warn)">приоритет ГВС</text>` : ""}
      ${tankG(250, 24)}
      ${pumpG(p, 230, 126, pumpBoiler)}
      ${pumpG(p, 430, 69, pumpRec, "", 12)}${tap(476, 62)}<text x="476" y="100" class="lbl">ГВС в дом</text>
      ${pumpG(p, 470, 180, pumpFloor, "тёплый пол")}
      <text x="176" y="160" class="lbl">подача</text><text x="176" y="174" class="tval" fill="var(--heat)">${T(sup)}</text>
      <text x="${MR + 16}" y="${yr + 4}" class="tval" fill="var(--cold)">${T(ret)}</text><text x="${MR + 16}" y="${yr + 18}" class="lbl">обратка</text>
      <text x="${MS - 10}" y="${sTop - 22}" class="cap">коллектор</text>
      ${zones.map((z, i) => zrow(z, ZX, zTop + i * gap, WZ)).join("")}
    </svg>`;
  }
  // телефон: котёл и бойлер сверху, зоны списком
  const n = Math.max(zones.length, 1), gap = 52, top = 250, W = 420;
  const zc = i => top + i * gap + 22, Hh = top + n * gap + 14;
  const zp = zones.map((z, i) => { const on = z.mode !== "off" && floorFlow && z.real;
    return pipe(`M30 ${zc(i) - 7}H72`, "sup", on, {w: 4}) + pipe(`M72 ${zc(i) + 7}H50`, "ret", on, {w: 4}); }).join("");
  return `<svg class="sch" viewBox="0 0 ${W} ${Hh}" xmlns="http://www.w3.org/2000/svg">${SCH_CSS}${schDefs(p)}
    ${pipe("M262 148V196H122V150H100", "ret", dhwFlow)}
    ${pipe(`M50 ${zc(n - 1) + 7}V196H122`, "ret", floorFlow)}
    ${pipe("M100 60H140", "sup", demand || anyFlow, {fast: true})}
    ${pipe("M160 60H262", "dhw", dhwFlow)}
    ${pipe(`M150 75V218H30V${zc(n - 1) - 7}`, "sup", floorFlow, {bridge: true})}
    <rect x="21" y="${zc(0) - 20}" width="18" height="${zc(n - 1) - zc(0) + 26}" rx="8" fill="url(#${p}m)" class="unit"/>
    <rect x="41" y="${zc(0) - 6}" width="18" height="${zc(n - 1) - zc(0) + 26}" rx="8" fill="url(#${p}m)" class="unit"/>
    ${zp}
    ${boiler(14, 18, 0.66)}
    ${valveG(150, 60, false)}
    ${tankG(262, 8, 0.78)}
    ${pumpG(p, 210, 60, pumpBoiler, "", 12)}
    ${pumpG(p, 92, 218, pumpFloor, "", 12)}
    <text x="102" y="48" class="tval" fill="var(--heat)">${T(sup)}</text><text x="170" y="214" class="tval" fill="var(--cold)">${T(ret)}</text>
    <text x="410" y="236" text-anchor="end" class="lbl">улица ${T(out)}</text>
    ${zones.map((z, i) => zrow(z, 72, top + i * gap, W - 82)).join("")}
  </svg>`;
}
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
/* ================================================================== стили */
const STYLE = `
:host{display:block;min-height:100vh;font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;-webkit-font-smoothing:antialiased}
*{box-sizing:border-box}
.wrap{min-height:100vh;background:var(--bgimg);background-attachment:fixed;color:var(--ink)}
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
.g-hero{grid-template-columns:repeat(auto-fill,minmax(190px,1fr))}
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
.zm{display:flex;align-items:flex-end;gap:10px}
.zm .now{font-size:34px;font-weight:800;letter-spacing:-.03em;line-height:1}
.zm .now small{font-size:16px;color:var(--muted);font-weight:600}
.zm .sp{flex:1}
.stepper{display:flex;align-items:center;gap:4px;background:var(--chip);border-radius:14px;padding:3px}
.stepper button{width:32px;height:32px;border:0;border-radius:11px;background:var(--solid);color:var(--ink);cursor:pointer;display:grid;place-items:center;transition:transform .12s,background .2s}
.stepper button:hover{background:color-mix(in srgb,var(--accent) 12%,var(--solid))}
.stepper button:active{transform:scale(.9)}
.stepper button .i{width:16px;height:16px}
.stepper .sv{min-width:56px;text-align:center;font-weight:750;font-size:15px;transition:color .3s}
.stepper .sv.pend{color:var(--accent)}
.spark{width:100%;display:block}
.chartable{cursor:zoom-in;border-radius:8px;transition:background .2s}.chartable:hover{background:color-mix(in srgb,var(--chip) 60%,transparent)}
.zfoot{display:flex;gap:10px;font-size:12px;color:var(--muted);flex-wrap:wrap}
.bar{height:4px;border-radius:9px;background:var(--line);overflow:hidden}.bar i{display:block;height:100%;background:var(--heat);border-radius:9px;transition:width .6s}
.bar.big{height:8px}
.banner{display:flex;gap:12px;align-items:flex-start;padding:12px 16px;border-radius:16px;background:color-mix(in srgb,var(--bad) 12%,var(--card));border:1px solid color-mix(in srgb,var(--bad) 35%,transparent);margin-bottom:14px}
.banner .i{color:var(--bad)}.banner.info{background:color-mix(in srgb,var(--warn) 12%,var(--card));border-color:color-mix(in srgb,var(--warn) 35%,transparent)}.banner.info .i{color:var(--warn)}
.schcard{padding:10px}
.rows .r{display:flex;align-items:center;gap:12px;padding:10px 2px;border-bottom:1px solid var(--line)}
.rows .r:last-child{border-bottom:0}.rows .r .k{flex:1;min-width:0}.rows .r .k small{display:block;color:var(--muted);font-size:12px}
.rows .r .v{font-weight:650;text-align:right}
input[type=range]{accent-color:var(--accent)}
select,input[type=time],input[type=number]{font:inherit;color:var(--ink);background:var(--solid);border:1px solid var(--line);border-radius:10px;padding:6px 9px}
.tg{position:relative;width:44px;height:26px;flex:none;display:inline-block}.tg input{opacity:0;width:0;height:0}
.tg i{position:absolute;inset:0;background:color-mix(in srgb,var(--muted) 35%,transparent);border-radius:999px;transition:.25s;cursor:pointer}
.tg i:before{content:"";position:absolute;width:20px;height:20px;left:3px;top:3px;background:#fff;border-radius:50%;transition:.25s cubic-bezier(.3,.7,.3,1.3);box-shadow:0 1px 2px rgba(0,0,0,.2)}
.tg input:checked+i{background:var(--accent)}.tg input:checked+i:before{transform:translateX(18px)}
.tg input:disabled+i{opacity:.5;cursor:default}
.btn{font:inherit;font-weight:650;border:1px solid var(--line);background:var(--solid);color:var(--ink);border-radius:12px;padding:7px 14px;cursor:pointer;transition:background .2s,transform .12s;display:inline-flex;align-items:center;gap:6px}
.btn:hover{background:color-mix(in srgb,var(--accent) 10%,var(--solid))}.btn:active{transform:scale(.97)}
.btn.pri{background:var(--accent);color:#fff;border-color:transparent}.btn.pri:hover{background:color-mix(in srgb,var(--accent) 88%,#000)}
.btn.warn{color:var(--bad)}
.btn:disabled{opacity:.5;cursor:default}
.btn .i{width:16px;height:16px}
.pills{display:flex;gap:6px;flex-wrap:wrap}
.pill{font:inherit;font-size:12.5px;font-weight:650;border:1px solid var(--line);background:var(--solid);color:var(--ink);border-radius:999px;padding:5px 12px;cursor:pointer;transition:background .2s,color .2s,border-color .2s}
.pill.on{background:var(--accent);border-color:transparent;color:#fff}
.lockbar{display:flex;align-items:center;gap:12px;padding:12px 16px;margin-bottom:14px}.lockbar .sp{flex:1}
.ov{position:fixed;inset:0;z-index:20;background:rgba(0,0,0,.28);display:flex;justify-content:flex-end;animation:ovin .2s both}
@keyframes ovin{from{background:rgba(0,0,0,0)}}
.drawer{width:min(440px,100%);height:100%;overflow:auto;background:var(--solid);border-left:1px solid var(--line);padding:18px 18px 40px;box-shadow:-10px 0 40px rgba(0,0,0,.12);animation:drin .3s cubic-bezier(.2,.7,.2,1) both}
@keyframes drin{from{transform:translateX(40px);opacity:0}}
.drawer h2{margin:0 0 4px;font-size:18px;display:flex;align-items:center}.drawer h2 .sp{flex:1}
.opt{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin:8px 0 6px}
.opt.o3{grid-template-columns:repeat(3,1fr)}
.sw{border:2px solid var(--line);border-radius:16px;overflow:hidden;cursor:pointer;background:var(--solid);transition:border-color .2s,transform .15s}
.sw:hover{transform:translateY(-1px)}.sw.on{border-color:var(--accent)}
.sw .pv{height:64px;position:relative}
.sw .pv i{position:absolute;left:10px;right:10px;bottom:10px;height:20px;border-radius:8px;background:var(--card);border:1px solid var(--line)}
.sw span{display:block;padding:6px 10px;font-size:12.5px;font-weight:650}
.dots{display:flex;gap:10px;flex-wrap:wrap;margin:8px 0}
.dot{width:34px;height:34px;border-radius:50%;border:3px solid var(--solid);box-shadow:0 0 0 1px var(--line);cursor:pointer;transition:transform .15s,box-shadow .2s;position:relative}
.dot.on{box-shadow:0 0 0 2px var(--ink)}.dot:hover{transform:scale(1.08)}
.dot.theme{background:conic-gradient(var(--accent) 0 50%,var(--chip) 50%)}
.pal{display:flex;height:18px;border-radius:6px;overflow:hidden;margin:8px 10px 0}.pal i{flex:1}
.empty{padding:40px;text-align:center;color:var(--muted)}
/* увеличенный график */
.cm{position:fixed;inset:0;z-index:30;background:rgba(0,0,0,.32);display:grid;place-items:center;padding:16px;animation:ovin .22s both}
.cmc{width:min(980px,100%);max-height:calc(100vh - 32px);overflow:auto;background:var(--solid);border:1px solid var(--line);border-radius:24px;padding:18px 18px 14px;box-shadow:0 30px 80px -30px rgba(0,0,0,.45);transform-origin:top left}
.cmh{display:flex;align-items:flex-start;gap:12px;margin-bottom:8px}.cmh .sp{flex:1}
.cmh .t{font-size:13px;color:var(--muted);font-weight:650}.cmh .v{font-size:30px;font-weight:800;letter-spacing:-.02em}
.cmb{position:relative}
.cmb svg.big{width:100%;height:auto;display:block;touch-action:pan-y}
.cmb .gl{stroke:var(--line);stroke-width:1}.cmb .ax{font-size:11px;fill:var(--muted)}
.cmb .line{animation:drawln .7s ease-out both}.cmb .area{animation:ovin .6s both;animation-name:fadein}
@keyframes drawln{from{stroke-dasharray:3000;stroke-dashoffset:3000}to{stroke-dasharray:3000;stroke-dashoffset:0}}
@keyframes fadein{from{opacity:0}}
.tip{position:absolute;left:0;top:0;pointer-events:none;background:var(--ink);color:var(--solid);padding:6px 10px;border-radius:10px;font-size:12px;opacity:0;transition:opacity .15s;width:120px;text-align:center}
.tip b{display:block;font-size:14px}.tip span{opacity:.8}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;margin-top:10px}
.stats div{background:var(--chip);border-radius:12px;padding:8px 12px}.stats small{display:block;color:var(--muted);font-size:11.5px;font-weight:650}.stats b{font-size:15px}
.loading{height:280px;display:grid;place-items:center;color:var(--muted)}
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
  const t = z.airV != null ? z.air : z.floor;
  hist.need(t); if (z.heatEid) hist.need(z.heatEid);
  const setv = pend != null ? pend : z.set, off = z.mode === "off";
  const state = off ? "off" : z.real ? "on" : "idle";
  const diff = z.cur != null && z.set != null ? z.cur - z.set : null;
  return `<div class="card zc ${state}" data-k="z${z.n}">
    <div class="zt"><b>${esc(z.name)}</b><span class="sp"></span>
      ${z.fault ? `<span class="badge bad">неисправность</span>` : ""}
      <span class="badge ${state === "on" ? "on" : ""}">${off ? "выключена" : z.real ? "греет" : "ожидание"}</span></div>
    <div class="zm"><div class="now">${fmt(z.cur, 1)}<small>°</small></div>
      <div class="muted" style="padding-bottom:4px">${diff == null || off ? "" : Math.abs(diff) < 0.15 ? "в норме" : diff > 0 ? `+${fmt(diff, 1)}°` : `${fmt(diff, 1)}°`}</div>
      <span class="sp"></span>
      ${off ? `<button class="btn" data-act="hvac" data-eid="${z.clim}" data-mode="heat">${ico("power")}Включить</button>` :
        `<div class="stepper"><button data-act="step" data-eid="${z.clim}" data-d="-1">${ico("minus")}</button><div class="sv ${pend != null ? "pend" : ""}">${fmt(setv, 1)}°</div><button data-act="step" data-eid="${z.clim}" data-d="1">${ico("plus")}</button></div>`}
    </div>
    <div class="chartable" data-chart="${t || ""}" data-color="heat" data-title="${esc(z.name)}" data-ref="${z.set ?? ""}" data-spans="${z.heatEid || ""}">
      ${spark(hist.series(t, ctx.hass), {h: big ? 100 : 42, color: "heat", ref: z.set, spans: z.heatEid ? hist.onSpans(z.heatEid, ctx.hass) : null})}</div>
    <div class="bar"><i style="width:${clamp(z.pow || 0, 0, 100)}%"></i></div>
    <div class="zfoot">${z.airV != null ? `<span>воздух ${fmt(z.airV, 1)}°</span>` : ""}${z.floorV != null ? `<span>пол ${fmt(z.floorV, 1)}°</span>` : ""}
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
  heating: [["overview", "Обзор"], ["scheme", "Схема"], ["zones", "Зоны"], ["climate", "Климат"], ["boiler", "Бойлер"],
    ["energy", "Энергия"], ["diag", "Диагностика"], ["settings", "Настройки"]],
  water: [["w_overview", "Обзор"], ["w_scheme", "Схема"], ["w_regen", "Регенерации"], ["w_salt", "Соль"], ["w_use", "Потребление"],
    ["w_filters", "Фильтры"], ["w_septic", "Септик"], ["w_diag", "Диагностика"], ["w_settings", "Настройки"]],
};

class BoilernayaPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({mode: "open"});
    this._page = (location.hash || "").replace("#", "");
    this._used = new Set(); this._sig = ""; this._hist = new History(); this._pend = {}; this._timers = {};
    this._unlocked = 0; this._drawer = false; this._chart = null; this._compact = false;
    this.shadowRoot.innerHTML = `<style>${STYLE}</style><div class="root"></div>`;
    this._root = this.shadowRoot.querySelector(".root");
    this.shadowRoot.addEventListener("click", e => this._click(e));
    this.shadowRoot.addEventListener("change", e => this._change(e));
    this.shadowRoot.addEventListener("input", e => { if (e.composedPath()[0].dataset.act === "blur") this._liveBlur(e.composedPath()[0].value); });
    this.shadowRoot.addEventListener("pointermove", e => this._hover(e));
    this.shadowRoot.addEventListener("pointerleave", e => this._hover(e), true);
    this._esc = e => { if (e.key === "Escape" && (this._chart || this._drawer)) { this._chart = null; this._drawer = false; this._render(); } };
  }
  set panel(p) { this._panel = p; }
  get kind() { return (this._panel && this._panel.config && this._panel.config.kind) || "heating"; }
  set narrow(v) { if (this._narrow !== v) { this._narrow = v; this._queue(true); } }
  set hass(h) { this._hass = h; if (!this._cfg && !this._loading) this._load(); this._queue(); }
  connectedCallback() {
    this._ro = new ResizeObserver(() => { const c = (this.clientWidth || 1000) < 700; if (c !== this._compact) { this._compact = c; this._queue(true); } });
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
  async _refreshHist(force) { if (this._hass && await this._hist.refresh(this._hass, force)) this._queue(true); }
  _queue(force) {
    if (force) this._sig = "";
    if (this._raf) return;
    this._raf = setTimeout(() => { this._raf = null; this._maybeRender(); }, 200);
  }
  _sigOf() {
    const s = this._hass.states;
    let g = [this._page, this._drawer, this._unlocked, this._compact, this._narrow, this._chart && this._chart.stamp].join("|");
    for (const e of this._used) { const x = s[e]; g += x ? x.state + "|" + (x.attributes.temperature ?? "") + (x.attributes.current_temperature ?? "") + (x.attributes.hvac_action ?? "") + (x.attributes.preset_mode ?? "") : "-"; }
    return g;
  }
  _maybeRender() {
    if (!this._hass) return;
    if (this._sig && this._sigOf() === this._sig) return;
    if (this._editing && Date.now() - this._editing < 4000) { this._queue(); return; }
    this._render();
  }
  get _ui() { return (this._cfg && this._cfg.ui) || {}; }
  _render() {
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
          <h1>${this.kind === "water" ? "Водоочистка" : "Отопление"}</h1>
          <div class="chipsT">${this.kind === "water" ? this._chipsW(ctx) : this._chips(ctx)}</div><div class="sp"></div>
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
    this._chart = {eid: d.chart, title: d.title || (st && st.attributes.friendly_name) || "", color: d.color || "acc",
      ref: d.ref !== undefined && d.ref !== "" ? +d.ref : null, spansEid: d.spans || null, unit, hours: this._chart ? this._chart.hours : 24,
      data: null, stamp: Date.now(), flip: this._ui.anim === "off" ? null : el.getBoundingClientRect()};
    this._render();
    this._loadChart();
  }
  async _loadChart() {
    const c = this._chart; if (!c) return;
    c.data = null; c.stamp = Date.now(); this._render();
    try {
      const [data, sp] = await Promise.all([chartData(this._hass, c.eid, c.hours), c.spansEid ? chartData(this._hass, c.spansEid, c.hours) : null]);
      if (this._chart !== c) return;
      c.data = data; c.spans = sp ? sp.spans : null;
    } catch (e) { c.data = {pts: [], kind: "hist", err: e.message}; }
    c.stamp = Date.now(); this._render();
  }
  _chartHtml() {
    const c = this._chart, st = this._hass.states[c.eid];
    let cur = st ? st.state : "—"; const n = parseFloat(cur);
    if (st && c.eid.startsWith("binary_sensor.")) cur = st.state === "on" ? "вкл" : "выкл";
    else if (Number.isFinite(n)) cur = fmtAuto(n);
    let body = `<div class="loading">Загрузка…</div>`, stats = [];
    if (c.data) {
      const W = Math.min(980, Math.max(320, (this.clientWidth || 900) - 70));
      const r = bigChart(c.data, {color: c.color, ref: c.ref, hours: c.hours, unit: c.unit, spans: c.spans, W, H: W < 500 ? 240 : 300});
      body = r.svg; stats = r.stats;
    }
    return `<div class="cm" data-act="chartclose"><div class="cmc" data-stop="1">
      <div class="cmh"><div><div class="t">${esc(c.title)}</div><div class="v">${esc(cur)} <span class="muted" style="font-size:16px">${esc(c.unit)}</span></div></div><span class="sp"></span>
        <button class="ib" data-act="chartclose2">${ico("close")}</button></div>
      <div class="pills" style="margin-bottom:10px">${PERIODS.map(([hh, t]) => `<button class="pill ${hh === c.hours ? "on" : ""}" data-act="period" data-v="${hh}">${t}</button>`).join("")}</div>
      <div class="cmb" data-sig="${c.stamp}">${body}<div class="tip"></div></div>
      ${stats.length ? `<div class="stats">${stats.map(([k, v]) => `<div><small>${k}</small><b>${esc(v)}</b></div>`).join("")}</div>` : ""}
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
      <div class="sec">Графики</div>
      ${pills("chart", CHARTS, ui.chart || "smooth")}
      <div class="opt o3" style="margin-top:10px">${PALETTES.map(palSw).join("")}</div>
      <div class="sec">Анимации</div>
      ${pills("anim", ANIMS, ui.anim || "full")}
      <div class="sec">Матовое стекло карточек</div>
      <input type="range" min="0" max="40" value="${ui.blur ?? 18}" data-act="blur" style="width:100%">
      <div class="muted" style="margin-top:18px;font-size:12px">Панель «Бойлерной» ${BNP_VERSION}. Обычные панели «Отопление» и «Вода» остаются на месте.</div>
    </div></div>`;
  }
  _liveBlur(v) { const w = this._root.querySelector(".wrap"); if (w) w.style.setProperty("--blur", v + "px"); }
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
      case "drawer": this._drawer = true; this._render(); break;
      case "close": if (path[0] !== el) return; this._drawer = false; this._render(); break;
      case "close2": this._drawer = false; this._render(); break;
      case "chartclose": if (path[0] !== el) return; this._chart = null; this._render(); break;
      case "chartclose2": this._chart = null; this._render(); break;
      case "period": this._chart.hours = +d.v; this._loadChart(); break;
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
    "number/Прогноз 2: макс. изменение, °C", "number/Ветер 3: поправка температуры", "B:forecast_enabled",
    "sensor/K9 Климат: обучение", "button/K15 Климат: сбросить обучение"]],
  ["Бойлер и ГВС", ["number/Бойлер: гистерезис", "switch/K19 Бойлер: ограничение ГВС", "select/Рециркуляция: режим",
    "number/Рециркуляция: период", "number/Рециркуляция: длительность импульса", "time/Рециркуляция: начало", "time/Рециркуляция: конец",
    "switch/K23 Стерилизация: раз в неделю", "select/K24 Стерилизация: день недели", "time/K25 Стерилизация: время начала",
    "button/K26 Стерилизация: запустить сейчас", "button/K27 Стерилизация: отменить"]],
  ["Тревоги и уведомления", ["number/Тревога 3: бойлер холоднее, °C", "number/Тревога 4: бойлер холодный дольше, мин",
    "number/Тревога 5: зона ниже уставки на, °C", "number/Тревога 6: зона ниже уставки дольше, мин", "B:notify_faults",
    "B:notify_alerts", "B:notify_load", "B:load_threshold", "B:alice_voice", "B:alice_from", "B:alice_to", "B:test_notify"]],
  ["ПИД зон", ["number/ПИД зон: Kp", "number/ПИД зон: Ki", "number/ПИД зон: Kd", "number/ПИД зон: мин. скважность"]],
  ["Энергия", ["number/Счётчик энергии: цена за кВт·ч", "button/Счётчик энергии: сбросить"]],
];
const FAULTS = [["binary_sensor/Связь: RP2040 8", "Связь с RP2040"], ["binary_sensor/Связь: плата гальваноразвязки 7", "Связь с платой гальваноразвязки"],
  ["binary_sensor/Бойлер: датчик неисправен 9", "Датчик бойлера"], ["binary_sensor/Датчики подача-обратка 10", "Датчики подачи/обратки"],
  ["binary_sensor/Насос пола: неисправность 11", "Насос тёплого пола"], ["binary_sensor/Насос бойлера: неисправность 12", "Насос бойлера"]];

/** Бойлер: объёмный бак с водой, уставка и режимы. */
function boilerCardHtml(ctx, pend) {
  const H = k => ctx.H(k);
  const ce = H("climate/Boiler Бойлер"), c = ctx.st(ce);
  if (!c) return "";
  const cur = c.attributes.current_temperature != null ? +c.attributes.current_temperature : null;
  const set = pend ?? (c.attributes.temperature != null ? +c.attributes.temperature : null);
  const off = c.state === "off", charging = ctx.on(H("binary_sensor/Бойлер: идёт зарядка 5"));
  const rec = ctx.on(H("binary_sensor/Насос: рециркуляция ГВС 3")), alarm = ctx.on(H("binary_sensor/Тревога 1: нет горячей воды"));
  const lvl = cur == null ? .5 : clamp((cur - 15) / 55, .1, 1), wy = 30 + 200 * (1 - lvl);
  const sy = set == null ? null : 30 + 200 * (1 - clamp((set - 15) / 55, 0, 1));
  return `<div class="card"><h3>${ico("drop")} Горячая вода <span class="sp"></span>${alarm ? `<span class="badge bad">нет горячей воды</span>` : charging ? `<span class="badge on">греется</span>` : `<span class="badge">${off ? "выключен" : "готов"}</span>`}</h3>
    <div class="boil">
      <svg viewBox="0 0 170 250">
        <defs><linearGradient id="bwg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--heat)" stop-opacity=".85"/><stop offset=".7" style="stop-color:var(--heat)" stop-opacity=".45"/><stop offset="1" style="stop-color:color-mix(in srgb,var(--heat) 50%,var(--cold))" stop-opacity=".45"/></linearGradient>
          <linearGradient id="bwu" x1="0" y1="0" x2="1" y2="0"><stop offset="0" style="stop-color:color-mix(in srgb,var(--solid) 88%,var(--ink))"/><stop offset=".35" style="stop-color:color-mix(in srgb,var(--solid) var(--hlp,70%),#fff)"/><stop offset="1" style="stop-color:color-mix(in srgb,var(--solid) 90%,var(--ink))"/></linearGradient>
          <clipPath id="bwc"><rect x="25" y="20" width="120" height="215" rx="56"/></clipPath></defs>
        <ellipse cx="85" cy="243" rx="62" ry="6" fill="#000" opacity=".12" style="filter:blur(4px)"/>
        <rect x="25" y="20" width="120" height="215" rx="56" fill="url(#bwu)" stroke="color-mix(in srgb,var(--ink) 10%,transparent)"/>
        <g clip-path="url(#bwc)">
          <rect x="25" y="${wy}" width="120" height="${240 - wy}" fill="url(#bwg)" opacity=".7" style="transition:y .8s"/>
          <path class="bwave" d="M25 ${wy} q14 -6 28 0 t28 0 t28 0 t28 0 t28 0 t28 0 V240 H25Z" fill="var(--heat)" opacity=".25"/>
          ${charging ? `<g><circle class="bub" cx="60" cy="226" r="3.2" fill="#fff"/><circle class="bub" cx="92" cy="228" r="2.6" fill="#fff"/><circle class="bub" cx="112" cy="224" r="2.2" fill="#fff"/></g>` : ""}
          ${sy != null ? `<line x1="25" x2="145" y1="${sy}" y2="${sy}" stroke="var(--ink)" stroke-dasharray="4 4" opacity=".35"/>` : ""}
        </g>
        <rect x="38" y="34" width="18" height="186" rx="9" fill="#fff" opacity=".12"/>
        <text x="85" y="112" text-anchor="middle" style="font-size:30px;font-weight:800;fill:var(--ink)">${fmt(cur, 1)}°</text>
        <text x="85" y="132" text-anchor="middle" style="font-size:11px;fill:var(--muted)">${rec ? "рециркуляция" : "в баке"}</text>
      </svg>
      <div>
        <div class="muted" style="font-weight:650">Уставка</div>
        <div class="bt">${fmt(set, 1)}<span class="muted" style="font-size:20px">°</span></div>
        <div style="margin:12px 0">${off ? `<button class="btn pri" data-act="hvac" data-eid="${ce}" data-mode="heat">${ico("power")}Включить</button>` :
          `<div class="stepper" style="display:inline-flex"><button data-act="step" data-eid="${ce}" data-d="-1">${ico("minus")}</button><div class="sv ${pend != null ? "pend" : ""}">${fmt(set, 1)}°</div><button data-act="step" data-eid="${ce}" data-d="1">${ico("plus")}</button></div>`}</div>
        <div class="pills">${(c.attributes.preset_modes || []).map(p => `<button class="pill ${c.attributes.preset_mode === p ? "on" : ""}" data-act="preset" data-eid="${ce}" data-v="${esc(p)}">${esc(p)}</button>`).join("")}</div>
        <div style="margin-top:12px;display:flex;align-items:center;gap:10px" class="muted"><label class="tg"><input type="checkbox" data-act="hvacT" data-eid="${ce}" ${off ? "" : "checked"}><i></i></label> нагрев бойлера</div>
      </div>
    </div></div>`;
}

Object.assign(BoilernayaPanel.prototype, {
  _chips(ctx) {
    const H = k => ctx.H(k);
    const link = ctx.st(H("binary_sensor/Связь: RP2040 8")), linkBad = link && link.state === "on";
    const demand = ctx.on(H("binary_sensor/Котёл: запрос тепла 6"));
    const out = ctx.num(H("sensor/K1 Улица: температура"));
    const al = this._alarms(ctx);
    return `<span class="chip ${linkBad ? "bad" : "ok"}"><i class="d"></i>${linkBad ? "нет связи с RP2040" : "на связи"}</span>
      <span class="chip ${demand ? "heat" : ""}"><i class="d"></i>котёл ${demand ? "<b>греет</b>" : "ожидает"}</span>
      ${out != null ? `<span class="chip">улица <b>${fmt(out, 1)}°</b></span>` : ""}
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
      <div class="grid g-hero">
        ${this._tile(ctx, {eid: H("sensor/K1 Улица: температура"), label: "Улица", icon: "thermo", color: "cold", cls: "cold", sub: ahead != null ? `по прогнозу ${fmt(ahead, 1)}°` : "", nav: "climate"})}
        ${this._tile(ctx, {eid: H("sensor/K8 Дом: средняя температура"), label: "Дом в среднем", icon: "home", color: "heat", nav: "zones"})}
        ${this._tile(ctx, {eid: tank, label: "Горячая вода", icon: "drop", color: "heat", ref: bc && bc.attributes.temperature, sub: charging ? "греется" : bc ? `уставка ${fmt(+bc.attributes.temperature, 0)}°` : "", nav: "boiler"})}
        ${this._tile(ctx, {eid: H("sensor/K4 Дом: теряет сейчас"), label: "Дом теряет", icon: "flame", color: "heat", spans: demand ? this._hist.onSpans(demand, this._hass) : null, sub: ctx.on(demand) ? "котёл греет" : "котёл ожидает", nav: "climate"})}
        ${this._tile(ctx, {eid: B("kwh_day"), label: "Сегодня", icon: "bolt", sub: ctx.num(B("rub_day")) != null ? `${fmt(ctx.num(B("rub_day")), 0)} ₽` : "", nav: "energy"})}
        ${this._tile(ctx, {eid: B("kwh_month"), label: "За месяц", icon: "bolt", d: 0, sub: ctx.num(B("rub_month")) != null ? `${fmt(ctx.num(B("rub_month")), 0)} ₽` : "", nav: "energy"})}
      </div>
      <div class="sec">Комнаты</div>
      <div class="grid g-z">${ctx.zones().map(z => zoneCardHtml(ctx, this._hist, ctx.zone(z), {pend: this._pend[ctx.H(ctx.zkey(z, "climate"))]})).join("")}</div>
      <div class="sec">Схема</div>
      <div class="card schcard click" data-nav="scheme">${heatingScheme(ctx, {compact: this._compact})}</div>`;
  },
  _p_scheme(ctx) {
    const H = k => ctx.H(k);
    const rec = ctx.txt(H("select/Рециркуляция: режим"));
    return `<div class="card schcard">${heatingScheme(ctx, {compact: this._compact})}</div>
      <div class="grid g-hero" style="margin-top:14px">
        ${this._tile(ctx, {eid: H("sensor/Подача (общая)"), label: "Подача", icon: "thermo", color: "heat", cls: "hot"})}
        ${this._tile(ctx, {eid: H("sensor/Обратка (общая)"), label: "Обратка", icon: "thermo", color: "cold", cls: "cold"})}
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
    const t = w && w.attributes.temperature != null ? +w.attributes.temperature : ctx.num(ctx.H("sensor/K1 Улица: температура"));
    const hum = w ? w.attributes.humidity : ctx.num(B("wx_humidity")), wind = ctx.num(B("wx_wind_now")) ?? (w ? w.attributes.wind_speed : null);
    const pres = ctx.num(B("wx_pressure")) ?? (w ? w.attributes.pressure : null), ahead = ctx.num(B("wx_outdoor_ahead"));
    return `<div class="card"><div class="wx">${weatherArt(cond === "sunny" && night ? "clear-night" : cond, night)}
      <div><div class="wt">${fmt(t, 1)}°</div><div class="wd">${esc(WX_RU[cond] || cond || "")}${ahead != null ? ` · через ${this._cfg.forecast_hours || 3} ч ${fmt(ahead, 1)}°` : ""}</div>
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
    const fh = this._cfg.forecast_hours || 3;
    const ff = ctx.zones().map(z => {
      const tp = ctx.num(H(ctx.zkey(z, "sensor", "прогноз температуры [Tpred]"))), f = ctx.num(H(ctx.zkey(z, "sensor", "подпитка по погоде [FF]")));
      const sun = ctx.num(H(ctx.zkey(z, "sensor", "ожидаемый рост от солнца [SUN]"))), dt = ctx.num(H(ctx.zkey(z, "sensor", "скорость изменения [dT]")));
      return `<div class="r"><div class="k"><b>${esc(z.name)}</b><small>через ${fh} ч: ${fmt(tp, 1)}° · скорость ${fmt(dt, 2)}°/ч</small></div><div class="v">${f != null ? `${fmt(f, 0)} %` : "—"}<small class="muted" style="display:block;font-weight:500">солнце +${fmt(sun, 1)}°</small></div></div>`;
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
      <div class="sec">Погода для контроллера</div>
      <div class="grid g-hero">
        ${this._tile(ctx, {eid: H("sensor/K1 Улица: температура"), label: "Улица", icon: "thermo", color: "cold", cls: "cold"})}
        ${this._tile(ctx, {eid: B("wx_outdoor_ahead"), label: `Через ${fh} ч по прогнозу`, icon: "thermo", color: "cold"})}
        ${this._tile(ctx, {eid: B("wx_delta"), label: "Изменение за 2–5 ч", icon: "thermo", color: "acc"})}
        ${this._tile(ctx, {eid: B("wx_wind_now"), label: "Ветер", icon: "wind", color: "acc", sub: ctx.num(B("wx_wind_ahead")) != null ? `через 2–5 ч ${fmt(ctx.num(B("wx_wind_ahead")), 1)} м/с` : ""})}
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
      ${boilerCardHtml(ctx, this._pend[ce])}
      <div class="grid" style="align-content:start">
        ${this._tile(ctx, {eid: H("sensor/Boiler Бойлер: температура"), label: "Температура воды", icon: "thermo", color: "heat", ref: set, spans: chg ? this._hist.onSpans(chg, this._hass) : null, spansEid: chg, sub: ctx.on(chg) ? "идёт зарядка" : ""})}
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
    const fc = part > 0.03 && rubM != null ? rubM / part : null, fck = part > 0.03 && kwhM != null ? kwhM / part : null;
    const lvl = H("select/Счётчик энергии: мощность котла"), ls = ctx.st(lvl);
    return `<div class="grid g-hero">
        ${this._tile(ctx, {eid: B("kwh_day"), label: "Энергия сегодня", icon: "bolt", sub: ctx.num(B("rub_day")) != null ? `${fmt(ctx.num(B("rub_day")), 0)} ₽` : ""})}
        ${this._tile(ctx, {eid: B("kwh_month"), label: "Энергия за месяц", icon: "bolt", d: 0, sub: rubM != null ? `${fmt(rubM, 0)} ₽` : ""})}
        ${this._tile(ctx, {label: "Прогноз на месяц", icon: "calendar", val: fc != null ? Math.round(fc) : null, d: 0, unit: " ₽", sub: fck != null ? `≈ ${fmt(fck, 0)} кВт·ч` : "мало данных"})}
        ${this._tile(ctx, {eid: B("boiler_load_24h"), label: "Загрузка котла за сутки", icon: "flame", color: "heat", d: 0})}
        ${this._tile(ctx, {eid: B("energy_heat"), label: "Отопление, всего", icon: "flame", color: "heat", d: 0, sub: ctx.num(B("cost_heat_total")) != null ? `${fmt(ctx.num(B("cost_heat_total")), 0)} ₽` : ""})}
        ${this._tile(ctx, {eid: B("energy_dhw"), label: "Горячая вода, всего", icon: "drop", color: "cold", d: 0, sub: ctx.num(B("cost_dhw_total")) != null ? `${fmt(ctx.num(B("cost_dhw_total")), 0)} ₽` : ""})}
      </div>
      ${ls ? `<div class="card" style="margin-top:14px"><h3>${ico("bolt")} Мощность котла</h3><div class="pills">${(ls.attributes.options || []).map(o => `<button class="pill ${o === ls.state ? "on" : ""}" data-act="select" data-eid="${lvl}" data-v="${esc(o)}">${esc(o)}</button>`).join("")}</div>
        <div class="muted" style="margin-top:8px">Укажите ступень, на которую включены автоматы котла, — по ней считается энергия.</div></div>` : ""}`;
  },
  _p_diag(ctx) {
    const H = k => ctx.H(k);
    const rows = FAULTS.map(([k, t]) => { const bad = ctx.on(H(k)); return `<div class="r"><div class="k">${esc(t)}</div><span class="badge ${bad ? "bad" : "ok"}">${bad ? "проблема" : "в порядке"}</span></div>`; }).join("");
    const zrows = ctx.zones().map(z => { const bad = ctx.on(H(`binary_sensor/Зона ${z.n}: неисправность ${12 + z.n}`)); return `<div class="r"><div class="k">${esc(z.name)}</div><span class="badge ${bad ? "bad" : "ok"}">${bad ? "неисправность" : "в порядке"}</span></div>`; }).join("");
    return `<div class="grid g-2">
      <div class="card"><h3>${ico("alert")} Неисправности</h3><div class="rows">${rows}
        ${this._row(ctx, H("binary_sensor/Тревога 1: нет горячей воды"), "Нет горячей воды", "alarm")}
        ${this._row(ctx, H("binary_sensor/Тревога 2: дом не прогревается"), "Дом не прогревается", "alarm")}</div></div>
      <div class="card"><h3>${ico("home")} Зоны</h3><div class="rows">${zrows}</div></div>
      <div class="card"><h3>${ico("bolt")} Контроллер</h3><div class="rows">
        ${this._row(ctx, H("text_sensor/RP прошивка: версия"), "Прошивка RP2040")}
        ${this._row(ctx, H("sensor/ESP: уровень сигнала Wi-Fi"), "Wi-Fi ESP")}
        ${this._row(ctx, H("sensor/ESP: аптайм"), "Аптайм ESP")}
        ${this._row(ctx, H("sensor/Аптайм контроллера"), "Аптайм RP2040")}
        ${this._row(ctx, H("binary_sensor/Настройки: эхо от RP2040 получено 34"), "Настройки дошли до RP2040")}
      </div></div>
      <div class="grid" style="align-content:start">
        ${this._tile(ctx, {eid: H("sensor/Подача (общая)"), label: "Подача", icon: "thermo", color: "heat"})}
        ${this._tile(ctx, {eid: H("sensor/Обратка (общая)"), label: "Обратка", icon: "thermo", color: "cold"})}
      </div></div>`;
  },
  _p_settings(ctx) {
    const lb = this._lockbar(ctx);
    return lb.html + this._settingsGrid(ctx, SETTINGS_HEAT, lb.locked);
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
      ${reg ? `<div style="margin-top:12px"><div class="zt"><b style="font-size:13px">${esc(stage || "регенерация")}</b><span class="sp"></span><span class="muted">${left != null ? `осталось ${fmt(left, 0)} мин` : ""}</span></div>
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
  _p_w_overview(ctx) {
    const al = this._alertsW(ctx), vs = this._valves(ctx);
    const regs = vs.filter(v => ctx.on(this._vk(ctx, v, "binary_sensor/Regenerating")));
    return `${al.length ? `<div class="banner">${ico("alert")}<div><b>Требует внимания</b><div class="muted">${al.map(esc).join(" · ")}</div></div></div>` : ""}
      ${regs.length ? `<div class="banner info">${ico("regen")}<div><b>Идёт регенерация: ${regs.map(v => v.name.toLowerCase()).join(", ")}</b><div class="muted">Вода в дом идёт через байпас клапана. Управление — на вкладке «Регенерации».</div></div></div>` : ""}
      <div class="grid g-2">${vs.map(v => this._valveCard(ctx, v)).join("")}</div>
      <div class="grid g-2" style="margin-top:14px">${this._saltCard(ctx)}${this._filtersCard(ctx)}</div>
      <div class="sec">Схема</div>
      <div class="card schcard click" data-nav="w_scheme">${waterScheme(ctx, {compact: this._compact})}</div>`;
  },
  _p_w_scheme(ctx) {
    const W = k => ctx.W(k), S = k => ctx.S(k);
    return `<div class="card schcard">${waterScheme(ctx, {compact: this._compact})}</div>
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
    return `<div class="grid g-hero">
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
        "W:switch/Notify salt", "W:switch/Notify BB20", "S:switch/Notify brine refill", "S:switch/Notify brine regeneration quality", "S:switch/Notify salt sensor", "B:notify_water", "B:test_notify"]],
    ];
    return lb.html + this._settingsGrid(ctx, secs, lb.locked);
  },
});
if (!customElements.get("boilernaya-panel")) customElements.define("boilernaya-panel", BoilernayaPanel);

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
  _body(ctx) { return `<div class="card schcard">${this._c.title ? `<h3>${esc(this._c.title)}</h3>` : ""}${heatingScheme(ctx, {compact: (this.clientWidth || 600) < 560 || this._c.compact, id: "hc"})}</div>`; }
}
class BoilernayaWaterSchemeCard extends BnCardBase {
  static getStubConfig() { return {}; }
  _body(ctx) { return `<div class="card schcard">${this._c.title ? `<h3>${esc(this._c.title)}</h3>` : ""}${waterScheme(ctx, {compact: (this.clientWidth || 600) < 560 || this._c.compact, id: "wc"})}</div>`; }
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
