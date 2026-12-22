# Бойлерная Connect

Сервер удалённого доступа к Home Assistant для приложений «Бойлерная» и «Мой дом».
Проектные решения по подписке, FCM, платежам, масштабированию и автоматической настройке HA
описаны в [ARCHITECTURE.md](ARCHITECTURE.md).

## Что уже работает

- отдельный Chisel server с постоянным ключом и пустым списком доступа;
- listener только на `127.0.0.1:9443`, без публикации служебного порта;
- HTTPS на `boilernaia.duckdns.org`, TLS 1.2/1.3, HSTS и HTTP → HTTPS redirect;
- Let’s Encrypt с автоматическим продлением и reload Nginx после продления;
- Nginx: `/healthz` → 200, остальные запросы → 404;
- SSH только по ключам, UFW, fail2ban, unattended-upgrades и сетевой hardening;
- идемпотентная установка, проверка состояния, резервная копия и восстановление базового узла.

Это ещё не готовый сервис для пользователей. Connect API, PostgreSQL, административная панель,
QR-активация, подписки, оплата, FCM и клиент HA находятся в разработке. Текущая конфигурация
не принимает дома, потому что `infra/config/users.json` пуст.

## Требования к узлу разработки

- чистый Ubuntu Server 24.04 LTS;
- пользователь с `sudo` и входом по SSH-ключу;
- открытый исходящий доступ к Ubuntu repositories и GitHub;
- минимум 2 vCPU, 2 ГБ RAM и 20 ГБ диска только для разработки, не для 10 000 домов.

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
sudo cp -a /tmp/heating_rp2040/connect/infra /opt/boilernaya-connect/
sudo chmod 0755 /opt/boilernaya-connect/infra/scripts/*.sh
sudo /opt/boilernaya-connect/infra/scripts/bootstrap.sh
rm -rf /tmp/heating_rp2040
```

Повторный `bootstrap.sh` обновляет конфигурацию и не заменяет существующий ключ Chisel или ACL.
Публичные параметры и версия Chisel находятся в `infra/versions.env`. Секреты в репозитории не хранятся.
Для другого узла до запуска измените `CONNECT_DOMAIN` и направьте его A-запись на сервер. Порт 80 должен
быть доступен для HTTP-01 challenge; дальше сертификат продлевается таймером Certbot без email-аккаунта.

Проверка после установки и каждого изменения:

```bash
sudo /opt/boilernaya-connect/infra/scripts/verify.sh
curl -i https://boilernaia.duckdns.org/healthz
```

Ожидаются все строки `OK`, ответ `/healthz` 200 и недоступный снаружи TCP-порт 9443.

## Резервное копирование

```bash
sudo /opt/boilernaya-connect/infra/scripts/backup.sh
```

Сценарий выводит путь к архиву `.tar.zst` и создаёт рядом `.sha256`. Архив содержит:

- `/etc/boilernaya-connect`, включая закрытый ключ Chisel и ACL;
- переносимую копию `infra/`;
- настройки SSH, sysctl, fail2ban, Nginx, Docker и UFW;
- `/etc/letsencrypt`, включая сертификаты, закрытые ключи и renewal hooks;
- манифест с датой, ОС и версиями основных компонентов.

Проверка контрольной суммы:

```bash
ARCHIVE=/var/backups/boilernaya-connect/boilernaya-connect-YYYYMMDDTHHMMSSZ.tar.zst
sudo sha256sum -c "$ARCHIVE.sha256"
```

Файлы старше 14 дней удаляются при следующем запуске. Архив доступен только root, содержит секреты,
не должен попадать в Git и должен дополнительно храниться в зашифрованном внешнем хранилище.
На данном этапе PostgreSQL и пользовательских данных ещё нет, поэтому database dump в архив не входит.

## Проверка восстановления

```bash
sudo /opt/boilernaya-connect/infra/scripts/restore.sh "$ARCHIVE"
```

`restore.sh` восстанавливает сохранённые ключи и security-настройки, устанавливает недостающие пакеты,
перезапускает службы и завершается полной проверкой. На заполненном сервере перед испытанием нужен
отдельный snapshot: восстановление намеренно заменяет управляемые конфигурации.

## Перенос на другой сервер

1. Заранее уменьшите TTL DNS после появления домена.
2. Создайте на новом Ubuntu-сервере пользователя с `sudo` и своим SSH-ключом. authorized_keys в архив
   не входят, чтобы перенос не заблокировал администратору доступ.
3. Выполните `backup.sh` на старом сервере и проверьте SHA-256.
4. По защищённому каналу передайте архив на новый сервер, например в `/root/connect-migration.tar.zst`.
5. На новом сервере получите сценарий из ветки `developer` и восстановите архив:

   ```bash
   git clone --branch developer https://github.com/nekrasovtn/heating_rp2040.git /tmp/heating_rp2040
   sudo /tmp/heating_rp2040/connect/infra/scripts/restore.sh /root/connect-migration.tar.zst
   rm -rf /tmp/heating_rp2040
   ```

6. Проверьте `/healthz`, SSH по ключу и недоступность порта 9443 снаружи.
7. Переключите DNS на новый IP. При сохранении домена и архивного ключа дома смогут использовать
   прежние адреса и параметры подключения после реализации клиентской части.
8. Не выключайте старый сервер, пока не истечёт DNS TTL и не пройдут проверки туннеля, push и платёжных
   webhooks. Затем отзовите старые серверные доступы.

Восстановление на том же пустом контуре проверено. Перенос с работающей PostgreSQL и 10 000 домов —
отдельный обязательный нагрузочный и recovery-тест после появления этих компонентов.

## Лицензия

Основной код распространяется по PolyForm Noncommercial 1.0.0. Это source-available, а не open source
по определению OSI: коммерческое использование требует отдельного разрешения правообладателя.
Смотрите корневые `LICENSE` и `NOTICE`; сторонние компоненты сохраняют собственные лицензии.
