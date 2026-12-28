import importlib.util, pathlib
from datetime import datetime, timedelta, timezone

spec = importlib.util.spec_from_file_location(
    "logic", pathlib.Path(__file__).parents[1] / "custom_components/boilernaya/logic.py")
import sys
L = importlib.util.module_from_spec(spec); sys.modules["logic"] = L; spec.loader.exec_module(L)


def test_on_time_window_fraction_and_prune():
    w = L.OnTimeWindow(timedelta(hours=24))
    t0 = 1_000_000.0
    w.set(t0, True); w.set(t0 + 6 * 3600, False)          # 6 ч
    w.set(t0 + 12 * 3600, True)                             # ещё открыт
    now = t0 + 18 * 3600                                    # +6 ч открытого
    assert abs(w.fraction(now) - 0.5) < 1e-9
    later = t0 + 31 * 3600                                  # окно с t0+7h: первый интервал ушёл
    w.prune(later)
    assert len(w.intervals) == 1
    assert abs(w.fraction(later) - 19 / 24) < 1e-9
    w2 = L.OnTimeWindow(); w2.load(w.dump()); assert w2.intervals == w.intervals


def test_repeated_set_does_not_duplicate():
    w = L.OnTimeWindow(); w.set(0, True); w.set(10, True); w.set(20, False); w.set(30, False)
    assert w.intervals == [[0, 20]]


def test_heating_on():
    assert L.heating_on(True, False) and not L.heating_on(True, True) and not L.heating_on(False, False)


def test_ventilation_heat_loss_from_live_inputs():
    assert L.ventilation_heat_loss_w(200, 21, 1) == 1340
    assert L.ventilation_heat_loss_w(0, 21, 1) == 0
    assert L.ventilation_heat_loss_w(200, 1, 21) == 0
    assert L.ventilation_heat_loss_w(200, None, 1) is None
    assert L.ventilation_heat_loss_w(float("nan"), 21, 1) is None
    assert L.ventilation_heat_loss_w(200, "unknown", 1) is None
    assert L.ventilation_heat_loss_w(float("inf"), 21, 1) is None
    assert L.ventilation_heat_loss_w(-1, 21, 1) is None


def test_forecast_inputs():
    now = datetime(2026, 12, 4, 6, 0, tzinfo=timezone.utc)
    fc = [{"datetime": (now + timedelta(hours=h)).isoformat(), "temperature": -5 + h, "wind_speed": 18}
          for h in range(0, 8)]
    delta, wind = L.forecast_inputs(fc, now, "km/h")
    assert delta == 3.5          # среднее(-3,-2,-1,0) - (-5)
    assert wind == 5.0           # 18 км/ч


def test_forecast_inputs_not_enough_data():
    now = datetime(2026, 12, 4, 6, 0, tzinfo=timezone.utc)
    assert L.forecast_inputs([], now) == (None, None)


def test_energy_split():
    s = L.EnergySplit()
    s.update(100.0, False)       # первый замер - база
    s.update(101.5, False)
    s.update(102.0, True)
    s.update(90.0, False)        # сброс счётчика - новая база
    s.update(91.0, False)
    s.update(200.0, True)        # выброс - пропускаем
    assert (round(s.heat, 3), round(s.dhw, 3)) == (2.5, 0.5)


def test_in_window():
    assert L.in_window((9, 0), "08:00:00", "22:00:00")
    assert not L.in_window((23, 0), "08:00", "22:00")
    assert L.in_window((1, 0), "20:00", "02:00") and not L.in_window((3, 0), "20:00", "02:00")


def test_intents():
    m = L.match_intent
    assert m("Алиса, когда промывка?") == "water_regen"
    assert m("сколько соли осталось") == "salt"
    assert m("как там фильтры") == "filters"
    assert m("какая температура в доме") == "temps"
    assert m("сколько на улице") == "outdoor"
    assert m("какой запас мощности котла") == "load"
    assert m("сколько потратили на отопление") == "costs"
    assert m("есть проблемы?") == "alerts"
    assert m("абракадабра") is None


