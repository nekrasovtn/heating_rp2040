/*
 * Карточки водоочистки «Бойлерной»: оксидайзер (обезжелезивание) и умягчитель.
 * Ставятся приложением «Бойлерная» в /config/www/boilernaya/ и регистрируются как ресурс панелей.
 *
 * Добавляются без кода: «Добавить карточку» -> «Бойлерная: оксидайзер» или «Бойлерная: умягчитель».
 * Нужные сущности карточка берёт сама из /local/boilernaya/cards.json (его пишет приложение).
 *
 *   type: custom:boilernaya-oxidizer-card | custom:boilernaya-softener-card
 *   style: ring | tile | thermostat   (необязательно; по умолчанию - стиль из приложения)
 *
 * Старый вариант с явными сущностями тоже работает:
 *   type: custom:boilernaya-valve-card
 *   kind: oxidizer | softener
 *   title: Обезжелезивание          (необязательно)
 *   style: ring | tile | list       (необязательно; по умолчанию - стиль, выбранный в приложении)
 *   entity: sensor....remaining     (остаток объёма до промывки, м³ - обязательно)
 *   optional: {resource, capacity, days, next, flow, used24, regenerating, stage, stage_left,
 *              regen_progress, regen_left, link, salt, salt_kg, salt_enough,
 *              bb_in, bb_in_days, bb_out, bb_out_days}
 *
 * Стиль для всех карточек хранится в /local/boilernaya/cards.json ({"style": "ring"}),
 * его меняет приложение (вкладка «Панели» -> «Карточки водоочистки»).
 */
const BN_VERSION = "1.2.2";
const BN_STYLES = ["ring", "tile", "thermostat"];
let bnGlobal = {}, bnLoaded = false;
const bnStyleReady = fetch(`/local/boilernaya/cards.json?t=${Date.now()}`)
  .then(r => (r.ok ? r.json() : {})).then(j => { bnGlobal = j || {}; }).catch(() => {}).finally(() => { bnLoaded = true; });

const C = {
  accent: "#5f8a8b",      // спокойный сине-зелёный
  regen: "#b08d57",       // приглушённый янтарь - идёт промывка
  warn: "#b86b6b",        // приглушённый красный - мало
  track: "var(--divider-color, rgba(127,127,127,.25))",
};

function num(hass, eid) {
  const s = eid && hass.states[eid];
  if (!s) return null;
  const v = parseFloat(s.state);
  return Number.isFinite(v) ? v : null;
}
function str(hass, eid) {
  const s = eid && hass.states[eid];
  return s && !["unknown", "unavailable", ""].includes(s.state) ? s.state : null;
}
const f1 = v => (v == null ? "—" : v.toLocaleString("ru", {maximumFractionDigits: v < 10 ? 2 : 1}));
const f0 = v => (v == null ? "—" : Math.round(v).toLocaleString("ru"));
function when(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  const now = new Date(), day = 86400000;
  const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.floor((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - d0) / day);
  const t = d.toLocaleTimeString("ru", {hour: "2-digit", minute: "2-digit"});
  if (diff === 0) return `сегодня в ${t}`;
  if (diff === 1) return `завтра в ${t}`;
  if (diff > 1 && diff < 7) return `${d.toLocaleDateString("ru", {weekday: "long"})} в ${t}`;
  return d.toLocaleDateString("ru", {day: "numeric", month: "long"}) + ` в ${t}`;
}
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));

class BoilernayaValveCard extends HTMLElement {
  static getStubConfig() { return {kind: "softener"}; }
  static getConfigElement() { return document.createElement("boilernaya-valve-card-editor"); }
  setConfig(config) {
    this._raw = {kind: "softener", ...config};
    if (!this.shadowRoot) this.attachShadow({mode: "open"});
    bnStyleReady.then(() => { this._resolve(); this._render(); });
    this._resolve();
  }
  // сущности: из конфигурации карточки или (без кода) из cards.json, который пишет приложение
  _resolve() {
    const c = this._raw, auto = (bnGlobal.entities || {})[c.kind] || {};
    this._config = {...c, entity: c.entity || auto.entity, title: c.title || auto.title,
                    optional: {...(auto.optional || {}), ...(c.optional || {})}};
  }
  set hass(h) { this._hass = h; this._render(); }
  getCardSize() { return 4; }
  getGridOptions() { return {columns: 12, min_columns: 6, rows: "auto"}; }

