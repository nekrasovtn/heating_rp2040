# Компонент Home Assistant (custom_components/boilernaya) — справочник по коду

_Сгенерировано `tools/gen_docs.py`. Ссылки ведут на строки в GitHub._

## `custom_components/boilernaya/__init__.py`

> Бойлерная: отопление (RP2040 + ESP32) и водоочистка (Runxin + ESP32) в одной интеграции.  Вся логика регулирования живёт в контроллерах: RP2040 греет дом и без HA, «мозг» водоочистки на ESP считает соль/картриджи/регенерации сам. Интеграция - это настройка, уведомления, учёт энергии, прогноз для упреждения, Алиса и обновление прошивки RP. Если HA пропадёт, отопление и вода продолжат работать.

- константа `_LOGGER` ([__init__.py:37](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/__init__.py#L37))
- константа `_VIEW_KEY` ([__init__.py:38](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/__init__.py#L38))
- константа `CONFIG_SCHEMA` ([__init__.py:39](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/__init__.py#L39))
- **`async_setup()`** — — ([__init__.py:42](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/__init__.py#L42))
- **`async_setup_entry()`** — — ([__init__.py:47](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/__init__.py#L47))
- **`_sum()`** — — ([__init__.py:132](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/__init__.py#L132))
- **`_updated()`** — Опции изменились: мелочи (переключатели на панелях) применяем сразу, остальное - перезапуск. ([__init__.py:137](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/__init__.py#L137))
- **`async_unload_entry()`** — — ([__init__.py:150](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/__init__.py#L150))

## `custom_components/boilernaya/alice.py`

> Алиса: ответы через сценарии Яндекс.Станции и через собственный навык Яндекс.Диалогов.

- константа `_LOGGER` ([alice.py:18](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/alice.py#L18))
- константа `SCENARIOS` ([alice.py:21](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/alice.py#L21))
- **`collect_facts()`** — Собрать факты для ответов из текущих состояний. ([alice.py:28](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/alice.py#L28))
- **`_phrases()`** — — ([alice.py:85](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/alice.py#L85))
- **`reply()`** — — ([alice.py:89](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/alice.py#L89))
- **class `AliceScenarios`** — Ответ голосом на сценарии Яндекс.Станции (интеграция Yandex.Station). ([alice.py:95](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/alice.py#L95))
  - `start()` — — ([alice.py:101](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/alice.py#L101))
  - `_on_event()` — — ([alice.py:107](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/alice.py#L107))
- **class `AliceSkillView`** — Вебхук навыка Яндекс.Диалогов: https://<внешний адрес HA>/api/boilernaya/alice/<секрет>. ([alice.py:127](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/alice.py#L127))
  - `post()` — — ([alice.py:137](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/alice.py#L137))

## `custom_components/boilernaya/api.py`

> WebSocket-команды для приложения «Бойлерная» (боковая панель): сведения и настройка.

- константа `_REGISTERED` ([api.py:19](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/api.py#L19))
- **`async_register()`** — — ([api.py:23](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/api.py#L23))
- **`_entry()`** — — ([api.py:36](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/api.py#L36))
- **`_candidates()`** — — ([api.py:41](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/api.py#L41))
- **`ws_info()`** — — ([api.py:67](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/api.py#L67))
- **`ws_configure()`** — — ([api.py:121](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/api.py#L121))
- **`ws_alice_preview()`** — Что ответит Алиса сейчас - со своим шаблоном и стандартно. ([api.py:145](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/api.py#L145))
- **`ws_notify()`** — Уведомление от приложения (например, о новых версиях) - теми же получателями и текстами. ([api.py:166](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/api.py#L166))
- **`ws_gas()`** — Газ: поправка по счётчику, ввод показания, что сейчас в RP. ([api.py:184](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/api.py#L184))

## `custom_components/boilernaya/binary_sensor.py`

> Общий датчик «Есть проблемы» (отопление и вода) и связь с контроллером.

- **class `ProblemSensor`** — — ([binary_sensor.py:14](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/binary_sensor.py#L14))
  - `_watched()` — — ([binary_sensor.py:25](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/binary_sensor.py#L25))
  - `async_added_to_hass()` — — ([binary_sensor.py:30](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/binary_sensor.py#L30))
  - `_ch()` — — ([binary_sensor.py:35](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/binary_sensor.py#L35))
  - `is_on()` — — ([binary_sensor.py:39](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/binary_sensor.py#L39))
  - `extra_state_attributes()` — — ([binary_sensor.py:43](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/binary_sensor.py#L43))
- **`async_setup_entry()`** — — ([binary_sensor.py:47](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/binary_sensor.py#L47))

## `custom_components/boilernaya/button.py`

> Кнопки: проверка уведомлений.

- **class `TestNotifyButton`** — — ([button.py:13](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/button.py#L13))
  - `async_press()` — — ([button.py:24](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/button.py#L24))
- **`async_setup_entry()`** — — ([button.py:28](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/button.py#L28))

## `custom_components/boilernaya/config_flow.py`

> Мастер первичной настройки и окно «Настроить».

- **`_notify_targets()`** — — ([config_flow.py:25](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/config_flow.py#L25))
- **`_opt()`** — — ([config_flow.py:30](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/config_flow.py#L30))
- **`_optional_entity()`** — — ([config_flow.py:34](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/config_flow.py#L34))
- **`notify_schema()`** — — ([config_flow.py:39](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/config_flow.py#L39))
- **`_multi()`** — — ([config_flow.py:58](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/config_flow.py#L58))
- **`energy_schema()`** — — ([config_flow.py:66](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/config_flow.py#L66))
- **`extras_schema()`** — — ([config_flow.py:85](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/config_flow.py#L85))
- **`_validate_energy()`** — — ([config_flow.py:94](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/config_flow.py#L94))
- **`zones_schema()`** — — ([config_flow.py:100](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/config_flow.py#L100))
- **class `BoilernayaConfigFlow`** — — ([config_flow.py:110](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/config_flow.py#L110))
  - `async_step_import()` — Создание из приложения «Бойлерная» (боковая панель). ([config_flow.py:117](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/config_flow.py#L117))
  - `async_step_user()` — — ([config_flow.py:128](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/config_flow.py#L128))
  - `async_step_notify()` — — ([config_flow.py:148](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/config_flow.py#L148))
  - `async_step_energy()` — — ([config_flow.py:154](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/config_flow.py#L154))
  - `async_step_extras()` — — ([config_flow.py:165](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/config_flow.py#L165))
  - `async_get_options_flow()` — — ([config_flow.py:176](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/config_flow.py#L176))
- **class `BoilernayaOptionsFlow`** — «Настроить»: меню разделов. ([config_flow.py:180](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/config_flow.py#L180))
  - `_cur()` — — ([config_flow.py:187](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/config_flow.py#L187))
  - `async_step_init()` — — ([config_flow.py:190](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/config_flow.py#L190))
  - `async_step_zones()` — — ([config_flow.py:193](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/config_flow.py#L193))
  - `async_step_notify()` — — ([config_flow.py:199](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/config_flow.py#L199))
  - `async_step_energy()` — — ([config_flow.py:205](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/config_flow.py#L205))
  - `async_step_extras()` — — ([config_flow.py:215](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/config_flow.py#L215))
  - `async_step_save()` — — ([config_flow.py:224](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/config_flow.py#L224))

## `custom_components/boilernaya/const.py`

> Константы интеграции «Бойлерная».

- константа `DOMAIN` ([const.py:4](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L4))
- константа `PLATFORMS` ([const.py:5](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L5))
- константа `VERSION` ([const.py:6](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L6))
- константа `CONF_HEATING_DEVICE` ([const.py:9](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L9))
- константа `CONF_WATER_DEVICE` ([const.py:10](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L10))
- константа `CONF_SOFTENER_DEVICE` ([const.py:11](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L11))
- константа `CONF_NOTIFY_TARGETS` ([const.py:14](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L14))
- константа `CONF_NOTIFY_PERSISTENT` ([const.py:15](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L15))
- константа `CONF_ALICE_SPEAKER` ([const.py:16](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L16))
- константа `CONF_ALICE_FROM` ([const.py:17](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L17))
- константа `CONF_ALICE_TO` ([const.py:18](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L18))
- константа `CONF_NOTIFY_FAULTS` ([const.py:19](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L19))
- константа `CONF_NOTIFY_ALERTS` ([const.py:20](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L20))
- константа `CONF_NOTIFY_WATER` ([const.py:21](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L21))
- константа `CONF_NOTIFY_LOAD` ([const.py:22](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L22))
- константа `CONF_LOAD_THRESHOLD` ([const.py:23](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L23))
- константа `CONF_WEATHER` ([const.py:24](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L24))
- константа `CONF_FORECAST` ([const.py:25](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L25))
- константа `CONF_FORECAST_HOURS` ([const.py:26](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L26))
- константа `CONF_WEATHER_INTERVAL` ([const.py:27](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L27))
- константа `CONF_WIND_SENSOR` ([const.py:28](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L28))
- константа `CONF_OUTDOOR_HA` ([const.py:29](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L29))
- константа `CONF_SOLAR_SOURCE` ([const.py:30](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L30))
- константа `CONF_SOLAR_SENSOR` ([const.py:31](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L31))
- константа `CONF_SOLAR_LUX_FULL` ([const.py:32](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L32))
- константа `CONF_ENERGY_SOURCE` ([const.py:33](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L33))
- константа `CONF_ENERGY_ENTITY` ([const.py:34](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L34))
- константа `CONF_TARIFF` ([const.py:35](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L35))
- константа `CONF_ALICE_SKILL` ([const.py:36](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L36))
- константа `CONF_ALICE_SECRET` ([const.py:37](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L37))
- константа `CONF_FW_URL` ([const.py:38](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L38))
- константа `CONF_ALICE_VOICE` ([const.py:39](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L39))
- константа `CONF_INACTIVE_ZONES` ([const.py:40](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L40))
- константа `CONF_BOILER_METERS` ([const.py:41](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L41))
- константа `CONF_BOILER_POWER` ([const.py:42](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L42))
- константа `CONF_AUTO_STAGE` ([const.py:43](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L43))
- константа `CONF_HOUSE_METERS` ([const.py:44](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L44))
- константа `CONF_HOUSE_POWER` ([const.py:45](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L45))
- константа `CONF_LOCK_MINUTES` ([const.py:46](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L46))
- константа `CONF_BOILER_FUEL` ([const.py:48](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L48))
- константа `CONF_BOILER_MODEL` ([const.py:49](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L49))
- константа `CONF_BOILER_CTRL` ([const.py:50](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L50))
- константа `CONF_GAS_METHOD` ([const.py:51](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L51))
- константа `CONF_GAS_METER` ([const.py:52](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L52))
- константа `CONF_GAS_KWH_M3` ([const.py:53](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L53))
- константа `CONF_GAS_EFF` ([const.py:54](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L54))
- константа `CONF_GAS_PMIN` ([const.py:55](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L55))
- константа `CONF_GAS_PMAX` ([const.py:56](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L56))
- константа `CONF_GAS_LOAD` ([const.py:57](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L57))
- константа `CONF_GAS_TARIFF` ([const.py:58](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L58))
- константа `ENERGY_RP` ([const.py:60](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L60))
- константа `ENERGY_HA` ([const.py:61](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L61))
- константа `ENERGY_RS485` ([const.py:62](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L62))
- константа `ENERGY_GAS_METER` ([const.py:63](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L63))
- константа `BOILER_MODELS` ([const.py:65](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L65))
- константа `DEFAULT_FW_URL` ([const.py:69](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L69))
- константа `DEFAULT_OPTIONS` ([const.py:70](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L70))
- константа `LIVE_OPTIONS` ([const.py:121](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L121))
- константа `H` ([const.py:128](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L128))
- константа `FAULTS` ([const.py:177](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L177))
- константа `ZONES` ([const.py:185](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L185))
- константа `W` ([const.py:194](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L194))
- константа `WS` ([const.py:215](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L215))
- **`zone_entity_keys()`** — Ключи '<домен>/<имя>' контроллера отопления, относящиеся к зоне n. ([const.py:223](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L223))
- константа `CONF_ZONE_NAMES` ([const.py:237](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L237))
- константа `CONF_TEXTS` ([const.py:238](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L238))
- константа `CONF_WATER_TEXTS` ([const.py:239](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L239))
- константа `CONF_ALICE_PHRASES` ([const.py:240](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L240))
- константа `CONF_ALICE_ANSWERS` ([const.py:241](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L241))
- константа `ALICE_VARS` ([const.py:371](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L371))

## `custom_components/boilernaya/electric.py`

> Фазы электросети для экрана схемы (модульная система).  Пользователь выбирает в приложении («Энергия» → «Фазы на экране схемы») датчики напряжения и тока трёх фаз. Компонент передаёт их в ESP отопления (числа «EL1..EL6», прошивка ESP 3.19+), модуль логики забирает их с шины и отдаёт экрану схемы (вкладка «Котельная» и продвинутый вид). Значение старше 15 минут ESP считает устаревшим - на экране будет «—».

- константа `_LOGGER` ([electric.py:16](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/electric.py#L16))
- константа `EL_OPTS` ([electric.py:19](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/electric.py#L19))
- **class `ElectricFeeder`** — — ([electric.py:23](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/electric.py#L23))
  - `_src()` — — ([electric.py:29](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/electric.py#L29))
  - `async_start()` — — ([electric.py:33](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/electric.py#L33))
  - `_watch()` — — ([electric.py:38](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/electric.py#L38))
  - `run()` — — ([electric.py:50](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/electric.py#L50))

## `custom_components/boilernaya/gas.py`

> Газовый котёл: настройки котла в RP (модульная прошивка 7.2+), поправка по счётчику газа.  Как считается газ:   * RP2040 оценивает тепло, отданное котлом (кВт·ч), и делит его на отопление/ГВС по     положению трёхходового клапана системы - это датчики «Энергия: отопление/ГВС».     Газ, м³ = тепло / (теплота сгорания × КПД).   * «По счётчику»: расход берётся из счётчика газа в HA (EnergyCounter, источник gasmeter),     а RP по нему же каждые сутки получает поправку k - его оценка (и теплопотери дома) точная.   * «OpenTherm» / «косвенный»: поправку k считаем по показаниям счётчика, которые вводит     пользователь (два показания с расходом от 10 м³).  Настройки - в опциях интеграции; этот модуль сам отправляет их в RP через ESP («BOIL1 RP: котёл и учёт» + «BOIL2 RP: применить котёл») и следит, чтобы RP их держал.

- константа `_LOGGER` ([gas.py:32](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/gas.py#L32))
- константа `MANUAL_MIN_M3` ([gas.py:35](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/gas.py#L35))
- константа `AUTO_MIN_M3` ([gas.py:36](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/gas.py#L36))
- константа `AUTO_DAYS` ([gas.py:37](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/gas.py#L37))
- **`is_gas()`** — — ([gas.py:40](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/gas.py#L40))
- **`kwh_per_m3()`** — Сколько тепла (кВт·ч) котёл отдаёт из 1 м³ газа. ([gas.py:44](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/gas.py#L44))
- **`calc_k()`** — points - (показание счётчика, оценка без поправки), по времени. Самый длинный отрезок. ([gas.py:51](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/gas.py#L51))
- **`desired_cfg()`** — 7 чисел для RP: топливо, управление, учёт, Pmin×10, Pmax×10, загрузка %, k×1000. ([gas.py:62](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/gas.py#L62))
- **class `GasCalib`** — Поправка k, показания счётчика, синхронизация настроек котла с RP. ([gas.py:77](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/gas.py#L77))
  - `opts()` — — ([gas.py:94](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/gas.py#L94))
  - `gas()` — — ([gas.py:98](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/gas.py#L98))
  - `rp_cfg()` — — ([gas.py:101](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/gas.py#L101))
  - `rp_k()` — — ([gas.py:111](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/gas.py#L111))
  - `_rp_kwh()` — — ([gas.py:115](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/gas.py#L115))
  - `estimate_reading()` — Сколько сейчас должно быть на счётчике (по последнему введённому показанию). ([gas.py:120](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/gas.py#L120))
  - `_meter()` — — ([gas.py:129](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/gas.py#L129))
  - `add_reading()` — — ([gas.py:133](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/gas.py#L133))
  - `clear_readings()` — — ([gas.py:144](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/gas.py#L144))
  - `_recalc_manual()` — — ([gas.py:149](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/gas.py#L149))
  - `info()` — — ([gas.py:160](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/gas.py#L160))
  - `async_start()` — — ([gas.py:167](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/gas.py#L167))
  - `_on_energy()` — — ([gas.py:184](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/gas.py#L184))
  - `_hourly()` — — ([gas.py:196](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/gas.py#L196))
  - `_tick()` — Настройки котла из опций -> в RP (если RP их держит иначе). ([gas.py:218](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/gas.py#L218))
  - `_save()` — — ([gas.py:239](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/gas.py#L239))
  - `async_stop()` — — ([gas.py:242](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/gas.py#L242))

## `custom_components/boilernaya/hub.py`

> Ядро: поиск сущностей на ESPHome-устройствах и общие помощники.

- константа `_LOGGER` ([hub.py:19](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/hub.py#L19))
- **`esp_key()`** — unique_id ESPHome вида '<MAC>/0/<домен>/<имя>' -> '<домен>/<имя>'. ([hub.py:22](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/hub.py#L22))
- **`device_entity_map()`** — '<домен>/<имя на ESP>' -> entity_id для всех сущностей устройства. ([hub.py:32](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/hub.py#L32))
- **`find_device_with()`** — Найти ESPHome-устройство, у которого есть сущность с ключом marker. ([hub.py:45](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/hub.py#L45))
- **`device_name()`** — — ([hub.py:54](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/hub.py#L54))
- **class `_Safe`** — — ([hub.py:61](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/hub.py#L61))
- константа `_VAR_RE` ([hub.py:66](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/hub.py#L66))
- **`fill()`** — Подставить значения в шаблон. Сломать нельзя: неизвестные подстановки ([hub.py:69](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/hub.py#L69))
- **`fnum()`** — Число из состояния или None. ([hub.py:77](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/hub.py#L77))
- **class `Hub`** — Общее состояние записи интеграции. ([hub.py:87](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/hub.py#L87))
  - `opts()` — — ([hub.py:101](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/hub.py#L101))
  - `refresh_maps()` — — ([hub.py:104](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/hub.py#L104))
  - `h()` — entity_id сущности контроллера отопления по ключу из const.H или по '<домен>/<имя>'. ([hub.py:112](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/hub.py#L112))
  - `w()` — — ([hub.py:117](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/hub.py#L117))
  - `signal_options()` — — ([hub.py:122](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/hub.py#L122))
  - `set_option()` — Изменить одну опцию (переключатель на панели). Перезапуска не будет - см. LIVE_OPTIONS. ([hub.py:125](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/hub.py#L125))
  - `ws()` — Сущность платы умягчителя. ([hub.py:130](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/hub.py#L130))
  - `inactive_zones()` — — ([hub.py:136](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/hub.py#L136))
  - `zone_active()` — — ([hub.py:146](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/hub.py#L146))
  - `zone_name()` — — ([hub.py:149](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/hub.py#L149))
  - `active_faults()` — Неисправности без неактивных зон: ключ ESP -> имя (с учётом своих названий зон). ([hub.py:154](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/hub.py#L154))
  - `text()` — Заголовок и текст уведомления: свой шаблон из настроек или стандартный. ([hub.py:166](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/hub.py#L166))
  - `water_text()` — Сообщение платы водоочистки: определить вид события и взять свой или заводской текст. ([hub.py:175](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/hub.py#L175))
  - `state()` — — ([hub.py:181](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/hub.py#L181))
  - `num()` — — ([hub.py:184](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/hub.py#L184))
  - `has_heating()` — — ([hub.py:188](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/hub.py#L188))
  - `has_water()` — — ([hub.py:192](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/hub.py#L192))
  - `device_info()` — — ([hub.py:195](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/hub.py#L195))

## `custom_components/boilernaya/logic.py`

> Чистая логика без зависимостей от Home Assistant (покрыта тестами).

- **class `OnTimeWindow`** — Хранит интервалы «включено» и считает долю времени за окно. ([logic.py:15](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L15))
  - `set()` — — ([logic.py:21](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L21))
  - `fraction()` — — ([logic.py:28](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L28))
  - `prune()` — — ([logic.py:38](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L38))
  - `dump()` — — ([logic.py:42](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L42))
  - `load()` — — ([logic.py:45](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L45))
- **`heating_on()`** — Котёл греет дом: есть запрос тепла и бойлер не заряжается. ([logic.py:49](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L49))
- константа `WIND_TO_MS` ([logic.py:58](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L58))
- константа `PRESSURE_TO_HPA` ([logic.py:61](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L61))
- **`sun_elevation()`** — Высота солнца над горизонтом, градусы (упрощённые формулы NOAA, точность ~0,5°). ([logic.py:64](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L64))
- **`solar_index()`** — Индекс солнца 0..100 %: высота солнца (100 % при 50° и выше) × прозрачность неба. ([logic.py:81](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L81))
- **`lux_index()`** — Освещённость (лк) -> индекс солнца 0..100 % (full лк = 100 %). ([logic.py:90](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L90))
- **`forecast_at()`** — Значение поля прогноза на момент now+hours (ближайший час прогноза в пределах 1 ч). ([logic.py:95](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L95))
- **`forecast_ahead()`** — Прогноз ровно через hours часов: (температура, изменение относительно «сейчас», ветер в м/с). ([logic.py:110](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L110))
- **`forecast_inputs()`** — (ожидаемое изменение улицы через 2–5 ч, ветер через 2–5 ч в м/с). ([logic.py:123](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L123))
- **class `EnergySplit`** — — ([logic.py:159](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L159))
  - `update()` — total - показание счётчика (кВт·ч, растёт). Приращение относим к текущему режиму. ([logic.py:164](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L164))
- **`in_window()`** — Попадает ли время в окно [start, end) (через полночь тоже). ([logic.py:184](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L184))
- **`match_intent()`** — Намерение по тексту. extra - свои фразы пользователя (проверяются первыми). ([logic.py:216](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L216))
- константа `MONTHS` ([logic.py:231](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L231))
- **`when_phrase()`** — — ([logic.py:235](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L235))
- **`_r()`** — — ([logic.py:243](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L243))
- **`plural()`** — — ([logic.py:250](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L250))
- **`answer()`** — Текст ответа по намерению. f - словарь фактов (значения уже числа/даты/строки). ([logic.py:259](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L259))
- **`_num_unit()`** — Число со словом в нужной форме: «3 промывки», «38 килограмм», «-4,8 градуса». ([logic.py:337](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L337))
- **`_deg()`** — — ([logic.py:347](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L347))
- **`_pct()`** — — ([logic.py:351](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L351))
- **`_rub()`** — — ([logic.py:355](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L355))
- **`_cartridge()`** — — ([logic.py:359](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L359))
- **`facts_vars()`** — Готовые кусочки фраз для ответов Алисы (с единицами и правильными окончаниями). ([logic.py:370](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L370))
- **`render()`** — Подставить значения. Сломать нельзя: неизвестное и одиночные скобки убираются. ([logic.py:415](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L415))
- **`custom_answer()`** — Ответ: свой текст пользователя или стандартный (оба - шаблоны с подстановками). ([logic.py:422](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L422))
- **`parse_water_alert()`** — Сообщение платы водоочистки -> (вид события, значения для текста). ([logic.py:433](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L433))
- **`parse_esp_datetime()`** — Разбор даты из текстового сенсора ESP ('2026-11-28 05:40' / ISO). ([logic.py:476](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L476))
- **class `MultiAccumulator`** — Сумма приращений нескольких счётчиков (например, три фазы котла). ([logic.py:497](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L497))
  - `update()` — — ([logic.py:513](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L513))
  - `dump()` — — ([logic.py:531](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L531))
  - `load()` — — ([logic.py:534](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L534))
- **class `PeriodBase`** — Расход за сутки и месяц по растущему счётчику, с защитой от сбросов. ([logic.py:543](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L543))
  - `roll()` — — ([logic.py:554](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L554))
  - `today()` — — ([logic.py:585](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L585))
  - `month()` — — ([logic.py:588](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L588))
  - `seed()` — Начальные значения по истории HA (сколько уже набежало с начала суток/месяца). ([logic.py:591](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L591))
- **class `StageDetector`** — Ступень котла (3/6/9 кВт) по мощности фаз: сколько фаз реально греют. ([logic.py:601](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L601))
  - `sample()` — Возвращает новую ступень в кВт, когда её нужно выставить, иначе None. ([logic.py:616](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L616))
- **`count_recent()`** — — ([logic.py:634](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L634))

## `custom_components/boilernaya/notifier.py`

> Уведомления: неисправности, тревоги, водоочистка, загрузка котла. Заменяет автоматизации.

- константа `_LOGGER` ([notifier.py:29](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L29))
- константа `FAULT_DELAY` ([notifier.py:31](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L31))
- константа `LINK_DELAY` ([notifier.py:32](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L32))
- константа `OFFLINE_DELAY` ([notifier.py:33](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L33))
- константа `LOAD_REPEAT` ([notifier.py:34](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L34))
- **class `Notifier`** — — ([notifier.py:37](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L37))
  - `send()` — — ([notifier.py:47](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L47))
  - `start()` — — ([notifier.py:71](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L71))
  - `_save_titles()` — — ([notifier.py:96](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L96))
  - `async_load_titles()` — — ([notifier.py:102](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L102))
  - `stop()` — — ([notifier.py:126](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L126))
  - `_arm()` — — ([notifier.py:131](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L131))
  - `_cancel()` — — ([notifier.py:135](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L135))
  - `_on_fault()` — — ([notifier.py:141](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L141))
  - `_on_avail()` — — ([notifier.py:161](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L161))
  - `_on_alert()` — — ([notifier.py:174](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L174))
  - `_on_water()` — — ([notifier.py:189](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L189))
  - `_on_salt_filled()` — — ([notifier.py:206](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L206))
  - `_on_soft()` — — ([notifier.py:215](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L215))
  - `check_load()` — Вызывается датчиком загрузки котла при каждом пересчёте. ([notifier.py:226](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L226))

## `custom_components/boilernaya/number.py`

> Числа: порог загрузки котла для уведомления.

- **class `OptionNumber`** — — ([number.py:15](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/number.py#L15))
  - `native_value()` — — ([number.py:27](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/number.py#L27))
  - `async_set_native_value()` — — ([number.py:31](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/number.py#L31))
- **`async_setup_entry()`** — — ([number.py:35](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/number.py#L35))

## `custom_components/boilernaya/panel.py`

> Свои панели «Бойлерной» на боковой панели HA (без Lovelace): «Отопление» и «Вода».  JS лежит в папке компонента (www/), отдаётся по /boilernaya_ui/ без кеша, поэтому новая версия панели приходит вместе с обновлением компонента без перезапуска браузера. Настройки вида (тема, фон) хранятся в .storage/boilernaya_ui и общие для всех устройств.

- константа `_LOGGER` ([panel.py:24](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/panel.py#L24))
- константа `URL_BASE` ([panel.py:25](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/panel.py#L25))
- константа `WWW` ([panel.py:26](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/panel.py#L26))
- константа `PANEL_JS` ([panel.py:27](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/panel.py#L27))
- константа `PANELS` ([panel.py:28](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/panel.py#L28))
- константа `_KEY` ([panel.py:30](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/panel.py#L30))
- константа `UI_DEFAULTS` ([panel.py:32](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/panel.py#L32))
- константа `_UI_KEY_RE` ([panel.py:34](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/panel.py#L34))
- константа `THEMES` ([panel.py:35](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/panel.py#L35))
- **`_js_version()`** — — ([panel.py:38](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/panel.py#L38))
- **`_store()`** — — ([panel.py:46](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/panel.py#L46))
- **`load_ui()`** — — ([panel.py:53](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/panel.py#L53))
- **`async_setup_panels()`** — Зарегистрировать статику и панели (вызывается при настройке записи). ([panel.py:58](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/panel.py#L58))
- **`async_remove_panels()`** — — ([panel.py:89](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/panel.py#L89))
- **`_own_map()`** — — ([panel.py:96](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/panel.py#L96))
- **`ws_ui()`** — Всё, что нужно панели: сущности по ключам ESP, зоны, настройки вида. ([panel.py:105](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/panel.py#L105))
- **`ws_ui_set()`** — Тема, фон, своя картинка фона (data:image/...;base64 - сохраняется в папку www). ([panel.py:128](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/panel.py#L128))
- **`async_register_ws()`** — — ([panel.py:180](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/panel.py#L180))

## `custom_components/boilernaya/sensor.py`

> Датчики интеграции: загрузка котла, энергия и расходы (котёл, дом), вода и регенерации.

- константа `E` ([sensor.py:15](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/sensor.py#L15))
- константа `KWH` ([sensor.py:16](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/sensor.py#L16))
- **class `ValueSensor`** — Датчик, значение которого считает одна из подсистем интеграции. ([sensor.py:19](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/sensor.py#L19))
  - `async_added_to_hass()` — — ([sensor.py:49](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/sensor.py#L49))
  - `async_will_remove_from_hass()` — — ([sensor.py:62](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/sensor.py#L62))
  - `_changed()` — — ([sensor.py:68](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/sensor.py#L68))
  - `native_value()` — — ([sensor.py:72](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/sensor.py#L72))
  - `native_unit_of_measurement()` — — ([sensor.py:76](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/sensor.py#L76))
  - `extra_state_attributes()` — — ([sensor.py:82](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/sensor.py#L82))
- **`_rub()`** — — ([sensor.py:86](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/sensor.py#L86))
- **`_heating_sensors()`** — — ([sensor.py:90](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/sensor.py#L90))
- **`_water_sensors()`** — — ([sensor.py:219](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/sensor.py#L219))
- **`async_setup_entry()`** — — ([sensor.py:252](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/sensor.py#L252))

## `custom_components/boilernaya/services_core.py`

> Подсистемы: загрузка котла, счётчик энергии, прогноз для RP.

- константа `_LOGGER` ([services_core.py:47](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L47))
- **class `LoadTracker`** — Сколько времени за 24 ч котёл грел дом (запрос тепла без нагрева бойлера). ([services_core.py:50](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L50))
  - `value()` — — ([services_core.py:62](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L62))
  - `_current()` — — ([services_core.py:67](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L67))
  - `async_start()` — — ([services_core.py:74](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L74))
  - `_bootstrap_from_recorder()` — Первый запуск: восстановить последние 24 ч из истории HA. ([services_core.py:88](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L88))
  - `_on_change()` — — ([services_core.py:120](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L120))
  - `_tick()` — — ([services_core.py:126](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L126))
  - `_notify()` — — ([services_core.py:134](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L134))
  - `async_stop()` — — ([services_core.py:138](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L138))
- **`_kwh()`** — Показание счётчика в кВт·ч (Wh переводим). ([services_core.py:142](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L142))
- **`_kw()`** — Мощность в кВт (W переводим). ([services_core.py:151](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L151))
- **`_listify()`** — — ([services_core.py:160](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L160))
- **class `EnergyCounter`** — Энергия котла: отопление/ГВС. Косвенно с RP или по счётчикам из HA (фазы суммируются). ([services_core.py:166](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L166))
  - `source()` — — ([services_core.py:179](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L179))
  - `meters()` — — ([services_core.py:186](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L186))
  - `_val()` — Показание счётчика -> кВт·ч тепла (газ: м³ × теплота сгорания × КПД). ([services_core.py:192](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L192))
  - `stat_scale()` — — ([services_core.py:199](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L199))
  - `values()` — — ([services_core.py:202](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L202))
  - `stat_ids()` — Сущности, по статистике которых можно восстановить расход за сутки/месяц. ([services_core.py:207](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L207))
  - `async_start()` — — ([services_core.py:213](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L213))
  - `_tariff()` — Цена 1 кВт·ч тепла котла: электричество - тариф, газ - ₽/м³ / (кВт·ч из 1 м³). ([services_core.py:235](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L235))
  - `elec_tariff()` — — ([services_core.py:242](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L242))
  - `_on_change()` — — ([services_core.py:250](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L250))
  - `_save()` — — ([services_core.py:266](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L266))
  - `async_stop()` — — ([services_core.py:269](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L269))
- **class `HouseMeter`** — Счётчик на вводе в дом (фазы суммируются) и мощность сейчас. ([services_core.py:273](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L273))
  - `meters()` — — ([services_core.py:285](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L285))
  - `configured()` — — ([services_core.py:289](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L289))
  - `total()` — — ([services_core.py:292](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L292))
  - `power()` — — ([services_core.py:295](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L295))
  - `stat_ids()` — — ([services_core.py:300](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L300))
  - `async_start()` — — ([services_core.py:303](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L303))
  - `_on_change()` — — ([services_core.py:316](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L316))
  - `_save()` — — ([services_core.py:326](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L326))
  - `async_stop()` — — ([services_core.py:329](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L329))
- **class `BoilerPower`** — Мощность котла по фазам и автоматическая ступень (3/6/9 кВт) для косвенного учёта. ([services_core.py:333](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L333))
  - `entities()` — — ([services_core.py:343](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L343))
  - `phases()` — — ([services_core.py:346](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L346))
  - `power()` — — ([services_core.py:349](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L349))
  - `async_start()` — — ([services_core.py:353](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L353))
  - `_on_change()` — — ([services_core.py:360](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L360))
  - `_tick()` — — ([services_core.py:364](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L364))
- **class `PeriodTracker`** — Расход за сутки и за месяц по растущему счётчику (энергия котла, дом, вода). ([services_core.py:382](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L382))
  - `_keys()` — — ([services_core.py:398](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L398))
  - `today()` — — ([services_core.py:402](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L402))
  - `month()` — — ([services_core.py:407](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L407))
  - `async_start()` — — ([services_core.py:412](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L412))
  - `_retry()` — — ([services_core.py:433](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L433))
  - `_on_change()` — — ([services_core.py:444](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L444))
  - `_change_since()` — — ([services_core.py:448](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L448))
  - `_bootstrap()` — — ([services_core.py:465](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L465))
  - `_save()` — — ([services_core.py:481](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L481))
  - `async_stop()` — — ([services_core.py:485](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L485))
- **class `RegenCounter`** — Сколько регенераций было за 30 дней (по включениям датчика «идёт регенерация»). ([services_core.py:489](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L489))
  - `value()` — — ([services_core.py:500](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L500))
  - `async_start()` — — ([services_core.py:503](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L503))
  - `_bootstrap()` — — ([services_core.py:515](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L515))
  - `_on_change()` — — ([services_core.py:537](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L537))
  - `_save()` — — ([services_core.py:545](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L545))
  - `async_stop()` — — ([services_core.py:548](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L548))
- **`async_import_cost_history()`** — Один раз: восстановить историю «Расходы: отопление/ГВС» по статистике счётчиков. ([services_core.py:552](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L552))

## `custom_components/boilernaya/settings_base.py`

> Общая основа для настроек-сущностей (переключатели, числа, время на панелях).

- **class `OptionEntity`** — Сущность, отображающая одну опцию интеграции. ([settings_base.py:11](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/settings_base.py#L11))
  - `opt_value()` — — ([settings_base.py:29](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/settings_base.py#L29))
  - `async_added_to_hass()` — — ([settings_base.py:32](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/settings_base.py#L32))
  - `_refresh()` — — ([settings_base.py:36](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/settings_base.py#L36))

## `custom_components/boilernaya/switch.py`

> Переключатели: какие уведомления слать, озвучка, прогноз, блокировка настроек на панелях.

- **class `OptionSwitch`** — — ([switch.py:21](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/switch.py#L21))
  - `is_on()` — — ([switch.py:23](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/switch.py#L23))
  - `async_turn_on()` — — ([switch.py:26](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/switch.py#L26))
  - `async_turn_off()` — — ([switch.py:29](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/switch.py#L29))
- **class `LockSwitch`** — Блокировка ползунков на панелях; снимается на время и включается снова сама. ([switch.py:33](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/switch.py#L33))
  - `async_added_to_hass()` — — ([switch.py:48](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/switch.py#L48))
  - `_cancel()` — — ([switch.py:55](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/switch.py#L55))
  - `_arm()` — — ([switch.py:60](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/switch.py#L60))
  - `is_on()` — — ([switch.py:71](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/switch.py#L71))
  - `async_turn_on()` — — ([switch.py:74](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/switch.py#L74))
  - `async_turn_off()` — — ([switch.py:79](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/switch.py#L79))
- **`async_setup_entry()`** — — ([switch.py:85](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/switch.py#L85))

## `custom_components/boilernaya/time.py`

> Время: окно, в которое Алиса озвучивает уведомления.

- **class `OptionTime`** — — ([time.py:16](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/time.py#L16))
  - `native_value()` — — ([time.py:18](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/time.py#L18))
  - `async_set_value()` — — ([time.py:26](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/time.py#L26))
- **`async_setup_entry()`** — — ([time.py:30](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/time.py#L30))

## `custom_components/boilernaya/update.py`

> Обновление прошивки RP2040 по воздуху: штатная сущность «Обновление» в HA.  Файл берётся из папки ota/ репозитория (manifest.txt: '<размер> <md5> <версия>'), кладётся в /config/www/rp2040, после чего ESP по кнопке скачивает его из HA и передаёт RP. RP проверяет MD5 и перезагружается; при ошибке остаётся старая прошивка.

- константа `_LOGGER` ([update.py:27](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L27))
- **`code_to_version()`** — — ([update.py:30](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L30))
- **class `RpFirmwareUpdate`** — — ([update.py:35](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L35))
  - `_done()` — — ([update.py:54](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L54))
  - `_base()` — — ([update.py:59](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L59))
  - `_nc()` — Обход кеша GitHub (raw-файлы ветки кешируются ~5 минут). ([update.py:70](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L70))
  - `async_added_to_hass()` — — ([update.py:75](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L75))
  - `_active()` — — ([update.py:84](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L84))
  - `_watchdog()` — Обновление не может «висеть» вечно: ESP перезагрузился посреди обновления, RP не ответил и т.п. ([update.py:88](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L88))
  - `_ch()` — — ([update.py:99](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L99))
  - `_check()` — — ([update.py:122](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L122))
  - `async_update()` — «Проверить обновления»: перечитать manifest.txt (service homeassistant.update_entity). ([update.py:134](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L134))
  - `installed_version()` — — ([update.py:139](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L139))
  - `latest_version()` — — ([update.py:146](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L146))
  - `in_progress()` — — ([update.py:150](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L150))
  - `update_percentage()` — — ([update.py:156](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L156))
  - `release_url()` — — ([update.py:162](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L162))
  - `async_install()` — — ([update.py:165](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L165))
- константа `MODULE_TYPES` ([update.py:207](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L207))
- **`parse_modules()`** — «адрес:тип:версия:флаги;…» от ESP (MOD RP: модули) -> список модулей. ([update.py:215](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L215))
- **class `ModuleFirmwareUpdate`** — Прошивка модуля на шине RS-485 (модульная система): ESP -> модуль логики -> модуль. ([update.py:227](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L227))
  - `_base()` — — ([update.py:241](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L241))
  - `_modules()` — — ([update.py:244](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L244))
  - `_module()` — Модуль с самой старой прошивкой (для нескольких термостатов) - по нему версия и статус. ([update.py:253](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L253))
  - `async_added_to_hass()` — — ([update.py:264](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L264))
  - `available()` — — ([update.py:270](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L270))
  - `installed_version()` — — ([update.py:274](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L274))
  - `release_summary()` — — ([update.py:283](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L283))
  - `_status()` — — ([update.py:292](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L292))
  - `_watchdog()` — Ход обновления модулей ведёт сам async_install (с ограничением в час на модуль). ([update.py:300](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L300))
  - `_ch()` — — ([update.py:304](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L304))
  - `in_progress()` — — ([update.py:308](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L308))
  - `async_install()` — — ([update.py:312](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L312))
  - `_install_one()` — — ([update.py:347](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L347))
- **`async_setup_entry()`** — — ([update.py:385](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L385))

## `custom_components/boilernaya/weather.py`

> Погода для контроллера отопления.  Раз в 5 минут собирает погодные данные и передаёт их в ESP32 котельной (а он — в RP2040):   * «HA 1: улица по погоде» — запасная уличная температура (если датчик на RP пропал);   * «HA 2/3: солнце сейчас / через час» — индекс солнца 0..100 %;   * «Прогноз dT улицы», «Ветер 1/2» — для упреждающего нагрева (раз в weather_interval минут     и только если включена «Передача прогноза в контроллер»).  Откуда брать каждое значение, выбирается в приложении на вкладке «Погода» (опции ниже). Все значения также публикуются собственными датчиками «Погода: …» (sensor.py).

- константа `_LOGGER` ([weather.py:46](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/weather.py#L46))
- константа `SOLAR_SOURCES` ([weather.py:48](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/weather.py#L48))
- **class `WeatherFeeder`** — Собирает погоду и передаёт её в контроллер. Ключевые значения — в self.v. ([weather.py:52](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/weather.py#L52))
  - `last()` — — ([weather.py:65](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/weather.py#L65))
  - `async_start()` — — ([weather.py:69](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/weather.py#L69))
  - `_num()` — — ([weather.py:80](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/weather.py#L80))
  - `_forecast()` — — ([weather.py:83](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/weather.py#L83))
  - `_wind_now()` — — ([weather.py:97](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/weather.py#L97))
  - `_solar()` — — ([weather.py:105](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/weather.py#L105))
  - `run()` — — ([weather.py:126](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/weather.py#L126))

## `custom_components/boilernaya/zones.py`

> Неактивные зоны: выключить зону на контроллере и спрятать её сущности.

- константа `_LOGGER` ([zones.py:12](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/zones.py#L12))
- **`async_apply_zones()`** — Привести контроллер и реестр сущностей к списку неактивных зон из настроек. ([zones.py:15](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/zones.py#L15))