def test_answers():
    now = datetime(2026, 12, 4, 6, 0)
    f = {"has_water": True, "so_next": datetime(2026, 12, 5, 5, 40), "ox_next": datetime(2026, 12, 9, 3, 0),
         "salt_level": 20, "salt_kg": 10, "salt_enough": 2, "bb20_in_res": 13, "bb20_in_days": 89,
         "bb20_out_res": 0, "zones": {"Гостиная": 24.25, "Спальня 1": 24.6}, "outdoor": -5.04,
         "load": 47.0, "alerts": [], "boiler": 55.8, "cost_today": 120.0, "cost_month": 3000.0}
    assert L.answer("water_regen", f, now) == "Промывка умягчителя завтра в 5:40. Промывка оксидайзера 9 декабря в 3:00."
    assert L.answer("salt", f, now) == "Соли в баке 20 процентов, примерно 10 килограмм, хватит на 2 промывки. Пора досыпать соль."
    assert "ресурс выработан" in L.answer("filters", f, now) and "89 дней" in L.answer("filters", f, now)
    assert L.answer("temps", f, now) == "В доме: Гостиная 24,2, Спальня 1 24,6 градусов. На улице -5,0."
    assert "запас мощности 53" in L.answer("load", f, now)
    assert L.answer("alerts", f, now).startswith("Проблем нет")
    assert "120 рублей" in L.answer("costs", f, now)
    assert L.answer(None, f, now).startswith("Не поняла")


def test_plural():
    assert [L.plural(n, "день", "дня", "дней") for n in (1, 2, 5, 11, 21, 22, 25)] == \
        ["день", "дня", "дней", "дней", "день", "дня", "дней"]


def test_multi_accumulator_phases_and_resets():
    m = L.MultiAccumulator(split=True)
    for k in ("a", "b", "c"):
        m.update(k, 100.0)                     # первые замеры - база
    m.update("a", 101.0); m.update("b", 101.5, dhw_mode=True)
    m.update("c", None)                        # недоступен - не ломает
    m.update("c", 100.5)
    m.update("a", 0.2)                         # сброс счётчика фазы - пропуск
    m.update("a", 0.7)                         # дальше считает с нового значения
    m.update("b", 500.0)                       # выброс - пропуск
    assert abs(m.total - (1 + 1.5 + 0.5 + 0.5)) < 1e-9
    assert abs(m.dhw - 1.5) < 1e-9 and abs(m.heat - 2.0) < 1e-9
    m2 = L.MultiAccumulator(split=True); m2.load(m.dump())
    assert m2.last == m.last and m2.heat == m.heat


def test_period_base_reset_and_glitch():
    p = L.PeriodBase()
    seq = [(100, 0), (110, 10), (109.7, 9.7), (112, 12), (0.1, 12.1), (3, 15), (2.5, 14.5)]
    for tot, want in seq:
        p.roll(tot, "d1", "m1")
        assert abs(p.today(tot) - want) < 1e-6, (tot, p.today(tot))
    p.roll(5, "d2", "m1")
    assert p.today(5) == 0 and abs(p.month(5) - 17.0) < 1e-6
    q = L.PeriodBase(); q.seed(348.0, "d", "m", 27.6, 394.0)
    q.roll(349.0, "d", "m")
    assert abs(q.today(349.0) - 28.6) < 1e-6 and abs(q.month(349.0) - 395.0) < 1e-6


def test_stage_detector():
    s = L.StageDetector()
    assert s.sample([2.9, 2.8, 0.0], False) is None          # не греет - не смотрим
    assert s.sample([2.9, 2.8, 0.0], True) is None           # первое подтверждение
    assert s.sample([2.9, 2.8, 0.0], True) == 6              # 2 фазы -> 6 кВт
    assert s.sample([0.0, 0.0, 0.0], True) == 6              # пауза термостата котла не сбивает
    for _ in range(31):
        r = s.sample([2.9, 0.1, 0.0], True)
    assert r == 3


def test_count_recent():
    assert L.count_recent([0, 10 * 86400, 29 * 86400], 31 * 86400) == 2


def test_custom_phrases_and_answers():
    assert L.match_intent("Как там соль?", {"water_regen": ["как там соль"]}) == "water_regen"
    assert L.match_intent("сколько соли") == "salt"
    now = datetime(2026, 12, 4, 10, 0)
    f = {"has_water": True, "salt_level": 75, "salt_kg": 37.5, "salt_enough": 3, "outdoor": -4.8}
    assert L.custom_answer("salt", f, now, {}) == "Соли в баке 75 процентов, примерно 38 килограмм, хватит на 3 промывки."
    out = L.custom_answer("salt", f, now, {"salt": "Соль: {salt_level}. Улица {outdoor}. {нет_такого} {broken"})
    assert out == "Соль: 75 процентов. Улица -4,8 градуса. broken"
    assert L.custom_answer("salt", {"has_water": False}, now, {}) == "Водоочистка не подключена."


def test_water_alert_parse():
    k, v = L.parse_water_alert("🧂 Мало соли (20%)", "В солевом баке ≈18 % (≈9.0 кг), хватит примерно на 2 рег.")
    assert k == "water_salt_low" and v == {"pct": "18", "kg": "9,0", "regens": "2"}
    assert L.parse_water_alert("✅ Регенерация умягчителя завершена", "Длительность 47 мин.") == \
        ("water_regen_end_so", {"minutes": "47"})
    assert L.parse_water_alert("x", "y")[0] == "water"


