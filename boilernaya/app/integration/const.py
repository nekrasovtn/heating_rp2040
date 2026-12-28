"""Константы интеграции «Бойлерная»."""
from __future__ import annotations

DOMAIN = "boilernaya"
PLATFORMS = ["sensor", "binary_sensor", "update", "switch", "number", "time", "button"]

# --- данные записи (мастер) ---
CONF_HEATING_DEVICE = "heating_device"     # ESPHome-устройство контроллера отопления (termo2)
CONF_WATER_DEVICE = "water_device"         # ESPHome-устройство «мозга» водоочистки (оксидайзер)
CONF_SOFTENER_DEVICE = "softener_device"   # ESPHome-устройство умягчителя (необязательно)
CONF_VENTILATION_DEVICE = "ventilation_device"
CONF_TPP06_DEVICE = "tpp06_device"          # Linux-панель TPP06 (только developer-канал приложения)

# --- опции ---
CONF_NOTIFY_TARGETS = "notify_targets"     # список notify-сервисов (без "notify.")
CONF_NOTIFY_PHONES = "notify_phones"
# Исключения по ключам шаблонов. Новые события по умолчанию разрешены.
CONF_NOTIFY_PHONES_MUTED = "notify_phones_muted"
CONF_ALICE_VOICE_MUTED = "alice_voice_muted"
CONF_NOTIFY_PERSISTENT = "notify_persistent"
CONF_ALICE_SPEAKER = "alice_speaker"       # media_player Яндекс.Станции (озвучка)
CONF_ALICE_FROM = "alice_from"
CONF_ALICE_TO = "alice_to"
CONF_NOTIFY_FAULTS = "notify_faults"
CONF_NOTIFY_ALERTS = "notify_alerts"
CONF_NOTIFY_WATER = "notify_water"
CONF_NOTIFY_LOAD = "notify_load"
CONF_LOAD_THRESHOLD = "load_threshold"     # % загрузки котла за 24 ч
CONF_WEATHER = "weather_entity"
CONF_FORECAST = "forecast_enabled"
CONF_FORECAST_HOURS = "forecast_hours"     # через сколько часов смотреть прогноз (1..6)
CONF_WEATHER_INTERVAL = "weather_interval"   # как часто запрашивать прогноз, мин
CONF_WIND_SENSOR = "wind_sensor"             # свой датчик ветра (пусто = из прогноза)
CONF_OUTDOOR_HA = "outdoor_ha_sensor"        # запасная улица для RP (пусто = температура из прогноза)
CONF_SOLAR_SOURCE = "solar_source"           # auto | lux | percent | off
CONF_SOLAR_SENSOR = "solar_sensor"           # датчик освещённости (лк) или индекса (%)
CONF_SOLAR_LUX_FULL = "solar_lux_full"       # сколько люкс = 100 % солнца
CONF_ENERGY_SOURCE = "energy_source"       # rp | ha | rs485
CONF_ENERGY_ENTITY = "energy_entity"       # счётчик кВт·ч из HA (для ha / rs485)
CONF_TARIFF = "tariff"                     # ₽ за кВт·ч
CONF_ALICE_SKILL = "alice_skill"           # включить приём запросов навыка Яндекс.Диалогов
CONF_ALICE_SECRET = "alice_secret"
CONF_FW_URL = "fw_url"                     # откуда брать прошивку RP (raw-адрес папки ota/)
CONF_ALICE_VOICE = "alice_voice"           # озвучивать уведомления колонкой
CONF_INACTIVE_ZONES = "inactive_zones"     # номера неактивных зон ("1".."7")
CONF_BOILER_METERS = "boiler_meters"       # счётчики кВт·ч котла (по фазам), суммируются
CONF_BOILER_POWER = "boiler_power"         # датчики мощности котла (по фазам), Вт/кВт
CONF_AUTO_STAGE = "auto_stage"             # определять ступень котла (3/6/9 кВт) по фазам
CONF_HOUSE_METERS = "house_meters"         # счётчики кВт·ч на вводе в дом (по фазам)
CONF_HOUSE_POWER = "house_power"           # мощность на вводе (по фазам)
CONF_LOCK_MINUTES = "lock_minutes"         # через сколько минут снова блокировать настройки
CONF_VENT_ACTIVITY_ENTITY = "vent_activity_entity"
CONF_VENT_PRESENCE_ENTITY = "vent_presence_entity"
CONF_VENT_INSIDE_ENTITY = "vent_inside_entity"
CONF_VENT_OUTSIDE_ENTITY = "vent_outside_entity"
CONF_VENT_SPEED_ENTITY = "vent_speed_entity"
CONF_VENT_MEASURED_ENTITY = "vent_measured_entity"
CONF_VENT_HUMIDITY_ENTITY = "vent_humidity_entity"
# --- котёл и газ (0.10) ---
CONF_BOILER_FUEL = "boiler_fuel"           # electric | gas
CONF_BOILER_MODEL = "boiler_model"         # mizudo_m20th | custom (подставляет мощность и КПД)
CONF_BOILER_CTRL = "boiler_ctrl"           # opentherm | relay (модульная: есть ли модуль OpenTherm)
CONF_GAS_METHOD = "gas_method"             # meter | opentherm | indirect
CONF_GAS_METER = "gas_meter"               # счётчик газа из HA (растущий, м³)
CONF_GAS_KWH_M3 = "gas_kwh_m3"             # теплота сгорания, кВт·ч/м³
CONF_GAS_EFF = "gas_eff"                   # КПД котла, %
CONF_GAS_PMIN = "gas_pmin"                 # мощность котла мин/макс, кВт (тепловая)
CONF_GAS_PMAX = "gas_pmax"
CONF_GAS_LOAD = "gas_load"                 # средняя загрузка для косвенного учёта, %
CONF_GAS_TARIFF = "gas_tariff"             # ₽ за м³

