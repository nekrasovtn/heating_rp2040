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