  _data() {
    const h = this._hass, c = this._config, o = c.optional;
    const regenerating = str(h, o.regenerating) === "on";
    const capacity = num(h, o.capacity), remaining = num(h, c.entity);
    let pct = num(h, o.resource);
    if (pct == null && capacity) pct = Math.max(0, Math.min(100, remaining / capacity * 100));
    return {
      kind: c.kind, title: c.title || (c.kind === "oxidizer" ? "Обезжелезивание" : "Умягчитель"),
      remaining, capacity, pct, regenerating,
      days: num(h, o.days), next: when(str(h, o.next)), flow: num(h, o.flow), used24: num(h, o.used24),
      stage: str(h, o.stage), stageLeft: num(h, o.stage_left), progress: num(h, o.regen_progress), left: num(h, o.regen_left),
      link: o.link ? str(h, o.link) === "on" : null,
      salt: num(h, o.salt), saltKg: num(h, o.salt_kg), saltEnough: num(h, o.salt_enough),
      bbIn: num(h, o.bb_in), bbInDays: num(h, o.bb_in_days), bbOut: num(h, o.bb_out), bbOutDays: num(h, o.bb_out_days),
    };
  }

  _render() {
    if (!this._hass || !this._config || !this.shadowRoot) return;
    if (!this._config.entity) {
      if (!bnLoaded) return;
      this.shadowRoot.innerHTML = `<style>${CSS}</style><ha-card class="empty"><div class="hcf0">${this._config.kind === "oxidizer" ? "Оксидайзер" : "Умягчитель"} не найден. Откройте приложение «Бойлерная» и выберите плату на вкладке «Устройства».</div></ha-card>`;
      return;
    }
    const d = this._data();
    let style = this._config.style || bnGlobal.style || "ring";
    if (style === "list") style = "thermostat";
    if (!BN_STYLES.includes(style)) style = "ring";
    const body = style === "tile" ? this._tile(d) : style === "thermostat" ? this._thermo(d) : this._ring(d);
    // вне Home Assistant (предпросмотр в приложении) ha-card/ha-icon нет - рисуем простую замену
    const inHA = !!customElements.get("ha-card");
    this.shadowRoot.innerHTML = `<style>${CSS}</style>` + (inHA ? `<ha-card class="st-${style}">${body}</ha-card>` : `<div class="hcf st-${style}">${body}</div>`);
    this.shadowRoot.querySelectorAll("[data-more]").forEach(el =>
      el.addEventListener("click", () => this.dispatchEvent(new CustomEvent("hass-more-info",
        {detail: {entityId: el.dataset.more}, bubbles: true, composed: true}))));
  }

