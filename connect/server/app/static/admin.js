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
