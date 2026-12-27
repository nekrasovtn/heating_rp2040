# 4. ESP32-S3 «termo2» — мост RP2040 ↔ Home Assistant

Файл: [`esphome/boilernaya/heating.yaml`](../esphome/boilernaya/heating.yaml) (≈4400 строк).
Платы: ESP32-S3 Supermini (проверена), ESP32 DevKit, ESP32-C3 Supermini — чип и номера выводов
задаёт файл платы `boards/<плата>.yaml`. ESPHome, фреймворк Arduino.
Все сущности и регистры со ссылками на строки — [reference/esphome.md](reference/esphome.md#esphomeboilernayaheatingyaml).

## Как подключается
Приложение создаёт в `/homeassistant/esphome/` маленький файл устройства:

```yaml
substitutions:
  device_name: termo2        # имя в сети (termo2.local)
  friendly_name: Termo2      # имя в HA
  rp_fw_url: "http://homeassistant.local:8123/local/rp2040/"
packages:
  board: !include boilernaya/boards/esp32s3_supermini.yaml   # какая плата (выбирается в мастере)
  boilernaya: !include boilernaya/heating.yaml
```

Файл платы содержит только чип/фреймворк и выводы (`rs485_tx`, `rs485_rx`, `runxin_pin`).
Чтобы добавить новую плату: создать `boards/<id>.yaml`, добавить её в `versions.json` (раздел `boards`
нужного контроллера) и в `BOARD_PINS`/`BOARD_PIC` в `boilernaya/app/static/index.html` (схема подключения).

а сам пакет скачивает с GitHub в `/homeassistant/esphome/boilernaya/`. Поэтому обновление —
это просто замена файлов пакета и пересборка. Ключ API и пароли берутся из `secrets.yaml`
(`boilernaya_heating_api_key`, `wifi_ssid`, `wifi_password`, `ota_password`, `boilernaya_ap_password`).

## Разделы файла по порядку

| Раздел | Что делает |
|---|---|
| `substitutions` | адрес, откуда ESP берёт файл прошивки RP2040 |
| `esphome: project: version` | **версия прошивки ESP** — её показывает HA и приложение («Обновления») |
| `logger` | логи только по сети (`baud_rate: 0`) — вывод в USB без хоста вешал ESP |
| `api`, `ota`, `wifi` | связь с HA (шифрование ключом), обновление по воздуху, Wi-Fi + запасная точка доступа |
| `uart`, `modbus` | RS-485 к RP2040 |
| `http_request` | скачивание прошивки RP2040 кусками из HA |
| `time` | время из HA → регистр текущей минуты для RP (расписания) |
| `number: HA 1..3` | улица по прежнему протоколу и индекс солнца сейчас/через час |
| `text/Погода F1` | [Горизонт, время, прогноз, ветер и запасная улица](weather-control.md). При отсутствии сущности остаётся обмен отдельными числами |
| `globals` | внутренние переменные: эхо настроек от RP, флаги синхронизации, буфер обновления RP |
| `modbus_server` | **все регистры** (см. [03-modbus-map.md](03-modbus-map.md)): `read_lambda` — отдать RP, `write_lambda` — принять от RP |
| `sensor` | температуры зон, подачи/обратки/бойлера, скважности, кВт·ч, климат, прогресс обновления RP |
| `climate` | термостаты 7 зон. Выключение термостата (OFF) = зона неактивна → в регистр режима уходит `mode \| 0x10` |
| `select`, `number`, `switch`, `datetime`, `text` | настройки (уставки, режимы, ПИД, расписание, стерилизация, адрес прошивки RP) |
| `button` | команды: назначить/освободить датчик, сбросить энергию, стерилизация сейчас/отмена, обновить RP |
| `binary_sensor` | состояния: клапаны, насосы, ошибки, связь с RP, «настройки синхронизированы» |
| `interval` | 100 мс — подача кусков прошивки RP; синхронизация настроек после загрузки (один раз); климат и стерилизация — то же для своих блоков |
| `text_sensor` | текстовые статусы: режим, неисправности, стерилизация, версия RP, найденные датчики |

## Обновление RP2040 через ESP
1. Компонент HA кладёт `firmware.bin.gz` в `/config/www/rp2040/` и пишет в ESP размер, MD5 и команду.
2. RP в `fwUpdate.poll()` видит команду, начинает запрашивать смещения (`REG_FWSTAT`).
3. Интервал 100 мс в ESP скачивает из HA блоками по 4 КБ и отдаёт RP кусками по 128 байт (`REG_FWCHUNK`).
4. RP пишет файл в LittleFS, проверяет MD5, перезагружается — загрузчик переписывает программу.
   Любая ошибка — RP остаётся на старой прошивке.
