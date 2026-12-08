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
- `modbus_server` — — ([heating.yaml:615](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L615))
- `sensor` — — ([heating.yaml:2929](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2929))
- `climate` — — ([heating.yaml:3810](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3810))
- `select` — — ([heating.yaml:3987](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3987))
- `number` — — ([heating.yaml:4107](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4107))
- `datetime` — НОВОЕ (п.2/п.4): расписание рециркуляции - обычные datetime-сущности, без restore_value - см. пояснение в шапке файла: настройки хранятся только на RP2040, ESP их лишь подтягивает при синхронизации. ([heating.yaml:4454](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4454))
- `switch` — — ([heating.yaml:4474](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4474))
- `script` — НОВОЕ: сброс накопленной энергии. Момент нажатия просто увеличивает локальный счётчик g_energy_reset_counter - RP2040 сам различает "реальное нажатие" (счётчик вырос) и "ESP перезагрузился" (счётчик обнулился) - см. EnergyMeter::handleResetRequest в energy_meter.cpp. ([heating.yaml:4518](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4518))
- `button` — — ([heating.yaml:4557](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4557))
- `binary_sensor` — — ([heating.yaml:4676](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4676))
- `interval` — НОВОЕ: "блокировка" выбора режима зоны, если физически доступен только один из двух датчиков (воздух ИЛИ пол). ([heating.yaml:4861](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4861))
- `text_sensor` — НОВОЕ: наглядный индикатор фактически применённого режима по зоне ([heating.yaml:5065](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5065))
- `text` — v3.9: откуда ESP берёт файлы прошивки RP2040 (HA, папка /config/www/rp2040) ([heating.yaml:5690](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5690))
- `captive_portal` — — ([heating.yaml:5721](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5721))

### Регистры Modbus (ESP — сервер, RP2040 — мастер)