  // ---------- общие кусочки
  _head(d) {
    const icon = d.kind === "oxidizer" ? ICON_FILTER : ICON_DROP;
    const chip = d.regenerating ? `<span class="chip regen">${ICON_SYNC}промывка</span>`
      : d.link === false ? `<span class="chip off">нет связи</span>` : `<span class="chip">в работе</span>`;
    return `<div class="head" data-more="${esc(this._config.entity)}"><span class="hico">${icon}</span><span class="ttl">${esc(d.title)}</span>${chip}</div>`;
  }
  _regen(d) {
    if (!d.regenerating) return "";
    const p = d.progress ?? 0;
    return `<div class="regenbox"><div class="row"><span>${esc(d.stage || "Промывка")}</span><span class="muted">${d.left != null ? `ещё ${f0(d.left)} мин` : d.stageLeft != null ? `этап: ${f0(d.stageLeft)} мин` : ""}</span></div>
      <div class="bar"><i style="width:${p}%;background:${C.regen}"></i></div></div>`;
  }
  _extra(d) {
    const bar = (label, pct, sub, eid) => pct == null ? "" : `<div class="xb" ${eid ? `data-more="${esc(eid)}"` : ""}><div class="row"><span>${label}</span><span><b>${f0(pct)}%</b>${sub ? ` <span class="muted">${sub}</span>` : ""}</span></div>
      <div class="bar"><i style="width:${Math.max(0, Math.min(100, pct))}%;background:${pct < 20 ? C.warn : C.accent}"></i></div></div>`;
    const o = this._config.optional;
    if (d.kind === "softener")
      return bar("Соль", d.salt, d.saltKg != null ? `${f1(d.saltKg)} кг${d.saltEnough != null ? ` · на ${f0(d.saltEnough)} пром.` : ""}` : "", o.salt);
    return bar("BB20 вход", d.bbIn, d.bbInDays != null ? `${f0(d.bbInDays)} дн.` : "", o.bb_in) +
           bar("BB20 выход", d.bbOut, d.bbOutDays != null ? `${f0(d.bbOutDays)} дн.` : "", o.bb_out);
  }
  _stats(d) {
    const s = [];
    if (!d.regenerating) s.push(["Промывка", d.next]);
    if (d.flow != null) s.push(["Расход сейчас", d.flow > 0 ? `${f1(d.flow)} м³/ч` : "нет"]);
    if (d.used24 != null) s.push(["За сутки", `${f1(d.used24)} м³`]);
    return s;
  }

