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
