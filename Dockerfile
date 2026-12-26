# syntax=docker/dockerfile:1
# «нашёл — верни»: Django + Gunicorn + PostgreSQL + Caddy (HTTPS).
#
# Стадии:
#   base   — Python 3.12 + зависимости, код и статика фронтенда;
#   static — collectstatic (наши assets + статика Django admin) для Caddy;
#   web    — продовый контейнер с Gunicorn (цель сборки web);
#   caddy  — Caddy с собранной статикой и Caddyfile (цель сборки caddy).

FROM python:3.12-slim AS base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

RUN addgroup --system app && adduser --system --ingroup app app

COPY backend/requirements.txt /app/backend/requirements.txt
RUN pip install --no-cache-dir -r /app/backend/requirements.txt

COPY backend/ /app/backend/
COPY assets/ /app/assets/
COPY *.html /app/
COPY deploy/ /app/deploy/

# --- Статика: кастомные assets + admin CSS/JS/шрифты ---
FROM base AS static
RUN cd /app/backend && python manage.py collectstatic --noinput --clear

# --- Веб-приложение ---
FROM base AS web
# Статика кладётся и в web: при деплое за общим edge-Caddy (без своего Caddy)
# /assets/ отдаёт Django из STATIC_ROOT (наши assets + admin CSS/JS).
COPY --from=static /app/backend/staticfiles /app/backend/staticfiles
USER app
WORKDIR /app/backend
EXPOSE 8000
STOPSIGNAL SIGTERM
ENTRYPOINT ["sh", "/app/deploy/entrypoint.sh"]

# --- Caddy: HTTPS, /assets/ и reverse proxy ---
FROM caddy:2-alpine AS caddy
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=static /app/backend/staticfiles /srv/assets
