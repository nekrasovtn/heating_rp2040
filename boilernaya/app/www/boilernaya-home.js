const DOMAIN = {
  light:["Свет","lightbulb-outline"], switch:["Выключатель","toggle-switch-outline"],
  vacuum:["Уборка","robot-vacuum"], fan:["Вентиляция и очистка","fan"],
  climate:["Климат","thermostat"], humidifier:["Увлажнение","air-humidifier"],
  air_purifier:["Очистка воздуха","air-purifier"], cover:["Шторы и жалюзи","blinds-horizontal"],
  media_player:["Медиа","speaker"], sensor:["Датчик","chart-line"],
  binary_sensor:["Датчик","motion-sensor"], weather:["Погода","weather-partly-cloudy"],
  input_boolean:["Переключатель","toggle-switch-outline"], button:["Кнопка","gesture-tap-button"],
  scene:["Сценарий","palette-outline"], script:["Сценарий","play-box-outline"],
  camera:["Камера","cctv"], lock:["Замок","lock-outline"], select:["Режим","tune-variant"],
};
const THEMES = {boilernaya:"Бойлерная", sand:"Песок", night:"Полярная ночь"};
const TOGGLE = new Set(["light","switch","fan","humidifier","input_boolean"]);
const PREFERRED = ["light","climate","vacuum","fan","air_purifier","humidifier","cover","media_player","switch","weather"];
const SENSORS = new Set(["temperature","humidity","power","energy","pm25","carbon_dioxide"]);
const STATE = {
  on:"Включено",off:"Выключено",unavailable:"Недоступно",unknown:"Нет данных",
  home:"Дома",docked:"На базе",cleaning:"Убирает",returning:"Возвращается",paused:"На паузе",
  idle:"Ожидает",error:"Ошибка",playing:"Воспроизводит",open:"Открыто",closed:"Закрыто",
  locked:"Заперт",unlocked:"Открыт",heat:"Отопление",cool:"Охлаждение",auto:"Авто",
};
const ALL = "*";
const esc = value => String(value ?? "").replace(/[&<>"']/g, char =>
  ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char]);
const domainOf = id => id.split(".",1)[0];
const icon = name => `<ha-icon icon="mdi:${name}" aria-hidden="true"></ha-icon>`;
const options = (values, current) => values.map(([value, name]) =>
  `<option value="${esc(value)}"${value === current ? " selected" : ""}>${esc(name)}</option>`).join("");