ENERGY_RP = "rp"
ENERGY_HA = "ha"
ENERGY_RS485 = "rs485"
ENERGY_GAS_METER = "gasmeter"              # газ по счётчику из HA (внутреннее, выбирается через CONF_GAS_METHOD)

BOILER_MODELS = {   # тепловая мощность мин/макс, кВт; КПД, %
    "mizudo_m20th": {"title": "Mizudo M20TH (20 кВт)", "pmin": 6.8, "pmax": 20.0, "eff": 90.5},
}

DEFAULT_FW_URL = "https://raw.githubusercontent.com/nekrasovtn/heating_rp2040/main/ota/"
HRV_INPUTS = (
    "hrv_outside_entity", "hrv_inlet_entity", "hrv_supply_entity", "hrv_extract_entity",
    "hrv_discharge_entity", "hrv_qs_entity", "hrv_qe_entity", "hrv_return_entity",
    "hrv_permit_entity", "hrv_frost_entity", "hrv_contact_entity",
    "hrv_filter_s_entity", "hrv_filter_e_entity",
)
DEFAULT_OPTIONS = {
    **dict.fromkeys(HRV_INPUTS, ""),
    "forecast_auto": False,
    "hrv_share": False,
    CONF_NOTIFY_TARGETS: [],
    CONF_NOTIFY_PHONES: True,
    CONF_NOTIFY_PHONES_MUTED: [],
    CONF_ALICE_VOICE_MUTED: [],
    CONF_NOTIFY_PERSISTENT: True,
    CONF_ALICE_SPEAKER: "",
    CONF_ALICE_FROM: "08:00:00",
    CONF_ALICE_TO: "22:00:00",
    CONF_NOTIFY_FAULTS: True,
    CONF_NOTIFY_ALERTS: True,
    CONF_NOTIFY_WATER: True,
    CONF_NOTIFY_LOAD: True,
    CONF_LOAD_THRESHOLD: 70,
    CONF_WEATHER: "",
    CONF_FORECAST: True,
    CONF_WEATHER_INTERVAL: 30,
    CONF_FORECAST_HOURS: 3,
    CONF_WIND_SENSOR: "",
    CONF_OUTDOOR_HA: "",
    CONF_SOLAR_SOURCE: "auto",
    CONF_SOLAR_SENSOR: "",
    CONF_SOLAR_LUX_FULL: 60000,
    CONF_ENERGY_SOURCE: ENERGY_RP,
    CONF_ENERGY_ENTITY: "",
    CONF_TARIFF: 0.0,
    CONF_ALICE_SKILL: False,
    CONF_FW_URL: DEFAULT_FW_URL,
    CONF_ALICE_VOICE: True,
    CONF_INACTIVE_ZONES: [],
    CONF_BOILER_METERS: [],
    CONF_BOILER_POWER: [],
    CONF_AUTO_STAGE: True,
    CONF_HOUSE_METERS: [],
    CONF_HOUSE_POWER: [],
    CONF_LOCK_MINUTES: 10,
    CONF_BOILER_FUEL: "electric",
    CONF_BOILER_MODEL: "mizudo_m20th",
    CONF_BOILER_CTRL: "opentherm",
    CONF_GAS_METHOD: "opentherm",
    CONF_GAS_METER: "",
    CONF_GAS_KWH_M3: 9.3,
    CONF_GAS_EFF: 90.5,
    CONF_GAS_PMIN: 6.8,
    CONF_GAS_PMAX: 20.0,
    CONF_GAS_LOAD: 50,
    CONF_GAS_TARIFF: 0.0,
    CONF_VENT_ACTIVITY_ENTITY: "",
    CONF_VENT_PRESENCE_ENTITY: "",
    CONF_VENT_INSIDE_ENTITY: "",
    CONF_VENT_OUTSIDE_ENTITY: "",
    CONF_VENT_SPEED_ENTITY: "",
    CONF_VENT_MEASURED_ENTITY: "",
    CONF_VENT_HUMIDITY_ENTITY: "",
    "zone_names": {},
    "texts": {},
    "water_texts": {},
    "alice_phrases": {},
    "alice_answers": {},
}
# опции, которые меняются переключателями на панелях: без перезапуска интеграции
LIVE_OPTIONS = {"hydraulic_project", *HRV_INPUTS, "forecast_auto", "hrv_share", CONF_NOTIFY_FAULTS, CONF_NOTIFY_ALERTS, CONF_NOTIFY_WATER, CONF_NOTIFY_LOAD,
                CONF_NOTIFY_TARGETS, CONF_NOTIFY_PHONES, CONF_NOTIFY_PHONES_MUTED, CONF_NOTIFY_PERSISTENT,
                CONF_LOAD_THRESHOLD, CONF_ALICE_FROM, CONF_ALICE_TO, CONF_ALICE_VOICE, CONF_ALICE_VOICE_MUTED,
                CONF_ALICE_SPEAKER,
                CONF_FORECAST, CONF_TARIFF, CONF_LOCK_MINUTES, CONF_WEATHER, CONF_WEATHER_INTERVAL, CONF_FORECAST_HOURS,
                CONF_WIND_SENSOR, CONF_OUTDOOR_HA, CONF_SOLAR_SOURCE, CONF_SOLAR_SENSOR, CONF_SOLAR_LUX_FULL,
                CONF_VENT_ACTIVITY_ENTITY, CONF_VENT_PRESENCE_ENTITY, CONF_VENT_INSIDE_ENTITY,
                CONF_VENT_OUTSIDE_ENTITY, CONF_VENT_SPEED_ENTITY, CONF_VENT_MEASURED_ENTITY, CONF_VENT_HUMIDITY_ENTITY,
                "texts", "water_texts", "alice_phrases", "alice_answers"}

