# Деплой Pelsmasher на Hetzner

## Как это устроено

- **bootstrap-server.sh** — одноразовая настройка нового сервера: пакеты, PostgreSQL, systemd-юниты, пользователь `deploy` без root-прав, ежедневные бэкапы. Запускается один раз (и повторно — если нужно что-то переприменить), от `root`.
- **deploy.sh** — рутинный деплой: собирает frontend и backend, заливает на сервер и перезапускает сервис. Работает от имени непривилегированного пользователя `deploy` — root по SSH для этого больше не нужен. Этот же скрипт используется и вручную с твоего Mac, и в GitHub Actions.
- **.github/workflows/deploy.yml** — деплой по кнопке в GitHub (Actions → Deploy → Run workflow). Ключ от `deploy`-пользователя лежит в secrets репозитория.

## Первоначальная настройка нового сервера

```bash
ssh-keygen -t ed25519 -f ~/.ssh/pelsmasher_deploy -N "" -C "deploy@pelsmasher"
cd /Users/iljalushpajev/Documents/Pelsmasher
./deploy/bootstrap-server.sh IP_СЕРВЕРА ~/.ssh/pelsmasher_deploy.pub
```

Дальше один раз вручную (от root) заливаются systemd/nginx конфиги:

```bash
scp deploy/pelsmasher-backend.service root@IP_СЕРВЕРА:/etc/systemd/system/pelsmasher-backend.service
scp deploy/nginx-pelsmasher.conf root@IP_СЕРВЕРА:/etc/nginx/sites-available/pelsmasher
ssh root@IP_СЕРВЕРА 'ln -sf /etc/nginx/sites-available/pelsmasher /etc/nginx/sites-enabled/pelsmasher && rm -f /etc/nginx/sites-enabled/default && systemctl daemon-reload && systemctl enable pelsmasher-backend && nginx -t && systemctl reload nginx'
```

## Деплой изменений (после первоначальной настройки)

**Вручную с Mac:**

```bash
eval "$(ssh-agent -s)"
ssh-add ~/.ssh/pelsmasher_deploy
cd /Users/iljalushpajev/Documents/Pelsmasher
SSH_USER=deploy ./deploy/deploy.sh IP_СЕРВЕРА
```

**Через GitHub Actions (по кнопке):**

1. В настройках репозитория `Settings → Secrets and variables → Actions` добавь:
   - `DEPLOY_SSH_KEY` — приватный ключ `~/.ssh/pelsmasher_deploy` целиком (`pbcopy < ~/.ssh/pelsmasher_deploy`, вставить как есть)
   - `DEPLOY_HOST` — IP сервера
2. Вкладка `Actions` → `Deploy` → `Run workflow`.

Деплой не автоматический на каждый push — запускается только вручную кнопкой. Это осознанный выбор, пока в проекте нет тестов: удобнее решать самому, когда катить на прод.

## Миграции базы данных (Flyway)

Схема управляется через Flyway (`backend/src/main/resources/db/migration/`), а не через Hibernate `ddl-auto`. `V1__baseline.sql` — снимок схемы на момент перехода с H2 на Postgres.

Чтобы изменить схему:

1. Создай новый файл `backend/src/main/resources/db/migration/V2__что_то.sql` (нумерация по возрастанию, имя после `__` — просто описание).
2. Напиши в нём чистый SQL (`ALTER TABLE ...`, `CREATE INDEX ...` и т.д.).
3. Задеплой как обычно — Flyway применит новую миграцию автоматически при старте бэкенда.

Никогда не редактируй уже применённую миграцию (`V1`, `V2`, ...) — Flyway хранит контрольные суммы и откажется стартовать, если файл изменился после применения. Для правок делай новую миграцию.

## База данных

- Локально: `docker compose up -d` в `backend/` — Postgres на `127.0.0.1:5432`, база/юзер/пароль `pelsmasher`/`pelsmasher`/`pelsmasher`.
- На проде: Postgres слушает только `127.0.0.1` (не торчит наружу). Подключаться через SSH-туннель:
  ```bash
  ssh -N -L 5433:127.0.0.1:5432 root@IP_СЕРВЕРА
  ```
  затем TablePlus/psql на `127.0.0.1:5433`, база `pelsmasher`, юзер `pelsmasher`. Пароль — в `/etc/pelsmasher/backend.env` на сервере (сгенерирован один раз при бутстрапе).
- Бэкапы: ежедневно в 03:30 UTC на сервере плюс копия на Mac — см. раздел «Бэкапы и восстановление».

## Бэкапы и восстановление

Две копии:

- **Сервер:** `pelsmasher-backup.timer` ежедневно в 03:30 UTC кладёт дамп в `/var/backups/pelsmasher/`, хранится 14 дней.
- **Mac:** launchd-задача раз в день (в 12:00 и при входе в систему) скачивает новые дампы в `~/PelsmasherBackups/`. Хранятся последние 90 штук. Считаются именно штуки, а не дни: если сервер пропадёт, копии на Mac не удалятся по возрасту.

