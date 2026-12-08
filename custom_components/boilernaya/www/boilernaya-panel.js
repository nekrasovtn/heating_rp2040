/*
 * Бойлерная: свои панели Home Assistant («Отопление», позже «Вода») и карточка схемы отопления.
 *
 * Панель регистрирует компонент «Бойлерная» (panel_custom, webcomponent boilernaya-panel).
 * Сущности, зоны и настройки вида панель получает командой boilernaya/ui.
 * Карточка для обычных панелей:  type: custom:boilernaya-heating-scheme-card
 */
const BNP_VERSION = "1.0.0";

/* ------------------------------------------------------------------ темы и фоны */
const THEMES = {
  warm: {name: "Светлая тёплая", dark: false, v: {
    bg: "#f5f1eb", card: "rgba(255,253,250,.74)", solid: "#fffdfa", ink: "#2b2622", muted: "#857b71",
    line: "rgba(80,60,40,.10)", chip: "rgba(120,95,70,.08)", accent: "#b9825a", heat: "#d98b5f",
    cold: "#6d97bf", ok: "#6c9f7c", warn: "#c89a4b", bad: "#c96e6e",
    g1: "#f3dcc7", g2: "#e8e2f0", g3: "#dbe8e2"}},
  nord: {name: "Северная", dark: false, v: {
    bg: "#eef2f6", card: "rgba(252,253,255,.72)", solid: "#fbfcfe", ink: "#24303c", muted: "#6c7a88",
    line: "rgba(40,60,90,.10)", chip: "rgba(70,100,140,.08)", accent: "#5e81ac", heat: "#cf8a6c",
    cold: "#6f96bf", ok: "#7fa67a", warn: "#c9a35c", bad: "#bf6a72",
    g1: "#d7e3f0", g2: "#e4e0ef", g3: "#d9ebe8"}},
  graphite: {name: "Тёмная графитовая", dark: true, v: {
    bg: "#14171b", card: "rgba(33,37,43,.66)", solid: "#20242a", ink: "#e6e9ed", muted: "#99a3ad",
    line: "rgba(255,255,255,.08)", chip: "rgba(255,255,255,.06)", accent: "#8fb0d6", heat: "#e0976a",
    cold: "#7ea6d3", ok: "#86bd98", warn: "#d8b36a", bad: "#df8080",
    g1: "#22303d", g2: "#2c2636", g3: "#1f3330"}},
};
const THEME_LIST = [["auto", "Авто по системе"], ["warm", THEMES.warm.name], ["nord", THEMES.nord.name], ["graphite", THEMES.graphite.name]];
const BGS = [
  ["plain", "Однотонный"], ["mist", "Туман"], ["dawn", "Рассвет"],
  ["aurora", "Сияние"], ["dunes", "Дюны"], ["dusk", "Сумерки"], ["image", "Своя картинка"]];

function bgCss(id, img) {
  switch (id) {
    case "plain": return "var(--bg)";
    case "mist": return "linear-gradient(165deg,var(--g1) 0%,var(--bg) 45%,var(--bg) 60%,var(--g2) 100%)";
    case "dawn": return "linear-gradient(200deg,var(--g3) 0%,var(--bg) 50%,var(--g1) 100%)";
    case "aurora": return "radial-gradient(42% 52% at 12% 18%,var(--g1) 0%,transparent 70%),radial-gradient(38% 46% at 88% 22%,var(--g2) 0%,transparent 72%),radial-gradient(46% 50% at 62% 96%,var(--g3) 0%,transparent 70%),var(--bg)";
    case "dunes": return "radial-gradient(120% 60% at 50% 115%,var(--g1) 0%,transparent 60%),radial-gradient(90% 50% at 0% 100%,var(--g2) 0%,transparent 55%),var(--bg)";
    case "dusk": return "radial-gradient(60% 60% at 100% 0%,var(--g2) 0%,transparent 65%),radial-gradient(55% 55% at 0% 30%,var(--g3) 0%,transparent 65%),linear-gradient(180deg,var(--bg),var(--bg))";
    case "image": return img ? `linear-gradient(color-mix(in srgb,var(--bg) 35%,transparent),color-mix(in srgb,var(--bg) 35%,transparent)),url("${img}") center/cover fixed` : "var(--bg)";
    default: return "var(--bg)";
  }
}

