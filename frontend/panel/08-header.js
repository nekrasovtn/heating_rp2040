/*
 * Бойлерная: свои панели Home Assistant «Отопление» и «Водоочистка» + карточки для обычных панелей.
 *
 * Собирается из frontend/panel/*.js скриптом tools/build_panel.sh в
 * custom_components/boilernaya/www/boilernaya-panel.js (без сборщиков и зависимостей).
 *
 * Карточки:  custom:boilernaya-heating-scheme-card | custom:boilernaya-water-scheme-card
 *            custom:boilernaya-zone-card (zone: 1..7)
 */
const BNP_VERSION = "2.0.0";

