// Separate SVG namespaces keep each tile, preview and dialog independent.
class Li9Card extends HTMLElement {
  static reset(app) {
    app.liCars = new Map();
    app.liDevices = new Map();
  }
  static discover(app) {
    void LiVehicle.discover(app);
  }
  static ids(app, id) {
    return Object.values(app.liDevices?.get(id) || {});
  }
  static catalog(app) {
    return "<h3>Автомобиль</h3>" + LiVehicle.catalogNode(app).outerHTML;
  }
  static defaults(app, covered) {
    const cards = [];
    for (const [id, ids] of app.liDevices || []) {
      const model = app.devices[id]?.model || "";
      if (!/L(?:i)?\s*9(?!\d)/i.test(model) || !app.h.states[ids.battery_level]) continue;
      for (const entity of app.deviceIndex.get(id) || [])
        if (app.entities[entity].platform === "lixiang_auto") covered.add(entity);
      cards.push({ ...this.widget(app, id), id: "li9-" + id });
    }
    return cards;
  }
  static widget(app, id) {
    const ids = app.liDevices?.get(id);
    // Keep a read-only fallback for older clients sharing this HA profile.
    const anchor =
      ids?.battery_level ||
      Object.values(ids || {}).find((k) => k.startsWith("sensor.")) ||
      "sensor.li9_demo";
    return {
      li9: id,
      width: "wide",
      height: 4,
      room: app.roomOf(anchor),
      title: "Li 9",
      entities: [{ id: anchor, label: id === "demo" ? "Li 9 · Демо" : "Li 9", action: "info" }]
    };
  }
  static refresh(app) {
    app.page.querySelectorAll("dom-li9").forEach((host) => host.update());
  }
  static tile(app, w, style, handles, preview) {
    const { width, height } = app.placed.get(w.id) || dimensions(w, app.cols);
    const size = width + "x" + height;
    const layout = preview
      ? `;min-height:0;height:calc(${height} * var(--row) + ${height - 1} * var(--gap));width:${width === 1 ? "49%" : "100%"};margin:auto`
      : "";
    return `<article data-widget="${esc(w.id)}" data-kind="li9" style="${style}${layout};padding:0;background:none;box-shadow:none">
      <dom-li9 data-car="${esc(w.li9)}" data-size="${size}" ${app.draft ? "inert" : ""} style="display:block;width:100%;height:100%"></dom-li9>${handles}</article>`;
  }
  static editor(app, w, rooms, opt, pos) {
    const sizes = ["1x1", "1x2", "2x1", "2x2", "2x3", "2x4"];
    const spans = Array.from({ length: app.cols - pos.width + 1 }, (_, i) => [String(i + 1), String(i + 1)]);
    app.showSheet(
      "widget",
      w.li9 === "demo" ? "Li 9 · Демо" : "Li 9",
      `<div class="preview">${app.tile(w, true)}</div>
      ${w.li9 === "demo" ? "<small>Тестовые данные. Команды не отправляются в автомобиль.</small>" : ""}
      <div class="form">
      ${opt(
        "carSize",
        "Размер",
        sizes.map((s) => [s, s.replace("x", " × ")]),
        pos.width + "x" + pos.height
      )}
      ${opt(
        "room",
        "Комната",
        rooms.map((id) => [id, app.roomName(id)]),
        w.room
      )}
      ${opt("x", "Колонка", spans, pos.x + 1)}
      <label>Строка<input type="number" min="1" max="501" data-prop="y" value="${pos.y + 1}"></label></div>
      <label><span><input type="checkbox" data-prop="favorite" ${w.favorite ? "checked" : ""}> В избранном</span></label>
      <div class="row spread"><button data-ui="remove">Удалить</button><button data-ui="clone">Копия</button><button class="primary" data-ui="close">Готово</button></div>`
    );
  }
  connectedCallback() {
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this.update();
    if (!this.dataset.size && !this.view.car.demo) {
      this.onReturn = () => {
        if (this.closest("dialog")?.open) void this.view.car.requestStatus();
      };
      document.addEventListener("visibilitychange", this.onReturn);
      window.addEventListener("boilernaya-foreground", this.onReturn);
    }
  }
  disconnectedCallback() {
    document.removeEventListener("visibilitychange", this.onReturn);
    window.removeEventListener("boilernaya-foreground", this.onReturn);
    this.view?.dispose();
    this.view = null;
  }
  update() {
    if (!this.isConnected) return;
    const app = this.getRootNode().host;
    const car = LiVehicle.get(app, this.dataset.car);
    if (this.view?.car !== car || this.view.size !== this.dataset.size) {
      this.view?.dispose();
      this.view = li9View(this, app, car, symbols);
      car.views.add(this.view);
    }
    this.view.sync();
    if (!this.dataset.size) void car.loadHistory();
  }
  back() {
    return this.view?.back();
  }
}
if (!customElements.get("dom-li9")) customElements.define("dom-li9", Li9Card);

