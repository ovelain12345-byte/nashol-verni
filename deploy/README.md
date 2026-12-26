# Деплой «нашёл — верни» на сервер (Docker + Caddy + HTTPS)

## Что получится

```
Интернет ──▶ Caddy (80/443, HTTPS Let's Encrypt)
               ├── /assets/*  → статика из collectstatic (наши assets + Django admin)
               └── всё остальное → web: Gunicorn/Django (HTML-страницы, API, /admin/)
                                     └── db: PostgreSQL 16 (данные только внутри сети Docker)
```

- Один сервер, три контейнера: `caddy`, `web`, `db`.
- Наружу открыты только 80 и 443 (Caddy). `web` и `db` недоступны из интернета.
- HTTPS-сертификат для `нашел-верни.рф` Caddy выпускает и продлевает сам.
- Миграции Django применяются автоматически при старте `web` (entrypoint).
- Первый администратор создаётся из `.env` (`DJANGO_SUPERUSER_*`), если задан.

## Домен `нашел-верни.рф`

Домен в punycode:

| Домен | Punycode |
|---|---|
| `нашел-верни.рф` | `xn----7sbhkcsrng3a6f.xn--p1ai` |
| `www.нашел-верни.рф` | `www.xn----7sbhkcsrng3a6f.xn--p1ai` |

В `.env` и `Caddyfile` используется punycode — так надёжнее для Caddy, Django и заголовков `Host`/`Origin`.
В браузере пользователи по-прежнему вводят `нашел-верни.рф`.

> **Важно:** домен — `нашел-верни.рф` (без буквы **ё**), его punycode
> `xn----7sbhkcsrng3a6f.xn--p1ai`. Домен `нашёл-верни.рф` (с ё) — это **другой** домен
> (`xn----7sbhmpomf0a9e1e.xn--p1ai`); не перепутайте при настройке DNS и не подменяйте его в конфигах.
> Проверить punycode любого домена: `node -e "console.log(require('url').domainToASCII('ваш-домен.рф'))"`.

### Что сделать в DNS сейчас

Пока A-записи домена не указывают на IP сервера, `https://нашел-верни.рф` не откроется, а Caddy/edge
не сможет выпустить сертификат — это ожидаемо. Сейчас домен может быть припаркован у регистратора
(например, указывать на чужой/парковочный IP) — существующие A-записи `@` и `www` нужно **заменить**
на IP сервера (например, `203.0.113.10`):

1. В панели регистратора домена измените/добавьте записи:
   - **A** для `@` (сам домен) → `203.0.113.10`;
   - при желании **A** для `www` → `203.0.113.10` (или CNAME `www` → `@`);
   - если у сервера есть IPv6 — **AAAA** для `@` → IPv6.
2. TTL поставьте 300 секунд и подождите 5–60 минут (иногда до нескольких часов).
3. Проверьте, что домен уже указывает на сервер:
   ```bash
   dig +short xn----7sbhkcsrng3a6f.xn--p1ai
   # должен вывести IP сервера; можно также:
   nslookup нашел-верни.рф 1.1.1.1
   ```
4. После этого перезапустите Caddy, чтобы он сразу запросил сертификат:
   ```bash
   cd /opt/nashol-verni
   docker compose restart caddy
   docker compose logs -f caddy
   ```
   В логах должно появиться `certificate obtained successfully` (или подобное). Caddy сам продлевает сертификат.

Если используете Cloudflare: на время выпуска сертификата лучше включить «DNS only» (серое облако);
при проксировании нужен режим SSL/TLS **Full (strict)** и корректная работа HTTP-01 challenge.
Если с Cloudflare не получается — проще временно отключить прокси.

## Что нужно на сервере

- VPS с Linux (инструкции для Ubuntu 22.04/24.04; подойдёт Debian).
- 1 CPU / 1 ГБ RAM достаточно (Gunicorn по умолчанию 2 воркера).
- Установлены **Docker Engine** и плагин **Docker Compose v2** (`docker compose`).
- Открыты порты **22** (SSH), **80/tcp**, **443/tcp** (и 443/udp, если нужен HTTP/3).
- На сервере нет другого веб-сервера на 80/443 (или он освобождён/проксирует на Caddy).

