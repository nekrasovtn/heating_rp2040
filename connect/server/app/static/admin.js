"use strict";

const toast = document.getElementById("toast");
let toastTimer;
function notify(text) {
  if (!toast) return;
  toast.textContent = text;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 2400);
}

for (const button of document.querySelectorAll("[data-copy-target]")) {
  button.addEventListener("click", async () => {
    const input = document.getElementById(button.dataset.copyTarget);
    if (!input) return;
    try {
      await navigator.clipboard.writeText(input.value);
      notify("Скопировано");
    } catch (_) {
      input.focus();
      input.select();
      notify("Текст выделен — нажмите «Копировать» в меню браузера");
    }
  });
}

for (const form of document.querySelectorAll("form[data-confirm]")) {
  form.addEventListener("submit", (event) => {
    if (!window.confirm(form.dataset.confirm)) event.preventDefault();
  });
}

for (const term of document.querySelectorAll("[data-term]")) {
  const update = () => {
    const days = term.form.querySelector("[data-days]");
    days.style.display = term.value === "custom" ? "" : "none";
    const plan = term.form.querySelector('select[name$="plan"]');
    if (term.value === "lifetime") plan.value = "standard";
    plan.disabled = term.value === "lifetime";
  };
  term.addEventListener("change", update);
  update();
}

const release = document.getElementById("release");
if (release) {
  const progress = document.getElementById("progress");
  function busy(value) {
    release.dataset.busy = value ? "yes" : "no";
    for (const control of release.querySelectorAll("button,select")) control.disabled = value;
  }
  async function poll() {
    try {
      const response = await fetch("/connect/admin/updates/status", {cache: "no-store"});
      if (response.status === 401) return location.reload();
      if (!response.ok) throw new Error();
      const state = await response.json();
      if (!state.busy) return location.reload();
      progress.textContent = state.message;
    } catch {
      progress.textContent = "Ждём ответа Connect после перезапуска…";
    }
    setTimeout(poll, 2500);
  }
  if (release.dataset.busy === "yes") {
    busy(true);
    setTimeout(poll, 1500);
  }
  for (const form of release.querySelectorAll("form")) {
    form.addEventListener("submit", async event => {
      if (event.defaultPrevented) return;
      event.preventDefault();
      const body = new FormData(form);
      busy(true);
      progress.textContent = "Передаём запрос службе обновлений…";
      try {
        // The input named "action" shadows HTMLFormElement.action.
        const url = form.getAttribute("action") || location.pathname;
        const response = await fetch(url, {method: "POST", body, headers: {Accept: "application/json"}});
        if (response.status === 401) return location.reload();
        if (!response.ok) {
          busy(false);
          progress.textContent = ({
            403: "Обновите страницу для проверки сеанса и повторите действие.",
            409: "Состояние изменилось. Обновите страницу и проверьте историю.",
            503: "Служба обновлений недоступна. Проверьте её состояние на сервере."
          })[response.status] || "Запрос отклонён сервером (HTTP " + response.status + ").";
          return;
        }
        if (!(await response.json()).accepted) {
          busy(false);
          progress.textContent = "Служба не подтвердила запрос. Обновите страницу.";
          return;
        }
        setTimeout(poll, 1500);
      } catch {
        progress.textContent = "Ответ не получен. Проверяем состояние сервера…";
        setTimeout(poll, 3000);
      }
    });
  }
}

for (const button of document.querySelectorAll("[data-print]")) {
  button.addEventListener("click", () => window.print());
}
const menu = document.getElementById("menu");
if (menu) {
  const veil = document.getElementById("veil");
  const nav = document.getElementById("nav");
  function drawer(open) {
    menu.setAttribute("aria-expanded", String(open));
    veil.hidden = !open;
    nav.classList.toggle("open", open);
    document.querySelector("main").inert = open;
    (open ? nav.querySelector("a") : menu).focus();
  }
  menu.addEventListener("click", () => drawer(true));
  veil.addEventListener("click", () => drawer(false));
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && !veil.hidden) drawer(false);
  });
  matchMedia("(max-width: 930px)").addEventListener("change", () => drawer(false));
}