  // ---------- стиль 1: кольцо
  _ring(d) {
    const p = d.pct ?? 0, r = 46, L = 2 * Math.PI * r;
    const col = d.regenerating ? C.regen : p < 15 ? C.warn : C.accent;
    const ring = `<svg viewBox="0 0 120 120" class="ringsvg"><circle cx="60" cy="60" r="${r}" fill="none" stroke="${C.track}" stroke-width="9"/>
      <circle cx="60" cy="60" r="${r}" fill="none" stroke="${col}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${(d.regenerating ? (d.progress ?? 0) : p) / 100 * L} ${L}" transform="rotate(-90 60 60)"/></svg>
      <div class="ringc">${d.regenerating ? `<b>${f0(d.progress ?? 0)}%</b><span>промывка</span>` : `<b>${f1(d.remaining)}</b><span>м³ до промывки</span>`}</div>`;
    return `${this._head(d)}<div class="ringwrap"><div class="ring" data-more="${esc(this._config.entity)}">${ring}</div>
      <div class="side">${this._stats(d).map(([k, v]) => `<div><span class="muted">${k}</span><b>${esc(v)}</b></div>`).join("")}
      ${d.capacity != null ? `<div><span class="muted">Ёмкость</span><b>${f1(d.capacity)} м³</b></div>` : ""}</div></div>
      ${this._regen(d)}<div class="extra">${this._extra(d)}</div>`;
  }
  // ---------- стиль 2: плитка
  _tile(d) {
    const p = d.pct ?? 0;
    return `${this._head(d)}<div class="big" data-more="${esc(this._config.entity)}"><b>${f1(d.remaining)}</b> <span>м³${d.capacity != null ? ` из ${f1(d.capacity)}` : ""} до промывки</span></div>
      <div class="bar lg"><i style="width:${p}%;background:${p < 15 ? C.warn : C.accent}"></i></div>
      ${this._regen(d)}<div class="stats">${this._stats(d).map(([k, v]) => `<div><b>${esc(v)}</b><span>${k}</span></div>`).join("")}</div>
      <div class="extra">${this._extra(d)}</div>`;
  }
  // ---------- стиль 3: как стандартный термостат HA (дуга 270°, большая цифра в центре)
  _thermo(d) {
    const p = Math.max(0, Math.min(100, d.regenerating ? (d.progress ?? 0) : (d.pct ?? 0)));
    const col = d.regenerating ? C.regen : p < 15 ? C.warn : C.accent;
    const R = 92, cx = 120, cy = 120, a0 = 135, span = 270;
    const pt = a => [cx + R * Math.cos(a * Math.PI / 180), cy + R * Math.sin(a * Math.PI / 180)];
    const arc = (from, to) => { const [x1, y1] = pt(from), [x2, y2] = pt(to); return `M ${x1} ${y1} A ${R} ${R} 0 ${to - from > 180 ? 1 : 0} 1 ${x2} ${y2}`; };
    const end = a0 + span * p / 100, [hx, hy] = pt(end);
    const T = (y, size, txt, cls = "") => `<text x="${cx}" y="${y}" text-anchor="middle" font-size="${size}" class="${cls}">${txt}</text>`;
    const big = (v, u) => { const w = [...String(v)].reduce((n, ch) => n + (/[0-9]/.test(ch) ? 25.5 : 12), 0);
      return `<text x="${cx}" y="137" text-anchor="middle" font-size="46" class="tv">${v}</text><text x="${cx + w / 2 + 3}" y="116" font-size="17" class="tu">${u}</text>`; };
    const centre = d.regenerating
      ? T(96, 12, "Промывка", "tl") + big(f0(d.progress ?? 0), "%") + T(158, 11, esc(d.stage || ""), "tl") + (d.left != null ? T(173, 11, `ещё ${f0(d.left)} мин`, "tl") : "")
      : T(96, 12, "Ресурс", "tl") + big(f0(d.pct), "%") + T(158, 11, `${f1(d.remaining)} м³ до промывки`, "tl") + (d.capacity != null ? T(173, 11, `из ${f1(d.capacity)} м³`, "tl") : "");
    const dial = `<svg viewBox="0 0 240 220" class="dial">
      <path d="${arc(a0, a0 + span)}" stroke="${C.track}" stroke-width="20" fill="none" stroke-linecap="round"/>
      ${p > 0.5 ? `<path d="${arc(a0, end)}" stroke="${col}" stroke-width="20" fill="none" stroke-linecap="round"/>` : ""}
      <circle cx="${hx}" cy="${hy}" r="13" fill="var(--card-background-color, #fff)" stroke="${col}" stroke-width="3"/>${centre}</svg>`;
    const v = (x, f) => x == null ? "—" : f(x);
    const feats = [
      ["Промывка", d.regenerating ? "идёт сейчас" : d.next || "—"],
      ["Через", v(d.days, x => `${f0(x)} дн.`)],
      ["Сейчас", v(d.flow, x => x > 0 ? `${f1(x)} м³/ч` : "нет расхода")],
      ["За сутки", v(d.used24, x => `${f1(x)} м³`)],
      ...(d.kind === "softener" ? [
        ["Соль", v(d.salt, x => `${f0(x)}%${d.saltKg != null ? ` · ${f0(d.saltKg)} кг` : ""}`), d.salt != null && d.salt < 20],
        ["Соли хватит", v(d.saltEnough, x => `на ${f0(x)} пром.`), d.saltEnough != null && d.saltEnough < 2]] : [
        ["BB20 вход", v(d.bbIn, x => `${f0(x)}%${d.bbInDays != null ? ` · ${f0(d.bbInDays)} дн.` : ""}`), d.bbIn != null && d.bbIn < 10],
        ["BB20 выход", v(d.bbOut, x => `${f0(x)}%${d.bbOutDays != null ? ` · ${f0(d.bbOutDays)} дн.` : ""}`), d.bbOut != null && d.bbOut < 10]])];
    return `<div class="th">
      <div class="thtop"><span class="chipwrap">${d.regenerating ? `<span class="chip regen">${ICON_SYNC}промывка</span>` : d.link === false ? `<span class="chip off">нет связи</span>` : ""}</span>
        <span class="more" data-more="${esc(this._config.entity)}">${ICON_DOTS}</span></div>
      <div class="dialwrap" data-more="${esc(this._config.entity)}">${dial}</div>
      <div class="thname">${esc(d.title)}</div>
      <div class="feats">${feats.map(([k, v, bad]) => `<div class="feat ${bad ? "bad" : ""}"><span>${k}</span><b>${esc(v)}</b></div>`).join("")}</div>
    </div>`;
  }
}

