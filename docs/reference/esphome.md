# Прошивки ESP (ESPHome): котельная и водоочистка — справочник по коду

_Сгенерировано `tools/gen_docs.py`. Ссылки ведут на строки в GitHub._

## `esphome/boilernaya/heating.yaml`

### Разделы файла

- `substitutions` — Бойлерная: контроллер отопления (ESP32-S3 + RP2040 по Modbus RTU) Пакет подключается из файла устройства, который создаёт приложение «Бойлерная»: substitutions: {device_name: termo2, friendly_name: Termo2} packages: {board: !include boilernaya/boards/esp32s3_supermini.yaml, boilernaya: !include boilernaya/heating.yaml} Секреты (secrets.yaml): wifi_ssid, wifi_password, boilernaya_heating_api_key, boilernaya_ap_password. Подробно: docs/04-esp-heating.md в репозитории. ([heating.yaml:10](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L10))
- `esphome` — — ([heating.yaml:23](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L23))
- `logger` — — ([heating.yaml:30](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L30))
- `api` — — ([heating.yaml:34](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L34))
- `ota` — — ([heating.yaml:38](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L38))
- `wifi` — — ([heating.yaml:41](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L41))
- `debug` — — ([heating.yaml:49](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L49))
- `uart` — — ([heating.yaml:52](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L52))
- `modbus` — — ([heating.yaml:58](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L58))
- `http_request` — Реальное время от Home Assistant - нужно RP2040 для расписания рециркуляции (без этого расписание работать не может). v3.9: скачивание прошивки RP2040 из HA (/config/www/rp2040) для обновления по воздуху ([heating.yaml:66](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L66))
- `time` — — ([heating.yaml:71](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L71))
- `globals` — ГЛОБАЛЫ ВАЖНО (архитектура): этот ESP32-S3 ничего не "хранит" в смысле настроек. Все g_zoneX_air/floor/... , g_boiler_temp и т.п. - это чистая ТЕЛЕМЕТРИЯ, которая каждый раз приходит заново от RP2040 и не должна переживать перезагрузку осмысленно (NAN/0 по умолчанию - это нормально). Блок g_echo_* - это "эхо" реальных настроек, которые сейчас применены на RP2040 (и хранятся там в EEPROM). ESP подтягивает их к себе ОДИН РАЗ после (пере)подключения (см. interval "синхронизация настроек" ниже) и дальше живёт локальными сущностями (number/select/switch/climate), которые редактирует пользователь - RP2040 читает их через REG_SET_*. ([heating.yaml:89](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L89))
- `modbus_server` — — ([heating.yaml:571](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L571))
- `sensor` — — ([heating.yaml:2215](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2215))
- `climate` — — ([heating.yaml:3016](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3016))
- `select` — — ([heating.yaml:3193](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3193))
- `number` — — ([heating.yaml:3307](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3307))
- `datetime` — НОВОЕ (п.2/п.4): расписание рециркуляции - обычные datetime-сущности, без restore_value - см. пояснение в шапке файла: настройки хранятся только на RP2040, ESP их лишь подтягивает при синхронизации. ([heating.yaml:3575](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3575))
- `switch` — — ([heating.yaml:3595](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3595))
- `button` — НОВОЕ: сброс накопленной энергии. Момент нажатия просто увеличивает локальный счётчик g_energy_reset_counter - RP2040 сам различает "реальное нажатие" (счётчик вырос) и "ESP перезагрузился" (счётчик обнулился) - см. EnergyMeter::handleResetRequest в energy_meter.cpp. ([heating.yaml:3639](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3639))
- `binary_sensor` — — ([heating.yaml:3741](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3741))
- `interval` — НОВОЕ: "блокировка" выбора режима зоны, если физически доступен только один из двух датчиков (воздух ИЛИ пол). ([heating.yaml:3918](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3918))
- `text_sensor` — НОВОЕ: наглядный индикатор фактически применённого режима по зоне ([heating.yaml:4106](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4106))
- `text` — v3.9: откуда ESP берёт файлы прошивки RP2040 (HA, папка /config/www/rp2040) ([heating.yaml:4557](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4557))
- `captive_portal` — — ([heating.yaml:4568](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4568))

### Регистры Modbus (ESP — сервер, RP2040 — мастер)