const composer = document.getElementById("composer");
if (composer) {
  const panel = document.getElementById("promo-settings");
  const config = document.getElementById("promo-config");
  const inline = document.getElementById("promo-inline");
  const submit = composer.querySelector("button");
  const sender = config.elements.sender, limit = config.elements.promo_limit;
  const status = config.querySelector("[role=status]");
  const summary = document.createElement("div");
  summary.className = "promo-summary";
  const caption = document.createElement("span"), edit = document.createElement("button");
  edit.type = "button";
  edit.textContent = "Изменить";
  summary.append(caption, edit);
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.textContent = "Отменить изменения";
  config.append(cancel);
  const f=config.elements, c=composer.elements;
  const fields=[sender,f.seller_type,f.legal_name,f.inn,f.reg_number,f.address];
  const snapshot=()=>JSON.stringify(fields.map(el=>el.value.trim()));
  const mark=document.getElementById("marking");
  let savedFields=snapshot(), saving=false;
  function showField(field,show) {
    field.closest("label").hidden=!show;
    field.disabled=!show;
    field.required=show;
  }
  function refreshMarking(){
    const direct=c.distribution.value==="direct";
    showField(c.erid,!direct);
    showField(c.exception_confirmed,direct);
  }
  c.distribution.onchange=refreshMarking;
  function refreshPromo() {
    const promo = composer.elements.kind.value === "promo";
    mark.hidden=mark.disabled=!promo;
    refreshMarking();
    const company=f.seller_type.value==="company";
    if(!saving){
      showField(f.reg_number,f.seller_type.value!=="npd");
      showField(f.address,company);
    }
    document.getElementById("legal-title").textContent=company?"Полное наименование с формой регистрации":"ФИО полностью";
    document.getElementById("number-title").textContent=company?"ОГРН":"ОГРНИП";
    f.inn.pattern=company?"[0-9]{10}":"[0-9]{12}";
    f.reg_number.pattern=company?"[0-9]{13}":"[0-9]{15}";
    const ready=sender.defaultValue && f.inn.defaultValue && Number(limit.defaultValue)>0;
    const dirty = snapshot()!==savedFields || limit.value !== limit.defaultValue;
    const editing = promo && (!ready || dirty || inline.contains(config));
    if (editing && !inline.contains(config)) inline.replaceChildren(config);
    if (!editing) {
      if (!panel.contains(config)) panel.append(config);
      if (promo) {
        caption.textContent = sender.defaultValue + " · до " + limit.defaultValue + " в месяц";
        inline.replaceChildren(summary);
      } else inline.replaceChildren();
    }
    inline.hidden = !promo;
    config.hidden = promo && !editing;
    cancel.hidden = !editing || !ready;
    sender.required = true;
    limit.min = editing && !ready ? "1" : "0";
    submit.disabled = saving || (promo && (!ready || dirty));
    if (!saving) status.textContent = editing && !ready ?
      "Сохраните реквизиты и лимит от 1 до 10." : "";
    config.querySelector("button").textContent = editing ? "Сохранить настройки акций" : "Сохранить";
  }
  cancel.onclick = () => {
    config.reset();
    panel.append(config);
    refreshPromo();
  };
  edit.onclick = () => { inline.replaceChildren(config); refreshPromo(); sender.focus(); };
  for (const radio of composer.elements.kind) radio.onchange = refreshPromo;
  config.oninput = () => { sender.setCustomValidity(""); refreshPromo(); };
  config.addEventListener("submit", async event => {
    event.preventDefault();
    if (saving) return;
    if (sender.required && !sender.value.trim()) {
      sender.setCustomValidity("Укажите название рекламодателя.");
      sender.reportValidity();
      return;
    }
    if (f.inn.defaultValue && snapshot()!==savedFields &&
        !confirm("Изменение реквизитов отменит ожидающие акции и сбросит согласия всех домов. Продолжить?")) return;
    if (Number(limit.defaultValue) && !Number(limit.value) &&
        !confirm("Остановить акции и отменить ожидающие отправки?")) return;
    const data = new FormData(config);
    saving = true;
    for (const field of config.elements) field.disabled = true;
    status.textContent = "Сохраняем…";
    refreshPromo();
    let error = "";
    try {
      const response = await fetch(config.action, {method:"POST",body:data,headers:{Accept:"application/json"},redirect:"error"});
      if (!response.ok) throw Error();
      const saved = await response.json();
      if (saved.changed) document.getElementById("promo-consent").textContent = "0";
      sender.defaultValue = sender.value = saved.sender;
      for(const [field,key] of [[f.legal_name,"name"],[f.inn,"inn"],[f.reg_number,"number"],[f.address,"address"]]){
        field.defaultValue=field.value=saved.seller[key]||"";
      }
      for(const o of f.seller_type.options)o.defaultSelected=o.value===saved.seller.kind;
      savedFields=snapshot();
      limit.defaultValue = limit.value = String(saved.promo_limit);
      document.getElementById("promo-retry")?.remove();
      panel.append(config);
      notify("Настройки сохранены");
    } catch {
      error = "Не удалось сохранить настройки. Проверьте подключение и повторите.";
    } finally {
      saving = false;
      for (const field of config.elements) field.disabled = false;
      refreshPromo();
      if (error) status.textContent = error;
    }
  });
  refreshPromo();
}
