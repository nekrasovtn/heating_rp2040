# 7. Приложение «Бойлерная» (боковая панель HA)

Папка [`boilernaya/`](../boilernaya). Это Supervisor add-on: контейнер с Python-сервером
(aiohttp), страница открывается через ingress в боковой панели. Функции со ссылками на строки —
[reference/app.md](reference/app.md).

## Файлы

| Файл | Что делает |
|---|---|
| `config.yaml` | описание приложения для HA: версия, ingress-порт 8099, иконка в панели, права (`homeassistant_api`, `hassio_api`, роль `manager`, доступ к `/homeassistant`) |
| `Dockerfile` | образ: базовый образ HA + python3 + aiohttp |
| `app/server.py` | сервер: связь с HA (websocket и REST через Supervisor), установка компонента, настройки, панели, обновления, прошивка ESP |
| `app/generator.py` | собирает панели (дашборды) из шаблонов под конкретный дом |
| `app/templates/*.json.gz` | шаблоны панелей «Отопление» и «Водоочистка» с метками `⟦H:…⟧`, `⟦W:…⟧` |
| `app/static/index.html` | весь интерфейс (одна страница, без сборки): вкладки, мастер, редактор текстов |
| `app/www/boilernaya-cards.js` | карточки панели `custom:boilernaya-oxidizer-card` / `custom:boilernaya-softener-card` (добавляются без кода, сущности берут из `cards.json`, который приложение обновляет в `sync_cards_entities`; стили ring/tile/thermostat). При старте приложение копирует её в `/config/www/boilernaya/` и регистрирует как ресурс панелей; стиль для всех карточек — `/config/www/boilernaya/cards.json`, меняется на вкладке «Панели» |
| `app/integration/` | копия компонента, которую приложение ставит в `/config/custom_components` |

## server.py по разделам
* **Связь с HA:** класс `HA` — websocket `ws://supervisor/core/websocket` (с повтором при обрыве),
  REST `http://supervisor/core/api`, API Supervisor `http://supervisor`. Токен — `SUPERVISOR_TOKEN`.
* **`collect()`** — одна картина всего: запись компонента, опции, устройства ESPHome, найденные
  сущности, обновления, версии ESP (`esp`), план панелей. Отдаётся интерфейсу через `GET /api/state`.
* **Компонент:** `/api/install` копирует `app/integration` в `custom_components`, `/api/restart` перезапускает HA.
* **Настройки:** `/api/settings` → `boilernaya/configure`; `/api/set` меняет сущность своего устройства
  (number/select/switch/time/text/button) — чужие сущности менять нельзя.
* **Панели:** `dashboards_plan()` сравнивает хэш нового шаблона с применённым и с текущей панелью;
  `apply_dashboards()` сначала делает резервную копию (`/data/backups/<панель>/<время>.json`, хранятся 10),
  `decline_dashboard()` — «не сейчас», `restore_dashboard()` — вернуть копию.
* **Обновления:** `/api/check_updates` (обновить списки в магазине и версии ESP), `/api/app` (автообновление).
* **ESP (раздел «ESPHome»):** `esp_versions()` — `versions.json` с GitHub; `esp_prepare()` — скачать пакет,
  сделать копию старых файлов, перенести ключ API/имя из старого файла устройства, дописать секреты
  (новые ключи генерируются), записать файл устройства; `esp_adopt()` — добавить новую плату в HA;
  `esphome_addon()` — найти приложение ESPHome Device Builder и его ingress-адрес.

## generator.py
`build_all()` берёт шаблон, подставляет реальные сущности вместо меток, затем:
`prune` — убрать карточки без сущностей и неактивных зон; `normalize_heating` — плитки зон
с видимостью; `hide_empty_graphs` — графики скрыты, пока датчик недоступен; `split_settings` —
настройки уходят из панелей в приложение; `rename_zones` — имена зон из настроек.

## index.html
* **Обзор** (`overview`): погода, дом, бойлер, котёл, расходы и проблемы; карточки комнат; котельная; водоочистка (соль, BB20); контроллеры.
* **Настройки** (`ctlGroupCard`/`ctl2`): выбор из списка — карточки с пояснениями (`OPT_HINT`), числа — кнопки −/+, подсказки к настройкам — `ITEM_HINT`/`GROUP_HINT`.
  «Адреса и выводы RP2040» (`hwCard`) и «плата и выводы ESP» (`espPinsCard` → `POST /api/esp/pins`, затем перепрошивка).
* **Прошивка ESP**, три способа: USB к компьютеру с HA (`compile` + `upload` в ESPHome), USB к этому компьютеру
  (сборка в ESPHome, скачивание через `firmware/download_token`, запись через Web Serial и esptool-js), скачать файл (`.bin`) для web.esphome.io.
* `refresh()` грузит `api/state`, `render()` рисует текущую вкладку; `draft` — несохранённые правки.
* **Мастер** (`STEPS`): Устройства → Прошивка (только если выбрано «прошить новую плату») → Зоны → Уведомления →
  Энергия → Погода → Алиса → Панели. На шаге «Прошивка» выбирается плата (список — из `versions.json`), кнопка «ⓘ» показывает схему подключения (`wiringSVG`). Шаги отопления пропускаются, если отопления нет (`skipStep`).
* **Редактор текстов** (`chipEditor`): поле contenteditable, значения — плашки `.var`, кнопки «+ …» вставляют их;
  ввод `{`/`}` и Enter заблокирован; рядом живой пример «как придёт на телефон». Под каждым текстом
  «↺ Сбросить к заводскому».
* **Алиса**: фразы-теги (заводская фраза всегда есть), ответ с плашками, пример ответа считается на сервере по текущим данным.
* **Обновления**: RP2040, ESP (`espRows`), компонент, приложение. **Прошивка ESP** (`flashEsp`): `api/esp/prepare` →
  websocket ESPHome Device Builder: `…/compile` (`{type:"spawn", configuration}`), затем `…/upload` (`{…, port}`) с живым журналом (команда `run` через ingress молчит) →
  для новой платы `api/esp/adopt`. Порт `OTA` — по воздуху, иначе USB-порт из `…/serial-ports`.
