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
