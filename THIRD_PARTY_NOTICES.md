# Где искать условия сторонних компонентов

Эта карта помогает найти уведомления. Для выпуска состав зависимостей сверяется с конкретной сборкой.

| Поставка | Материалы для проверки |
|---|---|
| «Мой дом», веб и Android | [HAWS и Inter](boilernaya/app/dom/THIRD-PARTY.txt), [лицензия HAWS](boilernaya/app/dom/HAWS-LICENSE.md), [лицензия Inter](boilernaya/app/dom/INTER-LICENSE.txt) |
| Android | [ZXing](android/ZXING-LICENSE.txt), LICENSE.txt и NOTICE.txt из поставки Kotlin, копируемые при сборке APK |
| Аддон | [Dockerfile](boilernaya/Dockerfile), лицензии пакетов базового образа, установленных библиотек и утилит |
| Connect | [Зафиксированные зависимости](connect/server/requirements.lock) и уведомления фактически включённых пакетов |
| Панель TPP06 | [Сведения о компонентах](esphome/boilernaya/tpp06/THIRD_PARTY.md) |

Сохраняйте исходные уведомления и тексты, обязательные для каждого компонента.
Ссылки на реестр не заменяют передачу лицензий, исходников и других материалов там,
где такая передача обязательна.
