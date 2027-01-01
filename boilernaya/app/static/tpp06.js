// Local Linux panel service. Discovery only reads existing HA observations.
const PanelWifi = (() => {
  const request = (action, opts = {}) => api("api/tpp06/service", {action, ...opts});
  let session = "", needsLogin = false, allowSave = false;
  function disconnect() {
    const token = session;
    session = "";
    needsLogin = false;
    allowSave = false;
    if (token) void request("close",{token}).catch(()=>{});
  }
  const labels = {
    stock: "Штатный запуск Tuya", legacy: "Прежний мультизагрузчик",
    ours: "Автозапуск «Бойлерной»", unknown: "Неизвестная схема запуска"
  };
  const recover = {
    working:"Вернуть проверенную копию", program:"Восстановить запуск установленной программы",
    original:"Перенести прежнюю программу «Бойлерной»", install:"Собрать и установить ESPHome"
  };
  const running = {
    staged:"Пока работает прежняя программа. Замена подготовлена.",
    starting:"Программа запускается", waiting:"Ожидание API ESPHome", checking:"Проверка работы в течение двух минут",
    ready:"Проверка пройдена, резервная копия готова", no_backup:"API работает, не удалось сохранить резервную копию",
    retry:"Служба повторяет запуск", maintenance:"Служба остановила повторы. Выберите восстановление.",
    rolled_back:"Восстановлена предыдущая рабочая программа"
  };
  let busy = false, inventory, view, ip = "", expected = "", error = "", timer, until = 0, info = "";
  const visible = () => document.querySelector("[data-panel-wifi]");
  const disabled = () => busy ? "disabled" : "";
  const button = (action, title, secondary = true) =>
    `<button type="button" class="${secondary ? 'secondary' : ''}" data-panel-action="${action}" ${disabled()}>${esc(title)}</button>`;
  function entry() {
    return `<div class="lbl2">Панель по Wi-Fi</div><div class="tiles">
      <button type="button" class="tile" data-panel-open><span class="ti">▥</span><span>
      <b>TPP06</b><small>Первая установка и восстановление запуска через ADB</small></span></button></div>`;
  }
  function card(v) {
    const booted = v.phase === "booted" && v.kind === "ours";
    const ready = v.api === "yes" && ["ready","no_backup","rolled_back"].includes(v.state);
    const success = booted && v.verified && ready && v.linked && v.state !== "rolled_back";
    const notes = [];
    if (v.automatic) notes.push("Выполнен автоматический вход.");
    if (v.saveOK === true) notes.push("Автовход включён для вашей учётной записи Home Assistant.");
    if (v.saveOK === false) notes.push("Вход выполнен. Настроить автовход на этой панели не удалось.");
    if (v.kind === "unknown") notes.push("Схема запуска не распознана. Доступна только диагностика.");
    if (v.relay === "separate") notes.push("У панели отдельная служба реле. Автоматическая замена недоступна.");
    if (v.kind === "legacy") {
      if (v.boot_policy === "one-shot" && v.only !== "yes") notes.push("Однократный запуск. После отключения питания панель может вернуться к Tuya.");
      else if (v.boot_policy === "persistent") notes.push("Постоянный запуск ESPHome" + (v.persistent_confirmed === "no" ? " ещё не подтверждён." : "."));
      else if (v.boot_policy) notes.push("Правило загрузки · " + v.boot_policy);
      if (v.active_mode) notes.push("Последний записанный режим · " + v.active_mode);
      if (v.mode) notes.push("Записанный выбор на следующий запуск · " + v.mode);
      if (v.failure_count && v.failure_count !== "0") notes.push("Счётчик сбоев прежнего запуска · " + v.failure_count);
      if (v.pending === "yes") notes.push("Прежняя служба не отметила запуск как завершённый.");
      if (v.only === "yes") notes.push("В прежнем загрузочном профиле отключён автоматический возврат к Tuya.");
      if (v.reason) notes.push("Причина последнего возврата · " + v.reason);
    }
    if (v.phase === "staging" || v.phase === "committing") notes.push("Предыдущая запись не подтверждена. Перед перезагрузкой файлы проверяются повторно.");
    if (v.phase === "prepared") notes.push("Файлы записаны и проверены. Перезагрузите панель для запуска.");
    if (v.phase === "restart_requested") notes.push("Запрос на перезагрузку сохранён. Ожидаю нового запуска. Повторно запрос не отправляю.");
    if (v.phase === "unexpected") notes.push("После перезапуска обнаружен другой сценарий загрузки.");
    if (v.phase === "changed") notes.push("Программа или сценарий изменились. Установка не подтверждена.");
    if (v.verified) notes.push("После перезагрузки файлы программы и запуска совпали с записанными.");
    if (v.api === "yes") notes.push(v.linked ? "Home Assistant видит узел TPP06" : "Связь с Home Assistant пока не подтверждена");
    if (v.kind === "ours" && v.state) notes.push(running[v.state] || v.state);
    if (v.actions.includes("original")) notes.push("Прежний файл найден. Перед переносом проверю, что это программа «Бойлерной».");
    const active = v.kind === "ours" && (ready || ["checking","starting","waiting","retry"].includes(v.state));
    const actions = v.actions.map(k => button(k,recover[k],k !== v.actions[0])).join("");
    return `<div class="lbl2">${success ? "Установка подтверждена" : esc(labels[v.kind])}</div>
      <b>${esc(v.ip)}</b> · ${esc(v.mac)}
      <div class="hint">${esc([v.arch,v.kernel,v.profile==="anyka" ? "Профиль TPP06-Z-AK" : v.screen?.replace(",","×"),v.bpp && (v.bpp+" бит")].filter(Boolean).join(" · "))}</div>
      <div class="hint">Свободно ${Math.floor(Number(v.space)/1024)} МиБ · API ${v.api === "yes" ? "доступен" : "не отвечает"} · OTA ${v.ota === "yes" ? "доступно" : "недоступно"}</div>
      ${notes.map(s => `<div class="hint">${esc(s)}</div>`).join("")}
      <div class="row act" style="flex-wrap:wrap;gap:8px">
        ${v.restart ? button("reboot","Перезагрузить панель",false) : ""}
        ${!v.restart && v.phase !== "restart_requested" && ready && !v.linked && v.config ? button("adopt","Подключить к Home Assistant",false) : ""}
        ${!v.restart && v.phase !== "restart_requested" && ready && v.ota === "yes" && v.config ? button("ota","Обновить по OTA") : ""}
        ${active ? "" : actions}
      </div>
      ${active && actions ? `<details><summary>Восстановление</summary><div class="row act" style="flex-wrap:wrap;gap:8px">${actions}</div></details>` : ""}`;
  }
  function page() {
    return `<div data-panel-wifi style="overflow-wrap:anywhere">
      <div class="wzhead"><h2>Панель TPP06</h2><div class="hint">Выберите панель, которую видит Home Assistant, или введите IP. Для первой установки и восстановления нужен разрешённый ADB по Wi-Fi на порту 5555.</div></div>
      ${inventory ? `<div class="lbl2">В домашней сети</div><div class="tiles">
        ${inventory.devices.map((d,i)=>`<button type="button" class="tile" data-panel-choose="${i}" ${disabled()}><span><b>${esc(d.name)}</b><small>${esc(d.ip)} · ${esc(d.mac || "MAC при проверке")}</small></span></button>`).join("")}
        </div>${inventory.devices.length ? "" : '<div class="hint">В HA пока нет известных адресов. IP можно посмотреть в списке клиентов роутера.</div>'}
        ${button("list","Обновить список") }
        ${inventory.adb ? "" : `<div class="hint">Для связи нужен пакет android-tools внутри приложения.</div>${button("tools","Установить инструменты ADB",false)}`}
        <label class="field" style="display:block;margin:16px 0 8px">IP панели<input style="width:100%" type="text" inputmode="decimal" autocomplete="off" placeholder="192.168.1.25" data-panel-ip value="${esc(ip)}" ${disabled()}></label>
        ${inventory.adb ? button("inspect",view ? "Проверить снова" : "Проверить панель",!!view) : ""}` : error ? button("list","Повторить") : ""}
      <div role="status" class="hint">${esc(busy ? "Выполняю проверку…" : info)}</div>
      ${error ? `<p role="alert" class="warn">${esc(error)}</p>` : ""}
      <div data-panel-result>${needsLogin ? `<div class="lbl2">Вход в Linux панели</div>
        <p>Панель ${esc(ip)} запросила пароль Linux после ввода имени root. Проверьте адрес. Используйте только доверенную домашнюю сеть.</p>
        <label class="field">Пароль root этой панели<input data-panel-pass type="password" maxlength="128"
          autocapitalize="off" spellcheck="false" autocomplete="off" ${disabled()}></label>
        ${allowSave ? `<label style="display:flex;align-items:center;gap:8px;margin:12px 0">
          <input type="checkbox" data-panel-save style="width:20px;height:20px;flex-shrink:0" ${disabled()}>Включить автовход для этой панели</label>
          <p class="hint">Для автовхода «Бойлерная» сохранит пароль в зашифрованном виде в дополнении HA и запишет метку на панель. Без галочки пароль нужен только на этот сеанс.</p>` :
          '<p class="hint">Автовход недоступен для этого подключения ADB. Пароль нужен только на этот сеанс.</p>'}
        ${button("login","Войти и проверить",false)} ${button("cancel","Отмена")}` : view ? card(view) : ""}</div>
      ${inventory?.saved?.length ? `<details style="margin-top:16px"><summary>Автовход на панели</summary>
        ${inventory.saved.map((hw,i)=>`<div class="row act" style="flex-wrap:wrap;gap:8px"><span>${esc(hw)}</span>
          <button type="button" class="secondary" data-panel-forget="${i}" ${disabled()}>Забыть пароль</button></div>`).join("")}</details>` : ""}
      <div class="hint" style="margin-top:16px">При установке меняется запуск программы в Linux. Сеть и настройки сохраняются на панели. Загрузчик и разделы памяти остаются без изменений.</div>
    </div>`;
  }
  async function inspect(password,saveLogin=false) {
    const data = await request(password===undefined ? "inspect" : "login",{ip,expected,token:session,password,saveLogin});
    session = data.token;
    needsLogin = !!data.login;
    allowSave = !!data.allowSave;
    if (data.saved) inventory.saved=data.saved;
    if (needsLogin) {
      view = null;
      until = 0;
      return;
    }
    view = data;
    ip = data.ip;
    expected = data.mac;
    if (data.phase === "booted" && ["maintenance","rolled_back","ready","no_backup"].includes(data.state)) until = 0;
  }
  async function install(action) {
    const token = view.token;
    const m = modal("TPP06 · " + recover[action]);
    const step = msg => {m.status(msg); m.add(msg+"\n");};
    try {
      if (action === "install") {
        step("Проверяю ESPHome Device Builder…");
        const esp = await loadEsp();
        if (esp.addon?.state !== "started") throw new Error("Установите и запустите ESPHome Device Builder в HA.");
        step("Подготавливаю конфигурацию для " + view.mac);
        const p = await request("prepare",{token});
        step("Собираю " + p.config + " для ARMv5TE…");
        if (!await esphomeCmd("compile",{configuration:p.config},m)) throw new Error("Сборка не завершена. Панель не изменена.");
        step("Проверяю формат и архитектуру файла…");
        const {buf} = await fetchFirmware(p.config,"program");
        checkTpp06Elf(buf);
        step("Проверяю панель, сохраняю файлы запуска, записываю и сверяю копии…");
        const res = await fetch("api/tpp06/program", {method:"POST", headers:{
          "Content-Type":"application/octet-stream", "X-TPP06-Session":token}, body:buf});
        const result = await res.json().catch(()=>({}));
        if (!res.ok || !result.ok) throw new Error(result.error || "Ответ прерван. Проверьте панель снова.");
      } else {
        step("Проверяю прежнюю программу, сохраняю настройки и сверяю запись…");
        await request("recover",{token, source:action});
      }
      m.status("Запись проверена. Закройте окно и подтвердите перезагрузку.", "good");
      view = null;
      await inspect();
    } catch (e) {
      m.status(e.message,"bad");
      m.log(true);
      throw e;
    } finally { m.done(); }
  }
  function select(address, hw) {
    clearTimeout(timer);
    disconnect();
    until = 0;
    view = null;
    ip = address;
    expected = hw || "";
    error = info = "";
  }
  async function run(action,hw) {
    if (busy) return;
    if (action==="cancel") {select(ip,expected);render();return;}
    let password, saveLogin=false;
    if (action==="forget" && (!hw || !confirm("Отключить автовход и удалить сохранённый пароль для "+hw+"?"))) return;
    if (action==="login") {
      const field=visible()?.querySelector("[data-panel-pass]");
      if (!field?.value) return toast("Введите пароль панели",true);
      password=field.value;
      saveLogin=visible().querySelector("[data-panel-save]")?.checked === true;
      field.value="";
    }
    if (action==="inspect" && needsLogin) disconnect();
    if (recover[action] && !confirm(recover[action]+" на "+view.ip+" ("+view.mac+")? Будет заменён сценарий запуска Linux. Перезагрузка подтверждается отдельно.")) return;
    if (action === "reboot" && !confirm("Перезагрузить TPP06 "+view.ip+" сейчас? На время запуска управление реле может прерваться.")) return;
    if (action === "ota") return flashEsp("tpp06",{config:view.config,port:"OTA"});
    clearTimeout(timer);
    busy = true;
    error = info = "";
    render();
    try {
      if (action === "list" || action === "tools") {
        if (action === "tools") await request("tools");
        inventory = await request("list");
      } else if (action === "forget") {
        inventory.saved=(await request("forget",{mac:hw})).saved;
        if (view?.mac===hw) {session="";select(ip,expected);}
        info="Сохранённый пароль удалён.";
      } else if (action === "inspect" || action === "login") {
        await inspect(password,saveLogin);
        password=undefined;
        if (action==="login" && view?.phase==="booted" && !["ready","no_backup","rolled_back","maintenance"].includes(view.state)) until=Date.now()+300000;
      } else if (recover[action]) {
        await install(action);
      } else if (action === "reboot") {
        const token = view.token;
        view = null;
        session = "";
        until = Date.now()+300000;
        await request("reboot",{token});
        info = "Запрос отправлен. Проверяю новый запуск и доступность API до пяти минут.";
      } else if (action === "adopt") {
        await request("adopt",{token:view.token});
        info = "Запрос передан в HA. После подключения разрешите действия Home Assistant в настройках ESPHome.";
        await inspect();
      }
    } catch (e) {
      if (action === "inspect" || action === "login" || recover[action]) {
        view = null;
        disconnect();
      }
      error = e.message;
      if (until > Date.now()) info = "Связь может прерваться при запуске. Проверка повторится автоматически.";
    } finally {
      busy = false;
      if (visible()) {
        if (until > Date.now()) timer = setTimeout(()=>{if (visible()) run("inspect");},12000);
        else if (until) {until = 0; info = "Проверка по времени завершена. Если IP сменился, обновите список и выберите панель заново.";}
        render();
      } else disconnect();
    }
  }
  function bind(root) {
    root.querySelectorAll("[data-panel-open]").forEach(b=>b.onclick=()=>{
      if (S.ha?.entry) rewiz = true;
      WZ.mode = "flash"; flReset("tpp06"); inventory = null; select("");
      window.scrollTo(0,0); render();
    });
    const pane = root.querySelector("[data-panel-wifi]");
    if (!pane) {clearTimeout(timer); if (!busy) disconnect(); return;}
    if (!inventory && !busy && !error) {void run("list");return;}
    pane.querySelectorAll("[data-panel-action]").forEach(b=>b.onclick=()=>run(b.dataset.panelAction));
    pane.querySelectorAll("[data-panel-forget]").forEach(b=>b.onclick=()=>run("forget",inventory.saved[Number(b.dataset.panelForget)]));
    const pass = pane.querySelector("[data-panel-pass]");
    if (pass) pass.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();run("login");}};
    pane.querySelectorAll("[data-panel-choose]").forEach(b=>b.onclick=()=>{
      const d = inventory.devices[Number(b.dataset.panelChoose)];
      select(d.ip,d.mac);
      if (inventory.adb) void run("inspect"); else render();
    });
    const input = pane.querySelector("[data-panel-ip]");
    if (input) {
      input.oninput=()=>{
        select(input.value);
        pane.querySelector("[data-panel-result]").replaceChildren();
        pane.querySelector('[role="alert"]')?.remove();
      };
      input.onkeydown=e=>{if (e.key==="Enter" && inventory.adb) run("inspect");};
    }
  }
  return {bind,page,entry};
})();
