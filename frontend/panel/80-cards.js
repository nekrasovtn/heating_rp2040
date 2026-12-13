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
