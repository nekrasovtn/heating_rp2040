// Screen images use removable media. The USB microcontroller flashers must never handle them.
const MoyScreens=(()=>{
  function flash(key) {
    const w=key==="w2", device=w?"Tanix W2 · S905W2":"Orange Pi 3 LTS · H6";
    return `<div class="wzhead"><div class="lbl2">Мой дом OS · developer</div><h2>${device}</h2></div>
      <section class="dash" data-image="${key}">
        <h3>1. Проверьте образ</h3>
        <p class="hint">Файл ${key}.img.xz из комплекта «Мой дом OS». Подключите ${w?"флешку USB":"карту microSD"} от 4 ГБ к компьютеру. Проверка выполняется здесь, файл остаётся на компьютере.</p>
        <input type="file" accept=".xz"><p class="hint" role="status" data-verify>Выберите сжатый файл перед записью.</p>
        <details><summary>Контрольная сумма SHA-256</summary><code style="overflow-wrap:anywhere" data-sha></code></details>
        <h3>2. Запишите ${w?"флешку":"карту"}</h3>
        <p class="hint">В <a href="https://www.raspberrypi.com/software/" target="_blank" rel="noopener noreferrer">Raspberry Pi Imager</a> выберите свой образ и нужный съёмный носитель. Отключите настройку пользователя. Запись удалит данные на выбранном носителе. Дождитесь проверки.</p>
        <h3>3. ${w?"Загрузите приставку с USB":"Вставьте microSD"}</h3>
        <p class="hint">${w?"При отключённом питании подключите USB и Ethernet. Если приставка не запускает флешку сама, удерживайте Recovery при включении до начала загрузки. Установка в eMMC доступна только поверх совместимого Linux Devmfc. На самой панели откройте «Экран → Проверить установку на eMMC». После записи выключите приставку, извлеките флешку и снова включите питание.":"Отключите питание, вставьте карту и подключите HDMI, USB-сенсор и Ethernet. Включите плату. Для Wi-Fi откройте «Экран → Сеть»."}</p>
        <h3>4. Подключите к дому</h3>
        <p class="hint">Войдите на экране в этот Home Assistant. Откройте «Экран → Получить код». В «Бойлерной» выберите «Панели → Сенсорные экраны».</p>
        <div class="row"><button data-flreset class="secondary">Другая плата</button><button data-flexit>Готово</button></div>
      </section>`;
  }
  function html() {
    return `<section class="dash" data-screens><div class="row spread"><b>Сенсорные экраны</b><button class="secondary" data-reload>Обновить</button></div>
      <p class="hint">Мой дом OS · HDMI и USB-сенсор</p><div data-list></div>
      <details><summary>Подключить экран</summary><form style="display:grid;gap:12px;padding:12px 0">
      <small>На экране войдите в этот дом и нажмите «Экран → Получить код».</small>
      <label>Название<input name="title" maxlength="40" placeholder="Например, прихожая" required></label>
      <label>Код с экрана<input name="pin" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="off" placeholder="6 цифр" required></label>
      <button>Подключить</button></form></details>
      <p class="hint" role="status" data-status></p>
      <details><summary>Установить Мой дом OS</summary>
      <p class="hint">В мастере выберите раздел «Сенсорные экраны» и модель платы.</p>
      <button data-flashonly class="secondary">Открыть мастер прошивки</button></details></section>`;
  }
  function card(d){
    const c=(k,t)=>`<button class="secondary" data-act="${k}">${t}</button>`;
    return `<article data-unit="${esc(d.uid)}" style="border-top:1px solid #8790a633;padding:16px 0">
      <div class="row spread"><b>${esc(d.name)}</b><span class="chip">${d.online?(d.awake?"Экран включён":"Экран погашен"):"Нет связи"}</span></div>
      ${d.online?`<p class="hint">${d.board==="w2"?"Tanix W2":"Orange Pi 3 LTS"} · ${+d.width}×${+d.height} · ОС ${esc(d.version)} · интерфейс ${esc(d.ui)}</p>
      <label>Яркость изображения · <output>${+d.brightness}</output>% <input type="range" min="10" max="100" value="${+d.brightness}"></label>
      <div class="row" style="flex-wrap:wrap;gap:8px">${d.awake?c("sleep","Погасить"):c("wake","Разбудить")}${c("ui","Проверить интерфейс")}${c("check","Проверить ОС")}</div>
      <p class="hint">${esc(d.message)}</p>
      ${d.available&&!d.busy?c("update","Установить ОС "+esc(d.available)):""}`:""}
      <details><summary>Управление</summary>${d.online?`<label>Гасить через <select data-idle>${[0,1,5,10,15,30,60].map(n=>`<option value="${n}" ${n===d.idle?"selected":""}>${n?n+" мин":"Никогда"}</option>`).join("")}</select></label>`:""}
      ${c("remove","Отвязать экран")}</details></article>`;
  }
  function bind(root) {
    const page=root.querySelector("[data-image]");
    if(page){
      const result=page.querySelector("[data-verify]"),field=page.querySelector("input");
      fetch("static/images.json",{cache:"no-store"}).then(r=>r.json()).then(data=>{
        const target=data[page.dataset.image];
        page.querySelector("[data-sha]").textContent=target.sha256;
        field.onchange=async()=>{
          const f=field.files[0];if(!f)return;
          if(f.size!==target.size){result.textContent="Размер отличается. Не записывайте файл.";return}
          if(!window.crypto?.subtle){result.textContent="Для проверки в браузере откройте HA по HTTPS или сверьте SHA-256 на компьютере.";return}
          result.textContent="Сверяем SHA-256…";field.disabled=true;
          try {
            const digest=await crypto.subtle.digest("SHA-256",await f.arrayBuffer());
            const sum=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
            result.textContent=sum===target.sha256?"Образ проверен. Теперь запишите носитель.":"Контрольная сумма отличается. Не записывайте файл.";
          } catch { result.textContent="Не удалось проверить файл. Сверьте SHA-256 на компьютере." }
          finally{field.disabled=false}
        };
        if(field.files.length)field.onchange();
      }).catch(()=>{result.textContent="Не удалось получить контрольную сумму."});
    }
    const mount=root.querySelector("[data-screens]");if(!mount)return;
    const out=mount.querySelector("[data-status]"),list=mount.querySelector("[data-list]"),form=mount.querySelector("form");
    let timer,loading=false;
    const run=async(action="list",params={})=>{
      if(loading||!mount.isConnected)return;
      loading=true;clearTimeout(timer);
      try {
        const rows=await api("api/screens",{action,...params});
        list.innerHTML=rows.map(card).join("");
        if(action==="pair"){form.reset();form.parentElement.open=false}
        out.textContent=action==="list"?"":action==="pair"?"Экран подключён":action==="remove"?"Экран отвязан":"Команда отправлена";
        if(!["list","remove"].includes(action)||rows.some(d=>d.busy))timer=setTimeout(()=>run(),3500);
      } catch(e){out.textContent=e.message}
      finally{loading=false}
    };
    mount.querySelector("[data-reload]").onclick=()=>run();
    form.onsubmit=e=>{e.preventDefault();run("pair",{name:form.elements.title.value,pin:form.elements.pin.value})};
    list.onclick=e=>{
      const a=e.target.closest("[data-act]")?.dataset.act;if(!a)return;
      if(a==="remove"&&!confirm("Отвязать экран от управления в Бойлерной?"))return;
      if(a==="update"&&!confirm("Установить систему и перезапустить экран?"))return;
      run(a,{uid:e.target.closest("[data-unit]").dataset.unit});
    };
    list.oninput=e=>{if(e.target.type==="range")e.target.closest("label").querySelector("output").value=e.target.value};
    list.onchange=e=>run(e.target.type==="range"?"brightness":"idle",{uid:e.target.closest("[data-unit]").dataset.unit,value:+e.target.value});
    run();
  }
  return {flash,html,bind};
})();
