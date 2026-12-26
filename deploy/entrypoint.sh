#!/bin/sh
# Точка входа веб-контейнера: ждём PostgreSQL, применяем миграции,
# при необходимости создаём администратора и запускаем Gunicorn.
set -eu

cd /app/backend

echo "[entrypoint] waiting for PostgreSQL..."
python - <<'PY'
import os
import sys
import time

import psycopg

params = {
    "host": os.getenv("POSTGRES_HOST", "db"),
    "port": os.getenv("POSTGRES_PORT", "5432"),
    "dbname": os.getenv("POSTGRES_DB", "nashol_verni"),
    "user": os.getenv("POSTGRES_USER", "nashol"),
    "password": os.getenv("POSTGRES_PASSWORD", ""),
    "connect_timeout": 3,
}

last_error = None
for attempt in range(1, 61):
    try:
        with psycopg.connect(**params):
            print("[entrypoint] PostgreSQL is ready", flush=True)
            sys.exit(0)
    except Exception as exc:  # noqa: BLE001 - ждём, пока БД поднимется
        last_error = exc
        if attempt == 1 or attempt % 5 == 0:
            print(f"[entrypoint] DB is not ready yet ({attempt}/60): {exc}", flush=True)
        time.sleep(2)

print(f"[entrypoint] PostgreSQL is unavailable: {last_error}", file=sys.stderr)
sys.exit(1)
PY

echo "[entrypoint] applying migrations..."
python manage.py migrate --noinput

echo "[entrypoint] checking admin user..."
python manage.py ensure_superuser

echo "[entrypoint] starting gunicorn..."
exec gunicorn config.wsgi:application \
  --bind 0.0.0.0:8000 \
  --workers "${GUNICORN_WORKERS:-2}" \
  --timeout "${GUNICORN_TIMEOUT:-60}" \
  --access-logfile - \
  --error-logfile - \
  --forwarded-allow-ips="*"
