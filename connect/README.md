# Бойлерная Connect

Для действующего VPS см. [первую установку службы и обновления из админки](UPDATES.md).
С версии 0.5.0 см. [личные подписки и обращения](MESSAGES.md) и [маркировку рекламы](ADVERTISING.md).
Для версии 0.3.0 см. [консоль и выдачу бонусов](CONSOLE.md) и [памятку по данным](PRIVACY.md).


Сервер удалённого доступа к Home Assistant для приложений «Бойлерная» и «Мой дом».
Проектные решения по подписке, FCM, платежам, масштабированию и автоматической настройке HA
описаны в [ARCHITECTURE.md](ARCHITECTURE.md).

## Что уже работает

- PostgreSQL 17 с хешами секретов, историей аудита и пулом портов `10001..65000`;
- одноразовая QR-активация дома со сроком от 10 минут до 7 дней и серверной транзакцией;
- Ed25519 lease на 30 часов, ограниченный сроком подписки, и endpoint ежедневного обновления;
- административная панель с паролем, TOTP, CSRF/Origin-проверками, поиском и пагинацией;
- создание QR, пауза/возобновление, продление и окончательный отзыв дома;
- Chisel reverse tunnel с индивидуальным ACL: только закреплённый loopback-порт, без SOCKS/VPN;
- Nginx-маршрут `home_id → 127.0.0.1:port` по защищённой cookie `connect_home`;
- HTTPS на `boilernaia.duckdns.org`, TLS 1.2/1.3, HSTS и автоматическое продление Let’s Encrypt;
- SSH только по ключам, UFW, fail2ban, unattended-upgrades, systemd sandbox и сетевой hardening;
- идемпотентная установка, проверка состояния, резервная копия PostgreSQL и восстановление узла;
- самостоятельный отзыв дома по Bearer token через `POST /connect/api/v1/homes/disconnect`;
- клиент в дополнении «Бойлерная»: QR-активация, проверка Ed25519 lease, Chisel и вкладка «Подписка».

Android поддерживает приглашения и постоянные ссылки. [Инструкция по обновлению, передаче клиенту и переходу на поддомены](MIGRATION.md). Оплата и FCM остаются в планах.
Текущий VPS является контуром разработки, а не подтверждённой нагрузочной конфигурацией на 10 000 домов.

## Требования к узлу разработки

- чистый Ubuntu Server 24.04 LTS;
- пользователь с `sudo` и входом по SSH-ключу;
- открытый исходящий доступ к Ubuntu repositories, GitHub и PyPI;
- минимум 2 vCPU, 2 ГБ RAM и 20 ГБ диска только для разработки.

Перед установкой убедитесь, что второй SSH-сеанс по ключу действительно открывается. Сценарий
отключает вход по паролю и root-login. Не запускайте его на сервере с чужими production-службами:
он изменяет глобальные настройки SSH, Nginx, Docker, UFW и sysctl.

## Установка

Ветка разработки — `developer`:

```bash
sudo apt-get update
sudo apt-get install -y git
git clone --branch developer https://github.com/nekrasovtn/heating_rp2040.git /tmp/heating_rp2040
sudo install -d -m 0755 /opt/boilernaya-connect
sudo cp -R --no-preserve=ownership,mode /tmp/heating_rp2040/connect/infra /opt/boilernaya-connect/
sudo cp -R --no-preserve=ownership,mode /tmp/heating_rp2040/connect/server /opt/boilernaya-connect/
sudo chmod 0755 /opt/boilernaya-connect/infra/scripts/*.sh
sudo /opt/boilernaya-connect/infra/scripts/bootstrap.sh
rm -rf /tmp/heating_rp2040
```

Повторный `bootstrap.sh` обновляет конфигурацию и зависимости, применяет миграции и не заменяет
существующие ключи, БД или ACL. Публичные параметры и версия Chisel находятся в `infra/versions.env`.
Секреты в репозитории не хранятся. Для другого узла до запуска измените `CONNECT_DOMAIN` и направьте
его A-запись на сервер. Порт 80 нужен для HTTP-01 challenge; далее Certbot продлевает сертификат.

Создание первого администратора:

```bash
sudo /opt/boilernaya-connect/infra/scripts/admin.sh create-admin
```

Команда один раз выводит пароль и TOTP secret. Сохраните их в менеджере паролей, добавьте TOTP в
приложение-аутентификатор и не передавайте через Git. Панель: `https://<домен>/connect/admin`.
Для сброса реквизитов используется `create-admin --reset`.

Проверка после установки и каждого изменения:

```bash
sudo /opt/boilernaya-connect/infra/scripts/verify.sh
curl -i https://boilernaia.duckdns.org/healthz
curl https://boilernaia.duckdns.org/connect/api/v1/health
```