function li9View(host, app, car, sharedIcons) {
  const root = host.shadowRoot,
    size = host.dataset.size;
  const symbols = { ...sharedIcons };
  function icon(key) {
    return `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${symbols[key] || symbols.rooms}"/></svg>`;
  }
  root.innerHTML = `<style>${STYLE}${LI9_STYLE}</style><div class="page" data-motion="off">
 <div id="symbolsForCar" style="height:0;width:0;position:absolute;pointer-events:none"></div>
 <main></main><div class="message" aria-live="polite"></div></div>`;
  const main = root.querySelector("main"),
    page = root.querySelector(".page");
  const storeKey = car.storeKey;
  let screenId = Number(host.dataset.tab) || 0,
    rails = true,
    color = 0,
    seats = 2,
    wheels = 1;
  let live,
    limit,
    plug,
    lights,
    locked,
    temp,
    ac,
    artKey = "",
    last = "",
    lastCabin = "",
    look = "",
    limitHelp = false,
    initial = true;
  let position = 18,
    test = false,
    sample = 0;
  const metrics = [
    ["Заряд", "%", 40, 80],
    ["Напряжение", "В", 220, 240],
    ["Ток", "А", 0, 40],
    ["Мощность", "кВт", 0, 8]
  ];
  const tm = () => live.time(position);
  const fmt = (n) => (n == null ? "—" : String(Math.round(n * 10) / 10).replace(".", ","));
  const eta = () => live.eta;
  const chargeText = () => (live.eta ? "Ещё " + eta() : "");
  const until = () => [limit != null ? "До " + limit + "%" : "", eta()].filter(Boolean).join(" · ");
  const powerText = () => fmt(metrics[3][4][18]);
  const allowed = (key, capability) => (capability && !car.pending.has(key) ? "" : "disabled");
  const events = [],
    bound = [];
  // Bind functions after DOM reconciliation. Inline scripts are blocked in the WebView.
  function on(event, fn) {
    events.push([event, fn]);
    return "data-bind-" + event + '="' + (events.length - 1) + '"';
  }
  function bindEvents() {
    for (const [el, type] of bound) el["on" + type] = null;
    bound.length = 0;
    for (const event of new Set(events.map(([event]) => event))) {
      const attr = "data-bind-" + event;
      for (const el of main.querySelectorAll("[" + attr + "]")) {
        bound.push([el, event]);
        el["on" + event] = events[+el.getAttribute(attr)][1];
      }
    }
  }
  function toggleOption(key) {
    if (key === "rails") rails = !rails;
    if (key === "antiChrome") antiChrome = !antiChrome;
    if (key === "plug" || key === "lights") return car.change(key, !live[key]);
    draw();
  }
  function toggleLock() {
    if (live.canLock) void car.change("locked", !locked);
  }
  function powerClimate() {
    void car.change("ac", !ac);
  }
  function setTemperature(d) {
    void car.change("temp", temp + d);
  }
  function toggleSteering() {
    void car.change("wheel", !wheelHot);
  }
  function setLimit(n) {
    if (n !== limit) void car.change("limit", n);
  }
  function quickHeat(i) {
    direction[i] = 1;
    void car.change("seat" + i, (Math.max(0, chairLevels[i]) + 1) % 4);
  }
  function go(k) {
    if (size) {
      if (app.draft || app.sheet.open) return;
      app.showSheet(
        "li9",
        car.demo ? "Li 9 · Демо" : "Li 9",
        `<style>
      .page.home-client dialog:has(dom-li9[data-tab]){padding:0;border:0;width:min(470px,100vw);height:100dvh;max-height:100dvh;border-radius:0;background:linear-gradient(145deg,var(--g1),var(--bg) 49%,var(--g3))!important;background-color:var(--bg)!important;backdrop-filter:none}
      .page.home-client dialog:has(dom-li9[data-tab]) section{gap:0}
      .page.home-client dialog:has(dom-li9[data-tab]) .spread{padding:4px 15px 0}
      .page.home-client dialog:has(dom-li9[data-tab]) .spread h2{font-family:BoilernayaLi9,Dom,Inter,system-ui,sans-serif;font-size:15px;color:var(--muted)}
      .page.home-client dialog:has(dom-li9[data-tab]) .spread button{min-height:36px;width:36px}
      </style><dom-li9 data-car="${esc(car.id)}" data-tab="${k}"></dom-li9>`
      );
      void car.requestStatus();
      return;
    }
    screenId = k;
    compare = zoom = false;
    draw();
    app.sheet.scrollTop = 0;
    if (k === 1 || k === 0) void car.loadHistory();
  }

  Object.assign(symbols, {
    battery: "M2 7h17v10H2zM22 10v4M5 10v4m3-4v4m3-4v4",
    fuel: "M3 21h12M5 21V4h9v17M5 11h9m0 1q3 0 3 3v2a2 2 0 0 0 4 0V9l-4-4m1 2v3h3",
    tyre: "M4 17Q0 11 6 5M20 17Q24 11 18 5M4 17L6 20H18L20 17M12 7v6M12 16v.5",
    plot: "M3 3v17h18M6 15l4-5 4 2 6-7"
  });

  let antiChrome = false,
    matte = false,
    model = 0,
    compare = false,
    barPos = 50,
    zoom = false;
  const paints = [
    "#fafafa",
    "#b9bec5",
    "#59595b",
    "#171717",
    "#d0b896",
    "#225553",
    "#5c244c",
    "#5a89af",
    "#979394"
  ];
  const names = [
    "Белый жемчуг",
    "Серебристый",
    "Серый",
    "Чёрный",
    "Золотистый",
    "Зелёный",
    "Фиолетовый",
    "Голубой",
    "Тёплый серый"
  ];
  const photos = ["li9-pearl.png", "li9-satin.png", "li9-battery.png", "li9-gloss.png"].map(li9Image);
  const catalogs = Array.from({ length: 9 }, (_, i) => li9Image("li9-look-" + i + ".webp"));
  function rim(design, finish) {
    const url = design ? li9Image("li9-wheel.jpg") : catalogs[0];
    const coords = design ? [-1062, -662, 55, 76, 0] : [-355.6, -364, 37.9, 54, 0];
    const [x, y, w, h, t] = coords;
    return `<g id="rim${design}"><clipPath id="crop${design}"><circle r="99"/></clipPath><circle r="103" fill="#141414"/><g clip-path="url(#crop${design})"><image width="${design ? 1920 : 807}" height="${design ? 998 : 538}" href="${url}" transform="rotate(${t}) scale(${99 / w} ${99 / h}) translate(${x} ${y})" style="filter:grayscale(1) brightness(${finish ? 0.55 : 1.13})"/></g><circle r="98" stroke="${finish ? "#737373" : "#c6c6c6"}" stroke-width="2.1" fill="none"/></g>`;
  }

  function rememberLook() {
    const cfg = { antiChrome, rails, barPos, matte, color, wheels, model, seats };
    look = JSON.stringify(cfg);
    if (look === car.appearance) return;
    car.appearance = look;
    try {
      localStorage.setItem(storeKey, look);
    } catch {}
    for (const other of car.views) if (other.car === car && other !== view) other.sync();
  }
  try {
    const saved = JSON.parse(localStorage.getItem(storeKey));
    if (saved) {
      const choice = (v, high, fallback) => (Number.isInteger(v) && v >= 0 && v <= high ? v : fallback);
      if (typeof saved.antiChrome === "boolean") antiChrome = saved.antiChrome;
      if (typeof saved.rails === "boolean") rails = saved.rails;
      if (typeof saved.matte === "boolean") matte = saved.matte;
      barPos = choice(saved.barPos, 100, 50);
      color = choice(saved.color, 8, 0);
      wheels = choice(saved.wheels, 1, wheels);
      model = choice(saved.model, 1, 0);
      seats = choice(saved.seats, 2, seats);
    }
  } catch {}
  function roofLine(x, near) {
    const p = near
      ? [
          [975, 212],
          [1025, 187],
          [1060, 177],
          [1110, 166],
          [1170, 156],
          [1230, 149],
          [1330, 140],
          [1420, 135],
          [1510, 133]
        ]
      : [
          [675, 173],
          [726, 156],
          [800, 139],
          [890, 125],
          [975, 116],
          [1060, 110],
          [1130, 107],
          [1230, 105],
          [1400, 109]
        ];
    for (let i = 1; i < p.length; i++) {
      let [a, b] = p[i - 1],
        [c, d] = p[i];
      if (x <= c) return b + ((x - a) * (d - b)) / (c - a);
    }
    return p.at(-1)[1];
  }
  function barMatrix(front) {
    const t = (barPos - 50) / 50;
    const x = front ? 1115 + 68 * t : 1373 + 62 * t;
    const u = x - (front ? 303 : 283);
    const y = roofLine(x, true) + 2,
      v = roofLine(u, false) + 2;
    return `matrix(${(x - u) / 300} ${(y - v) / 300} 0 ${front ? 1 : 0.94} ${u} ${v})`;
  }
  function roofBars() {
    return `<g id="bars">
 <defs>
 <linearGradient id="topBar" x2="0" y2="1"><stop stop-color="#74777c"/><stop offset=".18" stop-color="#474a4c"/><stop offset=".65" stop-color="#202123"/><stop offset="1" stop-color="#101113"/></linearGradient>
 <linearGradient id="boot"><stop stop-color="#161719"/><stop offset=".33" stop-color="#35373a"/><stop offset=".64" stop-color="#26272a"/><stop offset="1" stop-color="#111214"/></linearGradient>
 <g id="cross">
 <path d="M-19 2L22 1 314 1 304 11 67 11Z" fill="#060608" opacity=".55" style="filter:blur(4px)"/>
 <path d="M-18 2Q-10-33 12-36L39-31Q7-27 21 3Z" fill="#121315" stroke="#1b1b1d" stroke-width="2"/>
 <path d="M-16-2Q-7-35 18-38C75-44 229-44 277-38Q300-36 311-14L312-3 282-6Q274-23 255-23C201-28 97-28 32-24Q13-24 13-9Z" fill="url(#topBar)" stroke="#101214" stroke-width="2"/>
 <path d="M-6-21Q0-34 20-37C79-43 227-43 278-37Q292-36 300-29" stroke="#93969a" stroke-width="2.3" opacity=".82" fill="none"/>
 <path d="M248-37Q266-40 283-36Q306-33 320 0Q306 6 280 3Q278-23 248-37Z" fill="url(#boot)" stroke="#131416" stroke-width="1.8"/>
 <path d="M278 3L280-2 318-4 322 1Q294 7 278 3Z" fill="#0c0c0c"/>
 <path d="M263-34Q285-28 289-7" stroke="#797b7c" opacity=".54" stroke-width="2" fill="none"/>
 </g></defs>
 <use id="rackB" href="#cross" transform="${barMatrix(false)}"/>
 <use id="rackF" href="#cross" transform="${barMatrix(true)}"/>
 </g>`;
  }
  function rackMove(v) {
    barPos = Number(v);
    artKey = artworkState();
    for (const front of [true, false]) {
      const node = root.getElementById(front ? "rackF" : "rackB");
      if (node) node.setAttribute("transform", barMatrix(front));
    }
    root.getElementById("rackDesc").textContent = barPos + " %";
    rememberLook();
  }
  function optics() {
    return `<defs>
 <clipPath id="strip"><path d="M97 461C132 491 334 507 564 480L563 501Q364 522 140 497L100 483Z"/></clipPath>
 <clipPath id="fogs"><path d="M55 540L74 547V619L55 613ZM456 575L500 572Q516 572 521 590V653H456Z"/></clipPath>
 <radialGradient id="lens"><stop stop-color="#fff"/><stop offset=".28" stop-color="#fffbe4"/><stop offset=".76" stop-color="#ffe4ab" stop-opacity=".45"/><stop offset="1" stop-color="#ffdf92" stop-opacity="0"/></radialGradient></defs>
 <g clip-path="url(#strip)" stroke="#fff9e6" fill="none" stroke-linecap="round">
 <path d="M102 470Q108 480 126 484C186 497 301 503 374 503Q450 502 558 491" stroke-width="13" opacity=".76"/>
 <path d="M102 470Q108 480 126 484C186 497 301 503 374 503Q450 502 558 491" stroke-width="5.8" stroke="#fff"/>
 </g>
 <g clip-path="url(#fogs)">
 <ellipse cx="505" cy="593" rx="33" ry="29" fill="url(#lens)"/>
 <ellipse cx="68" cy="567" rx="18" ry="29" fill="url(#lens)"/>
 <path d="M484 630l29-1M59 591l12 6" stroke="#fff6d5" stroke-width="5" stroke-linecap="round"/>
 </g>`;
  }
  function toneMap(knots, x) {
    let prev = knots[0];
    for (let i = 1; i < knots.length; i++) {
      const cur = knots[i];
      if (x <= cur[0]) return prev[1] + ((cur[1] - prev[1]) * (x - prev[0])) / (cur[0] - prev[0]);
      prev = cur;
    }
    return prev[1];
  }
  function material() {
    const pigment = paints[color]
      .slice(1)
      .match(/../g)
      .map((c) => parseInt(c, 16));
    const light = [0, 1, 4, 8].includes(color);
    const target = color === 3 ? [22, 22, 22] : pigment;
    const matteLight = [
      [0, 0.03],
      [54, 0.26],
      [112, 0.62],
      [151, 0.79],
      [180, 0.864],
      [205, 0.936],
      [228, 0.978],
      [255, 1.02]
    ];
    const clearLight = [
      [0, 0.02],
      [52, 0.18],
      [116, 0.5],
      [154, 0.7],
      [181, 0.792],
      [198, 0.888],
      [218, 0.99],
      [255, 1.06]
    ];
    const matteDark = [
      [0, 0.035],
      [7, 0.31],
      [15, 0.52],
      [29, 0.76],
      [45, 0.94],
      [58, 1.04],
      [76, 1.14],
      [99, 1.29],
      [153, 1.54],
      [255, 1.79]
    ];
    const clearDark = [
      [0, 0.01],
      [8, 0.29],
      [14, 0.45],
      [24, 0.675],
      [36, 0.909],
      [48, 1.025],
      [65, 1.13],
      [95, 1.22],
      [180, 1.5],
      [255, 1.7]
    ];
    const curve = light ? (matte ? matteLight : clearLight) : matte ? matteDark : clearDark;
    const satin = [
      [0, 0],
      [35, 0],
      [55, 0.023],
      [80, 0.066],
      [100, 0.099],
      [155, 0.13],
      [255, 0.25]
    ];
    const gloss = [
      [0, 0],
      [35, 0],
      [49, 0.021],
      [60, 0.071],
      [78, 0.174],
      [101, 0.37],
      [157, 0.56],
      [255, 0.84]
    ];
    const spec = light
      ? matte
        ? [
            [0, 0],
            [209, 0],
            [255, 0.07]
          ]
        : [
            [0, 0],
            [190, 0],
            [210, 0.065],
            [234, 0.3],
            [255, 0.7]
          ]
      : matte
        ? satin
        : gloss;
    const strengths = Array.from({ length: 129 }, (_, i) => {
      const l = (i * 255) / 128;
      return [toneMap(curve, l), toneMap(spec, l)];
    });
    return target
      .map((value, i) => {
        const values = strengths.map(([shade, highlight]) =>
          Math.min(1, ((value * shade) / 255) * (1 - highlight) + highlight).toFixed(4)
        );
        return "<feFunc" + "RGB"[i] + ' type="table" tableValues="' + values.join(" ") + '"/>';
      })
      .join("");
  }
  function lacquer() {
    const bright = [0, 1, 4].includes(color);
    return `<g id="lacquer" opacity="${matte ? 0 : 1}" clip-path="url(#body)" pointer-events="none">
 <defs>
 <linearGradient id="hoodStrip" x1="0" x2="1" y1="0" y2="0">
 <stop stop-color="#fff" stop-opacity="0"/><stop offset=".31" stop-color="#fff" stop-opacity=".96"/><stop offset=".74" stop-color="#fff" stop-opacity=".33"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
 </linearGradient>
 <linearGradient id="glassWall" x1="0" x2=".09" y1="0" y2="1">
 <stop stop-color="#f8fcff" stop-opacity=".69"/><stop offset=".33" stop-color="#fbfcff" stop-opacity=".33"/><stop offset="1" stop-color="#fff" stop-opacity=".02"/>
 </linearGradient>
 <linearGradient id="softReflection" x1="0" x2=".1" y1="0" y2="1">
 <stop stop-color="#fff" stop-opacity="0"/><stop offset=".85" stop-color="#fff" stop-opacity=".32"/><stop offset=".97" stop-color="#fff" stop-opacity=".77"/><stop offset="1" stop-color="#fff" stop-opacity=".03"/>
 </linearGradient>
 <linearGradient id="topShine" x1="0" x2="1" y1="0" y2="0">
 <stop stop-color="#fff" stop-opacity="0"/><stop offset=".3" stop-color="#fff" stop-opacity=".65"/><stop offset=".62" stop-color="#fff" stop-opacity=".18"/><stop offset=".84" stop-color="#fff" stop-opacity=".53"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
 </linearGradient>
 </defs>
 <g opacity="${bright ? 0.82 : 0.55}">
 <path d="M118 438C173 383 332 351 446 350Q321 360 254 384Q191 404 118 438" fill="url(#hoodStrip)" opacity=".51"/>
 <path d="M363 474C437 422 544 396 701 379L741 381Q576 401 473 441L387 474Z" fill="url(#hoodStrip)" opacity=".35"/>
 <path d="M384 465Q482 405 712 380Q479 412 384 465Z" fill="url(#hoodStrip)" opacity=".75"/>
 <path d="M481 482C551 436 682 413 809 393Q607 442 567 479Z" fill="url(#glassWall)" opacity=".23"/>
 <path d="M116 465Q194 482 371 479" stroke="url(#hoodStrip)" stroke-width="4" fill="none" opacity=".53"/>
 <path d="M632 471C870 438 1024 419 1278 385L1491 356L1642 333Q1505 364 1273 390C1040 419 876 445 632 471Z" fill="url(#topShine)" opacity=".95"/>
 <path d="M585 529C758 502 890 479 1044 458C1213 435 1350 411 1420 438Q1363 422 1243 439C1110 458 879 485 585 529" fill="url(#topShine)" opacity=".95"/>
 <path d="M618 522C787 489 1006 438 1327 417Q1372 416 1413 434Q1342 408 1138 447L761 498Z" fill="url(#softReflection)" opacity=".34"/>
 <path d="M918 621C991 613 1198 593 1385 553C1350 566 1105 606 918 621Z" fill="url(#topShine)" opacity=".76"/>
 <path d="M575 731Q620 508 763 493C630 515 600 696 575 731" fill="url(#glassWall)" opacity=".46"/>
 <path d="M1443 474Q1508 399 1594 446Q1510 411 1443 474Z" fill="url(#hoodStrip)" opacity=".46"/>
 <path d="M281 556Q355 573 454 555L517 557L484 563Q376 584 281 556Z" fill="url(#hoodStrip)" opacity=".54"/>
 </g></g>`;
  }
  function carDef() {
    const channels = material();

    const layer = (source, key, d, style = "") =>
      `<clipPath id="${key}"><path clip-rule="evenodd" d="${d}"/></clipPath><g clip-path="url(#${key})"><use class="${key === "body" || key === "mirrors" ? "coatSource" : ""}" href="#${source}" style="${style}"/></g>`;
    const light = [0, 1, 4, 8].includes(color);
    const bodyLayer = coatSource();

    const panels =
      "M26 535L56 498L100 462Q211 318 448 344Q566 370 842 387C946 236 939 205 1066 175Q1225 133 1548 132L1498 99 1614 123 1610 180 1677 299 1736 325 1730 651 1636 667C1656 416 1448 378 1407 681L849 750C885 484 629 448 595 797L478 797Q422 786 380 784L106 753 30 740Z M879 388C980 221 985 203 1120 189Q1420 151 1497 176Q1527 184 1593 291Q1609 312 1588 316L1021 381 1012 397 879 406Z M1574 179L1599 155 1676 301 1660 296Z M95 451Q134 511 644 460Q650 539 171 515Q83 510 95 451Z M54 534L79 543 80 620 153 637 153 612 302 627 302 648 455 651 452 571 521 569 530 746 70 749Z M1659 342L1711 334 1711 363 1672 359Z M830 467L871 458 878 477 839 486Z M245 463l11-8 29 1-13 9Z";
    const mirrors =
      "M917 386Q918 357 954 332Q978 324 1009 341Q1033 355 1029 382L981 386Z M455 337Q451 288 496 282L516 288Z";
    const cutout = "M1513 346H1585L1640 415 1685 550 1717 684 1762 703V785H1641L1630 555 1588 447 1513 421Z";
    const trim =
      "M1529 388Q1529 366 1549 364L1571 372Q1591 375 1609 403Q1659 475 1668 593C1679 682 1709 722 1755 731V751C1660 734 1659 638 1643 557Q1633 482 1597 434L1560 408Q1533 417 1529 388Z";
    const cabin =
      "M754 349L793 305 789 235 893 232 899 312 843 364 798 365Z M982 335L1000 315 999 250 1096 246 1096 367 1032 377 1025 355Z";
    return `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
<image id="pearl" href="${photos[0]}" width="1752" height="897"/>
<image id="satin" href="${photos[1]}" width="1754" height="897"/>
<image id="gloss" href="${photos[3]}" width="1754" height="897"/>
<filter id="paint" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/><feComponentTransfer>${channels}</feComponentTransfer></filter>
<radialGradient id="ground"><stop stop-color="#070707" stop-opacity=".6"/><stop offset="1" stop-color="#090909" stop-opacity="0"/></radialGradient>
${rim(0, wheels)}${rim(1, wheels)}
<g id="base"><use href="#satin"/><g clip-path="url(#exclude)"><use href="#gloss"/></g></g>
<clipPath id="exclude"><path clip-rule="evenodd" d="M0 0H1820V905H0Z ${cutout}"/></clipPath>
<g id="car">
<ellipse transform="rotate(-4 859 768)" cx="859" cy="768" rx="872" ry="116" fill="url(#ground)"/>
<ellipse cx="727" cy="859" rx="229" ry="29" fill="url(#ground)"/>
${puddleLights()}
<use href="${light ? "#pearl" : "#satin"}"/>
${layer(bodyLayer, "body", panels, "filter:url(#paint)") + layer(bodyLayer, "mirrors", mirrors, "filter:url(#paint)")}
${lacquer()}
${layer(seats ? "gloss" : "satin", "interior", cabin, seats === 1 ? "filter:saturate(.38) brightness(.63)" : "")}
${metalwork()}${welcome()}
<use href="#rim${model}" transform="translate(744 720) rotate(6) scale(.816 1.18)"/>
<use href="#rim${model}" transform="translate(1541 632) rotate(6) scale(.77 1.12)"/>
${rails ? roofBars() : ""}
${plug ? layer("gloss", "lead", trim) + '<path d="M1751 740Q1788 752 1871 736" stroke="#262629" stroke-width="19" fill="none"/><path d="M1751 735Q1788 747 1871 731" stroke="#505053" stroke-width="3" fill="none"/>' : ""}
</g></defs></svg>`;
  }
  function photo() {
    return '<svg class="photo" viewBox="-98 4 1960 966" preserveAspectRatio="xMidYMid meet"><use href="#car"/></svg>';
  }
  function artworkState() {
    return [rails, barPos, matte, color, wheels, model, seats, lights, plug, antiChrome].join(",");
  }
  function coatSource() {
    return [0, 1, 4, 8].includes(color) ? "pearl" : matte ? "satin" : "base";
  }
  function flipCoat(button) {
    matte = !matte;
    rememberLook();
    button.classList.toggle("off", !matte);
    button.setAttribute("aria-checked", matte);
    const source = "#" + coatSource();
    root.querySelectorAll("#car .coatSource").forEach((el) => {
      if (el.getAttribute("href") !== source) el.setAttribute("href", source);
    });
    root.querySelector("#paint feComponentTransfer").innerHTML = material();
    root.getElementById("lacquer").setAttribute("opacity", matte ? 0 : 1);
    artKey = artworkState();
  }

  let doorProgress = 0,
    rideFrame = 0;
  function metalwork() {
    const trim = [
      [
        "M886 387C1004 187 992 202 1210 181Q1390 158 1481 171C1524 176 1535 209 1589 284Q1608 307 1586 311L1027 377",
        9
      ],
      ["M880 389L920 386M883 397L1016 383", 7],
      ["M898 716Q1032 690 1390 646", 8],
      ["M60 630Q88 649 153 654M302 667Q388 675 523 668", 6],
      ["M76 739Q295 752 432 781", 8],
      ["M918 379L1025 380", 5]
    ];
    return antiChrome
      ? `<g fill="none" stroke-linecap="round" stroke-linejoin="round">${trim.map(([d, w]) => `<path d="${d}" stroke="#111215" stroke-width="${w + 3}"/><path d="${d}" stroke="#383a3d" stroke-width="${w}"/><path d="${d}" stroke="#888b8e" stroke-width="${w * 0.23}" transform="translate(0 ${-w * 0.36})"/>`).join("")}</g>`
      : "";
  }
  function welcome() {
    const glass =
      "M471 347C585 255 608 195 667 194Q824 199 946 225L838 381Q612 366 471 347Z M909 365Q976 270 991 249Q1026 206 1104 202L1116 359 1034 372C1045 313 926 300 915 377Z M1150 196L1312 179 1348 333 1175 352Z M1327 178Q1464 164 1495 182Q1526 200 1580 290Q1591 305 1570 308L1362 331Z";
    const finish = color === 3 ? "#494949" : paints[color];
    return `<defs>
<clipPath id="windowGlass"><path d="${glass}"/></clipPath>
<radialGradient id="warmLights" cx=".49" cy=".28" r=".65"><stop stop-color="#ffe2aa" stop-opacity=".68"/><stop offset=".45" stop-color="#ffce88" stop-opacity=".39"/><stop offset="1" stop-color="#ea8021" stop-opacity="0"/></radialGradient>
<linearGradient id="gripPaint" x2="0" y2="1"><stop stop-color="#ededeb"/><stop offset=".26" stop-color="${finish}"/><stop offset=".76" stop-color="${finish}"/><stop offset="1" stop-color="#353636"/></linearGradient>
<radialGradient id="roadLight"><stop stop-color="#fff5c9" stop-opacity=".39"/><stop offset="1" stop-color="#fff3d4" stop-opacity="0"/></radialGradient>
</defs>
<g id="outside" opacity="${lights || !locked ? 1 : 0}">
${optics()}
<path d="M1672 347L1703 342" stroke="#ff4738" stroke-linecap="round" stroke-width="7"/>
<ellipse cx="1690" cy="346" rx="43" ry="15" fill="#ed3735" style="filter:blur(16px)" opacity=".55"/>
<ellipse cx="506" cy="592" rx="57" ry="50" fill="url(#roadLight)"/>
<ellipse cx="65" cy="573" rx="26" ry="36" fill="url(#roadLight)"/>
</g>
<g id="inside" opacity="${locked ? 0 : 1}">
<g clip-path="url(#windowGlass)" style="mix-blend-mode:screen">
<ellipse cx="791" cy="333" rx="128" ry="105" fill="url(#warmLights)" opacity=".19"/>
<ellipse cx="1044" cy="324" rx="115" ry="95" fill="url(#warmLights)" opacity=".34"/>
<ellipse cx="1242" cy="289" rx="131" ry="102" fill="url(#warmLights)" opacity=".23"/>
<ellipse cx="1434" cy="274" rx="110" ry="89" fill="url(#warmLights)" opacity=".125"/>
<path d="M1035 218l31 -10M1219 198l23 -3M1404 180l26 -1" stroke="#ffe0ab" stroke-linecap="round" stroke-width="9" style="filter:blur(7px)" opacity=".37"/>
<path d="M1035 218l31 -10M1219 198l23 -3M1404 180l26 -1" stroke="#fff3d4" stroke-linecap="round" stroke-width="3" opacity=".48"/>
<path d="M1161 347L1342 327M1370 322L1557 300" stroke="#ffd398" stroke-linecap="round" stroke-width="3.1" opacity=".23" style="filter:blur(2px)"/>
</g></g>
${handles()}`;
  }

  function extendHandle(p) {
    return "translate(" + p * 14.5 + " " + p * 4.4 + ") scale(" + (1 + p * 0.018) + ")";
  }
  const handlePositions = [[1122, 431], [1416, 398]];

  function puddleLights() {
    // Tyre contact points in the source photograph. Project each lamp onto
    // the same plane, a little outboard of the wheels, behind the body layer.
    const slope = (777 - 877) / (1505 - 720);
    const angle = Math.atan(slope) * 180 / Math.PI;
    return `<defs>
<radialGradient id="puddle">
  <stop stop-color="#fffcef" stop-opacity=".73"/>
  <stop offset=".23" stop-color="#fff7df" stop-opacity=".54"/>
  <stop offset=".54" stop-color="#ffedc9" stop-opacity=".21"/>
  <stop offset=".82" stop-color="#ffe4af" stop-opacity=".05"/>
  <stop offset="1" stop-color="#ffe4af" stop-opacity="0"/>
</radialGradient>
</defs>
<g id="welcomeGlow" opacity="${locked ? 0 : 1}">
${handlePositions.map(([x], index) => {
      const scale = index === 0 ? 1 : 0.9;
      const cx = x + 61 * scale;
      const cy = 877 + (cx - 720) * slope + 36 * scale;
      return `<g transform="translate(${cx} ${cy}) rotate(${angle}) scale(${scale})">
        <ellipse rx="254" ry="81" fill="url(#puddle)" opacity=".37"/>
        <ellipse rx="166" ry="45" fill="url(#puddle)"/>
      </g>`;
    }).join("")}
</g>`;
  }

  function handles() {
    return `<defs>
<linearGradient id="frameDepth" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#42464a"/><stop offset=".25" stop-color="#131416"/><stop offset=".83" stop-color="#252526"/><stop offset="1" stop-color="#55585d"/></linearGradient>
<radialGradient id="underLED" cy="0" r="1">
  <stop stop-color="#fffdf3" stop-opacity=".72"/>
  <stop offset=".42" stop-color="#fff6d8" stop-opacity=".24"/>
  <stop offset="1" stop-color="#ffe5aa" stop-opacity="0"/>
</radialGradient>
</defs>
${handlePositions
  .map(
    ([x, y]) => `<g transform="translate(${x} ${y}) rotate(-7)">
<g class="recess" opacity="${locked ? 0 : 1}">
<rect x="-30" y="-8" width="60" height="16" rx="5.6" fill="#141518" stroke="#525255" stroke-width="1"/>
<path d="M-26 -6 H26Q30 -6 30 -1L43 4 41 11H-17L-28 4Z" fill="url(#frameDepth)"/>
<path d="M-27 -6l14 3.8M20 -6l14 3.8" stroke="#acb0b3" stroke-width="1.5"/>
<path d="M-24 8H22" stroke="#101214" stroke-width="2.6" opacity=".8"/>
</g>
<g class="grip" transform="${extendHandle(locked ? 0 : 1)}" opacity="${locked ? 0 : 1}">
<rect x="-29" y="-6.9" width="57.5" height="13.8" rx="4" fill="url(#gripPaint)" stroke="#343538" stroke-width="1.25"/>
<path d="M-25 -5h45" stroke="#fff" opacity=".65" stroke-linecap="round" stroke-width="1.6"/>
<path d="M-21 -1h5" stroke="#707171" opacity=".7" stroke-width="1.4"/>
<path d="M-18 8H18L34 38H-34Z" fill="url(#underLED)" opacity=".66"/>
<path d="M-15 7H16" stroke="#fff8d8" stroke-width="3" stroke-linecap="round"/>
<path d="M-13 9H14" stroke="#fff" stroke-width="5" stroke-linecap="round" style="filter:blur(2px)"/>
</g></g>`
  )
  .join("")}`;
  }

  function lockText() {
    if (car.pending.has("locked")) return "Проверяем…";
    if (!live.canLock) return "Замок · —";
    return icon(locked ? "lock" : "open") + (locked ? "Открыть" : "Закрыть");
  }
  function animateDoor() {
    cancelAnimationFrame(rideFrame);
    const t0 = performance.now(),
      start = doorProgress,
      end = locked ? 0 : 1;
    const slow = matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : 620;
    function frame(t) {
      const u = Math.min(1, Math.max(0, (t - t0) / slow));
      doorProgress = start + (end - start) * (0.5 - 0.5 * Math.cos(Math.PI * u));
      const p = doorProgress,
        glow = Math.min(1, p * 3.1);
      root.querySelector("#outside")?.setAttribute("opacity", lights ? 1 : glow);
      root.querySelector("#inside")?.setAttribute("opacity", Math.min(1, p * 1.6));
      root.querySelector("#welcomeGlow")?.setAttribute("opacity", p);
      root.querySelectorAll(".grip").forEach((el) => {
        el.setAttribute("transform", extendHandle(p));
        el.setAttribute("opacity", glow);
      });
      root.querySelectorAll(".recess").forEach((el) => el.setAttribute("opacity", glow));
      if (u < 1) rideFrame = requestAnimationFrame(frame);
    }
    frame(t0);
  }

  function meter(i, t, v, c) {
    return `<div style="--c:var(--${c})"><div class="caption">${icon(i)}${t}<b>${fmt(v)} %</b></div><div class="rail"><div style="width:${v ?? 0}%"></div>${i == "battery" && limit != null ? '<i style="left:' + limit + '%"></i>' : ""}</div></div>`;
  }
  const hues = ["ok", "cold", "warn", "heat"];
  function line(n, tiny = false) {
    let [, unit, low, high, values] = metrics[n];
    const W = tiny ? 94 : 278,
      H = tiny ? 24 : 42,
      offset = tiny ? 0 : 30;
    const known = values.filter(Number.isFinite);
    if (known.length < 2) return tiny ? "" : '<div class="missing">Нет истории</div>';
    if (tiny) {
      const core = values.slice(2).filter(Number.isFinite);
      low = Math.min(...(core.length ? core : known));
      high = Math.max(...(core.length ? core : known));
      const span = high - low || 1;
      high += span * 0.15;
      low -= span * 0.18;
    } else if (!car.demo) {
      const min = Math.min(...known),
        max = Math.max(...known),
        margin = Math.max(1, (max - min) * 0.1);
      low = Math.floor(Math.max(min < 0 ? min - margin : 0, min - margin));
      high = Math.ceil(max + margin);
    }
    const points = values.map((v, i) =>
      v == null ? null : [offset + (i * W) / 18, 3 + (H * (high - Math.max(v, low))) / (high - low)]
    );
    const runs = [];
    points.forEach((point, i) => {
      if (!point) return;
      if (!points[i - 1]) runs.push([]);
      runs.at(-1).push(point);
    });
    const paths = runs
      .map((run) => {
        const d = tiny
          ? "M" +
            run[0] +
            run
              .slice(1)
              .map(([x, y], j) => {
                const a = run[j],
                  mid = (a[0] + x) / 2;
                return " C" + [mid, a[1], mid, y, x, y];
              })
              .join("")
          : "M" + run.join(" L");
        return `<path d="${d}V${H + 4}H${run[0][0]}Z" fill="url(#wash${n})"/><path d="${d}" fill="none" stroke="var(--tone)" stroke-linejoin="round" stroke-linecap="round" stroke-width="${tiny ? 1.6 : 2}" vector-effect="non-scaling-stroke"/>`;
      })
      .join("");
    const cursor = points[position];
    return `<svg viewBox="0 0 ${W + offset + 4} ${H + 8}" preserveAspectRatio="none" style="--tone:var(--ch-${hues[n]})" class="${tiny ? "whisper" : "trace"}">
 <defs><linearGradient id="wash${n}" x2="0" y2="1"><stop stop-color="var(--tone)" stop-opacity=".32"/><stop offset="1" stop-color="var(--tone)" stop-opacity=".015"/></linearGradient></defs>
 ${tiny ? "" : [high, low].map((v, i) => `<text x="0" y="${i ? H + 5 : 9}" font-size="10.5" fill="var(--muted)">${v}</text><path d="M30 ${3 + i * H}h278" stroke="currentColor" opacity=".14" stroke-dasharray="3 4"/>`).join("")}
 ${paths}${tiny || !cursor ? "" : `<path d="M${cursor[0]} 0v48" stroke="currentColor" opacity=".45" stroke-dasharray="3 3"/><circle cx="${cursor[0]}" cy="${cursor[1]}" r="3.9" fill="var(--solid)" stroke="var(--tone)" stroke-width="2.4"/>`}</svg>`;
  }

  function nums() {
    return `<div class="nums" ${plug ? "" : "hidden"}>${[3, 1, 2]
      .map(
        (n) =>
          `<button ${on("click", (event) => {
            go(1);
          })}><small>${metrics[n][0]}</small><b>${fmt(metrics[n][4][18])} <small>${metrics[n][1]}</small></b>${line(n, true)}</button>`
      )
      .join("")}</div>`;
  }
  function move(e) {
    if (e.type == "pointerdown") e.currentTarget.setPointerCapture(e.pointerId);
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const s = root.querySelector(".trace")?.getBoundingClientRect();
    if (!s) return;
    const p = Math.min(
      18,
      Math.max(0, Math.round(((((e.clientX - s.left) / s.width) * 312 - 30) / 278) * 18))
    );
    if (position !== p) {
      position = p;
      update();
    }
  }
  function update() {
    const el = (id) => root.getElementById(id);
    let level = test ? sample : metrics[0][4][position];
    el("soc").textContent = fmt(level) + " %";
    el("when").textContent = test ? "Проверка шкалы" : tm() + (position == 18 && plug ? " · сейчас" : "");
    el("timeline").max = test ? 100 : 18;
    el("timeline").value = test ? sample : position;
    el("timeline").setAttribute("aria-valuetext", test ? level + " %" : tm());
    el("leftEnd").textContent = test ? "0 %" : live.time(0);
    el("rightEnd").textContent = test ? "100 %" : live.time(18);
    el("mode").textContent = test ? "К истории" : "Шкала 0–100 %";
    el("energy").setAttribute("width", level * 5.1);
    el("edge").setAttribute("x", level * 5.1 - 3);
    el("edge").setAttribute("opacity", level > 0 ? 1 : 0);
    el("track").hidden = test;
    el("testnote").hidden = !test;
    if (!test)
      el("track").innerHTML =
        [3, 1, 2]
          .map(
            (n) =>
              `<div class="curve"><div class="split"><span>${metrics[n][0]}</span><b>${fmt(metrics[n][4][position])} <small>${metrics[n][1]}</small></b></div>${line(n)}</div>`
          )
          .join("") +
        `<div class="split timeaxis">${[0, 6, 12, 18].map((i) => "<small>" + live.time(i) + "</small>").join("")}</div>`;
  }
  function xray() {
    return `<div class="split"><h2>Зарядка</h2><button class="pill" id="mode" ${on("click", (event) => {
      sample = metrics[0][4][position] ?? 0;
      test = !test;
      update();
    })}></button></div>
<div class="split" style="margin-top:7px"><span class="value" id="soc"></span><span id="when"></span><small>Лимит ${fmt(limit)} %</small></div>
<svg class="scan" viewBox="-122 -125 1780 1274" role="img" aria-label="Заряд батареи и давление в шинах">
<image href="${photos[2]}" width="1536" height="1024"/>
<defs><linearGradient id="power" x1="0" y1="0" x2=".28" y2="1"><stop stop-color="#ceffdc"/><stop offset=".18" stop-color="#9ce5b5"/><stop offset=".52" stop-color="#6ac59b"/><stop offset="1" stop-color="#49a080"/></linearGradient>
<linearGradient id="idle" x2="0" y2="1"><stop stop-color="#4f5c60"/><stop offset="1" stop-color="#30383e"/></linearGradient>
<clipPath id="blocks">${Array.from({ length: 10 }, (_, i) => [0, 1].map((j) => `<rect x="${i * 51 + 2}" y="${j * 94 + 2}" width="46" height="88" rx="6"/>`).join("")).join("")}</clipPath>
</defs>
<g transform="matrix(.95 -.339 .78 .81 429 602)">
<rect x="-4" y="-4" width="518" height="196" rx="13" fill="#222b2e" stroke="#a9b0af" stroke-width="2"/>
<g clip-path="url(#blocks)"><rect width="510" height="188" fill="url(#idle)"/><rect id="energy" width="0" height="188" fill="url(#power)"/><rect id="edge" width="4" height="188" fill="#ddffdf"/></g>
<path opacity="${limit == null ? 0 : 1}" d="M${limit * 5.1 - 11} -13h22l-11 13Z" fill="#ffc48d"/></g>${pressure()}</svg>
<div class="seek"><small id="leftEnd"></small><input type="range" id="timeline" aria-label="Время или заряд" min="0" step="1" ${on(
      "input",
      (event) => {
        if (test) sample = +event.currentTarget.value;
        else position = +event.currentTarget.value;
        update();
      }
    )}><small id="rightEnd"></small></div>
<div id="track" ${on("pointerdown", (event) => {
      move(event);
    })} ${on("pointermove", (event) => {
      move(event);
    })}></div>
<p class="box" id="testnote" hidden>Передвигайте ползунок, чтобы проверить заполнение батареи. Оранжевая метка показывает лимит зарядки.</p>`;
  }

  const cabinShot = li9Image("li9-cabin.png");
  Object.assign(symbols, {
    open: "M7 10V7a5 5 0 0 1 10 0M5 10h14v11H5zM12 14v3",
    waves: "M6 20c4-5-5-8 0-15M12 20c4-5-5-8 0-15M18 20c4-5-5-8 0-15",
    coolSeat:
      "M12 2v20M9 5l3 3 3-3M9 19l3-3 3 3M3.3 7l17.4 10M4.6 11l4-1-1-4M19.4 13l-4 1 1 4M20.7 7 3.3 17M16.4 6l-1 4 4 1M7.6 18l1-4-4-1",
    wheel:
      "M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M3 11q9-4 18 0M2.5 12q9 0 8 9M21.5 12q-9 0-8 9M10 12a2 2 0 1 0 4 0 2 2 0 0 0-4 0"
  });
  const chairs = [
    "Водитель",
    "Пассажир спереди",
    "Второй ряд слева",
    "Второй ряд справа",
    "Третий ряд слева",
    "Третий ряд справа"
  ];
  let chosen = -1,
    chairLevels = [0, 0, 0, 0, 0, 0],
    wheelHot = false;
  const effect = (n) => (n > 0 ? "Подогрев" : n < 0 ? "Вентиляция" : "Выключено");
  const degree = (n) => (n ? effect(n) + ", уровень " + Math.abs(n) : effect(n));
  const lock = () =>
    `<button ${allowed("locked", live.canLock)} data-lock class="pill keyBtn ${locked ? "" : "unlatched"}" title="${!live.canLock ? "Нет данных" : locked ? "Машина закрыта" : "Машина открыта"}" ${on(
      "click",
      (event) => {
        event.stopPropagation();
        toggleLock();
      }
    )}>${lockText()}</button>`;
  const lockIcon = () =>
    `<button ${allowed("locked", live.canLock)} class="lockDot" ${on("click", (event) => {
      event.stopPropagation();
      toggleLock();
    })} data-lock-icon aria-label="${!live.canLock ? "Нет данных" : locked ? "Открыть" : "Закрыть"}">${live.canLock ? icon(locked ? "lock" : "open") : "—"}</button>`;
  function limitNote() {
    if (!live.readOnlyLimit) return "";
    if (size || !live.needsMesh) return '<small class="li-readonly">Только чтение</small>';
    return `<button class="li-readonly" aria-expanded="${limitHelp}" ${on("click", () => {
      limitHelp = !limitHelp;
      sync(true);
    })}>Только чтение ${icon("info")}</button>`;
  }
  const targets = () =>
    `<div class="limit split"><span>Лимит заряда${limit != null && ![80, 90, 100].includes(limit) ? " · " + limit + "%" : ""}${limitNote()}</span><div class="segment">${[
      80, 90, 100
    ]
      .map(
        (v) =>
          `<button ${allowed("limit", live.targets.includes(v))} ${on("click", (event) => {
            setLimit(v);
          })} aria-pressed="${limit == v}" class="${limit == v ? "on green" : ""}">${v} %</button>`
      )
      .join("")}</div></div>`;
  function thermostat(detail = false) {
    const pending = car.pending.has("ac");
    return `<div class="split clim"><div class="r"><button ${allowed("ac", live.canClimate)} role="switch" aria-label="Климат" aria-checked="${ac}" class="switcher ${ac ? "" : "off"}" ${on(
      "click",
      (event) => {
        powerClimate();
      }
    )}></button><button class="climDetail" ${on("click", (event) => {
      go(4);
    })} ${detail ? "disabled" : ""}><span>${detail ? (!live.canClimate ? "Недоступен" : ac ? "Включён" : "Выключен") : "Климат" + icon("right")}</span><small>${pending ? "Проверяем…" : !live.canClimate ? "Нет данных" : "В салоне " + fmt(live.inside) + " °C"}</small></button></div><div class="r"><button aria-label="Уменьшить температуру" class="ico" ${on(
      "click",
      (event) => {
        setTemperature(-1);
      }
    )} ${allowed("temp", live.canTemp && temp > live.min)}>${icon("minus")}</button><div class="temp" aria-live="polite">${fmt(temp)} °C</div><button aria-label="Увеличить температуру" class="ico" ${on(
      "click",
      (event) => {
        setTemperature(1);
      }
    )} ${allowed("temp", live.canTemp && temp < live.max)}>${icon("add")}</button></div></div>`;
  }
  const direction = [1, 1, 1, 1, 1, 1];
  Object.assign(symbols, {
    comfortAir:
      "M12 9.8a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 1 1 0-4.4M11 8.7C11.7 5.2 9.5 4 11 2.2C12.8 0 18.5 2.1 18 5.4 17.7 7.3 15.9 8.5 14.2 9.4Q12.7 8.2 11 8.7M15.35 11.6C18.6 13.1 20.7 11 22 13.1C23.8 15.9 19.2 20.4 16.4 18.4 14.6 17.3 14.4 15.5 14.1 14.6Q15.6 13.3 15.35 11.6M10.7 15C7.2 16.9 8.6 19.3 6.3 20.1 2.7 21.3 0.1 15.6 2.9 13.7 4.4 12.6 6.8 12.2 8.6 12.5Q8.9 14.3 10.7 15",
    seatUp: "M12 20V4m-6 6 6-6 6 6",
    seatDown: "M12 4v16m-6-6 6 6 6-6",
    seatHot:
      "M5 4c1-1 3-.8 3.5.9l1.8 9.3H19a2 2 0 0 1 0 4H9a3 3 0 0 1-3-2.6L4.4 7Q4 5 5 4M8 21h11M13.5 11c2-3-2.4-4.4 0-8M18 11c2-3-2.4-4.4 0-8",
    seatTap:
      "M8 12V6a1.5 1.5 0 0 1 3 0v5-2a1.5 1.5 0 0 1 3 0v2-1a1.5 1.5 0 0 1 3 0v2a1.5 1.5 0 0 1 3 0v4l-3 6H9l-6-8a1.65 1.65 0 0 1 2.6-2l2.4 2zM4 8C2 4 6 1 9 1q4 0 5 3"
  });
  let holding = null;
  function onSeatDown(e, i) {
    if (e.button !== 0 || !e.isPrimary || holding) return;
    holding = { i, point: e.pointerId, x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function endGesture(e) {
    if (!holding || holding.point !== e.pointerId) return;
    const { x, y, i } = holding;
    holding = null;
    const dx = e.clientX - x,
      dy = e.clientY - y;
    if (Math.abs(dy) >= 19 && Math.abs(dy) > Math.abs(dx) * 1.12) {
      chosen = i;
      changeMode(dy < 0 ? 1 : -1);
    } else if (Math.hypot(dx, dy) < 15) pickSeat(i);
  }
  function pickSeat(i) {
    if (chosen !== i) {
      chosen = i;
      refreshSeats();
      return;
    }
    const level = (Math.abs(chairLevels[i]) + 1) % 4;
    applyMode(level * direction[i]);
  }
  function changeMode(sign) {
    if (chosen < 0) return;
    if (!(sign < 0 ? live.vent : live.heat)[chosen]) {
      refreshSeats();
      return;
    }
    applyMode(sign * (Math.abs(chairLevels[chosen]) || 1));
  }
  function applyMode(value) {
    if (chosen < 0 || (chosen >= 4 && value < 0) || Math.abs(value) > 3) return;
    if (value && !(value > 0 ? live.heat : live.vent)[chosen]) return;
    void car.change("seat" + chosen, value || 0);
    if (value) direction[chosen] = Math.sign(value);
    refreshSeats();
  }
  function paintAttribute(node, name, value) {
    if (node.getAttribute(name) !== String(value)) node.setAttribute(name, String(value));
  }
  function label(node, value) {
    if (node.textContent !== value) node.textContent = value;
  }
  function showLevels(node, level) {
    node.querySelectorAll(".litMarks i").forEach((el, k) => el.classList.toggle("lit", k < level));
  }
  const flashLevels = (n) =>
    `<span class="litMarks" aria-hidden="true">${[1, 2, 3].map((step) => `<i class="${step <= Math.abs(n) ? "lit" : ""}"></i>`).join("")}</span>`;
  function steeringButton(quick = false) {
    const style = quick ? "quickWheel" : "pill wheelToggle";
    return `<button ${allowed("wheel", live.canWheel)} class="${style} ${wheelHot ? "heating" : ""}" aria-pressed="${wheelHot}" aria-label="Подогрев руля" title="Подогрев руля" ${on("click", toggleSteering)}>${icon("wheel")}${quick ? "" : "Подогрев руля"}</button>`;
  }
  function quickButtons() {
    return `<div class="pair quickSeats">${steeringButton(true)}${[0, 1]
      .map(
        (i) =>
          `<button ${allowed("seat" + i, live.heat[i])} class="${chairLevels[i] > 0 ? "heating" : ""}" aria-label="Подогрев, ${chairs[i]}, ${degree(chairLevels[i])}" ${on(
            "click",
            (event) => {
              quickHeat(i);
            }
          )}>${icon("seatHot")}${i ? "Пассажир" : "Водитель"}${flashLevels(Math.max(0, chairLevels[i]))}</button>`
      )
      .join("")}</div>`;
  }
  function seatView(i) {
    const n = chairLevels[i];
    return `<span class="onCushion" aria-hidden="true">${icon("waves")}${icon("comfortAir")}${flashLevels(n)}</span>`;
  }
  function seatState(i) {
    const n = chairLevels[i];
    return "spot " + (n > 0 ? "heat" : n < 0 ? "cool" : "idle") + (i > 3 ? " last" : "");
  }
  function zone(i) {
    const x = i < 4 ? (i % 2 ? 68.5 : 31.5) : i % 2 ? 63.3 : 36.7;
    const y = [39.1, 59.7, 79.1][i >> 1];
    return `<button ${allowed("seat" + i, live.heat[i] || live.vent[i])} data-status="${chairLevels[i]}" class="${seatState(i)}" aria-label="${chairs[i]}, ${degree(chairLevels[i])}" aria-pressed="${chosen == i}" aria-describedby="seatHelp" ${on(
      "pointerdown",
      (event) => {
        onSeatDown(event, i);
      }
    )} ${on("pointerup", (event) => {
      endGesture(event);
    })} ${on("pointercancel", (event) => {
      holding = null;
    })} ${on("lostpointercapture", (event) => {
      if (holding?.point === event.pointerId) holding = null;
    })} ${on("click", (event) => {
      if (event.detail === 0) pickSeat(i);
    })} ${on("keydown", (event) => {
      if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        event.preventDefault();
        chosen = i;
        changeMode(event.key === "ArrowUp" ? 1 : -1);
      }
    })} style="left:${x}%;top:${y}%;--level:${Math.abs(chairLevels[i])}">${seatView(i)}</button>`;
  }
  function refreshSeats() {
    root.querySelectorAll(".seatMap .spot").forEach((el, i) => {
      const n = chairLevels[i];
      el.disabled = car.pending.has("seat" + i) || !(live.heat[i] || live.vent[i]);
      paintAttribute(el, "aria-pressed", chosen === i);
      if (el.dataset.status === String(n)) return;
      el.dataset.status = n;
      el.className = seatState(i);
      el.style.setProperty("--level", Math.abs(n));
      paintAttribute(el, "aria-label", chairs[i] + ", " + degree(n));
      showLevels(el, Math.abs(n));
    });
    if (chosen < 0) return;
    const panel = root.querySelector(".seatPanel");
    const n = chairLevels[chosen],
      mode = direction[chosen];
    panel.querySelector(".promptSeat").hidden = true;
    panel.querySelector(".seatControls").hidden = false;
    label(panel.querySelector("h3[data-name]"), chairs[chosen]);
    label(panel.querySelector(".seatHead small"), n ? "Уровень " + Math.abs(n) + " из 3" : "Выключено");
    panel.querySelectorAll(".modeBtn").forEach((el, i) => {
      el.hidden = chosen >= 4;
      el.disabled = car.pending.has("seat" + chosen) || !(i ? live.vent : live.heat)[chosen];
      paintAttribute(el, "aria-pressed", mode === (i ? -1 : 1));
    });
    panel.querySelector(".rearHeat").hidden = chosen < 4;
    const levels = panel.querySelector(".seatLevels");
    levels.classList.toggle("heat", mode > 0);
    levels.classList.toggle("cool", mode < 0);
    levels.querySelectorAll("button").forEach((el, i) => {
      el.disabled = car.pending.has("seat" + chosen) || !(mode > 0 ? live.heat : live.vent)[chosen];
      el.classList.toggle("on", i === Math.abs(n));
      paintAttribute(el, "aria-pressed", i === Math.abs(n));
    });
  }
  function seatPanel() {
    const n = chairLevels[chosen] || 0,
      level = Math.abs(n),
      mode = direction[chosen] || 1;
    return `<div class="promptSeat" ${chosen < 0 ? "" : "hidden"}><h3>Выберите сиденье</h3><small>Повторное нажатие меняет уровень</small><div class="gestureLegend"><span>${icon("seatUp")}Подогрев</span><i></i><span>${icon("seatDown")}Вентиляция</span></div></div>
 <div class="seatControls" ${chosen < 0 ? "hidden" : ""}>
 <div class="split seatHead"><h3 data-name>${chairs[chosen] || ""}</h3><small aria-live="polite">${n ? "Уровень " + level + " из 3" : "Выключено"}</small></div>
 <div class="modeLine">${[1, -1]
   .map(
     (v) =>
       `<button class="modeBtn ${v === 1 ? "heat" : "cool"}" ${chosen < 4 ? "" : "hidden"} aria-pressed="${mode === v}" ${on(
         "pointerup",
         (event) => {
           if (event.pointerType === "touch") changeMode(v);
         }
       )} ${on("click", (event) => {
         if (event.pointerType !== "touch") changeMode(v);
       })}>${icon(v === 1 ? "seatUp" : "seatDown")}${effect(v)}</button>`
   )
   .join("")}<span class="rearHeat" ${chosen < 4 ? "hidden" : ""}>${icon("waves")}Только подогрев</span></div>
 <div class="segment seatLevels ${mode > 0 ? "heat" : "cool"}">${[0, 1, 2, 3]
   .map(
     (v) =>
       `<button class="${level == v ? "on" : ""}" aria-pressed="${level === v}" ${on("pointerup", (event) => {
         if (event.pointerType === "touch") applyMode(direction[chosen] * v);
       })} ${on("click", (event) => {
         if (event.pointerType !== "touch") applyMode(direction[chosen] * v);
       })}>${v || "Выкл"}</button>`
   )
   .join("")}</div>
 </div>`;
  }

  function cabinShell() {
    const tint = paints[color]
      .slice(1)
      .match(/../g)
      .map((c) => parseInt(c, 16) / 255);
    const bounds =
      "M0 0H440V880H0ZM64 194C65 139 126 124 220 124C324 124 372 143 374 193L386 648Q388 748 359 781C327 808 107 808 80 781Q51 765 52 633ZM52 773C72 827 111 829 218 829S372 826 386 773Q378 845 217 843Q63 845 52 773ZM211 40h21l-4 9h-21Z";
    const values = tint
      .map((c, k) => {
        const v = Array.from({ length: 65 }, (_, j) => {
          const t = j / 64;
          const diffuse = matte ? Math.pow(t, 0.63) * 1.02 : Math.pow(t, 1.35) * 1.055;
          const clear = matte ? 0.014 * t : Math.max(0, (t - 0.86) * 0.87);
          return Math.min(1, c * diffuse * (1 - clear) + clear).toFixed(4);
        });
        return "<feFunc" + "RGB"[k] + ' type="table" tableValues="' + v.join(" ") + '"/>';
      })
      .join("");
    return `<svg class="topShell" viewBox="0 0 440 880" role="img" aria-label="Li 9, три ряда сидений">
 <defs>
 <image id="cabinSource" width="440" height="880" href="${cabinShot}"/>
 <clipPath id="upperPanels"><path clip-rule="evenodd" d="${bounds}"/></clipPath>
 <filter id="upperTone" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/><feComponentTransfer>${values}</feComponentTransfer></filter>
 <linearGradient id="hoodSky" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#fff" stop-opacity=".04"/><stop offset=".37" stop-color="#fff" stop-opacity=".67"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
 </defs>
 <use href="#cabinSource"/>
 <g clip-path="url(#upperPanels)">
 <use href="#cabinSource" filter="url(#upperTone)"/>
 <g fill="url(#hoodSky)" opacity="${matte ? 0.08 : 0.51}">
 <path d="M142 39Q122 78 116 149Q128 106 151 35Z M298 39Q318 78 324 149Q312 106 289 35Z"/>
 <path d="M59 165Q65 26 180 28Q76 40 59 165M381 165Q375 26 260 28Q364 40 381 165M51 240Q19 262 11 242L45 212ZM389 239Q426 252 427 240L395 210Z"/>
 <path d="M68 183Q79 110 221 112Q356 112 372 183Q352 121 220 124Q85 121 68 183Z" opacity=".42"/>
 <path d="M51 737Q60 820 145 818Q60 837 51 737M389 737Q380 820 295 818Q380 837 389 737"/>
 </g></g></svg>`;
  }

  function climate() {
    return `<div class="split"><h2>Климат</h2>${steeringButton()}</div>
${thermostat(true)}
<div class="mapWrap">
<div class="seatMap">
<div class="cabinStatic">${cabinShell()}
${seats ? `<div class="hideTint shade${seats}"></div>` : ""}
<div class="roofTint"></div>
</div><i class="warmWheel" ${wheelHot ? "" : "hidden"}></i>
${chairs.map((_, i) => zone(i)).join("")}
</div></div>
<div class="seatPanel">${seatPanel()}</div>
<div class="srOnly" id="seatHelp">Первое нажатие выбирает место, повторное меняет уровень. Смахните вверх для подогрева, вниз для вентиляции. На третьем ряду доступен только подогрев.</div>`;
  }

  function gadget(n) {
    return `<article class="gadget g${n}">
<div class="split"><button class="toCard" ${on("click", (event) => {
      go(0);
    })}>Li 9${badge()} ${icon("right")}</button>${lock()}</div>
<div class="widecore">
<button class="readout" ${on("click", (event) => {
      go(1);
    })}><small>${live.status}</small><strong>${plug ? powerText() + "<small> кВт</small>" : fmt(live.soc) + " %"}</strong><small>${plug ? chargeText() : "На батарее"}</small></button>
<button aria-label="Раскрыть карточку" class="heroBtn" ${on("click", (event) => {
      go(0);
    })}>${photo()}</button></div>
<div class="pair">${meter("battery", "Заряд", live.soc, "mint")}${meter("fuel", "Бензин", live.fuel, "orange")}</div>
${targets()}
${n === 4 ? thermostat() + quickButtons() : ""}
</article>`;
  }
  function full() {
    return `<div class="split"><h2>Li 9</h2><div class="r">${lock()}<button class="ico" aria-label="Настройки внешнего вида" ${on(
      "click",
      (event) => {
        go(2);
      }
    )}>${icon("tune")}</button></div></div>
${photo()}
<div class="pair" style="gap:21px">${meter("battery", "Заряд", live.soc, "mint")}${meter("fuel", "Бензин", live.fuel, "orange")}</div>
<div class="box charge"><div class="split"><h3 class="r">${icon("energy")}${live.status}</h3><small ${eta() ? "" : "hidden"}>${chargeText()}</small></div>
${nums()}${targets()}
${live.needsMesh && limitHelp ? '<small class="limit-help">Чтобы менять лимит, выберите LiMesh в настройках интеграции Li Auto в Home Assistant. Для просмотра заряда LiMesh не требуется.</small>' : ""}
<button class="history" ${on("click", (event) => {
      go(1);
    })}><span class="r">${icon("plot")}Графики зарядки</span>${icon("right")}</button></div>
${thermostat()}${quickButtons()}`;
  }
  function pressure() {
    return [
      [110, 0, fmt(live.tires[0]), "Переднее правое"],
      [1426, 0, fmt(live.tires[1]), "Заднее правое"],
      [110, 1024, fmt(live.tires[2]), "Переднее левое"],
      [1426, 1024, fmt(live.tires[3]), "Заднее левое"]
    ]
      .map(
        ([x, y, v, l]) =>
          `<g class="tireValue" transform="translate(${x} ${y})" aria-label="${l}, ${v} бар"><rect x="-157" y="-75" width="314" height="150" rx="66" fill="var(--solid)" stroke="var(--line)" stroke-width="4"/><text x="0" y="26" text-anchor="middle" fill="var(--ink)" font-size="82" font-weight="620">${v}<tspan font-weight="470" font-size="58" fill="var(--muted)"> бар</tspan></text></g>`
      )
      .join("");
  }

  const badge = () => (car.demo ? "<em>Демо</em>" : "");
  function mini(size) {
    const state = live.status;
    const pair = `<div class="pair">${meter("battery", "Заряд", live.soc, "mint")}${meter("fuel", "Бензин", live.fuel, "orange")}</div>`;
    switch (size) {
      case "1x1":
        return `<article class="mini one" ${on("keydown", (event) => {
          if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            go(0);
          }
        })} ${on("click", (event) => {
          go(0);
        })}><div class="split"><button class="miniGo" aria-label="Раскрыть карточку">Li 9${badge()}</button>${lockIcon()}</div><div class="r"><span class="number">${fmt(live.soc)}<small> %</small></span>${photo()}</div><div class="rail" style="--c:var(--ok)"><div style="width:${live.soc ?? 0}%"></div></div></article>`;
      case "1x2":
        return `<article class="mini tall" ${on("keydown", (event) => {
          if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            go(0);
          }
        })} ${on("click", (event) => {
          go(0);
        })}><div class="split"><button class="miniGo" aria-label="Раскрыть карточку">Li 9${badge()}</button>${lockIcon()}</div>${photo()}<div class="split"><b class="number">${fmt(live.soc)}<small> %</small></b><small>${plug ? powerText() + " кВт" : "Заряд"}</small></div><div class="rail" style="--c:var(--ok)"><div style="width:${live.soc ?? 0}%"></div></div><small style="margin-top:7px">${plug ? until() : "Бензин " + fmt(live.fuel) + "%"}</small></article>`;
      case "2x1":
        return `<article class="mini stripe" ${on("keydown", (event) => {
          if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            go(0);
          }
        })} ${on("click", (event) => {
          go(0);
        })}><div class="left"><div class="split"><button class="miniGo" aria-label="Раскрыть карточку">Li 9${badge()}</button>${lockIcon()}</div><div class="r"><span class="number">${fmt(live.soc)}<small> %</small></span><small>${plug ? powerText() + " кВт" : "Заряд"}</small></div><div class="rail" style="--c:var(--ok)"><div style="width:${live.soc ?? 0}%"></div></div></div>${photo()}</article>`;
      case "2x2":
        return `<article class="mini wide" ${on("keydown", (event) => {
          if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            go(0);
          }
        })} ${on("click", (event) => {
          go(0);
        })}><div class="split"><button class="miniGo" aria-label="Раскрыть карточку">Li 9${badge()}</button>${lock()}</div><div class="widecore"><div><small>${state}</small><div class="number">${plug ? powerText() + "<small> кВт</small>" : fmt(live.soc) + " %"}</div><small>${plug ? until() : "Заряд"}</small></div>${photo()}</div>${pair}</article>`;
    }
    return "";
  }
  function smallCards() {
    return `<header style="margin:3px 1px 17px"><h1>Li 9</h1><small>Размеры карточки</small></header>
 <div class="sizes"><small>1 × 1</small><small>1 × 2</small></div>
 <div class="grid" style="--cols:2">${mini("1x1")}${mini("1x2")}<div class="caption-note"><small>Нажмите на карточку, чтобы раскрыть её</small></div></div>
 <div class="sizes"><small>2 × 1</small></div>${mini("2x1")}
 <div class="sizes"><small>2 × 2</small></div>${mini("2x2")}`;
  }

  function appearance() {
    return `<div class="split"><h2>Внешний вид</h2><button class="pill" ${on("click", (event) => {
      zoom = !zoom;
      compare = false;
      draw();
    })}>${zoom ? "Вся машина" : "Крыша"}</button></div>
<div class="fixCar">
${zoom ? '<svg class="photo" viewBox="472 8 1120 325"><use href="#car"/></svg>' : compare ? '<svg class="photo" viewBox="-25 71 863 404"><image href="' + catalogs[color] + '" width="807" height="538"/></svg>' : photo()}
<button class="sub catalog" ${on("click", (event) => {
      compare = !compare;
      zoom = false;
      draw();
    })}>${compare ? "Вернуться к настройке" : "Сравнить с каталогом"}</button>
</div>
${compare ? '<p style="font-size:12px;margin:6px 0">Изображение из каталога «У Сервис+». Показаны стандартные аксессуары и отделка.</p>' : ""}
<div class="split"><h3>Кузов</h3><small>${names[color]}</small></div>
<div class="paint">${paints
      .map(
        (c, i) =>
          `<button aria-label="${names[i]}" aria-pressed="${color === i}" ${on("click", (event) => {
            color = i;
            draw();
          })} class="dot ${i == color ? "selected" : ""}" style="background:${c}"></button>`
      )
      .join("")}</div>
${toggle("Матовая окраска", "matte", matte)}
${toggle("Антихром", "antiChrome", antiChrome)}
${toggle("Поперечины под кофр", "rails", rails)}
<div class="rackSelect"><div class="split"><small>Положение дуг</small><span class="r"><output id="rackDesc" for="tuneRack">${barPos} %</output><button ${on(
      "click",
      (event) => {
        rackMove(50);
        root.getElementById("tuneRack").value = 50;
      }
    )} ${rails ? "" : "disabled"}>По центру</button></span></div><input id="tuneRack" type="range" min="0" max="100" step="1" value="${barPos}" aria-label="Положение дуг" ${on(
      "input",
      (event) => {
        rackMove(event.currentTarget.value);
      }
    )} ${rails ? "" : "disabled"}></div>
<div class="split"><h3>Диски · 21″</h3><small>${wheels ? "Чёрно-серые" : "Серебристо-серые"}</small></div>
<div class="pair rimPicker">${[0, 1]
      .map(
        (m) =>
          `<button aria-pressed="${model == m}" ${on("click", (event) => {
            model = m;
            zoom = compare = false;
            draw();
          })}><svg viewBox="-110 -110 220 220"><use href="#rim${m}"/></svg>${m ? "2025" : "2022"}</button>`
      )
      .join("")}</div>
<div class="segment pair">${["Серебристые", "Чёрные"]
      .map(
        (l, i) =>
          `<button ${on("click", (event) => {
            wheels = i;
            compare = zoom = false;
            draw();
          })} class="${wheels === i ? "on" : ""}">${l}</button>`
      )
      .join("")}</div>
${options("Салон", seats, ["Чёрно-белый", "Чёрно-кофейный", "Чёрно-оранжевый"], ["#ede6d7", "#74503d", "#c57340"], "seats")}
${car.demo ? toggle("Постоянный свет фар", "lights", lights) + toggle("Кабель подключён", "plug", plug) : ""}`;
  }
  function options(title, value, names, colors, key) {
    return `<div class="split" style="margin:10px 0 18px"><h3>${title}</h3><small>${names[value]}</small></div><div class="r" style="gap:19px;margin:0 6px 25px">${colors
      .map(
        (c, i) =>
          `<button ${on("click", (event) => {
            seats = i;
            draw();
          })} aria-label="${names[i]}" aria-pressed="${i === value}" class="dot ${i === value ? "selected" : ""}" style="width:44px;height:44px;background:linear-gradient(130deg,${c} 55%,${key == "seats" ? "#27272b" : "#676b72"} 56%)"></button>`
      )
      .join("")}</div>`;
  }
  function toggle(label, k, b) {
    return `<div class="split" style="border-top:1px solid var(--line);padding:13px 0"><div>${label}</div><button role="switch" aria-label="${label}" aria-checked="${b}" class="switcher ${b ? "" : "off"}" ${on(
      "click",
      (event) => {
        if (k === "matte") flipCoat(event.currentTarget);
        else toggleOption(k);
      }
    )}></button></div>`;
  }

  function draw() {
    rememberLook();
    sync(true);
  }
  function sync(force = false) {
    page.dataset.base = app.page.dataset.base;
    page.dataset.theme = app.page.dataset.theme;
    const next = car.read();
    const marker = JSON.stringify([
      next,
      next.time(18),
      [...car.pending],
      car.error,
      car.history?.error,
      app.offline,
      car.appearance
    ]);
    if (!force && marker === last) return;
    last = marker;
    if (car.appearance && look !== car.appearance) {
      look = car.appearance;
      ({ antiChrome, rails, barPos, matte, color, wheels, model, seats } = JSON.parse(look));
    }
    const moving = !initial && next.canLock && live?.canLock && next.locked !== locked;
    if (!moving && !initial && next.locked !== locked) {
      cancelAnimationFrame(rideFrame);
      doorProgress = next.locked ? 0 : 1;
      artKey = "";
    }
    live = next;
    ({ limit, plug, lights, locked, temp, ac, levels: chairLevels, wheel: wheelHot } = live);
    chairLevels.forEach((v, i) => {
      if (v) direction[i] = Math.sign(v);
      else if (!live.heat[i] && live.vent[i]) direction[i] = -1;
    });
    metrics.forEach((row, i) => (row[4] = live.series[i]));
    if (initial) doorProgress = locked ? 0 : 1;
    const key = artworkState();
    if (key !== artKey && ![1, 4].includes(screenId)) {
      root.getElementById("symbolsForCar").innerHTML = carDef();
      artKey = key;
    }
    if (moving) animateDoor();
    const warning =
      car.error ||
      (app.offline && !car.demo
        ? "Нет связи с Home Assistant"
        : !car.demo && !Object.keys(car.ids).length
          ? "Нет связи с Li Auto"
          : car.pending.size
            ? "Ожидаем ответ автомобиля…"
            : screenId === 1 && car.history?.error
              ? "История недоступна"
              : "");
    root.querySelector(".message").textContent = size ? "" : warning;
    // Seat changes (including the intermediate HA updates during a mode
    // switch) must not repaint the glass, paint filters or cabin photograph.
    const cabinKey = JSON.stringify([
      artKey,
      look,
      live.canClimate,
      live.canWheel,
      live.canTemp,
      live.min,
      live.max,
      live.inside,
      temp,
      ac,
      wheelHot,
      car.pending.has("wheel"),
      car.pending.has("ac"),
      car.pending.has("temp")
    ]);
    if (!force && screenId === 4 && !initial && lastCabin === cabinKey) {
      refreshSeats();
      return;
    }
    lastCabin = cabinKey;
    events.length = 0;
    const tabs = [
      [0, "Карточка"],
      [1, "Графики"],
      [4, "Климат"],
      [2, "Вид"],
      [3, "Размеры"]
    ];
    const menu = size
      ? ""
      : `<div class="segment topmenu">${tabs.map(([i, l]) => `<button aria-pressed="${screenId === i}" class="${screenId === i ? "on" : ""}" ${on("click", () => go(i))}>${l}</button>`).join("")}</div>`;
    const face = size
      ? ["2x3", "2x4"].includes(size)
        ? gadget(+size.at(-1))
        : mini(size)
      : screenId === 3
        ? smallCards() +
          [3, 4].map((n) => `<div class="sizes"><small>2 × ${n}</small></div>` + gadget(n)).join("")
        : `<article class="view${screenId}">${[full, xray, appearance, null, climate][screenId]()}</article>`;
    patchHTML(main, menu + face);
    bindEvents();
    if (screenId === 1) update();
    if (screenId === 4) refreshSeats();
    initial = false;
  }
  const view = {
    car,
    size,
    sync,
    back() {
      if (screenId === 0) return false;
      go(0);
      return true;
    },
    dispose() {
      cancelAnimationFrame(rideFrame);
      car.views.delete(view);
    }
  };
  return view;
}