### Установка Docker (Ubuntu)

```bash
ssh root@IP_СЕРВЕРА

apt update && apt install -y git curl
curl -fsSL https://get.docker.com | sh
systemctl enable --now docker

# чтобы работать без sudo (перелогиньтесь после команды)
usermod -aG docker "$USER"
```

Если включён `ufw`:

```bash
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw enable
```

Проверьте, что порты 80/443 свободны: `ss -ltnp | grep -E ':80|:443'` (пусто — хорошо).

## Первый деплой

### 1. Код на сервер

```bash
mkdir -p /opt && cd /opt
git clone https://github.com/ovelain12345-byte/nashol-verni.git
cd nashol-verni
```

Если репозиторий приватный — используйте deploy key / PAT или скопируйте проект архивом (`scp`/`rsync`),
главное — сохранить структуру каталогов (`backend/`, `assets/`, `deploy/`, HTML-файлы в корне, `Dockerfile`, `docker-compose.yml`, `.env.example`).

### 2. Создать `.env`

```bash
cp .env.example .env
chmod 600 .env
```

Сгенерируйте секреты и впишите в `.env`:

```bash
openssl rand -base64 48   # → DJANGO_SECRET_KEY
openssl rand -base64 36   # → POSTGRES_PASSWORD
openssl rand -base64 18   # → DJANGO_SUPERUSER_PASSWORD (или придумайте свой ≥ 8 символов)
```

Обязательно проверьте в `.env`:

- `APP_DOMAIN=xn----7sbhkcsrng3a6f.xn--p1ai` (боевой домен; пока нет DNS — см. раздел «Проверка по IP»);
- `ACME_EMAIL=ваш@email` — для Let's Encrypt;
- `DJANGO_SECRET_KEY=...` — длинный случайный ключ;
- `POSTGRES_PASSWORD=...` — надёжный пароль БД (без символа `$`);
- `DJANGO_ALLOWED_HOSTS=...` — домен (+ `www`, `127.0.0.1`, `localhost` оставьте);
- `DJANGO_CSRF_TRUSTED_ORIGINS=https://xn----7sbhkcsrng3a6f.xn--p1ai,https://www.xn----7sbhkcsrng3a6f.xn--p1ai`;
- `DJANGO_SUPERUSER_EMAIL` и `DJANGO_SUPERUSER_PASSWORD` — первый админ (реальный e-mail, не `example.com`);
- `DJANGO_SECURE_COOKIES=1` — для HTTPS; для проверки по IP поставьте `0`.

> В `.env` не используйте `$` в паролях (Docker Compose воспринимает его как переменную);
> сгенерированные `openssl rand -base64` пароли безопасны.

### 3. Запуск

```bash
docker compose up -d --build
```

Что произойдёт:

1. Соберутся образы `web` (Python + Gunicorn) и `caddy` (Caddy + собранная статика).
2. Поднимется PostgreSQL, `web` дождётся БД, применит миграции и создаст администратора.
3. Caddy начнёт выпуск сертификата (если DNS уже указывает на сервер).

Проверка:

```bash
docker compose ps
docker compose logs -f web
docker compose logs -f caddy
```

- `web` должен быть `healthy`, `db` — `healthy`, `caddy` — `running`.
- Если DNS ещё не настроен, `caddy` может писать ошибки ACME — это нормально до появления A-записи;
  после настройки DNS выполните `docker compose restart caddy`.

Откройте:

- сайт: **https://нашел-верни.рф/**
- админка: **https://нашел-верни.рф/admin/** (логин/e-mail и пароль из `DJANGO_SUPERUSER_*`)

После первого входа смените пароль администратора в админке (или через `docker compose exec web python manage.py changepassword admin@...`).

### 4. Проверка, что всё работает

```bash
curl -I https://нашел-верни.рф/
curl -s https://xn----7sbhkcsrng3a6f.xn--p1ai/api/auth/me/
# ожидается {"authenticated": false, "features": {...}}
```

В браузере: главная с анимациями → «Создать QR-код» → регистрация → форма вещи → QR;
проверьте «Войти» / «Кабинет», страницу `/offer.html`, админку и загрузку `/assets/...` (должны отдаваться Caddy).

## Вариант для сервера с общим edge-Caddy