const STYLE = `
:host{display:block;color-scheme:light dark;font:500 15px/1.45 system-ui,sans-serif}
*{box-sizing:border-box}
.page{--base:#eef2f6;--surface:#fbfcfe;--ink:#24303c;--muted:#52647a;--line:#cbd5e1;--accent:#375d84;--wash:#dae6f3;--glow:#dce7f1;
  background:radial-gradient(ellipse at 94% 0,var(--glow),transparent 58%),var(--base);
  color:var(--ink);min-height:calc(100vh - 60px);padding:clamp(16px,4vw,48px) clamp(12px,4vw,44px)}
.page[data-theme=sand]{--base:#f3ebda;--surface:#fffaf0;--ink:#382d23;--muted:#6d5947;--line:#dbcab0;--accent:#82502f;--wash:#f3dfc5;--glow:#efd1ac}
.page[data-theme=boilernaya][data-palette=warm]{--base:#f5f1eb;--surface:#fffdfa;--ink:#2b2622;--muted:#675a51;--line:#dacdc1;--accent:#834b31;--wash:#eedbcc;--glow:#f3dcc7;color-scheme:light}
.page[data-theme=night],.page[data-theme=boilernaya][data-dark]:not([data-palette=warm]):not([data-palette=nord]),.page[data-theme=boilernaya][data-palette=graphite]{--base:#151b25;--surface:#202b39;--ink:#eef3f8;--muted:#acbbcd;--line:#3a4b60;--accent:#a9d8f4;--wash:#2a435d;--glow:#233f59;color-scheme:dark}
.page[data-theme=night]{--base:#111b23;--surface:#1a2934;--ink:#eef4f3;--muted:#b1c2c7;--line:#36515d;--accent:#a2e3ca;--wash:#235048;--glow:#264b52}
.inner{max-width:1220px;margin:auto} h1,h2,h3,p{margin:0}
header{display:flex;align-items:flex-end;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:24px}
h1{font-size:clamp(36px,6vw,68px);font-weight:680;letter-spacing:-.065em;line-height:1.04}
h2{font-size:22px;letter-spacing:-.025em} h3{font-size:16px;letter-spacing:-.01em;overflow-wrap:anywhere}
.hint,.secondary-text{color:var(--muted);font-size:13px}.digest{color:var(--muted);margin-top:8px}
nav{display:flex;flex-wrap:wrap;gap:7px;margin-bottom:26px}
button,input,select{font:inherit;color:inherit}
button{border:1px solid var(--line);border-radius:11px;padding:8px 13px;background:var(--surface);cursor:pointer}
button:hover{border-color:var(--accent)}button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
button:disabled{opacity:.5;cursor:default}
.primary,.room[aria-pressed=true]{background:var(--wash);color:var(--accent);border-color:var(--accent);font-weight:650}
.room{min-height:40px;border-radius:22px;white-space:nowrap}
.rooms{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:23px 10px}
.room-section{grid-column:span var(--span);min-width:0;container-type:inline-size}
.room-title{display:flex;align-items:center;gap:8px;margin-bottom:9px}
.grid{display:grid;grid-template-columns:repeat(var(--span),minmax(0,1fr));gap:10px}
.widget{min-width:0;background:var(--surface);border:1px solid var(--line);border-radius:17px;padding:13px}
.widget.wide{grid-column:span 2}.widget h3{padding:1px 3px 8px}
.device{display:flex;align-items:center;gap:7px;min-height:48px}
.device+.device{border-top:1px solid var(--line)}
.details{display:flex;flex:1;align-items:center;gap:9px;text-align:left;border:0;background:transparent;padding:4px 2px;min-width:0}
.details div{min-width:0}.device-name{display:block;font-weight:625;overflow-wrap:anywhere}
.glyph{background:var(--wash);color:var(--accent);border-radius:11px;padding:7px;display:grid;place-items:center;flex:none}
.glyph ha-icon{--mdc-icon-size:19px;width:19px;height:19px}
.device .action{padding:6px 9px;min-height:36px;font-size:12px;flex:none}
.actions,.toolbar{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.notice{color:var(--muted);margin-bottom:14px}.notice:empty{display:none}
.edit{margin-bottom:22px;background:var(--surface);border:1px solid var(--line);border-radius:17px;padding:14px}
.edit label{display:grid;gap:3px;min-width:0;color:var(--muted);font-size:13px}
input,select{background:var(--surface);border:1px solid var(--line);border-radius:9px;padding:7px 8px;width:100%;min-height:40px}
.edit .head{margin-bottom:14px}.edit .rows{display:grid;gap:8px;margin:12px 0}
.editor-grid{display:grid;grid-template-columns:2fr 1fr 1fr;gap:8px;margin:10px 0}
.editor-tile{border:1px solid var(--line);border-radius:12px;padding:10px;background:var(--base)}
.editor-tile>summary{cursor:pointer;overflow-wrap:anywhere}
.editor-tile[draggable=true]{cursor:grab}.editor-tile.over{outline:2px solid var(--accent)}
.entity-edit{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto;gap:6px;align-items:end}
.entity-edit .secondary-text{grid-column:1/-1}
.pick-results{display:grid;gap:4px;margin:5px 0}.pick-results button{text-align:left;overflow-wrap:anywhere}
@container(max-width:740px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@container(max-width:510px){.grid{grid-template-columns:1fr}.widget.wide{grid-column:auto}}
@media(max-width:1040px){.rooms{grid-template-columns:repeat(2,minmax(0,1fr))}.room-section[data-span="3"]{grid-column:span 2}}
@media(max-width:590px){.rooms,.editor-grid{grid-template-columns:1fr}.room-section,.room-section[data-span="3"]{grid-column:1}
  .entity-edit{grid-template-columns:minmax(0,1fr) auto}.entity-edit label{grid-column:1/-1}
  header{margin-bottom:17px}nav{margin-bottom:17px}}
`;