| Адрес | Назначение | Доступ RP | Строка |
|---|---|---|---|
| `0x0000` | ---- Уставки зон (читает RP2040) ---- | только чтение | [heating.yaml:620](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L620) |
| `0x0001` | — | только чтение | [heating.yaml:627](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L627) |
| `0x0002` | — | только чтение | [heating.yaml:634](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L634) |
| `0x0003` | — | только чтение | [heating.yaml:641](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L641) |
| `0x0004` | — | только чтение | [heating.yaml:648](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L648) |
| `0x0005` | — | только чтение | [heating.yaml:655](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L655) |
| `0x0006` | — | только чтение | [heating.yaml:662](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L662) |
| `0x0007` | Уставка бойлера / гистерезис (ОТКАЧЕНО обратно на одиночную уставку + отдельный number - двухточечный target_temperature_low/high не подошёл: HA показывает диапазонный слайдер ТОЛЬКО в режиме heat_cool, а наш термостат чисто HEAT - в итоге ни диапазона, ни обычной уставки не было видно вообще, плюс вылезал лишний пункт "охлаждение" в селекторе режима. См. number: "Бойлер: гистерезис" ниже. | только чтение | [heating.yaml:675](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L675) |
| `0x0008` | — | только чтение | [heating.yaml:682](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L682) |
| `0x0009` | Режим рециркуляции | только чтение | [heating.yaml:686](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L686) |
| `0x000A` | Импульсы рециркуляции | только чтение | [heating.yaml:690](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L690) |
| `0x000B` | — | только чтение | [heating.yaml:693](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L693) |
| `0x000C` | Расписание рециркуляции (часы*60 + минуты) | только чтение | [heating.yaml:697](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L697) |
| `0x000D` | — | только чтение | [heating.yaml:701](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L701) |
| `0x000E` | Включение отопления | только чтение | [heating.yaml:706](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L706) |
| `0x000F` | Сценарий | только чтение | [heating.yaml:710](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L710) |
| `0x0010` | Диагностика | только чтение | [heating.yaml:714](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L714) |
| `0x0011` | Режим бойлера (из preset) | только чтение | [heating.yaml:718](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L718) |
| `0x0012` | Режим регулирования по зонам (0=Воздух,1=Пол,2=Комбинированный) | только чтение | [heating.yaml:729](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L729) |
| `0x0013` | — | только чтение | [heating.yaml:740](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L740) |
| `0x0014` | — | только чтение | [heating.yaml:751](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L751) |
| `0x0015` | — | только чтение | [heating.yaml:762](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L762) |
| `0x0016` | — | только чтение | [heating.yaml:773](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L773) |
| `0x0017` | — | только чтение | [heating.yaml:784](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L784) |
| `0x0018` | — | только чтение | [heating.yaml:795](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L795) |
| `0x0019` | Текущее время от HA, минуты от полуночи (0..1439); 0xFFFF - нет времени | только чтение | [heating.yaml:807](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L807) |
| `0x001A` | ==== НОВОЕ: флаг синхронизации + ПИД зон ==== 0/1 - "я (ESP) подтянул к себе реальные настройки с RP2040, блоку REG_SET_* выше можно доверять". См. пояснение в шапке globals и в interval "синхронизация настроек" ниже. | только чтение | [heating.yaml:818](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L818) |
| `0x001B` | — | только чтение | [heating.yaml:821](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L821) |
| `0x001C` | — | только чтение | [heating.yaml:824](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L824) |
| `0x001D` | — | только чтение | [heating.yaml:827](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L827) |
| `0x001E` | — | только чтение | [heating.yaml:830](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L830) |
| `0x001F` | ==== НОВОЕ: косвенный счётчик энергии - что читает RP2040 ==== | только чтение | [heating.yaml:835](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L835) |
| `0x0020` | — | только чтение | [heating.yaml:838](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L838) |
| `0x0021` | — | только чтение | [heating.yaml:841](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L841) |
| `0x0022` | ==== НОВОЕ: команда назначения датчика - что читает RP2040 ==== | только чтение | [heating.yaml:846](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L846) |
| `0x0023` | — | только чтение | [heating.yaml:849](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L849) |
| `0x0024` | — | только чтение | [heating.yaml:852](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L852) |
| `0x0025` | — | только чтение | [heating.yaml:855](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L855) |
| `0x0026` | — | только чтение | [heating.yaml:858](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L858) |
| `0x0027` | — | только чтение | [heating.yaml:861](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L861) |
| `0x0028` | — | только чтение | [heating.yaml:864](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L864) |
| `0x0040` | ==== v3.4: КЛИМАТ - что читает RP2040 (REG_CSET_*, 0x0040..0x0049) ==== | только чтение | [heating.yaml:870](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L870) |
| `0x0041` | — | только чтение | [heating.yaml:873](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L873) |
| `0x0042` | — | только чтение | [heating.yaml:876](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L876) |
| `0x0043` | — | только чтение | [heating.yaml:879](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L879) |
| `0x0044` | — | только чтение | [heating.yaml:882](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L882) |
| `0x0045` | — | только чтение | [heating.yaml:885](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L885) |
| `0x0046` | — | только чтение | [heating.yaml:888](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L888) |
| `0x0047` | — | только чтение | [heating.yaml:891](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L891) |
| `0x0048` | — | только чтение | [heating.yaml:894](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L894) |
| `0x0049` | — | только чтение | [heating.yaml:897](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L897) |
| `0x004A` | v3.5: ограничение ГВС (1/0). 0xFFFF, пока ESP не подтянул эхо с RP - RP такое значение игнорирует. | только чтение | [heating.yaml:901](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L901) |
| `0x004B` | v6.5: прогноз - изменение уличной T, °C*10 (знаковое). 0x7FFF = нет/устарел. | только чтение | [heating.yaml:905](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L905) |
| `0x0052` | v6.5: ветер из HA: 0x0052 сейчас, 0x0053 через 2-5 ч (м/с*10, 0x7FFF = нет/устарел), 0x0054 поправка, °C на м/с *100 | только чтение | [heating.yaml:909](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L909) |
| `0x0053` | — | только чтение | [heating.yaml:912](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L912) |
| `0x0054` | — | только чтение | [heating.yaml:915](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L915) |
| `0x0500` | ==== v3.9: обновление прошивки RP2040 по воздуху ==== Кусок файла (RP читает): 0x0500 session, 0x0501-02 смещение, 0x0503 длина, 0x0504.. данные (64 слова) | только чтение | [heating.yaml:920](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L920) |
| `0x0501` | — | только чтение | [heating.yaml:923](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L923) |
| `0x0502` | — | только чтение | [heating.yaml:926](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L926) |
| `0x0503` | — | только чтение | [heating.yaml:929](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L929) |
| `0x0504` | — | только чтение | [heating.yaml:932](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L932) |
| `0x0505` | — | только чтение | [heating.yaml:935](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L935) |
| `0x0506` | — | только чтение | [heating.yaml:938](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L938) |
| `0x0507` | — | только чтение | [heating.yaml:941](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L941) |
| `0x0508` | — | только чтение | [heating.yaml:944](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L944) |
| `0x0509` | — | только чтение | [heating.yaml:947](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L947) |
| `0x050A` | — | только чтение | [heating.yaml:950](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L950) |
| `0x050B` | — | только чтение | [heating.yaml:953](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L953) |
| `0x050C` | — | только чтение | [heating.yaml:956](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L956) |
| `0x050D` | — | только чтение | [heating.yaml:959](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L959) |
| `0x050E` | — | только чтение | [heating.yaml:962](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L962) |
| `0x050F` | — | только чтение | [heating.yaml:965](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L965) |
| `0x0510` | — | только чтение | [heating.yaml:968](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L968) |
| `0x0511` | — | только чтение | [heating.yaml:971](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L971) |
| `0x0512` | — | только чтение | [heating.yaml:974](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L974) |
| `0x0513` | — | только чтение | [heating.yaml:977](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L977) |
| `0x0514` | — | только чтение | [heating.yaml:980](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L980) |
| `0x0515` | — | только чтение | [heating.yaml:983](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L983) |
| `0x0516` | — | только чтение | [heating.yaml:986](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L986) |
| `0x0517` | — | только чтение | [heating.yaml:989](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L989) |
| `0x0518` | — | только чтение | [heating.yaml:992](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L992) |
| `0x0519` | — | только чтение | [heating.yaml:995](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L995) |
| `0x051A` | — | только чтение | [heating.yaml:998](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L998) |
| `0x051B` | — | только чтение | [heating.yaml:1001](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1001) |
| `0x051C` | — | только чтение | [heating.yaml:1004](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1004) |
| `0x051D` | — | только чтение | [heating.yaml:1007](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1007) |
| `0x051E` | — | только чтение | [heating.yaml:1010](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1010) |
| `0x051F` | — | только чтение | [heating.yaml:1013](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1013) |
| `0x0520` | — | только чтение | [heating.yaml:1016](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1016) |
| `0x0521` | — | только чтение | [heating.yaml:1019](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1019) |
| `0x0522` | — | только чтение | [heating.yaml:1022](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1022) |
| `0x0523` | — | только чтение | [heating.yaml:1025](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1025) |
| `0x0524` | — | только чтение | [heating.yaml:1028](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1028) |
| `0x0525` | — | только чтение | [heating.yaml:1031](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1031) |
| `0x0526` | — | только чтение | [heating.yaml:1034](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1034) |
| `0x0527` | — | только чтение | [heating.yaml:1037](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1037) |
| `0x0528` | — | только чтение | [heating.yaml:1040](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1040) |
| `0x0529` | — | только чтение | [heating.yaml:1043](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1043) |
| `0x052A` | — | только чтение | [heating.yaml:1046](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1046) |
| `0x052B` | — | только чтение | [heating.yaml:1049](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1049) |
| `0x052C` | — | только чтение | [heating.yaml:1052](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1052) |
| `0x052D` | — | только чтение | [heating.yaml:1055](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1055) |
| `0x052E` | — | только чтение | [heating.yaml:1058](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1058) |
| `0x052F` | — | только чтение | [heating.yaml:1061](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1061) |
| `0x0530` | — | только чтение | [heating.yaml:1064](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1064) |
| `0x0531` | — | только чтение | [heating.yaml:1067](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1067) |
| `0x0532` | — | только чтение | [heating.yaml:1070](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1070) |
| `0x0533` | — | только чтение | [heating.yaml:1073](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1073) |
| `0x0534` | — | только чтение | [heating.yaml:1076](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1076) |
| `0x0535` | — | только чтение | [heating.yaml:1079](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1079) |
| `0x0536` | — | только чтение | [heating.yaml:1082](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1082) |
| `0x0537` | — | только чтение | [heating.yaml:1085](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1085) |
| `0x0538` | — | только чтение | [heating.yaml:1088](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1088) |
| `0x0539` | — | только чтение | [heating.yaml:1091](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1091) |
| `0x053A` | — | только чтение | [heating.yaml:1094](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1094) |
| `0x053B` | — | только чтение | [heating.yaml:1097](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1097) |
| `0x053C` | — | только чтение | [heating.yaml:1100](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1100) |
| `0x053D` | — | только чтение | [heating.yaml:1103](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1103) |
| `0x053E` | — | только чтение | [heating.yaml:1106](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1106) |
| `0x053F` | — | только чтение | [heating.yaml:1109](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1109) |
| `0x0540` | — | только чтение | [heating.yaml:1112](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1112) |
| `0x0541` | — | только чтение | [heating.yaml:1115](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1115) |
| `0x0542` | — | только чтение | [heating.yaml:1118](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1118) |
| `0x0543` | — | только чтение | [heating.yaml:1121](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1121) |
| `0x0580` | Команда (RP читает): 0x0580 cmd (1=обновить, 2=отмена), 0x0581 session, 0x0582-83 размер, 0x0584-8B MD5 | только чтение | [heating.yaml:1125](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1125) |
| `0x0581` | — | только чтение | [heating.yaml:1128](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1128) |
| `0x0582` | — | только чтение | [heating.yaml:1131](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1131) |
| `0x0583` | — | только чтение | [heating.yaml:1134](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1134) |
| `0x0584` | — | только чтение | [heating.yaml:1137](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1137) |
| `0x0585` | — | только чтение | [heating.yaml:1140](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1140) |
| `0x0586` | — | только чтение | [heating.yaml:1143](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1143) |
| `0x0587` | — | только чтение | [heating.yaml:1146](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1146) |
| `0x0588` | — | только чтение | [heating.yaml:1149](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1149) |
| `0x0589` | — | только чтение | [heating.yaml:1152](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1152) |
| `0x058A` | — | только чтение | [heating.yaml:1155](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1155) |
| `0x058B` | — | только чтение | [heating.yaml:1158](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1158) |
| `0x058C` | v3.16: кому прошивка (0 - модуль логики, иначе адрес модуля на шине; RP 7.3+) | чтение+запись | [heating.yaml:1162](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1162) |
| `0x0590` | Статус от RP (RP пишет): 0x0590-91 нужное смещение, 0x0592 состояние, 0x0593 ошибка, 0x0594 прогресс ‰, 0x0595 session, 0x0596 версия | чтение+запись | [heating.yaml:1166](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1166) |
| `0x0591` | — | чтение+запись | [heating.yaml:1170](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1170) |
| `0x0592` | — | чтение+запись | [heating.yaml:1184](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1184) |
| `0x0593` | — | чтение+запись | [heating.yaml:1188](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1188) |
| `0x0594` | — | чтение+запись | [heating.yaml:1192](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1192) |
| `0x0595` | — | чтение+запись | [heating.yaml:1196](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1196) |
| `0x0596` | — | чтение+запись | [heating.yaml:1200](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1200) |
| `0x05A0` | v3.12: команда «новые адреса/выводы» (RP читает): 0x05A0 счётчик нажатий, 0x05A1 адрес реле, 0x05A2 TX, 0x05A3 RX, 0x05A4 1-Wire | только чтение | [heating.yaml:1205](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1205) |
| `0x05A1` | — | только чтение | [heating.yaml:1208](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1208) |
| `0x05A2` | — | только чтение | [heating.yaml:1211](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1211) |
| `0x05A3` | — | только чтение | [heating.yaml:1214](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1214) |
| `0x05A4` | — | чтение+запись | [heating.yaml:1217](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1217) |
| `0x05B0` | v3.12: состояние от RP (RP пишет): магия 0xC1D0, адрес реле, адрес ESP, TX, RX, 1-Wire, состояние, результат | чтение+запись | [heating.yaml:1221](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1221) |
| `0x05B1` | — | чтение+запись | [heating.yaml:1225](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1225) |
| `0x05B2` | — | чтение+запись | [heating.yaml:1229](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1229) |
| `0x05B3` | — | чтение+запись | [heating.yaml:1233](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1233) |
| `0x05B4` | — | чтение+запись | [heating.yaml:1237](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1237) |
| `0x05B5` | — | чтение+запись | [heating.yaml:1241](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1241) |
| `0x05B6` | — | чтение+запись | [heating.yaml:1245](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1245) |
| `0x05B7` | — | чтение+запись | [heating.yaml:1249](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1249) |
| `0x05C0` | v3.14: карта выходов: команда (RP читает) 0x05C0 счётчик, 0x05C1..0x05CD выходы функций, 0x05CE тип платы, 0x05CF тип клапана | только чтение | [heating.yaml:1254](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1254) |
| `0x05C1` | — | только чтение | [heating.yaml:1257](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1257) |
| `0x05C2` | — | только чтение | [heating.yaml:1260](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1260) |
| `0x05C3` | — | только чтение | [heating.yaml:1263](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1263) |
| `0x05C4` | — | только чтение | [heating.yaml:1266](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1266) |
| `0x05C5` | — | только чтение | [heating.yaml:1269](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1269) |
| `0x05C6` | — | только чтение | [heating.yaml:1272](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1272) |
| `0x05C7` | — | только чтение | [heating.yaml:1275](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1275) |
| `0x05C8` | — | только чтение | [heating.yaml:1278](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1278) |
| `0x05C9` | — | только чтение | [heating.yaml:1281](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1281) |
| `0x05CA` | — | только чтение | [heating.yaml:1284](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1284) |
| `0x05CB` | — | только чтение | [heating.yaml:1287](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1287) |
| `0x05CC` | — | только чтение | [heating.yaml:1290](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1290) |
| `0x05CD` | — | только чтение | [heating.yaml:1293](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1293) |
| `0x05CE` | — | только чтение | [heating.yaml:1296](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1296) |
| `0x05CF` | — | чтение+запись | [heating.yaml:1299](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1299) |
| `0x05D0` | v3.14: карта выходов: состояние (RP пишет) 0x05D0 магия 0x0C7A, 0x05D1 результат, 0x05D2..0x05DE выходы, 0x05DF тип платы, 0x05E0 тип клапана | чтение+запись | [heating.yaml:1303](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1303) |
| `0x05D1` | — | чтение+запись | [heating.yaml:1307](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1307) |
| `0x05D2` | — | чтение+запись | [heating.yaml:1311](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1311) |
| `0x05D3` | — | чтение+запись | [heating.yaml:1315](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1315) |
| `0x05D4` | — | чтение+запись | [heating.yaml:1319](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1319) |
| `0x05D5` | — | чтение+запись | [heating.yaml:1323](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1323) |
| `0x05D6` | — | чтение+запись | [heating.yaml:1327](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1327) |
| `0x05D7` | — | чтение+запись | [heating.yaml:1331](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1331) |
| `0x05D8` | — | чтение+запись | [heating.yaml:1335](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1335) |
| `0x05D9` | — | чтение+запись | [heating.yaml:1339](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1339) |
| `0x05DA` | — | чтение+запись | [heating.yaml:1343](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1343) |
| `0x05DB` | — | чтение+запись | [heating.yaml:1347](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1347) |
| `0x05DC` | — | чтение+запись | [heating.yaml:1351](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1351) |
| `0x05DD` | — | чтение+запись | [heating.yaml:1355](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1355) |
| `0x05DE` | — | чтение+запись | [heating.yaml:1359](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1359) |
| `0x05DF` | — | чтение+запись | [heating.yaml:1363](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1363) |
| `0x05E0` | — | чтение+запись | [heating.yaml:1367](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1367) |
| `0x05F0` | v3.14: входы термостатов зон (RP читает 0x05F0..), их эхо (RP пишет 0x05E1..), изменения с экрана (RP пишет 0x05F8..) | только чтение | [heating.yaml:1372](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1372) |
| `0x05F1` | — | только чтение | [heating.yaml:1375](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1375) |
| `0x05F2` | — | только чтение | [heating.yaml:1378](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1378) |
| `0x05F3` | — | только чтение | [heating.yaml:1381](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1381) |
| `0x05F4` | — | только чтение | [heating.yaml:1384](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1384) |
| `0x05F5` | — | только чтение | [heating.yaml:1387](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1387) |
| `0x05F6` | — | чтение+запись | [heating.yaml:1390](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1390) |
| `0x05E1` | — | чтение+запись | [heating.yaml:1393](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1393) |
| `0x05E2` | — | чтение+запись | [heating.yaml:1397](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1397) |
| `0x05E3` | — | чтение+запись | [heating.yaml:1401](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1401) |
| `0x05E4` | — | чтение+запись | [heating.yaml:1405](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1405) |
| `0x05E5` | — | чтение+запись | [heating.yaml:1409](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1409) |
| `0x05E6` | — | чтение+запись | [heating.yaml:1413](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1413) |
| `0x05E7` | — | чтение+запись | [heating.yaml:1417](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1417) |
| `0x05F8` | — | чтение+запись | [heating.yaml:1421](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1421) |
| `0x05F9` | — | чтение+запись | [heating.yaml:1425](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1425) |
| `0x05FA` | — | чтение+запись | [heating.yaml:1429](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1429) |
| `0x05FB` | — | только чтение | [heating.yaml:1433](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1433) |
| `0x0610` | v3.15: котёл и учёт энергии: команда (RP читает) 0x0610 счётчик, 0x0611..0x0617 топливо, управление, учёт, Pmin×10, Pmax×10, загрузка %, k×1000 | только чтение | [heating.yaml:1437](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1437) |
| `0x0611` | — | только чтение | [heating.yaml:1440](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1440) |
| `0x0612` | — | только чтение | [heating.yaml:1443](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1443) |
| `0x0613` | — | только чтение | [heating.yaml:1446](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1446) |
| `0x0614` | — | только чтение | [heating.yaml:1449](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1449) |
| `0x0615` | — | только чтение | [heating.yaml:1452](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1452) |
| `0x0616` | — | только чтение | [heating.yaml:1455](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1455) |
| `0x0617` | — | чтение+запись | [heating.yaml:1458](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1458) |
| `0x0618` | v3.15: котёл: состояние (RP пишет) 0x0618 магия 0xB01A ... (см. boiler_cfg.h) | чтение+запись | [heating.yaml:1462](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1462) |
| `0x0619` | — | чтение+запись | [heating.yaml:1466](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1466) |
| `0x061A` | — | чтение+запись | [heating.yaml:1470](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1470) |
| `0x061B` | — | чтение+запись | [heating.yaml:1474](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1474) |
| `0x061C` | — | чтение+запись | [heating.yaml:1478](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1478) |
| `0x061D` | — | чтение+запись | [heating.yaml:1482](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1482) |
| `0x061E` | — | чтение+запись | [heating.yaml:1486](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1486) |
| `0x061F` | — | чтение+запись | [heating.yaml:1490](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1490) |
| `0x0620` | — | чтение+запись | [heating.yaml:1494](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1494) |
| `0x0621` | — | чтение+запись | [heating.yaml:1498](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1498) |
| `0x0622` | — | чтение+запись | [heating.yaml:1502](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1502) |
| `0x0623` | — | чтение+запись | [heating.yaml:1506](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1506) |
| `0x0624` | — | чтение+запись | [heating.yaml:1510](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1510) |
| `0x0625` | — | чтение+запись | [heating.yaml:1514](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1514) |
| `0x0626` | — | чтение+запись | [heating.yaml:1518](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1518) |
| `0x0627` | — | чтение+запись | [heating.yaml:1522](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1522) |
| `0x0628` | — | чтение+запись | [heating.yaml:1526](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1526) |
| `0x0629` | — | чтение+запись | [heating.yaml:1530](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1530) |
| `0x062A` | — | чтение+запись | [heating.yaml:1534](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1534) |
| `0x062B` | — | чтение+запись | [heating.yaml:1538](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1538) |
| `0x062C` | — | чтение+запись | [heating.yaml:1542](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1542) |
| `0x0640` | v3.16: таблица модулей (RP пишет): 16 строк × (адрес, тип, версия, флаги) | чтение+запись | [heating.yaml:1547](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1547) |
| `0x0641` | — | чтение+запись | [heating.yaml:1551](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1551) |
| `0x0642` | — | чтение+запись | [heating.yaml:1555](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1555) |
| `0x0643` | — | чтение+запись | [heating.yaml:1559](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1559) |
| `0x0644` | — | чтение+запись | [heating.yaml:1563](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1563) |
| `0x0645` | — | чтение+запись | [heating.yaml:1567](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1567) |
| `0x0646` | — | чтение+запись | [heating.yaml:1571](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1571) |
| `0x0647` | — | чтение+запись | [heating.yaml:1575](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1575) |
| `0x0648` | — | чтение+запись | [heating.yaml:1579](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1579) |
| `0x0649` | — | чтение+запись | [heating.yaml:1583](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1583) |
| `0x064A` | — | чтение+запись | [heating.yaml:1587](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1587) |
| `0x064B` | — | чтение+запись | [heating.yaml:1591](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1591) |
| `0x064C` | — | чтение+запись | [heating.yaml:1595](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1595) |
| `0x064D` | — | чтение+запись | [heating.yaml:1599](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1599) |
| `0x064E` | — | чтение+запись | [heating.yaml:1603](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1603) |
| `0x064F` | — | чтение+запись | [heating.yaml:1607](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1607) |
| `0x0650` | — | чтение+запись | [heating.yaml:1611](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1611) |
| `0x0651` | — | чтение+запись | [heating.yaml:1615](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1615) |
| `0x0652` | — | чтение+запись | [heating.yaml:1619](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1619) |
| `0x0653` | — | чтение+запись | [heating.yaml:1623](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1623) |
| `0x0654` | — | чтение+запись | [heating.yaml:1627](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1627) |
| `0x0655` | — | чтение+запись | [heating.yaml:1631](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1631) |
| `0x0656` | — | чтение+запись | [heating.yaml:1635](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1635) |
| `0x0657` | — | чтение+запись | [heating.yaml:1639](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1639) |
| `0x0658` | — | чтение+запись | [heating.yaml:1643](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1643) |
| `0x0659` | — | чтение+запись | [heating.yaml:1647](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1647) |
| `0x065A` | — | чтение+запись | [heating.yaml:1651](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1651) |
| `0x065B` | — | чтение+запись | [heating.yaml:1655](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1655) |
| `0x065C` | — | чтение+запись | [heating.yaml:1659](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1659) |
| `0x065D` | — | чтение+запись | [heating.yaml:1663](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1663) |
| `0x065E` | — | чтение+запись | [heating.yaml:1667](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1667) |
| `0x065F` | — | чтение+запись | [heating.yaml:1671](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1671) |
| `0x0660` | — | чтение+запись | [heating.yaml:1675](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1675) |
| `0x0661` | — | чтение+запись | [heating.yaml:1679](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1679) |
| `0x0662` | — | чтение+запись | [heating.yaml:1683](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1683) |
| `0x0663` | — | чтение+запись | [heating.yaml:1687](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1687) |
| `0x0664` | — | чтение+запись | [heating.yaml:1691](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1691) |
| `0x0665` | — | чтение+запись | [heating.yaml:1695](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1695) |
| `0x0666` | — | чтение+запись | [heating.yaml:1699](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1699) |
| `0x0667` | — | чтение+запись | [heating.yaml:1703](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1703) |
| `0x0668` | — | чтение+запись | [heating.yaml:1707](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1707) |
| `0x0669` | — | чтение+запись | [heating.yaml:1711](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1711) |
| `0x066A` | — | чтение+запись | [heating.yaml:1715](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1715) |
| `0x066B` | — | чтение+запись | [heating.yaml:1719](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1719) |
| `0x066C` | — | чтение+запись | [heating.yaml:1723](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1723) |
| `0x066D` | — | чтение+запись | [heating.yaml:1727](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1727) |
| `0x066E` | — | чтение+запись | [heating.yaml:1731](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1731) |
| `0x066F` | — | чтение+запись | [heating.yaml:1735](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1735) |
| `0x0670` | — | чтение+запись | [heating.yaml:1739](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1739) |
| `0x0671` | — | чтение+запись | [heating.yaml:1743](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1743) |
| `0x0672` | — | чтение+запись | [heating.yaml:1747](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1747) |
| `0x0673` | — | чтение+запись | [heating.yaml:1751](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1751) |
| `0x0674` | — | чтение+запись | [heating.yaml:1755](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1755) |
| `0x0675` | — | чтение+запись | [heating.yaml:1759](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1759) |
| `0x0676` | — | чтение+запись | [heating.yaml:1763](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1763) |
| `0x0677` | — | чтение+запись | [heating.yaml:1767](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1767) |
| `0x0678` | — | чтение+запись | [heating.yaml:1771](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1771) |
| `0x0679` | — | чтение+запись | [heating.yaml:1775](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1775) |
| `0x067A` | — | чтение+запись | [heating.yaml:1779](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1779) |
| `0x067B` | — | чтение+запись | [heating.yaml:1783](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1783) |
| `0x067C` | — | чтение+запись | [heating.yaml:1787](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1787) |
| `0x067D` | — | чтение+запись | [heating.yaml:1791](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1791) |
| `0x067E` | — | чтение+запись | [heating.yaml:1795](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1795) |
| `0x067F` | — | чтение+запись | [heating.yaml:1799](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1799) |
| `0x0690` | v3.19: фазы сети (V целые, A ×10; 0x7FFF - нет или старше 15 мин) - читает модуль логики 7.7 | только чтение | [heating.yaml:1804](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1804) |
| `0x0691` | — | только чтение | [heating.yaml:1807](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1807) |
| `0x0692` | — | только чтение | [heating.yaml:1810](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1810) |
| `0x0693` | — | только чтение | [heating.yaml:1813](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1813) |
| `0x0694` | — | только чтение | [heating.yaml:1816](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1816) |
| `0x0695` | — | чтение+запись | [heating.yaml:1819](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1819) |
| `0x0270` | v3.18: слоты 13..18 (у каждой зоны и воздух, и пол; RP 7.3 классическая / 7.6 модульная) | чтение+запись | [heating.yaml:1823](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1823) |
| `0x0271` | — | чтение+запись | [heating.yaml:1827](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1827) |
| `0x0272` | — | чтение+запись | [heating.yaml:1831](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1831) |
| `0x0273` | — | чтение+запись | [heating.yaml:1835](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1835) |
| `0x0274` | — | чтение+запись | [heating.yaml:1839](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1839) |
| `0x0275` | — | чтение+запись | [heating.yaml:1843](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1843) |
| `0x0276` | — | чтение+запись | [heating.yaml:1847](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1847) |
| `0x0277` | — | чтение+запись | [heating.yaml:1851](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1851) |
| `0x0278` | — | чтение+запись | [heating.yaml:1855](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1855) |
| `0x0279` | — | чтение+запись | [heating.yaml:1859](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1859) |
| `0x027A` | — | чтение+запись | [heating.yaml:1863](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1863) |
| `0x027B` | — | чтение+запись | [heating.yaml:1867](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1867) |
| `0x027C` | — | чтение+запись | [heating.yaml:1871](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1871) |
| `0x027D` | — | чтение+запись | [heating.yaml:1875](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1875) |
| `0x027E` | — | чтение+запись | [heating.yaml:1879](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1879) |
| `0x027F` | — | чтение+запись | [heating.yaml:1883](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1883) |
| `0x0280` | — | чтение+запись | [heating.yaml:1887](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1887) |
| `0x0281` | — | чтение+запись | [heating.yaml:1891](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1891) |
| `0x0282` | — | чтение+запись | [heating.yaml:1895](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1895) |
| `0x0283` | — | чтение+запись | [heating.yaml:1899](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1899) |
| `0x0284` | — | чтение+запись | [heating.yaml:1903](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1903) |
| `0x0285` | — | чтение+запись | [heating.yaml:1907](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1907) |
| `0x0286` | — | чтение+запись | [heating.yaml:1911](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1911) |
| `0x0287` | — | чтение+запись | [heating.yaml:1915](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1915) |
| `0x004C` | v6.5: настройки прогноза/тревог из HA (хранятся на ESP), RP читает одним блоком | только чтение | [heating.yaml:1920](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1920) |
| `0x004D` | — | только чтение | [heating.yaml:1923](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1923) |
| `0x004E` | — | только чтение | [heating.yaml:1926](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1926) |
| `0x004F` | — | только чтение | [heating.yaml:1929](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1929) |
| `0x0050` | — | только чтение | [heating.yaml:1932](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1932) |
| `0x0051` | — | только чтение | [heating.yaml:1935](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1935) |
| `0x0060` | ==== v3.6: стерилизация - что читает RP2040 (REG_CSET3_*, 0x0060..0x0065) ==== Номер дня (дней с 1970-01-01, по местному времени HA) - RP считает по нему день недели. | только чтение | [heating.yaml:1940](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1940) |
| `0x0061` | 0xFFFF, пока ESP не подтянул эхо с RP - RP такое значение игнорирует | только чтение | [heating.yaml:1953](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1953) |
| `0x0062` | — | только чтение | [heating.yaml:1956](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1956) |
| `0x0063` | — | только чтение | [heating.yaml:1959](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1959) |
| `0x0064` | — | только чтение | [heating.yaml:1962](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1962) |
| `0x0065` | — | только чтение | [heating.yaml:1965](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1965) |
| `0x0100` | ---- Статус: температуры (пишет RP2040) ---- | чтение+запись | [heating.yaml:1970](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1970) |
| `0x0101` | — | чтение+запись | [heating.yaml:1974](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1974) |
| `0x0102` | — | чтение+запись | [heating.yaml:1978](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1978) |
| `0x0103` | — | чтение+запись | [heating.yaml:1982](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1982) |
| `0x0104` | — | чтение+запись | [heating.yaml:1986](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1986) |
| `0x0105` | — | чтение+запись | [heating.yaml:1990](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1990) |
| `0x0106` | — | чтение+запись | [heating.yaml:1994](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1994) |
| `0x0107` | — | чтение+запись | [heating.yaml:1998](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L1998) |
| `0x0108` | — | чтение+запись | [heating.yaml:2002](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2002) |
| `0x0109` | — | чтение+запись | [heating.yaml:2006](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2006) |
| `0x010A` | — | чтение+запись | [heating.yaml:2010](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2010) |
| `0x010B` | — | чтение+запись | [heating.yaml:2014](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2014) |
| `0x010C` | — | чтение+запись | [heating.yaml:2018](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2018) |
| `0x010D` | — | чтение+запись | [heating.yaml:2022](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2022) |
| `0x010E` | — | чтение+запись | [heating.yaml:2026](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2026) |
| `0x010F` | — | чтение+запись | [heating.yaml:2030](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2030) |
| `0x0110` | — | чтение+запись | [heating.yaml:2034](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2034) |
| `0x0111` | — | чтение+запись | [heating.yaml:2038](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2038) |
| `0x0112` | — | чтение+запись | [heating.yaml:2042](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2042) |
| `0x0113` | — | чтение+запись | [heating.yaml:2046](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2046) |
| `0x0114` | — | чтение+запись | [heating.yaml:2050](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2050) |
| `0x0115` | — | чтение+запись | [heating.yaml:2054](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2054) |
| `0x0116` | — | чтение+запись | [heating.yaml:2058](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2058) |
| `0x0117` | — | чтение+запись | [heating.yaml:2062](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2062) |
| `0x0118` | — | чтение+запись | [heating.yaml:2066](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2066) |
| `0x0119` | — | чтение+запись | [heating.yaml:2070](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2070) |
| `0x011A` | — | чтение+запись | [heating.yaml:2074](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2074) |
| `0x011B` | — | чтение+запись | [heating.yaml:2078](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2078) |
| `0x011C` | — | чтение+запись | [heating.yaml:2082](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2082) |
| `0x011D` | — | чтение+запись | [heating.yaml:2086](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2086) |
| `0x011E` | — | чтение+запись | [heating.yaml:2090](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2090) |
| `0x011F` | — | чтение+запись | [heating.yaml:2094](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2094) |
| `0x0120` | — | чтение+запись | [heating.yaml:2098](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2098) |
| `0x0121` | — | чтение+запись | [heating.yaml:2102](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2102) |
| `0x0122` | ==== НОВОЕ: скважность ПИД по зонам (%*10) ==== | чтение+запись | [heating.yaml:2108](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2108) |
| `0x0123` | — | чтение+запись | [heating.yaml:2112](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2112) |
| `0x0124` | — | чтение+запись | [heating.yaml:2116](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2116) |
| `0x0125` | — | чтение+запись | [heating.yaml:2120](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2120) |
| `0x0126` | — | чтение+запись | [heating.yaml:2124](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2124) |
| `0x0127` | — | чтение+запись | [heating.yaml:2128](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2128) |
| `0x0128` | — | чтение+запись | [heating.yaml:2132](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2132) |
| `0x0129` | ==== НОВОЕ: эхо реально применённых настроек с RP2040 ==== | чтение+запись | [heating.yaml:2138](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2138) |
| `0x012A` | — | чтение+запись | [heating.yaml:2142](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2142) |
| `0x012B` | — | чтение+запись | [heating.yaml:2146](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2146) |
| `0x012C` | — | чтение+запись | [heating.yaml:2150](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2150) |
| `0x012D` | — | чтение+запись | [heating.yaml:2154](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2154) |
| `0x012E` | — | чтение+запись | [heating.yaml:2158](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2158) |
| `0x012F` | — | чтение+запись | [heating.yaml:2162](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2162) |
| `0x0130` | — | чтение+запись | [heating.yaml:2166](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2166) |
| `0x0131` | — | чтение+запись | [heating.yaml:2170](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2170) |
| `0x0132` | — | чтение+запись | [heating.yaml:2174](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2174) |
| `0x0133` | — | чтение+запись | [heating.yaml:2178](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2178) |
| `0x0134` | — | чтение+запись | [heating.yaml:2182](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2182) |
| `0x0135` | — | чтение+запись | [heating.yaml:2186](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2186) |
| `0x0136` | — | чтение+запись | [heating.yaml:2190](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2190) |
| `0x0137` | — | чтение+запись | [heating.yaml:2194](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2194) |
| `0x0138` | — | чтение+запись | [heating.yaml:2198](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2198) |
| `0x0139` | — | чтение+запись | [heating.yaml:2202](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2202) |
| `0x013A` | — | чтение+запись | [heating.yaml:2206](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2206) |
| `0x013B` | — | чтение+запись | [heating.yaml:2210](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2210) |
| `0x013C` | — | чтение+запись | [heating.yaml:2214](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2214) |
| `0x013D` | — | чтение+запись | [heating.yaml:2218](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2218) |
| `0x013E` | — | чтение+запись | [heating.yaml:2222](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2222) |
| `0x013F` | — | чтение+запись | [heating.yaml:2226](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2226) |
| `0x0140` | — | чтение+запись | [heating.yaml:2230](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2230) |
| `0x0141` | — | чтение+запись | [heating.yaml:2234](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2234) |
| `0x0142` | — | чтение+запись | [heating.yaml:2238](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2238) |
| `0x0143` | — | чтение+запись | [heating.yaml:2242](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2242) |
| `0x0144` | — | чтение+запись | [heating.yaml:2246](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2246) |
| `0x0145` | — | чтение+запись | [heating.yaml:2250](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2250) |
| `0x0146` | ==== НОВОЕ: эхо настроек счётчика энергии + сами накопленные значения (кВт·ч*10, 32 бита через low/high - как g_uptime) ==== | чтение+запись | [heating.yaml:2257](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2257) |
| `0x0147` | — | чтение+запись | [heating.yaml:2261](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2261) |
| `0x0148` | — | чтение+запись | [heating.yaml:2265](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2265) |
| `0x0149` | — | чтение+запись | [heating.yaml:2269](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2269) |
| `0x014A` | — | чтение+запись | [heating.yaml:2273](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2273) |
| `0x014B` | — | только чтение | [heating.yaml:2277](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2277) |
| `0x0200` | ==== НОВОЕ: блок про датчики (пишет RP2040 отдельной транзакцией раз в ~5 с или сразу после команды; 82 регистра 0x0200..0x0251) ==== | чтение+запись | [heating.yaml:2292](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2292) |
| `0x0201` | — | чтение+запись | [heating.yaml:2296](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2296) |
| `0x0202` | — | чтение+запись | [heating.yaml:2300](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2300) |
| `0x0203` | — | чтение+запись | [heating.yaml:2304](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2304) |
| `0x0204` | — | чтение+запись | [heating.yaml:2308](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2308) |
| `0x0205` | — | чтение+запись | [heating.yaml:2312](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2312) |
| `0x0206` | — | чтение+запись | [heating.yaml:2316](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2316) |
| `0x0207` | — | чтение+запись | [heating.yaml:2320](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2320) |
| `0x0208` | — | чтение+запись | [heating.yaml:2324](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2324) |
| `0x0209` | — | чтение+запись | [heating.yaml:2328](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2328) |
| `0x020A` | — | чтение+запись | [heating.yaml:2332](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2332) |
| `0x020B` | — | чтение+запись | [heating.yaml:2336](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2336) |
| `0x020C` | — | чтение+запись | [heating.yaml:2340](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2340) |
| `0x020D` | — | чтение+запись | [heating.yaml:2344](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2344) |
| `0x020E` | — | чтение+запись | [heating.yaml:2348](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2348) |
| `0x020F` | — | чтение+запись | [heating.yaml:2352](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2352) |
| `0x0210` | — | чтение+запись | [heating.yaml:2356](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2356) |
| `0x0211` | — | чтение+запись | [heating.yaml:2360](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2360) |
| `0x0212` | — | чтение+запись | [heating.yaml:2364](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2364) |
| `0x0213` | — | чтение+запись | [heating.yaml:2368](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2368) |
| `0x0214` | — | чтение+запись | [heating.yaml:2372](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2372) |
| `0x0215` | — | чтение+запись | [heating.yaml:2376](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2376) |
| `0x0216` | — | чтение+запись | [heating.yaml:2380](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2380) |
| `0x0217` | — | чтение+запись | [heating.yaml:2384](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2384) |
| `0x0218` | — | чтение+запись | [heating.yaml:2388](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2388) |
| `0x0219` | — | чтение+запись | [heating.yaml:2392](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2392) |
| `0x021A` | — | чтение+запись | [heating.yaml:2396](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2396) |
| `0x021B` | — | чтение+запись | [heating.yaml:2400](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2400) |
| `0x021C` | — | чтение+запись | [heating.yaml:2404](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2404) |
| `0x021D` | — | чтение+запись | [heating.yaml:2408](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2408) |
| `0x021E` | — | чтение+запись | [heating.yaml:2412](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2412) |
| `0x021F` | — | чтение+запись | [heating.yaml:2416](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2416) |
| `0x0220` | — | чтение+запись | [heating.yaml:2420](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2420) |
| `0x0221` | — | чтение+запись | [heating.yaml:2424](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2424) |
| `0x0222` | — | чтение+запись | [heating.yaml:2428](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2428) |
| `0x0223` | — | чтение+запись | [heating.yaml:2432](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2432) |
| `0x0224` | — | чтение+запись | [heating.yaml:2436](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2436) |
| `0x0225` | — | чтение+запись | [heating.yaml:2440](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2440) |
| `0x0226` | — | чтение+запись | [heating.yaml:2444](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2444) |
| `0x0227` | — | чтение+запись | [heating.yaml:2448](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2448) |
| `0x0228` | — | чтение+запись | [heating.yaml:2452](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2452) |
| `0x0229` | — | чтение+запись | [heating.yaml:2456](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2456) |
| `0x022A` | — | чтение+запись | [heating.yaml:2460](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2460) |
| `0x022B` | — | чтение+запись | [heating.yaml:2464](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2464) |
| `0x022C` | — | чтение+запись | [heating.yaml:2468](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2468) |
| `0x022D` | — | чтение+запись | [heating.yaml:2472](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2472) |
| `0x022E` | — | чтение+запись | [heating.yaml:2476](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2476) |
| `0x022F` | — | чтение+запись | [heating.yaml:2480](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2480) |
| `0x0230` | — | чтение+запись | [heating.yaml:2484](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2484) |
| `0x0231` | — | чтение+запись | [heating.yaml:2488](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2488) |
| `0x0232` | — | чтение+запись | [heating.yaml:2492](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2492) |
| `0x0233` | — | чтение+запись | [heating.yaml:2496](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2496) |
| `0x0234` | — | чтение+запись | [heating.yaml:2500](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2500) |
| `0x0235` | — | чтение+запись | [heating.yaml:2504](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2504) |
| `0x0236` | — | чтение+запись | [heating.yaml:2508](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2508) |
| `0x0237` | — | чтение+запись | [heating.yaml:2512](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2512) |
| `0x0238` | — | чтение+запись | [heating.yaml:2516](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2516) |
| `0x0239` | — | чтение+запись | [heating.yaml:2520](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2520) |
| `0x023A` | — | чтение+запись | [heating.yaml:2524](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2524) |
| `0x023B` | — | чтение+запись | [heating.yaml:2528](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2528) |
| `0x023C` | — | чтение+запись | [heating.yaml:2532](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2532) |
| `0x023D` | — | чтение+запись | [heating.yaml:2536](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2536) |
| `0x023E` | — | чтение+запись | [heating.yaml:2540](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2540) |
| `0x023F` | — | чтение+запись | [heating.yaml:2544](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2544) |
| `0x0240` | — | чтение+запись | [heating.yaml:2548](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2548) |
| `0x0241` | — | чтение+запись | [heating.yaml:2552](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2552) |
| `0x0242` | — | чтение+запись | [heating.yaml:2556](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2556) |
| `0x0243` | — | чтение+запись | [heating.yaml:2560](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2560) |
| `0x0244` | — | чтение+запись | [heating.yaml:2564](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2564) |
| `0x0245` | — | чтение+запись | [heating.yaml:2568](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2568) |
| `0x0246` | — | чтение+запись | [heating.yaml:2572](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2572) |
| `0x0247` | — | чтение+запись | [heating.yaml:2576](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2576) |
| `0x0248` | — | чтение+запись | [heating.yaml:2580](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2580) |
| `0x0249` | — | чтение+запись | [heating.yaml:2584](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2584) |
| `0x024A` | — | чтение+запись | [heating.yaml:2588](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2588) |
| `0x024B` | — | чтение+запись | [heating.yaml:2592](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2592) |
| `0x024C` | — | чтение+запись | [heating.yaml:2596](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2596) |
| `0x024D` | — | чтение+запись | [heating.yaml:2600](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2600) |
| `0x024E` | — | чтение+запись | [heating.yaml:2604](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2604) |
| `0x024F` | — | чтение+запись | [heating.yaml:2608](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2608) |
| `0x0250` | — | чтение+запись | [heating.yaml:2612](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2612) |
| `0x0251` | — | чтение+запись | [heating.yaml:2616](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2616) |
| `0x0252` | — | чтение+запись | [heating.yaml:2620](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2620) |
| `0x0253` | — | чтение+запись | [heating.yaml:2624](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2624) |
| `0x0254` | — | чтение+запись | [heating.yaml:2628](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2628) |
| `0x0255` | — | чтение+запись | [heating.yaml:2632](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2632) |
| `0x0300` | ==== v3.4: КЛИМАТ - статус от RP2040 (REG_CLIM_*, 0x0300..0x0334) ==== | чтение+запись | [heating.yaml:2638](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2638) |
| `0x0301` | — | чтение+запись | [heating.yaml:2642](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2642) |
| `0x0302` | — | чтение+запись | [heating.yaml:2646](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2646) |
| `0x0303` | — | чтение+запись | [heating.yaml:2650](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2650) |
| `0x0304` | — | чтение+запись | [heating.yaml:2654](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2654) |
| `0x0305` | — | чтение+запись | [heating.yaml:2658](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2658) |
| `0x0306` | — | чтение+запись | [heating.yaml:2662](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2662) |
| `0x0307` | — | чтение+запись | [heating.yaml:2666](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2666) |
| `0x0308` | — | чтение+запись | [heating.yaml:2670](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2670) |
| `0x0309` | — | чтение+запись | [heating.yaml:2674](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2674) |
| `0x030A` | — | чтение+запись | [heating.yaml:2678](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2678) |
| `0x030B` | — | чтение+запись | [heating.yaml:2682](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2682) |
| `0x030C` | — | чтение+запись | [heating.yaml:2686](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2686) |
| `0x030D` | — | чтение+запись | [heating.yaml:2690](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2690) |
| `0x030E` | — | чтение+запись | [heating.yaml:2694](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2694) |
| `0x030F` | — | чтение+запись | [heating.yaml:2698](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2698) |
| `0x0310` | — | чтение+запись | [heating.yaml:2702](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2702) |
| `0x0311` | — | чтение+запись | [heating.yaml:2706](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2706) |
| `0x0312` | — | чтение+запись | [heating.yaml:2710](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2710) |
| `0x0313` | — | чтение+запись | [heating.yaml:2714](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2714) |
| `0x0314` | — | чтение+запись | [heating.yaml:2718](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2718) |
| `0x0315` | — | чтение+запись | [heating.yaml:2722](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2722) |
| `0x0316` | — | чтение+запись | [heating.yaml:2726](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2726) |
| `0x0317` | — | чтение+запись | [heating.yaml:2730](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2730) |
| `0x0318` | — | чтение+запись | [heating.yaml:2734](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2734) |
| `0x0319` | — | чтение+запись | [heating.yaml:2738](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2738) |
| `0x031A` | — | чтение+запись | [heating.yaml:2742](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2742) |
| `0x031B` | — | чтение+запись | [heating.yaml:2746](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2746) |
| `0x031C` | — | чтение+запись | [heating.yaml:2750](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2750) |
| `0x031D` | — | чтение+запись | [heating.yaml:2754](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2754) |
| `0x031E` | — | чтение+запись | [heating.yaml:2758](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2758) |
| `0x031F` | — | чтение+запись | [heating.yaml:2762](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2762) |
| `0x0320` | — | чтение+запись | [heating.yaml:2766](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2766) |
| `0x0321` | — | чтение+запись | [heating.yaml:2770](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2770) |
| `0x0322` | — | чтение+запись | [heating.yaml:2774](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2774) |
| `0x0323` | — | чтение+запись | [heating.yaml:2778](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2778) |
| `0x0324` | — | чтение+запись | [heating.yaml:2782](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2782) |
| `0x0325` | — | чтение+запись | [heating.yaml:2786](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2786) |
| `0x0326` | — | чтение+запись | [heating.yaml:2790](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2790) |
| `0x0327` | — | чтение+запись | [heating.yaml:2794](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2794) |
| `0x0328` | — | чтение+запись | [heating.yaml:2798](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2798) |
| `0x0329` | — | чтение+запись | [heating.yaml:2802](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2802) |
| `0x032A` | — | чтение+запись | [heating.yaml:2806](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2806) |
| `0x032B` | — | чтение+запись | [heating.yaml:2810](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2810) |
| `0x032C` | — | чтение+запись | [heating.yaml:2814](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2814) |
| `0x032D` | — | чтение+запись | [heating.yaml:2818](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2818) |
| `0x032E` | — | чтение+запись | [heating.yaml:2822](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2822) |
| `0x032F` | — | чтение+запись | [heating.yaml:2826](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2826) |
| `0x0330` | — | чтение+запись | [heating.yaml:2830](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2830) |
| `0x0331` | — | чтение+запись | [heating.yaml:2834](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2834) |
| `0x0332` | — | чтение+запись | [heating.yaml:2838](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2838) |
| `0x0333` | — | чтение+запись | [heating.yaml:2842](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2842) |
| `0x0334` | — | чтение+запись | [heating.yaml:2846](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2846) |
| `0x0340` | ==== v3.5: статус ограничителя ГВС (REG_CLIM2_*, 0x0340..0x0344) ==== | чтение+запись | [heating.yaml:2852](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2852) |
| `0x0341` | — | чтение+запись | [heating.yaml:2856](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2856) |
| `0x0342` | — | чтение+запись | [heating.yaml:2860](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2860) |
| `0x0343` | — | чтение+запись | [heating.yaml:2864](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2864) |
| `0x0344` | — | чтение+запись | [heating.yaml:2868](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2868) |
| `0x0345` | v6.5: биты тревог от RP | чтение+запись | [heating.yaml:2873](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2873) |
| `0x0346` | v6.5: доверие к прогнозу %, общая мощность %*10, сдвиг Teff °C*10 (знаковый), число сравнений | чтение+запись | [heating.yaml:2878](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2878) |
| `0x0347` | — | чтение+запись | [heating.yaml:2882](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2882) |
| `0x0348` | — | чтение+запись | [heating.yaml:2886](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2886) |
| `0x0349` | — | чтение+запись | [heating.yaml:2890](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2890) |
| `0x0360` | ==== v3.6: статус стерилизации (REG_CLIM3_*, 0x0360..0x0367) ==== | чтение+запись | [heating.yaml:2896](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2896) |
| `0x0361` | — | чтение+запись | [heating.yaml:2900](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2900) |
| `0x0362` | — | чтение+запись | [heating.yaml:2904](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2904) |
| `0x0363` | — | чтение+запись | [heating.yaml:2908](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2908) |
| `0x0364` | — | чтение+запись | [heating.yaml:2912](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2912) |
| `0x0365` | — | чтение+запись | [heating.yaml:2916](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2916) |
| `0x0366` | — | чтение+запись | [heating.yaml:2920](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2920) |
| `0x0367` | — | чтение+запись | [heating.yaml:2924](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2924) |

### Периодические задачи

- каждые `1s` — модульная система: изменение с экрана схемы -> сущность HA (RP видит подтверждение в 0x05FB) ([heating.yaml:4863](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4863))
- каждые `100ms` — v3.9: подкачка кусков прошивки RP2040 из HA (работает только во время обновления) ([heating.yaml:4878](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4878))
- каждые `5s` — — ([heating.yaml:4923](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4923))
- каждые `1s` — ==== НОВОЕ (п.2/п.4): синхронизация настроек с RP2040 ==== Срабатывает РОВНО ОДИН РАЗ после (пере)подключения ESP - переносит реальные настройки, полученные от RP2040 (эхо REG_STAT_SET_*), в локальные HA-сущности. После этого локальные сущности становятся "живым" значением, которое дальше редактирует пользователь, а этот блок больше их не трогает (иначе будет выдёргивать значение из-под пальцев при перетаскивании слайдера). ([heating.yaml:4958](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4958))
- каждые `1s` — ==== v3.4: климат - РОВНО ОДИН РАЗ подтянуть эхо настроек с RP2040 ==== ([heating.yaml:5025](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5025))
- каждые `1s` — ==== v3.5: ограничитель ГВС - РОВНО ОДИН РАЗ подтянуть эхо настройки с RP2040 ==== ([heating.yaml:5040](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5040))
- каждые `1s` — ==== v3.6: стерилизация - РОВНО ОДИН РАЗ подтянуть эхо расписания с RP2040 ==== ([heating.yaml:5049](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5049))

### Сущности в Home Assistant

| Имя | Тип | Комментарий | Строка |
|---|---|---|---|
| HW6 RP: адрес платы гальваноразвязки | template |  | [heating.yaml:2932](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2932) |
| HW7 RP: адрес ESP на шине | template |  | [heating.yaml:2938](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2938) |
| HW8 RP: вывод RS-485 TX | template |  | [heating.yaml:2944](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2944) |
| HW9 RP: вывод RS-485 RX | template |  | [heating.yaml:2950](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2950) |
| HW10 RP: вывод датчиков DS18B20 | template |  | [heating.yaml:2956](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2956) |
| RP прошивка: прогресс обновления | template |  | [heating.yaml:2963](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2963) |
| Z1 Гостиная: температура | template |  | [heating.yaml:2971](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2971) |
| Z2 Спальня 1: температура | template |  | [heating.yaml:2978](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2978) |
| Z3 Спальня 2: температура | template |  | [heating.yaml:2985](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2985) |
| Z4 Кухня: температура | template |  | [heating.yaml:2992](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2992) |
| Z5 Санузел 1: температура | template |  | [heating.yaml:2999](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L2999) |
| Z6 Санузел 2: температура | template |  | [heating.yaml:3006](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3006) |
| Z7 Прихожая: температура | template |  | [heating.yaml:3013](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3013) |
| Z1 Гостиная: температура воздуха | template |  | [heating.yaml:3020](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3020) |
| Z1 Гостиная: температура пола | template |  | [heating.yaml:3025](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3025) |
| Z7 Прихожая: температура воздуха | template |  | [heating.yaml:3030](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3030) |
| Z7 Прихожая: температура пола | template |  | [heating.yaml:3035](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3035) |
| Z2 Спальня 1: температура воздуха | template |  | [heating.yaml:3041](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3041) |
| Z2 Спальня 1: температура пола | template |  | [heating.yaml:3049](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3049) |
| Z3 Спальня 2: температура воздуха | template |  | [heating.yaml:3057](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3057) |
| Z3 Спальня 2: температура пола | template |  | [heating.yaml:3065](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3065) |
| Z4 Кухня: температура воздуха | template |  | [heating.yaml:3073](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3073) |
| Z4 Кухня: температура пола | template |  | [heating.yaml:3081](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3081) |
| Z5 Санузел 1: температура воздуха | template |  | [heating.yaml:3089](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3089) |
| Z5 Санузел 1: температура пола | template |  | [heating.yaml:3097](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3097) |
| Z6 Санузел 2: температура воздуха | template |  | [heating.yaml:3105](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3105) |
| Z6 Санузел 2: температура пола | template |  | [heating.yaml:3113](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3113) |
| Boiler Бойлер: температура | template |  | [heating.yaml:3121](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3121) |
| Подача (общая) | template |  | [heating.yaml:3127](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3127) |
| Обратка (общая) | template |  | [heating.yaml:3132](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3132) |
| Аптайм контроллера | template |  | [heating.yaml:3137](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3137) |
| ESP: аптайм | uptime |  | [heating.yaml:3146](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3146) |
| ESP: уровень сигнала Wi-Fi | wifi_signal |  | [heating.yaml:3148](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3148) |
| ESP free heap | debug |  | [heating.yaml:3152](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3152) |
| ESP max free block |  |  | [heating.yaml:3155](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3155) |
| ESP loop time |  |  | [heating.yaml:3158](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3158) |
| Z1 Гостиная: мощность нагрева 20 | template |  | [heating.yaml:3167](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3167) |
| Z2 Спальня 1: мощность нагрева 21 | template |  | [heating.yaml:3172](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3172) |
| Z3 Спальня 2: мощность нагрева 22 | template |  | [heating.yaml:3177](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3177) |
| Z4 Кухня: мощность нагрева 23 | template |  | [heating.yaml:3182](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3182) |
| Z5 Санузел 1: мощность нагрева 24 | template |  | [heating.yaml:3187](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3187) |
| Z6 Санузел 2: мощность нагрева 25 | template |  | [heating.yaml:3192](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3192) |
| Z7 Прихожая: мощность нагрева 26 | template |  | [heating.yaml:3197](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3197) |
| Энергия: отопление, кВт·ч 27 | template |  | [heating.yaml:3225](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3225) |
| Энергия: ГВС, кВт·ч 28 | template |  | [heating.yaml:3235](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3235) |
| Энергия: всего, кВт·ч 29 | template |  | [heating.yaml:3245](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3245) |
| Стоимость: отопление 30 | template |  | [heating.yaml:3262](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3262) |
| Стоимость: ГВС 31 | template |  | [heating.yaml:3271](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3271) |
| Стоимость: всего 32 | template |  | [heating.yaml:3280](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3280) |
| K1 Улица: температура | template |  | [heating.yaml:3296](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3296) |
| K2 Солнце: индекс | template |  | [heating.yaml:3307](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3307) |
| K3 Солнце: освещённость | template |  | [heating.yaml:3317](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3317) |
| BOIL7 Котёл: температура воды | template |  | [heating.yaml:3330](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3330) |
| BOIL8 Котёл: уставка котла | template |  | [heating.yaml:3342](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3342) |
| BOIL9 Котёл: модуляция (оценка) | template |  | [heating.yaml:3354](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3354) |
| BOIL10 Котёл: мощность (оценка) | template |  | [heating.yaml:3366](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3366) |
| BOIL11 Горелка: наработка на отопление | template |  | [heating.yaml:3377](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3377) |
| BOIL12 Горелка: наработка на ГВС | template |  | [heating.yaml:3388](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3388) |
| BOIL13 Горелка: включений | template |  | [heating.yaml:3399](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3399) |
| K4 Дом: теряет сейчас | template |  | [heating.yaml:3409](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3409) |
| K5 Дом: коэффициент потерь | template |  | [heating.yaml:3420](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3420) |
| K6 Дом: потери за 24 ч (средние) | template |  | [heating.yaml:3430](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3430) |
| K7 Дом: тепла на отопление за 24 ч | template |  | [heating.yaml:3441](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3441) |
| K8 Дом: средняя температура | template |  | [heating.yaml:3451](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3451) |
| K20 Бойлер: доля времени ГВС за час | template |  | [heating.yaml:3462](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3462) |
| K21 Бойлер: сколько раз уступил отоплению | template |  | [heating.yaml:3472](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3472) |
| Прогноз 7: доверие, % | template |  | [heating.yaml:3482](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3482) |
| Прогноз 8: сравнений набрано | template |  | [heating.yaml:3493](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3493) |
| Мощность отопления 1: общая, % | template |  | [heating.yaml:3502](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3502) |
| Упреждение 2: сдвиг температуры, °C | template |  | [heating.yaml:3513](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3513) |
| K28 Стерилизация: дней с последней | template |  | [heating.yaml:3524](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3524) |
| K9 Климат: обучение | template |  | [heating.yaml:3534](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3534) |
| Z1 Гостиная: скорость изменения [dT] | template |  | [heating.yaml:3544](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3544) |
| Z1 Гостиная: прогноз температуры [Tpred] | template |  | [heating.yaml:3554](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3554) |
| Z1 Гостиная: подпитка по погоде [FF] | template |  | [heating.yaml:3564](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3564) |
| Z1 Гостиная: ожидаемый рост от солнца [SUN] | template |  | [heating.yaml:3573](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3573) |
| Z2 Спальня 1: скорость изменения [dT] | template |  | [heating.yaml:3582](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3582) |
| Z2 Спальня 1: прогноз температуры [Tpred] | template |  | [heating.yaml:3592](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3592) |
| Z2 Спальня 1: подпитка по погоде [FF] | template |  | [heating.yaml:3602](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3602) |
| Z2 Спальня 1: ожидаемый рост от солнца [SUN] | template |  | [heating.yaml:3611](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3611) |
| Z3 Спальня 2: скорость изменения [dT] | template |  | [heating.yaml:3620](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3620) |
| Z3 Спальня 2: прогноз температуры [Tpred] | template |  | [heating.yaml:3630](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3630) |
| Z3 Спальня 2: подпитка по погоде [FF] | template |  | [heating.yaml:3640](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3640) |
| Z3 Спальня 2: ожидаемый рост от солнца [SUN] | template |  | [heating.yaml:3649](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3649) |
| Z4 Кухня: скорость изменения [dT] | template |  | [heating.yaml:3658](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3658) |
| Z4 Кухня: прогноз температуры [Tpred] | template |  | [heating.yaml:3668](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3668) |
| Z4 Кухня: подпитка по погоде [FF] | template |  | [heating.yaml:3678](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3678) |
| Z4 Кухня: ожидаемый рост от солнца [SUN] | template |  | [heating.yaml:3687](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3687) |
| Z5 Санузел 1: скорость изменения [dT] | template |  | [heating.yaml:3696](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3696) |
| Z5 Санузел 1: прогноз температуры [Tpred] | template |  | [heating.yaml:3706](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3706) |
| Z5 Санузел 1: подпитка по погоде [FF] | template |  | [heating.yaml:3716](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3716) |
| Z5 Санузел 1: ожидаемый рост от солнца [SUN] | template |  | [heating.yaml:3725](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3725) |
| Z6 Санузел 2: скорость изменения [dT] | template |  | [heating.yaml:3734](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3734) |
| Z6 Санузел 2: прогноз температуры [Tpred] | template |  | [heating.yaml:3744](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3744) |
| Z6 Санузел 2: подпитка по погоде [FF] | template |  | [heating.yaml:3754](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3754) |
| Z6 Санузел 2: ожидаемый рост от солнца [SUN] | template |  | [heating.yaml:3763](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3763) |
| Z7 Прихожая: скорость изменения [dT] | template |  | [heating.yaml:3772](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3772) |
| Z7 Прихожая: прогноз температуры [Tpred] | template |  | [heating.yaml:3782](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3782) |
| Z7 Прихожая: подпитка по погоде [FF] | template |  | [heating.yaml:3792](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3792) |
| Z7 Прихожая: ожидаемый рост от солнца [SUN] | template |  | [heating.yaml:3801](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3801) |
| Z1 Гостиная | thermostat |  | [heating.yaml:3812](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3812) |
| Воздух |  |  | [heating.yaml:3823](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3823) |
| Пол |  |  | [heating.yaml:3826](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3826) |
| Комбинированный |  |  | [heating.yaml:3829](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3829) |
| Z2 Спальня 1 | thermostat |  | [heating.yaml:3833](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3833) |
| Воздух |  |  | [heating.yaml:3844](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3844) |
| Пол |  |  | [heating.yaml:3847](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3847) |
| Комбинированный |  |  | [heating.yaml:3850](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3850) |
| Z3 Спальня 2 | thermostat |  | [heating.yaml:3854](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3854) |
| Воздух |  |  | [heating.yaml:3865](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3865) |
| Пол |  |  | [heating.yaml:3868](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3868) |
| Комбинированный |  |  | [heating.yaml:3871](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3871) |
| Z4 Кухня | thermostat |  | [heating.yaml:3875](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3875) |
| Воздух |  |  | [heating.yaml:3886](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3886) |
| Пол |  |  | [heating.yaml:3889](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3889) |
| Комбинированный |  |  | [heating.yaml:3892](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3892) |
| Z5 Санузел 1 | thermostat |  | [heating.yaml:3896](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3896) |
| Воздух |  |  | [heating.yaml:3907](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3907) |
| Пол |  |  | [heating.yaml:3910](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3910) |
| Комбинированный |  |  | [heating.yaml:3913](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3913) |
| Z6 Санузел 2 | thermostat |  | [heating.yaml:3917](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3917) |
| Воздух |  |  | [heating.yaml:3928](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3928) |
| Пол |  |  | [heating.yaml:3931](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3931) |
| Комбинированный |  |  | [heating.yaml:3934](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3934) |
| Z7 Прихожая | thermostat |  | [heating.yaml:3938](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3938) |
| Воздух |  |  | [heating.yaml:3949](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3949) |
| Пол |  |  | [heating.yaml:3952](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3952) |
| Комбинированный |  |  | [heating.yaml:3955](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3955) |
| Boiler Бойлер | thermostat |  | [heating.yaml:3966](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3966) |
| Норма |  |  | [heating.yaml:3977](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3977) |
| Стерилизация |  |  | [heating.yaml:3980](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3980) |
| Эко |  |  | [heating.yaml:3983](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3983) |
| HW3 RP: новый вывод RS-485 TX | template |  | [heating.yaml:3990](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3990) |
| HW4 RP: новый вывод RS-485 RX | template |  | [heating.yaml:3997](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L3997) |
| Рециркуляция: режим | template |  | [heating.yaml:4004](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4004) |
| Сценарий отопления | template |  | [heating.yaml:4015](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4015) |
| Счётчик энергии: мощность котла | template |  | [heating.yaml:4027](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4027) |
| SN Выбрать новый датчик | template |  | [heating.yaml:4037](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4037) |
| SN Назначить на слот | template |  | [heating.yaml:4049](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4049) |
| K10 Климат: режим | template |  | [heating.yaml:4075](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4075) |
| K11 Солнце: источник | template |  | [heating.yaml:4084](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4084) |
| K24 Стерилизация: день недели | template |  | [heating.yaml:4094](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4094) |
| FW3 RP: модуль для прошивки | template |  | [heating.yaml:4110](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4110) |
| HW1 RP: новый адрес платы гальваноразвязки | template |  | [heating.yaml:4122](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4122) |
| HW2 RP: новый вывод датчиков DS18B20 | template |  | [heating.yaml:4131](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4131) |
| HA 1: улица по погоде | template |  | [heating.yaml:4142](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4142) |
| HA 2: солнце сейчас | template |  | [heating.yaml:4153](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4153) |
| HA 3: солнце через час | template |  | [heating.yaml:4164](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4164) |
| EL1 Фаза 1: напряжение | template |  | [heating.yaml:4176](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4176) |
| EL2 Фаза 2: напряжение | template |  | [heating.yaml:4187](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4187) |
| EL3 Фаза 3: напряжение | template |  | [heating.yaml:4198](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4198) |
| EL4 Фаза 1: ток | template |  | [heating.yaml:4209](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4209) |
| EL5 Фаза 2: ток | template |  | [heating.yaml:4220](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4220) |
| EL6 Фаза 3: ток | template |  | [heating.yaml:4231](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4231) |
| Ветер 1: сейчас | template |  | [heating.yaml:4243](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4243) |
| Ветер 2: через 2–5 ч | template |  | [heating.yaml:4256](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4256) |
| Ветер 3: поправка температуры | template |  | [heating.yaml:4269](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4269) |
| Прогноз 1: вес, % | template |  | [heating.yaml:4279](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4279) |
| Прогноз 2: макс. изменение, °C | template |  | [heating.yaml:4289](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4289) |
| Тревога 3: бойлер холоднее, °C | template |  | [heating.yaml:4299](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4299) |
| Тревога 4: бойлер холодный дольше, мин | template |  | [heating.yaml:4309](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4309) |
| Тревога 5: зона ниже уставки на, °C | template |  | [heating.yaml:4319](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4319) |
| Тревога 6: зона ниже уставки дольше, мин | template |  | [heating.yaml:4329](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4329) |
| Прогноз dT улицы | template |  | [heating.yaml:4341](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4341) |
| Бойлер: гистерезис | template |  | [heating.yaml:4359](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4359) |
| Рециркуляция: длительность импульса | template |  | [heating.yaml:4368](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4368) |
| Рециркуляция: период | template |  | [heating.yaml:4377](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4377) |
| ПИД зон: Kp | template |  | [heating.yaml:4387](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4387) |
| ПИД зон: Ki | template |  | [heating.yaml:4395](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4395) |
| ПИД зон: Kd | template |  | [heating.yaml:4403](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4403) |
| ПИД зон: мин. скважность | template |  | [heating.yaml:4411](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4411) |
| Счётчик энергии: цена за кВт·ч | template |  | [heating.yaml:4422](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4422) |
| K12 Климат: горизонт прогноза | template |  | [heating.yaml:4433](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4433) |
| K13 Климат: вес подпитки по погоде | template |  | [heating.yaml:4442](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4442) |
| Рециркуляция: начало | template |  | [heating.yaml:4457](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4457) |
| Рециркуляция: конец | template |  | [heating.yaml:4463](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4463) |
| K25 Стерилизация: время начала | template |  | [heating.yaml:4469](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4469) |
| Отопление: общий выключатель | template |  | [heating.yaml:4476](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4476) |
| Диагностика: включена | template |  | [heating.yaml:4482](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4482) |
| K14 Климат: термоголовки установлены | template |  | [heating.yaml:4489](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4489) |
| K19 Бойлер: ограничение ГВС | template |  | [heating.yaml:4497](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4497) |
| K23 Стерилизация: раз в неделю | template |  | [heating.yaml:4506](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4506) |
| OUT2 RP: применить выходы | template |  | [heating.yaml:4560](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4560) |
| BOIL2 RP: применить котёл | template |  | [heating.yaml:4577](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4577) |
| HW5 RP: применить адреса и выводы | template |  | [heating.yaml:4594](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4594) |
| RP прошивка: обновить | template |  | [heating.yaml:4601](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4601) |
| FW4 RP: обновить модуль | template |  | [heating.yaml:4610](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4610) |
| RP прошивка: отменить обновление | template |  | [heating.yaml:4621](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4621) |
| Счётчик энергии: сбросить | template |  | [heating.yaml:4627](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4627) |
| SN Назначить датчик | template |  | [heating.yaml:4635](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4635) |
| SN Освободить слот | template |  | [heating.yaml:4647](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4647) |
| K15 Климат: сбросить обучение | template |  | [heating.yaml:4659](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4659) |
| K26 Стерилизация: запустить сейчас | template |  | [heating.yaml:4665](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4665) |
| K27 Стерилизация: отменить | template |  | [heating.yaml:4670](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4670) |
| Тревога 1: нет горячей воды | template |  | [heating.yaml:4679](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4679) |
| Тревога 2: дом не прогревается | template |  | [heating.yaml:4684](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4684) |
| Насос: тёплый пол 1 | template |  | [heating.yaml:4690](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4690) |
| Насос: бойлер 2 | template |  | [heating.yaml:4695](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4695) |
| Насос: рециркуляция ГВС 3 | template |  | [heating.yaml:4700](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4700) |
| Бойлер: приоритет активен 4 | template |  | [heating.yaml:4705](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4705) |
| Бойлер: идёт зарядка 5 | template |  | [heating.yaml:4710](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4710) |
| BOIL6 Котёл: пламя | template |  | [heating.yaml:4715](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4715) |
| Котёл: запрос тепла 6 | template |  | [heating.yaml:4723](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4723) |
| Связь: плата гальваноразвязки 7 | template |  | [heating.yaml:4728](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4728) |
| Связь: RP2040 8 | template |  | [heating.yaml:4734](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4734) |
| Бойлер: датчик неисправен 9 | template |  | [heating.yaml:4740](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4740) |
| Датчики подача-обратка 10 | template |  | [heating.yaml:4746](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4746) |
| Насос пола: неисправность 11 | template |  | [heating.yaml:4752](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4752) |
| Насос бойлера: неисправность 12 | template |  | [heating.yaml:4758](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4758) |
| Зона 1: неисправность 13 | template |  | [heating.yaml:4764](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4764) |
| Зона 2: неисправность 14 | template |  | [heating.yaml:4770](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4770) |
| Зона 3: неисправность 15 | template |  | [heating.yaml:4776](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4776) |
| Зона 4: неисправность 16 | template |  | [heating.yaml:4782](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4782) |
| Зона 5: неисправность 17 | template |  | [heating.yaml:4788](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4788) |
| Зона 6: неисправность 18 | template |  | [heating.yaml:4794](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4794) |
| Зона 7: неисправность 19 | template |  | [heating.yaml:4800](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4800) |
| Z1 Гостиная: реально греет 27 | template |  | [heating.yaml:4814](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4814) |
| Z2 Спальня 1: реально греет 28 | template |  | [heating.yaml:4817](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4817) |
| Z3 Спальня 2: реально греет 29 | template |  | [heating.yaml:4820](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4820) |
| Z4 Кухня: реально греет 30 | template |  | [heating.yaml:4823](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4823) |
| Z5 Санузел 1: реально греет 31 | template |  | [heating.yaml:4826](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4826) |
| Z6 Санузел 2: реально греет 32 | template |  | [heating.yaml:4829](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4829) |
| Z7 Прихожая: реально греет 33 | template |  | [heating.yaml:4832](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4832) |
| Настройки: эхо от RP2040 получено 34 | template |  | [heating.yaml:4853](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4853) |
| Настройки: применены на ESP 35 | template |  | [heating.yaml:4856](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L4856) |
| MOD RP: модули | template |  | [heating.yaml:5070](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5070) |
| OUT3 RP: выходы сейчас | template |  | [heating.yaml:5086](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5086) |
| OUT4 RP: смена выходов | template |  | [heating.yaml:5097](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5097) |
| BOIL3 RP: котёл сейчас | template |  | [heating.yaml:5112](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5112) |
| BOIL4 RP: смена настроек котла | template |  | [heating.yaml:5123](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5123) |
| BOIL5 Котёл: OpenTherm | template |  | [heating.yaml:5136](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5136) |
| HW11 RP: смена адресов и выводов | template |  | [heating.yaml:5146](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5146) |
| RP прошивка: версия | template |  | [heating.yaml:5163](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5163) |
| RP прошивка: файл в HA | template |  | [heating.yaml:5171](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5171) |
| RP прошивка: статус обновления | template |  | [heating.yaml:5179](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5179) |
| ESP reset reason | debug |  | [heating.yaml:5234](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5234) |
| Z1 Гостиная: применённый режим | template |  | [heating.yaml:5237](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5237) |
| Z2 Спальня 1: применённый режим | template |  | [heating.yaml:5243](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5243) |
| Z3 Спальня 2: применённый режим | template |  | [heating.yaml:5249](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5249) |
| Z4 Кухня: применённый режим | template |  | [heating.yaml:5255](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5255) |
| Z5 Санузел 1: применённый режим | template |  | [heating.yaml:5261](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5261) |
| Z6 Санузел 2: применённый режим | template |  | [heating.yaml:5267](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5267) |
| Z7 Прихожая: применённый режим | template |  | [heating.yaml:5273](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5273) |
| SN1 Новый датчик | template |  | [heating.yaml:5281](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5281) |
| SN2 Новый датчик | template |  | [heating.yaml:5296](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5296) |
| SN3 Новый датчик | template |  | [heating.yaml:5311](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5311) |
| SN4 Новый датчик | template |  | [heating.yaml:5326](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5326) |
| SN5 Новый датчик | template |  | [heating.yaml:5341](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5341) |
| SN6 Новый датчик | template |  | [heating.yaml:5356](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5356) |
| SN Результат команды | template |  | [heating.yaml:5371](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5371) |
| SN Найдено на шине | template |  | [heating.yaml:5389](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5389) |
| SL0 Гостиная: воздух | template |  | [heating.yaml:5397](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5397) |
| SL1 Гостиная: пол | template |  | [heating.yaml:5409](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5409) |
| SL2 Спальня 1: воздух | template |  | [heating.yaml:5421](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5421) |
| SL3 Спальня 2: воздух | template |  | [heating.yaml:5433](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5433) |
| SL4 Кухня: пол | template |  | [heating.yaml:5445](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5445) |
| SL5 Санузел 1: пол | template |  | [heating.yaml:5457](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5457) |
| SL6 Санузел 2: пол | template |  | [heating.yaml:5469](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5469) |
| SL7 Прихожая: воздух | template |  | [heating.yaml:5481](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5481) |
| SL8 Прихожая: пол | template |  | [heating.yaml:5493](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5493) |
| SL9 Бойлер | template |  | [heating.yaml:5505](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5505) |
| SL10 Подача | template |  | [heating.yaml:5517](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5517) |
| SL11 Обратка | template |  | [heating.yaml:5529](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5529) |
| SL12 Улица | template |  | [heating.yaml:5543](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5543) |
| SL13 Слот 14 | template |  | [heating.yaml:5555](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5555) |
| SL14 Слот 15 | template |  | [heating.yaml:5567](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5567) |
| SL15 Слот 16 | template |  | [heating.yaml:5579](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5579) |
| SL16 Слот 17 | template |  | [heating.yaml:5591](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5591) |
| SL17 Слот 18 | template |  | [heating.yaml:5603](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5603) |
| SL18 Слот 19 | template |  | [heating.yaml:5615](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5615) |
| K16 Улица: источник температуры | template |  | [heating.yaml:5627](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5627) |
| K17 Солнце: источник данных | template |  | [heating.yaml:5638](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5638) |
| K18 Дом: статус оценки потерь | template |  | [heating.yaml:5651](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5651) |
| K22 Бойлер: ограничитель ГВС | template |  | [heating.yaml:5663](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5663) |
| K29 Стерилизация: статус | template |  | [heating.yaml:5675](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5675) |
| RP прошивка: адрес файлов | template |  | [heating.yaml:5692](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5692) |
| BOIL1 RP: котёл и учёт | template |  | [heating.yaml:5702](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5702) |
| OUT1 RP: новая карта выходов | template |  | [heating.yaml:5712](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/heating.yaml#L5712) |

## `esphome/boilernaya/water-filter.yaml`

### Разделы файла

- `esphome` — — ([water-filter.yaml:16](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L16))
- `substitutions` — — ([water-filter.yaml:27](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L27))
- `logger` — — ([water-filter.yaml:31](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L31))
- `api` — — ([water-filter.yaml:34](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L34))
- `ota` — — ([water-filter.yaml:87](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L87))
- `wifi` — — ([water-filter.yaml:91](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L91))
- `external_components` — — ([water-filter.yaml:98](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L98))
- `runxin` — Имена на латинице: ESPHome строит из имени ASCII-идентификатор, и русские имена превращаются в одинаковые "____". Русские названия можно задать в HA: открыть сущность -> шестерёнка -> Название (entity_id не изменится). ([water-filter.yaml:107](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L107))
- `captive_portal` — — ([water-filter.yaml:178](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L178))
- `packages` — логика водоподготовки (соль, BB20, прогноз, байпас, септик, уведомления) ([water-filter.yaml:181](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L181))
- `interval` — сканер кнопок: аналоговый замер линии DATA (вход key_adc из файла платы) ([water-filter.yaml:185](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L185))
- `button` — Кнопки клапана из HA. Вывод key_out через резистор 150-330 Ом к линии DATA (без транзистора): ESP шлёт свой кадр-запрос с нажатыми кнопками сразу после каждого кадра экрана. Если кнопки заблокированы, сначала сама нажимается разблокировка (▲+▼ 6 с). ([water-filter.yaml:193](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L193))
- `text_sensor` — — ([water-filter.yaml:208](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L208))

### Периодические задачи

- каждые `10s` — — ([water-filter.yaml:186](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L186))

### Сущности в Home Assistant

| Имя | Тип | Комментарий | Строка |
|---|---|---|---|
| Buttons |  |  | [water-filter.yaml:116](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L116) |
| Key scan status |  |  | [water-filter.yaml:119](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L119) |
| Key scan DATA |  |  | [water-filter.yaml:120](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L120) |
| Key scan K1 |  |  | [water-filter.yaml:121](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L121) |
| Key scan K2 |  |  | [water-filter.yaml:122](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L122) |
| Key scan K3 |  |  | [water-filter.yaml:123](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L123) |
| Key scan high |  |  | [water-filter.yaml:124](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L124) |
| Key scan low |  |  | [water-filter.yaml:125](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L125) |
| Key scan odd |  |  | [water-filter.yaml:126](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L126) |
| Key scan analog |  |  | [water-filter.yaml:127](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L127) |
| Key scan trace 1 |  |  | [water-filter.yaml:128](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L128) |
| Key scan trace 2 |  |  | [water-filter.yaml:129](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L129) |
| Remaining volume |  |  | [water-filter.yaml:134](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L134) |
| Flow rate |  |  | [water-filter.yaml:136](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L136) |
| Water used |  |  | [water-filter.yaml:139](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L139) |
| Valve time |  |  | [water-filter.yaml:141](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L141) |
| Regeneration start time |  |  | [water-filter.yaml:144](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L144) |
| Regenerating |  |  | [water-filter.yaml:149](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L149) |
| Regeneration stage |  |  | [water-filter.yaml:151](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L151) |
| Regeneration stage number |  |  | [water-filter.yaml:154](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L154) |
| Stage remaining |  |  | [water-filter.yaml:157](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L157) |
| Display |  |  | [water-filter.yaml:161](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L161) |
| Screen mode |  |  | [water-filter.yaml:163](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L163) |
| Keypad locked |  |  | [water-filter.yaml:165](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L165) |
| Menu active |  |  | [water-filter.yaml:167](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L167) |
| Valve link |  |  | [water-filter.yaml:172](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L172) |
| Checksum errors |  |  | [water-filter.yaml:174](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L174) |
| Raw display data |  |  | [water-filter.yaml:176](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L176) |
| Valve key Unlock | template |  | [water-filter.yaml:194](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L194) |
| Valve key Menu | template |  | [water-filter.yaml:195](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L195) |
| Valve key Up | template |  | [water-filter.yaml:196](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L196) |
| Valve key Down | template |  | [water-filter.yaml:197](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L197) |
| Valve key Back | template | Назад (в меню), следующий этап (во время регенерации), на разблокированном главном экране - ЗАПУСК регенерации. Сама не разблокирует: на заблокированном экране ничего не произойдёт. | [water-filter.yaml:200](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L200) |
| Valve next regeneration stage | template | только во время регенерации: закончить текущий этап и перейти к следующему | [water-filter.yaml:202](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L202) |
| Valve abort regeneration | template | прервать регенерацию: «Назад» на каждом этапе до конца; клапан считает её выполненной, поэтому в следующее время регенерации (на другой день) она запустится повторно | [water-filter.yaml:205](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L205) |
| Cancel regeneration restart | template |  | [water-filter.yaml:206](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L206) |
| Regeneration control | template |  | [water-filter.yaml:211](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-filter.yaml#L211) |

## `esphome/boilernaya/water-softener.yaml`

### Разделы файла

- `esphome` — — ([water-softener.yaml:18](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L18))
- `substitutions` — — ([water-softener.yaml:29](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L29))
- `api` — — ([water-softener.yaml:33](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L33))
- `wifi` — — ([water-softener.yaml:81](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L81))
- `logger` — — ([water-softener.yaml:88](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L88))
- `ota` — — ([water-softener.yaml:91](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L91))
- `external_components` — — ([water-softener.yaml:95](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L95))
- `runxin` — Имена на латинице: ESPHome строит из имени ASCII-идентификатор, и русские имена превращаются в одинаковые "____". Русские названия можно задать в HA: открыть сущность -> шестерёнка -> Название (entity_id не изменится). ([water-softener.yaml:104](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L104))
- `captive_portal` — — ([water-softener.yaml:175](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L175))
- `packages` — обмен с платой оксидайзера (учёт при остатке 0) ([water-softener.yaml:178](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L178))
- `interval` — сканер кнопок: аналоговый замер линии DATA (вход key_adc из файла платы) ([water-softener.yaml:183](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L183))
- `button` — Кнопки клапана из HA. Вывод key_out через резистор 150-330 Ом к линии DATA (без транзистора): ESP шлёт свой кадр-запрос с нажатыми кнопками сразу после каждого кадра экрана. Если кнопки заблокированы, сначала сама нажимается разблокировка (▲+▼ 6 с). ([water-softener.yaml:191](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L191))
- `text_sensor` — — ([water-softener.yaml:206](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L206))

### Периодические задачи

- каждые `10s` — — ([water-softener.yaml:184](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L184))

### Сущности в Home Assistant

| Имя | Тип | Комментарий | Строка |
|---|---|---|---|
| Buttons |  |  | [water-softener.yaml:113](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L113) |
| Key scan status |  |  | [water-softener.yaml:116](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L116) |
| Key scan DATA |  |  | [water-softener.yaml:117](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L117) |
| Key scan K1 |  |  | [water-softener.yaml:118](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L118) |
| Key scan K2 |  |  | [water-softener.yaml:119](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L119) |
| Key scan K3 |  |  | [water-softener.yaml:120](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L120) |
| Key scan high |  |  | [water-softener.yaml:121](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L121) |
| Key scan low |  |  | [water-softener.yaml:122](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L122) |
| Key scan odd |  |  | [water-softener.yaml:123](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L123) |
| Key scan analog |  |  | [water-softener.yaml:124](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L124) |
| Key scan trace 1 |  |  | [water-softener.yaml:125](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L125) |
| Key scan trace 2 |  |  | [water-softener.yaml:126](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L126) |
| Remaining volume |  |  | [water-softener.yaml:131](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L131) |
| Flow rate |  |  | [water-softener.yaml:133](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L133) |
| Water used |  |  | [water-softener.yaml:136](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L136) |
| Valve time |  |  | [water-softener.yaml:138](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L138) |
| Regeneration start time |  |  | [water-softener.yaml:141](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L141) |
| Regenerating |  |  | [water-softener.yaml:146](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L146) |
| Regeneration stage |  |  | [water-softener.yaml:148](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L148) |
| Regeneration stage number |  |  | [water-softener.yaml:151](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L151) |
| Stage remaining |  |  | [water-softener.yaml:154](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L154) |
| Display |  |  | [water-softener.yaml:158](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L158) |
| Screen mode |  |  | [water-softener.yaml:160](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L160) |
| Keypad locked |  |  | [water-softener.yaml:162](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L162) |
| Menu active |  |  | [water-softener.yaml:164](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L164) |
| Valve link |  |  | [water-softener.yaml:169](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L169) |
| Checksum errors |  |  | [water-softener.yaml:171](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L171) |
| Raw display data |  |  | [water-softener.yaml:173](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L173) |
| Valve key Unlock | template |  | [water-softener.yaml:192](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L192) |
| Valve key Menu | template |  | [water-softener.yaml:193](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L193) |
| Valve key Up | template |  | [water-softener.yaml:194](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L194) |
| Valve key Down | template |  | [water-softener.yaml:195](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L195) |
| Valve key Back | template | Назад (в меню), следующий этап (во время регенерации), на разблокированном главном экране - ЗАПУСК регенерации. Сама не разблокирует: на заблокированном экране ничего не произойдёт. | [water-softener.yaml:198](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L198) |
| Valve next regeneration stage | template | только во время регенерации: закончить текущий этап и перейти к следующему | [water-softener.yaml:200](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L200) |
| Valve abort regeneration | template | прервать регенерацию: «Назад» на каждом этапе до конца; клапан считает её выполненной, поэтому в следующее время регенерации (на другой день) она запустится повторно | [water-softener.yaml:203](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L203) |
| Cancel regeneration restart | template |  | [water-softener.yaml:204](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L204) |
| Regeneration control | template |  | [water-softener.yaml:209](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/water-softener.yaml#L209) |

## `esphome/boilernaya/boards/d1_mini.yaml`

### Разделы файла

- `substitutions` — Плата: Wemos D1 mini (ESP8266), 4 МБ flash. Только для водоочистки: прошивке отопления не хватает памяти ESP8266. ([d1_mini.yaml:3](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/boards/d1_mini.yaml#L3))
- `sensor` — аналоговый вход для сканера кнопок клапана (в прошивке отопления не используется) ([d1_mini.yaml:19](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/boards/d1_mini.yaml#L19))

## `esphome/boilernaya/boards/esp32c3_supermini.yaml`

### Разделы файла

- `substitutions` — Плата: ESP32-C3 Supermini, 4 МБ flash. ([esp32c3_supermini.yaml:2](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/boards/esp32c3_supermini.yaml#L2))
- `sensor` — аналоговый вход для сканера кнопок клапана (в прошивке отопления не используется) ([esp32c3_supermini.yaml:23](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/boards/esp32c3_supermini.yaml#L23))

## `esphome/boilernaya/boards/esp32dev.yaml`

### Разделы файла

- `substitutions` — Плата: ESP32 DevKit (ESP32-WROOM-32, 30/38 выводов), 4 МБ flash. ([esp32dev.yaml:2](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/boards/esp32dev.yaml#L2))
- `sensor` — аналоговый вход для сканера кнопок клапана (в прошивке отопления не используется) ([esp32dev.yaml:22](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/boards/esp32dev.yaml#L22))

## `esphome/boilernaya/boards/esp32s3_supermini.yaml`

### Разделы файла

- `substitutions` — Плата: ESP32-S3 Supermini (TENSTAR ROBOT и аналоги), 4 МБ flash. Подключается файлом устройства (его пишет приложение «Бойлерная»): packages: {board: !include boilernaya/boards/esp32s3_supermini.yaml, ...} Здесь только то, что зависит от платы: чип, фреймворк и номера выводов. ([esp32s3_supermini.yaml:5](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/boards/esp32s3_supermini.yaml#L5))
- `sensor` — аналоговый вход для сканера кнопок клапана (в прошивке отопления не используется) ([esp32s3_supermini.yaml:26](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/boards/esp32s3_supermini.yaml#L26))

## `esphome/boilernaya/brine/a02yyuw.yaml`

### Разделы файла

- `uart` — Ультразвуковой датчик A02YYUW (UART, водозащищённый) над солевым баком. vars: kind (1 - соль), rx. Провод TX датчика -> вывод rx платы. Питание 3.3-5 В; при питании 5 В на TX датчика 3.3 В (у большинства) - можно напрямую. ([a02yyuw.yaml:4](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/a02yyuw.yaml#L4))
- `sensor` — — ([a02yyuw.yaml:8](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/a02yyuw.yaml#L8))

## `esphome/boilernaya/brine/core.yaml`

### Разделы файла

- `esphome` — — ([core.yaml:18](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L18))
- `select` — — ([core.yaml:39](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L39))
- `number` — — ([core.yaml:69](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L69))
- `sensor` — — ([core.yaml:84](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L84))
- `text_sensor` — — ([core.yaml:99](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L99))
- `button` — — ([core.yaml:108](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L108))
- `interval` — — ([core.yaml:122](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L122))

### Периодические задачи

- каждые `2s` — — ([core.yaml:123](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L123))

### Сущности в Home Assistant

| Имя | Тип | Комментарий | Строка |
|---|---|---|---|
| Brine refill control | template |  | [core.yaml:42](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L42) |
| Softener column | template |  | [core.yaml:51](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L51) |
| Softener injector | template |  | [core.yaml:60](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L60) |
| Softener media volume | template |  | [core.yaml:70](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L70) |
| Salt per liter of media | template |  | [core.yaml:71](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L71) |
| Brine concentration min | template |  | [core.yaml:72](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L72) |
| Brine concentration max | template |  | [core.yaml:73](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L73) |
| Regeneration speed min | template |  | [core.yaml:74](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L74) |
| Regeneration speed max | template |  | [core.yaml:75](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L75) |
| Inlet water pressure | template |  | [core.yaml:76](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L76) |
| Extra water after dry salt | template |  | [core.yaml:77](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L77) |
| Brine flow pulses per liter | template |  | [core.yaml:78](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L78) |
| Inlet meter pulses per liter | template | турбинка с датчиком Холла: сотни импульсов на литр (YF-S201 ~450, YF-B10 ~360); счётчик с герконом 1 имп = 10 л -> 0.1 | [core.yaml:80](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L80) |
| Salt tank depth | template |  | [core.yaml:81](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L81) |
| Salt full level | template |  | [core.yaml:82](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L82) |
| Salt level | template |  | [core.yaml:85](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L85) |
| Salt level percent | template |  | [core.yaml:86](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L86) |
| Brine refill volume | template |  | [core.yaml:87](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L87) |
| Brine refill time | template |  | [core.yaml:88](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L88) |
| Brine refill target | template |  | [core.yaml:89](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L89) |
| Salt dose target | template |  | [core.yaml:90](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L90) |
| Salt used last regeneration | template |  | [core.yaml:91](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L91) |
| Brine refill rate | template |  | [core.yaml:92](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L92) |
| Slow rinse water flow | template |  | [core.yaml:93](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L93) |
| Brine draw flow | template |  | [core.yaml:94](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L94) |
| Brine draw time | template |  | [core.yaml:95](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L95) |
| Brine concentration | template |  | [core.yaml:96](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L96) |
| Regeneration speed | template |  | [core.yaml:97](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L97) |
| Alert | template |  | [core.yaml:100](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L100) |
| Brine refill status | template |  | [core.yaml:101](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L101) |
| Notify brine refill | template |  | [core.yaml:104](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L104) |
| Notify brine regeneration quality | template |  | [core.yaml:105](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L105) |
| Notify salt sensor | template |  | [core.yaml:106](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L106) |
| Salt added | template |  | [core.yaml:110](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L110) |
| Measure salt level | template |  | [core.yaml:116](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/core.yaml#L116) |

## `esphome/boilernaya/brine/flow.yaml`

### Разделы файла

- `sensor` — Датчик протока на трубке набора воды в солевой бак (YF-S201, YF-S401 и подобные). vars: pin. Питание 5 В; сигнал - открытый коллектор, подтяжка внутри ESP. Импульсов на литр задаётся в HA: «Brine flow pulses per liter». ([flow.yaml:4](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/flow.yaml#L4))

## `esphome/boilernaya/brine/hcsr04.yaml`

### Разделы файла

- `sensor` — Ультразвуковой датчик HC-SR04 / JSN-SR04T над солевым баком (смотрит вниз). vars: kind (1 - соль), trig, echo. Питание 5 В. ECHO даёт 5 В: к ESP через делитель (1 кОм к ESP + 2 кОм на GND, или 47k/100k). ([hcsr04.yaml:4](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/hcsr04.yaml#L4))

## `esphome/boilernaya/brine/inlet.yaml`

### Разделы файла

- `sensor` — Счётчик воды на входе умягчителя: турбинка с датчиком Холла (YF-S201, YF-B10, YF-DN25 и подобные, сотни импульсов на литр) или бытовой счётчик с герконом (1 импульс = 10 л). Нужен для косвенного расчёта раствора, если перед умягчителем нет оксидайзера со своим счётчиком. vars: pin. Турбинка: питание 5 В, сигнал через делитель 10 кОм / 20 кОм. Геркон: между выводом и GND. Импульсов на литр - в HA («Inlet meter pulses per liter»). ([inlet.yaml:6](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/inlet.yaml#L6))

## `esphome/boilernaya/brine/inlet_ha.yaml`

### Разделы файла

- `sensor` — Счётчик воды на входе умягчителя из Home Assistant (умный счётчик, уже заведённый в HA). vars: entity - сущность счётчика (накопительный, м³ или л), mul - литров в единице (м³ -> 1000). Обновляется так часто, как его обновляет HA; для расчёта медленной промывки этого хватает. ([inlet_ha.yaml:4](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/inlet_ha.yaml#L4))

## `esphome/boilernaya/brine/sharp.yaml`

### Разделы файла

- `interval` — Аналоговый ИК-датчик расстояния Sharp над солевым баком. Выход - на аналоговый вход платы (A0 у D1 mini, вход key_adc у плат ESP32) вместо перемычки на линию DATA. vars: kind (1 - соль), model: a21 (GP2Y0A21, 10-80 см), a02 (GP2Y0A02, 20-150 см), a710 (GP2Y0A710, 100-550 см). Питание 5 В; выход до ~3 В - можно напрямую. ([sharp.yaml:5](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/sharp.yaml#L5))

### Периодические задачи

- каждые `2s` — — ([sharp.yaml:6](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/sharp.yaml#L6))

## `esphome/boilernaya/brine/tfluna.yaml`

### Разделы файла

- `uart` — ИК-дальномер (ToF-лидар) TF-Luna / TFmini / TFmini-S над солевым баком, UART 115200. vars: kind (1 - соль), rx. Провод TX датчика -> вывод rx платы; питание 5 В, логика 3.3 В. ([tfluna.yaml:3](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/tfluna.yaml#L3))
- `interval` — — ([tfluna.yaml:7](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/tfluna.yaml#L7))

### Периодические задачи

- каждые `50ms` — — ([tfluna.yaml:8](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/tfluna.yaml#L8))

## `esphome/boilernaya/brine/vl53l0x.yaml`

### Разделы файла

- `sensor` — — ([vl53l0x.yaml:8](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/brine/vl53l0x.yaml#L8))

## `esphome/boilernaya/components/runxin/keyscan.h`

> ============================================================================ Сканер кнопок клапана (мастер обучения). Пока идёт «захват» (несколько секунд), записываем, что происходит: * на линии DATA (основная плата -> дисплей): какие адреса/байты меняются, и кадры, которые не похожи на обычные (кнопки могут идти по той же линии); * на дополнительных входах K1..K3 (свободные провода шлейфа через делитель): сколько фронтов, доля LOW, длительности импульсов и «байты» по тем же правилам, что и протокол дисплея (бит = длительность LOW, LSB первым). Шаг "idle" (ничего не нажато) запоминается как эталон, остальные шаги выводят только отличия от него. HA (приложение «Бойлерная») говорит, что нажать. ============================================================================

### Типы

- **`KeyProbe`** — — ([keyscan.h:23](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/keyscan.h#L23))
- **`OddFrame`** — необычный кадр на линии DATA ([keyscan.h:48](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/keyscan.h#L48))

### Функции

- **`intr(KeyProbe *p)`** — — ([keyscan.h:34](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/keyscan.h#L34))

## `esphome/boilernaya/components/runxin/runxin.cpp`

### Константы

| Имя | Значение | Что это | Строка |
|---|---|---|---|
| `RUNXIN_KP` | `1` |  | [runxin.cpp:351](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L351) |
| `RUNXIN_KP` | `1` |  | [runxin.cpp:368](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L368) |

### Функции

- **`seg_to_char(uint8_t p)`** — 7-сегментный код: бит0 = a ... бит6 = g ([runxin.cpp:55](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L55))
- **`RunxinComponent::gpio_intr(RunxinComponent *self)`** — ISR: сбор кадров ([runxin.cpp:91](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L91))
- **`RunxinComponent::decode_byte_(uint8_t start, uint8_t &val)`** — — ([runxin.cpp:139](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L139))
- **`RunxinComponent::push_pair_(uint8_t addr, uint8_t val)`** — — ([runxin.cpp:151](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L151))
- **`RunxinComponent::finish_frame_()`** — — ([runxin.cpp:162](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L162))
- **`RunxinComponent::setup()`** — Setup / loop ([runxin.cpp:197](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L197))
- **`RunxinComponent::slot_scan(uint32_t hold_us, uint32_t ms)`** — автоматический поиск: по очереди подгружаем каждый импульс кадров A и B и смотрим, появятся ли биты кнопок в адресе (их ставит основная плата, когда «увидела» нажатие) ([runxin.cpp:247](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L247))
- **`slot_of(uint8_t i, uint8_t &type, uint8_t &pulse)`** — слот i: 0 - первый импульс любого кадра, 1..10 - импульсы кадра A, 11..21 - кадра B ([runxin.cpp:259](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L259))
- **`RunxinComponent::slot_scan_loop_(uint32_t now)`** — — ([runxin.cpp:265](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L265))
- **`RunxinComponent::key_out_test(uint32_t ms)`** — проверка выхода: держим линию прижатой непрерывно и сравниваем, сколько фронтов и кадров видно ([runxin.cpp:297](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L297))
- **`RunxinComponent::key_out_test_loop_(uint32_t now)`** — — ([runxin.cpp:308](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L308))
- **`RunxinComponent::line_stats(uint32_t seconds)`** — — ([runxin.cpp:330](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L330))
- **`kp_high(int p)`** — — ([runxin.cpp:348](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L348))
- **`kp_low(int p)`** — — ([runxin.cpp:349](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L349))
- **`kp_release(int p)`** — — ([runxin.cpp:350](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L350))
- **`kp_out(int p, bool hi)`** — elif defined(USE_ESP32) ([runxin.cpp:353](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L353))
- **`kp_en(int p, bool en)`** — — ([runxin.cpp:359](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L359))
- **`kp_high(int p)`** — — ([runxin.cpp:365](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L365))
- **`kp_low(int p)`** — — ([runxin.cpp:366](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L366))
- **`kp_release(int p)`** — — ([runxin.cpp:367](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L367))
- **`RunxinComponent::kout_release_()`** — — ([runxin.cpp:371](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L371))
- **`RunxinComponent::inject_frame_isr_()`** — — ([runxin.cpp:382](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L382))
- **`RunxinComponent::start_press_(uint8_t keys, uint32_t ms, uint32_t every, bool quiet)`** — — ([runxin.cpp:410](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L410))
- **`RunxinComponent::inject_keys(uint32_t keys, uint32_t ms, uint32_t every, uint32_t mode)`** — диагностика: every 1 - после каждого кадра B (рабочий режим), 2 - через один, 0 - сами шлём кадры каждые 4 мс (вместо экрана, экран отключён) ([runxin.cpp:422](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L422))
- **`RunxinComponent::locked_()`** — Последовательности кнопок: «M B U D L N», у каждой можно указать время «B:3000». M - Меню, B - Назад / следующий этап / запуск регенерации, U - ▲, D - ▼, L - разблокировать (▲+▼ 6 с), N - следующий этап (только во время регенерации). Если экран заблокирован, перед первой кнопкой сама нажимается разблокировка. ([runxin.cpp:435](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L435))
- **`RunxinComponent::cur_stage_(float *rem)`** — — ([runxin.cpp:437](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L437))
- **`RunxinComponent::seq_push_(uint8_t keys, uint16_t hold, uint16_t gap, uint8_t guard)`** — — ([runxin.cpp:445](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L445))
- **`RunxinComponent::key_sequence(const std::string &seq)`** — — ([runxin.cpp:451](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L451))
- **`RunxinComponent::press_keys(uint8_t mask, uint32_t ms, uint32_t hold_us)`** — — ([runxin.cpp:480](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L480))
- **`RunxinComponent::seq_loop_(uint32_t now)`** — — ([runxin.cpp:487](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L487))
- **`inj_for_inches(float d)`** — — ([runxin.cpp:536](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L536))
- **`RunxinComponent::brine_pub_(uint8_t i, float v, float scale)`** — — ([runxin.cpp:541](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L541))
- **`RunxinComponent::brine_save_()`** — — ([runxin.cpp:545](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L545))
- **`RunxinComponent::brine_input(uint8_t kind, float dist_m)`** — — ([runxin.cpp:551](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L551))
- **`RunxinComponent::brine_flow_pulses(float total)`** — — ([runxin.cpp:556](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L556))
- **`RunxinComponent::brine_inlet_pulses(float total)`** — — ([runxin.cpp:561](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L561))
- **`RunxinComponent::brine_inlet_liters(float liters)`** — — ([runxin.cpp:566](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L566))
- **`RunxinComponent::brine_upstream_total(float m3)`** — — ([runxin.cpp:571](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L571))
- **`RunxinComponent::brine_motive_l_(float &l, uint32_t &ms)`** — литры воды, прошедшие до умягчителя (счётчик на входе точнее, иначе оксидайзер) ([runxin.cpp:577](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L577))
- **`RunxinComponent::brine_cfg(int mode, float ppl, float salt_depth, float salt_full, float inlet_pp)`** — — ([runxin.cpp:584](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L584))
- **`RunxinComponent::brine_targets_()`** — доза соли и набор воды на следующую промывку ([runxin.cpp:608](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L608))
- **`RunxinComponent::brine_status_(const char *s)`** — — ([runxin.cpp:619](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L619))
- **`RunxinComponent::brine_alert_(char cat, const char *title, const std::string &msg)`** — — ([runxin.cpp:625](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L625))
- **`RunxinComponent::brine_salt_added()`** — — ([runxin.cpp:634](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L634))
- **`RunxinComponent::brine_measure_salt(bool manual)`** — — ([runxin.cpp:643](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L643))
- **`RunxinComponent::brine_stop_(uint32_t now, const char *why)`** — — ([runxin.cpp:678](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L678))
- **`RunxinComponent::brine_indirect_(uint32_t now)`** — косвенный расчёт по медленной промывке (этап 3) ([runxin.cpp:689](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L689))
- **`RunxinComponent::brine_loop_(uint32_t now)`** — — ([runxin.cpp:735](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L735))
- **`RunxinComponent::regen_status_(const std::string &s)`** — Прервать регенерацию: на каждом этапе «Назад», пока регенерация не кончится. «Назад» жмём, только если после прошлого нажатия снова был виден экран этапа: на главном экране эта кнопка ЗАПУСКАЕТ регенерацию. Клапан считает регенерацию выполненной, поэтому повторно запускаем её сами в ближайшее время регенерации (не раньше чем через 2 часа). ([runxin.cpp:861](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L861))
- **`hhmm(int m)`** — — ([runxin.cpp:867](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L867))
- **`RunxinComponent::abort_regen()`** — — ([runxin.cpp:873](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L873))
- **`RunxinComponent::cancel_restart()`** — — ([runxin.cpp:881](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L881))
- **`RunxinComponent::rs_save_()`** — — ([runxin.cpp:887](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L887))
- **`RunxinComponent::ab_loop_(uint32_t now)`** — — ([runxin.cpp:893](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L893))
- **`RunxinComponent::rs_loop_(uint32_t now)`** — — ([runxin.cpp:933](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L933))
- **`RunxinComponent::key_frame_(uint8_t keys)`** — Кнопки клапана: биты 4..7 байта адреса. Кнопка нажата, если её бит стоит в большинстве из последних 13 кадров адреса (одиночный сбойный кадр не считается). ([runxin.cpp:959](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L959))
- **`RunxinComponent::key_names(uint8_t mask)`** — — ([runxin.cpp:978](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L978))
- **`RunxinComponent::rmt_done_(rmt_channel_handle_t ch, const rmt_rx_done_event_data_t *ev, void *arg)`** — RMT: кадр закончился (линия не менялась 1 мс). Разбираем участки прямо здесь и сразу ждём следующий кадр. ([runxin.cpp:991](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L991))
- **`RunxinComponent::rmt_start_()`** — — ([runxin.cpp:1003](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L1003))
- **`RunxinComponent::rmt_stop_()`** — — ([runxin.cpp:1033](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L1033))
- **`RunxinComponent::cap_isr_(bool lvl, uint32_t d)`** — lvl - новый уровень; d - сколько длился закончившийся участок (HIGH, если lvl = LOW) ([runxin.cpp:1041](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L1041))
- **`RunxinComponent::trace_text_(uint8_t i)`** — h - обычный HIGH (~22), H - адресный (~127), 0/1 - бит (LOW ~22 / ~47), | - пауза, *s9 - укороченный HIGH 9 мкс ([runxin.cpp:1088](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L1088))
- **`bucket_range(uint8_t b, bool high, char *out, size_t n)`** — — ([runxin.cpp:1110](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L1110))
- **`RunxinComponent::hist_text_(const uint16_t *h, const uint16_t *base, uint8_t nb, bool high, bool i)`** — покой: самые частые длительности (в секунду); шаг: где стало заметно больше/меньше, чем в покое ([runxin.cpp:1118](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L1118))
- **`RunxinComponent::start_capture(const std::string &step, float seconds)`** — — ([runxin.cpp:1142](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L1142))
- **`RunxinComponent::capture_pair_(uint8_t addr, uint8_t val)`** — — ([runxin.cpp:1179](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L1179))
- **`RunxinComponent::describe_probe_(KeyProbe &p)`** — — ([runxin.cpp:1193](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L1193))
- **`RunxinComponent::finish_capture_()`** — — ([runxin.cpp:1233](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L1233))
- **`RunxinComponent::dump_config()`** — — ([runxin.cpp:1348](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L1348))
- **`RunxinComponent::loop()`** — — ([runxin.cpp:1354](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L1354))
- **`RunxinComponent::digit_(uint8_t pos)`** — Расшифровка экрана ([runxin.cpp:1510](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L1510))
- **`RunxinComponent::process_snapshot_()`** — — ([runxin.cpp:1518](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L1518))
- **`RunxinComponent::update_regen_(uint32_t now)`** — — ([runxin.cpp:1635](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L1635))
- **`RunxinComponent::integrate_flow_(uint32_t now, bool link_ok)`** — Остаток дошёл до 0 и ждёт времени регенерации: клапан больше не уменьшает его, поэтому воду считаем по мгновенному расходу (экран расхода раз в ~минуту). ([runxin.cpp:1656](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L1656))
- **`RunxinComponent::handle_remaining_(float r)`** — — ([runxin.cpp:1682](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L1682))
- **`RunxinComponent::persist_(bool force)`** — Публикация только при изменении ([runxin.cpp:1700](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L1700))
- **`RunxinComponent::add_total(float v)`** — HA добавляет воду, посчитанную по второму клапану (когда у этого остаток 0) ([runxin.cpp:1719](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L1719))
- **`RunxinComponent::set_external(bool on)`** — — ([runxin.cpp:1733](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L1733))
- **`RunxinComponent::set_total(float v)`** — — ([runxin.cpp:1740](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L1740))
- **`RunxinComponent::publish_text_(text_sensor::TextSensor *s, std::string &last, const std::string &v)`** — — ([runxin.cpp:1750](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L1750))
- **`RunxinComponent::publish_float_(sensor::Sensor *s, float &last, float v)`** — — ([runxin.cpp:1757](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L1757))
- **`RunxinComponent::publish_bin_(binary_sensor::BinarySensor *s, int8_t &last, bool v)`** — — ([runxin.cpp:1764](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.cpp#L1764))

## `esphome/boilernaya/components/runxin/runxin.h`

### Константы

| Имя | Значение | Что это | Строка |
|---|---|---|---|
| `RUNXIN_RMT` | `1` |  | [runxin.h:18](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L18) |

### Типы

- **`RunxinComponent`** — — ([runxin.h:42](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L42))
- **`BrineOut`** — солевой бак (умягчитель): доза соли по датчику протока, косвенный расчёт раствора, уровень соли ([runxin.h:73](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L73))
- **`Anom`** — — ([runxin.h:164](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L164))

### Функции

- **`set_pin(InternalGPIOPin *pin)`** — — ([runxin.h:44](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L44))
- **`set_remaining_volume_sensor(sensor::Sensor *s)`** — — ([runxin.h:46](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L46))
- **`set_flow_rate_sensor(sensor::Sensor *s)`** — — ([runxin.h:47](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L47))
- **`set_total_used_sensor(sensor::Sensor *s)`** — — ([runxin.h:48](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L48))
- **`set_regen_stage_number_sensor(sensor::Sensor *s)`** — — ([runxin.h:49](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L49))
- **`set_stage_remaining_sensor(sensor::Sensor *s)`** — — ([runxin.h:50](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L50))
- **`set_checksum_errors_sensor(sensor::Sensor *s)`** — — ([runxin.h:51](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L51))
- **`set_display_text(text_sensor::TextSensor *s)`** — — ([runxin.h:53](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L53))
- **`set_screen_text(text_sensor::TextSensor *s)`** — — ([runxin.h:54](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L54))
- **`set_valve_time_text(text_sensor::TextSensor *s)`** — — ([runxin.h:55](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L55))
- **`set_regen_start_time_text(text_sensor::TextSensor *s)`** — — ([runxin.h:56](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L56))
- **`set_regen_stage_text(text_sensor::TextSensor *s)`** — — ([runxin.h:57](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L57))
- **`set_raw_text(text_sensor::TextSensor *s)`** — — ([runxin.h:58](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L58))
- **`set_buttons_text(text_sensor::TextSensor *s)`** — — ([runxin.h:59](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L59))
- **`set_key_out(InternalGPIOPin *pin)`** — нажатие кнопок из HA: выход на транзистор, который прижимает линию DATA к GND ([runxin.h:61](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L61))
- **`keys_busy()`** — — ([runxin.h:71](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L71))
- **`set_brine_sensor(uint8_t i, sensor::Sensor *s)`** — — ([runxin.h:75](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L75))
- **`set_brine_text(text_sensor::TextSensor *status, text_sensor::TextSensor *alert)`** — — ([runxin.h:76](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L76))
- **`brine_notify(bool refill, bool regen, bool salt)`** — — ([runxin.h:83](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L83))
- **`set_regen_control_text(text_sensor::TextSensor *t)`** — — ([runxin.h:93](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L93))
- **`set_regenerating_binary(binary_sensor::BinarySensor *s)`** — — ([runxin.h:95](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L95))
- **`set_keypad_locked_binary(binary_sensor::BinarySensor *s)`** — — ([runxin.h:96](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L96))
- **`set_menu_active_binary(binary_sensor::BinarySensor *s)`** — — ([runxin.h:97](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L97))
- **`set_data_ok_binary(binary_sensor::BinarySensor *s)`** — — ([runxin.h:98](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L98))
- **`add_key_probe(InternalGPIOPin *pin)`** — сканер кнопок ([runxin.h:100](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L100))
- **`set_key_capture_text(uint8_t i, text_sensor::TextSensor *s)`** — — ([runxin.h:101](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L101))
- **`set_adc(std::function<float()> f, float scale)`** — аналоговый вход, соединённый с линией DATA (после делителя); scale - полная шкала функции ([runxin.h:103](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L103))
- **`set_model(const std::string &m)`** — — ([runxin.h:105](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L105))
- **`get_setup_priority()`** — — ([runxin.h:111](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L111))
- **`lit_(uint8_t addr, uint8_t bit)`** — — ([runxin.h:187](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/components/runxin/runxin.h#L187))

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
- `select` — — ([oksidaizer.yaml:236](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L236))
- `switch` — — ([oksidaizer.yaml:247](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L247))
- `button` — — ([oksidaizer.yaml:260](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L260))
- `interval` — ---------------------------------------------------------------- главный цикл ([oksidaizer.yaml:284](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L284))

### Периодические задачи

- каждые `2s` — длительности этапов по экрану клапана: за регенерацию запоминаем самое большое «осталось» на каждом этапе (в начале этапа это его полное время), после регенерации записываем в настройки. Этап, которого не было, - 0 мин. Только если регенерацию видели с начала (этап 2) и без долгих пропусков связи. ([oksidaizer.yaml:288](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L288))
- каждые `5s` — — ([oksidaizer.yaml:323](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L323))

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
| Water scheme | template |  | [oksidaizer.yaml:239](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L239) |
| Septic present | template |  | [oksidaizer.yaml:248](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L248) |
| Notify regeneration forecast | template | какие уведомления отправлять (септик включается переключателем "Septic present") | [oksidaizer.yaml:250](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L250) |
| Notify regeneration start end | template |  | [oksidaizer.yaml:251](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L251) |
| Notify salt | template |  | [oksidaizer.yaml:252](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L252) |
| Notify BB20 | template |  | [oksidaizer.yaml:253](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L253) |
| Notify valve link | template |  | [oksidaizer.yaml:254](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L254) |
| Notify resource exhausted | template |  | [oksidaizer.yaml:255](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L255) |
| Oxidizer stage times auto | template | длительности этапов: автоматически по экрану клапана (в начале каждого этапа он показывает его полное время) | [oksidaizer.yaml:257](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L257) |
| Softener stage times auto | template |  | [oksidaizer.yaml:258](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L258) |
| Salt filled | template |  | [oksidaizer.yaml:262](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L262) |
| Test notification | template |  | [oksidaizer.yaml:267](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L267) |
| BB20 in replaced | template |  | [oksidaizer.yaml:273](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L273) |
| BB20 out replaced | template |  | [oksidaizer.yaml:278](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/oksidaizer.yaml#L278) |

## `esphome/boilernaya/voda/umiagchitel.yaml`

### Разделы файла

- `udp` — Плата УМЯГЧИТЕЛЯ (D1 mini): обмен данными с платой оксидайзера по сети, без HA. Если у умягчителя остаток 0 — его воду считаем по оксидайзеру. Подключается в water-softener.yaml строками: packages: voda: !include voda/umiagchitel.yaml Требует, чтобы в runxin: были заданы id датчиков (см. vstavka_umiagchitel.yaml). ([umiagchitel.yaml:9](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/umiagchitel.yaml#L9))
- `packet_transport` — — ([umiagchitel.yaml:12](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/umiagchitel.yaml#L12))
- `sensor` — — ([umiagchitel.yaml:33](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/umiagchitel.yaml#L33))
- `binary_sensor` — — ([umiagchitel.yaml:77](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/umiagchitel.yaml#L77))
- `interval` — — ([umiagchitel.yaml:96](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/umiagchitel.yaml#L96))

### Периодические задачи

- каждые `30s` — — ([umiagchitel.yaml:97](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/umiagchitel.yaml#L97))

### Сущности в Home Assistant

| Имя | Тип | Комментарий | Строка |
|---|---|---|---|
| Oxidizer board link |  |  | [umiagchitel.yaml:92](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/umiagchitel.yaml#L92) |

## `esphome/boilernaya/voda/voda_brain.h`

> ============================================================================ Логика водоподготовки на ESP32 (плата оксидайзера = "мозг"). Всё, что раньше считал Home Assistant: соль, BB20, ресурс и прогноз регенерации, байпас, септик, уведомления. HA только показывает и хранит историю. Состояние сохраняется во flash (NVS) и переживает отключения. ============================================================================

### Типы

- **`Persist`** — — ([voda_brain.h:23](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L23))
- **`In`** — — ([voda_brain.h:43](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L43))
- **`Out`** — — ([voda_brain.h:66](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L66))
- **`Brain`** — — ([voda_brain.h:82](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L82))
- **`Alert`** — — ([voda_brain.h:86](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L86))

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
| `Out` | `std::string bb_in_date, bb_out_date` | дата замены картриджа, ДД.ММ.ГГГГ | [voda_brain.h:79](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L79) |

### Функции

- **`setup()`** — — ([voda_brain.h:89](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L89))
- **`save(bool force = false)`** — — ([voda_brain.h:105](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L105))
- **`on_ox_delta(float d, const In &in)`** — ---------------- события от счётчиков ---------------- d — прирост счётчика оксидайзера (вся вода дома), м³ ([voda_brain.h:117](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L117))
- **`on_so_delta(float d, const In &in)`** — — ([voda_brain.h:134](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L134))
- **`salt_filled(float full)`** — ---------------- действия ---------------- ([voda_brain.h:150](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L150))
- **`salt_set_now(float kg)`** — — ([voda_brain.h:151](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L151))
- **`bb_replaced(bool in_side, float ox_total, uint32_t now)`** — — ([voda_brain.h:152](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L152))
- **`bb_set_used(bool in_side, float used, float ox_total)`** — — ([voda_brain.h:156](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L156))
- **`bb_set_days(bool in_side, float days, uint32_t now)`** — — ([voda_brain.h:160](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L160))
- **`test_alert()`** — — ([voda_brain.h:165](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L165))
- **`set_value(const std::string &k, float v)`** — перенос/правка внутреннего состояния (действие voda_set) ([voda_brain.h:167](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L167))
- **`tick(const In &in, Out &o)`** — ---------------- раз в несколько секунд ---------------- ([voda_brain.h:196](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L196))
- **`zero_(float r)`** — клапану надо досчитывать воду по второму (у него 0, у второго > 0, без регенераций) ([voda_brain.h:275](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L275))
- **`pos_(float r)`** — — ([voda_brain.h:276](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L276))
- **`ok_(const In &in)`** — — ([voda_brain.h:277](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L277))
- **`ox_external(const In &in)`** — — ([voda_brain.h:278](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L278))
- **`clamp_(float v, float lo, float hi)`** — — ([voda_brain.h:302](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L302))
- **`sum24_(const float *r)`** — — ([voda_brain.h:303](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L303))
- **`res_pct_(float rem, float cap)`** — — ([voda_brain.h:304](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L304))
- **`clean_(const In &in)`** — — ([voda_brain.h:309](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L309))
- **`rotate_(const In &in)`** — — ([voda_brain.h:311](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L311))
- **`sep_shift_(uint32_t ms)`** — — ([voda_brain.h:325](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L325))
- **`sep_add_min_(float l)`** — — ([voda_brain.h:333](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L333))
- **`sep_1h_(uint32_t ms)`** — — ([voda_brain.h:334](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L334))
- **`bb_(const In &in, bool in_side, float &used, float &left, float &days_left)`** — — ([voda_brain.h:336](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L336))
- **`next_regen_(const In &in, float rem, float used24, int start_min)`** — — ([voda_brain.h:351](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L351))
- **`iso_(uint32_t t)`** — — ([voda_brain.h:361](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L361))
- **`date_(uint32_t t)`** — — ([voda_brain.h:366](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L366))
- **`hhmm_(uint32_t t)`** — — ([voda_brain.h:370](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L370))
- **`regen_left_(bool regen, int st, float st_rem, const float *stages, float &left, fl)`** — — ([voda_brain.h:374](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L374))
- **`alert_(char cat, const std::string &title, const std::string &msg)`** — — ([voda_brain.h:384](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L384))
- **`regen_events_(const In &in, uint32_t ms)`** — — ([voda_brain.h:408](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L408))
- **`learn_capacity_(const In &in, uint32_t ms)`** — ресурс между регенерациями: остаток через минуту после регенерации, либо наибольший остаток ([voda_brain.h:413](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L413))
- **`notify_(const In &in, const Out &o, uint32_t ms, uint32_t ox_next, uint32_t so)`** — — ([voda_brain.h:423](https://github.com/nekrasovtn/heating_rp2040/blob/main/esphome/boilernaya/voda/voda_brain.h#L423))