Дампы не зашифрованы отдельно: они не покидают твои машины, на Mac их защищает FileVault. Внутри — email-ы и хеши паролей, поэтому не клади их в облачные папки и в репозиторий.

### Установка (один раз, и после переезда на новый сервер)

После `bootstrap-server.sh`, с Mac:

```bash
./deploy/setup-backup-pull.sh IP_СЕРВЕРА
```

Нужен root-доступ по SSH. Скрипт:

- создаёт ключ `~/.ssh/pelsmasher_backup` (без пароля, чтобы задача работала сама);
- заводит на сервере пользователя `pelsmasher-backup`, чей ключ умеет только перечислить и скачать дампы;
- делает свежий дамп, скачивает его и включает ежедневную задачу.

После изменения скриптов бэкапа запусти его ещё раз.

### Проверить, что всё работает

```bash
tail -n 5 ~/Library/Logs/pelsmasher-backup.log
```

Если свежей копии нет больше 48 часов, Mac покажет уведомление. Пока Mac выключен, копии не скачиваются и уведомлений нет; сервер хранит 14 дней, так что после перерыва до двух недель дампы не пропускаются. Но если сервер погибнет, пока Mac выключен, пропадёт всё после последней скачанной копии.

### Проверить, что дамп восстанавливается

Нужен запущенный Docker Desktop. Скрипт поднимает временный Postgres, загружает туда самый свежий дамп, печатает число строк по таблицам и удаляет контейнер:

```bash
./deploy/restore-check.sh
```

Стоит запускать время от времени и после крупных миграций.

### Восстановить локально для разработки

Дамп одной базы не содержит роли, а на проде кроме `pelsmasher` есть роль только для чтения `claude_ro` — её нужно создать до загрузки, иначе она остановится с ошибкой `role "claude_ro" does not exist`.

База из `backend/docker-compose.yml`. Старая локальная база не удаляется, а переименовывается. Останови локальный backend, затем из `backend/`:

```bash
docker compose up -d
docker compose exec postgres psql -U pelsmasher -d postgres -c 'ALTER DATABASE pelsmasher RENAME TO pelsmasher_old'
docker compose exec postgres createdb -U pelsmasher pelsmasher
docker compose exec postgres createuser -U pelsmasher claude_ro
gzip -dc ~/PelsmasherBackups/ИМЯ_ДАМПА.sql.gz | sed '/^SET transaction_timeout = /d' | docker compose exec -T postgres psql -U pelsmasher -d pelsmasher -v ON_ERROR_STOP=1 --single-transaction
```

`sed` убирает настройку, которой нет в локальном PostgreSQL 16 (дамп снят на 18).

### Восстановить на сервере (в том числе на новом)

1. Новый сервер сначала настрой по разделу «Первоначальная настройка», включая деплой.
2. Выбери дамп в `~/PelsmasherBackups/`. Если данные испортились, бери дамп, снятый до поломки.
3. Останови backend и замени базу пустой (старая сохраняется под именем `pelsmasher_old`):

```bash
ssh root@IP_СЕРВЕРА "systemctl stop pelsmasher-backend && runuser -u postgres -- psql -c 'ALTER DATABASE pelsmasher RENAME TO pelsmasher_old' && runuser -u postgres -- createdb -O pelsmasher pelsmasher"
```

4. Создай роль `claude_ro`, на которую ссылается дамп (на старом сервере она уже есть, тогда этот шаг пропусти). Пароль ей при необходимости задаётся отдельно:

```bash
ssh root@IP_СЕРВЕРА "runuser -u postgres -- createuser claude_ro"
```

PostgreSQL на новом сервере должен быть не старше того, с которого снят дамп (сейчас 18; версия написана в начале дампа).

5. Загрузи дамп:

```bash
gzip -dc ~/PelsmasherBackups/ИМЯ_ДАМПА.sql.gz | ssh root@IP_СЕРВЕРА "runuser -u postgres -- psql -d pelsmasher -q -v ON_ERROR_STOP=1 --single-transaction"
```

6. Запусти backend и проверь вход и историю тренировок:

```bash
ssh root@IP_СЕРВЕРА "systemctl start pelsmasher-backend && systemctl status pelsmasher-backend --no-pager"
```

7. На новом сервере снова запусти `./deploy/setup-backup-pull.sh IP_СЕРВЕРА`.

## Если что-то пошло не так

Проверить backend на сервере:

```bash
ssh root@IP_СЕРВЕРА
systemctl status pelsmasher-backend
journalctl -u pelsmasher-backend -n 80 --no-pager
```

Проверить Nginx:

```bash
nginx -t
systemctl status nginx
```

Перезапустить backend (можно и от `deploy`-пользователя, без root):

```bash
sudo systemctl restart pelsmasher-backend
```