| Адрес | Назначение | Доступ RP | Строка |
|---|---|---|---|
| `0x0000` | ---- Уставки зон (читает RP2040) ---- | только чтение | [heating.yaml:576](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L576) |
| `0x0001` | — | только чтение | [heating.yaml:583](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L583) |
| `0x0002` | — | только чтение | [heating.yaml:590](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L590) |
| `0x0003` | — | только чтение | [heating.yaml:597](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L597) |
| `0x0004` | — | только чтение | [heating.yaml:604](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L604) |
| `0x0005` | — | только чтение | [heating.yaml:611](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L611) |
| `0x0006` | — | только чтение | [heating.yaml:618](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L618) |
| `0x0007` | Уставка бойлера / гистерезис (ОТКАЧЕНО обратно на одиночную уставку + отдельный number - двухточечный target_temperature_low/high не подошёл: HA показывает диапазонный слайдер ТОЛЬКО в режиме heat_cool, а наш термостат чисто HEAT - в итоге ни диапазона, ни обычной уставки не было видно вообще, плюс вылезал лишний пункт "охлаждение" в селекторе режима. См. number: "Бойлер: гистерезис" ниже. | только чтение | [heating.yaml:631](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L631) |
| `0x0008` | — | только чтение | [heating.yaml:638](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L638) |
| `0x0009` | Режим рециркуляции | только чтение | [heating.yaml:642](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L642) |
| `0x000A` | Импульсы рециркуляции | только чтение | [heating.yaml:646](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L646) |
| `0x000B` | — | только чтение | [heating.yaml:649](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L649) |
| `0x000C` | Расписание рециркуляции (часы*60 + минуты) | только чтение | [heating.yaml:653](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L653) |
| `0x000D` | — | только чтение | [heating.yaml:657](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L657) |
| `0x000E` | Включение отопления | только чтение | [heating.yaml:662](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L662) |
| `0x000F` | Сценарий | только чтение | [heating.yaml:666](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L666) |
| `0x0010` | Диагностика | только чтение | [heating.yaml:670](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L670) |
| `0x0011` | Режим бойлера (из preset) | только чтение | [heating.yaml:674](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L674) |
| `0x0012` | Режим регулирования по зонам (0=Воздух,1=Пол,2=Комбинированный) | только чтение | [heating.yaml:685](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L685) |
| `0x0013` | — | только чтение | [heating.yaml:696](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L696) |
| `0x0014` | — | только чтение | [heating.yaml:707](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L707) |
| `0x0015` | — | только чтение | [heating.yaml:718](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L718) |
| `0x0016` | — | только чтение | [heating.yaml:729](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L729) |
| `0x0017` | — | только чтение | [heating.yaml:740](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L740) |
| `0x0018` | — | только чтение | [heating.yaml:751](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L751) |
| `0x0019` | Текущее время от HA, минуты от полуночи (0..1439); 0xFFFF - нет времени | только чтение | [heating.yaml:763](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L763) |
| `0x001A` | ==== НОВОЕ: флаг синхронизации + ПИД зон ==== 0/1 - "я (ESP) подтянул к себе реальные настройки с RP2040, блоку REG_SET_* выше можно доверять". См. пояснение в шапке globals и в interval "синхронизация настроек" ниже. | только чтение | [heating.yaml:774](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L774) |
| `0x001B` | — | только чтение | [heating.yaml:777](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L777) |
| `0x001C` | — | только чтение | [heating.yaml:780](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L780) |
| `0x001D` | — | только чтение | [heating.yaml:783](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L783) |
| `0x001E` | — | только чтение | [heating.yaml:786](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L786) |
| `0x001F` | ==== НОВОЕ: косвенный счётчик энергии - что читает RP2040 ==== | только чтение | [heating.yaml:791](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L791) |
| `0x0020` | — | только чтение | [heating.yaml:794](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L794) |
| `0x0021` | — | только чтение | [heating.yaml:797](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L797) |
| `0x0022` | ==== НОВОЕ: команда назначения датчика - что читает RP2040 ==== | только чтение | [heating.yaml:802](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L802) |
| `0x0023` | — | только чтение | [heating.yaml:805](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L805) |
| `0x0024` | — | только чтение | [heating.yaml:808](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L808) |
| `0x0025` | — | только чтение | [heating.yaml:811](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L811) |
| `0x0026` | — | только чтение | [heating.yaml:814](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L814) |
| `0x0027` | — | только чтение | [heating.yaml:817](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L817) |
| `0x0028` | — | только чтение | [heating.yaml:820](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L820) |
| `0x0040` | ==== v3.4: КЛИМАТ - что читает RP2040 (REG_CSET_*, 0x0040..0x0049) ==== | только чтение | [heating.yaml:826](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L826) |
| `0x0041` | — | только чтение | [heating.yaml:829](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L829) |
| `0x0042` | — | только чтение | [heating.yaml:832](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L832) |
| `0x0043` | — | только чтение | [heating.yaml:835](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L835) |
| `0x0044` | — | только чтение | [heating.yaml:838](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L838) |
| `0x0045` | — | только чтение | [heating.yaml:841](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L841) |
| `0x0046` | — | только чтение | [heating.yaml:844](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L844) |
| `0x0047` | — | только чтение | [heating.yaml:847](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L847) |
| `0x0048` | — | только чтение | [heating.yaml:850](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L850) |
| `0x0049` | — | только чтение | [heating.yaml:853](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L853) |
| `0x004A` | v3.5: ограничение ГВС (1/0). 0xFFFF, пока ESP не подтянул эхо с RP - RP такое значение игнорирует. | только чтение | [heating.yaml:857](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L857) |
| `0x004B` | v6.5: прогноз - изменение уличной T, °C*10 (знаковое). 0x7FFF = нет/устарел. | только чтение | [heating.yaml:861](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L861) |
| `0x0052` | v6.5: ветер из HA: 0x0052 сейчас, 0x0053 через 2-5 ч (м/с*10, 0x7FFF = нет/устарел), 0x0054 поправка, °C на м/с *100 | только чтение | [heating.yaml:865](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L865) |
| `0x0053` | — | только чтение | [heating.yaml:868](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L868) |
| `0x0054` | — | только чтение | [heating.yaml:871](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L871) |
| `0x0500` | ==== v3.9: обновление прошивки RP2040 по воздуху ==== Кусок файла (RP читает): 0x0500 session, 0x0501-02 смещение, 0x0503 длина, 0x0504.. данные (64 слова) | только чтение | [heating.yaml:876](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L876) |
| `0x0501` | — | только чтение | [heating.yaml:879](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L879) |
| `0x0502` | — | только чтение | [heating.yaml:882](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L882) |
| `0x0503` | — | только чтение | [heating.yaml:885](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L885) |
| `0x0504` | — | только чтение | [heating.yaml:888](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L888) |
| `0x0505` | — | только чтение | [heating.yaml:891](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L891) |
| `0x0506` | — | только чтение | [heating.yaml:894](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L894) |
| `0x0507` | — | только чтение | [heating.yaml:897](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L897) |
| `0x0508` | — | только чтение | [heating.yaml:900](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L900) |
| `0x0509` | — | только чтение | [heating.yaml:903](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L903) |
| `0x050A` | — | только чтение | [heating.yaml:906](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L906) |
| `0x050B` | — | только чтение | [heating.yaml:909](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L909) |
| `0x050C` | — | только чтение | [heating.yaml:912](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L912) |
| `0x050D` | — | только чтение | [heating.yaml:915](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L915) |
| `0x050E` | — | только чтение | [heating.yaml:918](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L918) |
| `0x050F` | — | только чтение | [heating.yaml:921](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L921) |
| `0x0510` | — | только чтение | [heating.yaml:924](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L924) |
| `0x0511` | — | только чтение | [heating.yaml:927](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L927) |
| `0x0512` | — | только чтение | [heating.yaml:930](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L930) |
| `0x0513` | — | только чтение | [heating.yaml:933](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L933) |
| `0x0514` | — | только чтение | [heating.yaml:936](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L936) |
| `0x0515` | — | только чтение | [heating.yaml:939](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L939) |
| `0x0516` | — | только чтение | [heating.yaml:942](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L942) |
| `0x0517` | — | только чтение | [heating.yaml:945](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L945) |
| `0x0518` | — | только чтение | [heating.yaml:948](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L948) |
| `0x0519` | — | только чтение | [heating.yaml:951](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L951) |
| `0x051A` | — | только чтение | [heating.yaml:954](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L954) |
| `0x051B` | — | только чтение | [heating.yaml:957](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L957) |
| `0x051C` | — | только чтение | [heating.yaml:960](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L960) |
| `0x051D` | — | только чтение | [heating.yaml:963](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L963) |
| `0x051E` | — | только чтение | [heating.yaml:966](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L966) |
| `0x051F` | — | только чтение | [heating.yaml:969](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L969) |
| `0x0520` | — | только чтение | [heating.yaml:972](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L972) |
| `0x0521` | — | только чтение | [heating.yaml:975](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L975) |
| `0x0522` | — | только чтение | [heating.yaml:978](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L978) |
| `0x0523` | — | только чтение | [heating.yaml:981](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L981) |
| `0x0524` | — | только чтение | [heating.yaml:984](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L984) |
| `0x0525` | — | только чтение | [heating.yaml:987](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L987) |
| `0x0526` | — | только чтение | [heating.yaml:990](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L990) |
| `0x0527` | — | только чтение | [heating.yaml:993](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L993) |
| `0x0528` | — | только чтение | [heating.yaml:996](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L996) |
| `0x0529` | — | только чтение | [heating.yaml:999](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L999) |
| `0x052A` | — | только чтение | [heating.yaml:1002](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1002) |
| `0x052B` | — | только чтение | [heating.yaml:1005](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1005) |
| `0x052C` | — | только чтение | [heating.yaml:1008](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1008) |
| `0x052D` | — | только чтение | [heating.yaml:1011](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1011) |
| `0x052E` | — | только чтение | [heating.yaml:1014](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1014) |
| `0x052F` | — | только чтение | [heating.yaml:1017](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1017) |
| `0x0530` | — | только чтение | [heating.yaml:1020](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1020) |
| `0x0531` | — | только чтение | [heating.yaml:1023](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1023) |
| `0x0532` | — | только чтение | [heating.yaml:1026](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1026) |
| `0x0533` | — | только чтение | [heating.yaml:1029](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1029) |
| `0x0534` | — | только чтение | [heating.yaml:1032](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1032) |
| `0x0535` | — | только чтение | [heating.yaml:1035](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1035) |
| `0x0536` | — | только чтение | [heating.yaml:1038](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1038) |
| `0x0537` | — | только чтение | [heating.yaml:1041](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1041) |
| `0x0538` | — | только чтение | [heating.yaml:1044](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1044) |
| `0x0539` | — | только чтение | [heating.yaml:1047](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1047) |
| `0x053A` | — | только чтение | [heating.yaml:1050](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1050) |
| `0x053B` | — | только чтение | [heating.yaml:1053](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1053) |
| `0x053C` | — | только чтение | [heating.yaml:1056](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1056) |
| `0x053D` | — | только чтение | [heating.yaml:1059](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1059) |
| `0x053E` | — | только чтение | [heating.yaml:1062](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1062) |
| `0x053F` | — | только чтение | [heating.yaml:1065](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1065) |
| `0x0540` | — | только чтение | [heating.yaml:1068](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1068) |
| `0x0541` | — | только чтение | [heating.yaml:1071](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1071) |
| `0x0542` | — | только чтение | [heating.yaml:1074](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1074) |
| `0x0543` | — | только чтение | [heating.yaml:1077](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1077) |
| `0x0580` | Команда (RP читает): 0x0580 cmd (1=обновить, 2=отмена), 0x0581 session, 0x0582-83 размер, 0x0584-8B MD5 | только чтение | [heating.yaml:1081](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1081) |
| `0x0581` | — | только чтение | [heating.yaml:1084](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1084) |
| `0x0582` | — | только чтение | [heating.yaml:1087](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1087) |
| `0x0583` | — | только чтение | [heating.yaml:1090](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1090) |
| `0x0584` | — | только чтение | [heating.yaml:1093](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1093) |
| `0x0585` | — | только чтение | [heating.yaml:1096](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1096) |
| `0x0586` | — | только чтение | [heating.yaml:1099](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1099) |
| `0x0587` | — | только чтение | [heating.yaml:1102](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1102) |
| `0x0588` | — | только чтение | [heating.yaml:1105](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1105) |
| `0x0589` | — | только чтение | [heating.yaml:1108](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1108) |
| `0x058A` | — | только чтение | [heating.yaml:1111](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1111) |
| `0x058B` | — | чтение+запись | [heating.yaml:1114](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1114) |
| `0x0590` | Статус от RP (RP пишет): 0x0590-91 нужное смещение, 0x0592 состояние, 0x0593 ошибка, 0x0594 прогресс ‰, 0x0595 session, 0x0596 версия | чтение+запись | [heating.yaml:1118](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1118) |
| `0x0591` | — | чтение+запись | [heating.yaml:1122](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1122) |
| `0x0592` | — | чтение+запись | [heating.yaml:1136](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1136) |
| `0x0593` | — | чтение+запись | [heating.yaml:1140](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1140) |
| `0x0594` | — | чтение+запись | [heating.yaml:1144](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1144) |
| `0x0595` | — | чтение+запись | [heating.yaml:1148](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1148) |
| `0x0596` | — | чтение+запись | [heating.yaml:1152](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1152) |
| `0x05A0` | v3.12: команда «новые адреса/выводы» (RP читает): 0x05A0 счётчик нажатий, 0x05A1 адрес реле, 0x05A2 TX, 0x05A3 RX, 0x05A4 1-Wire | только чтение | [heating.yaml:1157](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1157) |
| `0x05A1` | — | только чтение | [heating.yaml:1160](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1160) |
| `0x05A2` | — | только чтение | [heating.yaml:1163](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1163) |
| `0x05A3` | — | только чтение | [heating.yaml:1166](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1166) |
| `0x05A4` | — | чтение+запись | [heating.yaml:1169](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1169) |
| `0x05B0` | v3.12: состояние от RP (RP пишет): магия 0xC1D0, адрес реле, адрес ESP, TX, RX, 1-Wire, состояние, результат | чтение+запись | [heating.yaml:1173](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1173) |
| `0x05B1` | — | чтение+запись | [heating.yaml:1177](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1177) |
| `0x05B2` | — | чтение+запись | [heating.yaml:1181](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1181) |
| `0x05B3` | — | чтение+запись | [heating.yaml:1185](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1185) |
| `0x05B4` | — | чтение+запись | [heating.yaml:1189](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1189) |
| `0x05B5` | — | чтение+запись | [heating.yaml:1193](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1193) |
| `0x05B6` | — | чтение+запись | [heating.yaml:1197](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1197) |
| `0x05B7` | — | чтение+запись | [heating.yaml:1201](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1201) |
| `0x004C` | v6.5: настройки прогноза/тревог из HA (хранятся на ESP), RP читает одним блоком | только чтение | [heating.yaml:1206](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1206) |
| `0x004D` | — | только чтение | [heating.yaml:1209](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1209) |
| `0x004E` | — | только чтение | [heating.yaml:1212](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1212) |
| `0x004F` | — | только чтение | [heating.yaml:1215](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1215) |
| `0x0050` | — | только чтение | [heating.yaml:1218](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1218) |
| `0x0051` | — | только чтение | [heating.yaml:1221](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1221) |
| `0x0060` | ==== v3.6: стерилизация - что читает RP2040 (REG_CSET3_*, 0x0060..0x0065) ==== Номер дня (дней с 1970-01-01, по местному времени HA) - RP считает по нему день недели. | только чтение | [heating.yaml:1226](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1226) |
| `0x0061` | 0xFFFF, пока ESP не подтянул эхо с RP - RP такое значение игнорирует | только чтение | [heating.yaml:1239](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1239) |
| `0x0062` | — | только чтение | [heating.yaml:1242](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1242) |
| `0x0063` | — | только чтение | [heating.yaml:1245](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1245) |
| `0x0064` | — | только чтение | [heating.yaml:1248](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1248) |
| `0x0065` | — | только чтение | [heating.yaml:1251](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1251) |
| `0x0100` | ---- Статус: температуры (пишет RP2040) ---- | чтение+запись | [heating.yaml:1256](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1256) |
| `0x0101` | — | чтение+запись | [heating.yaml:1260](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1260) |
| `0x0102` | — | чтение+запись | [heating.yaml:1264](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1264) |
| `0x0103` | — | чтение+запись | [heating.yaml:1268](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1268) |
| `0x0104` | — | чтение+запись | [heating.yaml:1272](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1272) |
| `0x0105` | — | чтение+запись | [heating.yaml:1276](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1276) |
| `0x0106` | — | чтение+запись | [heating.yaml:1280](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1280) |
| `0x0107` | — | чтение+запись | [heating.yaml:1284](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1284) |
| `0x0108` | — | чтение+запись | [heating.yaml:1288](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1288) |
| `0x0109` | — | чтение+запись | [heating.yaml:1292](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1292) |
| `0x010A` | — | чтение+запись | [heating.yaml:1296](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1296) |
| `0x010B` | — | чтение+запись | [heating.yaml:1300](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1300) |
| `0x010C` | — | чтение+запись | [heating.yaml:1304](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1304) |
| `0x010D` | — | чтение+запись | [heating.yaml:1308](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1308) |
| `0x010E` | — | чтение+запись | [heating.yaml:1312](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1312) |
| `0x010F` | — | чтение+запись | [heating.yaml:1316](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1316) |
| `0x0110` | — | чтение+запись | [heating.yaml:1320](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1320) |
| `0x0111` | — | чтение+запись | [heating.yaml:1324](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1324) |
| `0x0112` | — | чтение+запись | [heating.yaml:1328](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1328) |
| `0x0113` | — | чтение+запись | [heating.yaml:1332](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1332) |
| `0x0114` | — | чтение+запись | [heating.yaml:1336](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1336) |
| `0x0115` | — | чтение+запись | [heating.yaml:1340](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1340) |
| `0x0116` | — | чтение+запись | [heating.yaml:1344](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1344) |
| `0x0117` | — | чтение+запись | [heating.yaml:1348](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1348) |
| `0x0118` | — | чтение+запись | [heating.yaml:1352](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1352) |
| `0x0119` | — | чтение+запись | [heating.yaml:1356](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1356) |
| `0x011A` | — | чтение+запись | [heating.yaml:1360](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1360) |
| `0x011B` | — | чтение+запись | [heating.yaml:1364](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1364) |
| `0x011C` | — | чтение+запись | [heating.yaml:1368](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1368) |
| `0x011D` | — | чтение+запись | [heating.yaml:1372](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1372) |
| `0x011E` | — | чтение+запись | [heating.yaml:1376](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1376) |
| `0x011F` | — | чтение+запись | [heating.yaml:1380](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1380) |
| `0x0120` | — | чтение+запись | [heating.yaml:1384](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1384) |
| `0x0121` | — | чтение+запись | [heating.yaml:1388](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1388) |
| `0x0122` | ==== НОВОЕ: скважность ПИД по зонам (%*10) ==== | чтение+запись | [heating.yaml:1394](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1394) |
| `0x0123` | — | чтение+запись | [heating.yaml:1398](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1398) |
| `0x0124` | — | чтение+запись | [heating.yaml:1402](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1402) |
| `0x0125` | — | чтение+запись | [heating.yaml:1406](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1406) |
| `0x0126` | — | чтение+запись | [heating.yaml:1410](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1410) |
| `0x0127` | — | чтение+запись | [heating.yaml:1414](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1414) |
| `0x0128` | — | чтение+запись | [heating.yaml:1418](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1418) |
| `0x0129` | ==== НОВОЕ: эхо реально применённых настроек с RP2040 ==== | чтение+запись | [heating.yaml:1424](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1424) |
| `0x012A` | — | чтение+запись | [heating.yaml:1428](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1428) |
| `0x012B` | — | чтение+запись | [heating.yaml:1432](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1432) |
| `0x012C` | — | чтение+запись | [heating.yaml:1436](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1436) |
| `0x012D` | — | чтение+запись | [heating.yaml:1440](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1440) |
| `0x012E` | — | чтение+запись | [heating.yaml:1444](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1444) |
| `0x012F` | — | чтение+запись | [heating.yaml:1448](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1448) |
| `0x0130` | — | чтение+запись | [heating.yaml:1452](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1452) |
| `0x0131` | — | чтение+запись | [heating.yaml:1456](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1456) |
| `0x0132` | — | чтение+запись | [heating.yaml:1460](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1460) |
| `0x0133` | — | чтение+запись | [heating.yaml:1464](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1464) |
| `0x0134` | — | чтение+запись | [heating.yaml:1468](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1468) |
| `0x0135` | — | чтение+запись | [heating.yaml:1472](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1472) |
| `0x0136` | — | чтение+запись | [heating.yaml:1476](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1476) |
| `0x0137` | — | чтение+запись | [heating.yaml:1480](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1480) |
| `0x0138` | — | чтение+запись | [heating.yaml:1484](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1484) |
| `0x0139` | — | чтение+запись | [heating.yaml:1488](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1488) |
| `0x013A` | — | чтение+запись | [heating.yaml:1492](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1492) |
| `0x013B` | — | чтение+запись | [heating.yaml:1496](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1496) |
| `0x013C` | — | чтение+запись | [heating.yaml:1500](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1500) |
| `0x013D` | — | чтение+запись | [heating.yaml:1504](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1504) |
| `0x013E` | — | чтение+запись | [heating.yaml:1508](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1508) |
| `0x013F` | — | чтение+запись | [heating.yaml:1512](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1512) |
| `0x0140` | — | чтение+запись | [heating.yaml:1516](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1516) |
| `0x0141` | — | чтение+запись | [heating.yaml:1520](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1520) |
| `0x0142` | — | чтение+запись | [heating.yaml:1524](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1524) |
| `0x0143` | — | чтение+запись | [heating.yaml:1528](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1528) |
| `0x0144` | — | чтение+запись | [heating.yaml:1532](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1532) |
| `0x0145` | — | чтение+запись | [heating.yaml:1536](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1536) |
| `0x0146` | ==== НОВОЕ: эхо настроек счётчика энергии + сами накопленные значения (кВт·ч*10, 32 бита через low/high - как g_uptime) ==== | чтение+запись | [heating.yaml:1543](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1543) |
| `0x0147` | — | чтение+запись | [heating.yaml:1547](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1547) |
| `0x0148` | — | чтение+запись | [heating.yaml:1551](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1551) |
| `0x0149` | — | чтение+запись | [heating.yaml:1555](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1555) |
| `0x014A` | — | чтение+запись | [heating.yaml:1559](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1559) |
| `0x014B` | — | только чтение | [heating.yaml:1563](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1563) |
| `0x0200` | ==== НОВОЕ: блок про датчики (пишет RP2040 отдельной транзакцией раз в ~5 с или сразу после команды; 82 регистра 0x0200..0x0251) ==== | чтение+запись | [heating.yaml:1578](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1578) |
| `0x0201` | — | чтение+запись | [heating.yaml:1582](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1582) |
| `0x0202` | — | чтение+запись | [heating.yaml:1586](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1586) |
| `0x0203` | — | чтение+запись | [heating.yaml:1590](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1590) |
| `0x0204` | — | чтение+запись | [heating.yaml:1594](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1594) |
| `0x0205` | — | чтение+запись | [heating.yaml:1598](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1598) |
| `0x0206` | — | чтение+запись | [heating.yaml:1602](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1602) |
| `0x0207` | — | чтение+запись | [heating.yaml:1606](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1606) |
| `0x0208` | — | чтение+запись | [heating.yaml:1610](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1610) |
| `0x0209` | — | чтение+запись | [heating.yaml:1614](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1614) |
| `0x020A` | — | чтение+запись | [heating.yaml:1618](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1618) |
| `0x020B` | — | чтение+запись | [heating.yaml:1622](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1622) |
| `0x020C` | — | чтение+запись | [heating.yaml:1626](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1626) |
| `0x020D` | — | чтение+запись | [heating.yaml:1630](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1630) |
| `0x020E` | — | чтение+запись | [heating.yaml:1634](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1634) |
| `0x020F` | — | чтение+запись | [heating.yaml:1638](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1638) |
| `0x0210` | — | чтение+запись | [heating.yaml:1642](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1642) |
| `0x0211` | — | чтение+запись | [heating.yaml:1646](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1646) |
| `0x0212` | — | чтение+запись | [heating.yaml:1650](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1650) |
| `0x0213` | — | чтение+запись | [heating.yaml:1654](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1654) |
| `0x0214` | — | чтение+запись | [heating.yaml:1658](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1658) |
| `0x0215` | — | чтение+запись | [heating.yaml:1662](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1662) |
| `0x0216` | — | чтение+запись | [heating.yaml:1666](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1666) |
| `0x0217` | — | чтение+запись | [heating.yaml:1670](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1670) |
| `0x0218` | — | чтение+запись | [heating.yaml:1674](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1674) |
| `0x0219` | — | чтение+запись | [heating.yaml:1678](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1678) |
| `0x021A` | — | чтение+запись | [heating.yaml:1682](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1682) |
| `0x021B` | — | чтение+запись | [heating.yaml:1686](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1686) |
| `0x021C` | — | чтение+запись | [heating.yaml:1690](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1690) |
| `0x021D` | — | чтение+запись | [heating.yaml:1694](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1694) |
| `0x021E` | — | чтение+запись | [heating.yaml:1698](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1698) |
| `0x021F` | — | чтение+запись | [heating.yaml:1702](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1702) |
| `0x0220` | — | чтение+запись | [heating.yaml:1706](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1706) |
| `0x0221` | — | чтение+запись | [heating.yaml:1710](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1710) |
| `0x0222` | — | чтение+запись | [heating.yaml:1714](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1714) |
| `0x0223` | — | чтение+запись | [heating.yaml:1718](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1718) |
| `0x0224` | — | чтение+запись | [heating.yaml:1722](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1722) |
| `0x0225` | — | чтение+запись | [heating.yaml:1726](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1726) |
| `0x0226` | — | чтение+запись | [heating.yaml:1730](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1730) |
| `0x0227` | — | чтение+запись | [heating.yaml:1734](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1734) |
| `0x0228` | — | чтение+запись | [heating.yaml:1738](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1738) |
| `0x0229` | — | чтение+запись | [heating.yaml:1742](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1742) |
| `0x022A` | — | чтение+запись | [heating.yaml:1746](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1746) |
| `0x022B` | — | чтение+запись | [heating.yaml:1750](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1750) |
| `0x022C` | — | чтение+запись | [heating.yaml:1754](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1754) |
| `0x022D` | — | чтение+запись | [heating.yaml:1758](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1758) |
| `0x022E` | — | чтение+запись | [heating.yaml:1762](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1762) |
| `0x022F` | — | чтение+запись | [heating.yaml:1766](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1766) |
| `0x0230` | — | чтение+запись | [heating.yaml:1770](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1770) |
| `0x0231` | — | чтение+запись | [heating.yaml:1774](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1774) |
| `0x0232` | — | чтение+запись | [heating.yaml:1778](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1778) |
| `0x0233` | — | чтение+запись | [heating.yaml:1782](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1782) |
| `0x0234` | — | чтение+запись | [heating.yaml:1786](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1786) |
| `0x0235` | — | чтение+запись | [heating.yaml:1790](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1790) |
| `0x0236` | — | чтение+запись | [heating.yaml:1794](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1794) |
| `0x0237` | — | чтение+запись | [heating.yaml:1798](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1798) |
| `0x0238` | — | чтение+запись | [heating.yaml:1802](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1802) |
| `0x0239` | — | чтение+запись | [heating.yaml:1806](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1806) |
| `0x023A` | — | чтение+запись | [heating.yaml:1810](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1810) |
| `0x023B` | — | чтение+запись | [heating.yaml:1814](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1814) |
| `0x023C` | — | чтение+запись | [heating.yaml:1818](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1818) |
| `0x023D` | — | чтение+запись | [heating.yaml:1822](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1822) |
| `0x023E` | — | чтение+запись | [heating.yaml:1826](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1826) |
| `0x023F` | — | чтение+запись | [heating.yaml:1830](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1830) |
| `0x0240` | — | чтение+запись | [heating.yaml:1834](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1834) |
| `0x0241` | — | чтение+запись | [heating.yaml:1838](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1838) |
| `0x0242` | — | чтение+запись | [heating.yaml:1842](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1842) |
| `0x0243` | — | чтение+запись | [heating.yaml:1846](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1846) |
| `0x0244` | — | чтение+запись | [heating.yaml:1850](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1850) |
| `0x0245` | — | чтение+запись | [heating.yaml:1854](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1854) |
| `0x0246` | — | чтение+запись | [heating.yaml:1858](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1858) |
| `0x0247` | — | чтение+запись | [heating.yaml:1862](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1862) |
| `0x0248` | — | чтение+запись | [heating.yaml:1866](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1866) |
| `0x0249` | — | чтение+запись | [heating.yaml:1870](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1870) |
| `0x024A` | — | чтение+запись | [heating.yaml:1874](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1874) |
| `0x024B` | — | чтение+запись | [heating.yaml:1878](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1878) |
| `0x024C` | — | чтение+запись | [heating.yaml:1882](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1882) |
| `0x024D` | — | чтение+запись | [heating.yaml:1886](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1886) |
| `0x024E` | — | чтение+запись | [heating.yaml:1890](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1890) |
| `0x024F` | — | чтение+запись | [heating.yaml:1894](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1894) |
| `0x0250` | — | чтение+запись | [heating.yaml:1898](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1898) |
| `0x0251` | — | чтение+запись | [heating.yaml:1902](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1902) |
| `0x0252` | — | чтение+запись | [heating.yaml:1906](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1906) |
| `0x0253` | — | чтение+запись | [heating.yaml:1910](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1910) |
| `0x0254` | — | чтение+запись | [heating.yaml:1914](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1914) |
| `0x0255` | — | чтение+запись | [heating.yaml:1918](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1918) |
| `0x0300` | ==== v3.4: КЛИМАТ - статус от RP2040 (REG_CLIM_*, 0x0300..0x0334) ==== | чтение+запись | [heating.yaml:1924](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1924) |
| `0x0301` | — | чтение+запись | [heating.yaml:1928](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1928) |
| `0x0302` | — | чтение+запись | [heating.yaml:1932](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1932) |
| `0x0303` | — | чтение+запись | [heating.yaml:1936](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1936) |
| `0x0304` | — | чтение+запись | [heating.yaml:1940](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1940) |
| `0x0305` | — | чтение+запись | [heating.yaml:1944](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1944) |
| `0x0306` | — | чтение+запись | [heating.yaml:1948](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1948) |
| `0x0307` | — | чтение+запись | [heating.yaml:1952](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1952) |
| `0x0308` | — | чтение+запись | [heating.yaml:1956](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1956) |
| `0x0309` | — | чтение+запись | [heating.yaml:1960](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1960) |
| `0x030A` | — | чтение+запись | [heating.yaml:1964](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1964) |
| `0x030B` | — | чтение+запись | [heating.yaml:1968](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1968) |
| `0x030C` | — | чтение+запись | [heating.yaml:1972](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1972) |
| `0x030D` | — | чтение+запись | [heating.yaml:1976](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1976) |
| `0x030E` | — | чтение+запись | [heating.yaml:1980](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1980) |
| `0x030F` | — | чтение+запись | [heating.yaml:1984](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1984) |
| `0x0310` | — | чтение+запись | [heating.yaml:1988](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1988) |
| `0x0311` | — | чтение+запись | [heating.yaml:1992](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1992) |
| `0x0312` | — | чтение+запись | [heating.yaml:1996](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1996) |
| `0x0313` | — | чтение+запись | [heating.yaml:2000](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2000) |
| `0x0314` | — | чтение+запись | [heating.yaml:2004](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2004) |
| `0x0315` | — | чтение+запись | [heating.yaml:2008](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2008) |
| `0x0316` | — | чтение+запись | [heating.yaml:2012](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2012) |
| `0x0317` | — | чтение+запись | [heating.yaml:2016](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2016) |
| `0x0318` | — | чтение+запись | [heating.yaml:2020](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2020) |
| `0x0319` | — | чтение+запись | [heating.yaml:2024](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2024) |
| `0x031A` | — | чтение+запись | [heating.yaml:2028](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2028) |
| `0x031B` | — | чтение+запись | [heating.yaml:2032](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2032) |
| `0x031C` | — | чтение+запись | [heating.yaml:2036](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2036) |
| `0x031D` | — | чтение+запись | [heating.yaml:2040](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2040) |
| `0x031E` | — | чтение+запись | [heating.yaml:2044](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2044) |
| `0x031F` | — | чтение+запись | [heating.yaml:2048](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2048) |
| `0x0320` | — | чтение+запись | [heating.yaml:2052](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2052) |
| `0x0321` | — | чтение+запись | [heating.yaml:2056](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2056) |
| `0x0322` | — | чтение+запись | [heating.yaml:2060](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2060) |
| `0x0323` | — | чтение+запись | [heating.yaml:2064](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2064) |
| `0x0324` | — | чтение+запись | [heating.yaml:2068](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2068) |
| `0x0325` | — | чтение+запись | [heating.yaml:2072](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2072) |
| `0x0326` | — | чтение+запись | [heating.yaml:2076](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2076) |
| `0x0327` | — | чтение+запись | [heating.yaml:2080](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2080) |
| `0x0328` | — | чтение+запись | [heating.yaml:2084](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2084) |
| `0x0329` | — | чтение+запись | [heating.yaml:2088](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2088) |
| `0x032A` | — | чтение+запись | [heating.yaml:2092](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2092) |
| `0x032B` | — | чтение+запись | [heating.yaml:2096](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2096) |
| `0x032C` | — | чтение+запись | [heating.yaml:2100](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2100) |
| `0x032D` | — | чтение+запись | [heating.yaml:2104](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2104) |
| `0x032E` | — | чтение+запись | [heating.yaml:2108](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2108) |
| `0x032F` | — | чтение+запись | [heating.yaml:2112](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2112) |
| `0x0330` | — | чтение+запись | [heating.yaml:2116](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2116) |
| `0x0331` | — | чтение+запись | [heating.yaml:2120](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2120) |
| `0x0332` | — | чтение+запись | [heating.yaml:2124](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2124) |
| `0x0333` | — | чтение+запись | [heating.yaml:2128](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2128) |
| `0x0334` | — | чтение+запись | [heating.yaml:2132](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2132) |
| `0x0340` | ==== v3.5: статус ограничителя ГВС (REG_CLIM2_*, 0x0340..0x0344) ==== | чтение+запись | [heating.yaml:2138](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2138) |
| `0x0341` | — | чтение+запись | [heating.yaml:2142](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2142) |
| `0x0342` | — | чтение+запись | [heating.yaml:2146](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2146) |
| `0x0343` | — | чтение+запись | [heating.yaml:2150](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2150) |
| `0x0344` | — | чтение+запись | [heating.yaml:2154](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2154) |
| `0x0345` | v6.5: биты тревог от RP | чтение+запись | [heating.yaml:2159](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2159) |
| `0x0346` | v6.5: доверие к прогнозу %, общая мощность %*10, сдвиг Teff °C*10 (знаковый), число сравнений | чтение+запись | [heating.yaml:2164](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2164) |
| `0x0347` | — | чтение+запись | [heating.yaml:2168](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2168) |
| `0x0348` | — | чтение+запись | [heating.yaml:2172](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2172) |
| `0x0349` | — | чтение+запись | [heating.yaml:2176](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2176) |
| `0x0360` | ==== v3.6: статус стерилизации (REG_CLIM3_*, 0x0360..0x0367) ==== | чтение+запись | [heating.yaml:2182](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2182) |
| `0x0361` | — | чтение+запись | [heating.yaml:2186](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2186) |
| `0x0362` | — | чтение+запись | [heating.yaml:2190](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2190) |
| `0x0363` | — | чтение+запись | [heating.yaml:2194](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2194) |
| `0x0364` | — | чтение+запись | [heating.yaml:2198](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2198) |
| `0x0365` | — | чтение+запись | [heating.yaml:2202](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2202) |
| `0x0366` | — | чтение+запись | [heating.yaml:2206](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2206) |
| `0x0367` | — | чтение+запись | [heating.yaml:2210](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2210) |

### Периодические задачи

- каждые `100ms` — v3.9: подкачка кусков прошивки RP2040 из HA (работает только во время обновления) ([heating.yaml:3920](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3920))
- каждые `5s` — — ([heating.yaml:3964](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3964))
- каждые `1s` — ==== НОВОЕ (п.2/п.4): синхронизация настроек с RP2040 ==== Срабатывает РОВНО ОДИН РАЗ после (пере)подключения ESP - переносит реальные настройки, полученные от RP2040 (эхо REG_STAT_SET_*), в локальные HA-сущности. После этого локальные сущности становятся "живым" значением, которое дальше редактирует пользователь, а этот блок больше их не трогает (иначе будет выдёргивать значение из-под пальцев при перетаскивании слайдера). ([heating.yaml:3999](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3999))
- каждые `1s` — ==== v3.4: климат - РОВНО ОДИН РАЗ подтянуть эхо настроек с RP2040 ==== ([heating.yaml:4066](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4066))
- каждые `1s` — ==== v3.5: ограничитель ГВС - РОВНО ОДИН РАЗ подтянуть эхо настройки с RP2040 ==== ([heating.yaml:4081](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4081))
- каждые `1s` — ==== v3.6: стерилизация - РОВНО ОДИН РАЗ подтянуть эхо расписания с RP2040 ==== ([heating.yaml:4090](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4090))

### Сущности в Home Assistant

| Имя | Тип | Комментарий | Строка |
|---|---|---|---|
| HW6 RP: адрес платы гальваноразвязки | template |  | [heating.yaml:2218](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2218) |
| HW7 RP: адрес ESP на шине | template |  | [heating.yaml:2224](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2224) |
| HW8 RP: вывод RS-485 TX | template |  | [heating.yaml:2230](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2230) |
| HW9 RP: вывод RS-485 RX | template |  | [heating.yaml:2236](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2236) |
| HW10 RP: вывод датчиков DS18B20 | template |  | [heating.yaml:2242](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2242) |
| RP прошивка: прогресс обновления | template |  | [heating.yaml:2249](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2249) |
| Z1 Гостиная: температура | template |  | [heating.yaml:2257](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2257) |
| Z2 Спальня 1: температура | template |  | [heating.yaml:2264](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2264) |
| Z3 Спальня 2: температура | template |  | [heating.yaml:2271](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2271) |
| Z4 Кухня: температура | template |  | [heating.yaml:2278](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2278) |
| Z5 Санузел 1: температура | template |  | [heating.yaml:2285](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2285) |
| Z6 Санузел 2: температура | template |  | [heating.yaml:2292](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2292) |
| Z7 Прихожая: температура | template |  | [heating.yaml:2299](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2299) |
| Z1 Гостиная: температура воздуха | template |  | [heating.yaml:2306](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2306) |
| Z1 Гостиная: температура пола | template |  | [heating.yaml:2311](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2311) |
| Z7 Прихожая: температура воздуха | template |  | [heating.yaml:2316](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2316) |
| Z7 Прихожая: температура пола | template |  | [heating.yaml:2321](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2321) |
| Z2 Спальня 1: температура воздуха | template |  | [heating.yaml:2327](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2327) |
| Z2 Спальня 1: температура пола | template |  | [heating.yaml:2335](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2335) |
| Z3 Спальня 2: температура воздуха | template |  | [heating.yaml:2343](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2343) |
| Z3 Спальня 2: температура пола | template |  | [heating.yaml:2351](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2351) |
| Z4 Кухня: температура воздуха | template |  | [heating.yaml:2359](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2359) |
| Z4 Кухня: температура пола | template |  | [heating.yaml:2367](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2367) |
| Z5 Санузел 1: температура воздуха | template |  | [heating.yaml:2375](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2375) |
| Z5 Санузел 1: температура пола | template |  | [heating.yaml:2383](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2383) |
| Z6 Санузел 2: температура воздуха | template |  | [heating.yaml:2391](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2391) |
| Z6 Санузел 2: температура пола | template |  | [heating.yaml:2399](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2399) |
| Boiler Бойлер: температура | template |  | [heating.yaml:2407](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2407) |
| Подача (общая) | template |  | [heating.yaml:2413](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2413) |
| Обратка (общая) | template |  | [heating.yaml:2418](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2418) |
| Аптайм контроллера | template |  | [heating.yaml:2423](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2423) |
| ESP: аптайм | uptime |  | [heating.yaml:2432](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2432) |
| ESP: уровень сигнала Wi-Fi | wifi_signal |  | [heating.yaml:2434](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2434) |
| ESP free heap | debug |  | [heating.yaml:2438](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2438) |
| ESP max free block |  |  | [heating.yaml:2441](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2441) |
| ESP loop time |  |  | [heating.yaml:2444](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2444) |
| Z1 Гостиная: мощность нагрева 20 | template |  | [heating.yaml:2453](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2453) |
| Z2 Спальня 1: мощность нагрева 21 | template |  | [heating.yaml:2458](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2458) |
| Z3 Спальня 2: мощность нагрева 22 | template |  | [heating.yaml:2463](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2463) |
| Z4 Кухня: мощность нагрева 23 | template |  | [heating.yaml:2468](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2468) |
| Z5 Санузел 1: мощность нагрева 24 | template |  | [heating.yaml:2473](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2473) |
| Z6 Санузел 2: мощность нагрева 25 | template |  | [heating.yaml:2478](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2478) |
| Z7 Прихожая: мощность нагрева 26 | template |  | [heating.yaml:2483](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2483) |
| Энергия: отопление, кВт·ч 27 | template |  | [heating.yaml:2511](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2511) |
| Энергия: ГВС, кВт·ч 28 | template |  | [heating.yaml:2521](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2521) |
| Энергия: всего, кВт·ч 29 | template |  | [heating.yaml:2531](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2531) |
| Стоимость: отопление 30 | template |  | [heating.yaml:2548](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2548) |
| Стоимость: ГВС 31 | template |  | [heating.yaml:2557](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2557) |
| Стоимость: всего 32 | template |  | [heating.yaml:2566](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2566) |
| K1 Улица: температура | template |  | [heating.yaml:2582](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2582) |
| K2 Солнце: индекс | template |  | [heating.yaml:2593](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2593) |
| K3 Солнце: освещённость | template |  | [heating.yaml:2603](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2603) |
| K4 Дом: теряет сейчас | template |  | [heating.yaml:2615](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2615) |
| K5 Дом: коэффициент потерь | template |  | [heating.yaml:2626](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2626) |
| K6 Дом: потери за 24 ч (средние) | template |  | [heating.yaml:2636](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2636) |
| K7 Дом: тепла на отопление за 24 ч | template |  | [heating.yaml:2647](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2647) |
| K8 Дом: средняя температура | template |  | [heating.yaml:2657](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2657) |
| K20 Бойлер: доля времени ГВС за час | template |  | [heating.yaml:2668](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2668) |
| K21 Бойлер: сколько раз уступил отоплению | template |  | [heating.yaml:2678](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2678) |
| Прогноз 7: доверие, % | template |  | [heating.yaml:2688](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2688) |
| Прогноз 8: сравнений набрано | template |  | [heating.yaml:2699](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2699) |
| Мощность отопления 1: общая, % | template |  | [heating.yaml:2708](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2708) |
| Упреждение 2: сдвиг температуры, °C | template |  | [heating.yaml:2719](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2719) |
| K28 Стерилизация: дней с последней | template |  | [heating.yaml:2730](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2730) |
| K9 Климат: обучение | template |  | [heating.yaml:2740](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2740) |
| Z1 Гостиная: скорость изменения [dT] | template |  | [heating.yaml:2750](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2750) |
| Z1 Гостиная: прогноз температуры [Tpred] | template |  | [heating.yaml:2760](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2760) |
| Z1 Гостиная: подпитка по погоде [FF] | template |  | [heating.yaml:2770](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2770) |
| Z1 Гостиная: ожидаемый рост от солнца [SUN] | template |  | [heating.yaml:2779](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2779) |
| Z2 Спальня 1: скорость изменения [dT] | template |  | [heating.yaml:2788](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2788) |
| Z2 Спальня 1: прогноз температуры [Tpred] | template |  | [heating.yaml:2798](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2798) |
| Z2 Спальня 1: подпитка по погоде [FF] | template |  | [heating.yaml:2808](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2808) |
| Z2 Спальня 1: ожидаемый рост от солнца [SUN] | template |  | [heating.yaml:2817](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2817) |
| Z3 Спальня 2: скорость изменения [dT] | template |  | [heating.yaml:2826](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2826) |
| Z3 Спальня 2: прогноз температуры [Tpred] | template |  | [heating.yaml:2836](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2836) |
| Z3 Спальня 2: подпитка по погоде [FF] | template |  | [heating.yaml:2846](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2846) |
| Z3 Спальня 2: ожидаемый рост от солнца [SUN] | template |  | [heating.yaml:2855](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2855) |
| Z4 Кухня: скорость изменения [dT] | template |  | [heating.yaml:2864](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2864) |
| Z4 Кухня: прогноз температуры [Tpred] | template |  | [heating.yaml:2874](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2874) |
| Z4 Кухня: подпитка по погоде [FF] | template |  | [heating.yaml:2884](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2884) |
| Z4 Кухня: ожидаемый рост от солнца [SUN] | template |  | [heating.yaml:2893](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2893) |
| Z5 Санузел 1: скорость изменения [dT] | template |  | [heating.yaml:2902](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2902) |
| Z5 Санузел 1: прогноз температуры [Tpred] | template |  | [heating.yaml:2912](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2912) |
| Z5 Санузел 1: подпитка по погоде [FF] | template |  | [heating.yaml:2922](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2922) |
| Z5 Санузел 1: ожидаемый рост от солнца [SUN] | template |  | [heating.yaml:2931](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2931) |
| Z6 Санузел 2: скорость изменения [dT] | template |  | [heating.yaml:2940](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2940) |
| Z6 Санузел 2: прогноз температуры [Tpred] | template |  | [heating.yaml:2950](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2950) |
| Z6 Санузел 2: подпитка по погоде [FF] | template |  | [heating.yaml:2960](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2960) |
| Z6 Санузел 2: ожидаемый рост от солнца [SUN] | template |  | [heating.yaml:2969](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2969) |
| Z7 Прихожая: скорость изменения [dT] | template |  | [heating.yaml:2978](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2978) |
| Z7 Прихожая: прогноз температуры [Tpred] | template |  | [heating.yaml:2988](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2988) |
| Z7 Прихожая: подпитка по погоде [FF] | template |  | [heating.yaml:2998](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2998) |
| Z7 Прихожая: ожидаемый рост от солнца [SUN] | template |  | [heating.yaml:3007](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3007) |
| Z1 Гостиная | thermostat |  | [heating.yaml:3018](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3018) |
| Воздух |  |  | [heating.yaml:3029](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3029) |
| Пол |  |  | [heating.yaml:3032](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3032) |
| Комбинированный |  |  | [heating.yaml:3035](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3035) |
| Z2 Спальня 1 | thermostat |  | [heating.yaml:3039](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3039) |
| Воздух |  |  | [heating.yaml:3050](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3050) |
| Пол |  |  | [heating.yaml:3053](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3053) |
| Комбинированный |  |  | [heating.yaml:3056](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3056) |
| Z3 Спальня 2 | thermostat |  | [heating.yaml:3060](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3060) |
| Воздух |  |  | [heating.yaml:3071](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3071) |
| Пол |  |  | [heating.yaml:3074](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3074) |
| Комбинированный |  |  | [heating.yaml:3077](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3077) |
| Z4 Кухня | thermostat |  | [heating.yaml:3081](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3081) |
| Воздух |  |  | [heating.yaml:3092](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3092) |
| Пол |  |  | [heating.yaml:3095](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3095) |
| Комбинированный |  |  | [heating.yaml:3098](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3098) |
| Z5 Санузел 1 | thermostat |  | [heating.yaml:3102](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3102) |
| Воздух |  |  | [heating.yaml:3113](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3113) |
| Пол |  |  | [heating.yaml:3116](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3116) |
| Комбинированный |  |  | [heating.yaml:3119](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3119) |
| Z6 Санузел 2 | thermostat |  | [heating.yaml:3123](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3123) |
| Воздух |  |  | [heating.yaml:3134](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3134) |
| Пол |  |  | [heating.yaml:3137](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3137) |
| Комбинированный |  |  | [heating.yaml:3140](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3140) |
| Z7 Прихожая | thermostat |  | [heating.yaml:3144](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3144) |
| Воздух |  |  | [heating.yaml:3155](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3155) |
| Пол |  |  | [heating.yaml:3158](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3158) |
| Комбинированный |  |  | [heating.yaml:3161](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3161) |
| Boiler Бойлер | thermostat |  | [heating.yaml:3172](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3172) |
| Норма |  |  | [heating.yaml:3183](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3183) |
| Стерилизация |  |  | [heating.yaml:3186](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3186) |
| Эко |  |  | [heating.yaml:3189](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3189) |
| HW3 RP: новый вывод RS-485 TX | template |  | [heating.yaml:3196](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3196) |
| HW4 RP: новый вывод RS-485 RX | template |  | [heating.yaml:3203](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3203) |
| Рециркуляция: режим | template |  | [heating.yaml:3210](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3210) |
| Сценарий отопления | template |  | [heating.yaml:3221](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3221) |
| Счётчик энергии: мощность котла | template |  | [heating.yaml:3233](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3233) |
| SN Выбрать новый датчик | template |  | [heating.yaml:3243](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3243) |
| SN Назначить на слот | template |  | [heating.yaml:3255](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3255) |
| K10 Климат: режим | template |  | [heating.yaml:3275](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3275) |
| K11 Солнце: источник | template |  | [heating.yaml:3284](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3284) |
| K24 Стерилизация: день недели | template |  | [heating.yaml:3294](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3294) |
| HW1 RP: новый адрес платы гальваноразвязки | template |  | [heating.yaml:3310](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3310) |
| HW2 RP: новый вывод датчиков DS18B20 | template |  | [heating.yaml:3319](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3319) |
| HA 1: улица по погоде | template |  | [heating.yaml:3330](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3330) |
| HA 2: солнце сейчас | template |  | [heating.yaml:3341](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3341) |
| HA 3: солнце через час | template |  | [heating.yaml:3352](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3352) |
| Ветер 1: сейчас | template |  | [heating.yaml:3364](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3364) |
| Ветер 2: через 2–5 ч | template |  | [heating.yaml:3377](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3377) |
| Ветер 3: поправка температуры | template |  | [heating.yaml:3390](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3390) |
| Прогноз 1: вес, % | template |  | [heating.yaml:3400](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3400) |
| Прогноз 2: макс. изменение, °C | template |  | [heating.yaml:3410](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3410) |
| Тревога 3: бойлер холоднее, °C | template |  | [heating.yaml:3420](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3420) |
| Тревога 4: бойлер холодный дольше, мин | template |  | [heating.yaml:3430](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3430) |
| Тревога 5: зона ниже уставки на, °C | template |  | [heating.yaml:3440](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3440) |
| Тревога 6: зона ниже уставки дольше, мин | template |  | [heating.yaml:3450](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3450) |
| Прогноз dT улицы | template |  | [heating.yaml:3462](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3462) |
| Бойлер: гистерезис | template |  | [heating.yaml:3480](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3480) |
| Рециркуляция: длительность импульса | template |  | [heating.yaml:3489](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3489) |
| Рециркуляция: период | template |  | [heating.yaml:3498](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3498) |
| ПИД зон: Kp | template |  | [heating.yaml:3508](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3508) |
| ПИД зон: Ki | template |  | [heating.yaml:3516](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3516) |
| ПИД зон: Kd | template |  | [heating.yaml:3524](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3524) |
| ПИД зон: мин. скважность | template |  | [heating.yaml:3532](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3532) |
| Счётчик энергии: цена за кВт·ч | template |  | [heating.yaml:3543](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3543) |
| K12 Климат: горизонт прогноза | template |  | [heating.yaml:3554](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3554) |
| K13 Климат: вес подпитки по погоде | template |  | [heating.yaml:3563](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3563) |
| Рециркуляция: начало | template |  | [heating.yaml:3578](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3578) |
| Рециркуляция: конец | template |  | [heating.yaml:3584](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3584) |
| K25 Стерилизация: время начала | template |  | [heating.yaml:3590](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3590) |
| Отопление: общий выключатель | template |  | [heating.yaml:3597](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3597) |
| Диагностика: включена | template |  | [heating.yaml:3603](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3603) |
| K14 Климат: термоголовки установлены | template |  | [heating.yaml:3610](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3610) |
| K19 Бойлер: ограничение ГВС | template |  | [heating.yaml:3618](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3618) |
| K23 Стерилизация: раз в неделю | template |  | [heating.yaml:3627](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3627) |
| HW5 RP: применить адреса и выводы | template |  | [heating.yaml:3642](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3642) |
| RP прошивка: обновить | template |  | [heating.yaml:3649](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3649) |
| RP прошивка: отменить обновление | template |  | [heating.yaml:3686](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3686) |
| Счётчик энергии: сбросить | template |  | [heating.yaml:3692](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3692) |
| SN Назначить датчик | template |  | [heating.yaml:3700](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3700) |
| SN Освободить слот | template |  | [heating.yaml:3712](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3712) |
| K15 Климат: сбросить обучение | template |  | [heating.yaml:3724](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3724) |
| K26 Стерилизация: запустить сейчас | template |  | [heating.yaml:3730](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3730) |
| K27 Стерилизация: отменить | template |  | [heating.yaml:3735](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3735) |
| Тревога 1: нет горячей воды | template |  | [heating.yaml:3744](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3744) |
| Тревога 2: дом не прогревается | template |  | [heating.yaml:3749](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3749) |
| Насос: тёплый пол 1 | template |  | [heating.yaml:3755](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3755) |
| Насос: бойлер 2 | template |  | [heating.yaml:3760](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3760) |
| Насос: рециркуляция ГВС 3 | template |  | [heating.yaml:3765](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3765) |
| Бойлер: приоритет активен 4 | template |  | [heating.yaml:3770](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3770) |
| Бойлер: идёт зарядка 5 | template |  | [heating.yaml:3775](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3775) |
| Котёл: запрос тепла 6 | template |  | [heating.yaml:3780](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3780) |
| Связь: плата гальваноразвязки 7 | template |  | [heating.yaml:3785](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3785) |
| Связь: RP2040 8 | template |  | [heating.yaml:3791](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3791) |
| Бойлер: датчик неисправен 9 | template |  | [heating.yaml:3797](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3797) |
| Датчики подача-обратка 10 | template |  | [heating.yaml:3803](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3803) |
| Насос пола: неисправность 11 | template |  | [heating.yaml:3809](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3809) |
| Насос бойлера: неисправность 12 | template |  | [heating.yaml:3815](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3815) |
| Зона 1: неисправность 13 | template |  | [heating.yaml:3821](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3821) |
| Зона 2: неисправность 14 | template |  | [heating.yaml:3827](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3827) |
| Зона 3: неисправность 15 | template |  | [heating.yaml:3833](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3833) |
| Зона 4: неисправность 16 | template |  | [heating.yaml:3839](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3839) |
| Зона 5: неисправность 17 | template |  | [heating.yaml:3845](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3845) |
| Зона 6: неисправность 18 | template |  | [heating.yaml:3851](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3851) |
| Зона 7: неисправность 19 | template |  | [heating.yaml:3857](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3857) |
| Z1 Гостиная: реально греет 27 | template |  | [heating.yaml:3871](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3871) |
| Z2 Спальня 1: реально греет 28 | template |  | [heating.yaml:3874](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3874) |
| Z3 Спальня 2: реально греет 29 | template |  | [heating.yaml:3877](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3877) |
| Z4 Кухня: реально греет 30 | template |  | [heating.yaml:3880](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3880) |
| Z5 Санузел 1: реально греет 31 | template |  | [heating.yaml:3883](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3883) |
| Z6 Санузел 2: реально греет 32 | template |  | [heating.yaml:3886](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3886) |
| Z7 Прихожая: реально греет 33 | template |  | [heating.yaml:3889](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3889) |
| Настройки: эхо от RP2040 получено 34 | template |  | [heating.yaml:3910](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3910) |
| Настройки: применены на ESP 35 | template |  | [heating.yaml:3913](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3913) |
| HW11 RP: смена адресов и выводов | template |  | [heating.yaml:4109](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4109) |
| RP прошивка: версия | template |  | [heating.yaml:4126](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4126) |
| RP прошивка: файл в HA | template |  | [heating.yaml:4134](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4134) |
| RP прошивка: статус обновления | template |  | [heating.yaml:4142](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4142) |
| ESP reset reason | debug |  | [heating.yaml:4173](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4173) |
| Z1 Гостиная: применённый режим | template |  | [heating.yaml:4176](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4176) |
| Z2 Спальня 1: применённый режим | template |  | [heating.yaml:4182](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4182) |
| Z3 Спальня 2: применённый режим | template |  | [heating.yaml:4188](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4188) |
| Z4 Кухня: применённый режим | template |  | [heating.yaml:4194](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4194) |
| Z5 Санузел 1: применённый режим | template |  | [heating.yaml:4200](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4200) |
| Z6 Санузел 2: применённый режим | template |  | [heating.yaml:4206](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4206) |
| Z7 Прихожая: применённый режим | template |  | [heating.yaml:4212](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4212) |
| SN1 Новый датчик | template |  | [heating.yaml:4220](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4220) |
| SN2 Новый датчик | template |  | [heating.yaml:4235](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4235) |
| SN3 Новый датчик | template |  | [heating.yaml:4250](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4250) |
| SN4 Новый датчик | template |  | [heating.yaml:4265](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4265) |
| SN5 Новый датчик | template |  | [heating.yaml:4280](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4280) |
| SN6 Новый датчик | template |  | [heating.yaml:4295](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4295) |
| SN Результат команды | template |  | [heating.yaml:4310](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4310) |
| SN Найдено на шине | template |  | [heating.yaml:4328](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4328) |
| SL0 Гостиная: воздух | template |  | [heating.yaml:4336](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4336) |
| SL1 Гостиная: пол | template |  | [heating.yaml:4348](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4348) |
| SL2 Спальня 1: воздух | template |  | [heating.yaml:4360](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4360) |
| SL3 Спальня 2: воздух | template |  | [heating.yaml:4372](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4372) |
| SL4 Кухня: пол | template |  | [heating.yaml:4384](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4384) |
| SL5 Санузел 1: пол | template |  | [heating.yaml:4396](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4396) |
| SL6 Санузел 2: пол | template |  | [heating.yaml:4408](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4408) |
| SL7 Прихожая: воздух | template |  | [heating.yaml:4420](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4420) |
| SL8 Прихожая: пол | template |  | [heating.yaml:4432](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4432) |
| SL9 Бойлер | template |  | [heating.yaml:4444](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4444) |
| SL10 Подача | template |  | [heating.yaml:4456](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4456) |
| SL11 Обратка | template |  | [heating.yaml:4468](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4468) |
| SL12 Улица | template |  | [heating.yaml:4482](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4482) |
| K16 Улица: источник температуры | template |  | [heating.yaml:4494](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4494) |
| K17 Солнце: источник данных | template |  | [heating.yaml:4505](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4505) |
| K18 Дом: статус оценки потерь | template |  | [heating.yaml:4518](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4518) |
| K22 Бойлер: ограничитель ГВС | template |  | [heating.yaml:4530](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4530) |
| K29 Стерилизация: статус | template |  | [heating.yaml:4542](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4542) |
| RP прошивка: адрес файлов | template |  | [heating.yaml:4559](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4559) |

## `esphome/boilernaya/water-filter.yaml`

### Разделы файла

- `esphome` — — ([water-filter.yaml:16](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L16))
- `substitutions` — — ([water-filter.yaml:23](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L23))
- `logger` — — ([water-filter.yaml:26](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L26))
- `api` — — ([water-filter.yaml:29](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L29))
- `ota` — — ([water-filter.yaml:56](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L56))
- `wifi` — — ([water-filter.yaml:60](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L60))
- `external_components` — — ([water-filter.yaml:67](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L67))
- `runxin` — Имена на латинице: ESPHome строит из имени ASCII-идентификатор, и русские имена превращаются в одинаковые "____". Русские названия можно задать в HA: открыть сущность -> шестерёнка -> Название (entity_id не изменится). ([water-filter.yaml:76](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L76))
- `captive_portal` — — ([water-filter.yaml:127](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L127))
- `packages` — логика водоподготовки (соль, BB20, прогноз, байпас, септик, уведомления) ([water-filter.yaml:130](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L130))

### Сущности в Home Assistant

| Имя | Тип | Комментарий | Строка |
|---|---|---|---|
| Remaining volume |  |  | [water-filter.yaml:83](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L83) |
| Flow rate |  |  | [water-filter.yaml:85](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L85) |
| Water used |  |  | [water-filter.yaml:88](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L88) |
| Valve time |  |  | [water-filter.yaml:90](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L90) |
| Regeneration start time |  |  | [water-filter.yaml:93](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L93) |
| Regenerating |  |  | [water-filter.yaml:98](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L98) |
| Regeneration stage |  |  | [water-filter.yaml:100](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L100) |
| Regeneration stage number |  |  | [water-filter.yaml:103](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L103) |
| Stage remaining |  |  | [water-filter.yaml:106](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L106) |
| Display |  |  | [water-filter.yaml:110](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L110) |
| Screen mode |  |  | [water-filter.yaml:112](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L112) |
| Keypad locked |  |  | [water-filter.yaml:114](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L114) |
| Menu active |  |  | [water-filter.yaml:116](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L116) |
| Valve link |  |  | [water-filter.yaml:121](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L121) |
| Checksum errors |  |  | [water-filter.yaml:123](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L123) |
| Raw display data |  |  | [water-filter.yaml:125](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L125) |

## `esphome/boilernaya/water-softener.yaml`

### Разделы файла

- `esphome` — — ([water-softener.yaml:18](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L18))
- `substitutions` — — ([water-softener.yaml:25](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L25))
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

## `esphome/boilernaya/boards/d1_mini.yaml`

### Разделы файла

- `substitutions` — Плата: Wemos D1 mini (ESP8266), 4 МБ flash. Только для водоочистки: прошивке отопления не хватает памяти ESP8266. ([d1_mini.yaml:3](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/boards/d1_mini.yaml#L3))

## `esphome/boilernaya/boards/esp32c3_supermini.yaml`

### Разделы файла

- `substitutions` — Плата: ESP32-C3 Supermini, 4 МБ flash. ([esp32c3_supermini.yaml:2](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/boards/esp32c3_supermini.yaml#L2))

## `esphome/boilernaya/boards/esp32dev.yaml`

### Разделы файла

- `substitutions` — Плата: ESP32 DevKit (ESP32-WROOM-32, 30/38 выводов), 4 МБ flash. ([esp32dev.yaml:2](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/boards/esp32dev.yaml#L2))

## `esphome/boilernaya/boards/esp32s3_supermini.yaml`

### Разделы файла

- `substitutions` — Плата: ESP32-S3 Supermini (TENSTAR ROBOT и аналоги), 4 МБ flash. Подключается файлом устройства (его пишет приложение «Бойлерная»): packages: {board: !include boilernaya/boards/esp32s3_supermini.yaml, ...} Здесь только то, что зависит от платы: чип, фреймворк и номера выводов. ([esp32s3_supermini.yaml:5](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/boards/esp32s3_supermini.yaml#L5))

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
