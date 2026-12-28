/* ================================================================== страницы «Отопление» */
const SETTINGS_HEAT = [
  ["Общие", ["switch/Отопление: общий выключатель", "select/Сценарий отопления", "select/Счётчик энергии: мощность котла", "switch/Диагностика: включена"]],
  ["Климат и прогноз", ["select/K10 Климат: режим", "select/K11 Солнце: источник", "switch/K14 Климат: термоголовки установлены",
    "number/K12 Климат: горизонт прогноза", "number/K13 Климат: вес подпитки по погоде", "number/Прогноз 1: вес, %",
    "number/Прогноз 2: макс. изменение, °C", "number/Ветер 3: поправка температуры", "B:forecast_enabled", "B:forecast_auto",
    "sensor/K9 Климат: обучение", "button/K15 Климат: сбросить обучение"]],
  ["Бойлер и ГВС", ["number/Бойлер: гистерезис", "switch/K19 Бойлер: ограничение ГВС", "select/Рециркуляция: режим",
    "number/Рециркуляция: период", "number/Рециркуляция: длительность импульса", "time/Рециркуляция: начало", "time/Рециркуляция: конец",
    "switch/K23 Стерилизация: раз в неделю", "select/K24 Стерилизация: день недели", "time/K25 Стерилизация: время начала",
    "button/K26 Стерилизация: запустить сейчас", "button/K27 Стерилизация: отменить"]],
  ["Тревоги и уведомления", ["number/Тревога 3: бойлер холоднее, °C", "number/Тревога 4: бойлер холодный дольше, мин",
    "number/Тревога 5: зона ниже уставки на, °C", "number/Тревога 6: зона ниже уставки дольше, мин", "B:notify_faults",
    "B:notify_alerts", "B:notify_load", "B:load_threshold", "B:notify_phones", "B:alice_voice", "B:alice_from", "B:alice_to", "B:test_notify"]],
  ["Циклы и вентиляция", ["switch/A11 Отопление: длинный цикл", "number/A12 Вентиляция: адрес RTU"]],
  ["ПИД зон", ["number/ПИД зон: Kp", "number/ПИД зон: Ki", "number/ПИД зон: Kd", "number/ПИД зон: мин. скважность"]],
  ["Энергия", ["number/Счётчик энергии: цена за кВт·ч", "button/Счётчик энергии: сбросить"]],
];
const RP_LINK_FAULT = "binary_sensor/Связь: RP2040 8";
const FAULTS = [[RP_LINK_FAULT, "Связь с RP2040"], ["binary_sensor/Связь: плата гальваноразвязки 7", "Связь с платой гальваноразвязки"],
  ["binary_sensor/Бойлер: датчик неисправен 9", "Датчик бойлера"], ["binary_sensor/Датчики подача-обратка 10", "Датчики подачи/обратки"],
  ["binary_sensor/Насос пола: неисправность 11", "Насос тёплого пола"], ["binary_sensor/Насос бойлера: неисправность 12", "Насос бойлера"]];

