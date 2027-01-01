# Происхождение и условия зависимостей

Код компонента `boiler_panel`, шаблоны, собственное оформление и скрипты сборки написаны для данного проекта. Перенесён пакет `nekrasovtn/tpp06-boilernaya` версии 0.2.0, коммит `fd5d72d8f2e55e739e4c00a9bfd46c483e81f2d0`. В прошивке используются документированные интерфейсы Linux (framebuffer, evdev, sysfs) и аппаратные факты, полученные при диагностике TPP06-Z-AK.

Программное оформление соответствует собственному проекту владельца [heating_rp2040](https://github.com/nekrasovtn/heating_rp2040). Использованы его визуальные принципы, идентификаторы сущностей и назначение функций. Исходники и графические ресурсы TPP06-smart-panel-project стороннего автора в проект не включены.

Мастер обслуживания и служба запуска разработаны в проекте «Бойлерная». При подготовке изучены [описание устройства и порядок первой установки](https://github.com/Philiphall6/TPP06-smart-panel-project/tree/287fc0bbadb90aa58f3e7518f7c85d4ab433dde9). Для связи с панелью приложение вызывает установленный инструмент ADB из [android-tools](https://pkgs.alpinelinux.org/package/v3.20/community/x86_64/android-tools). На панели используются штатные Linux, BusyBox и сетевые утилиты. Их бинарные файлы в программу ESPHome не добавляются.

## Основные внешние зависимости

| Компонент | Источник и условия |
|---|---|
| ESPHome 2026.11.1 | [ESPHome, LICENSE](https://github.com/esphome/esphome/blob/2026.11.1/LICENSE) — GPLv3 для C/C++ runtime, MIT для Python и других частей |
| LVGL 9.6.0 | [LVGL, LICENCE.txt](https://github.com/lvgl/lvgl/blob/v9.6.0/LICENCE.txt) — MIT |
| Inter | [Inter, LICENSE.txt](https://github.com/rsms/inter/blob/master/LICENSE.txt) — SIL Open Font License 1.1 |
| Noise-C | [ESPHome Noise-C, LICENSE](https://github.com/esphome-libs/noise-c/blob/62c2fdca7a874ea898761147bb062ca1cde9f36d/LICENSE) — MIT |
| libsodium | [libsodium, LICENSE](https://github.com/jedisct1/libsodium/blob/master/LICENSE) — ISC |
| OpenSSL 3.5.10 | [OpenSSL Library](https://www.openssl-library.org/source/) — Apache License 2.0 |
| GNU toolchain | Условия GCC runtime exception, glibc и других статически скомпонованных библиотек входят в дистрибутив используемого инструментария |

Сборка напрямую использует официальные версии библиотек. Для распространения собранного ELF следует приложить соответствующие уведомления об авторских правах и лицензии, исходники полного комбинированного GPLv3-приложения и инструкции его сборки.

В корнях репозиториев `tpp06-boilernaya`, `heating_rp2040` и исходного `TPP06-smart-panel-project` на момент интеграции нет общего файла LICENSE. Публичная доступность сама по себе не предоставляет право копировать чужой код. Поэтому исходники и графические ресурсы `TPP06-smart-panel-project` сюда не включаются. Перед публикацией владелец собственного кода TPP06 должен явно выбрать и добавить условия распространения, совместимые с GPLv3; это не делается автоматически. Описание происхождения кода не заменяет юридический аудит авторства.
