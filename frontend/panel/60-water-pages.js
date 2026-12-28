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
  _septicCard(ctx, full = false) {
    const W = k => ctx.W(k), B = k => ctx.B(k);
    const pres = ctx.st(W("switch/Septic present"));
    if (!ctx.st(W("sensor/Septic 24h")) || (pres && pres.state === "off")) return "";
    const bar = (label, hint, eid, warnK, maxK) => {
      if (!eid || !ctx.st(eid)) return "";
      const v = ctx.num(eid), wv = ctx.num(W(warnK)), mx = ctx.num(W(maxK));
      // шкала с запасом за максимумом, чтобы метка «макс» не прилипала к краю
      const top = Math.max((mx || wv || 0) * 1.15, v || 0) || 1, pc = x => clamp(x / top * 100, 0, 100).toFixed(1);
      const lvl = mx != null && v >= mx ? "bad" : wv != null && v >= wv ? "warn" : "ok";
      const col = lvl === "bad" ? "var(--bad)" : lvl === "warn" ? "var(--warn)" : "var(--ok)";
      const fill = lvl === "ok" ? "var(--ok)" : `linear-gradient(90deg,var(--ok),${col})`;
      this._hist.need(eid);
      return `<div class="sept chartable" data-chart="${eid}" data-color="${lvl === "ok" ? "ok" : "warn"}" data-title="Септик: ${esc(label.toLowerCase())}"${mx != null ? ` data-ref="${mx}"` : ""}>
        <div class="sh"><div><b>${label}</b><div class="muted">${hint}</div></div><span class="sp"></span>
          <div class="sv"><b style="color:${lvl === "ok" ? "var(--ink)" : col}">${fmt(v, 0)}</b> <span class="muted">л${mx != null ? ` · ${Math.round((v || 0) / mx * 100)} %` : ""}</span></div></div>
        <div class="sbar"><i style="width:${pc(v || 0)}%;background:${fill}"></i>
          ${wv != null ? `<em class="w" style="left:${pc(wv)}%"></em>` : ""}${mx != null ? `<em class="m" style="left:${pc(mx)}%"></em>` : ""}</div>
        <div class="slab">${wv != null ? `<span><i class="dw"></i>предупреждение ${fmt(wv, 0)} л</span>` : ""}${mx != null ? `<span><i class="dm"></i>максимум ${fmt(mx, 0)} л</span>` : ""}</div></div>`;
    };
    const day = ctx.num(B("septic_day")), mon = ctx.num(B("septic_month"));
    return `<div class="card"><h3>${ico("septic")} Септик <span class="sp"></span>${mon != null ? `<span class="muted" style="font-weight:600">за месяц ${fmt(mon / 1000, 1)} м³</span>` : ""}</h3>
      ${bar("Залп за 1 ч", "разовый сброс", W("sensor/Septic 1h"), "number/Septic 1h warning", "number/Septic 1h maximum")}
      ${bar("Нагрузка за 24 ч", "скользящие сутки", W("sensor/Septic 24h"), "number/Septic 24h warning", "number/Septic 24h maximum")}
      ${bar("С полуночи", "по нему суточные уведомления", W("sensor/Septic today") || B("septic_day"), "number/Septic 24h warning", "number/Septic 24h maximum")}</div>`;
  },
  _p_w_overview(ctx) {
    const al = this._alertsW(ctx), vs = this._valves(ctx);
    const regs = vs.filter(v => ctx.on(this._vk(ctx, v, "binary_sensor/Regenerating")));
    return `${al.length ? `<div class="banner">${ico("alert")}<div><b>Требует внимания</b><div class="muted">${al.map(esc).join(" · ")}</div></div></div>` : ""}
      ${regs.length ? `<div class="banner info">${ico("regen")}<div><b>Идёт регенерация: ${regs.map(v => v.name.toLowerCase()).join(", ")}</b><div class="muted">Вода в дом идёт через байпас клапана. Управление — на вкладке «Регенерации».</div></div></div>` : ""}
      <div class="grid g-2">${vs.map(v => this._valveCard(ctx, v)).join("")}</div>
      <div class="grid g-3" style="margin-top:14px">${this._saltCard(ctx)}${this._septicCard(ctx)}${this._filtersCard(ctx)}</div>
      <div class="sec">Схема</div>
      <div class="card schcard${this._compact ? " cmp" : ""} click" data-nav="w_scheme">${waterScheme(ctx, {compact: this._compact, kind: this._ui.scheme_water || "flow"})}</div>`;
  },
  _p_w_scheme(ctx) {
    const W = k => ctx.W(k), S = k => ctx.S(k);
    const k = this._ui.scheme_water || "flow";
    return `<div class="pills" style="margin-bottom:10px">${WATER_SCHEMES.map(([id, t]) => `<button class="pill ${id === k ? "on" : ""}" data-act="ui" data-k="scheme_water" data-v="${id}">${t}</button>`).join("")}</div>
      <div class="card schcard${this._compact ? " cmp" : ""}">${waterScheme(ctx, {compact: this._compact, kind: k})}</div>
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
    return `${this._septicCard(ctx, true)}<div class="grid g-hero" style="margin-top:14px">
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
        "W:switch/Notify salt", "W:switch/Notify BB20", "S:switch/Notify brine refill", "S:switch/Notify brine regeneration quality", "S:switch/Notify salt sensor", "B:notify_water", "B:notify_phones", "B:alice_voice", "B:test_notify"]],
    ];
    return lb.html + this._settingsGrid(ctx, secs, lb.locked);
  },
});
