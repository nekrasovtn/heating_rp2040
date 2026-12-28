# Документация «Бойлерной»

**27 декабря 2026 · отопление на проверке у владельца.** [Состояние на 39b81a7](heating-context.md) · [Журнал проверки](heating-field-test.md) · [Дальнейший план](heating-next.md) · [Настенный экран](moy-dom-screen-context.md)

[Галерея](../boilernaya/README.md) · [Презентация в PDF](boilernaya.pdf) · [Руководство пользователя](../boilernaya/DOCS.md) · [Android](../android/README.md)

Здесь описано, как устроены все части системы и где в коде что лежит.
Читать лучше по порядку: сначала общая схема, потом нужная часть.

| Документ | О чём |
|---|---|
| [01-architecture.md](01-architecture.md) | Общая схема: какие платы, кто кому что передаёт, где хранятся настройки |
| [02-rp2040.md](02-rp2040.md) | Прошивка RP2040 (мозг отопления): главный цикл, каждый модуль, как поменять поведение |
| [03-modbus-map.md](03-modbus-map.md) | Карта регистров Modbus между RP2040 и ESP32-S3 и как добавить новый регистр |
| [04-esp-heating.md](04-esp-heating.md) | ESPHome-прошивка ESP32-S3 «termo2»: мост RP2040 ↔ Home Assistant |
| [05-esp-water.md](05-esp-water.md) | Водоочистка: плата оксидайзера (мозг, `voda_brain.h`), плата умягчителя, компонент `runxin` |
| [06-integration.md](06-integration.md) | Компонент Home Assistant `custom_components/boilernaya` по файлам |
| [07-app.md](07-app.md) | Приложение (боковая панель): сервер, генератор панелей, интерфейс, мастер |
| [08-updates-and-flashing.md](08-updates-and-flashing.md) | Обновления: RP2040 по воздуху, ESP через ESPHome, первая прошивка по USB, выпуск новой версии |
| [reference/](reference/) | Автоматический справочник: каждая функция, константа, регистр и сущность со ссылкой на строку в GitHub |

Справочник в `reference/` собирается скриптом `python3 tools/gen_docs.py` —
запускайте его после правок кода, чтобы ссылки на строки не устаревали.

## Где что лежит в репозитории

```
firmware/heating_rp2040/     исходники прошивки RP2040 (Arduino IDE, ядро arduino-pico)
ota/                         готовая прошивка RP2040 для обновления по воздуху + firmware.uf2 для первой прошивки
esphome/boilernaya/          прошивки ESP (пакеты ESPHome) + versions.json (номера версий)
custom_components/boilernaya компонент Home Assistant (ставится приложением или через HACS)
boilernaya/                  приложение для Home Assistant (Supervisor add-on)
tests/                       тесты логики компонента (pytest)
tools/                       служебные скрипты: синхронизация компонента в приложение, генератор справочника
docs/                        эта документация
```