def test_sun_and_solar_index():
    from datetime import datetime, timezone
    sun_elevation, solar_index, lux_index, forecast_at = L.sun_elevation, L.solar_index, L.lux_index, L.forecast_at
    # Москва, летнее солнцестояние, ~истинный полдень: ~57,7°
    e = sun_elevation(55.75, 37.62, datetime(2026, 6, 21, 9, 30, tzinfo=timezone.utc))
    assert 56.5 < e < 58.5
    # ночь
    assert sun_elevation(55.75, 37.62, datetime(2026, 12, 4, 22, 0, tzinfo=timezone.utc)) < 0
    assert solar_index(-5, 0) == 0
    assert solar_index(60, 0) == 100
    assert solar_index(60, 100) == 25
    assert 0 < solar_index(20, 50) < 50
    assert lux_index(30000, 60000) == 50 and lux_index(90000, 60000) == 100
    fc = [{"datetime": "2026-12-04T10:00:00+00:00", "cloud_coverage": 80},
          {"datetime": "2026-12-04T11:00:00+00:00", "cloud_coverage": 20}]
    now = datetime(2026, 12, 4, 10, 5, tzinfo=timezone.utc)
    assert forecast_at(fc, now, 0, "cloud_coverage") == 80
    assert forecast_at(fc, now, 1, "cloud_coverage") == 20


def test_forecast_ahead_fixed_hours():
    now = datetime(2026, 12, 4, 10, 5, tzinfo=timezone.utc)
    fc = [{"datetime": f"2026-12-04T{h:02d}:00:00+00:00", "temperature": -2 - (h - 10), "wind_speed": 18} for h in range(10, 17)]
    t, d, w = L.forecast_ahead(fc, now, 3, "km/h")
    assert t == -5.1 and d == -3 and w == 5.0  # 13:05, not 13:00
    assert L.forecast_ahead([], now, 3) == (None, None, None)


def test_forecast_units_and_broken_rows():
    now = datetime(2026, 12, 4, 10, tzinfo=timezone.utc)
    fc = [None, {"datetime": "2026-12-04T10:00:00", "temperature": 100},
          {"datetime": now.isoformat(), "temperature": float("nan")},
          {"datetime": now.isoformat(), "temperature": 32},
          {"datetime": (now + timedelta(hours=3)).isoformat(), "temperature": 50, "wind_speed": 18}]
    assert L.forecast_ahead(fc, now, 3, "km/h", "°F") == (10, 10, 5)
    assert L.forecast_ahead(fc, now, 3, "unknown", "unknown") == (None, None, None)
    assert L.temperature_c(273.15, "K") == 0
    assert L.temperature_c(-40, "°F") == -40
    assert L.temperature_c(float("inf"), "°C") is None
    assert L.wind_ms(-2, "m/s") is None
    assert L.wind_ms(10, "mph") == 4.5


def test_forecast_respects_timezone_and_elapsed_time():
    from zoneinfo import ZoneInfo
    now = datetime(2026, 10, 25, 1, 0, tzinfo=ZoneInfo("Europe/Berlin"))
    fc = [{"datetime": "2026-10-25T02:00:00+02:00", "temperature": 20},
          {"datetime": "2026-10-25T02:00:00+01:00", "temperature": 19}]
    assert L.forecast_at(fc, now, 1, "temperature") == 20
    assert L.forecast_at(fc, now, 2, "temperature") == 19


def test_forecast_exact_time_and_missing_hours():
    from zoneinfo import ZoneInfo
    # The repeated 02:30 represents two distinct instants during the DST transition.
    now = datetime(2026, 10, 25, 2, 30, tzinfo=ZoneInfo("Europe/Berlin"), fold=0)
    rows = [{"datetime": f"2026-10-25T{h:02d}:00:00Z", "temperature": 2 * h, "wind_speed": 3.6 * h}
            for h in range(8)]
    for h in range(1, 7):
        assert L.forecast_ahead(rows[::-1], now, h) == (1 + 2*h, 2*h, h + 0.5)
    assert L.forecast_ahead(rows[1:], now, 1) == (3, None, 1.5)
    assert L.forecast_ahead(rows[1:], now, 1, current=0) == (3, 3, 1.5)
    assert L.forecast_ahead(rows[:1] + rows[2:], now, 1) == (None, None, None)
    assert L.forecast_ahead(rows[:2], now, 1) == (None, None, None)
    assert L.forecast_ahead(rows, now.replace(tzinfo=None), 3) == (None, None, None)