# --- сущности устройств: ключ = "<домен>/<имя на ESP>" (часть unique_id ESPHome) ---
H = {  # отопление (termo2)
    "boiler_climate": "climate/Boiler Бойлер",
    "boiler_temp": "sensor/Boiler Бойлер: температура",
    "outdoor": "sensor/K1 Улица: температура",
    "house_avg": "sensor/K8 Дом: средняя температура",
    "loss_now": "sensor/K4 Дом: теряет сейчас",
    "demand": "binary_sensor/Котёл: запрос тепла 6",
    "dhw_charging": "binary_sensor/Бойлер: идёт зарядка 5",
    "link_rp": "binary_sensor/Связь: RP2040 8",
    "energy_heat": "sensor/Энергия: отопление, кВт·ч 27",
    "energy_dhw": "sensor/Энергия: ГВС, кВт·ч 28",
    "price": "number/Счётчик энергии: цена за кВт·ч",
    "power_level": "select/Счётчик энергии: мощность котла",
    "fc_frame": "text/Погода F1",
    "fc_delta": "number/Прогноз dT улицы",
    "wind_now": "number/Ветер 1: сейчас",
    "wind_ahead": "number/Ветер 2: через 2–5 ч",
    "ha_outdoor": "number/HA 1: улица по погоде",       # прошивка ESP 3.11+
    # v0.13: фазы сети для экрана схемы (ESP 3.19+)
    "el_v1": "number/EL1 Фаза 1: напряжение", "el_v2": "number/EL2 Фаза 2: напряжение", "el_v3": "number/EL3 Фаза 3: напряжение",
    "el_a1": "number/EL4 Фаза 1: ток", "el_a2": "number/EL5 Фаза 2: ток", "el_a3": "number/EL6 Фаза 3: ток",
    "ha_solar": "number/HA 2: солнце сейчас",
    "ha_solar_ahead": "number/HA 3: солнце через час",
    "alert_water": "binary_sensor/Тревога 1: нет горячей воды",
    "alert_house": "binary_sensor/Тревога 2: дом не прогревается",
    "fw_version": "text_sensor/RP прошивка: версия",
    "fw_status": "text_sensor/RP прошивка: статус обновления",
    "fw_progress": "sensor/RP прошивка: прогресс обновления",
    "fw_button": "button/RP прошивка: обновить",
    "fw_avail": "text_sensor/RP прошивка: файл в HA",
    # модульная прошивка RP 7.2+ / ESP 3.15+: котёл и учёт энергии
    "boil_new": "text/BOIL1 RP: котёл и учёт",
    "boil_apply": "button/BOIL2 RP: применить котёл",
    "boil_cur": "text_sensor/BOIL3 RP: котёл сейчас",
    "boil_res": "text_sensor/BOIL4 RP: смена настроек котла",
    "ot_link": "text_sensor/BOIL5 Котёл: OpenTherm",
    "flame": "binary_sensor/BOIL6 Котёл: пламя",
    "boil_water": "sensor/BOIL7 Котёл: температура воды",
    "boil_set": "sensor/BOIL8 Котёл: уставка котла",
    "boil_mod": "sensor/BOIL9 Котёл: модуляция (оценка)",
    "boil_kw": "sensor/BOIL10 Котёл: мощность (оценка)",
    "burner_heat_h": "sensor/BOIL11 Горелка: наработка на отопление",
    "burner_dhw_h": "sensor/BOIL12 Горелка: наработка на ГВС",
    "burner_starts": "sensor/BOIL13 Горелка: включений",
    "ua": "sensor/K5 Дом: коэффициент потерь",
    # модульная прошивка RP 7.3+ / ESP 3.16+: модули на шине и их обновление
    "mod_table": "text_sensor/MOD RP: модули",
    "fw_mod_addr": "number/FW3 RP: модуль для прошивки",
    "fw_mod_button": "button/FW4 RP: обновить модуль",
}
FAULTS = {  # неисправности: ключ ESP -> понятное имя
    "binary_sensor/Связь: плата гальваноразвязки 7": "Нет связи с платой гальваноразвязки",
    "binary_sensor/Связь: RP2040 8": "Нет связи с контроллером RP2040",
    "binary_sensor/Бойлер: датчик неисправен 9": "Неисправен датчик температуры бойлера",
    "binary_sensor/Датчики подача-обратка 10": "Неисправны датчики подачи/обратки",
    "binary_sensor/Насос пола: неисправность 11": "Неисправность насоса тёплого пола",
    "binary_sensor/Насос бойлера: неисправность 12": "Неисправность насоса бойлера",
}
ZONES = [
    ("Z1", "Гостиная"), ("Z2", "Спальня 1"), ("Z3", "Спальня 2"), ("Z4", "Кухня"),
    ("Z5", "Санузел 1"), ("Z6", "Санузел 2"), ("Z7", "Прихожая"),
]
# Порядок слотов DS18B20 моноблока. Системные датчики не относятся к зонам.
TEMPERATURE_SLOTS = (
    (1, "воздух"), (1, "пол"), (2, "воздух"), (3, "воздух"), (4, "пол"),
    (5, "пол"), (6, "пол"), (7, "воздух"), (7, "пол"), (0, "Бойлер"),
    (0, "Подача"), (0, "Обратка"), (0, "Улица"), (2, "пол"), (3, "пол"),
    (4, "воздух"), (5, "воздух"), (6, "воздух"),
)
ZONE_OF_FAULT: dict[str, int] = {}
for _i, (_z, _n) in enumerate(ZONES):
    FAULTS[f"binary_sensor/Зона {_i + 1}: неисправность {13 + _i}"] = f"{_n}: неисправность зоны"
    ZONE_OF_FAULT[f"binary_sensor/Зона {_i + 1}: неисправность {13 + _i}"] = _i + 1

