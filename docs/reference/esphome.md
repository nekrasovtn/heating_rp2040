# Прошивки ESP (ESPHome): котельная и водоочистка — справочник по коду

_Сгенерировано `tools/gen_docs.py`. Ссылки ведут на строки в GitHub._

## `esphome/boilernaya/heating.yaml`

### Разделы файла

- `substitutions` — Бойлерная: контроллер отопления (ESP32-S3 + RP2040 по Modbus RTU) Пакет подключается из файла устройства, который создаёт приложение «Бойлерная»: substitutions: {device_name: termo2, friendly_name: Termo2} packages: {boilernaya: !include boilernaya/heating.yaml} Секреты (secrets.yaml): wifi_ssid, wifi_password, boilernaya_heating_api_key, boilernaya_ap_password. Подробно: docs/04-esp-heating.md в репозитории. ([heating.yaml:9](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L9))
- `esphome` — — ([heating.yaml:21](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L21))
- `logger` — — ([heating.yaml:34](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L34))
- `api` — — ([heating.yaml:39](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L39))
- `ota` — — ([heating.yaml:43](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L43))
- `wifi` — — ([heating.yaml:46](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L46))
- `debug` — — ([heating.yaml:54](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L54))
- `uart` — — ([heating.yaml:57](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L57))
- `modbus` — — ([heating.yaml:63](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L63))
- `http_request` — Реальное время от Home Assistant - нужно RP2040 для расписания рециркуляции (без этого расписание работать не может). v3.9: скачивание прошивки RP2040 из HA (/config/www/rp2040) для обновления по воздуху ([heating.yaml:71](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L71))
- `time` — — ([heating.yaml:76](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L76))
- `globals` — ГЛОБАЛЫ ВАЖНО (архитектура): этот ESP32-S3 ничего не "хранит" в смысле настроек. Все g_zoneX_air/floor/... , g_boiler_temp и т.п. - это чистая ТЕЛЕМЕТРИЯ, которая каждый раз приходит заново от RP2040 и не должна переживать перезагрузку осмысленно (NAN/0 по умолчанию - это нормально). Блок g_echo_* - это "эхо" реальных настроек, которые сейчас применены на RP2040 (и хранятся там в EEPROM). ESP подтягивает их к себе ОДИН РАЗ после (пере)подключения (см. interval "синхронизация настроек" ниже) и дальше живёт локальными сущностями (number/select/switch/climate), которые редактирует пользователь - RP2040 читает их через REG_SET_*. ([heating.yaml:94](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L94))
- `modbus_server` — — ([heating.yaml:562](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L562))
- `sensor` — — ([heating.yaml:2157](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2157))
- `climate` — — ([heating.yaml:2951](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2951))
- `select` — — ([heating.yaml:3128](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3128))
- `number` — — ([heating.yaml:3227](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3227))
- `datetime` — НОВОЕ (п.2/п.4): расписание рециркуляции - обычные datetime-сущности, без restore_value - см. пояснение в шапке файла: настройки хранятся только на RP2040, ESP их лишь подтягивает при синхронизации. ([heating.yaml:3441](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3441))
- `switch` — — ([heating.yaml:3461](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3461))
- `button` — НОВОЕ: сброс накопленной энергии. Момент нажатия просто увеличивает локальный счётчик g_energy_reset_counter - RP2040 сам различает "реальное нажатие" (счётчик вырос) и "ESP перезагрузился" (счётчик обнулился) - см. EnergyMeter::handleResetRequest в energy_meter.cpp. ([heating.yaml:3505](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3505))
- `binary_sensor` — — ([heating.yaml:3600](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3600))
- `interval` — НОВОЕ: "блокировка" выбора режима зоны, если физически доступен только один из двух датчиков (воздух ИЛИ пол). ([heating.yaml:3777](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3777))
- `text_sensor` — НОВОЕ: наглядный индикатор фактически применённого режима по зоне ([heating.yaml:3965](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3965))
- `text` — v3.9: откуда ESP берёт файлы прошивки RP2040 (HA, папка /config/www/rp2040) ([heating.yaml:4399](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4399))
- `captive_portal` — — ([heating.yaml:4410](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4410))

### Регистры Modbus (ESP — сервер, RP2040 — мастер)

