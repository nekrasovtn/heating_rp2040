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