W = {  # водоочистка («мозг» на плате оксидайзера)
    "alert": "text_sensor/Alert",
    "salt_level": "sensor/Salt level",
    "salt_kg": "sensor/Salt in tank",
    "salt_enough": "sensor/Salt enough for",
    "salt_filled": "button/Salt filled",
    "ox_next": "text_sensor/Oxidizer next regeneration",
    "so_next": "text_sensor/Softener next regeneration",
    "regenerating": "binary_sensor/Regenerating",
    "bb20_in_res": "sensor/BB20 in resource",
    "bb20_in_days": "sensor/BB20 in days left",
    "bb20_out_res": "sensor/BB20 out resource",
    "bb20_out_days": "sensor/BB20 out days left",
    "water_used": "sensor/Water used",
    "used_24h": "sensor/Oxidizer used 24h",
    "septic_24h": "sensor/Septic 24h",
}
W.update({
    "ox_regenerating": "binary_sensor/Regenerating",
    "septic_total": "sensor/Septic total",
})
WS = {  # умягчитель (отдельная плата)
    "regenerating": "binary_sensor/Regenerating",
    "alert": "text_sensor/Alert",
    "salt_added": "button/Salt added",
    "water_used": "sensor/Water used",
}


def zone_entity_keys(heat_keys, n: int) -> list[str]:
    """Ключи '<домен>/<имя>' контроллера отопления, относящиеся к зоне n."""
    code, name = ZONES[n - 1]
    out = []
    for k in heat_keys:
        nm = k.split("/", 1)[1] if "/" in k else k
        if nm.startswith(f"{code} ") or nm.startswith(f"Зона {n}:"):
            out.append(k)
        elif nm.startswith("SL") and f" {name}:" in nm:
            out.append(k)
    return out


