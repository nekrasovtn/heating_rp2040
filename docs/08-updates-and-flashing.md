# 8. Обновления и прошивка

## Что откуда обновляется

| Что | Откуда | Как |
|---|---|---|
| Приложение | этот репозиторий (`repository.yaml`) | магазин приложений HA; можно включить автообновление в приложении |
| Компонент | внутри приложения | после обновления приложения — кнопка на вкладке «Обновления», затем перезапуск HA |
| RP2040 | `ota/` (`manifest.txt` + `firmware.bin.gz`) | по воздуху через ESP, ~12 мин, кнопка «Обновить» |
| ESP (отопление, оксидайзер, умягчитель) | `esphome/boilernaya/` + `versions.json` | приложение скачивает пакет, ESPHome Device Builder собирает и шлёт по воздуху, 3–10 мин |

## Первая прошивка
* **ESP-платы** — мастер настройки, шаг «Прошивка»: плату подключают USB-кабелем к компьютеру с HA,
  «Найти плату на USB» → «Прошить». Нужно приложение **ESPHome Device Builder** (Настройки → Приложения → Магазин).
  После прошивки плата подключается к Wi-Fi, и приложение добавляет её в HA.
* **RP2040** — один раз с любого компьютера: зажать BOOT, подключить USB, появится диск `RPI-RP2`,
  скопировать на него [`ota/firmware.uf2`](../ota/firmware.uf2). Дальше только по воздуху.

## Как выпустить новую версию

**RP2040:**
1. Правки в `firmware/heating_rp2040/`, увеличить `FW_VERSION_CODE` в `config.h` (681 = 6.8.1).
2. Arduino IDE → «Экспорт бинарного файла»: получить `.bin` и `.uf2`.
3. `gzip -9 -n heating_rp2040.ino.bin` → `ota/firmware.bin.gz`; `.uf2` → `ota/firmware.uf2`.
4. `ota/manifest.txt` (одна строка): `<размер .bin> <md5 .bin> <FW_VERSION_CODE>`.

**ESP:**
1. Правки в `esphome/boilernaya/…`.
2. Поднять `esphome: project: version` в yaml **и** то же число в `versions.json`.
3. Новый файл — добавить его в список `files` в `versions.json`.

**Компонент и приложение:**
1. `VERSION` в `custom_components/boilernaya/const.py` и `manifest.json`; `version` в `boilernaya/config.yaml`.
2. `tools/sync_app.sh` — копирует компонент в приложение.
3. `python3 -m pytest tests/` и `python3 tools/gen_docs.py`.
4. Коммит и push в `main` — HA увидит обновление после «Проверить обновления».

## Безопасность
Пароли Wi-Fi, ключи API и UDP хранятся только в `/homeassistant/esphome/secrets.yaml`.
В репозитории — только `!secret имя`. Перед обновлением приложение кладёт копию старых файлов
в `esphome/.boilernaya-backup/<время>/` и `<файл>.bak-<время>`.
