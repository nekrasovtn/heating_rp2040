# Компонент Home Assistant (custom_components/boilernaya) — справочник по коду

_Сгенерировано `tools/gen_docs.py`. Ссылки ведут на строки в GitHub._

## `custom_components/boilernaya/__init__.py`

> Бойлерная: отопление (RP2040 + ESP32) и водоочистка (Runxin + ESP32) в одной интеграции.  Вся логика регулирования живёт в контроллерах: RP2040 греет дом и без HA, «мозг» водоочистки на ESP считает соль/картриджи/регенерации сам. Интеграция - это настройка, уведомления, учёт энергии, прогноз для упреждения, Алиса и обновление прошивки RP. Если HA пропадёт, отопление и вода продолжат работать.

- константа `_LOGGER` ([__init__.py:35](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/__init__.py#L35))
- константа `_VIEW_KEY` ([__init__.py:36](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/__init__.py#L36))
- константа `CONFIG_SCHEMA` ([__init__.py:37](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/__init__.py#L37))
- **`async_setup()`** — — ([__init__.py:40](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/__init__.py#L40))
- **`async_setup_entry()`** — — ([__init__.py:45](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/__init__.py#L45))
- **`_sum()`** — — ([__init__.py:111](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/__init__.py#L111))
- **`_updated()`** — Опции изменились: мелочи (переключатели на панелях) применяем сразу, остальное - перезапуск. ([__init__.py:116](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/__init__.py#L116))
- **`async_unload_entry()`** — — ([__init__.py:129](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/__init__.py#L129))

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
- **`_entry()`** — — ([api.py:32](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/api.py#L32))
- **`_candidates()`** — — ([api.py:37](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/api.py#L37))
- **`ws_info()`** — — ([api.py:57](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/api.py#L57))
- **`ws_configure()`** — — ([api.py:111](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/api.py#L111))
- **`ws_alice_preview()`** — Что ответит Алиса сейчас - со своим шаблоном и стандартно. ([api.py:135](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/api.py#L135))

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
- константа `CONF_ENERGY_SOURCE` ([const.py:26](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L26))
- константа `CONF_ENERGY_ENTITY` ([const.py:27](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L27))
- константа `CONF_TARIFF` ([const.py:28](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L28))
- константа `CONF_ALICE_SKILL` ([const.py:29](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L29))
- константа `CONF_ALICE_SECRET` ([const.py:30](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L30))
- константа `CONF_FW_URL` ([const.py:31](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L31))
- константа `CONF_ALICE_VOICE` ([const.py:32](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L32))
- константа `CONF_INACTIVE_ZONES` ([const.py:33](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L33))
- константа `CONF_BOILER_METERS` ([const.py:34](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L34))
- константа `CONF_BOILER_POWER` ([const.py:35](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L35))
- константа `CONF_AUTO_STAGE` ([const.py:36](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L36))
- константа `CONF_HOUSE_METERS` ([const.py:37](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L37))
- константа `CONF_HOUSE_POWER` ([const.py:38](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L38))
- константа `CONF_LOCK_MINUTES` ([const.py:39](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L39))
- константа `ENERGY_RP` ([const.py:41](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L41))
- константа `ENERGY_HA` ([const.py:42](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L42))
- константа `ENERGY_RS485` ([const.py:43](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L43))
- константа `DEFAULT_FW_URL` ([const.py:45](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L45))
- константа `DEFAULT_OPTIONS` ([const.py:46](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L46))
- константа `LIVE_OPTIONS` ([const.py:79](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L79))
- константа `H` ([const.py:85](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L85))
- константа `FAULTS` ([const.py:109](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L109))
- константа `ZONES` ([const.py:117](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L117))
- константа `W` ([const.py:126](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L126))
- константа `WS` ([const.py:146](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L146))
- **`zone_entity_keys()`** — Ключи '<домен>/<имя>' контроллера отопления, относящиеся к зоне n. ([const.py:152](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L152))
- константа `CONF_ZONE_NAMES` ([const.py:166](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L166))
- константа `CONF_TEXTS` ([const.py:167](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L167))
- константа `CONF_WATER_TEXTS` ([const.py:168](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L168))
- константа `CONF_ALICE_PHRASES` ([const.py:169](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L169))
- константа `CONF_ALICE_ANSWERS` ([const.py:170](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L170))
- константа `ALICE_VARS` ([const.py:285](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/const.py#L285))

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
- **`forecast_inputs()`** — (ожидаемое изменение улицы через 2–5 ч, ветер через 2–5 ч в м/с). ([logic.py:61](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L61))
- **class `EnergySplit`** — — ([logic.py:97](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L97))
  - `update()` — total - показание счётчика (кВт·ч, растёт). Приращение относим к текущему режиму. ([logic.py:102](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L102))
- **`in_window()`** — Попадает ли время в окно [start, end) (через полночь тоже). ([logic.py:122](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L122))
- **`match_intent()`** — Намерение по тексту. extra - свои фразы пользователя (проверяются первыми). ([logic.py:154](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L154))
- константа `MONTHS` ([logic.py:169](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L169))
- **`when_phrase()`** — — ([logic.py:173](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L173))
- **`_r()`** — — ([logic.py:181](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L181))
- **`plural()`** — — ([logic.py:188](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L188))
- **`answer()`** — Текст ответа по намерению. f - словарь фактов (значения уже числа/даты/строки). ([logic.py:197](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L197))
- **`_num_unit()`** — Число со словом в нужной форме: «3 промывки», «38 килограмм», «-4,8 градуса». ([logic.py:275](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L275))
- **`_deg()`** — — ([logic.py:285](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L285))
- **`_pct()`** — — ([logic.py:289](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L289))
- **`_rub()`** — — ([logic.py:293](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L293))
- **`_cartridge()`** — — ([logic.py:297](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L297))
- **`facts_vars()`** — Готовые кусочки фраз для ответов Алисы (с единицами и правильными окончаниями). ([logic.py:308](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L308))
- **`render()`** — Подставить значения. Сломать нельзя: неизвестное и одиночные скобки убираются. ([logic.py:353](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L353))
- **`custom_answer()`** — Ответ: свой текст пользователя или стандартный (оба - шаблоны с подстановками). ([logic.py:360](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L360))
- **`parse_water_alert()`** — Сообщение платы водоочистки -> (вид события, значения для текста). ([logic.py:371](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L371))
- **`parse_esp_datetime()`** — Разбор даты из текстового сенсора ESP ('2026-11-28 05:40' / ISO). ([logic.py:407](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L407))
- **class `MultiAccumulator`** — Сумма приращений нескольких счётчиков (например, три фазы котла). ([logic.py:428](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L428))
  - `update()` — — ([logic.py:444](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L444))
  - `dump()` — — ([logic.py:462](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L462))
  - `load()` — — ([logic.py:465](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L465))
- **class `PeriodBase`** — Расход за сутки и месяц по растущему счётчику, с защитой от сбросов. ([logic.py:474](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L474))
  - `roll()` — — ([logic.py:485](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L485))
  - `today()` — — ([logic.py:508](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L508))
  - `month()` — — ([logic.py:511](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L511))
  - `seed()` — Начальные значения по истории HA (сколько уже набежало с начала суток/месяца). ([logic.py:514](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L514))
- **class `StageDetector`** — Ступень котла (3/6/9 кВт) по мощности фаз: сколько фаз реально греют. ([logic.py:524](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L524))
  - `sample()` — Возвращает новую ступень в кВт, когда её нужно выставить, иначе None. ([logic.py:539](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L539))
- **`count_recent()`** — — ([logic.py:557](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/logic.py#L557))

## `custom_components/boilernaya/notifier.py`

> Уведомления: неисправности, тревоги, водоочистка, загрузка котла. Заменяет автоматизации.

- константа `_LOGGER` ([notifier.py:29](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L29))
- константа `FAULT_DELAY` ([notifier.py:31](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L31))
- константа `LINK_DELAY` ([notifier.py:32](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L32))
- константа `OFFLINE_DELAY` ([notifier.py:33](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L33))
- константа `LOAD_REPEAT` ([notifier.py:34](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L34))
- **class `Notifier`** — — ([notifier.py:37](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L37))
  - `send()` — — ([notifier.py:46](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L46))
  - `start()` — — ([notifier.py:70](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L70))
  - `_save_titles()` — — ([notifier.py:88](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L88))
  - `async_load_titles()` — — ([notifier.py:94](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L94))
  - `stop()` — — ([notifier.py:118](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L118))
  - `_arm()` — — ([notifier.py:123](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L123))
  - `_cancel()` — — ([notifier.py:127](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L127))
  - `_on_fault()` — — ([notifier.py:133](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L133))
  - `_on_avail()` — — ([notifier.py:153](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L153))
  - `_on_alert()` — — ([notifier.py:166](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L166))
  - `_on_water()` — — ([notifier.py:181](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L181))
  - `check_load()` — Вызывается датчиком загрузки котла при каждом пересчёте. ([notifier.py:197](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/notifier.py#L197))

## `custom_components/boilernaya/number.py`

> Числа: порог загрузки котла для уведомления.

- **class `OptionNumber`** — — ([number.py:15](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/number.py#L15))
  - `native_value()` — — ([number.py:27](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/number.py#L27))
  - `async_set_native_value()` — — ([number.py:31](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/number.py#L31))
- **`async_setup_entry()`** — — ([number.py:35](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/number.py#L35))

## `custom_components/boilernaya/sensor.py`

> Датчики интеграции: загрузка котла, энергия и расходы (котёл, дом), вода и регенерации.

- константа `E` ([sensor.py:14](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/sensor.py#L14))
- константа `KWH` ([sensor.py:15](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/sensor.py#L15))
- **class `ValueSensor`** — Датчик, значение которого считает одна из подсистем интеграции. ([sensor.py:18](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/sensor.py#L18))
  - `async_added_to_hass()` — — ([sensor.py:47](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/sensor.py#L47))
  - `async_will_remove_from_hass()` — — ([sensor.py:51](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/sensor.py#L51))
  - `_changed()` — — ([sensor.py:57](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/sensor.py#L57))
  - `native_value()` — — ([sensor.py:61](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/sensor.py#L61))
  - `native_unit_of_measurement()` — — ([sensor.py:65](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/sensor.py#L65))
  - `extra_state_attributes()` — — ([sensor.py:71](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/sensor.py#L71))
- **`_rub()`** — — ([sensor.py:75](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/sensor.py#L75))
- **`_heating_sensors()`** — — ([sensor.py:79](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/sensor.py#L79))
- **`_water_sensors()`** — — ([sensor.py:157](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/sensor.py#L157))
- **`async_setup_entry()`** — — ([sensor.py:190](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/sensor.py#L190))

## `custom_components/boilernaya/services_core.py`

> Подсистемы: загрузка котла, счётчик энергии, прогноз для RP.

- константа `_LOGGER` ([services_core.py:43](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L43))
- **class `LoadTracker`** — Сколько времени за 24 ч котёл грел дом (запрос тепла без нагрева бойлера). ([services_core.py:46](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L46))
  - `value()` — — ([services_core.py:58](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L58))
  - `_current()` — — ([services_core.py:63](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L63))
  - `async_start()` — — ([services_core.py:70](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L70))
  - `_bootstrap_from_recorder()` — Первый запуск: восстановить последние 24 ч из истории HA. ([services_core.py:84](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L84))
  - `_on_change()` — — ([services_core.py:116](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L116))
  - `_tick()` — — ([services_core.py:122](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L122))
  - `_notify()` — — ([services_core.py:130](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L130))
  - `async_stop()` — — ([services_core.py:134](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L134))
- **`_kwh()`** — Показание счётчика в кВт·ч (Wh переводим). ([services_core.py:138](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L138))
- **`_kw()`** — Мощность в кВт (W переводим). ([services_core.py:147](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L147))
- **`_listify()`** — — ([services_core.py:156](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L156))
- **class `EnergyCounter`** — Энергия котла: отопление/ГВС. Косвенно с RP или по счётчикам из HA (фазы суммируются). ([services_core.py:162](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L162))
  - `source()` — — ([services_core.py:175](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L175))
  - `meters()` — — ([services_core.py:179](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L179))
  - `values()` — — ([services_core.py:183](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L183))
  - `stat_ids()` — Сущности, по статистике которых можно восстановить расход за сутки/месяц. ([services_core.py:188](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L188))
  - `async_start()` — — ([services_core.py:194](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L194))
  - `_tariff()` — — ([services_core.py:216](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L216))
  - `_on_change()` — — ([services_core.py:224](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L224))
  - `_save()` — — ([services_core.py:240](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L240))
  - `async_stop()` — — ([services_core.py:243](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L243))
- **class `HouseMeter`** — Счётчик на вводе в дом (фазы суммируются) и мощность сейчас. ([services_core.py:247](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L247))
  - `meters()` — — ([services_core.py:259](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L259))
  - `configured()` — — ([services_core.py:263](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L263))
  - `total()` — — ([services_core.py:266](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L266))
  - `power()` — — ([services_core.py:269](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L269))
  - `stat_ids()` — — ([services_core.py:274](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L274))
  - `async_start()` — — ([services_core.py:277](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L277))
  - `_on_change()` — — ([services_core.py:290](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L290))
  - `_save()` — — ([services_core.py:300](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L300))
  - `async_stop()` — — ([services_core.py:303](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L303))
- **class `BoilerPower`** — Мощность котла по фазам и автоматическая ступень (3/6/9 кВт) для косвенного учёта. ([services_core.py:307](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L307))
  - `entities()` — — ([services_core.py:317](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L317))
  - `phases()` — — ([services_core.py:320](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L320))
  - `power()` — — ([services_core.py:323](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L323))
  - `async_start()` — — ([services_core.py:327](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L327))
  - `_on_change()` — — ([services_core.py:334](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L334))
  - `_tick()` — — ([services_core.py:338](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L338))
- **class `ForecastFeeder`** — Раз в 30 минут передаёт на контроллер ожидаемое изменение улицы и ветер. ([services_core.py:356](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L356))
  - `async_start()` — — ([services_core.py:364](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L364))
  - `run()` — — ([services_core.py:368](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L368))
- **class `PeriodTracker`** — Расход за сутки и за месяц по растущему счётчику (энергия котла, дом, вода). ([services_core.py:393](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L393))
  - `_keys()` — — ([services_core.py:407](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L407))
  - `today()` — — ([services_core.py:411](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L411))
  - `month()` — — ([services_core.py:416](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L416))
  - `async_start()` — — ([services_core.py:421](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L421))
  - `_retry()` — — ([services_core.py:436](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L436))
  - `_on_change()` — — ([services_core.py:447](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L447))
  - `_change_since()` — — ([services_core.py:451](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L451))
  - `_bootstrap()` — — ([services_core.py:468](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L468))
  - `_save()` — — ([services_core.py:484](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L484))
  - `async_stop()` — — ([services_core.py:488](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L488))
- **class `RegenCounter`** — Сколько регенераций было за 30 дней (по включениям датчика «идёт регенерация»). ([services_core.py:492](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L492))
  - `value()` — — ([services_core.py:503](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L503))
  - `async_start()` — — ([services_core.py:506](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L506))
  - `_bootstrap()` — — ([services_core.py:518](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L518))
  - `_on_change()` — — ([services_core.py:540](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L540))
  - `_save()` — — ([services_core.py:548](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L548))
  - `async_stop()` — — ([services_core.py:551](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L551))
- **`async_import_cost_history()`** — Один раз: восстановить историю «Расходы: отопление/ГВС» по статистике счётчиков. ([services_core.py:555](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/services_core.py#L555))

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

- константа `_LOGGER` ([update.py:26](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L26))
- **`code_to_version()`** — — ([update.py:29](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L29))
- **class `RpFirmwareUpdate`** — — ([update.py:34](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L34))
  - `_base()` — — ([update.py:50](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L50))
  - `async_added_to_hass()` — — ([update.py:54](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L54))
  - `_ch()` — — ([update.py:62](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L62))
  - `_check()` — — ([update.py:77](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L77))
  - `async_update()` — «Проверить обновления»: перечитать manifest.txt (service homeassistant.update_entity). ([update.py:89](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L89))
  - `installed_version()` — — ([update.py:94](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L94))
  - `latest_version()` — — ([update.py:101](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L101))
  - `in_progress()` — — ([update.py:105](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L105))
  - `update_percentage()` — — ([update.py:111](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L111))
  - `release_url()` — — ([update.py:117](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L117))
  - `async_install()` — — ([update.py:120](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L120))
- **`async_setup_entry()`** — — ([update.py:154](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/update.py#L154))

## `custom_components/boilernaya/zones.py`

> Неактивные зоны: выключить зону на контроллере и спрятать её сущности.

- константа `_LOGGER` ([zones.py:12](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/zones.py#L12))
- **`async_apply_zones()`** — Привести контроллер и реестр сущностей к списку неактивных зон из настроек. ([zones.py:15](https://github.com/nekrasovtn/heating_rp2040/blob/main/custom_components/boilernaya/zones.py#L15))