function index(collection, key) {
  return Array.isArray(collection) ? Object.fromEntries(collection.map(item => [item[key], item])) : collection || {};
}

class BoilernayaHome extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({mode:"open"});
    this.shadowRoot.innerHTML = `<style>${STYLE}</style><div class="page"><div class="inner"></div></div>`;
    this.page = this.shadowRoot.querySelector(".page");
    this.root = this.shadowRoot.querySelector(".inner");
    this.room = ALL;
    this.open = new Set();
    this.pending = new Set();
    this.root.addEventListener("click", event => this.click(event));
    this.root.addEventListener("input", event => this.input(event));
    this.root.addEventListener("change", event => this.input(event));
    this.root.addEventListener("toggle", ({target}) => {
      if (!target.matches?.("[data-edit-widget]")) return;
      this.open[target.open ? "add" : "delete"](target.dataset.editWidget);
    }, true);
    this.root.addEventListener("dragstart", event => this.dragStart(event));
    this.root.addEventListener("dragover", event => this.dragOver(event));
    this.root.addEventListener("dragleave", ({target}) => target.closest?.("[data-edit-widget]")?.classList.remove("over"));
    this.root.addEventListener("drop", event => this.drop(event));
  }

  setConfig(config) {
    if (JSON.stringify(this.config?.layout) !== JSON.stringify(config.layout)) this.saved = null;
    this.defaults = null;
    this.config = config;
    if (this._hass) this.render();
  }

  getCardSize() { return 12; }

  set hass(hass) {
    const before = this._hass;
    this._hass = hass;
    this.page.toggleAttribute("data-dark", Boolean(hass.themes?.darkMode));
    if (!this.catalog && !this.loading) void this.loadCatalog();
    if (before && !this.draft && this.visible?.some(id => before.states[id] !== hass.states[id])) this.queue();
    if (before?.areas !== hass.areas || before?.devices !== hass.devices || before?.entities !== hass.entities) {
      if (this.catalog && !this.loading && !this.draft) void this.loadCatalog();
    }
  }

  connectedCallback() { this.render(); }
  disconnectedCallback() { cancelAnimationFrame(this.frame); this.frame = 0; }

  async loadCatalog() {
    this.loading = true;
    const h = this._hass;
    const get = async (data, type) => data ?? h.callWS({type}).catch(() => undefined);
    const [areas, devices, entities, ui] = await Promise.all([
      get(h.areas,"config/area_registry/list"), get(h.devices,"config/device_registry/list"),
      get(h.entities,"config/entity_registry/list_for_display"),
      this.palette === undefined ? h.callWS({type:"boilernaya/ui"}).catch(() => undefined) : null,
    ]);
    if (this.palette === undefined) {
      this.palette = ui?.ui?.theme || "auto";
      this.page.dataset.palette = this.palette;
    }
    this.catalog = {
      areas:index(areas,"area_id"), devices:index(devices,"id"),
      entities:entities?.entities ? Object.fromEntries(entities.entities.map(e => [e.ei, {
        area_id:e.ai, device_id:e.di, hidden:e.hb, entity_category:e.ec,
      }])) : index(entities,"entity_id"),
    };
    this.loading = false;
    this.defaults = null;
    if (!this.draft) this.render();
  }

  rooms(widgets = []) {
    const rooms = Object.entries(this.catalog?.areas || {}).map(([id,area]) => [id,area.name]);
    rooms.sort((a,b) => a[1].localeCompare(b[1],"ru"));
    const known = new Set(rooms.map(([id]) => id));
    for (const {room} of widgets) if (room && !known.has(room)) {
      known.add(room); rooms.push([room,room]);
    }
    return [...rooms,["","Без комнаты"]];
  }

  entityRoom(id) {
    const item = this.catalog?.entities[id];
    return item?.area_id || this.catalog?.devices[item?.device_id]?.area_id || "";
  }

  defaultWidgets() {
    const groups = new Map(), states = this._hass?.states || {};
    const system = (this.config?.systems || []).filter(id => states[id]);
    const priority = id => PREFERRED.includes(domainOf(id)) ? PREFERRED.indexOf(domainOf(id)) : 15;
    for (const [id,state] of Object.entries(states)) {
      const room = this.entityRoom(id), item = this.catalog?.entities[id], domain = domainOf(id);
      if (item?.hidden || item?.hidden_by || item?.entity_category || system.includes(id) ||
          (!PREFERRED.includes(domain) && !(domain === "sensor" && room && SENSORS.has(state.attributes?.device_class))))
        continue;
      if (!groups.has(room)) groups.set(room, []);
      groups.get(room).push(id);
    }
    const widgets = [];
    if (system.length) widgets.push({id:"systems",room:"",width:"wide",title:"Бойлерная",entities:system.map(id=>({id}))});
    for (const [room,ids] of groups) {
      const sorted = ids.sort((a,b)=>priority(a)-priority(b) || this.entityName(a).localeCompare(this.entityName(b),"ru"));
      const remaining = [...sorted], chosen = [];
      for (const type of PREFERRED) {
        const first = remaining.findIndex(id => domainOf(id) === type);
        if (first >= 0) chosen.push(remaining.splice(first,1)[0]);
      }
      for (const id of [...chosen,...remaining].slice(0,room ? 8 : 6))
        widgets.push({id,room,width:"normal",title:"",entities:[{id}]});
    }
    return widgets;
  }

  layout() {
    return this.saved || this.config?.layout || (this.defaults ??= {theme:"boilernaya",widgets:this.defaultWidgets()});
  }

  entityName(id) {
    return this._hass?.states[id]?.attributes?.friendly_name || id;
  }

  queue() {
    if (!this.isConnected || this.frame) return;
    this.frame = requestAnimationFrame(() => { this.frame = 0; if (!this.draft) this.render(); });
  }

  note(message = "") {
    this.message = message;
    const el = this.root.querySelector("[role=status]");
    if (el) el.textContent = message;
  }

  render() {
    if (!this._hass || !this.config || !this.catalog) {
      this.root.innerHTML = '<p class="notice">Загружаем комнаты и устройства…</p>';
      return;
    }
    const layout = this.draft || this.layout();
    const rooms = this.rooms(layout.widgets), selected = this.room;
    const visible = selected === ALL ? layout.widgets : layout.widgets.filter(widget => widget.room === selected);
    this.visible = visible.flatMap(widget => widget.entities.map(item => item.id));
    this.page.dataset.theme = Object.hasOwn(THEMES,layout.theme) ? layout.theme : "boilernaya";
    const roomCount = new Set(layout.widgets.map(w=>w.room).filter(Boolean)).size;
    const deviceCount = new Set(layout.widgets.flatMap(w=>w.entities.map(e=>e.id))).size;
    const choose = ([id,name]) => `<button class="room" type="button" data-room="${esc(id)}" aria-pressed="${selected === id}">${esc(name)}</button>`;
    const grouped = rooms.map(([id,name]) => [name,visible.filter(widget=>widget.room === id)])
      .filter(([,widgets]) => widgets.length).sort((a,b)=>b[1].length-a[1].length);
    this.root.innerHTML = `<header><div><h1>Обзор дома</h1>
      ${deviceCount ? `<p class="digest">Комнат: ${roomCount} · Сущностей: ${deviceCount}</p>` : ""}</div>
      ${this._hass.user?.is_admin && !this.draft ? '<button class="primary" data-ui="edit">Настроить обзор</button>' : ""}</header>
      <p class="notice" role="status">${esc(this.message)}</p>
      <nav aria-label="Комнаты">${[[ALL,"Весь дом"],...rooms.filter(([id])=>this.draft || layout.widgets.some(widget=>widget.room===id))].map(choose).join("")}</nav>
      ${this.draft ? this.editor(layout,rooms) : ""}
      ${grouped.length ? `<div class="rooms">${grouped.map(([name,widgets]) => {
        const span = Math.min(3,widgets.reduce((sum,widget)=>sum+(widget.width==="wide"?2:1),0));
        return `<section class="room-section" data-span="${span}" style="--span:${span}">
          <div class="room-title"><h2>${esc(name)}</h2></div>
          <div class="grid">${widgets.map(widget=>this.widget(widget)).join("")}</div></section>`;
      }).join("")}</div>` : '<p class="notice">Здесь появятся выбранные устройства.</p>'}`;
  }

  device(item) {
    const {id} = item, state = this._hass.states[id], a = state?.attributes || {}, type = domainOf(id);
    const mobileName = item.label || a.friendly_name || id;
    const [category, glyph] = DOMAIN[type] || ["Устройство","devices"];
    const status = (state && this._hass.formatEntityState?.(state)) || STATE[state?.state] ||
      (state ? [state.state,a.unit_of_measurement].filter(Boolean).join(" ") : "Недоступно");
    const available = !!state && state.state !== "unavailable" && item.action !== "info";
    const direct = [];
    if (available && TOGGLE.has(type)) direct.push(["toggle",state.state === "on" ? "Выкл." : "Вкл."]);
    if (available && type === "vacuum") {
      if (a.supported_features & 8192) direct.push(["start","Уборка"]);
      if (a.supported_features & 16) direct.push(["return_to_base","На базу"]);
    }
    if (available && type === "cover" && state.state !== "unknown") {
      if (state.state === "closed" && a.supported_features & 1) direct.push(["open_cover","Открыть"]);
      if (state.state === "open" && a.supported_features & 2) direct.push(["close_cover","Закрыть"]);
    }
    if (available && ["button","scene","script"].includes(type)) direct.push([type === "button" ? "press" : "turn_on","Запустить"]);
    return `<div class="device"><button class="details" data-details="${esc(id)}" aria-label="${esc(mobileName)}: подробнее">
      <span class="glyph">${icon(glyph)}</span><div><span class="device-name">${esc(mobileName)}</span>
      <span class="secondary-text">${esc(status || category)}</span></div></button><div class="actions">
      ${direct.map(([action,text])=>`<button class="action" data-service="${action}" data-entity="${esc(id)}"
         aria-label="${esc(mobileName)}: ${text}"${this.pending.has(id) || this.draft ? " disabled" : ""}>${text}</button>`).join("")}</div></div>`;
  }

  widget(widget) {
    return `<article class="widget ${widget.width === "wide" ? "wide" : ""}">${widget.title ? `<h3>${esc(widget.title)}</h3>` : ""}
      ${widget.entities.map(item=>this.device(item)).join("") || '<p class="hint">Добавьте устройство в настройках виджета.</p>'}</article>`;
  }

  editor(layout,rooms) {
    const rows = layout.widgets.map((w,index) => `<details class="editor-tile" data-edit-widget="${esc(w.id)}"${this.open.has(w.id) ? " open" : ""}>
      <summary draggable="true">${esc(w.title || (w.entities[0] && this.entityName(w.entities[0].id)) || "Новый виджет")}</summary>
      <div class="editor-grid">
        <label>Название<input data-prop="title" maxlength="60" value="${esc(w.title)}"></label>
        <label>Комната<select data-prop="room">${options(rooms,w.room)}</select></label>
        <label>Ширина<select data-prop="width">${options([["normal","Одна колонка"],["wide","Две колонки"]],w.width)}</select></label>
      </div>
      <div class="toolbar">
        <button data-ui="move" data-step="-1"${index===0?" disabled":""}>Выше</button>
        <button data-ui="move" data-step="1"${index===layout.widgets.length-1?" disabled":""}>Ниже</button>
        <button data-ui="remove">Удалить виджет</button>
      </div>
      <div class="rows">${w.entities.map((e,i)=>`<div class="entity-edit" data-row="${i}">
        <span class="secondary-text">${esc(this.entityName(e.id))} · ${esc(e.id)}</span>
        <label>Подпись<input data-prop="label" maxlength="60" value="${esc(e.label)}"></label>
        <label>Управление<select data-prop="action">${options([["auto","Кнопки и детали"],["info","Только детали"]],e.action || "auto")}</select></label>
        <div class="toolbar">
          <button data-ui="move-entity" data-step="-1" aria-label="Выше"${i===0?" disabled":""}>↑</button>
          <button data-ui="move-entity" data-step="1" aria-label="Ниже"${i===w.entities.length-1?" disabled":""}>↓</button>
          <button data-ui="remove-entity">Убрать</button>
        </div></div>`).join("")}</div>
      ${w.entities.length < 8 ? '<label>Добавить устройство<input type="search" data-find placeholder="Название или идентификатор"></label><div class="pick-results"></div>' : ""}
    </details>`).join("");
    return `<div class="edit"><div class="head"><h2>Настройка обзора</h2></div>
      <label>Тема<select data-theme-select>${options(Object.entries(THEMES),layout.theme)}</select></label>
      <div class="rows">${rows}</div><div class="toolbar">
        <button data-ui="add" class="primary"${layout.widgets.length>=120?" disabled":""}>Добавить виджет</button>
        <button data-ui="save"${this.saving?" disabled":""}>Сохранить</button>
        <button data-ui="cancel"${this.saving?" disabled":""}>Отмена</button>
      </div></div>`;
  }

  input(event) {
    const el = event.target;
    if (!this.draft || this.saving) return;
    if (el.hasAttribute("data-theme-select")) {
      this.draft.theme = el.value;
      this.page.dataset.theme = el.value;
      return;
    }
    const tile = el.closest("[data-edit-widget]");
    if (!tile) return;
    const widget = this.draft.widgets.find(w=>w.id===tile.dataset.editWidget);
    if (!widget) return;
    if (el.hasAttribute("data-find")) {
      if (event.type !== "input") return;
      const query = el.value.trim().toLowerCase();
      const matches = [];
      if (query) for (const [id,state] of Object.entries(this._hass.states)) {
        const name = state.attributes?.friendly_name || id;
        if (!widget.entities.some(e=>e.id===id) && (name+" "+id).toLowerCase().includes(query))
          matches.push({id,name,local:this.entityRoom(id)===widget.room});
      }
      matches.sort((a,b)=>Number(b.local)-Number(a.local) || a.name.localeCompare(b.name,"ru"));
      tile.querySelector(".pick-results").innerHTML = matches.slice(0,10).map(({id,name})=>
        `<button type="button" data-ui="add-entity" data-entity="${esc(id)}">${esc(name)} <small>${esc(id)}</small></button>`).join("") ||
        (query ? '<span class="hint">Ничего не найдено</span>' : "");
    } else if (el.dataset.prop) {
      const row = el.closest("[data-row]");
      const target = row ? widget.entities[Number(row.dataset.row)] : widget;
      if (target) target[el.dataset.prop] = el.value;
    }
  }

  dragStart(event) {
    const source = event.target.closest("summary")?.closest("[data-edit-widget]");
    if (!source || this.saving) return;
    this.dragged = source.dataset.editWidget;
    event.dataTransfer.setData("text/plain",this.dragged);
    event.dataTransfer.effectAllowed = "move";
  }

  dragOver(event) {
    const row = event.target.closest("[data-edit-widget]");
    if (!this.dragged || !row || this.dragged === row.dataset.editWidget) return;
    event.preventDefault();
    row.classList.add("over");
  }

  drop(event) {
    const row = event.target.closest("[data-edit-widget]");
    if (!row || !this.dragged || !this.draft) return;
    event.preventDefault();
    const entries = this.draft.widgets, from = entries.findIndex(item=>item.id===this.dragged);
    const to = entries.findIndex(item=>item.id===row.dataset.editWidget);
    this.dragged = null;
    if (from>=0 && to>=0) this.move(entries,from,to);
    this.render();
  }

  move(items, from, to) {
    if (to>=0 && to<items.length && from!==to) items.splice(to,0,items.splice(from,1)[0]);
  }

  async save() {
    this.saving = true;
    this.note("Сохраняем обзор…");
    this.render();
    try {
      const url_path = this.config.dashboard;
      const config = await this._hass.callWS({type:"lovelace/config",url_path,force:true});
      const card = (config.views || []).flatMap(view=>view.cards || [])
        .find(item=>item.type==="custom:boilernaya-home" && item.dashboard===url_path);
      if (!card) throw new Error("Панель обзора недоступна для редактирования.");
      if (JSON.stringify(card.layout ?? null)!==this.editBase)
        throw new Error("Другой сеанс уже изменил обзор. Откройте панель заново перед сохранением.");
      const layout = {...this.draft,widgets:this.draft.widgets.filter(widget=>widget.entities.length)};
      card.layout = layout;
      await this._hass.callWS({type:"lovelace/config/save",url_path,config});
      this.saved = layout;
      this.draft = null;
      this.note("Обзор сохранён.");
    } catch (error) {
      this.note(error.message || "Не удалось сохранить обзор.");
    } finally {
      this.saving = false;
      this.render();
    }
  }

  async click(event) {
    const button = event.target.closest("button");
    if (!button || this.saving) return;
    const {details,service,entity,room,ui} = button.dataset;
    if (details) {
      this.dispatchEvent(new CustomEvent("hass-more-info",{detail:{entityId:details},bubbles:true,composed:true}));
      return;
    }
    if (service) {
      if (this.pending.has(entity) || this.draft) return;
      this.pending.add(entity);
      this.note();
      this.render();
      try {
        await this._hass.callService(domainOf(entity),service,{entity_id:entity});
      } catch (error) {
        this.note(error.message || "Команда не выполнена.");
      } finally {
        this.pending.delete(entity);
        this.render();
      }
      return;
    }
    if (room !== undefined) { this.room=room; this.render(); return; }
    if (ui==="edit" && this._hass.user?.is_admin) {
      this.editBase = JSON.stringify(this.saved || this.config.layout || null);
      this.draft = JSON.parse(JSON.stringify(this.layout()));
    } else if (ui==="cancel") {
      this.draft = null;
      this.note();
    } else if (this.draft) {
      if (ui==="save") { await this.save(); return; }
      if (ui==="add") {
        const id = "widget-" + Date.now().toString(36);
        this.draft.widgets.push({id,room:this.room===ALL?"":this.room,title:"",width:"normal",entities:[]});
        this.open.add(id);
      }
      const widgetId = button.closest("[data-edit-widget]")?.dataset.editWidget;
      const n = this.draft.widgets.findIndex(w=>w.id===widgetId), widget=this.draft.widgets[n];
      if (widget) {
        const i = Number(button.closest("[data-row]")?.dataset.row), step=Number(button.dataset.step);
        if (ui==="remove") this.draft.widgets.splice(n,1);
        else if (ui==="move") this.move(this.draft.widgets,n,n+step);
        else if (ui==="add-entity" && widget.entities.length<8) widget.entities.push({id:entity});
        else if (ui==="remove-entity") widget.entities.splice(i,1);
        else if (ui==="move-entity") this.move(widget.entities,i,i+step);
      }
    }
    this.render();
  }
}

if (!customElements.get("boilernaya-home")) customElements.define("boilernaya-home",BoilernayaHome);