# --- v0.3: тексты уведомлений, имена зон, вопросы Алисе ---
CONF_ZONE_NAMES = "zone_names"             # {"1": "Гостиная", ...} - свои названия зон
CONF_TEXTS = "texts"                       # {ключ: {"title": ..., "message": ...}}
CONF_WATER_TEXTS = "water_texts"           # {заголовок с платы: {"title": ..., "message": ...}}
CONF_ALICE_PHRASES = "alice_phrases"       # {намерение: ["фраза", ...]}
CONF_ALICE_ANSWERS = "alice_answers"       # {намерение: "шаблон ответа"}

# Тексты уведомлений по умолчанию. В {фигурных скобках} - подстановки.
NOTIFY_TEXTS: dict[str, dict[str, str]] = {
    "fault": {"group": "heating" if "fault" != "test" else "all", "label": "Неисправность (держится дольше 2 мин)",
              "title": "Отопление: неисправность",
              "message": "{name} — держится уже {minutes} мин.",
              "vars": "{name} — что неисправно, {minutes} — сколько минут"},
    "temperature_fault": {
        "group": "heating", "label": "Сбои датчика температуры",
        "title": "{name} · {level}",
        "message": "{detail} Проверьте датчик и соединения линии 1-Wire.",
        "vars": "{name} — место, {level} — степень сбоя, {detail} — статистика"},
    "temperature_ok": {
        "group": "heating", "label": "Восстановление датчика температуры",
        "title": "{name} · связь восстановлена",
        "message": "Датчик снова стабильно передаёт температуру.",
        "vars": "{name} — место"},
    "offline": {"group": "heating" if "offline" != "test" else "all", "label": "Контроллер отопления не на связи",
                "title": "Отопление: контроллер не на связи",
                "message": "ESP недоступен в Home Assistant более 10 минут. "
                           "Отопление на RP2040 продолжает работать по своим настройкам.",
                "vars": ""},
    "no_hot_water": {"group": "heating" if "no_hot_water" != "test" else "all", "label": "Тревога: нет горячей воды",
                     "title": "Отопление: нет горячей воды",
                     "message": "Бойлер долго не нагревается (сейчас {temp} °C). Проверьте бойлер, насос и котёл.",
                     "vars": "{temp} — температура бойлера"},
    "house_cold": {"group": "heating" if "house_cold" != "test" else "all", "label": "Тревога: дом не прогревается",
                   "title": "Отопление: дом не прогревается",
                   "message": "Одна из зон давно холоднее уставки при включённом отоплении "
                              "(средняя по дому {avg} °C). Возможно, не хватает мощности котла или есть неисправность.",
                   "vars": "{avg} — средняя температура дома"},
    "load_high": {"group": "heating" if "load_high" != "test" else "all", "label": "Высокая загрузка котла",
                  "title": "Отопление: пора увеличить мощность котла",
                  "message": "За последние 24 часа котёл отработал на отопление {load} % времени "
                             "(порог {threshold} %), запас мощности {reserve} %. {advice}",
                  "vars": "{load}, {threshold}, {reserve} — проценты, {advice} — совет по ступени котла"},
    "test": {"group": "heating" if "test" != "test" else "all", "label": "Проверка уведомлений",
             "title": "Бойлерная: проверка",
             "message": "Уведомления работают. Это тестовое сообщение.",
             "vars": ""},
    # --- водоочистка: сообщения платы оксидайзера разбираются по видам ---
    "water_regen_start_ox": {"label": "Началась регенерация оксидайзера", "group": "water",
                             "title": "🔄 Регенерация оксидайзера началась",
                             "message": "Вода в доме идёт без очистки до окончания регенерации."},
    "water_regen_end_ox": {"label": "Закончилась регенерация оксидайзера", "group": "water",
                           "title": "✅ Регенерация оксидайзера завершена",
                           "message": "Длительность {minutes} мин."},
    "water_regen_soon_ox": {"label": "Ночью будет регенерация оксидайзера (в 20:00)", "group": "water",
                            "title": "💧 Регенерация оксидайзера",
                            "message": "Сегодня ночью в {time} ожидается регенерация оксидайзера. Остаток {left} м³."},
    "water_zero_ox": {"label": "Ресурс оксидайзера исчерпан", "group": "water",
                      "title": "Вода: оксидайзер — ресурс исчерпан",
                      "message": "Остаток до регенерации 0. Регенерация в {time}, через {hours} ч."},
    "water_nolink_ox": {"label": "Нет связи с клапаном оксидайзера", "group": "water",
                        "title": "⚠️ Нет связи с клапаном",
                        "message": "Оксидайзер: данные с клапана не приходят 15 минут."},
    "water_regen_start_so": {"label": "Началась регенерация умягчителя", "group": "water",
                             "title": "🔄 Регенерация умягчителя началась",
                             "message": "Вода в доме идёт без очистки до окончания регенерации."},
    "water_regen_end_so": {"label": "Закончилась регенерация умягчителя", "group": "water",
                           "title": "✅ Регенерация умягчителя завершена",
                           "message": "Длительность {minutes} мин."},
    "water_regen_soon_so": {"label": "Ночью будет регенерация умягчителя (в 20:00)", "group": "water",
                            "title": "💧 Регенерация умягчителя",
                            "message": "Сегодня ночью в {time} ожидается регенерация умягчителя. Остаток {left} м³."},
    "water_zero_so": {"label": "Ресурс умягчителя исчерпан", "group": "water",
                      "title": "Вода: умягчитель — ресурс исчерпан",
                      "message": "Остаток до регенерации 0. Регенерация в {time}, через {hours} ч."},
    "water_nolink_so": {"label": "Нет связи с клапаном умягчителя", "group": "water",
                        "title": "⚠️ Нет связи с клапаном",
                        "message": "Умягчитель: данные с клапана не приходят 15 минут."},
    "water_salt_low": {"label": "Мало соли (20 %)", "group": "water",
                       "title": "🧂 Мало соли",
                       "message": "В солевом баке около {pct} % (около {kg} кг), хватит примерно на {regens} "
                                  "регенерации. Засыпьте соль и нажмите «Соль засыпана»."},
    "water_salt_critical": {"label": "Критически мало соли (10 %)", "group": "water",
                            "title": "🧂 КРИТИЧЕСКИ мало соли",
                            "message": "В солевом баке около {pct} % (около {kg} кг). Без соли умягчитель "
                                       "перестаёт умягчать воду. Засыпьте соль и нажмите «Соль засыпана»."},
    "water_bb20_in": {"label": "Пора менять картридж на входе", "group": "water",
                      "title": "🧽 Замена картриджа",
                      "message": "Картридж на входе (перед оксидайзером): осталось {pct} % ресурса. "
                                 "После замены нажмите «Картридж заменён»."},
    "water_bb20_out": {"label": "Пора менять картридж на выходе", "group": "water",
                       "title": "🧽 Замена картриджа",
                       "message": "Картридж на выходе (после умягчителя): осталось {pct} % ресурса. "
                                  "После замены нажмите «Картридж заменён»."},
    "water_septic_hour_warn": {"label": "Септик: за час сброшено почти максимум", "group": "water",
                               "title": "Септик: залповый сброс близок к максимуму",
                               "message": "За последний час в септик ушло {liters} л (максимум {limit} л/ч). "
                                          "Лучше переждать с сильным расходом воды."},
    "water_septic_hour_max": {"label": "Септик: за час сброшен максимум", "group": "water",
                              "title": "Септик: залповый сброс МАКСИМАЛЬНЫЙ",
                              "message": "За последний час в септик ушло {liters} л — это максимум ({limit} л/ч). "
                                         "Остановите сброс воды."},
    "water_septic_day_warn": {"label": "Септик: суточный лимит близко", "group": "water",
                              "title": "Септик: суточный лимит приближается",
                              "message": "Сегодня с 00:00 в септик ушло {liters} л (лимит {limit} л). "
                                         "Нагрузка за последние 24 часа — {day} л."},
    "water_septic_day_max": {"label": "Септик: суточный лимит достигнут", "group": "water",
                             "title": "Септик: суточный лимит МАКСИМАЛЬНЫЙ",
                             "message": "Сегодня с 00:00 в септик ушло {liters} л — суточный лимит ({limit} л) "
                                        "достигнут. Нагрузка за последние 24 часа — {day} л."},
    "water_brine_fallback": {"label": "Солевой бак набран по аварийному сценарию", "group": "water",
                             "title": "⚠️ Солевой бак набран по аварийному сценарию",
                             "message": "{message}"},
    "water_brine_short": {"label": "Не хватило времени набора воды в солевой бак", "group": "water",
                          "title": "⚠️ Не хватило времени набора воды", "message": "{message}"},
    "water_brine_conc": {"label": "Концентрация раствора вне паспорта смолы", "group": "water",
                         "title": "⚠️ Концентрация раствора вне нормы", "message": "{message}"},
    "water_brine_speed": {"label": "Скорость регенерации вне паспорта смолы", "group": "water",
                          "title": "⚠️ Скорость регенерации вне нормы", "message": "{message}"},
    "water_brine_draw": {"label": "Раствор не успевает засосаться", "group": "water",
                         "title": "⚠️ Раствор не успевает засосаться", "message": "{message}"},
    "water_salt_sensor": {"label": "Мало соли по датчику уровня", "group": "water",
                          "title": "🧂 Мало соли по датчику", "message": "{message}"},
    "app_update": {"group": "all", "label": "Новые версии приложения и прошивок",
                   "title": "⬆️ Бойлерная: новые версии", "message": "{message}"},
    "water_test": {"label": "Проверка уведомлений платы водоочистки", "group": "water",
                   "title": "🔔 Проверка уведомлений",
                   "message": "Плата оксидайзера на связи, уведомления доходят."},
    "water": {"label": "Другие сообщения водоочистки", "group": "water",
              "title": "{title}", "message": "{message}"},
}