Если на сервере уже работает общий reverse-proxy на 80/443 (контейнер `edge-caddy` с сайтами
`fridota`, `prodclub`, `newera` и т. п.), **свой Caddy запускать нельзя** — порты заняты.
Для этого есть отдельный файл [`docker-compose.edge.yml`](../docker-compose.edge.yml):

- запускаются только `db` и `web`; порты наружу не публикуются;
- `web` подключается к внешней Docker-сети `web` с алиасом **`nashol-web`**;
- статику `/assets/` (наши assets + admin CSS/JS) отдаёт Django из `STATIC_ROOT` — она уже
  собрана в образе `web`;
- TLS, сертификат и домен обслуживает существующий `edge-caddy`, он проксирует наш домен
  на `nashol-web:8000`;
- в `edge-caddy` добавляется один файл сайта — [`deploy/edge/nashol.caddy`](edge/nashol.caddy); в нём уже настроены
  основной домен и редирект с `www` (A-запись `www` должна указывать на тот же IP сервера).

Порядок (пример для `/home/adminmg/nashol-verni` и `/home/adminmg/edge`):

```bash
cd /home/adminmg/nashol-verni

# .env такой же, как в обычном деплое; APP_DOMAIN/ACME_EMAIL нужны для Django,
# но Caddy у нас свой не запускается — сертификат выпускает edge.
cp .env.example .env && chmod 600 .env   # заполнить секреты/админа/домен

# 1. Поднимаем БД и web (без своего Caddy)
docker compose -f docker-compose.edge.yml up -d --build
docker compose -f docker-compose.edge.yml ps

# 2. Добавляем сайт в общий edge-caddy
cp deploy/edge/nashol.caddy /home/adminmg/edge/sites/nashol.caddy

# 3. Проверяем конфиг edge и перезагружаем его БЕЗ рестарта (другие сайты не прерываются)
docker exec edge-caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
docker exec edge-caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
docker logs --tail=60 edge-caddy
```

Проверить, что `edge-caddy` видит наш контейнер в сети `web`:

```bash
docker exec edge-caddy wget -qO- --header='Host: xn----7sbhkcsrng3a6f.xn--p1ai' \
  http://nashol-web:8000/api/auth/me/
# ожидается {"authenticated": false, "features": ...}
```

Дальше — то же самое: A-запись `нашел-верни.рф` → IP сервера, edge-caddy сам выпускает
сертификат; после появления DNS при необходимости перезагрузите edge:
`docker exec edge-caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile`.
Проверка по IP через `APP_DOMAIN=:80` в этом варианте не используется — 80/443 заняты edge.

Обновление: `git pull` / загрузка новой версии, затем `docker compose -f docker-compose.edge.yml up -d --build`.
Файл `deploy/edge/nashol.caddy` при изменении снова копируется в `~/edge/sites/` и edge перезагружается.

## Проверка по IP, пока нет домена (временно, без HTTPS)

Если нужно проверить сайт до настройки DNS:

1. В `.env` закомментируйте боевые `APP_DOMAIN`, `DJANGO_ALLOWED_HOSTS`, `DJANGO_CSRF_TRUSTED_ORIGINS`,
   `DJANGO_SECURE_COOKIES` и раскомментируйте блок внизу `.env.example`, подставив IP сервера:
   ```env
   APP_DOMAIN=:80
   DJANGO_ALLOWED_HOSTS=203.0.113.10,127.0.0.1,localhost
   DJANGO_CSRF_TRUSTED_ORIGINS=http://203.0.113.10
   DJANGO_SECURE_COOKIES=0
   ```
2. Примените изменения:
   ```bash
   docker compose up -d
   ```
3. Откройте `http://203.0.113.10/` (именно `http`, без `https` — сертификата для IP нет).

Когда домен будет направлен на сервер, верните боевые значения из `.env.example`:
`APP_DOMAIN=xn----7sbhkcsrng3a6f.xn--p1ai`, `https://...` в CSRF, `DJANGO_SECURE_COOKIES=1`,
затем `docker compose up -d --build` и `docker compose logs -f caddy`.

## Обновление приложения

```bash
cd /opt/nashol-verni
git pull --ff-only
docker compose up -d --build
docker compose ps
```

