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
