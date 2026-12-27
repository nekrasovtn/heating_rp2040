"""Regression cases for optional ventilation hardware in an existing installation."""
import ast
import asyncio
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from unittest import TestCase
from unittest.mock import AsyncMock, Mock


ROOT = Path(__file__).resolve().parents[1]
SERVER = ROOT / "boilernaya/app/server.py"


def load_server_helpers():
    tree = ast.parse(SERVER.read_text(encoding="utf-8"))
    functions = {"vent_inputs", "wrapper_text", "parse_wrapper", "generate_all",
                 "validate_vent_sources", "build_vent_groups", "_vent_label"}
    constants = {"VENT_PROXY_ENTITIES", "VENT_PROXY_KEYS", "VENT_SOURCE_OPTIONS", "VENT_SOURCE_UNITS",
                 "VENT_KEYS", "PIN_KEYS", "BRINE_TYPE_KEYS", "BRINE_VAL_KEYS",
                 "BRINE_KEYS", "DASHBOARDS"}
    tree.body = [
        node for node in tree.body
        if getattr(node, "name", None) in functions or (
            isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Name)
            and node.targets[0].id in constants
        )
    ]
    namespace = {"json": json}
    exec(compile(tree, str(SERVER), "exec"), namespace)
    return namespace


class VentilationTests(TestCase):
    def setUp(self):
        self.helpers = load_server_helpers()
        self.versions = json.loads((ROOT / "esphome/boilernaya/versions.json").read_text(encoding="utf-8"))

    def test_flow_sensor_uses_explicit_method_dispatch(self):
        config = (ROOT / "esphome/boilernaya/ventilation.yaml").read_text(encoding="utf-8")
        self.assertIn('"V18 Метод расчёта расхода"', config)
        self.assertIn('"Не выбран"', config)
        for method in ("По расходомеру HA", "По скорости и сечению",
                       "По производительности вентилятора"):
            self.assertIn(f'"{method}"', config)
        self.assertIn("ventilation::airflow_for_method(", config)
        self.assertIn("id(vent_flow_method).current_option()", config)
        self.assertEqual(config.count("state_class: measurement"), 3)

    def test_rtu_and_dry_contacts_are_optional(self):
        for pins in ({}, {"vent_rtu": "214", "vent_contact": "true"}):
            text = self.helpers["wrapper_text"]("ventilation", self.versions, "vent", "Vent",
                                                "esp32s3_n16r8", None, pins)
            self.assertEqual(self.helpers["parse_wrapper"](text)["pins"], pins)
            self.assertEqual("ventilation-contact.yaml" in text, bool(pins))
            self.assertEqual("ventilation-rtu.yaml" in text, bool(pins))

    def test_optional_inputs_survive_wrapper_rebuild(self):
        pins = {"vent_activity": "binary_sensor.phone", "vent_inside": "sensor.room",
                "vent_pin": "GPIO16", "vent_inverted": "true"}
        text = self.helpers["wrapper_text"]("ventilation", self.versions, "vent", "Vent",
                                            "esp32s3_n16r8", None, pins)
        self.assertEqual(self.helpers["parse_wrapper"](text)["pins"],
                         {"vent_pin": "GPIO16", "vent_inverted": "true"})
        self.assertIn("entity_id: binary_sensor.boilernaya_ventilation_activity", text)
        self.assertIn("entity_id: sensor.boilernaya_ventilation_indoor_temperature", text)
        self.assertNotIn("binary_sensor.phone", text)
        self.assertNotIn("sensor.room", text)
        self.assertIn("source_vent_outside", self.helpers["vent_inputs"]({}))
        self.assertIn("source_vent_humidity", self.helpers["vent_inputs"]({}))
        proxies = dict(self.helpers["VENT_PROXY_ENTITIES"])
        proxies["vent_inside"] = ("sensor", "sensor.ventiliatsiia_indoor_temperature")
        text = self.helpers["wrapper_text"]("ventilation", self.versions, "vent", "Vent",
                                            "esp32s3_n16r8", None, pins, proxies)
        self.assertIn("entity_id: sensor.ventiliatsiia_indoor_temperature", text)

    def test_runtime_source_selection_accepts_any_existing_ha_entity(self):
        candidates = {"vent_entities": [
            {"entity_id": "sensor.room_f", "unit": "°F"},
            {"entity_id": "sensor.custom_humidity", "unit": "%"},
            {"entity_id": "input_boolean.manual_vent"},
        ]}
        selected = self.helpers["validate_vent_sources"]({
            "vent_activity_entity": "input_boolean.manual_vent",
            "vent_inside_entity": "sensor.room_f",
            "vent_humidity_entity": "sensor.custom_humidity",
        }, candidates)
        self.assertEqual(selected["vent_humidity_entity"], "sensor.custom_humidity")
        with self.assertRaises(ValueError):
            self.helpers["validate_vent_sources"](
                {"vent_activity_entity": "sensor.does_not_exist"}, candidates)

    def test_application_groups_flow_method_separately_from_mode(self):
        groups = self.helpers["build_vent_groups"]({
            "select/V02 Режим вентиляции": "select.mode",
            "select/V18 Метод расчёта расхода": "select.method",
            "number/V03 Свободное сечение воздуховода": "number.area",
            "number/V06 Объём помещений": "number.volume",
        })
        self.assertEqual([group["title"] for group in groups],
                         ["Режим работы", "Метод расчёта расхода", "Параметры вентиляции"])
        self.assertEqual(groups[0]["items"][0]["entity_id"], "select.mode")
        self.assertEqual(groups[1]["items"][0]["entity_id"], "select.method")

    def test_manual_temperature_inputs_are_removed_from_firmware(self):
        config = (ROOT / "esphome/boilernaya/ventilation.yaml").read_text(encoding="utf-8")
        self.assertNotIn("V15", config)
        self.assertNotIn("V16", config)
        self.assertNotIn("V17", config)
        self.assertIn("ventilation::heating_loss_w(id(vent_design_flow).state,", config)
        self.assertIn("id(vent_inside), id(vent_outside)", config)

    def test_time_controls_and_derived_loss_graph_math(self):
        node = shutil.which("node")
        if not node:
            self.skipTest("Node.js not available")
        def run_node(code):
            # Windows .CMD-обёртки могут обрезать многострочный аргумент -e.
            return subprocess.run([node, "-e", " ".join(code.splitlines())],
                                  check=True, capture_output=True, text=True)

        html = (ROOT / "boilernaya/app/static/index.html").read_text(encoding="utf-8")
        time_start = html.index("function ventClockValue(")
        time_end = html.index("const VENT_CONTROL_HINTS", time_start)
        time_code = html[time_start:time_end]
        result = run_node(time_code + """
              console.log(JSON.stringify([
                ventClockValue(485), ventClockToMinutes("08:05"),
                ventClockToMinutes("24:00")
              ]));
            """)
        self.assertEqual(json.loads(result.stdout), ["08:05", 485, None])

        panel = (ROOT / "frontend/panel/45-panel.js").read_text(encoding="utf-8")
        math_start = panel.index("function ventilationHourlySeries(")
        math_end = panel.index("\nclass BoilernayaPanel", math_start)
        math_code = panel[math_start:math_end]
        result = run_node(math_code + """
              const step = 15 * 60 * 1000, now = Math.floor(Date.now() / 3600000) * 3600000 + 3600000;
              const average = ventilationHourlySeries([
                [now - 3 * step, 10], [now - 2 * step, 20],
                [now - step, 30], [now, 40]
              ]);
              const share = ventilationShareSeries([[now, 200]], [[now - 1000, 1000], [now, 0]]);
              const pulse = ventilationHourlySeries([[now - 60 * 60000, 100], [now - 15 * 60000, 0], [now, 0]]);
              const alternating = [];
              for (let t = now - 2 * 3600000; t <= now; t += 300000) alternating.push([t, (t / 300000) % 2 ? 100 : 0]);
              const cyclic = ventilationHourlySeries(alternating);
              const withLocal = mergeVentilationHistory(cyclic, [[now - 3600000, 50]]);
              console.log(JSON.stringify({average: average[average.length - 1][1], pulse: pulse.at(-1)[1], cyclic: cyclic.at(-1)[1], withLocal: withLocal.at(-1)[1], share}));
            """)
        values = json.loads(result.stdout)
        self.assertEqual(values["average"], 20)  # за прошедший час: 10, 20 и 30 действовали по 15 минут
        self.assertEqual(values["pulse"], 75)  # 45 минут работы и 15 минут паузы в одном часе
        self.assertEqual(values["cyclic"], 50)  # циклы 5 минут 100 + 5 минут 0
        self.assertEqual(values["withLocal"], 50)  # среднее NVS не усредняется повторно
        self.assertEqual(values["share"][-1][1], 20)
        self.assertTrue(all(point[1] >= 0 for point in values["share"]))

    def test_chart_thinning_preserves_extrema_and_time_weighted_average(self):
        node = shutil.which("node")
        if not node:
            self.skipTest("Node.js not available")
        charts = (ROOT / "frontend/panel/20-charts.js").read_text(encoding="utf-8")
        start = charts.index("function thin(")
        end = charts.index("\n/** Мини-график", start)
        code = charts[start:end] + r'''
          const hour = 3600000, points = [];
          for (let t = 0; t <= 24 * hour; t += 300000) points.push([t, (t / 300000) % 2 ? 100 : 0]);
          const reduced = thin(points, 48);
          const pulse = chartSummary([[0, 100], [45 * 60000, 0], [hour, 0]], 0, hour, true);
          const carried = chartSummary([[-15 * 60000, 100], [15 * 60000, 0], [hour, 0]], 0, hour, true);
          console.log(JSON.stringify({reduced, pulse, carried}));
        '''
        result = subprocess.run([node, "-e", " ".join(code.splitlines())],
                                check=True, capture_output=True, text=True)
        values = json.loads(result.stdout)
        reduced = values["reduced"]
        self.assertLessEqual(len(reduced), 50)
        self.assertEqual(reduced[0], [0, 0])
        self.assertEqual(reduced[-1], [86400000, 0])
        self.assertEqual(min(point[1] for point in reduced), 0)
        self.assertEqual(max(point[1] for point in reduced), 100)
        self.assertAlmostEqual(values["pulse"]["avg"], 75)
        self.assertEqual(values["pulse"]["min"], 0)
        self.assertEqual(values["pulse"]["max"], 100)
        self.assertAlmostEqual(values["carried"]["avg"], 25)

    def test_ventilation_panel_renders_four_instant_and_four_hourly_graphs(self):
        node = shutil.which("node")
        if not node:
            self.skipTest("Node.js not available")
        panel = (ROOT / "frontend/panel/45-panel.js").read_text(encoding="utf-8")
        math_start = panel.index("function ventilationHourlySeries(")
        math_end = panel.index("\nclass BoilernayaPanel", math_start)
        method_start = panel.index("  _p_v_overview(ctx) {")
        method_end = panel.index("\n  _p_v_controls(ctx)", method_start)
        method = panel[method_start:method_end].replace(
            "_p_v_overview(ctx) {", "function renderOverview(ctx) {", 1)
        code = panel[math_start:math_end] + method + """
              const fmt = (value, digits) => value == null ? "—" : String(value);
              const esc = value => String(value ?? "");
              const ico = () => "";
              const spark = points => `<svg data-points="${points.length}"></svg>`;
              const step = 15 * 60 * 1000, now = Math.floor(Date.now() / 3600000) * 3600000 + 3600000;
              const series = values => values.map((value, index) => [now - (3 - index) * step, value]);
              const pulse = [[now - 60 * 60000, 100], [now - 15 * 60000, 0], [now, 0]];
              const history = {
                "sensor.flow": pulse,
                "sensor.ach": series([0.2, 0.4, 0.6, 0.8]),
                "sensor.loss": series([200, 400, 600, 800]),
                "sensor.house": series([2000, 2000, 2000, 2000])
              };
              const states = {
                "binary_sensor.request": {state: "off", attributes: {}},
                "sensor.flow": {state: "0", attributes: {unit_of_measurement: "m³/h"}},
                "sensor.ach": {state: "0.8", attributes: {unit_of_measurement: "1/h"}},
                "sensor.loss": {state: "800", attributes: {unit_of_measurement: "W"}},
                "sensor.house": {state: "2000", attributes: {unit_of_measurement: "W"}},
                "select.mode": {state: "Авто", attributes: {}},
                "select.method": {state: "По расходомеру HA", attributes: {}}
              };
              const maps = {
                "binary_sensor/V11 Запрос": "binary_sensor.request",
                "sensor/V12 Расход": "sensor.flow", "sensor/V13 Кратность": "sensor.ach",
                "sensor/V14 Теплопотери": "sensor.firmware_loss",
                "select/V02 Режим": "select.mode", "select/V18 Метод": "select.method"
              };
              const ctx = {
                cfg: {maps: {V: maps, B: {ventilation_heat_loss: "sensor.loss"}}},
                vfind(prefix) { const key = Object.keys(maps).find(item => item.startsWith(prefix)); return key ? maps[key] : null; },
                hfind() { return "sensor.house"; }, V(key) { return maps[key]; },
                st(eid) { return states[eid] || null; },
                num(eid) { const state = this.st(eid); return state ? Number(state.state) : null; },
                unit(eid) { return this.st(eid)?.attributes?.unit_of_measurement || ""; }
              };
              const owner = {
                _hass: {states}, _row() { return ""; },
                _hist: {need() {}, series(eid) { return history[eid] || []; }, onSpans() { return []; }}
              };
              const html = renderOverview.call(owner, ctx);
              const count = kind => (html.match(new RegExp(`data-vent-chart="${kind}"`, "g")) || []).length;
              const metrics = [...html.matchAll(/data-vent-metric="([^"]+)"/g)].map(match => match[1]);
              const interactive = (html.match(/data-chart="sensor[.]/g) || []).length;
              const derived = (html.match(/data-derived="(average|share|average-share)"/g) || []).length;
              const flowValues = source => [...source.matchAll(/<div class="card tile[\\s\\S]*?data-vent-metric="flow"[\\s\\S]*?<div class="val">([^<]+)/g)]
                .map(match => match[1]);
              const rendered = flowValues(html);
              owner._hist.series = eid => eid === "sensor.flow" ? [[now, 0]] : [];
              owner._ventLocal = {"sensor.flow": [[now - 3600000, 50]]};
              const fromLocal = flowValues(renderOverview.call(owner, ctx));
              console.log(JSON.stringify({instant: count("instant"), hourly: count("hourly"), metrics, interactive, derived, rendered, fromLocal}));
            """
        with tempfile.TemporaryDirectory() as tmp:
            script = Path(tmp) / "ventilation_panel_test.js"
            script.write_text(code, encoding="utf-8")
            result = subprocess.run([node, str(script)], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        values = json.loads(result.stdout)
        self.assertEqual(values["instant"], 4)
        self.assertEqual(values["hourly"], 4)
        self.assertEqual(values["metrics"], ["flow", "ach", "loss", "share"] * 2)
        self.assertEqual(values["interactive"], 8)
        self.assertEqual(values["derived"], 5)
        self.assertEqual(values["rendered"], ["0", "75"])
        self.assertEqual(values["fromLocal"], ["0", "50"])

    def test_derived_chart_history_and_mode_combinations(self):
        node = shutil.which("node")
        if not node:
            self.skipTest("Node.js not available")
        panel = (ROOT / "frontend/panel/45-panel.js").read_text(encoding="utf-8")
        math = panel[panel.index("function ventilationHourlySeries("):panel.index("\nclass BoilernayaPanel")]
        start = panel.index("  async _loadChart() {")
        method = panel[start:panel.index("\n  _chartHtml()", start)].replace(
            "  async _loadChart() {", "async function loadChart() {", 1)
        local_start = panel.index("  async _refreshVentLocal(force) {")
        local_method = panel[local_start:panel.index("\n  _queue(force)", local_start)].replace(
            "  async _refreshVentLocal(force) {", "async function refreshVentLocal(force) {", 1)
        core = (ROOT / "frontend/panel/10-core.js").read_text(encoding="utf-8")
        chart_data = core[core.index("async function chartData("):].replace(
            "async function chartData(", "async function chartDataCore(", 1)
        code = math + method + local_method + chart_data + r'''
          const now = Math.floor(Date.now() / 3600000) * 3600000 + 3600000;
          const pulse = [[now - 3600000, 100], [now - 900000, 0], [now, 0]];
          const chartCalls = [];
          const chartData = async (_hass, eid, hours, hourly) => {
            chartCalls.push({eid, hours, hourly});
            if (eid === "sensor.flow") return {kind: "hist", pts: pulse};
            return {kind: "stat", band: [[1, 0, 1]],
              pts: eid === "sensor.loss" ? [[0, 100], [900000, 200], [1800000, 300], [2700000, 400]]
                : [[0, 1000], [2700000, 1000]]};
          };
          (async () => {
            const c = {eid: "sensor.loss", secondaryEid: "sensor.house", derived: "average-share", hours: 24};
            const owner = {_chart: c, _hass: {states: {"sensor.house": {attributes: {unit_of_measurement: "W"}}}}, _render() {}};
            await loadChart.call(owner);
            if (c.data.pts.at(-1)[1] !== 40 || c.data.band !== null) throw new Error(JSON.stringify(c.data));
            if (chartCalls.some(call => !call.hourly)) throw new Error("hourly statistics not requested");
            const flowChart = {eid: "sensor.flow", derived: "average", hours: 24, localHistory: true};
            const flowOwner = {_chart: flowChart, _hass: {states: {}, async callWS() { return {points: []}; }}, _render() {}};
            await loadChart.call(flowOwner);
            if (flowChart.data.pts.at(-1)[1] !== 75) throw new Error("tile/chart mismatch: " + JSON.stringify(flowChart.data));
            const statData = await chartDataCore({states: {"sensor.flow": {state: "0"}}, async callWS() {
              return {"sensor.flow": [{start: 3600000, mean: 50}]};
            }}, "sensor.flow", 24, true);
            if (statData.pts.length !== 1 || statData.pts[0][1] !== 50) throw new Error("instant state mixed into hourly statistics");
            const modes = ventilationModeSet("Импульсный + По времени"); modes.add("По присутствию");
            if (ventilationModeValue(modes) !== "Импульсный + По времени + По присутствию") throw new Error("modes");
            const merged = mergeVentilationHistory([[0, 100]], [[0, 999], [3600000, 200]]);
            if (JSON.stringify(merged) !== JSON.stringify([[0, 100], [3600000, 200]])) throw new Error("local history");
            const requests = [];
            const localOwner = {
              kind: "ventilation", _page: "v_overview", _ventLocalBusy: false, _ventLocalT: 0, _ventLocalKey: "",
              _ctx: {cfg: {maps: {B: {}}}, vfind(prefix) { return {"sensor/V12": "sensor.flow", "sensor/V13": "sensor.ach", "sensor/V14": "sensor.loss"}[prefix]; }, hfind() { return "sensor.house"; }},
              _hass: {async callWS(request) { requests.push(request); return {points: [[3600000, 100]]}; }}
            };
            if (!await refreshVentLocal.call(localOwner, false)) throw new Error("local refresh skipped");
            const localRequests = requests.filter(request => request.type === "boilernaya/ventilation_history");
            const statRequests = requests.filter(request => request.type === "recorder/statistics_during_period");
            if (localRequests.length !== 3 || localRequests.some(request => request.hours !== 24)) throw new Error("local requests");
            if (statRequests.length !== 4 || statRequests.some(request => request.period !== "hour")) throw new Error("hourly statistics requests");
            if (localOwner._ventLocal["sensor.flow"][0][1] !== 100) throw new Error("local cache");
          })().catch(e => { console.error(e); process.exit(1); });
        '''
        with tempfile.TemporaryDirectory() as tmp:
            script = Path(tmp) / "derived_chart_test.js"
            script.write_text(code, encoding="utf-8")
            result = subprocess.run([node, str(script)], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_dashboard_can_be_installed_alone(self):
        maps = {"H": {}, "W": {}, "V": {"sensor/V12": "sensor.flow", "select/V01": "select.mode"}}
        result = asyncio.run(self.helpers["generate_all"]({"options": {}, "maps": maps}))
        self.assertEqual(set(result), {"ventilation"})
        cards = result["ventilation"]["views"][0]["cards"]
        self.assertEqual(cards, [{"type": "custom:boilernaya-ventilation-panel"}])

    def test_existing_heating_installation_keeps_original_generator(self):
        maps = {"H": {"sensor/test": "sensor.test"}, "W": {}}
        generator = Mock()
        generator.build.return_value = ({"views": []}, [])
        self.helpers["generator"] = generator
        result = asyncio.run(self.helpers["generate_all"]({"options": {}, "maps": maps}))
        self.assertEqual(set(result), {"heating"})
        generator.build.assert_called_once_with("heating", maps, set(), {})

    def test_sidebar_registers_late_discovered_device_once(self):
        path = ROOT / "custom_components/boilernaya/panel.py"
        tree = ast.parse(path.read_text(encoding="utf-8"))
        names = {"ventilation_device", "ensure_ventilation_panel", "_register_panel"}
        tree.body = [node for node in tree.body if getattr(node, "name", "") in names]
        register = AsyncMock()
        ns = dict(asyncio=asyncio, _KEY="panels", PANELS={"ventilation": ("boilernaya-vent", "Вентиляция", "mdi:fan")},
                  URL_BASE="/boilernaya_ui", PANEL_JS="panel.js", _js_version=lambda: "v1",
                  load_ui=AsyncMock(return_value={}), panel_custom=Mock(async_register_panel=register),
                  find_device_with=Mock(return_value="found-vent"))
        exec(compile(tree, str(path), "exec"), ns)
        hass = Mock(data={"panels": {"static": True, "panels": set()}})
        device = ns["ventilation_device"](hass, Mock(data={}))
        self.assertEqual(device, "found-vent")
        self.assertEqual(ns["ventilation_device"](hass, Mock(data={"ventilation_device": "selected"})), "selected")
        async def open_twice():
            await asyncio.gather(*(ns["ensure_ventilation_panel"](hass, device) for _ in range(2)))
        asyncio.run(open_twice())
        register.assert_awaited_once()
        self.assertEqual(register.await_args.kwargs["frontend_url_path"], "boilernaya-vent")
        self.assertEqual(register.await_args.kwargs["sidebar_title"], "Вентиляция")

    def test_airflow_math_helpers_and_method_selection(self):
        compiler = shutil.which("g++") or shutil.which("c++")
        if not compiler:
            self.skipTest("C++ compiler not available")
        with tempfile.TemporaryDirectory() as temp_dir:
            binary = Path(temp_dir) / ("ventilation_math.exe" if os.name == "nt" else "ventilation_math")
            subprocess.run(
                [compiler, "-std=c++17", "-Wall", "-Wextra", "-Werror",
                 str(ROOT / "tests/ventilation_math.cpp"), "-o", str(binary)],
                check=True, capture_output=True, text=True,
            )
            subprocess.run([str(binary)], check=True, capture_output=True, text=True)