# Вопросы Алисе: намерение -> (что спрашивают, название сценария по умолчанию)
ALICE_INTENTS: list[tuple[str, str, str]] = [
    ("temps", "Температура в доме", "Температура в доме"),
    ("outdoor", "Температура на улице", "На улице"),
    ("boiler", "Горячая вода в бойлере", "Как бойлер"),
    ("heating", "Сводка по отоплению", "Как отопление"),
    ("load", "Загрузка и запас мощности котла", "Запас мощности"),
    ("costs", "Сколько потратили", "Сколько потратили"),
    ("alerts", "Есть ли проблемы", "Есть проблемы"),
    ("water_regen", "Когда промывка", "Когда промывка"),
    ("salt", "Сколько соли", "Сколько соли"),
    ("filters", "Как фильтры", "Как фильтры"),
    ("water_all", "Сводка по воде", "Как вода"),
]
ALICE_VARS = ("{answer} — стандартный ответ; {outdoor}, {boiler}, {zones}, {load}, {reserve}, "
              "{cost_today}, {cost_month}, {alerts}, {salt_level}, {salt_kg}, {salt_enough}, "
              "{ox_next}, {so_next}, {bb20_in_res}, {bb20_out_res}")


# Подстановки для редактора текстов в приложении: (ключ, понятное название, пример)
NOTIFY_VARS: dict[str, list[tuple[str, str, str]]] = {
    "fault": [("name", "Что неисправно", "Насос тёплого пола: неисправность"),
              ("minutes", "Сколько минут", "2")],
    "temperature_fault": [("name", "Датчик", "Прихожая · пол (SL8)"),
                          ("level", "Степень сбоя", "Нет показаний"),
                          ("detail", "Статистика", "Сбои 32/32 · потери 96 · подряд 72.")],
    "temperature_ok": [("name", "Датчик", "Прихожая · пол (SL8)")],
    "offline": [],
    "no_hot_water": [("temp", "Температура бойлера, °C", "38,5")],
    "house_cold": [("avg", "Средняя температура дома, °C", "19,8")],
    "load_high": [("load", "Загрузка котла, %", "74"), ("threshold", "Порог, %", "70"),
                  ("reserve", "Запас мощности, %", "26"),
                  ("advice", "Совет по ступени котла", "Сейчас 6 кВт — стоит переключить котёл на 9 кВт.")],
    "test": [],
    "water_brine_fallback": [("message", "Текст от платы", "Датчик протока не считал воду. Бак набран по времени: 3 мин.")],
    "app_update": [("message", "Что обновилось", "Доступны новые версии: приложение 0.16.0 (стабильная).")],
    "water_brine_short": [("message", "Текст от платы", "Набралось 12 л из 17 л. Увеличьте время набора до 5 мин.")],
    "water_brine_conc": [("message", "Текст от платы", "Раствор в смолу идёт около 17,5 % соли, по паспорту 9-12 %.")],
    "water_brine_speed": [("message", "Текст от платы", "Поток через колонну 1252 около 4,5 м/ч, по паспорту 2-4 м/ч.")],
    "water_brine_draw": [("message", "Текст от платы", "Раствор засасывается 25 мин, а этап 20 мин.")],
    "water_salt_sensor": [("message", "Текст от платы", "Соли в баке около 12 % (8 см).")],
    "water": [("title", "Заголовок сообщения", "Новое сообщение платы"),
              ("message", "Текст сообщения", "Текст, который прислала плата.")],
    "water_regen_end_ox": [("minutes", "Сколько длилась, мин", "47")],
    "water_regen_end_so": [("minutes", "Сколько длилась, мин", "47")],
    "water_regen_soon_ox": [("time", "Во сколько", "03:00"), ("left", "Остаток, м³", "0,35")],
    "water_regen_soon_so": [("time", "Во сколько", "02:40"), ("left", "Остаток, м³", "0,21")],
    "water_zero_ox": [("time", "Во сколько регенерация", "03:00"), ("hours", "Через сколько часов", "5")],
    "water_zero_so": [("time", "Во сколько регенерация", "02:40"), ("hours", "Через сколько часов", "5")],
    "water_salt_low": [("pct", "Соли в баке, %", "18"), ("kg", "Соли в баке, кг", "9"),
                       ("regens", "На сколько регенераций хватит", "2")],
    "water_salt_critical": [("pct", "Соли в баке, %", "8"), ("kg", "Соли в баке, кг", "4"),
                            ("regens", "На сколько регенераций хватит", "1")],
    "water_bb20_in": [("pct", "Остаток ресурса, %", "8")],
    "water_bb20_out": [("pct", "Остаток ресурса, %", "8")],
    "water_septic_hour_warn": [("liters", "Сброшено за час, л", "390"), ("limit", "Максимум, л/ч", "420")],
    "water_septic_hour_max": [("liters", "Сброшено за час, л", "430"), ("limit", "Максимум, л/ч", "420")],
    "water_septic_day_warn": [("liters", "Сброшено с 00:00, л", "820"), ("limit", "Суточный лимит, л", "950"),
                              ("day", "За последние 24 ч, л", "900")],
    "water_septic_day_max": [("liters", "Сброшено с 00:00, л", "960"), ("limit", "Суточный лимит, л", "950"),
                             ("day", "За последние 24 ч, л", "1010")],
}
WATER_ITEM_VARS: list[tuple[str, str, str]] = [
    ("title", "Заголовок от платы", "🧂 Мало соли (20%)"),
    ("message", "Текст от платы", "Соли осталось примерно на 2 регенерации."),
]
ALICE_VAR_LIST: list[tuple[str, str, str, str]] = [
    # (ключ, название на кнопке, пример, раздел: all/heat/water) - значения уже со словами
    ("zones", "Температуры в комнатах", "Гостиная 22,6 градуса, Спальня 1 24,4 градуса", "heat"),
    ("outdoor", "Температура на улице", "-4,8 градуса", "heat"),
    ("boiler", "Температура бойлера", "57 градусов", "heat"),
    ("load", "Загрузка котла", "40 процентов", "heat"),
    ("reserve", "Запас мощности котла", "60 процентов", "heat"),
    ("cost_today", "Потрачено сегодня", "305 рублей", "heat"),
    ("cost_month", "Потрачено за месяц", "4335 рублей", "heat"),
    ("alerts", "Список проблем", "нет, всё работает штатно", "all"),
    ("so_next", "Когда промывка умягчителя", "сегодня в 5:40", "water"),
    ("ox_next", "Когда промывка оксидайзера", "завтра в 3:00", "water"),
    ("salt_level", "Соли в баке, проценты", "75 процентов", "water"),
    ("salt_kg", "Соли в баке, килограммы", "38 килограмм", "water"),
    ("salt_enough", "На сколько промывок хватит соли", "3 промывки", "water"),
    ("salt_advice", "Совет «пора досыпать соль» (когда соли мало)", "Пора досыпать соль.", "water"),
    ("bb20_in", "Картридж на входе", "осталось 64 процента, замена через 12 дней", "water"),
    ("bb20_out", "Картридж на выходе", "осталось 71 процент, замена через 20 дней", "water"),
]