/** Бойлер - карточка того же вида, что термостат зоны. */
function boilerCardHtml(ctx, hist, pend) {
  const H = k => ctx.H(k);
  const ce = H("climate/Boiler Бойлер"), c = ctx.st(ce);
  if (!c) return "";
  const cur = c.attributes.current_temperature != null ? +c.attributes.current_temperature : null;
  const set0 = c.attributes.temperature != null ? +c.attributes.temperature : null, setv = pend ?? set0;
  const off = c.state === "off", charging = ctx.on(H("binary_sensor/Бойлер: идёт зарядка 5"));
  const rec = ctx.on(H("binary_sensor/Насос: рециркуляция ГВС 3")), alarm = ctx.on(H("binary_sensor/Тревога 1: нет горячей воды"));
  const tE = H("sensor/Boiler Бойлер: температура"), chg = H("binary_sensor/Бойлер: идёт зарядка 5");
  hist.need(tE); if (chg) hist.need(chg);
  const diff = cur != null && set0 != null ? cur - set0 : null;
  const pct = cur != null && set0 ? clamp(cur / set0 * 100, 0, 100) : 0;
  return `<div class="card zc ${charging ? "on" : off ? "off" : "idle"}" data-k="boiler">
    <div class="zt">${ico("drop")}<b>Горячая вода</b><span class="sp"></span>
      ${alarm ? `<span class="badge bad">нет горячей воды</span>` : ""}<span class="badge ${charging ? "on" : ""}">${off ? "выключен" : charging ? "греется" : "готов"}</span></div>
    <div class="zm"><div class="now">${fmt(cur, 1)}<small>°</small></div>
      <div class="muted" style="padding-bottom:4px">${diff == null || off ? "" : Math.abs(diff) < 1 ? "в норме" : diff > 0 ? `+${fmt(diff, 1)}°` : `${fmt(diff, 1)}°`}</div><span class="sp"></span>
      ${off ? `<button class="btn" data-act="hvac" data-eid="${ce}" data-mode="heat">${ico("power")}Включить</button>` :
        `<div class="stepper"><button data-act="step" data-eid="${ce}" data-d="-1">${ico("minus")}</button><div class="sv ${pend != null ? "pend" : ""}">${fmt(setv, 1)}°</div><button data-act="step" data-eid="${ce}" data-d="1">${ico("plus")}</button></div>`}</div>
    <div class="chartable" data-chart="${tE || ""}" data-color="heat" data-title="Горячая вода" data-ref="${set0 ?? ""}" data-spans="${chg || ""}">
      ${spark(hist.series(tE, ctx.hass), {h: 100, color: "heat", ref: set0, spans: chg ? hist.onSpans(chg, ctx.hass) : null})}</div>
    <div class="bar"><i style="width:${pct}%"></i></div>
    <div class="zfoot"><span>до уставки ${set0 != null && cur != null ? fmt(Math.max(0, set0 - cur), 1) + "°" : "—"}</span><span>рециркуляция ${rec ? "работает" : "стоит"}</span>${c.attributes.preset_mode ? `<span>режим: ${esc(String(c.attributes.preset_mode).toLowerCase())}</span>` : ""}</div>
    <div class="zt" style="margin-top:4px"><div class="pills">${(c.attributes.preset_modes || []).map(p => `<button class="pill ${c.attributes.preset_mode === p ? "on" : ""}" data-act="preset" data-eid="${ce}" data-v="${esc(p)}">${esc(p)}</button>`).join("")}</div><span class="sp"></span>
      <label class="tg" title="Нагрев бойлера"><input type="checkbox" data-act="hvacT" data-eid="${ce}" ${off ? "" : "checked"}><i></i></label></div>
  </div>`;
}