Ожидаются все строки `OK`, HTTP 200 и JSON `{"status":"ok"}`. Порты 5432, 8080 и 9443 должны
прослушивать только loopback; снаружи доступны лишь 22, 80 и 443.

## Доступ дома

После активации клиент получает `home_id`, долгоживущий access token, параметры Chisel и lease.
Ежедневное обновление выполняется `POST /connect/api/v1/homes/lease` с Bearer token. Подпись lease
проверяется ключом из `/connect/api/v1/public-key`.

Для браузерного входа используется выданный `/connect/home/<home_id>`: он ставит Secure HttpOnly
cookie и перенаправляет на `/`. Только активная подписка присутствует в Nginx-карте. При паузе или
истечении срока маршрут исчезает, а lease возвращает 403. Секрет Chisel сохраняется для последующего
возобновления, но не даёт внешнего доступа без Nginx-маршрута. При окончательном отзыве ACL удаляется.

### Клиент в дополнении «Бойлерная»

Вкладка **«Подписка»** принимает чистый код, HTTPS-ссылку QR или `boilernaya://connect` deep link. Новые подключения используют отдельный адрес Connect. Существующие настройки сети HA и FRP сохраняются. Nginx очищает входящий X-Forwarded-For перед отправкой в дом.

Дополнение запускает Chisel только с серверными `url`, `fingerprint` и единственным разрешённым `remote`. Lease
проверяется по Ed25519, `home_id`, срокам и монотонному `config_version`; отдельный `payload` должен совпадать с
подписанным содержимым. Секрет `/data/connect.json` не входит в `GET /api/state`. Отключение останавливает локальный процесс, затем вызывает
`homes/disconnect`. При недоступности сервера задание на отзыв сохраняется до подтверждения. Образ содержит Chisel 1.13.1 для `amd64`, `aarch64` и `armv7`; архив проверяется по
SHA-256 из официального checksum-файла релиза. Если developer-обновление работает поверх старого образа без
бинарного Chisel, клиент один раз скачает тот же официальный релиз в `/data/bin`, проверит SHA-256 и ELF-формат,
после чего будет использовать локальную копию между перезапусками.

## Резервное копирование

```bash
sudo /opt/boilernaya-connect/infra/scripts/backup.sh
```

Сценарий останавливает API/агент на время согласованного snapshot, выводит путь к архиву `.tar.zst`
и создаёт рядом `.sha256`. Архив содержит:

- PostgreSQL dump в custom format;
- `/etc/boilernaya-connect`, включая закрытый ключ Chisel, lease key и ACL;
- переносимые копии `infra/` и `server/`;
- настройки SSH, sysctl, fail2ban, Nginx, Docker и UFW;
- `/etc/letsencrypt`, включая сертификаты, закрытые ключи и renewal hooks;
- манифест с датой, ОС и версиями основных компонентов.

```bash
ARCHIVE=/var/backups/boilernaya-connect/boilernaya-connect-YYYYMMDDTHHMMSSZ.tar.zst
sudo sha256sum -c "$ARCHIVE.sha256"
```

Файлы старше 14 дней удаляются при следующем запуске. Архив доступен только root, содержит секреты,
не должен попадать в Git и должен дополнительно храниться в зашифрованном внешнем хранилище.

## Восстановление и перенос

```bash
sudo /opt/boilernaya-connect/infra/scripts/restore.sh "$ARCHIVE"
```

`restore.sh` восстанавливает ключи, security-настройки и сертификаты, запускает `bootstrap.sh`, затем
выполняет `pg_restore --clean --if-exists`, запускает службы и проверку. На заполненном сервере перед
восстановлением нужен отдельный snapshot: сценарий намеренно заменяет управляемые конфигурации и БД.

Перенос на новый Ubuntu-сервер:

1. Создайте пользователя с `sudo` и своим SSH-ключом; `authorized_keys` в архив не входят.
2. Выполните `backup.sh` на старом сервере и проверьте SHA-256.
3. По защищённому каналу передайте архив на новый сервер.
4. Получите `connect/` из ветки `developer`, скопируйте архив и запустите `restore.sh`.
5. Проверьте SSH, `verify.sh`, оба health endpoint и тестовый туннель.
6. Переключите A-запись домена на новый IP. При сохранении домена и ключей клиенты используют прежние
   адреса и параметры подключения.
7. Не выключайте старый сервер, пока не истечёт DNS TTL; затем отзовите его доступы.

Создание архива и его состав проверяются на текущем узле. Полный restore на чистом VPS и нагрузочный
перенос 10 000 домов остаются обязательными проверками перед production-запуском.

## Лицензия

Основной код распространяется по PolyForm Noncommercial 1.0.0. Это source-available, а не open source
по определению OSI: коммерческое использование требует отдельного разрешения правообладателя.
Смотрите корневые `LICENSE` и `NOTICE`; сторонние компоненты сохраняют собственные лицензии.