// значки - свои SVG (одинаково и в HA, и в приложении)
const svg = (d, sz = 18) => `<svg viewBox="0 0 24 24" width="${sz}" height="${sz}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON_DROP = svg('<path d="M12 3.5c3 3.6 6 7.1 6 10.4a6 6 0 0 1-12 0c0-3.3 3-6.8 6-10.4z"/><path d="M9.5 14.5a2.6 2.6 0 0 0 2.5 2.4"/>');
const ICON_FILTER = svg('<path d="M4 5h16l-6 7.5V19l-4 1.5v-8L4 5z"/>');
const ICON_DOTS = svg('<circle cx="12" cy="5" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="19" r="1.2"/>', 20);
const ICON_SYNC = svg('<path d="M20 11a8 8 0 0 0-14.6-4.4M4 4v3.6h3.6"/><path d="M4 13a8 8 0 0 0 14.6 4.4M20 20v-3.6h-3.6"/>', 13);

const CSS = `
:host { display:block }
ha-card, .hcf { padding:16px; color:var(--primary-text-color, #1f2933); font-size:14px }
.hcf { background:var(--card-background-color, #fff); border-radius:12px; border:1px solid var(--divider-color, #e3e7ec); font-family:inherit }
.muted { color:var(--secondary-text-color, #6b7785) }
.row { display:flex; justify-content:space-between; align-items:center; gap:8px }
.head { display:flex; align-items:center; gap:10px; cursor:pointer; margin-bottom:12px }
.hico { width:36px; height:36px; border-radius:50%; display:grid; place-items:center; background:color-mix(in srgb, ${C.accent} 14%, transparent); color:${C.accent}; --mdc-icon-size:20px }
.ttl { font-weight:600; font-size:15px; flex:1 }
.chip { white-space:nowrap; font-size:12px; padding:3px 10px; border-radius:999px; background:var(--secondary-background-color, rgba(127,127,127,.12)); color:var(--secondary-text-color, #6b7785); display:inline-flex; gap:4px; align-items:center; --mdc-icon-size:14px }
.chip.regen { color:${C.regen}; background:color-mix(in srgb, ${C.regen} 14%, transparent) }
.chip.off { color:${C.warn}; background:color-mix(in srgb, ${C.warn} 12%, transparent) }
.bar { height:6px; border-radius:6px; background:${C.track}; overflow:hidden; margin-top:6px }
.bar.lg { height:8px; margin:8px 0 4px }
.bar i { display:block; height:100%; border-radius:6px; transition:width .6s }
.regenbox { margin-top:12px; padding:10px 12px; border-radius:12px; background:color-mix(in srgb, ${C.regen} 8%, transparent) }
.extra { display:flex; flex-direction:column; gap:10px; margin-top:12px }
.extra:empty { display:none }
.xb { cursor:pointer } .xb b { font-weight:600 }
/* кольцо */
.ringwrap { display:flex; gap:18px; align-items:center }
.ring { position:relative; width:120px; height:120px; flex:none; cursor:pointer }
.ringsvg { width:120px; height:120px }
.ringc { position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center }
.ringc b { font-size:24px; font-weight:600; line-height:1 } .ringc span { font-size:11px; color:var(--secondary-text-color, #6b7785); margin-top:4px; max-width:80px }
.side { display:flex; flex-direction:column; gap:8px; flex:1; min-width:0 }
.side div { display:flex; flex-direction:column } .side span { font-size:12px } .side b { font-weight:500 }
/* плитка */
.big { cursor:pointer } .big b { font-size:30px; font-weight:600 } .big span { color:var(--secondary-text-color, #6b7785) }
.stats { display:grid; grid-template-columns:repeat(auto-fit, minmax(90px, 1fr)); gap:8px; margin-top:12px }
.stats div { display:flex; flex-direction:column; padding:8px 10px; border-radius:10px; background:var(--secondary-background-color, rgba(127,127,127,.08)) }
.stats b { font-weight:500 } .stats span { font-size:12px; color:var(--secondary-text-color, #6b7785) }
/* термостат */
.th { position:relative; container-type:inline-size }
@container (max-width: 380px) { .feats { gap:6px } .feat { padding:7px 4px } .feat b { font-size:12.5px } .feat span { font-size:10.5px } }
.thtop { display:flex; justify-content:space-between; align-items:center; min-height:28px }
.more { color:var(--secondary-text-color, #6b7785); cursor:pointer; display:inline-flex }
.dialwrap { position:relative; width:100%; max-width:300px; margin:-8px auto 0; cursor:pointer }
.dial { width:100%; display:block }
.dial text { font-family:inherit; fill:var(--primary-text-color, #1f2933) }
.dial .tl, .dial .tu { fill:var(--secondary-text-color, #6b7785) }
.dlab { font-size:13px; color:var(--secondary-text-color, #6b7785) }
.dval { font-size:52px; font-weight:400; line-height:1.05; letter-spacing:-1px }
.dval span { font-size:20px; margin-left:3px; vertical-align:top; position:relative; top:8px; color:var(--secondary-text-color, #6b7785) }
.dsub { font-size:12.5px; color:var(--secondary-text-color, #6b7785); margin-top:2px; max-width:62%; line-height:1.3 }
.thname { text-align:center; font-size:16px; font-weight:500; margin:-6px 0 12px }
.feats { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:8px }
.feat { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:2px; min-height:46px; padding:8px 6px; border-radius:12px; background:var(--secondary-background-color, rgba(127,127,127,.08)); text-align:center }
.feat span { font-size:11.5px; color:var(--secondary-text-color, #6b7785) } .feat b { font-weight:500; font-size:13.5px }
.feat.bad b { color:${C.warn} }
.hcf0 { padding:16px; color:var(--secondary-text-color, #6b7785) }
`;

class BoilernayaOxidizerCard extends BoilernayaValveCard {
  static getStubConfig() { return {style: "thermostat"}; }
  setConfig(c) { super.setConfig({...c, kind: "oxidizer"}); }
}
class BoilernayaSoftenerCard extends BoilernayaValveCard {
  static getStubConfig() { return {style: "thermostat"}; }
  setConfig(c) { super.setConfig({...c, kind: "softener"}); }
}
// простой визуальный редактор: только стиль (всё остальное карточка находит сама)
class BoilernayaCardEditor extends HTMLElement {
  setConfig(c) { this._c = {...c}; this._draw(); }
  set hass(h) { this._h = h; }
  _draw() {
    const v = this._c.style || bnGlobal.style || "ring";
    this.innerHTML = `<div style="padding:8px 0;display:flex;flex-direction:column;gap:8px">
      <label style="font-size:14px">Стиль карточки</label>
      <select style="padding:10px;border-radius:8px;font-size:15px;background:var(--card-background-color);color:var(--primary-text-color);border:1px solid var(--divider-color)">
        ${[["ring", "Кольцо"], ["tile", "Плитка"], ["thermostat", "Термостат"]].map(([k, t]) => `<option value="${k}" ${k === v ? "selected" : ""}>${t}</option>`).join("")}
      </select>
      <div style="font-size:12.5px;color:var(--secondary-text-color)">Данные карточка берёт сама — настраивать ничего не нужно.</div></div>`;
    this.querySelector("select").onchange = e => {
      const c = {...this._c}; c.style = e.target.value;
      this._c = c;
      this.dispatchEvent(new CustomEvent("config-changed", {detail: {config: c}, bubbles: true, composed: true}));
    };
  }
}
const def = (n, c) => { if (!customElements.get(n)) customElements.define(n, c); };
def("boilernaya-valve-card", BoilernayaValveCard);
def("boilernaya-oxidizer-card", BoilernayaOxidizerCard);
def("boilernaya-softener-card", BoilernayaSoftenerCard);
def("boilernaya-valve-card-editor", BoilernayaCardEditor);
window.customCards = window.customCards || [];
for (const c of [
  {type: "boilernaya-oxidizer-card", name: "Бойлерная: оксидайзер", description: "Обезжелезивание: остаток до промывки, промывка, картриджи BB20", preview: true},
  {type: "boilernaya-softener-card", name: "Бойлерная: умягчитель", description: "Умягчитель: остаток до промывки, промывка, соль", preview: true}])
  if (!window.customCards.find(x => x.type === c.type)) window.customCards.push(c);
console.info(`%c BOILERNAYA-CARDS %c ${BN_VERSION} `, "background:#5f8a8b;color:#fff", "");