/* ------------------------------------------------------------------ мелочи */
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));
const BAD = new Set(["unknown", "unavailable", "", undefined, null]);
function fmt(v, d = 1) {
  if (v == null || !Number.isFinite(v)) return "—";
  return v.toLocaleString("ru", {minimumFractionDigits: d, maximumFractionDigits: d});
}
function ago(ms) {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return "только что";
  if (m < 60) return `${m} мин назад`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} ч назад` : `${Math.round(h / 24)} дн назад`;
}
const ICON = {
  menu: "M3 6h18M3 12h18M3 18h18", gear: "M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm7.4-2.6.1-.9-.1-.9 2-1.5-2-3.4-2.3.9a7 7 0 0 0-1.6-.9L15 3h-4l-.5 2.3c-.6.2-1.1.5-1.6.9L6.6 5.3l-2 3.4 2 1.5-.1.9.1.9-2 1.5 2 3.4 2.3-.9c.5.4 1 .7 1.6.9L11 21h4l.5-2.3c.6-.2 1.1-.5 1.6-.9l2.3.9 2-3.4-2-1.5Z",
  lock: "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z", unlock: "M7 11V8a5 5 0 0 1 9.6-2M5 11h14v10H5z",
  flame: "M12 3c1 3 4 4.5 4 8.5A4 4 0 0 1 8 11.5C8 9 9.5 8 10 6c1 1 1.4 2 1.5 3C13 7.5 12.6 5 12 3Z",
  drop: "M12 3s6 6.4 6 10.5A6 6 0 0 1 6 13.5C6 9.4 12 3 12 3Z", sun: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0-14v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  wind: "M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h7",
  home: "M3 11 12 4l9 7v9h-6v-6H9v6H3z", bolt: "M13 2 4 14h7l-1 8 9-12h-7z", thermo: "M14 14.8V5a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0Z",
  alert: "M12 3 2 20h20L12 3Zm0 6v5m0 3v.5", check: "M5 12.5 10 17 19 7", power: "M12 3v9M6.3 6.3a8 8 0 1 0 11.4 0",
  plus: "M12 5v14M5 12h14", minus: "M5 12h14", close: "M6 6l12 12M18 6 6 18", image: "M4 5h16v14H4zM4 15l5-5 4 4 3-3 4 4",
};
const UNITS = {kWh: "кВт·ч", Wh: "Вт·ч", kW: "кВт", W: "Вт", RUB: "₽", "m/s": "м/с", hPa: "гПа", "m³": "м³", L: "л", h: "ч", min: "мин", d: "дн"};
const ico = (n, cls = "") => `<svg class="i ${cls}" viewBox="0 0 24 24"><path d="${ICON[n]}"/></svg>`;

/* ------------------------------------------------------------------ данные */
let UI_CACHE = null, UI_PROMISE = null;
function loadUi(hass, force = false) {
  if (UI_CACHE && !force) return Promise.resolve(UI_CACHE);
  if (UI_PROMISE && !force) return UI_PROMISE;
  UI_PROMISE = hass.callWS({type: "boilernaya/ui"}).then(r => (UI_CACHE = r)).finally(() => { UI_PROMISE = null; });
  return UI_PROMISE;
}

/** Обёртка над hass + картой сущностей: ключи ESP «домен/имя» -> состояние. */
class Ctx {
  constructor(hass, cfg, used) { this.hass = hass; this.cfg = cfg; this.used = used; }
  eid(map, key) { return ((this.cfg.maps || {})[map] || {})[key] || null; }
  H(key) { return this.eid("H", key); }
  B(key) { return this.eid("B", key); }
  st(eid) { if (!eid) return null; this.used.add(eid); return this.hass.states[eid] || null; }
  num(eid) { const s = this.st(eid); if (!s || BAD.has(s.state)) return null; const v = parseFloat(s.state); return Number.isFinite(v) ? v : null; }
  on(eid) { const s = this.st(eid); return !!s && s.state === "on"; }
  txt(eid) { const s = this.st(eid); return s && !BAD.has(s.state) ? s.state : null; }
  unit(eid) { const s = this.st(eid); const u = (s && s.attributes.unit_of_measurement) || ""; return UNITS[u] ?? u; }
  zones() { return (this.cfg.zones || []).filter(z => !z.inactive); }
  zkey(z, dom, suffix) { return `${dom}/${z.code} ${z.base}${suffix ? ": " + suffix : ""}`; }
  zone(z) {
    const clim = this.H(this.zkey(z, "climate"));
    const c = this.st(clim);
    const air = this.H(this.zkey(z, "sensor", "температура воздуха"));
    const floor = this.H(this.zkey(z, "sensor", "температура пола"));
    const heatKey = Object.keys(this.cfg.maps.H || {}).find(k => k.startsWith(`binary_sensor/${z.code} ${z.base}: реально греет`));
    const powKey = Object.keys(this.cfg.maps.H || {}).find(k => k.startsWith(`sensor/${z.code} ${z.base}: мощность нагрева`));
    return {
      ...z, clim, c, air, floor,
      airV: this.num(air), floorV: this.num(floor),
      cur: c && c.attributes.current_temperature != null ? +c.attributes.current_temperature : null,
      set: c && c.attributes.temperature != null ? +c.attributes.temperature : null,
      mode: c ? c.state : "unavailable", action: c ? c.attributes.hvac_action : null,
      preset: c ? c.attributes.preset_mode : null, presets: (c && c.attributes.preset_modes) || [],
      min: c ? c.attributes.min_temp : 15, max: c ? c.attributes.max_temp : 32, step: (c && c.attributes.target_temp_step) || 0.1,
      heatEid: heatKey ? this.H(heatKey) : null, real: heatKey ? this.on(this.H(heatKey)) : false,
      powEid: powKey ? this.H(powKey) : null, pow: powKey ? this.num(this.H(powKey)) : null,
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
      const start = new Date(Date.now() - 24 * 3600e3).toISOString();
      const r = await hass.callWS({type: "history/history_during_period", start_time: start, entity_ids: ids,
        minimal_response: true, no_attributes: true, significant_changes_only: false});
      for (const id of ids) {
        this.data[id] = (r[id] || []).map(p => [((p.lu ?? p.lc) || 0) * 1000, p.s]);
      }
      this.t = Date.now();
      return true;
    } catch (e) { console.warn("Бойлерная: история", e); return false; } finally { this.busy = false; }
  }
  series(eid, hass) {
    const raw = this.data[eid] || [];
    const out = [];
    for (const [t, s] of raw) { const v = parseFloat(s); if (Number.isFinite(v)) out.push([t, v]); }
    const st = eid && hass.states[eid];
    if (st) { const v = parseFloat(st.state); if (Number.isFinite(v)) out.push([Date.now(), v]); }
    return out;
  }
  onSpans(eid, hass) {   // для бинарных: [начало, конец] интервалов «включено»
    const raw = [...(this.data[eid] || [])];
    const st = eid && hass.states[eid];
    if (st) raw.push([Date.now(), st.state]);
    const spans = []; let from = null;
    for (const [t, s] of raw) {
      if (s === "on" && from == null) from = t;
      else if (s !== "on" && from != null) { spans.push([from, t]); from = null; }
    }
    if (from != null) spans.push([from, Date.now()]);
    return spans;
  }
}

let GID = 0;
/** Мини-график: ступенчатая линия с мягкой заливкой. */
function spark(pts, {w = 160, h = 40, color = "var(--accent)", ref = null, spans = null, min = null, max = null, pad = 5} = {}) {
  const t1 = Date.now(), t0 = t1 - 24 * 3600e3;
  if (!pts || pts.length < 2) return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><path d="M0 ${h - 1}H${w}" stroke="var(--line)" stroke-width="1" fill="none"/></svg>`;
  let lo = min ?? Math.min(...pts.map(p => p[1])), hi = max ?? Math.max(...pts.map(p => p[1]));
  if (ref != null) { lo = Math.min(lo, ref); hi = Math.max(hi, ref); }
  if (hi - lo < 0.5) { const m = (hi + lo) / 2; lo = m - 0.25; hi = m + 0.25; }
  const X = t => ((Math.max(t, t0) - t0) / (t1 - t0)) * w, Y = v => h - pad - ((v - lo) / (hi - lo)) * (h - pad * 2);
  let d = "";
  pts.forEach(([t, v], i) => { const x = X(t).toFixed(1), y = Y(v).toFixed(1); d += i ? `H${x}V${y}` : `M${x} ${y}`; });
  d += `H${w}`;
  const id = `g${++GID}`;
  // интервалы нагрева - тонкой полосой внизу, чтобы частые включения не рябили
  const sp = (spans || []).map(([a, b]) => `<rect x="${X(a).toFixed(1)}" y="${h - 3}" width="${Math.max(1.2, X(b) - X(a)).toFixed(1)}" height="3" rx="1" fill="var(--heat)" opacity=".75"/>`).join("");
  const rl = ref != null ? `<path d="M0 ${Y(ref).toFixed(1)}H${w}" stroke="${color}" stroke-dasharray="3 3" stroke-width="1" opacity=".55" fill="none"/>` : "";
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".28"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
    ${sp}<path d="${d}V${h}H0Z" fill="url(#${id})"/><path d="${d}" stroke="${color}" stroke-width="1.6" fill="none" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>${rl}</svg>`;
}

/* ------------------------------------------------------------------ схема отопления */
function heatingScheme(ctx, {compact = false} = {}) {
  const H = k => ctx.H(k);
  const pumpFloor = ctx.on(H("binary_sensor/Насос: тёплый пол 1")), pumpBoiler = ctx.on(H("binary_sensor/Насос: бойлер 2"));
  const pumpRec = ctx.on(H("binary_sensor/Насос: рециркуляция ГВС 3")), prio = ctx.on(H("binary_sensor/Бойлер: приоритет активен 4"));
  const demand = ctx.on(H("binary_sensor/Котёл: запрос тепла 6"));
  const sup = ctx.num(H("sensor/Подача (общая)")), ret = ctx.num(H("sensor/Обратка (общая)"));
  const out = ctx.num(H("sensor/K1 Улица: температура")), sun = ctx.num(H("sensor/K2 Солнце: индекс"));
  const tank = ctx.num(H("sensor/Boiler Бойлер: температура"));
  const bc = ctx.st(H("climate/Boiler Бойлер"));
  const tankSet = bc && bc.attributes.temperature;
  const power = ctx.txt(H("select/Счётчик энергии: мощность котла"));
  const zones = ctx.zones().map(z => ctx.zone(z));
  const floorFlow = pumpFloor && !prio, dhwFlow = pumpBoiler || prio;
  const f = (on, cls) => `pipe ${cls} ${on ? "flow" : ""}`;
  const T = v => (v == null ? "—" : fmt(v, 1) + "°");
  const zrow = (z, x, y, wz) => {
    const st = z.mode === "off" ? "off" : z.real ? "on" : "idle";
    const pw = Math.max(0, Math.min(100, z.pow || 0));
    return `<g class="zrow ${st}" transform="translate(${x},${y})" data-nav="zones" data-zone="${z.n}">
      <rect class="zbox" width="${wz}" height="40" rx="12"/>
      <circle cx="18" cy="20" r="5" class="zdot"/>
      <text x="32" y="17" class="zname">${esc(z.name)}</text>
      <text x="32" y="31" class="zsub">${st === "off" ? "выключена" : st === "on" ? `греет · ${fmt(pw, 0)} %` : "ожидание"}${z.floorV != null && z.airV != null ? ` · пол ${fmt(z.floorV, 1)}°` : ""}</text>
      <text x="${wz - 12}" y="19" class="ztemp" text-anchor="end">${T(z.cur)}</text>
      <text x="${wz - 12}" y="32" class="zset" text-anchor="end">→ ${T(z.set)}</text>
      <rect x="32" y="36" width="${wz - 46}" height="2" rx="1" class="zbar"/><rect x="32" y="36" width="${((wz - 46) * pw / 100).toFixed(1)}" height="2" rx="1" class="zbarv"/>
    </g>`;
  };
  const pump = (x, y, on, label) => `<g class="pump ${on ? "on" : ""}" transform="translate(${x},${y})"><circle r="13"/><path d="M-6 -7 L8 0 L-6 7Z"/>${label ? `<text y="28" text-anchor="middle" class="lbl">${label}</text>` : ""}</g>`;
  const boiler = (x, y) => `<g class="boiler ${demand ? "on" : ""}" transform="translate(${x},${y})">
      <rect width="120" height="170" rx="18" class="unit"/>
      <path d="M60 52 l-12 22h11l-3 20 15-25h-11l4-17z" class="boltp"/>
      <text x="60" y="30" text-anchor="middle" class="uname">Котёл</text>
      <text x="60" y="122" text-anchor="middle" class="ustate">${demand ? "греет" : "ожидание"}</text>
      <text x="60" y="142" text-anchor="middle" class="usub">${esc(power || "")}</text></g>`;
  const tankG = (x, y) => `<g class="tank ${dhwFlow ? "on" : ""}" transform="translate(${x},${y})" data-nav="boiler">
      <rect width="100" height="120" rx="40" class="unit"/>
      <path d="M22 58 q14 -10 28 0 t28 0 M22 74 q14 -10 28 0 t28 0 M22 90 q14 -10 28 0 t28 0" class="coil"/>
      <text x="50" y="30" text-anchor="middle" class="uname">Бойлер</text>
      <text x="50" y="112" text-anchor="middle" class="utemp">${T(tank)}</text></g>`;
  const weather = (x, y) => `<g class="wx" transform="translate(${x},${y})"><text class="wxv">${T(out)}</text><text y="18" class="lbl">улица${sun != null && sun > 0.05 ? ` · солнце ${fmt(sun * 100, 0)} %` : ""}</text></g>`;
  const css = `<style>
    .sch text{font-family:inherit;fill:var(--ink)} .sch .lbl{font-size:11px;fill:var(--muted)}
    .sch .pipe{fill:none;stroke-width:5;stroke-linecap:round;stroke-linejoin:round;opacity:.9}
    .sch .sup{stroke:var(--heat)} .sch .ret{stroke:var(--cold)} .sch .dhw{stroke:color-mix(in srgb,var(--heat) 70%,var(--warn))}
    .sch .flow{stroke-dasharray:2 12;animation:bnflow 1.1s linear infinite} .sch .pipe:not(.flow){opacity:.35}
    @keyframes bnflow{to{stroke-dashoffset:-14}}
    .sch .unit{fill:var(--solid);stroke:var(--line);stroke-width:1.5} .sch .on .unit{stroke:color-mix(in srgb,var(--heat) 60%,var(--line))}
    .sch .uname{font-size:13px;font-weight:700} .sch .ustate{font-size:12px;fill:var(--muted)} .sch .on .ustate{fill:var(--heat);font-weight:700}
    .sch .usub{font-size:11px;fill:var(--muted)} .sch .utemp{font-size:15px;font-weight:800}
    .sch .boltp{fill:color-mix(in srgb,var(--muted) 40%,transparent)} .sch .boiler.on .boltp{fill:var(--heat)}
    .sch .coil{fill:none;stroke:color-mix(in srgb,var(--heat) 45%,transparent);stroke-width:3;stroke-linecap:round} .sch .tank.on .coil{stroke:var(--heat)}
    .sch .pump circle{fill:var(--solid);stroke:var(--line);stroke-width:1.5} .sch .pump path{fill:var(--muted)}
    .sch .pump.on path{fill:var(--accent)} .sch .pump.on circle{stroke:var(--accent)} .sch .pump.on{animation:none}
    .sch .valve{fill:var(--solid);stroke:var(--muted);stroke-width:1.5}
    .sch .zbox{fill:var(--solid);stroke:var(--line);stroke-width:1} .sch .zrow{cursor:pointer}
    .sch .zrow.on .zbox{stroke:color-mix(in srgb,var(--heat) 55%,var(--line));fill:color-mix(in srgb,var(--heat) 7%,var(--solid))}
    .sch .zdot{fill:var(--muted);opacity:.5} .sch .zrow.on .zdot{fill:var(--heat);opacity:1} .sch .zrow.off{opacity:.55}
    .sch .zname{font-size:13px;font-weight:700} .sch .zsub{font-size:10.5px;fill:var(--muted)} .sch .ztemp{font-size:15px;font-weight:800} .sch .zset{font-size:10.5px;fill:var(--muted)}
    .sch .zbar{fill:var(--line)} .sch .zbarv{fill:var(--heat)} .sch .tval{font-size:12px;font-weight:700} .sch .wxv{font-size:20px;font-weight:800}
    .sch .manif{fill:color-mix(in srgb,var(--muted) 18%,var(--solid));stroke:var(--line)}
  </style>`;
  const recirc = (x, y) => `<g transform="translate(${x},${y})"><path class="${f(pumpRec, "dhw")}" d="M0 0H90V44H0"/>${pump(90, 22, pumpRec, "")}<text x="110" y="18" class="lbl">ГВС в дом</text><text x="110" y="32" class="lbl">рециркуляция</text></g>`;
  const valve = (x, y) => `<g transform="translate(${x},${y})"><path d="M-18 -10 L0 0 L-18 10Z M18 -10 L0 0 L18 10Z M-10 -18 L0 0 L10 -18Z" class="valve"/></g>`;
  if (!compact) {
    const n = Math.max(zones.length, 1), gap = 52, zTop = 24, ys = 200, yr = 292;
    const zy = i => zTop + i * gap, MS = 610, MR = 636, ZX = 676, WZ = 304;
    const zc = i => zy(i) + 20;
    const sTop = Math.min(ys, zc(0) - 6), sBot = Math.max(ys, zc(n - 1) - 6);
    const rTop = zc(0) + 6, rBot = Math.max(yr, zc(n - 1) + 6);
    const Hh = Math.max(zy(n - 1) + 60, yr + 70, 360);
    const zpipes = zones.map((z, i) => {
      const on = z.mode !== "off" && floorFlow && z.real;
      return `<path class="${f(on, "sup")}" d="M${MS} ${zc(i) - 6}H${ZX}"/><path class="${f(on, "ret")}" d="M${ZX} ${zc(i) + 6}H${MR}"/>`;
    }).join("");
    return `<svg class="sch" viewBox="0 0 1000 ${Hh}" xmlns="http://www.w3.org/2000/svg">${css}
      ${weather(40, 52)}
      <path class="${f(demand || floorFlow || dhwFlow, "sup")}" d="M160 ${ys}H262"/>
      <path class="${f(dhwFlow, "dhw")}" d="M280 ${ys - 18}V140"/>
      <path class="${f(dhwFlow, "ret")}" d="M332 110H350V${yr}"/>
      <path class="${f(floorFlow, "sup")}" d="M298 ${ys}H${MS}"/>
      <path class="${f(floorFlow || dhwFlow, "ret")}" d="M${MR} ${rBot}V${yr}H160"/>
      ${zpipes}
      <rect x="${MS - 8}" y="${sTop - 12}" width="16" height="${sBot - sTop + 24}" rx="7" class="manif"/>
      <rect x="${MR - 8}" y="${rTop - 12}" width="16" height="${rBot - rTop + 24}" rx="7" class="manif"/>
      ${boiler(40, ys - 40)}
      ${valve(280, ys)}
      <text x="280" y="${ys + 30}" text-anchor="middle" class="lbl">${prio ? "приоритет ГВС" : "3-ходовой"}</text>
      ${tankG(232, 20)}
      ${recirc(332, 40)}
      ${pump(280, 160, pumpBoiler, "")}
      ${pump(440, ys, pumpFloor, "тёплый пол")}
      <text x="178" y="${ys - 22}" class="lbl">подача</text><text x="178" y="${ys - 8}" class="tval" fill="var(--heat)">${T(sup)}</text>
      <text x="178" y="${yr + 22}" class="tval">${T(ret)}</text><text x="178" y="${yr + 36}" class="lbl">обратка</text>
      ${zones.map((z, i) => zrow(z, ZX, zy(i), WZ)).join("")}
    </svg>`;
  }
  // компактная (телефон): котёл, клапан и бойлер сверху, зоны списком
  const n = Math.max(zones.length, 1), gap = 50, top = 236, W = 420;
  const zc = i => top + i * gap + 20, Hh = top + n * gap + 14;
  const zpipes = zones.map((z, i) => {
    const on = z.mode !== "off" && floorFlow && z.real;
    return `<path class="${f(on, "sup")}" d="M30 ${zc(i) - 6}H70"/><path class="${f(on, "ret")}" d="M70 ${zc(i) + 6}H48"/>`;
  }).join("");
  return `<svg class="sch" viewBox="0 0 ${W} ${Hh}" xmlns="http://www.w3.org/2000/svg">${css}
    <path class="${f(demand || floorFlow || dhwFlow, "sup")}" d="M110 62H170"/>
    <path class="${f(dhwFlow, "dhw")}" d="M206 62H262"/>
    <path class="${f(dhwFlow, "ret")}" d="M302 128V184H66V160"/>
    <path class="${f(floorFlow, "sup")}" d="M188 80V206H30V${zc(n - 1) - 6}"/>
    <path class="${f(floorFlow || dhwFlow, "ret")}" d="M48 ${zc(n - 1) + 6}V184"/>
    ${zpipes}
    <rect x="22" y="${zc(0) - 18}" width="16" height="${zc(n - 1) - zc(0) + 24}" rx="7" class="manif"/>
    <rect x="40" y="${zc(0) - 6}" width="16" height="${zc(n - 1) - zc(0) + 24}" rx="7" class="manif"/>
    <g transform="translate(14,22) scale(.72)">${boiler(0, 0)}</g>
    ${valve(188, 62)}
    <g transform="translate(252,14) scale(.84)">${tankG(0, 0)}</g>
    ${pump(232, 62, pumpBoiler, "")}
    ${pump(120, 206, pumpFloor, "")}
    <text x="122" y="52" class="tval" fill="var(--heat)">${T(sup)}</text><text x="250" y="200" class="tval">${T(ret)}</text>
    <g transform="translate(300,170)"></g>
    <text x="410" y="214" text-anchor="end" class="lbl">улица ${T(out)}</text>
    ${zones.map((z, i) => zrow(z, 70, top + i * gap, W - 80)).join("")}
  </svg>`;
}

/* ------------------------------------------------------------------ общие стили */
const STYLE = `
:host{display:block;min-height:100vh;color:var(--ink);font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;-webkit-font-smoothing:antialiased}
*{box-sizing:border-box}
.wrap{min-height:100vh;background:var(--bgimg);background-attachment:fixed;color:var(--ink)}
.i{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
.top{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:10px;padding:12px 20px;backdrop-filter:blur(14px) saturate(1.2);-webkit-backdrop-filter:blur(14px);background:color-mix(in srgb,var(--bg) 55%,transparent);border-bottom:1px solid var(--line)}
.top h1{font-size:19px;margin:0;font-weight:750;letter-spacing:-.01em}
.top .sp{flex:1}
.ib{width:38px;height:38px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--ink);display:grid;place-items:center;cursor:pointer}
.ib:hover{background:var(--chip)}
.chipsT{display:flex;gap:6px;flex-wrap:wrap}
.chip{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:var(--chip);font-size:12.5px;color:var(--muted);white-space:nowrap}
.chip b{color:var(--ink);font-weight:650}.chip .d{width:7px;height:7px;border-radius:50%;background:var(--muted)}
.chip.ok .d{background:var(--ok)}.chip.bad{background:color-mix(in srgb,var(--bad) 14%,transparent);color:var(--bad)}.chip.bad .d{background:var(--bad)}
.chip.heat .d{background:var(--heat)}
.tabs{display:flex;gap:4px;padding:10px 20px 0;overflow-x:auto;scrollbar-width:none;max-width:1320px;margin:0 auto}
.tabs::-webkit-scrollbar{display:none}
.tab{border:0;background:transparent;color:var(--muted);font:inherit;font-weight:650;padding:8px 14px;border-radius:12px;cursor:pointer;white-space:nowrap}
.tab.on{background:var(--card);color:var(--ink);box-shadow:0 1px 2px rgba(0,0,0,.05);border:1px solid var(--line)}
main{max-width:1320px;margin:0 auto;padding:14px 20px 60px}
.grid{display:grid;gap:14px}
.g-hero{grid-template-columns:repeat(auto-fill,minmax(190px,1fr))}
.g-z{grid-template-columns:repeat(auto-fill,minmax(250px,1fr))}
.g-2{grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))}
.g-3{grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr))}
.card{background:var(--card);border:1px solid var(--line);border-radius:20px;padding:16px;backdrop-filter:blur(var(--blur)) saturate(1.15);-webkit-backdrop-filter:blur(var(--blur)) saturate(1.15);box-shadow:0 1px 2px rgba(0,0,0,.03),0 8px 24px -16px rgba(0,0,0,.18)}
.card h3{margin:0 0 10px;font-size:14px;font-weight:700;display:flex;align-items:center;gap:8px}
.card h3 .muted{font-weight:500}
.sec{margin:22px 0 10px;font-size:13px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.06em}
.muted{color:var(--muted)}
.tile{display:flex;flex-direction:column;gap:2px;padding:14px 14px 10px;cursor:default;position:relative;overflow:hidden}
.tile .lbl{display:flex;align-items:center;gap:7px;color:var(--muted);font-size:12.5px;font-weight:600}
.tile .lbl .i{width:16px;height:16px}
.tile .val{font-size:24px;font-weight:780;letter-spacing:-.02em;line-height:1.15}
.tile .val small{font-size:13px;font-weight:600;color:var(--muted);margin-left:2px}
.tile .sub{font-size:12px;color:var(--muted);min-height:16px}
.tile .spark{width:100%;height:38px;display:block;margin-top:6px}
.tile.hot .val{color:var(--heat)}.tile.cold .val{color:var(--cold)}.tile.alarm{border-color:color-mix(in srgb,var(--bad) 45%,var(--line))}
.zc{padding:14px;display:flex;flex-direction:column;gap:8px}
.zc.on{border-color:color-mix(in srgb,var(--heat) 45%,var(--line))}
.zc.off{opacity:.62}
.zt{display:flex;align-items:center;gap:8px}.zt b{font-size:15px}.zt .sp{flex:1}
.badge{font-size:11.5px;font-weight:700;padding:3px 9px;border-radius:999px;background:var(--chip);color:var(--muted)}
.badge.on{background:color-mix(in srgb,var(--heat) 16%,transparent);color:var(--heat)}
.badge.bad{background:color-mix(in srgb,var(--bad) 15%,transparent);color:var(--bad)}
.badge.ok{background:color-mix(in srgb,var(--ok) 15%,transparent);color:var(--ok)}
.zm{display:flex;align-items:flex-end;gap:10px}
.zm .now{font-size:34px;font-weight:800;letter-spacing:-.03em;line-height:1}
.zm .now small{font-size:16px;color:var(--muted);font-weight:600}
.zm .sp{flex:1}
.stepper{display:flex;align-items:center;gap:4px;background:var(--chip);border-radius:14px;padding:3px}
.stepper button{width:32px;height:32px;border:0;border-radius:11px;background:var(--solid);color:var(--ink);cursor:pointer;display:grid;place-items:center}
.stepper button:active{transform:scale(.94)}
.stepper button .i{width:16px;height:16px}
.stepper .sv{min-width:52px;text-align:center;font-weight:750;font-size:15px}
.stepper .sv.pend{color:var(--accent)}
.zc .spark{width:100%;height:42px;display:block}
.zfoot{display:flex;gap:10px;font-size:12px;color:var(--muted);flex-wrap:wrap}
.bar{height:4px;border-radius:9px;background:var(--line);overflow:hidden}.bar i{display:block;height:100%;background:var(--heat);border-radius:9px}
.banner{display:flex;gap:12px;align-items:flex-start;padding:12px 16px;border-radius:16px;background:color-mix(in srgb,var(--bad) 12%,var(--card));border:1px solid color-mix(in srgb,var(--bad) 35%,transparent);color:var(--ink);margin-bottom:14px}
.banner .i{color:var(--bad)}
.sch{width:100%;height:auto;display:block}
.schcard{padding:10px}
.rows .r{display:flex;align-items:center;gap:12px;padding:10px 2px;border-bottom:1px solid var(--line)}
.rows .r:last-child{border-bottom:0}.rows .r .k{flex:1;min-width:0}.rows .r .k small{display:block;color:var(--muted);font-size:12px}
.rows .r .v{font-weight:650;text-align:right}
select,input[type=time],input[type=number]{font:inherit;color:var(--ink);background:var(--solid);border:1px solid var(--line);border-radius:10px;padding:6px 9px}
.tg{position:relative;width:44px;height:26px;flex:none;display:inline-block}.tg input{opacity:0;width:0;height:0}
.tg i{position:absolute;inset:0;background:color-mix(in srgb,var(--muted) 35%,transparent);border-radius:999px;transition:.2s;cursor:pointer}
.tg i:before{content:"";position:absolute;width:20px;height:20px;left:3px;top:3px;background:#fff;border-radius:50%;transition:.2s;box-shadow:0 1px 2px rgba(0,0,0,.2)}
.tg input:checked+i{background:var(--accent)}.tg input:checked+i:before{transform:translateX(18px)}
.tg input:disabled+i{opacity:.5;cursor:default}
.btn{font:inherit;font-weight:650;border:1px solid var(--line);background:var(--solid);color:var(--ink);border-radius:12px;padding:7px 14px;cursor:pointer}
.btn.pri{background:var(--accent);color:#fff;border-color:transparent}
.btn:disabled{opacity:.5;cursor:default}
.pills{display:flex;gap:6px;flex-wrap:wrap}
.pill{font:inherit;font-size:12.5px;font-weight:650;border:1px solid var(--line);background:var(--solid);color:var(--ink);border-radius:999px;padding:5px 12px;cursor:pointer}
.pill.on{background:var(--accent);border-color:transparent;color:#fff}
.dial{display:flex;flex-direction:column;align-items:center;gap:6px}
.dial svg{width:200px;height:170px}
.dial .dv{font-size:40px;font-weight:800;letter-spacing:-.03em}
.big .spark{height:110px}
.lockbar{display:flex;align-items:center;gap:12px;padding:12px 16px;margin-bottom:14px}
.lockbar .sp{flex:1}
.ov{position:fixed;inset:0;z-index:20;background:rgba(0,0,0,.25);display:flex;justify-content:flex-end}
.drawer{width:min(420px,100%);height:100%;overflow:auto;background:var(--solid);border-left:1px solid var(--line);padding:18px 18px 40px;box-shadow:-10px 0 40px rgba(0,0,0,.12)}
.drawer h2{margin:0 0 4px;font-size:18px;display:flex;align-items:center}.drawer h2 .sp{flex:1}
.opt{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin:8px 0 18px}
.sw{border:2px solid var(--line);border-radius:16px;overflow:hidden;cursor:pointer;background:var(--solid)}
.sw.on{border-color:var(--accent)}
.sw .pv{height:70px;position:relative}
.sw .pv i{position:absolute;left:10px;right:10px;bottom:10px;height:22px;border-radius:8px;background:var(--card);border:1px solid var(--line)}
.sw span{display:block;padding:7px 10px;font-size:12.5px;font-weight:650}
.empty{padding:40px;text-align:center;color:var(--muted)}
@media (max-width:700px){
  .top{padding:10px 12px}.tabs{padding:8px 12px 0}main{padding:12px 12px 60px}
  .g-hero{grid-template-columns:repeat(2,1fr)}.tile .val{font-size:21px}.top .chipsT{display:none}
  .card{border-radius:18px}
}`;

/* ------------------------------------------------------------------ панель */
const HEAT_PAGES = [["overview", "Обзор"], ["scheme", "Схема"], ["zones", "Зоны"], ["climate", "Климат"],
  ["boiler", "Бойлер"], ["energy", "Энергия"], ["diag", "Диагностика"], ["settings", "Настройки"]];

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
    "B:notify_alerts", "B:notify_load", "B:load_threshold", "B:alice_voice", "B:alice_from", "B:alice_to"]],
  ["ПИД зон", ["number/ПИД зон: Kp", "number/ПИД зон: Ki", "number/ПИД зон: Kd", "number/ПИД зон: мин. скважность"]],
  ["Энергия", ["number/Счётчик энергии: цена за кВт·ч", "button/Счётчик энергии: сбросить"]],
];
const FAULTS = [["binary_sensor/Связь: RP2040 8", "Связь с RP2040"], ["binary_sensor/Связь: плата гальваноразвязки 7", "Связь с платой гальваноразвязки"],
  ["binary_sensor/Бойлер: датчик неисправен 9", "Датчик бойлера"], ["binary_sensor/Датчики подача-обратка 10", "Датчики подачи/обратки"],
  ["binary_sensor/Насос пола: неисправность 11", "Насос тёплого пола"], ["binary_sensor/Насос бойлера: неисправность 12", "Насос бойлера"]];

class BoilernayaPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({mode: "open"});
    this._page = (location.hash || "").replace("#", "") || "overview";
    this._used = new Set(); this._sig = ""; this._hist = new History(); this._pend = {}; this._timers = {};
    this._unlocked = 0; this._drawer = false; this._zoneSel = null;
    this.shadowRoot.addEventListener("click", e => this._click(e));
    this.shadowRoot.addEventListener("change", e => this._change(e));
  }
  set panel(p) { this._panel = p; }
  get kind() { return (this._panel && this._panel.config && this._panel.config.kind) || "heating"; }
  set narrow(v) { if (this._narrow !== v) { this._narrow = v; this._sig = ""; this._queue(); } }
  set hass(h) {
    this._hass = h;
    if (!this._cfg && !this._loading) this._load();
    this._queue();
  }
  connectedCallback() {
    this._ro = new ResizeObserver(() => { const c = (this.clientWidth || 1000) < 700; if (c !== this._compact) { this._compact = c; this._sig = ""; this._queue(); } });
    this._ro.observe(this);
    this._iv = setInterval(() => this._refreshHist(), 60000);
    this._uiUnsub = null;
  }
  disconnectedCallback() { this._ro && this._ro.disconnect(); clearInterval(this._iv); }
  async _load() {
    this._loading = true;
    try {
      this._cfg = await loadUi(this._hass, true);
      this._err = null;
      if (!this._evt) {
        this._evt = true;
        this._hass.connection.subscribeEvents(() => loadUi(this._hass, true).then(c => { this._cfg = c; this._sig = ""; this._queue(); }), "boilernaya_ui_updated").catch(() => {});
      }
    } catch (e) { this._err = e.message || String(e); }
    this._loading = false; this._sig = ""; this._queue();
  }
  async _refreshHist(force) { if (this._hass && await this._hist.refresh(this._hass, force)) { this._sig = ""; this._queue(); } }
  _queue() {
    if (this._raf) return;
    this._raf = setTimeout(() => { this._raf = null; this._maybeRender(); }, 250);
  }
  _maybeRender() {
    if (!this._hass) return;
    const s = this._hass.states;
    const sigOf = () => {
      let g = this._page + "|" + (this._drawer ? 1 : 0) + "|" + this._unlocked + "|" + this._compact;
      for (const e of this._used) { const x = s[e]; g += x ? x.state + "|" + (x.attributes.temperature ?? "") + (x.attributes.current_temperature ?? "") + (x.attributes.hvac_action ?? "") + (x.attributes.preset_mode ?? "") : "-"; }
      return g;
    };
    if (this._rendered && sigOf() === this._sig) return;
    if (this._editing && Date.now() - this._editing < 4000) { this._queue(); return; }
    this._render();
    this._sig = sigOf();
  }
  _themeVars() {
    const ui = (this._cfg && this._cfg.ui) || {};
    let t = ui.theme || "auto";
    if (t === "auto") t = this._hass.themes && this._hass.themes.darkMode ? "graphite" : "warm";
    const th = THEMES[t] || THEMES.warm;
    const v = Object.entries(th.v).map(([k, x]) => `--${k}:${x}`).join(";");
    return `${v};--blur:${ui.blur ?? 18}px;--bgimg:${bgCss(ui.bg || "mist", ui.bg_image)}`;
  }
  _render() {
    this._used = new Set();
    const h = this._hass;
    if (this._err) { this.shadowRoot.innerHTML = `<style>${STYLE}</style><div class="wrap" style="${THEMES.warm ? Object.entries(THEMES.warm.v).map(([k, x]) => `--${k}:${x}`).join(";") : ""}"><div class="empty">Бойлерная: ${esc(this._err)}.<br>Проверьте, что компонент «Бойлерная» настроен.</div></div>`; return; }
    if (!this._cfg) { this.shadowRoot.innerHTML = `<style>${STYLE}</style><div class="empty">Загрузка…</div>`; return; }
    const ctx = new Ctx(h, this._cfg, this._used);
    this._ctx = ctx;
    const pages = HEAT_PAGES;
    if (!pages.some(p => p[0] === this._page)) this._page = "overview";
    const body = this[`_p_${this._page}`] ? this[`_p_${this._page}`](ctx) : "";
    const chips = this._chips(ctx);
    const scrollY = this.shadowRoot.querySelector("main") ? window.scrollY : 0;
    this.shadowRoot.innerHTML = `<style>${STYLE}</style>
      <div class="wrap" style="${this._themeVars()}">
        <div class="top">
          ${this._narrow ? `<button class="ib" data-act="menu" title="Меню">${ico("menu")}</button>` : ""}
          <h1>${this.kind === "water" ? "Водоочистка" : "Отопление"}</h1>
          <div class="chipsT">${chips}</div><div class="sp"></div>
          <button class="ib" data-act="drawer" title="Оформление">${ico("gear")}</button>
        </div>
        <div class="tabs">${pages.map(([id, t]) => `<button class="tab ${id === this._page ? "on" : ""}" data-page="${id}">${t}</button>`).join("")}</div>
        <main>${body}</main>
        ${this._drawer ? this._drawerHtml() : ""}
      </div>`;
    this._rendered = true;
    if (scrollY) window.scrollTo(0, scrollY);
    this._refreshHist();
  }

  /* --- шапка */
  _chips(ctx) {
    const H = k => ctx.H(k);
    const link = ctx.st(H("binary_sensor/Связь: RP2040 8"));
    const linkBad = link && link.state === "on";      // «Связь: RP2040» - неисправность связи
    const demand = ctx.on(H("binary_sensor/Котёл: запрос тепла 6"));
    const out = ctx.num(H("sensor/K1 Улица: температура"));
    const alarms = this._alarms(ctx);
    return `<span class="chip ${linkBad ? "bad" : "ok"}"><i class="d"></i>${linkBad ? "нет связи с RP2040" : "на связи"}</span>
      <span class="chip ${demand ? "heat" : ""}"><i class="d"></i>котёл ${demand ? "<b>греет</b>" : "ожидает"}</span>
      ${out != null ? `<span class="chip">улица <b>${fmt(out, 1)}°</b></span>` : ""}
      ${alarms.length ? `<span class="chip bad"><i class="d"></i>${alarms.length} ${alarms.length === 1 ? "проблема" : "проблемы"}</span>` : ""}`;
  }
  _alarms(ctx) {
    const out = [];
    for (const [k, t] of FAULTS) if (ctx.on(ctx.H(k))) out.push(t);
    if (ctx.on(ctx.H("binary_sensor/Тревога 1: нет горячей воды"))) out.push("Нет горячей воды");
    if (ctx.on(ctx.H("binary_sensor/Тревога 2: дом не прогревается"))) out.push("Дом не прогревается");
    for (const z of ctx.zones()) if (ctx.on(ctx.H(`binary_sensor/Зона ${z.n}: неисправность ${12 + z.n}`))) out.push(`${z.name}: неисправность`);
    return out;
  }

  /* --- плитки */
  _tile(ctx, {eid, label, icon, unit, d = 1, color, cls = "", sub = "", ref = null, val = null, spans = null, nav = null}) {
    if (eid) this._hist.need(eid);
    const v = val != null ? val : ctx.num(eid);
    const u = unit ?? (eid ? ctx.unit(eid) : "");
    const pts = eid ? this._hist.series(eid, this._hass) : null;
    return `<div class="card tile ${cls}" ${nav ? `data-nav="${nav}" style="cursor:pointer"` : ""}>
      <div class="lbl">${icon ? ico(icon) : ""}${esc(label)}</div>
      <div class="val">${typeof v === "string" ? esc(v) : fmt(v, d)}<small>${esc(u)}</small></div>
      <div class="sub">${sub}</div>
      ${eid ? spark(pts, {color: color || "var(--accent)", ref, spans}) : ""}
    </div>`;
  }
  _zoneCard(ctx, z, big = false) {
    const t = z.airV != null ? z.air : z.floor;
    this._hist.need(t); if (z.heatEid) this._hist.need(z.heatEid);
    const pend = this._pend[z.clim];
    const setv = pend != null ? pend : z.set;
    const off = z.mode === "off";
    const state = off ? "off" : z.real ? "on" : "idle";
    const diff = z.cur != null && z.set != null ? z.cur - z.set : null;
    const sparkH = big ? 110 : 42;
    return `<div class="card zc ${state} ${big ? "big" : ""}">
      <div class="zt"><b>${esc(z.name)}</b><span class="sp"></span>
        ${z.fault ? `<span class="badge bad">неисправность</span>` : ""}
        <span class="badge ${state === "on" ? "on" : ""}">${off ? "выключена" : z.real ? "греет" : "ожидание"}</span></div>
      <div class="zm"><div class="now">${fmt(z.cur, 1)}<small>°</small></div>
        <div class="muted" style="padding-bottom:4px">${diff == null || off ? "" : Math.abs(diff) < 0.15 ? "в норме" : diff > 0 ? `+${fmt(diff, 1)}°` : `${fmt(diff, 1)}°`}</div>
        <span class="sp"></span>
        ${off ? `<button class="btn" data-act="hvac" data-eid="${z.clim}" data-mode="heat">Включить</button>` :
          `<div class="stepper"><button data-act="step" data-eid="${z.clim}" data-d="-1">${ico("minus")}</button><div class="sv ${pend != null ? "pend" : ""}">${fmt(setv, 1)}°</div><button data-act="step" data-eid="${z.clim}" data-d="1">${ico("plus")}</button></div>`}
      </div>
      ${spark(this._hist.series(t, this._hass), {h: sparkH, color: "var(--heat)", ref: z.set, spans: z.heatEid ? this._hist.onSpans(z.heatEid, this._hass) : null})}
      <div class="bar"><i style="width:${Math.max(0, Math.min(100, z.pow || 0))}%"></i></div>
      <div class="zfoot">${z.airV != null ? `<span>воздух ${fmt(z.airV, 1)}°</span>` : ""}${z.floorV != null ? `<span>пол ${fmt(z.floorV, 1)}°</span>` : ""}
        <span>мощность ${fmt(z.pow, 0)} %</span>${z.preset ? `<span>по: ${esc(z.preset.toLowerCase())}</span>` : ""}</div>
      ${big ? `<div class="zt" style="margin-top:4px"><div class="pills">${z.presets.map(p => `<button class="pill ${p === z.preset ? "on" : ""}" data-act="preset" data-eid="${z.clim}" data-v="${esc(p)}">${esc(p)}</button>`).join("")}</div><span class="sp"></span>
        <label class="tg" title="Вкл/выкл"><input type="checkbox" data-act="hvacT" data-eid="${z.clim}" ${off ? "" : "checked"}><i></i></label></div>` : ""}
    </div>`;
  }

  /* --- страницы */
  _p_overview(ctx) {
    const H = k => ctx.H(k), B = k => ctx.B(k);
    const al = this._alarms(ctx);
    const out = H("sensor/K1 Улица: температура"), avg = H("sensor/K8 Дом: средняя температура");
    const tank = H("sensor/Boiler Бойлер: температура"), loss = H("sensor/K4 Дом: теряет сейчас");
    const demand = H("binary_sensor/Котёл: запрос тепла 6");
    if (demand) this._hist.need(demand);
    const bc = ctx.st(H("climate/Boiler Бойлер"));
    const charging = ctx.on(H("binary_sensor/Бойлер: идёт зарядка 5"));
    const zones = ctx.zones().map(z => ctx.zone(z));
    const ahead = ctx.num(B("wx_outdoor_ahead"));
    return `${al.length ? `<div class="banner">${ico("alert")}<div><b>Требует внимания</b><div class="muted">${al.map(esc).join(" · ")}</div></div></div>` : ""}
      <div class="grid g-hero">
        ${this._tile(ctx, {eid: out, label: "Улица", icon: "thermo", color: "var(--cold)", cls: "cold", sub: ahead != null ? `по прогнозу ${fmt(ahead, 1)}°` : "", nav: "climate"})}
        ${this._tile(ctx, {eid: avg, label: "Дом в среднем", icon: "home", color: "var(--heat)"})}
        ${this._tile(ctx, {eid: tank, label: "Горячая вода", icon: "drop", color: "var(--heat)", ref: bc && bc.attributes.temperature, sub: charging ? "греется" : bc ? `уставка ${fmt(+bc.attributes.temperature, 0)}°` : "", nav: "boiler"})}
        ${this._tile(ctx, {eid: loss, label: "Дом теряет", icon: "flame", color: "var(--heat)", spans: demand ? this._hist.onSpans(demand, this._hass) : null, sub: ctx.on(demand) ? "котёл греет" : "котёл ожидает"})}
        ${this._tile(ctx, {eid: B("kwh_day"), label: "Сегодня", icon: "bolt", d: 1, sub: ctx.num(B("rub_day")) != null ? `${fmt(ctx.num(B("rub_day")), 0)} ₽` : "", nav: "energy"})}
        ${this._tile(ctx, {eid: B("kwh_month"), label: "За месяц", icon: "bolt", d: 0, sub: ctx.num(B("rub_month")) != null ? `${fmt(ctx.num(B("rub_month")), 0)} ₽` : "", nav: "energy"})}
      </div>
      <div class="sec">Комнаты</div>
      <div class="grid g-z">${zones.map(z => this._zoneCard(ctx, z)).join("")}</div>
      <div class="sec">Схема</div>
      <div class="card schcard" data-nav="scheme" style="cursor:pointer">${heatingScheme(ctx, {compact: this._compact})}</div>`;
  }
  _p_scheme(ctx) {
    const H = k => ctx.H(k);
    const rec = ctx.txt(H("select/Рециркуляция: режим"));
    return `<div class="card schcard">${heatingScheme(ctx, {compact: this._compact})}</div>
      <div class="grid g-3" style="margin-top:14px">
        ${this._tile(ctx, {eid: H("sensor/Подача (общая)"), label: "Подача", icon: "thermo", color: "var(--heat)", cls: "hot"})}
        ${this._tile(ctx, {eid: H("sensor/Обратка (общая)"), label: "Обратка", icon: "thermo", color: "var(--cold)", cls: "cold"})}
        ${this._tile(ctx, {eid: H("sensor/K4 Дом: теряет сейчас"), label: "Дом теряет сейчас", icon: "flame", color: "var(--heat)"})}
        ${this._tile(ctx, {label: "Рециркуляция ГВС", icon: "drop", val: rec || "—", unit: "", sub: ctx.on(H("binary_sensor/Насос: рециркуляция ГВС 3")) ? "насос работает" : "насос стоит"})}
      </div>`;
  }
  _p_zones(ctx) {
    const zones = ctx.zones().map(z => ctx.zone(z));
    return `<div class="grid g-2">${zones.map(z => this._zoneCard(ctx, z, true)).join("")}</div>`;
  }
  _p_climate(ctx) {
    const H = k => ctx.H(k), B = k => ctx.B(k);
    const zones = ctx.zones();
    const ff = zones.map(z => {
      const tp = ctx.num(H(ctx.zkey(z, "sensor", "прогноз температуры [Tpred]")));
      const f = ctx.num(H(ctx.zkey(z, "sensor", "подпитка по погоде [FF]")));
      const sun = ctx.num(H(ctx.zkey(z, "sensor", "ожидаемый рост от солнца [SUN]")));
      const dt = ctx.num(H(ctx.zkey(z, "sensor", "скорость изменения [dT]")));
      return `<div class="r"><div class="k"><b>${esc(z.name)}</b><small>через ${this._cfg.forecast_hours || 3} ч: ${fmt(tp, 1)}° · скорость ${fmt(dt, 2)}°/ч</small></div><div class="v">${f != null ? `${fmt(f, 0)} %` : "—"}<small class="muted" style="display:block;font-weight:500">солнце +${fmt(sun, 1)}°</small></div></div>`;
    }).join("");
    const learn = ctx.num(H("sensor/K9 Климат: обучение"));
    return `<div class="sec" style="margin-top:4px">Погода и солнце</div>
      <div class="grid g-hero">
        ${this._tile(ctx, {eid: H("sensor/K1 Улица: температура"), label: "Улица", icon: "thermo", color: "var(--cold)", cls: "cold"})}
        ${this._tile(ctx, {eid: B("wx_outdoor_ahead"), label: `Через ${this._cfg.forecast_hours || 3} ч по прогнозу`, icon: "thermo", color: "var(--cold)"})}
        ${this._tile(ctx, {eid: B("wx_delta"), label: "Изменение за 2–5 ч", icon: "thermo", color: "var(--accent)"})}
        ${this._tile(ctx, {eid: B("wx_wind_now"), label: "Ветер", icon: "wind", color: "var(--accent)", sub: ctx.num(B("wx_wind_ahead")) != null ? `через 2–5 ч ${fmt(ctx.num(B("wx_wind_ahead")), 1)} м/с` : ""})}
        ${this._tile(ctx, {eid: B("wx_solar"), label: "Солнце", icon: "sun", color: "var(--warn)", d: 0, sub: ctx.num(B("wx_cloud")) != null ? `облачность ${fmt(ctx.num(B("wx_cloud")), 0)} %` : ""})}
        ${this._tile(ctx, {eid: B("wx_humidity"), label: "Влажность", icon: "drop", color: "var(--cold)", d: 0})}
      </div>
      <div class="sec">Дом</div>
      <div class="grid g-hero">
        ${this._tile(ctx, {eid: H("sensor/K4 Дом: теряет сейчас"), label: "Теряет сейчас", icon: "flame", color: "var(--heat)"})}
        ${this._tile(ctx, {eid: H("sensor/K6 Дом: потери за 24 ч (средние)"), label: "Потери, среднее за сутки", icon: "flame", color: "var(--heat)"})}
        ${this._tile(ctx, {eid: H("sensor/K7 Дом: тепла на отопление за 24 ч"), label: "Тепло за сутки", icon: "bolt", color: "var(--accent)"})}
        ${this._tile(ctx, {eid: H("sensor/K5 Дом: коэффициент потерь"), label: "Коэффициент потерь", icon: "home", color: "var(--accent)", d: 0})}
        ${this._tile(ctx, {eid: H("sensor/Упреждение 2: сдвиг температуры, °C"), label: "Упреждение", icon: "thermo", color: "var(--accent)", d: 2})}
        ${this._tile(ctx, {eid: H("sensor/Прогноз 7: доверие, %"), label: "Доверие к прогнозу", icon: "check", color: "var(--ok)", d: 0})}
      </div>
      <div class="grid g-2" style="margin-top:14px">
        <div class="card"><h3>Прогноз по комнатам <span class="muted">· подпитка по погоде</span></h3><div class="rows">${ff}</div></div>
        <div class="card"><h3>Обучение климата</h3>
          <div class="zm"><div class="now">${fmt(learn, 0)}<small>%</small></div></div>
          <div class="bar" style="margin:10px 0"><i style="width:${Math.max(0, Math.min(100, learn || 0))}%;background:var(--accent)"></i></div>
          <div class="muted">Доля часов суток, по которым контроллер набрал замеры остывания и прогрева от солнца. Растёт, когда пол не греет дольше 40 минут — зимой медленно.</div>
          <div class="rows" style="margin-top:8px">
            <div class="r"><div class="k">Источник солнца</div><div class="v">${esc(ctx.txt(H("text_sensor/K17 Солнце: источник данных")) || "—")}</div></div>
            <div class="r"><div class="k">Улица</div><div class="v">${esc(ctx.txt(H("text_sensor/K16 Улица: источник температуры")) || "—")}</div></div>
            <div class="r"><div class="k">Оценка потерь</div><div class="v">${esc(ctx.txt(H("text_sensor/K18 Дом: статус оценки потерь")) || "—")}</div></div>
          </div></div>
      </div>`;
  }
  _p_boiler(ctx) {
    const H = k => ctx.H(k);
    const ce = H("climate/Boiler Бойлер"), c = ctx.st(ce);
    const cur = c ? +c.attributes.current_temperature : null, set = this._pend[ce] ?? (c ? +c.attributes.temperature : null);
    const min = c ? c.attributes.min_temp : 35, max = c ? c.attributes.max_temp : 70;
    const off = c && c.state === "off";
    const tank = H("sensor/Boiler Бойлер: температура"), chg = H("binary_sensor/Бойлер: идёт зарядка 5");
    if (chg) this._hist.need(chg);
    return `<div class="grid g-2">
      <div class="card"><h3>${ico("drop")} Бойлер ГВС</h3>${this._dial(cur, set, min, max, ce, c && c.attributes.target_temp_step || 0.5, off)}
        <div class="pills" style="justify-content:center;margin-top:10px">${((c && c.attributes.preset_modes) || []).map(p => `<button class="pill ${c.attributes.preset_mode === p ? "on" : ""}" data-act="preset" data-eid="${ce}" data-v="${esc(p)}">${esc(p)}</button>`).join("")}</div></div>
      <div class="grid" style="align-content:start">
        ${this._tile(ctx, {eid: tank, label: "Температура воды", icon: "thermo", color: "var(--heat)", ref: set, spans: chg ? this._hist.onSpans(chg, this._hass) : null, sub: ctx.on(chg) ? "идёт зарядка" : ""})}
        <div class="card"><div class="rows">
          ${this._row(ctx, "binary_sensor/Насос: бойлер 2", "Насос бойлера")}
          ${this._row(ctx, "binary_sensor/Насос: рециркуляция ГВС 3", "Насос рециркуляции")}
          ${this._row(ctx, "binary_sensor/Тревога 1: нет горячей воды", "Тревога «нет горячей воды»", true)}
          ${this._row(ctx, "sensor/K20 Бойлер: доля времени ГВС за час", "Доля времени ГВС за час")}
          ${this._row(ctx, "sensor/K21 Бойлер: сколько раз уступил отоплению", "Уступил отоплению")}
          ${this._row(ctx, "text_sensor/K22 Бойлер: ограничитель ГВС", "Ограничитель ГВС")}
          ${this._row(ctx, "sensor/K28 Стерилизация: дней с последней", "Дней со стерилизации")}
          ${this._row(ctx, "text_sensor/K29 Стерилизация: статус", "Стерилизация")}
        </div></div>
      </div></div>`;
  }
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
        ${this._tile(ctx, {label: "Прогноз на месяц", icon: "bolt", val: fc != null ? Math.round(fc) : null, d: 0, unit: " ₽", sub: fck != null ? `≈ ${fmt(fck, 0)} кВт·ч` : "мало данных"})}
        ${this._tile(ctx, {eid: B("boiler_load_24h"), label: "Загрузка котла за сутки", icon: "flame", color: "var(--heat)", d: 0})}
        ${this._tile(ctx, {eid: B("energy_heat"), label: "Отопление, всего", icon: "flame", color: "var(--heat)", d: 0, sub: ctx.num(B("cost_heat_total")) != null ? `${fmt(ctx.num(B("cost_heat_total")), 0)} ₽` : ""})}
        ${this._tile(ctx, {eid: B("energy_dhw"), label: "Горячая вода, всего", icon: "drop", color: "var(--cold)", d: 0, sub: ctx.num(B("cost_dhw_total")) != null ? `${fmt(ctx.num(B("cost_dhw_total")), 0)} ₽` : ""})}
      </div>
      ${ls ? `<div class="card" style="margin-top:14px"><h3>${ico("bolt")} Мощность котла</h3><div class="pills">${(ls.attributes.options || []).map(o => `<button class="pill ${o === ls.state ? "on" : ""}" data-act="select" data-eid="${lvl}" data-v="${esc(o)}">${esc(o)}</button>`).join("")}</div>
        <div class="muted" style="margin-top:8px">Укажите ступень, на которую включены автоматы котла, — по ней считается энергия.</div></div>` : ""}`;
  }
  _p_diag(ctx) {
    const H = k => ctx.H(k);
    const rows = FAULTS.map(([k, t]) => { const bad = ctx.on(H(k)); return `<div class="r"><div class="k">${esc(t)}</div><span class="badge ${bad ? "bad" : "ok"}">${bad ? "проблема" : "в порядке"}</span></div>`; }).join("");
    const zrows = ctx.zones().map(z => { const bad = ctx.on(H(`binary_sensor/Зона ${z.n}: неисправность ${12 + z.n}`)); return `<div class="r"><div class="k">${esc(z.name)}</div><span class="badge ${bad ? "bad" : "ok"}">${bad ? "неисправность" : "в порядке"}</span></div>`; }).join("");
    return `<div class="grid g-2">
      <div class="card"><h3>${ico("alert")} Неисправности</h3><div class="rows">${rows}
        ${this._row(ctx, "binary_sensor/Тревога 1: нет горячей воды", "Нет горячей воды", true)}
        ${this._row(ctx, "binary_sensor/Тревога 2: дом не прогревается", "Дом не прогревается", true)}</div></div>
      <div class="card"><h3>${ico("home")} Зоны</h3><div class="rows">${zrows}</div></div>
      <div class="card"><h3>${ico("bolt")} Контроллер</h3><div class="rows">
        ${this._row(ctx, "text_sensor/RP прошивка: версия", "Прошивка RP2040")}
        ${this._row(ctx, "sensor/ESP: уровень сигнала Wi-Fi", "Wi-Fi ESP")}
        ${this._row(ctx, "sensor/ESP: аптайм", "Аптайм ESP")}
        ${this._row(ctx, "sensor/Аптайм контроллера", "Аптайм RP2040")}
        ${this._row(ctx, "binary_sensor/Настройки: эхо от RP2040 получено 34", "Настройки дошли до RP2040")}
      </div></div>
      <div class="grid" style="align-content:start">
        ${this._tile(ctx, {eid: H("sensor/Подача (общая)"), label: "Подача", icon: "thermo", color: "var(--heat)"})}
        ${this._tile(ctx, {eid: H("sensor/Обратка (общая)"), label: "Обратка", icon: "thermo", color: "var(--cold)"})}
      </div></div>`;
  }
  _p_settings(ctx) {
    const lockE = ctx.B("settings_lock");
    const locked = lockE ? ctx.on(lockE) : Date.now() > this._unlocked;
    const admin = this._cfg.admin;
    const sec = SETTINGS_HEAT.map(([title, keys]) => {
      const rows = keys.map(k => this._ctl(ctx, k, locked || !admin)).filter(Boolean).join("");
      return rows ? `<div class="card"><h3>${esc(title)}</h3><div class="rows">${rows}</div></div>` : "";
    }).join("");
    return `<div class="card lockbar">${ico(locked ? "lock" : "unlock")}<div><b>${locked ? "Настройки заблокированы" : "Настройки открыты"}</b><div class="muted">${admin ? "Защита от случайных изменений. Блокировка общая с обычными панелями." : "Менять настройки может только администратор."}</div></div><span class="sp"></span>
      ${admin ? `<button class="btn ${locked ? "pri" : ""}" data-act="lock" data-eid="${lockE || ""}" data-v="${locked ? "off" : "on"}">${locked ? "Разблокировать" : "Заблокировать"}</button>` : ""}</div>
      <div class="grid g-2">${sec}</div>`;
  }

  /* --- элементы управления */
  _row(ctx, key, label, alarm = false) {
    const e = ctx.H(key); const s = ctx.st(e);
    if (!s) return "";
    let v = s.state;
    if (BAD.has(v)) v = "—";
    else if (e.startsWith("binary_sensor.")) {
      const on = v === "on";
      return `<div class="r"><div class="k">${esc(label)}</div><span class="badge ${alarm ? (on ? "bad" : "ok") : on ? "on" : ""}">${alarm ? (on ? "да" : "нет") : on ? "работает" : "стоит"}</span></div>`;
    } else { const n = parseFloat(v); if (Number.isFinite(n) && String(n) !== "NaN" && /^-?[\d.]+$/.test(v)) { const u = s.attributes.unit_of_measurement || ""; v = fmt(n, Math.abs(n) >= 100 ? 0 : 1) + " " + (UNITS[u] ?? u); } }
    return `<div class="r"><div class="k">${esc(label)}</div><div class="v">${esc(v)}</div></div>`;
  }
  _ctl(ctx, key, locked) {
    const e = key.startsWith("B:") ? ctx.B(key.slice(2)) : ctx.H(key);
    const s = ctx.st(e);
    if (!s) return "";
    const name = (key.startsWith("B:") ? s.attributes.friendly_name || key : key.split("/")[1]).replace(/^K\d+ /, "").replace(/^Бойлерная\s*/, "");
    const dom = e.split(".")[0], dis = locked ? "disabled" : "";
    let c = "";
    if (dom === "switch" || dom === "input_boolean") c = `<label class="tg"><input type="checkbox" data-act="toggle" data-eid="${e}" ${s.state === "on" ? "checked" : ""} ${dis}><i></i></label>`;
    else if (dom === "select") c = `<select data-act="select" data-eid="${e}" ${dis}>${(s.attributes.options || []).map(o => `<option ${o === s.state ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>`;
    else if (dom === "number") c = `<input type="number" data-act="number" data-eid="${e}" value="${esc(s.state)}" min="${s.attributes.min}" max="${s.attributes.max}" step="${s.attributes.step}" style="width:96px;text-align:right" ${dis}> <span class="muted">${esc(s.attributes.unit_of_measurement || "")}</span>`;
    else if (dom === "time") c = `<input type="time" data-act="time" data-eid="${e}" value="${esc(String(s.state).slice(0, 5))}" ${dis}>`;
    else if (dom === "button") c = `<button class="btn" data-act="press" data-eid="${e}" data-name="${esc(name)}" ${dis}>Выполнить</button>`;
    else c = `<div class="v">${esc(BAD.has(s.state) ? "—" : s.state + " " + (s.attributes.unit_of_measurement || ""))}</div>`;
    return `<div class="r"><div class="k">${esc(name)}</div>${c}</div>`;
  }
  _dial(cur, set, min, max, eid, step, off) {
    const a0 = 135, a1 = 405, R = 70, cx = 100, cy = 95;
    const pos = v => a0 + (Math.max(min, Math.min(max, v ?? min)) - min) / (max - min) * (a1 - a0);
    const pt = a => [cx + R * Math.cos(a * Math.PI / 180), cy + R * Math.sin(a * Math.PI / 180)];
    const arc = (from, to) => { const [x1, y1] = pt(from), [x2, y2] = pt(to); return `M${x1.toFixed(1)} ${y1.toFixed(1)}A${R} ${R} 0 ${to - from > 180 ? 1 : 0} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`; };
    const [kx, ky] = pt(pos(set)), [cx2, cy2] = pt(pos(cur));
    return `<div class="dial"><svg viewBox="0 0 200 170">
      <path d="${arc(a0, a1)}" stroke="var(--line)" stroke-width="12" fill="none" stroke-linecap="round"/>
      ${off ? "" : `<path d="${arc(a0, pos(set))}" stroke="var(--heat)" stroke-width="12" fill="none" stroke-linecap="round" opacity=".85"/>`}
      <circle cx="${cx2.toFixed(1)}" cy="${cy2.toFixed(1)}" r="4" fill="var(--ink)"/>
      ${off ? "" : `<circle cx="${kx.toFixed(1)}" cy="${ky.toFixed(1)}" r="9" fill="var(--solid)" stroke="var(--heat)" stroke-width="3"/>`}
      <text x="100" y="92" text-anchor="middle" style="font-size:34px;font-weight:800;fill:var(--ink)">${fmt(cur, 1)}°</text>
      <text x="100" y="116" text-anchor="middle" style="font-size:12px;fill:var(--muted)">${off ? "выключен" : `уставка ${fmt(set, step < 1 ? 1 : 0)}°`}</text></svg>
      ${off ? `<button class="btn pri" data-act="hvac" data-eid="${eid}" data-mode="heat">Включить</button>` :
        `<div class="stepper"><button data-act="step" data-eid="${eid}" data-d="-1">${ico("minus")}</button><div class="sv">${fmt(set, 1)}°</div><button data-act="step" data-eid="${eid}" data-d="1">${ico("plus")}</button></div>`}</div>`;
  }

  /* --- оформление */
  _drawerHtml() {
    const ui = this._cfg.ui || {};
    const th = ui.theme || "auto", bg = ui.bg || "mist";
    const pv = (t, b) => { const T = THEMES[t === "auto" ? (this._hass.themes && this._hass.themes.darkMode ? "graphite" : "warm") : t]; const v = Object.entries(T.v).map(([k, x]) => `--${k}:${x}`).join(";"); return `${v};background:${bgCss(b, ui.bg_image)}`; };
    return `<div class="ov" data-act="close"><div class="drawer" data-stop="1">
      <h2>Оформление <span class="sp"></span><button class="ib" data-act="close">${ico("close")}</button></h2>
      <div class="muted">Общее для всех устройств и пользователей.</div>
      <div class="sec">Тема</div>
      <div class="opt">${THEME_LIST.map(([id, n]) => `<div class="sw ${id === th ? "on" : ""}" data-act="theme" data-v="${id}"><div class="pv" style="${pv(id, "aurora")}"><i></i></div><span>${n}</span></div>`).join("")}</div>
      <div class="sec">Фон</div>
      <div class="opt">${BGS.map(([id, n]) => `<div class="sw ${id === bg ? "on" : ""}" data-act="bg" data-v="${id}"><div class="pv" style="${pv(th, id)}"><i></i></div><span>${n}</span></div>`).join("")}</div>
      <label class="btn" style="display:inline-flex;gap:8px;align-items:center">${ico("image")} Загрузить картинку<input type="file" accept="image/*" data-act="upload" hidden></label>
      <div class="sec">Матовое стекло карточек</div>
      <input type="range" min="0" max="40" value="${ui.blur ?? 18}" data-act="blur" style="width:100%">
      <div class="muted" style="margin-top:18px">Панель «Бойлерной» ${BNP_VERSION}. Обычные панели «Отопление» и «Вода» остаются на месте.</div>
    </div></div>`;
  }
  async _saveUi(patch) {
    try {
      const r = await this._hass.callWS({type: "boilernaya/ui_set", ui: patch});
      this._cfg = {...this._cfg, ui: r}; if (UI_CACHE) UI_CACHE.ui = r;
      this._sig = ""; this._queue();
    } catch (e) { alert("Не удалось сохранить: " + (e.message || e)); }
  }

  /* --- события */
  _click(e) {
    const path = e.composedPath();
    const el = path.find(n => n.dataset && (n.dataset.act || n.dataset.page || n.dataset.nav));
    if (!el) return;
    const d = el.dataset;
    if (d.page) { this._page = d.page; history.replaceState(null, "", "#" + d.page); window.scrollTo(0, 0); this._sig = ""; this._render(); return; }
    if (d.nav && !d.act) { this._page = d.nav; history.replaceState(null, "", "#" + d.nav); window.scrollTo(0, 0); this._render(); return; }
    const h = this._hass;
    switch (d.act) {
      case "menu": this.dispatchEvent(new Event("hass-toggle-menu", {bubbles: true, composed: true})); break;
      case "drawer": this._drawer = true; this._render(); break;
      case "close":
        if (el.classList.contains("ov") && path[0] !== el) return;   // клик внутри шторки
        this._drawer = false; this._render(); break;
      case "theme": this._saveUi({theme: d.v}); break;
      case "bg": if (d.v === "image" && !(this._cfg.ui || {}).bg_image) { this.shadowRoot.querySelector('[data-act="upload"]').click(); break; } this._saveUi({bg: d.v}); break;
      case "step": {
        const s = h.states[d.eid]; if (!s) break;
        const step = s.attributes.target_temp_step || (d.eid.includes("boiler") ? 0.5 : 0.1);
        const base = this._pend[d.eid] ?? +s.attributes.temperature;
        const v = Math.round(Math.max(s.attributes.min_temp, Math.min(s.attributes.max_temp, base + step * +d.d)) * 10) / 10;
        this._pend[d.eid] = v; this._editing = Date.now(); this._render();
        clearTimeout(this._timers[d.eid]);
        this._timers[d.eid] = setTimeout(async () => {
          try { await h.callService("climate", "set_temperature", {entity_id: d.eid, temperature: v}); } catch (err) { alert(err.message || err); }
          setTimeout(() => { delete this._pend[d.eid]; this._editing = 0; this._sig = ""; this._queue(); }, 2500);
        }, 900);
        break;
      }
      case "hvac": h.callService("climate", "set_hvac_mode", {entity_id: d.eid, hvac_mode: d.mode}); break;
      case "preset": h.callService("climate", "set_preset_mode", {entity_id: d.eid, preset_mode: d.v}); break;
      case "select": if (el.tagName === "BUTTON") h.callService("select", "select_option", {entity_id: d.eid, option: d.v}); break;
      case "press": if (confirm(`${d.name}?`)) h.callService("button", "press", {entity_id: d.eid}); break;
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
}
if (!customElements.get("boilernaya-panel")) customElements.define("boilernaya-panel", BoilernayaPanel);

/* ------------------------------------------------------------------ карточка схемы для обычных панелей */
class BoilernayaHeatingSchemeCard extends HTMLElement {
  static getStubConfig() { return {}; }
  setConfig(c) { this._c = c || {}; if (!this.shadowRoot) this.attachShadow({mode: "open"}); }
  getCardSize() { return 8; }
  set hass(h) {
    this._h = h;
    if (!this._cfg) { loadUi(h).then(c => { this._cfg = c; this._r(); }).catch(e => { this.shadowRoot.innerHTML = `<ha-card style="padding:16px">Бойлерная: ${esc(e.message || e)}</ha-card>`; }); return; }
    clearTimeout(this._t); this._t = setTimeout(() => this._r(), 300);
  }
  _r() {
    if (!this._cfg || !this._h) return;
    const used = new Set(), ctx = new Ctx(this._h, this._cfg, used);
    const dark = this._h.themes && this._h.themes.darkMode;
    const T = THEMES[this._c.theme || (dark ? "graphite" : "warm")] || THEMES.warm;
    const vars = Object.entries(T.v).map(([k, x]) => `--${k}:${x}`).join(";") + ";--solid:var(--card-background-color," + T.v.solid + ");--ink:var(--primary-text-color," + T.v.ink + ");--muted:var(--secondary-text-color," + T.v.muted + ")";
    const compact = (this.clientWidth || 600) < 560 || this._c.compact;
    this.shadowRoot.innerHTML = `<ha-card style="padding:8px;${vars}">${this._c.title ? `<div style="padding:8px 8px 0;font-weight:700">${esc(this._c.title)}</div>` : ""}${heatingScheme(ctx, {compact})}</ha-card>`;
  }
}
if (!customElements.get("boilernaya-heating-scheme-card")) {
  customElements.define("boilernaya-heating-scheme-card", BoilernayaHeatingSchemeCard);
  window.customCards = window.customCards || [];
  window.customCards.push({type: "boilernaya-heating-scheme-card", name: "Бойлерная: схема отопления",
    description: "Живая схема: котёл, бойлер, насосы и зоны тёплого пола", preview: false});
}