| Адрес | Назначение | Доступ RP | Строка |
|---|---|---|---|
| `0x0000` | ---- Уставки зон (читает RP2040) ---- | только чтение | [heating.yaml:567](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L567) |
| `0x0001` | — | только чтение | [heating.yaml:574](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L574) |
| `0x0002` | — | только чтение | [heating.yaml:581](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L581) |
| `0x0003` | — | только чтение | [heating.yaml:588](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L588) |
| `0x0004` | — | только чтение | [heating.yaml:595](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L595) |
| `0x0005` | — | только чтение | [heating.yaml:602](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L602) |
| `0x0006` | — | только чтение | [heating.yaml:609](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L609) |
| `0x0007` | Уставка бойлера / гистерезис (ОТКАЧЕНО обратно на одиночную уставку + отдельный number - двухточечный target_temperature_low/high не подошёл: HA показывает диапазонный слайдер ТОЛЬКО в режиме heat_cool, а наш термостат чисто HEAT - в итоге ни диапазона, ни обычной уставки не было видно вообще, плюс вылезал лишний пункт "охлаждение" в селекторе режима. См. number: "Бойлер: гистерезис" ниже. | только чтение | [heating.yaml:622](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L622) |
| `0x0008` | — | только чтение | [heating.yaml:629](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L629) |
| `0x0009` | Режим рециркуляции | только чтение | [heating.yaml:633](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L633) |
| `0x000A` | Импульсы рециркуляции | только чтение | [heating.yaml:637](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L637) |
| `0x000B` | — | только чтение | [heating.yaml:640](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L640) |
| `0x000C` | Расписание рециркуляции (часы*60 + минуты) | только чтение | [heating.yaml:644](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L644) |
| `0x000D` | — | только чтение | [heating.yaml:648](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L648) |
| `0x000E` | Включение отопления | только чтение | [heating.yaml:653](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L653) |
| `0x000F` | Сценарий | только чтение | [heating.yaml:657](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L657) |
| `0x0010` | Диагностика | только чтение | [heating.yaml:661](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L661) |
| `0x0011` | Режим бойлера (из preset) | только чтение | [heating.yaml:665](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L665) |
| `0x0012` | Режим регулирования по зонам (0=Воздух,1=Пол,2=Комбинированный) | только чтение | [heating.yaml:676](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L676) |
| `0x0013` | — | только чтение | [heating.yaml:687](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L687) |
| `0x0014` | — | только чтение | [heating.yaml:698](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L698) |
| `0x0015` | — | только чтение | [heating.yaml:709](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L709) |
| `0x0016` | — | только чтение | [heating.yaml:720](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L720) |
| `0x0017` | — | только чтение | [heating.yaml:731](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L731) |
| `0x0018` | — | только чтение | [heating.yaml:742](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L742) |
| `0x0019` | Текущее время от HA, минуты от полуночи (0..1439); 0xFFFF - нет времени | только чтение | [heating.yaml:754](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L754) |
| `0x001A` | ==== НОВОЕ: флаг синхронизации + ПИД зон ==== 0/1 - "я (ESP) подтянул к себе реальные настройки с RP2040, блоку REG_SET_* выше можно доверять". См. пояснение в шапке globals и в interval "синхронизация настроек" ниже. | только чтение | [heating.yaml:765](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L765) |
| `0x001B` | — | только чтение | [heating.yaml:768](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L768) |
| `0x001C` | — | только чтение | [heating.yaml:771](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L771) |
| `0x001D` | — | только чтение | [heating.yaml:774](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L774) |
| `0x001E` | — | только чтение | [heating.yaml:777](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L777) |
| `0x001F` | ==== НОВОЕ: косвенный счётчик энергии - что читает RP2040 ==== | только чтение | [heating.yaml:782](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L782) |
| `0x0020` | — | только чтение | [heating.yaml:785](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L785) |
| `0x0021` | — | только чтение | [heating.yaml:788](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L788) |
| `0x0022` | ==== НОВОЕ: команда назначения датчика - что читает RP2040 ==== | только чтение | [heating.yaml:793](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L793) |
| `0x0023` | — | только чтение | [heating.yaml:796](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L796) |
| `0x0024` | — | только чтение | [heating.yaml:799](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L799) |
| `0x0025` | — | только чтение | [heating.yaml:802](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L802) |
| `0x0026` | — | только чтение | [heating.yaml:805](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L805) |
| `0x0027` | — | только чтение | [heating.yaml:808](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L808) |
| `0x0028` | — | только чтение | [heating.yaml:811](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L811) |
| `0x0040` | ==== v3.4: КЛИМАТ - что читает RP2040 (REG_CSET_*, 0x0040..0x0049) ==== | только чтение | [heating.yaml:817](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L817) |
| `0x0041` | — | только чтение | [heating.yaml:820](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L820) |
| `0x0042` | — | только чтение | [heating.yaml:823](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L823) |
| `0x0043` | — | только чтение | [heating.yaml:826](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L826) |
| `0x0044` | — | только чтение | [heating.yaml:829](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L829) |
| `0x0045` | — | только чтение | [heating.yaml:832](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L832) |
| `0x0046` | — | только чтение | [heating.yaml:835](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L835) |
| `0x0047` | — | только чтение | [heating.yaml:838](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L838) |
| `0x0048` | — | только чтение | [heating.yaml:841](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L841) |
| `0x0049` | — | только чтение | [heating.yaml:844](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L844) |
| `0x004A` | v3.5: ограничение ГВС (1/0). 0xFFFF, пока ESP не подтянул эхо с RP - RP такое значение игнорирует. | только чтение | [heating.yaml:848](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L848) |
| `0x004B` | v6.5: прогноз - изменение уличной T, °C*10 (знаковое). 0x7FFF = нет/устарел. | только чтение | [heating.yaml:852](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L852) |
| `0x0052` | v6.5: ветер из HA: 0x0052 сейчас, 0x0053 через 2-5 ч (м/с*10, 0x7FFF = нет/устарел), 0x0054 поправка, °C на м/с *100 | только чтение | [heating.yaml:856](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L856) |
| `0x0053` | — | только чтение | [heating.yaml:859](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L859) |
| `0x0054` | — | только чтение | [heating.yaml:862](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L862) |
| `0x0500` | ==== v3.9: обновление прошивки RP2040 по воздуху ==== Кусок файла (RP читает): 0x0500 session, 0x0501-02 смещение, 0x0503 длина, 0x0504.. данные (64 слова) | только чтение | [heating.yaml:867](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L867) |
| `0x0501` | — | только чтение | [heating.yaml:870](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L870) |
| `0x0502` | — | только чтение | [heating.yaml:873](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L873) |
| `0x0503` | — | только чтение | [heating.yaml:876](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L876) |
| `0x0504` | — | только чтение | [heating.yaml:879](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L879) |
| `0x0505` | — | только чтение | [heating.yaml:882](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L882) |
| `0x0506` | — | только чтение | [heating.yaml:885](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L885) |
| `0x0507` | — | только чтение | [heating.yaml:888](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L888) |
| `0x0508` | — | только чтение | [heating.yaml:891](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L891) |
| `0x0509` | — | только чтение | [heating.yaml:894](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L894) |
| `0x050A` | — | только чтение | [heating.yaml:897](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L897) |
| `0x050B` | — | только чтение | [heating.yaml:900](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L900) |
| `0x050C` | — | только чтение | [heating.yaml:903](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L903) |
| `0x050D` | — | только чтение | [heating.yaml:906](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L906) |
| `0x050E` | — | только чтение | [heating.yaml:909](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L909) |
| `0x050F` | — | только чтение | [heating.yaml:912](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L912) |
| `0x0510` | — | только чтение | [heating.yaml:915](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L915) |
| `0x0511` | — | только чтение | [heating.yaml:918](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L918) |
| `0x0512` | — | только чтение | [heating.yaml:921](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L921) |
| `0x0513` | — | только чтение | [heating.yaml:924](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L924) |
| `0x0514` | — | только чтение | [heating.yaml:927](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L927) |
| `0x0515` | — | только чтение | [heating.yaml:930](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L930) |
| `0x0516` | — | только чтение | [heating.yaml:933](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L933) |
| `0x0517` | — | только чтение | [heating.yaml:936](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L936) |
| `0x0518` | — | только чтение | [heating.yaml:939](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L939) |
| `0x0519` | — | только чтение | [heating.yaml:942](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L942) |
| `0x051A` | — | только чтение | [heating.yaml:945](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L945) |
| `0x051B` | — | только чтение | [heating.yaml:948](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L948) |
| `0x051C` | — | только чтение | [heating.yaml:951](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L951) |
| `0x051D` | — | только чтение | [heating.yaml:954](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L954) |
| `0x051E` | — | только чтение | [heating.yaml:957](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L957) |
| `0x051F` | — | только чтение | [heating.yaml:960](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L960) |
| `0x0520` | — | только чтение | [heating.yaml:963](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L963) |
| `0x0521` | — | только чтение | [heating.yaml:966](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L966) |
| `0x0522` | — | только чтение | [heating.yaml:969](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L969) |
| `0x0523` | — | только чтение | [heating.yaml:972](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L972) |
| `0x0524` | — | только чтение | [heating.yaml:975](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L975) |
| `0x0525` | — | только чтение | [heating.yaml:978](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L978) |
| `0x0526` | — | только чтение | [heating.yaml:981](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L981) |
| `0x0527` | — | только чтение | [heating.yaml:984](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L984) |
| `0x0528` | — | только чтение | [heating.yaml:987](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L987) |
| `0x0529` | — | только чтение | [heating.yaml:990](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L990) |
| `0x052A` | — | только чтение | [heating.yaml:993](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L993) |
| `0x052B` | — | только чтение | [heating.yaml:996](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L996) |
| `0x052C` | — | только чтение | [heating.yaml:999](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L999) |
| `0x052D` | — | только чтение | [heating.yaml:1002](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1002) |
| `0x052E` | — | только чтение | [heating.yaml:1005](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1005) |
| `0x052F` | — | только чтение | [heating.yaml:1008](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1008) |
| `0x0530` | — | только чтение | [heating.yaml:1011](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1011) |
| `0x0531` | — | только чтение | [heating.yaml:1014](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1014) |
| `0x0532` | — | только чтение | [heating.yaml:1017](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1017) |
| `0x0533` | — | только чтение | [heating.yaml:1020](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1020) |
| `0x0534` | — | только чтение | [heating.yaml:1023](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1023) |
| `0x0535` | — | только чтение | [heating.yaml:1026](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1026) |
| `0x0536` | — | только чтение | [heating.yaml:1029](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1029) |
| `0x0537` | — | только чтение | [heating.yaml:1032](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1032) |
| `0x0538` | — | только чтение | [heating.yaml:1035](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1035) |
| `0x0539` | — | только чтение | [heating.yaml:1038](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1038) |
| `0x053A` | — | только чтение | [heating.yaml:1041](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1041) |
| `0x053B` | — | только чтение | [heating.yaml:1044](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1044) |
| `0x053C` | — | только чтение | [heating.yaml:1047](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1047) |
| `0x053D` | — | только чтение | [heating.yaml:1050](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1050) |
| `0x053E` | — | только чтение | [heating.yaml:1053](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1053) |
| `0x053F` | — | только чтение | [heating.yaml:1056](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1056) |
| `0x0540` | — | только чтение | [heating.yaml:1059](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1059) |
| `0x0541` | — | только чтение | [heating.yaml:1062](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1062) |
| `0x0542` | — | только чтение | [heating.yaml:1065](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1065) |
| `0x0543` | — | только чтение | [heating.yaml:1068](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1068) |
| `0x0580` | Команда (RP читает): 0x0580 cmd (1=обновить, 2=отмена), 0x0581 session, 0x0582-83 размер, 0x0584-8B MD5 | только чтение | [heating.yaml:1072](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1072) |
| `0x0581` | — | только чтение | [heating.yaml:1075](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1075) |
| `0x0582` | — | только чтение | [heating.yaml:1078](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1078) |
| `0x0583` | — | только чтение | [heating.yaml:1081](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1081) |
| `0x0584` | — | только чтение | [heating.yaml:1084](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1084) |
| `0x0585` | — | только чтение | [heating.yaml:1087](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1087) |
| `0x0586` | — | только чтение | [heating.yaml:1090](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1090) |
| `0x0587` | — | только чтение | [heating.yaml:1093](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1093) |
| `0x0588` | — | только чтение | [heating.yaml:1096](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1096) |
| `0x0589` | — | только чтение | [heating.yaml:1099](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1099) |
| `0x058A` | — | только чтение | [heating.yaml:1102](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1102) |
| `0x058B` | — | чтение+запись | [heating.yaml:1105](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1105) |
| `0x0590` | Статус от RP (RP пишет): 0x0590-91 нужное смещение, 0x0592 состояние, 0x0593 ошибка, 0x0594 прогресс ‰, 0x0595 session, 0x0596 версия | чтение+запись | [heating.yaml:1109](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1109) |
| `0x0591` | — | чтение+запись | [heating.yaml:1113](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1113) |
| `0x0592` | — | чтение+запись | [heating.yaml:1127](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1127) |
| `0x0593` | — | чтение+запись | [heating.yaml:1131](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1131) |
| `0x0594` | — | чтение+запись | [heating.yaml:1135](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1135) |
| `0x0595` | — | чтение+запись | [heating.yaml:1139](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1139) |
| `0x0596` | — | чтение+запись | [heating.yaml:1143](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1143) |
| `0x004C` | v6.5: настройки прогноза/тревог из HA (хранятся на ESP), RP читает одним блоком | только чтение | [heating.yaml:1148](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1148) |
| `0x004D` | — | только чтение | [heating.yaml:1151](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1151) |
| `0x004E` | — | только чтение | [heating.yaml:1154](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1154) |
| `0x004F` | — | только чтение | [heating.yaml:1157](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1157) |
| `0x0050` | — | только чтение | [heating.yaml:1160](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1160) |
| `0x0051` | — | только чтение | [heating.yaml:1163](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1163) |
| `0x0060` | ==== v3.6: стерилизация - что читает RP2040 (REG_CSET3_*, 0x0060..0x0065) ==== Номер дня (дней с 1970-01-01, по местному времени HA) - RP считает по нему день недели. | только чтение | [heating.yaml:1168](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1168) |
| `0x0061` | 0xFFFF, пока ESP не подтянул эхо с RP - RP такое значение игнорирует | только чтение | [heating.yaml:1181](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1181) |
| `0x0062` | — | только чтение | [heating.yaml:1184](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1184) |
| `0x0063` | — | только чтение | [heating.yaml:1187](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1187) |
| `0x0064` | — | только чтение | [heating.yaml:1190](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1190) |
| `0x0065` | — | только чтение | [heating.yaml:1193](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1193) |
| `0x0100` | ---- Статус: температуры (пишет RP2040) ---- | чтение+запись | [heating.yaml:1198](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1198) |
| `0x0101` | — | чтение+запись | [heating.yaml:1202](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1202) |
| `0x0102` | — | чтение+запись | [heating.yaml:1206](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1206) |
| `0x0103` | — | чтение+запись | [heating.yaml:1210](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1210) |
| `0x0104` | — | чтение+запись | [heating.yaml:1214](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1214) |
| `0x0105` | — | чтение+запись | [heating.yaml:1218](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1218) |
| `0x0106` | — | чтение+запись | [heating.yaml:1222](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1222) |
| `0x0107` | — | чтение+запись | [heating.yaml:1226](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1226) |
| `0x0108` | — | чтение+запись | [heating.yaml:1230](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1230) |
| `0x0109` | — | чтение+запись | [heating.yaml:1234](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1234) |
| `0x010A` | — | чтение+запись | [heating.yaml:1238](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1238) |
| `0x010B` | — | чтение+запись | [heating.yaml:1242](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1242) |
| `0x010C` | — | чтение+запись | [heating.yaml:1246](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1246) |
| `0x010D` | — | чтение+запись | [heating.yaml:1250](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1250) |
| `0x010E` | — | чтение+запись | [heating.yaml:1254](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1254) |
| `0x010F` | — | чтение+запись | [heating.yaml:1258](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1258) |
| `0x0110` | — | чтение+запись | [heating.yaml:1262](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1262) |
| `0x0111` | — | чтение+запись | [heating.yaml:1266](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1266) |
| `0x0112` | — | чтение+запись | [heating.yaml:1270](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1270) |
| `0x0113` | — | чтение+запись | [heating.yaml:1274](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1274) |
| `0x0114` | — | чтение+запись | [heating.yaml:1278](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1278) |
| `0x0115` | — | чтение+запись | [heating.yaml:1282](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1282) |
| `0x0116` | — | чтение+запись | [heating.yaml:1286](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1286) |
| `0x0117` | — | чтение+запись | [heating.yaml:1290](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1290) |
| `0x0118` | — | чтение+запись | [heating.yaml:1294](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1294) |
| `0x0119` | — | чтение+запись | [heating.yaml:1298](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1298) |
| `0x011A` | — | чтение+запись | [heating.yaml:1302](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1302) |
| `0x011B` | — | чтение+запись | [heating.yaml:1306](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1306) |
| `0x011C` | — | чтение+запись | [heating.yaml:1310](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1310) |
| `0x011D` | — | чтение+запись | [heating.yaml:1314](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1314) |
| `0x011E` | — | чтение+запись | [heating.yaml:1318](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1318) |
| `0x011F` | — | чтение+запись | [heating.yaml:1322](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1322) |
| `0x0120` | — | чтение+запись | [heating.yaml:1326](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1326) |
| `0x0121` | — | чтение+запись | [heating.yaml:1330](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1330) |
| `0x0122` | ==== НОВОЕ: скважность ПИД по зонам (%*10) ==== | чтение+запись | [heating.yaml:1336](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1336) |
| `0x0123` | — | чтение+запись | [heating.yaml:1340](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1340) |
| `0x0124` | — | чтение+запись | [heating.yaml:1344](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1344) |
| `0x0125` | — | чтение+запись | [heating.yaml:1348](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1348) |
| `0x0126` | — | чтение+запись | [heating.yaml:1352](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1352) |
| `0x0127` | — | чтение+запись | [heating.yaml:1356](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1356) |
| `0x0128` | — | чтение+запись | [heating.yaml:1360](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1360) |
| `0x0129` | ==== НОВОЕ: эхо реально применённых настроек с RP2040 ==== | чтение+запись | [heating.yaml:1366](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1366) |
| `0x012A` | — | чтение+запись | [heating.yaml:1370](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1370) |
| `0x012B` | — | чтение+запись | [heating.yaml:1374](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1374) |
| `0x012C` | — | чтение+запись | [heating.yaml:1378](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1378) |
| `0x012D` | — | чтение+запись | [heating.yaml:1382](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1382) |
| `0x012E` | — | чтение+запись | [heating.yaml:1386](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1386) |
| `0x012F` | — | чтение+запись | [heating.yaml:1390](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1390) |
| `0x0130` | — | чтение+запись | [heating.yaml:1394](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1394) |
| `0x0131` | — | чтение+запись | [heating.yaml:1398](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1398) |
| `0x0132` | — | чтение+запись | [heating.yaml:1402](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1402) |
| `0x0133` | — | чтение+запись | [heating.yaml:1406](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1406) |
| `0x0134` | — | чтение+запись | [heating.yaml:1410](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1410) |
| `0x0135` | — | чтение+запись | [heating.yaml:1414](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1414) |
| `0x0136` | — | чтение+запись | [heating.yaml:1418](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1418) |
| `0x0137` | — | чтение+запись | [heating.yaml:1422](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1422) |
| `0x0138` | — | чтение+запись | [heating.yaml:1426](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1426) |
| `0x0139` | — | чтение+запись | [heating.yaml:1430](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1430) |
| `0x013A` | — | чтение+запись | [heating.yaml:1434](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1434) |
| `0x013B` | — | чтение+запись | [heating.yaml:1438](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1438) |
| `0x013C` | — | чтение+запись | [heating.yaml:1442](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1442) |
| `0x013D` | — | чтение+запись | [heating.yaml:1446](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1446) |
| `0x013E` | — | чтение+запись | [heating.yaml:1450](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1450) |
| `0x013F` | — | чтение+запись | [heating.yaml:1454](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1454) |
| `0x0140` | — | чтение+запись | [heating.yaml:1458](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1458) |
| `0x0141` | — | чтение+запись | [heating.yaml:1462](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1462) |
| `0x0142` | — | чтение+запись | [heating.yaml:1466](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1466) |
| `0x0143` | — | чтение+запись | [heating.yaml:1470](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1470) |
| `0x0144` | — | чтение+запись | [heating.yaml:1474](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1474) |
| `0x0145` | — | чтение+запись | [heating.yaml:1478](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1478) |
| `0x0146` | ==== НОВОЕ: эхо настроек счётчика энергии + сами накопленные значения (кВт·ч*10, 32 бита через low/high - как g_uptime) ==== | чтение+запись | [heating.yaml:1485](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1485) |
| `0x0147` | — | чтение+запись | [heating.yaml:1489](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1489) |
| `0x0148` | — | чтение+запись | [heating.yaml:1493](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1493) |
| `0x0149` | — | чтение+запись | [heating.yaml:1497](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1497) |
| `0x014A` | — | чтение+запись | [heating.yaml:1501](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1501) |
| `0x014B` | — | только чтение | [heating.yaml:1505](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1505) |
| `0x0200` | ==== НОВОЕ: блок про датчики (пишет RP2040 отдельной транзакцией раз в ~5 с или сразу после команды; 82 регистра 0x0200..0x0251) ==== | чтение+запись | [heating.yaml:1520](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1520) |
| `0x0201` | — | чтение+запись | [heating.yaml:1524](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1524) |
| `0x0202` | — | чтение+запись | [heating.yaml:1528](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1528) |
| `0x0203` | — | чтение+запись | [heating.yaml:1532](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1532) |
| `0x0204` | — | чтение+запись | [heating.yaml:1536](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1536) |
| `0x0205` | — | чтение+запись | [heating.yaml:1540](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1540) |
| `0x0206` | — | чтение+запись | [heating.yaml:1544](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1544) |
| `0x0207` | — | чтение+запись | [heating.yaml:1548](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1548) |
| `0x0208` | — | чтение+запись | [heating.yaml:1552](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1552) |
| `0x0209` | — | чтение+запись | [heating.yaml:1556](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1556) |
| `0x020A` | — | чтение+запись | [heating.yaml:1560](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1560) |
| `0x020B` | — | чтение+запись | [heating.yaml:1564](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1564) |
| `0x020C` | — | чтение+запись | [heating.yaml:1568](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1568) |
| `0x020D` | — | чтение+запись | [heating.yaml:1572](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1572) |
| `0x020E` | — | чтение+запись | [heating.yaml:1576](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1576) |
| `0x020F` | — | чтение+запись | [heating.yaml:1580](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1580) |
| `0x0210` | — | чтение+запись | [heating.yaml:1584](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1584) |
| `0x0211` | — | чтение+запись | [heating.yaml:1588](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1588) |
| `0x0212` | — | чтение+запись | [heating.yaml:1592](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1592) |
| `0x0213` | — | чтение+запись | [heating.yaml:1596](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1596) |
| `0x0214` | — | чтение+запись | [heating.yaml:1600](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1600) |
| `0x0215` | — | чтение+запись | [heating.yaml:1604](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1604) |
| `0x0216` | — | чтение+запись | [heating.yaml:1608](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1608) |
| `0x0217` | — | чтение+запись | [heating.yaml:1612](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1612) |
| `0x0218` | — | чтение+запись | [heating.yaml:1616](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1616) |
| `0x0219` | — | чтение+запись | [heating.yaml:1620](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1620) |
| `0x021A` | — | чтение+запись | [heating.yaml:1624](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1624) |
| `0x021B` | — | чтение+запись | [heating.yaml:1628](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1628) |
| `0x021C` | — | чтение+запись | [heating.yaml:1632](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1632) |
| `0x021D` | — | чтение+запись | [heating.yaml:1636](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1636) |
| `0x021E` | — | чтение+запись | [heating.yaml:1640](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1640) |
| `0x021F` | — | чтение+запись | [heating.yaml:1644](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1644) |
| `0x0220` | — | чтение+запись | [heating.yaml:1648](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1648) |
| `0x0221` | — | чтение+запись | [heating.yaml:1652](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1652) |
| `0x0222` | — | чтение+запись | [heating.yaml:1656](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1656) |
| `0x0223` | — | чтение+запись | [heating.yaml:1660](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1660) |
| `0x0224` | — | чтение+запись | [heating.yaml:1664](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1664) |
| `0x0225` | — | чтение+запись | [heating.yaml:1668](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1668) |
| `0x0226` | — | чтение+запись | [heating.yaml:1672](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1672) |
| `0x0227` | — | чтение+запись | [heating.yaml:1676](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1676) |
| `0x0228` | — | чтение+запись | [heating.yaml:1680](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1680) |
| `0x0229` | — | чтение+запись | [heating.yaml:1684](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1684) |
| `0x022A` | — | чтение+запись | [heating.yaml:1688](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1688) |
| `0x022B` | — | чтение+запись | [heating.yaml:1692](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1692) |
| `0x022C` | — | чтение+запись | [heating.yaml:1696](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1696) |
| `0x022D` | — | чтение+запись | [heating.yaml:1700](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1700) |
| `0x022E` | — | чтение+запись | [heating.yaml:1704](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1704) |
| `0x022F` | — | чтение+запись | [heating.yaml:1708](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1708) |
| `0x0230` | — | чтение+запись | [heating.yaml:1712](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1712) |
| `0x0231` | — | чтение+запись | [heating.yaml:1716](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1716) |
| `0x0232` | — | чтение+запись | [heating.yaml:1720](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1720) |
| `0x0233` | — | чтение+запись | [heating.yaml:1724](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1724) |
| `0x0234` | — | чтение+запись | [heating.yaml:1728](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1728) |
| `0x0235` | — | чтение+запись | [heating.yaml:1732](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1732) |
| `0x0236` | — | чтение+запись | [heating.yaml:1736](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1736) |
| `0x0237` | — | чтение+запись | [heating.yaml:1740](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1740) |
| `0x0238` | — | чтение+запись | [heating.yaml:1744](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1744) |
| `0x0239` | — | чтение+запись | [heating.yaml:1748](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1748) |
| `0x023A` | — | чтение+запись | [heating.yaml:1752](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1752) |
| `0x023B` | — | чтение+запись | [heating.yaml:1756](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1756) |
| `0x023C` | — | чтение+запись | [heating.yaml:1760](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1760) |
| `0x023D` | — | чтение+запись | [heating.yaml:1764](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1764) |
| `0x023E` | — | чтение+запись | [heating.yaml:1768](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1768) |
| `0x023F` | — | чтение+запись | [heating.yaml:1772](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1772) |
| `0x0240` | — | чтение+запись | [heating.yaml:1776](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1776) |
| `0x0241` | — | чтение+запись | [heating.yaml:1780](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1780) |
| `0x0242` | — | чтение+запись | [heating.yaml:1784](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1784) |
| `0x0243` | — | чтение+запись | [heating.yaml:1788](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1788) |
| `0x0244` | — | чтение+запись | [heating.yaml:1792](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1792) |
| `0x0245` | — | чтение+запись | [heating.yaml:1796](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1796) |
| `0x0246` | — | чтение+запись | [heating.yaml:1800](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1800) |
| `0x0247` | — | чтение+запись | [heating.yaml:1804](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1804) |
| `0x0248` | — | чтение+запись | [heating.yaml:1808](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1808) |
| `0x0249` | — | чтение+запись | [heating.yaml:1812](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1812) |
| `0x024A` | — | чтение+запись | [heating.yaml:1816](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1816) |
| `0x024B` | — | чтение+запись | [heating.yaml:1820](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1820) |
| `0x024C` | — | чтение+запись | [heating.yaml:1824](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1824) |
| `0x024D` | — | чтение+запись | [heating.yaml:1828](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1828) |
| `0x024E` | — | чтение+запись | [heating.yaml:1832](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1832) |
| `0x024F` | — | чтение+запись | [heating.yaml:1836](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1836) |
| `0x0250` | — | чтение+запись | [heating.yaml:1840](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1840) |
| `0x0251` | — | чтение+запись | [heating.yaml:1844](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1844) |
| `0x0252` | — | чтение+запись | [heating.yaml:1848](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1848) |
| `0x0253` | — | чтение+запись | [heating.yaml:1852](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1852) |
| `0x0254` | — | чтение+запись | [heating.yaml:1856](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1856) |
| `0x0255` | — | чтение+запись | [heating.yaml:1860](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1860) |
| `0x0300` | ==== v3.4: КЛИМАТ - статус от RP2040 (REG_CLIM_*, 0x0300..0x0334) ==== | чтение+запись | [heating.yaml:1866](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1866) |
| `0x0301` | — | чтение+запись | [heating.yaml:1870](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1870) |
| `0x0302` | — | чтение+запись | [heating.yaml:1874](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1874) |
| `0x0303` | — | чтение+запись | [heating.yaml:1878](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1878) |
| `0x0304` | — | чтение+запись | [heating.yaml:1882](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1882) |
| `0x0305` | — | чтение+запись | [heating.yaml:1886](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1886) |
| `0x0306` | — | чтение+запись | [heating.yaml:1890](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1890) |
| `0x0307` | — | чтение+запись | [heating.yaml:1894](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1894) |
| `0x0308` | — | чтение+запись | [heating.yaml:1898](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1898) |
| `0x0309` | — | чтение+запись | [heating.yaml:1902](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1902) |
| `0x030A` | — | чтение+запись | [heating.yaml:1906](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1906) |
| `0x030B` | — | чтение+запись | [heating.yaml:1910](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1910) |
| `0x030C` | — | чтение+запись | [heating.yaml:1914](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1914) |
| `0x030D` | — | чтение+запись | [heating.yaml:1918](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1918) |
| `0x030E` | — | чтение+запись | [heating.yaml:1922](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1922) |
| `0x030F` | — | чтение+запись | [heating.yaml:1926](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1926) |
| `0x0310` | — | чтение+запись | [heating.yaml:1930](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1930) |
| `0x0311` | — | чтение+запись | [heating.yaml:1934](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1934) |
| `0x0312` | — | чтение+запись | [heating.yaml:1938](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1938) |
| `0x0313` | — | чтение+запись | [heating.yaml:1942](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1942) |
| `0x0314` | — | чтение+запись | [heating.yaml:1946](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1946) |
| `0x0315` | — | чтение+запись | [heating.yaml:1950](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1950) |
| `0x0316` | — | чтение+запись | [heating.yaml:1954](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1954) |
| `0x0317` | — | чтение+запись | [heating.yaml:1958](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1958) |
| `0x0318` | — | чтение+запись | [heating.yaml:1962](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1962) |
| `0x0319` | — | чтение+запись | [heating.yaml:1966](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1966) |
| `0x031A` | — | чтение+запись | [heating.yaml:1970](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1970) |
| `0x031B` | — | чтение+запись | [heating.yaml:1974](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1974) |
| `0x031C` | — | чтение+запись | [heating.yaml:1978](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1978) |
| `0x031D` | — | чтение+запись | [heating.yaml:1982](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1982) |
| `0x031E` | — | чтение+запись | [heating.yaml:1986](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1986) |
| `0x031F` | — | чтение+запись | [heating.yaml:1990](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1990) |
| `0x0320` | — | чтение+запись | [heating.yaml:1994](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1994) |
| `0x0321` | — | чтение+запись | [heating.yaml:1998](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1998) |
| `0x0322` | — | чтение+запись | [heating.yaml:2002](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2002) |
| `0x0323` | — | чтение+запись | [heating.yaml:2006](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2006) |
| `0x0324` | — | чтение+запись | [heating.yaml:2010](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2010) |
| `0x0325` | — | чтение+запись | [heating.yaml:2014](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2014) |
| `0x0326` | — | чтение+запись | [heating.yaml:2018](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2018) |
| `0x0327` | — | чтение+запись | [heating.yaml:2022](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2022) |
| `0x0328` | — | чтение+запись | [heating.yaml:2026](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2026) |
| `0x0329` | — | чтение+запись | [heating.yaml:2030](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2030) |
| `0x032A` | — | чтение+запись | [heating.yaml:2034](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2034) |
| `0x032B` | — | чтение+запись | [heating.yaml:2038](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2038) |
| `0x032C` | — | чтение+запись | [heating.yaml:2042](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2042) |
| `0x032D` | — | чтение+запись | [heating.yaml:2046](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2046) |
| `0x032E` | — | чтение+запись | [heating.yaml:2050](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2050) |
| `0x032F` | — | чтение+запись | [heating.yaml:2054](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2054) |
| `0x0330` | — | чтение+запись | [heating.yaml:2058](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2058) |
| `0x0331` | — | чтение+запись | [heating.yaml:2062](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2062) |
| `0x0332` | — | чтение+запись | [heating.yaml:2066](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2066) |
| `0x0333` | — | чтение+запись | [heating.yaml:2070](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2070) |
| `0x0334` | — | чтение+запись | [heating.yaml:2074](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2074) |
| `0x0340` | ==== v3.5: статус ограничителя ГВС (REG_CLIM2_*, 0x0340..0x0344) ==== | чтение+запись | [heating.yaml:2080](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2080) |
| `0x0341` | — | чтение+запись | [heating.yaml:2084](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2084) |
| `0x0342` | — | чтение+запись | [heating.yaml:2088](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2088) |
| `0x0343` | — | чтение+запись | [heating.yaml:2092](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2092) |
| `0x0344` | — | чтение+запись | [heating.yaml:2096](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2096) |
| `0x0345` | v6.5: биты тревог от RP | чтение+запись | [heating.yaml:2101](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2101) |
| `0x0346` | v6.5: доверие к прогнозу %, общая мощность %*10, сдвиг Teff °C*10 (знаковый), число сравнений | чтение+запись | [heating.yaml:2106](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2106) |
| `0x0347` | — | чтение+запись | [heating.yaml:2110](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2110) |
| `0x0348` | — | чтение+запись | [heating.yaml:2114](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2114) |
| `0x0349` | — | чтение+запись | [heating.yaml:2118](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2118) |
| `0x0360` | ==== v3.6: статус стерилизации (REG_CLIM3_*, 0x0360..0x0367) ==== | чтение+запись | [heating.yaml:2124](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2124) |
| `0x0361` | — | чтение+запись | [heating.yaml:2128](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2128) |
| `0x0362` | — | чтение+запись | [heating.yaml:2132](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2132) |
| `0x0363` | — | чтение+запись | [heating.yaml:2136](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2136) |
| `0x0364` | — | чтение+запись | [heating.yaml:2140](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2140) |
| `0x0365` | — | чтение+запись | [heating.yaml:2144](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2144) |
| `0x0366` | — | чтение+запись | [heating.yaml:2148](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2148) |
| `0x0367` | — | чтение+запись | [heating.yaml:2152](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2152) |

### Периодические задачи

- каждые `100ms` — v3.9: подкачка кусков прошивки RP2040 из HA (работает только во время обновления) ([heating.yaml:3779](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3779))
- каждые `5s` — — ([heating.yaml:3823](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3823))
- каждые `1s` — ==== НОВОЕ (п.2/п.4): синхронизация настроек с RP2040 ==== Срабатывает РОВНО ОДИН РАЗ после (пере)подключения ESP - переносит реальные настройки, полученные от RP2040 (эхо REG_STAT_SET_*), в локальные HA-сущности. После этого локальные сущности становятся "живым" значением, которое дальше редактирует пользователь, а этот блок больше их не трогает (иначе будет выдёргивать значение из-под пальцев при перетаскивании слайдера). ([heating.yaml:3858](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3858))
- каждые `1s` — ==== v3.4: климат - РОВНО ОДИН РАЗ подтянуть эхо настроек с RP2040 ==== ([heating.yaml:3925](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3925))
- каждые `1s` — ==== v3.5: ограничитель ГВС - РОВНО ОДИН РАЗ подтянуть эхо настройки с RP2040 ==== ([heating.yaml:3940](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3940))
- каждые `1s` — ==== v3.6: стерилизация - РОВНО ОДИН РАЗ подтянуть эхо расписания с RP2040 ==== ([heating.yaml:3949](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3949))

### Сущности в Home Assistant

| Имя | Тип | Комментарий | Строка |
|---|---|---|---|
| RP прошивка: прогресс обновления | template |  | [heating.yaml:2160](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2160) |
| Z1 Гостиная: температура | template |  | [heating.yaml:2168](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2168) |
| Z2 Спальня 1: температура | template |  | [heating.yaml:2175](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2175) |
| Z3 Спальня 2: температура | template |  | [heating.yaml:2182](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2182) |
| Z4 Кухня: температура | template |  | [heating.yaml:2189](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2189) |
| Z5 Санузел 1: температура | template |  | [heating.yaml:2196](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2196) |
| Z6 Санузел 2: температура | template |  | [heating.yaml:2203](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2203) |
| Z7 Прихожая: температура | template |  | [heating.yaml:2210](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2210) |
| Z1 Гостиная: температура воздуха | template |  | [heating.yaml:2217](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2217) |
| Z1 Гостиная: температура пола | template |  | [heating.yaml:2222](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2222) |
| Z7 Прихожая: температура воздуха | template |  | [heating.yaml:2227](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2227) |
| Z7 Прихожая: температура пола | template |  | [heating.yaml:2232](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2232) |
| Z2 Спальня 1: температура воздуха | template |  | [heating.yaml:2238](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2238) |
| Z2 Спальня 1: температура пола | template |  | [heating.yaml:2246](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2246) |
| Z3 Спальня 2: температура воздуха | template |  | [heating.yaml:2254](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2254) |
| Z3 Спальня 2: температура пола | template |  | [heating.yaml:2262](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2262) |
| Z4 Кухня: температура воздуха | template |  | [heating.yaml:2270](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2270) |
| Z4 Кухня: температура пола | template |  | [heating.yaml:2278](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2278) |
| Z5 Санузел 1: температура воздуха | template |  | [heating.yaml:2286](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2286) |
| Z5 Санузел 1: температура пола | template |  | [heating.yaml:2294](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2294) |
| Z6 Санузел 2: температура воздуха | template |  | [heating.yaml:2302](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2302) |
| Z6 Санузел 2: температура пола | template |  | [heating.yaml:2310](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2310) |
| Boiler Бойлер: температура | template |  | [heating.yaml:2318](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2318) |
| Подача (общая) | template |  | [heating.yaml:2324](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2324) |
| Обратка (общая) | template |  | [heating.yaml:2329](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2329) |
| Аптайм контроллера | template |  | [heating.yaml:2334](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2334) |
| ESP: аптайм | uptime |  | [heating.yaml:2343](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2343) |
| ESP: уровень сигнала Wi-Fi | wifi_signal |  | [heating.yaml:2345](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2345) |
| ESP free heap | debug |  | [heating.yaml:2349](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2349) |
| ESP max free block |  |  | [heating.yaml:2352](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2352) |
| ESP loop time |  |  | [heating.yaml:2355](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2355) |
| Z1 Гостиная: мощность нагрева 20 | template |  | [heating.yaml:2364](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2364) |
| Z2 Спальня 1: мощность нагрева 21 | template |  | [heating.yaml:2369](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2369) |
| Z3 Спальня 2: мощность нагрева 22 | template |  | [heating.yaml:2374](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2374) |
| Z4 Кухня: мощность нагрева 23 | template |  | [heating.yaml:2379](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2379) |
| Z5 Санузел 1: мощность нагрева 24 | template |  | [heating.yaml:2384](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2384) |
| Z6 Санузел 2: мощность нагрева 25 | template |  | [heating.yaml:2389](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2389) |
| Z7 Прихожая: мощность нагрева 26 | template |  | [heating.yaml:2394](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2394) |
| Энергия: отопление, кВт·ч 27 | template |  | [heating.yaml:2422](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2422) |
| Энергия: ГВС, кВт·ч 28 | template |  | [heating.yaml:2432](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2432) |
| Энергия: всего, кВт·ч 29 | template |  | [heating.yaml:2442](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2442) |
| Стоимость: отопление 30 | template |  | [heating.yaml:2459](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2459) |
| Стоимость: ГВС 31 | template |  | [heating.yaml:2468](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2468) |
| Стоимость: всего 32 | template |  | [heating.yaml:2477](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2477) |
| K1 Улица: температура | template |  | [heating.yaml:2517](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2517) |
| K2 Солнце: индекс | template |  | [heating.yaml:2528](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2528) |
| K3 Солнце: освещённость | template |  | [heating.yaml:2538](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2538) |
| K4 Дом: теряет сейчас | template |  | [heating.yaml:2550](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2550) |
| K5 Дом: коэффициент потерь | template |  | [heating.yaml:2561](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2561) |
| K6 Дом: потери за 24 ч (средние) | template |  | [heating.yaml:2571](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2571) |
| K7 Дом: тепла на отопление за 24 ч | template |  | [heating.yaml:2582](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2582) |
| K8 Дом: средняя температура | template |  | [heating.yaml:2592](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2592) |
| K20 Бойлер: доля времени ГВС за час | template |  | [heating.yaml:2603](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2603) |
| K21 Бойлер: сколько раз уступил отоплению | template |  | [heating.yaml:2613](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2613) |
| Прогноз 7: доверие, % | template |  | [heating.yaml:2623](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2623) |
| Прогноз 8: сравнений набрано | template |  | [heating.yaml:2634](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2634) |
| Мощность отопления 1: общая, % | template |  | [heating.yaml:2643](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2643) |
| Упреждение 2: сдвиг температуры, °C | template |  | [heating.yaml:2654](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2654) |
| K28 Стерилизация: дней с последней | template |  | [heating.yaml:2665](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2665) |
| K9 Климат: обучение | template |  | [heating.yaml:2675](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2675) |
| Z1 Гостиная: скорость изменения [dT] | template |  | [heating.yaml:2685](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2685) |
| Z1 Гостиная: прогноз температуры [Tpred] | template |  | [heating.yaml:2695](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2695) |
| Z1 Гостиная: подпитка по погоде [FF] | template |  | [heating.yaml:2705](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2705) |
| Z1 Гостиная: ожидаемый рост от солнца [SUN] | template |  | [heating.yaml:2714](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2714) |
| Z2 Спальня 1: скорость изменения [dT] | template |  | [heating.yaml:2723](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2723) |
| Z2 Спальня 1: прогноз температуры [Tpred] | template |  | [heating.yaml:2733](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2733) |
| Z2 Спальня 1: подпитка по погоде [FF] | template |  | [heating.yaml:2743](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2743) |
| Z2 Спальня 1: ожидаемый рост от солнца [SUN] | template |  | [heating.yaml:2752](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2752) |
| Z3 Спальня 2: скорость изменения [dT] | template |  | [heating.yaml:2761](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2761) |
| Z3 Спальня 2: прогноз температуры [Tpred] | template |  | [heating.yaml:2771](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2771) |
| Z3 Спальня 2: подпитка по погоде [FF] | template |  | [heating.yaml:2781](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2781) |
| Z3 Спальня 2: ожидаемый рост от солнца [SUN] | template |  | [heating.yaml:2790](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2790) |
| Z4 Кухня: скорость изменения [dT] | template |  | [heating.yaml:2799](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2799) |
| Z4 Кухня: прогноз температуры [Tpred] | template |  | [heating.yaml:2809](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2809) |
| Z4 Кухня: подпитка по погоде [FF] | template |  | [heating.yaml:2819](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2819) |
| Z4 Кухня: ожидаемый рост от солнца [SUN] | template |  | [heating.yaml:2828](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2828) |
| Z5 Санузел 1: скорость изменения [dT] | template |  | [heating.yaml:2837](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2837) |
| Z5 Санузел 1: прогноз температуры [Tpred] | template |  | [heating.yaml:2847](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2847) |
| Z5 Санузел 1: подпитка по погоде [FF] | template |  | [heating.yaml:2857](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2857) |
| Z5 Санузел 1: ожидаемый рост от солнца [SUN] | template |  | [heating.yaml:2866](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2866) |
| Z6 Санузел 2: скорость изменения [dT] | template |  | [heating.yaml:2875](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2875) |
| Z6 Санузел 2: прогноз температуры [Tpred] | template |  | [heating.yaml:2885](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2885) |
| Z6 Санузел 2: подпитка по погоде [FF] | template |  | [heating.yaml:2895](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2895) |
| Z6 Санузел 2: ожидаемый рост от солнца [SUN] | template |  | [heating.yaml:2904](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2904) |
| Z7 Прихожая: скорость изменения [dT] | template |  | [heating.yaml:2913](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2913) |
| Z7 Прихожая: прогноз температуры [Tpred] | template |  | [heating.yaml:2923](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2923) |
| Z7 Прихожая: подпитка по погоде [FF] | template |  | [heating.yaml:2933](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2933) |
| Z7 Прихожая: ожидаемый рост от солнца [SUN] | template |  | [heating.yaml:2942](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2942) |
| Z1 Гостиная | thermostat |  | [heating.yaml:2953](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2953) |
| Воздух |  |  | [heating.yaml:2964](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2964) |
| Пол |  |  | [heating.yaml:2967](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2967) |
| Комбинированный |  |  | [heating.yaml:2970](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2970) |
| Z2 Спальня 1 | thermostat |  | [heating.yaml:2974](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2974) |
| Воздух |  |  | [heating.yaml:2985](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2985) |
| Пол |  |  | [heating.yaml:2988](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2988) |
| Комбинированный |  |  | [heating.yaml:2991](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2991) |
| Z3 Спальня 2 | thermostat |  | [heating.yaml:2995](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2995) |
| Воздух |  |  | [heating.yaml:3006](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3006) |
| Пол |  |  | [heating.yaml:3009](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3009) |
| Комбинированный |  |  | [heating.yaml:3012](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3012) |
| Z4 Кухня | thermostat |  | [heating.yaml:3016](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3016) |
| Воздух |  |  | [heating.yaml:3027](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3027) |
| Пол |  |  | [heating.yaml:3030](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3030) |
| Комбинированный |  |  | [heating.yaml:3033](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3033) |
| Z5 Санузел 1 | thermostat |  | [heating.yaml:3037](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3037) |
| Воздух |  |  | [heating.yaml:3048](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3048) |
| Пол |  |  | [heating.yaml:3051](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3051) |
| Комбинированный |  |  | [heating.yaml:3054](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3054) |
| Z6 Санузел 2 | thermostat |  | [heating.yaml:3058](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3058) |
| Воздух |  |  | [heating.yaml:3069](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3069) |
| Пол |  |  | [heating.yaml:3072](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3072) |
| Комбинированный |  |  | [heating.yaml:3075](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3075) |
| Z7 Прихожая | thermostat |  | [heating.yaml:3079](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3079) |
| Воздух |  |  | [heating.yaml:3090](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3090) |
| Пол |  |  | [heating.yaml:3093](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3093) |
| Комбинированный |  |  | [heating.yaml:3096](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3096) |
| Boiler Бойлер | thermostat |  | [heating.yaml:3107](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3107) |
| Норма |  |  | [heating.yaml:3118](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3118) |
| Стерилизация |  |  | [heating.yaml:3121](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3121) |
| Эко |  |  | [heating.yaml:3124](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3124) |
| Рециркуляция: режим | template |  | [heating.yaml:3130](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3130) |
| Сценарий отопления | template |  | [heating.yaml:3141](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3141) |
| Счётчик энергии: мощность котла | template |  | [heating.yaml:3153](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3153) |
| SN Выбрать новый датчик | template |  | [heating.yaml:3163](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3163) |
| SN Назначить на слот | template |  | [heating.yaml:3175](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3175) |
| K10 Климат: режим | template |  | [heating.yaml:3195](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3195) |
| K11 Солнце: источник | template |  | [heating.yaml:3204](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3204) |
| K24 Стерилизация: день недели | template |  | [heating.yaml:3214](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3214) |
| Ветер 1: сейчас | template |  | [heating.yaml:3230](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3230) |
| Ветер 2: через 2–5 ч | template |  | [heating.yaml:3243](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3243) |
| Ветер 3: поправка температуры | template |  | [heating.yaml:3256](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3256) |
| Прогноз 1: вес, % | template |  | [heating.yaml:3266](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3266) |
| Прогноз 2: макс. изменение, °C | template |  | [heating.yaml:3276](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3276) |
| Тревога 3: бойлер холоднее, °C | template |  | [heating.yaml:3286](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3286) |
| Тревога 4: бойлер холодный дольше, мин | template |  | [heating.yaml:3296](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3296) |
| Тревога 5: зона ниже уставки на, °C | template |  | [heating.yaml:3306](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3306) |
| Тревога 6: зона ниже уставки дольше, мин | template |  | [heating.yaml:3316](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3316) |
| Прогноз dT улицы | template |  | [heating.yaml:3328](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3328) |
| Бойлер: гистерезис | template |  | [heating.yaml:3346](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3346) |
| Рециркуляция: длительность импульса | template |  | [heating.yaml:3355](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3355) |
| Рециркуляция: период | template |  | [heating.yaml:3364](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3364) |
| ПИД зон: Kp | template |  | [heating.yaml:3374](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3374) |
| ПИД зон: Ki | template |  | [heating.yaml:3382](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3382) |
| ПИД зон: Kd | template |  | [heating.yaml:3390](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3390) |
| ПИД зон: мин. скважность | template |  | [heating.yaml:3398](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3398) |
| Счётчик энергии: цена за кВт·ч | template |  | [heating.yaml:3409](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3409) |
| K12 Климат: горизонт прогноза | template |  | [heating.yaml:3420](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3420) |
| K13 Климат: вес подпитки по погоде | template |  | [heating.yaml:3429](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3429) |
| Рециркуляция: начало | template |  | [heating.yaml:3444](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3444) |
| Рециркуляция: конец | template |  | [heating.yaml:3450](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3450) |
| K25 Стерилизация: время начала | template |  | [heating.yaml:3456](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3456) |
| Отопление: общий выключатель | template |  | [heating.yaml:3463](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3463) |
| Диагностика: включена | template |  | [heating.yaml:3469](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3469) |
| K14 Климат: термоголовки установлены | template |  | [heating.yaml:3476](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3476) |
| K19 Бойлер: ограничение ГВС | template |  | [heating.yaml:3484](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3484) |
| K23 Стерилизация: раз в неделю | template |  | [heating.yaml:3493](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3493) |
| RP прошивка: обновить | template |  | [heating.yaml:3508](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3508) |
| RP прошивка: отменить обновление | template |  | [heating.yaml:3545](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3545) |
| Счётчик энергии: сбросить | template |  | [heating.yaml:3551](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3551) |
| SN Назначить датчик | template |  | [heating.yaml:3559](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3559) |
| SN Освободить слот | template |  | [heating.yaml:3571](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3571) |
| K15 Климат: сбросить обучение | template |  | [heating.yaml:3583](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3583) |
| K26 Стерилизация: запустить сейчас | template |  | [heating.yaml:3589](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3589) |
| K27 Стерилизация: отменить | template |  | [heating.yaml:3594](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3594) |
| Тревога 1: нет горячей воды | template |  | [heating.yaml:3603](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3603) |
| Тревога 2: дом не прогревается | template |  | [heating.yaml:3608](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3608) |
| Насос: тёплый пол 1 | template |  | [heating.yaml:3614](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3614) |
| Насос: бойлер 2 | template |  | [heating.yaml:3619](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3619) |
| Насос: рециркуляция ГВС 3 | template |  | [heating.yaml:3624](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3624) |
| Бойлер: приоритет активен 4 | template |  | [heating.yaml:3629](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3629) |
| Бойлер: идёт зарядка 5 | template |  | [heating.yaml:3634](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3634) |
| Котёл: запрос тепла 6 | template |  | [heating.yaml:3639](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3639) |
| Связь: плата гальваноразвязки 7 | template |  | [heating.yaml:3644](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3644) |
| Связь: RP2040 8 | template |  | [heating.yaml:3650](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3650) |
| Бойлер: датчик неисправен 9 | template |  | [heating.yaml:3656](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3656) |
| Датчики подача-обратка 10 | template |  | [heating.yaml:3662](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3662) |
| Насос пола: неисправность 11 | template |  | [heating.yaml:3668](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3668) |
| Насос бойлера: неисправность 12 | template |  | [heating.yaml:3674](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3674) |
| Зона 1: неисправность 13 | template |  | [heating.yaml:3680](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3680) |
| Зона 2: неисправность 14 | template |  | [heating.yaml:3686](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3686) |
| Зона 3: неисправность 15 | template |  | [heating.yaml:3692](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3692) |
| Зона 4: неисправность 16 | template |  | [heating.yaml:3698](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3698) |
| Зона 5: неисправность 17 | template |  | [heating.yaml:3704](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3704) |
| Зона 6: неисправность 18 | template |  | [heating.yaml:3710](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3710) |
| Зона 7: неисправность 19 | template |  | [heating.yaml:3716](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3716) |
| Z1 Гостиная: реально греет 27 | template |  | [heating.yaml:3730](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3730) |
| Z2 Спальня 1: реально греет 28 | template |  | [heating.yaml:3733](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3733) |
| Z3 Спальня 2: реально греет 29 | template |  | [heating.yaml:3736](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3736) |
| Z4 Кухня: реально греет 30 | template |  | [heating.yaml:3739](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3739) |
| Z5 Санузел 1: реально греет 31 | template |  | [heating.yaml:3742](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3742) |
| Z6 Санузел 2: реально греет 32 | template |  | [heating.yaml:3745](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3745) |
| Z7 Прихожая: реально греет 33 | template |  | [heating.yaml:3748](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3748) |
| Настройки: эхо от RP2040 получено 34 | template |  | [heating.yaml:3769](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3769) |
| Настройки: применены на ESP 35 | template |  | [heating.yaml:3772](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3772) |
| RP прошивка: версия | template |  | [heating.yaml:3968](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3968) |
| RP прошивка: файл в HA | template |  | [heating.yaml:3976](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3976) |
| RP прошивка: статус обновления | template |  | [heating.yaml:3984](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3984) |
| ESP reset reason | debug |  | [heating.yaml:4015](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4015) |
| Z1 Гостиная: применённый режим | template |  | [heating.yaml:4018](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4018) |
| Z2 Спальня 1: применённый режим | template |  | [heating.yaml:4024](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4024) |
| Z3 Спальня 2: применённый режим | template |  | [heating.yaml:4030](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4030) |
| Z4 Кухня: применённый режим | template |  | [heating.yaml:4036](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4036) |
| Z5 Санузел 1: применённый режим | template |  | [heating.yaml:4042](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4042) |
| Z6 Санузел 2: применённый режим | template |  | [heating.yaml:4048](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4048) |
| Z7 Прихожая: применённый режим | template |  | [heating.yaml:4054](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4054) |
| SN1 Новый датчик | template |  | [heating.yaml:4062](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4062) |
| SN2 Новый датчик | template |  | [heating.yaml:4077](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4077) |
| SN3 Новый датчик | template |  | [heating.yaml:4092](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4092) |
| SN4 Новый датчик | template |  | [heating.yaml:4107](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4107) |
| SN5 Новый датчик | template |  | [heating.yaml:4122](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4122) |
| SN6 Новый датчик | template |  | [heating.yaml:4137](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4137) |
| SN Результат команды | template |  | [heating.yaml:4152](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4152) |
| SN Найдено на шине | template |  | [heating.yaml:4170](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4170) |
| SL0 Гостиная: воздух | template |  | [heating.yaml:4178](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4178) |
| SL1 Гостиная: пол | template |  | [heating.yaml:4190](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4190) |
| SL2 Спальня 1: воздух | template |  | [heating.yaml:4202](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4202) |
| SL3 Спальня 2: воздух | template |  | [heating.yaml:4214](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4214) |
| SL4 Кухня: пол | template |  | [heating.yaml:4226](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4226) |
| SL5 Санузел 1: пол | template |  | [heating.yaml:4238](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4238) |
| SL6 Санузел 2: пол | template |  | [heating.yaml:4250](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4250) |
| SL7 Прихожая: воздух | template |  | [heating.yaml:4262](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4262) |
| SL8 Прихожая: пол | template |  | [heating.yaml:4274](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4274) |
| SL9 Бойлер | template |  | [heating.yaml:4286](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4286) |
| SL10 Подача | template |  | [heating.yaml:4298](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4298) |
| SL11 Обратка | template |  | [heating.yaml:4310](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4310) |
| SL12 Улица | template |  | [heating.yaml:4324](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4324) |
| K16 Улица: источник температуры | template |  | [heating.yaml:4336](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4336) |
| K17 Солнце: источник данных | template |  | [heating.yaml:4347](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4347) |
| K18 Дом: статус оценки потерь | template |  | [heating.yaml:4360](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4360) |
| K22 Бойлер: ограничитель ГВС | template |  | [heating.yaml:4372](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4372) |
| K29 Стерилизация: статус | template |  | [heating.yaml:4384](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4384) |
| RP прошивка: адрес файлов | template |  | [heating.yaml:4401](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4401) |

## `esphome/boilernaya/water-filter.yaml`

### Разделы файла

- `esphome` — — ([water-filter.yaml:16](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L16))
- `logger` — — ([water-filter.yaml:28](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L28))
- `api` — — ([water-filter.yaml:31](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L31))
- `ota` — — ([water-filter.yaml:58](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L58))
- `wifi` — — ([water-filter.yaml:62](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L62))
- `external_components` — — ([water-filter.yaml:69](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L69))
- `runxin` — Имена на латинице: ESPHome строит из имени ASCII-идентификатор, и русские имена превращаются в одинаковые "____". Русские названия можно задать в HA: открыть сущность -> шестерёнка -> Название (entity_id не изменится). ([water-filter.yaml:78](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L78))
- `captive_portal` — — ([water-filter.yaml:129](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L129))
- `packages` — логика водоподготовки (соль, BB20, прогноз, байпас, септик, уведомления) ([water-filter.yaml:132](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L132))

### Сущности в Home Assistant

| Имя | Тип | Комментарий | Строка |
|---|---|---|---|
| Remaining volume |  |  | [water-filter.yaml:85](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L85) |
| Flow rate |  |  | [water-filter.yaml:87](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L87) |
| Water used |  |  | [water-filter.yaml:90](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L90) |
| Valve time |  |  | [water-filter.yaml:92](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L92) |
| Regeneration start time |  |  | [water-filter.yaml:95](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L95) |
| Regenerating |  |  | [water-filter.yaml:100](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L100) |
| Regeneration stage |  |  | [water-filter.yaml:102](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L102) |
| Regeneration stage number |  |  | [water-filter.yaml:105](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L105) |
| Stage remaining |  |  | [water-filter.yaml:108](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L108) |
| Display |  |  | [water-filter.yaml:112](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L112) |
| Screen mode |  |  | [water-filter.yaml:114](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L114) |
| Keypad locked |  |  | [water-filter.yaml:116](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L116) |
| Menu active |  |  | [water-filter.yaml:118](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L118) |
| Valve link |  |  | [water-filter.yaml:123](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L123) |
| Checksum errors |  |  | [water-filter.yaml:125](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L125) |
| Raw display data |  |  | [water-filter.yaml:127](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L127) |

## `esphome/boilernaya/water-softener.yaml`

### Разделы файла

- `esphome` — — ([water-softener.yaml:18](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L18))
- `api` — — ([water-softener.yaml:28](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L28))
- `wifi` — — ([water-softener.yaml:50](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L50))
- `logger` — — ([water-softener.yaml:57](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L57))
- `ota` — — ([water-softener.yaml:60](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L60))
- `external_components` — — ([water-softener.yaml:64](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L64))
- `runxin` — Имена на латинице: ESPHome строит из имени ASCII-идентификатор, и русские имена превращаются в одинаковые "____". Русские названия можно задать в HA: открыть сущность -> шестерёнка -> Название (entity_id не изменится). ([water-softener.yaml:73](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L73))
- `captive_portal` — — ([water-softener.yaml:124](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L124))
- `packages` — обмен с платой оксидайзера (учёт при остатке 0) ([water-softener.yaml:127](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L127))

### Сущности в Home Assistant

| Имя | Тип | Комментарий | Строка |
|---|---|---|---|
| Remaining volume |  |  | [water-softener.yaml:80](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L80) |
| Flow rate |  |  | [water-softener.yaml:82](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L82) |
| Water used |  |  | [water-softener.yaml:85](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L85) |
| Valve time |  |  | [water-softener.yaml:87](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L87) |
| Regeneration start time |  |  | [water-softener.yaml:90](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L90) |
| Regenerating |  |  | [water-softener.yaml:95](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L95) |
| Regeneration stage |  |  | [water-softener.yaml:97](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L97) |
| Regeneration stage number |  |  | [water-softener.yaml:100](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L100) |
| Stage remaining |  |  | [water-softener.yaml:103](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L103) |
| Display |  |  | [water-softener.yaml:107](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L107) |
| Screen mode |  |  | [water-softener.yaml:109](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L109) |
| Keypad locked |  |  | [water-softener.yaml:111](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L111) |
| Menu active |  |  | [water-softener.yaml:113](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L113) |
| Valve link |  |  | [water-softener.yaml:118](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L118) |
| Checksum errors |  |  | [water-softener.yaml:120](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L120) |
| Raw display data |  |  | [water-softener.yaml:122](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L122) |

## `esphome/boilernaya/components/runxin/runxin.cpp`

### Функции

- **`seg_to_char(uint8_t p)`** — 7-сегментный код: бит0 = a ... бит6 = g ([runxin.cpp:43](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L43))
- **`RunxinComponent::gpio_intr(RunxinComponent *self)`** — ISR: сбор кадров ([runxin.cpp:79](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L79))
- **`RunxinComponent::decode_byte_(uint8_t start, uint8_t &val)`** — — ([runxin.cpp:111](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L111))
- **`RunxinComponent::push_pair_(uint8_t addr, uint8_t val)`** — — ([runxin.cpp:123](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L123))
- **`RunxinComponent::finish_frame_()`** — — ([runxin.cpp:134](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L134))
- **`RunxinComponent::setup()`** — Setup / loop ([runxin.cpp:153](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L153))
- **`RunxinComponent::dump_config()`** — — ([runxin.cpp:182](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L182))
- **`RunxinComponent::loop()`** — — ([runxin.cpp:188](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L188))
- **`RunxinComponent::digit_(uint8_t pos)`** — Расшифровка экрана ([runxin.cpp:264](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L264))
- **`RunxinComponent::process_snapshot_()`** — — ([runxin.cpp:272](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L272))
- **`RunxinComponent::update_regen_(uint32_t now)`** — — ([runxin.cpp:387](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L387))
- **`RunxinComponent::integrate_flow_(uint32_t now, bool link_ok)`** — Остаток дошёл до 0 и ждёт времени регенерации: клапан больше не уменьшает его, поэтому воду считаем по мгновенному расходу (экран расхода раз в ~минуту). ([runxin.cpp:408](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L408))
- **`RunxinComponent::handle_remaining_(float r)`** — — ([runxin.cpp:434](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L434))
- **`RunxinComponent::persist_(bool force)`** — Публикация только при изменении ([runxin.cpp:452](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L452))
- **`RunxinComponent::add_total(float v)`** — HA добавляет воду, посчитанную по второму клапану (когда у этого остаток 0) ([runxin.cpp:471](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L471))
- **`RunxinComponent::set_external(bool on)`** — — ([runxin.cpp:485](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L485))
- **`RunxinComponent::set_total(float v)`** — — ([runxin.cpp:492](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L492))
- **`RunxinComponent::publish_text_(text_sensor::TextSensor *s, std::string &last, const std::string &v)`** — — ([runxin.cpp:502](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L502))
- **`RunxinComponent::publish_float_(sensor::Sensor *s, float &last, float v)`** — — ([runxin.cpp:509](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L509))
- **`RunxinComponent::publish_bin_(binary_sensor::BinarySensor *s, int8_t &last, bool v)`** — — ([runxin.cpp:516](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L516))

## `esphome/boilernaya/components/runxin/runxin.h`

### Типы

- **`RunxinComponent`** — — ([runxin.h:33](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L33))

### Функции

- **`set_pin(InternalGPIOPin *pin)`** — — ([runxin.h:35](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L35))
- **`set_remaining_volume_sensor(sensor::Sensor *s)`** — — ([runxin.h:37](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L37))
- **`set_flow_rate_sensor(sensor::Sensor *s)`** — — ([runxin.h:38](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L38))
- **`set_total_used_sensor(sensor::Sensor *s)`** — — ([runxin.h:39](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L39))
- **`set_regen_stage_number_sensor(sensor::Sensor *s)`** — — ([runxin.h:40](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L40))
- **`set_stage_remaining_sensor(sensor::Sensor *s)`** — — ([runxin.h:41](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L41))
- **`set_checksum_errors_sensor(sensor::Sensor *s)`** — — ([runxin.h:42](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L42))
- **`set_display_text(text_sensor::TextSensor *s)`** — — ([runxin.h:44](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L44))
- **`set_screen_text(text_sensor::TextSensor *s)`** — — ([runxin.h:45](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L45))
- **`set_valve_time_text(text_sensor::TextSensor *s)`** — — ([runxin.h:46](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L46))
- **`set_regen_start_time_text(text_sensor::TextSensor *s)`** — — ([runxin.h:47](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L47))
- **`set_regen_stage_text(text_sensor::TextSensor *s)`** — — ([runxin.h:48](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L48))
- **`set_raw_text(text_sensor::TextSensor *s)`** — — ([runxin.h:49](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L49))
- **`set_regenerating_binary(binary_sensor::BinarySensor *s)`** — — ([runxin.h:51](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L51))
- **`set_keypad_locked_binary(binary_sensor::BinarySensor *s)`** — — ([runxin.h:52](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L52))
- **`set_menu_active_binary(binary_sensor::BinarySensor *s)`** — — ([runxin.h:53](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L53))
- **`set_data_ok_binary(binary_sensor::BinarySensor *s)`** — — ([runxin.h:54](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L54))
- **`get_setup_priority()`** — — ([runxin.h:59](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L59))
- **`lit_(uint8_t addr, uint8_t bit)`** — — ([runxin.h:74](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L74))

## `esphome/boilernaya/voda/oksidaizer.yaml`

### Разделы файла

- `esphome` — Логика водоподготовки на плате ОКСИДАЙЗЕРА (ESP32) — "мозг" системы. Подключается в water-fero.yaml строками: packages: voda: !include voda/oksidaizer.yaml Требует, чтобы в runxin: были заданы id датчиков (см. vstavka_oksidaizer.yaml). ([oksidaizer.yaml:8](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L8))
- `time` — — ([oksidaizer.yaml:16](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L16))
- `udp` — ---------------------------------------------------------------- связь с умягчителем ([oksidaizer.yaml:22](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L22))
- `packet_transport` — — ([oksidaizer.yaml:25](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L25))
- `sensor` — — ([oksidaizer.yaml:44](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L44))
- `binary_sensor` — — ([oksidaizer.yaml:122](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L122))
- `text_sensor` — — ([oksidaizer.yaml:141](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L141))
- `number` — ---------------------------------------------------------------- настройки (хранятся на плате) ([oksidaizer.yaml:149](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L149))
- `switch` — — ([oksidaizer.yaml:236](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L236))
- `button` — — ([oksidaizer.yaml:246](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L246))
- `interval` — ---------------------------------------------------------------- главный цикл ([oksidaizer.yaml:270](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L270))

### Периодические задачи

- каждые `5s` — — ([oksidaizer.yaml:271](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L271))

### Сущности в Home Assistant

| Имя | Тип | Комментарий | Строка |
|---|---|---|---|
| Salt level | template | ---- результаты (публикуются из interval ниже) | [oksidaizer.yaml:90](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L90) |
| Salt in tank | template |  | [oksidaizer.yaml:91](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L91) |
| Salt enough for | template |  | [oksidaizer.yaml:92](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L92) |
| Salt at last mark | template |  | [oksidaizer.yaml:93](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L93) |
| Softener regenerations since salt | template |  | [oksidaizer.yaml:94](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L94) |
| BB20 in used | template |  | [oksidaizer.yaml:95](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L95) |
| BB20 in left | template |  | [oksidaizer.yaml:96](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L96) |
| BB20 in days left | template |  | [oksidaizer.yaml:97](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L97) |
| BB20 in resource | template |  | [oksidaizer.yaml:98](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L98) |
| BB20 out used | template |  | [oksidaizer.yaml:99](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L99) |
| BB20 out left | template |  | [oksidaizer.yaml:100](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L100) |
| BB20 out days left | template |  | [oksidaizer.yaml:101](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L101) |
| BB20 out resource | template |  | [oksidaizer.yaml:102](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L102) |
| Oxidizer used 24h | template |  | [oksidaizer.yaml:103](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L103) |
| Softener used 24h | template |  | [oksidaizer.yaml:104](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L104) |
| Oxidizer resource | template |  | [oksidaizer.yaml:105](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L105) |
| Softener resource | template |  | [oksidaizer.yaml:106](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L106) |
| Oxidizer capacity | template |  | [oksidaizer.yaml:107](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L107) |
| Softener capacity | template |  | [oksidaizer.yaml:108](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L108) |
| Oxidizer days to regeneration | template |  | [oksidaizer.yaml:109](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L109) |
| Softener days to regeneration | template |  | [oksidaizer.yaml:110](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L110) |
| Oxidizer regeneration left | template |  | [oksidaizer.yaml:111](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L111) |
| Oxidizer regeneration progress | template |  | [oksidaizer.yaml:112](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L112) |
| Softener regeneration left | template |  | [oksidaizer.yaml:113](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L113) |
| Softener regeneration progress | template |  | [oksidaizer.yaml:114](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L114) |
| Bypass share | template |  | [oksidaizer.yaml:115](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L115) |
| Bypass 24h | template |  | [oksidaizer.yaml:116](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L116) |
| Septic total | template |  | [oksidaizer.yaml:117](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L117) |
| Septic 1h | template |  | [oksidaizer.yaml:118](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L118) |
| Septic 24h | template |  | [oksidaizer.yaml:119](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L119) |
| Septic today | template |  | [oksidaizer.yaml:120](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L120) |
| Softener board link |  |  | [oksidaizer.yaml:137](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L137) |
| Oxidizer next regeneration | template |  | [oksidaizer.yaml:142](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L142) |
| Softener next regeneration | template |  | [oksidaizer.yaml:143](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L143) |
| BB20 in replaced on | template |  | [oksidaizer.yaml:144](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L144) |
| BB20 out replaced on | template |  | [oksidaizer.yaml:145](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L145) |
| Alert | template |  | [oksidaizer.yaml:146](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L146) |
| Salt full tank | template |  | [oksidaizer.yaml:150](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L150) |
| Salt per regeneration | template |  | [oksidaizer.yaml:151](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L151) |
| Salt set now | template |  | [oksidaizer.yaml:154](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L154) |
| BB20 in resource m3 | template |  | [oksidaizer.yaml:165](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L165) |
| BB20 in resource days | template |  | [oksidaizer.yaml:166](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L166) |
| BB20 out resource m3 | template |  | [oksidaizer.yaml:167](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L167) |
| BB20 out resource days | template |  | [oksidaizer.yaml:168](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L168) |
| BB20 in set used | template |  | [oksidaizer.yaml:171](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L171) |
| BB20 out set used | template |  | [oksidaizer.yaml:184](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L184) |
| BB20 in set days used | template |  | [oksidaizer.yaml:197](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L197) |
| BB20 out set days used | template |  | [oksidaizer.yaml:210](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L210) |
| Oxidizer stage 2 | template |  | [oksidaizer.yaml:221](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L221) |
| Oxidizer stage 3 | template |  | [oksidaizer.yaml:222](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L222) |
| Oxidizer stage 4 | template |  | [oksidaizer.yaml:223](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L223) |
| Oxidizer stage 5 | template |  | [oksidaizer.yaml:224](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L224) |
| Softener stage 2 | template |  | [oksidaizer.yaml:225](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L225) |
| Softener stage 3 | template |  | [oksidaizer.yaml:226](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L226) |
| Softener stage 4 | template |  | [oksidaizer.yaml:227](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L227) |
| Softener stage 5 | template |  | [oksidaizer.yaml:228](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L228) |
| Oxidizer drain flow | template |  | [oksidaizer.yaml:229](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L229) |
| Bypass share setting | template |  | [oksidaizer.yaml:230](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L230) |
| Septic 1h warning | template |  | [oksidaizer.yaml:231](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L231) |
| Septic 1h maximum | template |  | [oksidaizer.yaml:232](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L232) |
| Septic 24h warning | template |  | [oksidaizer.yaml:233](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L233) |
| Septic 24h maximum | template |  | [oksidaizer.yaml:234](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L234) |
| Septic present | template |  | [oksidaizer.yaml:237](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L237) |
| Notify regeneration forecast | template | какие уведомления отправлять (септик включается переключателем "Septic present") | [oksidaizer.yaml:239](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L239) |
| Notify regeneration start end | template |  | [oksidaizer.yaml:240](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L240) |
| Notify salt | template |  | [oksidaizer.yaml:241](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L241) |
| Notify BB20 | template |  | [oksidaizer.yaml:242](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L242) |
| Notify valve link | template |  | [oksidaizer.yaml:243](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L243) |
| Notify resource exhausted | template |  | [oksidaizer.yaml:244](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L244) |
| Salt filled | template |  | [oksidaizer.yaml:248](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L248) |
| Test notification | template |  | [oksidaizer.yaml:253](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L253) |
| BB20 in replaced | template |  | [oksidaizer.yaml:259](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L259) |
| BB20 out replaced | template |  | [oksidaizer.yaml:264](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L264) |

## `esphome/boilernaya/voda/umiagchitel.yaml`

### Разделы файла

- `udp` — Плата УМЯГЧИТЕЛЯ (D1 mini): обмен данными с платой оксидайзера по сети, без HA. Если у умягчителя остаток 0 — его воду считаем по оксидайзеру. Подключается в water-softener.yaml строками: packages: voda: !include voda/umiagchitel.yaml Требует, чтобы в runxin: были заданы id датчиков (см. vstavka_umiagchitel.yaml). ([umiagchitel.yaml:9](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/umiagchitel.yaml#L9))
- `packet_transport` — — ([umiagchitel.yaml:12](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/umiagchitel.yaml#L12))
- `sensor` — — ([umiagchitel.yaml:33](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/umiagchitel.yaml#L33))
- `binary_sensor` — — ([umiagchitel.yaml:76](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/umiagchitel.yaml#L76))
- `interval` — — ([umiagchitel.yaml:95](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/umiagchitel.yaml#L95))

### Периодические задачи

- каждые `30s` — — ([umiagchitel.yaml:96](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/umiagchitel.yaml#L96))

### Сущности в Home Assistant

| Имя | Тип | Комментарий | Строка |
|---|---|---|---|
| Oxidizer board link |  |  | [umiagchitel.yaml:91](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/umiagchitel.yaml#L91) |

## `esphome/boilernaya/voda/voda_brain.h`

> ============================================================================ Логика водоподготовки на ESP32 (плата оксидайзера = "мозг"). Всё, что раньше считал Home Assistant: соль, BB20, ресурс и прогноз регенерации, байпас, септик, уведомления. HA только показывает и хранит историю. Состояние сохраняется во flash (NVS) и переживает отключения. ============================================================================

### Типы

- **`Persist`** — — ([voda_brain.h:23](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L23))
- **`In`** — — ([voda_brain.h:43](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L43))
- **`Out`** — — ([voda_brain.h:64](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L64))
- **`Brain`** — — ([voda_brain.h:80](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L80))
- **`Alert`** — — ([voda_brain.h:84](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L84))

### Поля (с комментариями)

| Тип | Поле | Что это | Строка |
|---|---|---|---|
| `Persist` | `float salt_mark_kg` | соли было при последней отметке | [voda_brain.h:25](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L25) |
| `Persist` | `int32_t regen_count` | регенераций умягчителя с отметки | [voda_brain.h:26](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L26) |
| `Persist` | `float bb_in_base` | счётчик оксидайзера в момент замены BB20 вход | [voda_brain.h:27](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L27) |
| `Persist` | `double septic_l` | всего ушло в септик, л | [voda_brain.h:31](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L31) |
| `Persist` | `float cap_ox` | ресурс между регенерациями, м³ | [voda_brain.h:32](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L32) |
| `Persist` | `uint32_t ring_hour` | epoch-час текущей ячейки почасовых колец | [voda_brain.h:34](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L34) |
| `Persist` | `float ox[24]` | расход по часам за сутки: оксидайзер | [voda_brain.h:36](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L36) |
| `Persist` | `float so[24]` | умягчитель | [voda_brain.h:37](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L37) |
| `Persist` | `float sep[24]` | септик, л | [voda_brain.h:40](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L40) |
| `Out` | `std::string bb_in_date, bb_out_date` | дата замены картриджа, ДД.ММ.ГГГГ | [voda_brain.h:77](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L77) |

### Функции

- **`setup()`** — — ([voda_brain.h:87](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L87))
- **`save(bool force = false)`** — — ([voda_brain.h:103](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L103))
- **`on_ox_delta(float d, const In &in)`** — ---------------- события от счётчиков ---------------- d — прирост счётчика оксидайзера (вся вода дома), м³ ([voda_brain.h:115](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L115))
- **`on_so_delta(float d, const In &in)`** — — ([voda_brain.h:132](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L132))
- **`salt_filled(float full)`** — ---------------- действия ---------------- ([voda_brain.h:148](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L148))
- **`salt_set_now(float kg)`** — — ([voda_brain.h:149](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L149))
- **`bb_replaced(bool in_side, float ox_total, uint32_t now)`** — — ([voda_brain.h:150](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L150))
- **`bb_set_used(bool in_side, float used, float ox_total)`** — — ([voda_brain.h:154](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L154))
- **`bb_set_days(bool in_side, float days, uint32_t now)`** — — ([voda_brain.h:158](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L158))
- **`test_alert()`** — — ([voda_brain.h:163](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L163))
- **`set_value(const std::string &k, float v)`** — перенос/правка внутреннего состояния (действие voda_set) ([voda_brain.h:165](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L165))
- **`tick(const In &in, Out &o)`** — ---------------- раз в несколько секунд ---------------- ([voda_brain.h:194](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L194))
- **`zero_(float r)`** — клапану надо досчитывать воду по второму (у него 0, у второго > 0, без регенераций) ([voda_brain.h:272](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L272))
- **`pos_(float r)`** — — ([voda_brain.h:273](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L273))
- **`ok_(const In &in)`** — — ([voda_brain.h:274](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L274))
- **`ox_external(const In &in)`** — — ([voda_brain.h:275](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L275))
- **`clamp_(float v, float lo, float hi)`** — — ([voda_brain.h:299](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L299))
- **`sum24_(const float *r)`** — — ([voda_brain.h:300](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L300))
- **`res_pct_(float rem, float cap)`** — — ([voda_brain.h:301](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L301))
- **`clean_(const In &in)`** — — ([voda_brain.h:306](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L306))
- **`rotate_(const In &in)`** — — ([voda_brain.h:308](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L308))
- **`sep_shift_(uint32_t ms)`** — — ([voda_brain.h:322](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L322))
- **`sep_add_min_(float l)`** — — ([voda_brain.h:330](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L330))
- **`sep_1h_(uint32_t ms)`** — — ([voda_brain.h:331](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L331))
- **`bb_(const In &in, bool in_side, float &used, float &left, float &days_left)`** — — ([voda_brain.h:333](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L333))
- **`next_regen_(const In &in, float rem, float used24, int start_min)`** — — ([voda_brain.h:348](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L348))
- **`iso_(uint32_t t)`** — — ([voda_brain.h:358](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L358))
- **`date_(uint32_t t)`** — — ([voda_brain.h:363](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L363))
- **`hhmm_(uint32_t t)`** — — ([voda_brain.h:367](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L367))
- **`regen_left_(bool regen, int st, float st_rem, const float *stages, float &left, fl)`** — — ([voda_brain.h:371](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L371))
- **`alert_(char cat, const std::string &title, const std::string &msg)`** — — ([voda_brain.h:381](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L381))
- **`regen_events_(const In &in, uint32_t ms)`** — — ([voda_brain.h:405](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L405))
- **`learn_capacity_(const In &in, uint32_t ms)`** — ресурс между регенерациями: остаток через минуту после регенерации, либо наибольший остаток ([voda_brain.h:410](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L410))
- **`notify_(const In &in, const Out &o, uint32_t ms, uint32_t ox_next, uint32_t so)`** — — ([voda_brain.h:420](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L420))