- Миграции применяются автоматически при старте `web` (в том числе новые `accounts.0002_user_photo` и `core.0005_conversation_status_changed_by`).
- Статика пересобирается внутри образа `caddy` при `--build` (для варианта с общим edge — внутри образа `web`; новые `assets/sounds/*.wav` и `assets/js/notifications.js` попадают в `collectstatic` автоматически).
- Если меняли `tools/build.mjs` или шаблоны HTML, перед сборкой на сервере выполните
  `node tools/build.mjs` (нужен Node.js) **или** закоммитьте уже пересобранные HTML из локальной разработки —
  в репозитории лежат готовые HTML-файлы, и Docker берёт их как есть.
- `.env` и база данных при обновлении не затрагиваются (данные в volume `nashol-verni_postgres_data`).

## Логи и диагностика

```bash
docker compose ps
docker compose logs --tail=200 web
docker compose logs --tail=200 caddy
docker compose logs --tail=100 db
docker compose exec web python manage.py check --deploy
```

Типичные проблемы:

| Симптом | Причина / решение |
|---|---|
| `caddy` пишет ошибки ACME, сертификата нет | A-запись домена ещё не указывает на IP или порт 80/443 закрыт. Проверьте `dig +short ...`, firewall, `ss -ltnp`; затем `docker compose restart caddy`. |
| `502 Bad Gateway` | `web` не поднялся/не healthy. `docker compose logs web`; чаще всего неверный `DJANGO_SECRET_KEY`, `POSTGRES_PASSWORD` или ошибка миграции. |
| `400 Bad Request` / `DisallowedHost` | Домен/IP не в `DJANGO_ALLOWED_HOSTS` (нужен punycode для `.рф`) или healthcheck потерял `127.0.0.1`. |
| `403 CSRF` при входе/админке | Неверный `DJANGO_CSRF_TRUSTED_ORIGINS` (должен быть `https://` + punycode-домен) или заходите по IP/HTTP при `DJANGO_SECURE_COOKIES=1`. |
| Вход не «запоминается» | Для HTTP-проверки по IP нужен `DJANGO_SECURE_COOKIES=0`; для боевого домена — HTTPS и `1`. |
| `port is already allocated` | 80/443 заняты другим nginx/apache. Остановите его или проксируйте на Caddy. |
| `web` падает с `DJANGO_SECRET_KEY не задан…` | В `.env` остался `CHANGE_ME` или ключ короче 32 символов. |
| Админ не создан | В `.env` остались `CHANGE_ME`/`example.com` в `DJANGO_SUPERUSER_*` — команда специально их пропускает. Создайте вручную: `docker compose exec web python manage.py createsuperuser`. |

## Бэкапы и восстановление

База хранится в volume `nashol-verni_postgres_data`. Делайте дампы регулярно:

```bash
cd /opt/nashol-verni
mkdir -p backups
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
  | gzip > "backups/nashol_$(date +%F_%H-%M).sql.gz"
```

Восстановление (осторожно: перезаписывает данные текущей БД; лучше сначала остановить `web`):

```bash
docker compose stop web
gunzip -c backups/nashol_2026-12-26_12-00.sql.gz \
  | docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
docker compose start web
```

Можно добавить cron на сервере (например, ежедневно в 03:30) и периодически копировать `backups/` вне сервера.
Volume `caddy_data` (сертификаты) тоже стоит сохранять при переезде на другой сервер — или просто дать Caddy выпустить сертификаты заново.

## Безопасность

- `.env` не коммитится (в `.gitignore`), права `600`, не пересылайте его в чаты.
- Наружу открыты только 80/443; PostgreSQL и Gunicorn не публикуются.
- `DJANGO_DEBUG=0`, `DJANGO_SECRET_KEY` — случайный, `DJANGO_SECURE_COOKIES=1` на HTTPS.
- Caddy добавляет HSTS, `X-Content-Type-Options`, `Referrer-Policy`; Django — `X-Frame-Options: DENY`.
- После первого входа смените пароль администратора; при желании отключите/включите 2FA и «Внешний вид»
  в админке → «Настройки сервиса».
- Регулярно обновляйте образы: `docker compose pull && docker compose up -d --build` (образы postgres/caddy).