Object.assign(BoilernayaPanel.prototype, {
  _chips(ctx) {
    const H = k => ctx.H(k);
    const link = ctx.txt(H(RP_LINK_FAULT));
    const linkText = link === "off" ? "на связи" : link === "on" ? "нет связи с RP2040" : "связь: нет данных";
    const demand = link === "off" ? ctx.txt(H("binary_sensor/Котёл: запрос тепла 6")) : null;
    const out = ctx.num(H("sensor/K1 Улица: температура"));
    const al = this._alarms(ctx);
    return `<span class="chip ${link === "off" ? "ok" : "bad"}"><i class="d"></i>${linkText}</span>
      <span class="chip ${demand === "on" ? "heat" : ""}"><i class="d"></i>котёл ${demand === "on" ? "<b>запрос тепла</b>" : demand === "off" ? "ожидает" : "· нет данных"}</span>
      ${out != null ? `<span class="chip">улица · контроллер <b>${fmt(out, 1)}°</b></span>` : ""}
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
      <div class="grid g-hero g-overview">
        ${this._tile(ctx, {eid: H("sensor/K1 Улица: температура"), label: "Улица", icon: "thermo", color: "cold", cls: "cold", sub: ahead != null ? `по прогнозу ${fmt(ahead, 1)}°` : "", nav: "climate"})}
        ${this._tile(ctx, {eid: H("sensor/K8 Дом: средняя температура"), label: "Дом в среднем", icon: "home", color: "heat", nav: "zones"})}
        ${this._tile(ctx, {eid: tank, label: "Горячая вода", icon: "drop", color: "heat", ref: bc && bc.attributes.temperature, sub: charging ? "греется" : bc ? `уставка ${fmt(+bc.attributes.temperature, 0)}°` : "", nav: "boiler"})}
        ${this._tile(ctx, {eid: H("sensor/K4 Дом: теряет сейчас"), label: "Дом теряет", icon: "flame", color: "heat", spans: demand ? this._hist.onSpans(demand, this._hass) : null, sub: ctx.on(demand) ? (charging ? "запрос ГВС" : "есть запрос тепла") : ctx.txt(demand)==="off" ? "нет запроса" : "нет данных о запросе", nav: "climate"})}
        ${this._tile(ctx, {eid: B("kwh_day"), label: "Сегодня", icon: "bolt", sub: ctx.num(B("rub_day")) != null ? `${fmt(ctx.num(B("rub_day")), 0)} ₽` : "", nav: "energy"})}
        ${this._tile(ctx, {eid: B("kwh_month"), label: "За месяц", icon: "bolt", d: 0, sub: ctx.num(B("rub_month")) != null ? `${fmt(ctx.num(B("rub_month")), 0)} ₽` : "", nav: "energy"})}
      </div>
      <div class="sec">Комнаты</div>
      <div class="grid g-z">${ctx.zones().map(z => zoneCardHtml(ctx, this._hist, ctx.zone(z), {pend: this._pend[ctx.H(ctx.zkey(z, "climate"))]})).join("")}</div>
      <div class="sec">Схема</div>
      <div class="card schcard${this._compact ? " cmp" : ""} click" data-nav="scheme">${heatingScheme(ctx, {compact: this._compact, kind: this._ui.scheme_heat || "flow", hist: this._hist})}</div>`;
  },
  _p_scheme(ctx) {
    const H = k => ctx.H(k);
    const rec = ctx.txt(H("select/Рециркуляция: режим"));
    const k = this._ui.scheme_heat || "flow";
    return `<div class="pills" style="margin-bottom:10px">${HEAT_SCHEMES.map(([id, t]) => `<button class="pill ${id === k ? "on" : ""}" data-act="ui" data-k="scheme_heat" data-v="${id}">${t}</button>`).join("")}</div>
      <div class="card schcard${this._compact ? " cmp" : ""}">${heatingScheme(ctx, {compact: this._compact, kind: k, hist: this._hist, interactive: true})}</div>
      <div class="grid g-hero" style="margin-top:14px">
        ${k === "plan" ? "" : `
          ${this._tile(ctx, {eid: H("sensor/Подача (общая)"), label: "Подача", icon: "thermo", color: "heat", cls: "hot"})}
          ${this._tile(ctx, {eid: H("sensor/Обратка (общая)"), label: "Обратка", icon: "thermo", color: "cold", cls: "cold"})}`}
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
    const fromHA = w && ctx.txt(we) && w.attributes.temperature != null && Number.isFinite(+w.attributes.temperature);
    const t = fromHA ? +w.attributes.temperature : ctx.num(ctx.H("sensor/K1 Улица: температура"));
    const hum = w ? w.attributes.humidity : ctx.num(B("wx_humidity")), wind = ctx.num(B("wx_wind_now")) ?? (w ? w.attributes.wind_speed : null);
    const pres = ctx.num(B("wx_pressure")) ?? (w ? w.attributes.pressure : null), ahead = ctx.num(B("wx_outdoor_ahead"));
    return `<div class="card"><div class="wx">${weatherArt(cond === "sunny" && night ? "clear-night" : cond, night)}
      <div><div class="muted">${fromHA ? "Погода Home Assistant" : "Улица · контроллер"}</div><div class="wt">${fmt(t, 1)}°</div><div class="wd">${esc(WX_RU[cond] || cond || "")}${ahead != null ? ` · через ${Number(ctx.st(ctx.B("wx_outdoor_ahead"))?.attributes?.через_часов) || this._cfg.forecast_hours || 3} ч ${fmt(ahead, 1)}°` : ""}</div>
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
    const fc = ctx.st(B("wx_delta"))?.attributes || {};
    const fh = Math.max(1, Math.min(6, Number(fc.через_часов) || Number(this._cfg.forecast_hours) || 3));
    const at = Date.parse(fc.выпущен || fc.получен);
    const age = Math.floor((Date.now() - at) / 60000);
    const freshness = !Number.isFinite(age) || age < 0 ? "" : age >= 180 ? "Данные устарели"
      : (fc.выпущен ? "Выпущен" : "Получен") + (age ? ` ${age} мин назад` : " сейчас");
    const horizon = H("sensor/A8 Горизонт по комнатам");
    const hasResponse = ctx.num(H("sensor/A9 Запросы котлу с запуска")) != null && !ctx.on(H(RP_LINK_FAULT));
    const vent = ctx.txt(H("text_sensor/A10 Контур вентиляции"));
    const ff = ctx.zones().map(z => {
      const tp = ctx.num(H(ctx.zkey(z, "sensor", "прогноз температуры [Tpred]"))), f = ctx.num(H(ctx.zkey(z, "sensor", "подпитка по погоде [FF]")));
      const sun = ctx.num(H(ctx.zkey(z, "sensor", "ожидаемый рост от солнца [SUN]"))), dt = ctx.num(H(ctx.zkey(z, "sensor", "скорость изменения [dT]")));
      return `<div class="r"><div class="k"><b>${esc(z.name)}</b><small>через ${fmt(ctx.num(H("number/K12 Климат: горизонт прогноза")),0)} мин · ${fmt(tp, 1)}° · скорость ${fmt(dt, 2)}°/ч</small></div><div class="v">${f != null ? `${fmt(f, 0)} %` : "—"}<small class="muted" style="display:block;font-weight:500">солнце +${fmt(sun, 1)}°</small></div></div>`;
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
      ${horizon ? `<div class="sec">Почему меняется нагрев</div>
      <div class="grid g-hero">
        ${ctx.num(horizon)==null ? this._tile(ctx,{label:"Рекомендация дома",icon:"clock",val:hasResponse?"Сбор данных":"Нет данных",sub:hasResponse?"Нужна оценка нагрева и остывания хотя бы одной комнаты":"Проверьте связь с контроллером"}) :
          this._tile(ctx,{eid:horizon,label:"Рекомендация дома",icon:"clock",d:0,sub:fc.по_комнатам?"Применена к прогнозу":"Прогноз по настройке"})}
        ${this._tile(ctx,{eid:H("sensor/A9 Запросы котлу с запуска"),label:"Запросы с запуска RP",icon:"flame",d:0,sub:"Включая ГВС"})}
        ${this._tile(ctx,{chart:false,label:"Водяной преднагрев",icon:"fan",val:vent||"—",sub:vent==="Нет сигнала"?"Проверяйте связь, если подключён водяной контур":"Сигнал от вентиляции"})}
      </div>
      <div class="card"><div class="rows">${ctx.zones().map(z=>{
        const eid=H(`text_sensor/A${z.n} Отклик зоны ${z.n}`);
        return eid?`<div class="r"><div class="k"><b>${esc(z.name)}</b><small>${esc(ctx.txt(eid)||"—")}</small></div></div>`:"";
      }).join("")}</div><div class="muted">Процент показывает расчётную долю нагрева. Время на 1 °C оценено по воздуху. Для рекомендации нужны обе скорости и R² от 45%. Это отдельная оценка от общего прогресса обучения. При резком изменении температуры обучение комнаты временно приостанавливается.</div></div>` : ""}
      <div class="sec">Погода для контроллера</div>
      <div class="grid g-hero">
        ${this._tile(ctx, {eid: H("sensor/K1 Улица: температура"), label: "Улица", icon: "thermo", color: "cold", cls: "cold"})}
        ${this._tile(ctx, {eid: B("wx_outdoor_ahead"), label: `Через ${fh} ч по прогнозу`, icon: "thermo", color: "cold"})}
        ${this._tile(ctx, {eid: B("wx_delta"), label: `Изменение за ${fh} ч`, icon: "thermo", color: "acc", sub: freshness})}
        ${this._tile(ctx, {eid: B("wx_wind_now"), label: "Ветер", icon: "wind", color: "acc", sub: ctx.num(B("wx_wind_ahead")) != null ? `через ${fh} ч ${fmt(ctx.num(B("wx_wind_ahead")), 1)} м/с` : ""})}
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
      ${boilerCardHtml(ctx, this._hist, this._pend[ce])}
      <div class="grid" style="align-content:start">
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
    const costAtTariff = eid => {
      const cost = ctx.st(eid)?.attributes.cost_at_current_tariff;
      return Number.isFinite(cost) ? `≈ ${fmt(cost, 0)} ₽ по текущему тарифу` : "";
    };
    const fc = part > 0.03 && rubM != null ? rubM / part : null, fck = part > 0.03 && kwhM != null ? kwhM / part : null;
    const lvl = H("select/Счётчик энергии: мощность котла"), ls = ctx.st(lvl);
    return `<div class="grid g-hero">
        ${this._tile(ctx, {eid: B("kwh_day"), label: "Энергия сегодня", icon: "bolt", sub: ctx.num(B("rub_day")) != null ? `${fmt(ctx.num(B("rub_day")), 0)} ₽` : ""})}
        ${this._tile(ctx, {eid: B("kwh_month"), label: "Энергия за месяц", icon: "bolt", d: 0, sub: rubM != null ? `${fmt(rubM, 0)} ₽` : ""})}
        ${this._tile(ctx, {label: "Прогноз на месяц", icon: "calendar", val: fc != null ? Math.round(fc) : null, d: 0, unit: " ₽", sub: fck != null ? `≈ ${fmt(fck, 0)} кВт·ч` : "мало данных"})}
        ${this._tile(ctx, {eid: B("boiler_load_24h"), label: "Загрузка котла за сутки", icon: "flame", color: "heat", d: 0})}
        ${this._tile(ctx, {eid: B("energy_heat"), label: "Отопление, всего", icon: "flame", color: "heat", d: 0, sub: costAtTariff(B("energy_heat"))})}
        ${this._tile(ctx, {eid: B("energy_dhw"), label: "Горячая вода, всего", icon: "drop", color: "cold", d: 0, sub: costAtTariff(B("energy_dhw"))})}
      </div>
      ${ls ? `<div class="card" style="margin-top:14px"><h3>${ico("bolt")} Мощность котла</h3><div class="pills">${(ls.attributes.options || []).map(o => `<button class="pill ${o === ls.state ? "on" : ""}" data-act="select" data-eid="${lvl}" data-v="${esc(o)}">${esc(o)}</button>`).join("")}</div>
        <div class="muted" style="margin-top:8px">Укажите ступень, на которую включены автоматы котла, — по ней считается энергия.</div></div>` : ""}`;
  },
  _temperatureDiagnostics(ctx) {
    const slots = ctx.cfg.temperatureSlots || [];
    const zones = ctx.cfg.zones || [];
    const rows = [];
    let noData = false;
    slots.forEach(([n, kind], slot) => {
      const info = ctx.txt(ctx.H(`text_sensor/SN Диагностика ${slot}`));
      if (!info || info === "Не назначен") return;
      if (info === "Нет диагностики RP") { noData = true; return; }
      const [level, ...details] = info.split(" · ");
      const zone = zones.find(z => z.n === n);
      const label = n ? `${zone?.name || "Зона " + n} · ${kind}` : kind;
      const rank = ["Нет показаний", "Данные устарели"].includes(level) ? 0
        : level === "Нестабильно" ? 1 : level === "Норма" ? 3 : 2;
      rows.push({rank, html: `<div class="r" style="flex-wrap:wrap;gap:4px 10px">
        <div class="k" style="flex-basis:160px;overflow-wrap:anywhere">${esc(label)} <span class="muted">SL${slot}</span></div>
        <span class="badge ${["bad","warn","warn","ok"][rank]}">${esc(level)}</span>
        ${details.length ? `<small class="muted" style="flex-basis:100%">${esc(details.join(" · "))}</small>` : ""}
      </div>`});
    });
    if (!rows.length && !(noData && /^7\.4\.[7-9]/.test(ctx.txt(ctx.H("text_sensor/RP прошивка: версия")) || ""))) return "";
    const held = ctx.txt(ctx.H("text_sensor/SN Удержание температуры"));
    return `<div class="card" style="grid-column:1/-1"><h3>${ico("thermo")} Датчики температуры</h3>
      ${rows.length ? `<div class="muted">Сбои при первом чтении за последние 32 опроса. От 4 сбоев — нестабильная связь. Счётчики повторов и потерь ведутся с запуска RP или смены датчика.</div>
        ${held?.startsWith("Z") ? `<p>Показано последнее подтверждённое значение до 6 с · ${esc(held)}</p>` : ""}
        <div class="rows">${rows.sort((a,b) => a.rank - b.rank).map(r => r.html).join("")}</div>`
        : '<div class="muted">Нет свежих данных диагностики от RP2040.</div>'}
    </div>`;
  },
  _p_diag(ctx) {
    const H = k => ctx.H(k);
    const faultRow = (key, label, problem, note = "") => {
      const state = ctx.txt(H(key));
      const badge = state === "on" ? "bad" : state === "off" ? "ok" : "";
      const text = state === "on" ? problem : state === "off" ? (note || "в порядке") : "нет данных";
      return `<div class="r"><div class="k">${esc(label)}</div><span class="badge ${note && state === "off" ? "" : badge}">${esc(text)}</span></div>`;
    };
    const rows = FAULTS.map(([key, label]) => faultRow(key, label, "проблема")).join("");
    const zrows = ctx.zones().map(z => {
      const info = ctx.txt(H(`text_sensor/A${z.n} Отклик зоны ${z.n}`)) || "";
      const reason = info.split(" · ")[1];
      const note = info === "Нет связи с RP" ? info : ["Предел пола","Зона отключена","Отопление отключено","Датчик","ГВС или переход","Приток тепла","Восстановление","Резкое охлаждение","Скачок показаний"].includes(reason) ? reason : "";
      return faultRow(`binary_sensor/Зона ${z.n}: неисправность ${12 + z.n}`, z.name, "неисправность", note);
    }).join("");
    return `<div class="grid g-2">
      <div class="card"><h3>${ico("alert")} Неисправности</h3><div class="rows">${rows}
        ${this._row(ctx, H("binary_sensor/Тревога 1: нет горячей воды"), "Нет горячей воды", "alarm")}
        ${this._row(ctx, H("binary_sensor/Тревога 2: дом не прогревается"), "Дом не прогревается", "alarm")}</div></div>
      <div class="card"><h3>${ico("home")} Зоны</h3><div class="rows">${zrows}</div></div>
      <div class="card"><h3>${ico("bolt")} Контроллер</h3><div class="rows">
        ${this._row(ctx, H("text_sensor/RP прошивка: версия"), "Прошивка RP2040")}
        ${this._row(ctx, H("sensor/ESP: уровень сигнала Wi-Fi"), "Wi-Fi ESP")}
        ${this._row(ctx, H("sensor/ESP: аптайм"), "Аптайм ESP")}
        ${this._row(ctx, H("text_sensor/ESP reset reason"), "Причина перезапуска ESP")}
        ${this._row(ctx, H("sensor/Аптайм контроллера"), "Аптайм RP2040")}
        ${this._row(ctx, H("binary_sensor/Настройки: эхо от RP2040 получено 34"), "Настройки дошли до RP2040")}
      </div></div>
      <div class="grid" style="align-content:start">
        ${this._tile(ctx, {eid: H("sensor/Подача (общая)"), label: "Подача", icon: "thermo", color: "heat"})}
        ${this._tile(ctx, {eid: H("sensor/Обратка (общая)"), label: "Обратка", icon: "thermo", color: "cold"})}
      </div>
      ${this._temperatureDiagnostics(ctx)}</div>`;
  },
  _p_settings(ctx) {
    const lb = this._lockbar(ctx);
    const topics = SETTINGS_HEAT.map(([title,keys],i)=>({title,i,
      rows:keys.map(k=>this._ctl(ctx,k,lb.locked)).filter(Boolean)})).filter(t=>t.rows.length);
    const current=topics.find(t=>t.i===this._heatTopic);
    const guide=["Сценарии и мощность","Солнце, улица и ветер","Нагрев и расписание","Защита и сообщения",
      "Котёл и преднагреватель","Коэффициенты регулирования","Тариф и счётчик"];
    if(current)return lb.html+`<button class="btn" data-act="heat-topic" data-v="-1">‹ Все темы</button>
      <div class="card" style="margin-top:12px"><h3>${esc(current.title)}</h3>
      ${current.i===4?'<div class="muted">Длинный цикл объединяет запросы, возможны большие колебания температуры. Адрес 0 для передачи через HA, 214–216 для собственного узла RTU. Сигнал не включает котёл.</div>':""}
      <div class="rows">${current.rows.join("")}</div></div>`;
    return lb.html+`<div class="grid g-2">${topics.map(t=>`<button class="card" style="text-align:left;color:inherit;font:inherit;cursor:pointer" data-act="heat-topic" data-v="${t.i}">
      <h3>${ico(["flame","wind","drop","alert","fan","chart","bolt"][t.i])} ${esc(t.title)} ›</h3>
      <span class="muted">${guide[t.i]} · ${t.rows.length}</span></button>`).join("")}</div>`;
  },
});
