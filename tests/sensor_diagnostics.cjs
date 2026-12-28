// Render the actual diagnostics tab, including an inactive renamed zone.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "../frontend/panel/50-heat-pages.js"), "utf8");
class BoilernayaPanel {
  _row() { return ""; }
  _tile() { return ""; }
}
vm.runInNewContext(src, {BoilernayaPanel, ico: () => "", esc: v => v.replaceAll("<", "&lt;")});
const panel = new BoilernayaPanel();
const states = {};
const slots = Array(18).fill([0, ""]);
slots[0] = [1, "воздух"];
slots[8] = [7, "пол"];
slots[9] = [0, "Бойлер"];
const ctx = {
  cfg: {temperatureSlots: slots, zones: [{name:"<Коридор>", n:7, inactive:true}]},
  H: key => key, txt: key => states[key] ?? null, zones: () => []
};
const render = () => panel._p_diag(ctx);
assert.doesNotMatch(render(), /Датчики температуры/);
states["text_sensor/SN Диагностика 8"] = "Нет показаний · сбои 30/32 · потери 78";
states["text_sensor/SN Диагностика 9"] = "Норма · сбои 0/32";
states["text_sensor/SN Диагностика 0"] = "Не назначен";
const out = render();
assert.match(out, /Датчики температуры/);
assert.match(out, /&lt;Коридор> · пол/);
assert.ok(out.indexOf("SL8") < out.indexOf("SL9"));
assert.match(out, /badge bad">Нет показаний/);
assert.match(out, /потери 78/);
assert.doesNotMatch(out, /SL0|<Коридор>/);
states["text_sensor/SN Диагностика 8"] = "Нет диагностики RP";
states["text_sensor/SN Диагностика 9"] = "Нет диагностики RP";
states["text_sensor/RP прошивка: версия"] = "7.4.7";
assert.match(render(), /Нет свежих данных/);
console.log("Heating diagnostics tab passed");
