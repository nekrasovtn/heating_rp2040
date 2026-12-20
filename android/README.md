# Мой дом для Android

Тестовая версия 0.2.1, пакет `ru.boilernaya.home.dev`. Нужны Android 8 (API 26)
или новее и актуальный Android System WebView. Приложение совместимо с установленным
HA Companion и не заменяет его. Инструкция по установке — в [документации](../boilernaya/DOCS.md).

## Архитектура

- Kotlin отвечает за выбор сервера, обнаружение HA через Android NSD, проверку адреса,
  Android App Activity и системную кнопку «Назад».
- `prepare.py` собирает локальный интерфейс из тех же файлов, что сервер Бойлерной.
  WebView загружает его из APK по зарезервированному пути `/boilernaya-android/`
  на выбранном origin. Размещать файлы по этому пути в HA не требуется.
- Авторизация HA и WebSocket работают через home-assistant-js-websocket.
  Чужие домены и переходы на сторонние страницы блокируются. Вход через внешних
  провайдеров, требующих смены домена, в этой версии не поддерживается.
  Приложение работает с доступными текущему пользователю сущностями HA.
  Для совместного редактирования раскладки с «Обзором дома» установите «Мой дом»
  в «Панелях» Бойлерной до первой настройки раскладки на телефоне.
- Ссылка `boilernaya://connect?server=...` передаёт только кодированный адрес.
  Открытие ссылки заполняет поле. Подключение подтверждает пользователь.
  При отсутствии схемы используется HTTPS. В режиме HTTP допускаются локальные
  адреса IPv4, ULA IPv6, localhost и имена в .local и .home.arpa. Проверка имени
  локальной зоны не гарантирует безопасность сети. Предпочтителен HTTPS.
- В настройках приложения хранится адрес, в WebView localStorage — сеанс HA,
  привязанный к origin. Резервное копирование отключено. Keystore для токенов
  пока не используется. Выбирайте только доверенный сервер. Для выхода с отзывом
  токена нужна связь с сервером. Забывание сервера очищает локальные данные приложения.
- Сборка не содержит исходников HA Companion. Уведомления об авторстве и лицензии
  Kotlin, home-assistant-js-websocket и Inter входят в APK. См. «Ещё» → «О приложении».

## Сборка

Сборка проверена на Linux с Java 21, Kotlin CLI 2.1.20, Android SDK Platform 35,
Build Tools 35.0.0, Python 3 с aiohttp, zip и unzip. Укажите ANDROID_HOME и
KOTLIN_HOME. Android Gradle Plugin не требуется. Запуск из корня репозитория.

```bash
./android/build.sh
```

Без ключа создаётся неподписанный android/build/unsigned.apk. Для подписанной
сборки передайте через защищённое окружение DOM_KEYSTORE (путь к хранилищу с
одним ключом) и DOM_STORE_PASS (пароль). Выход — android/build/moy-dom.apk.
Ключ не входит в исходники. При смене подписи обновление существующей установки
невозможно обычной установкой поверх старого пакета. Для выпуска используйте
отдельный постоянный идентификатор приложения и ключ владельца.

## Проверки и публикация в developer

```bash
kotlinc android/src/Server.kt android/tests/ServerTest.kt -include-runtime -d android/build/test.jar
java -jar android/build/test.jar
CHROMIUM_PATH=/usr/bin/chromium node android/tests/client.cjs android/build/moy-dom.apk
adb install -r android/build/moy-dom.apk
```

Тест клиента требует Node.js и Playwright. Он открывает ресурсы APK в Chromium
с имитацией API и WebSocket HA. Он не подключается к пользовательскому дому.

При следующей публикации увеличьте versionCode и versionName, синхронизируйте
версию в HomeActivity.kt, пересоберите APK. После проверки подписи скопируйте
его в boilernaya/app/android/moy-dom.apk, обновите ANDROID_VERSION и ANDROID_SHA256
в boilernaya/app/server.py. Запустите pytest -q tests/test_dom_install.py.
Дополнение проверяет SHA-256 перед выдачей файла по своему Ingress только на
канале developer. APK в публичном репозитории доступен отдельно.
