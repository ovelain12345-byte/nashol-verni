"""
Настройки Django-проекта «нашёл — верни».

Данные подключения к PostgreSQL берутся из переменных окружения
(или из файла backend/.env, см. .env.example).
"""
import os
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
# Корень статического фронтенда (папка Q:\Нашёл верни с index.html и assets/)
FRONTEND_DIR = BASE_DIR.parent

load_dotenv(BASE_DIR / ".env")


def env_bool(name: str, default: bool = False) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def env_list(name: str, default: str = "") -> list[str]:
    return [item.strip() for item in os.getenv(name, default).split(",") if item.strip()]


DEFAULT_INSECURE_SECRET_KEY = "dev-insecure-secret-key-change-me-in-production"
SECRET_KEY = os.getenv("DJANGO_SECRET_KEY", DEFAULT_INSECURE_SECRET_KEY)
DEBUG = env_bool("DJANGO_DEBUG", True)
ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS", "127.0.0.1,localhost")
CSRF_TRUSTED_ORIGINS = env_list("DJANGO_CSRF_TRUSTED_ORIGINS", "")

# В продакшене (DJANGO_DEBUG=0) не даём запуститься с дефолтным/коротким ключом.
if not DEBUG and (
    not SECRET_KEY
    or SECRET_KEY == DEFAULT_INSECURE_SECRET_KEY
    or SECRET_KEY.startswith("CHANGE_ME")
    or len(SECRET_KEY) < 32
):
    raise ImproperlyConfigured(
        "DJANGO_SECRET_KEY не задан или слишком простой. "
        "Сгенерируйте ключ: openssl rand -base64 48 — и пропишите его в .env."
    )

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "accounts",
    "core",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

# ---------------------------------------------------------------------------
# База данных: PostgreSQL
# ---------------------------------------------------------------------------
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": os.getenv("POSTGRES_DB", "nashol_verni"),
        "USER": os.getenv("POSTGRES_USER", "nashol"),
        "PASSWORD": os.getenv("POSTGRES_PASSWORD", "nashol"),
        "HOST": os.getenv("POSTGRES_HOST", "127.0.0.1"),
        "PORT": os.getenv("POSTGRES_PORT", "5433"),
        "CONN_MAX_AGE": 60,
    }
}

AUTH_USER_MODEL = "accounts.User"

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {
        "NAME": "django.contrib.auth.password_validation.MinimumLengthValidator",
        "OPTIONS": {"min_length": 8},
    },
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "ru-ru"
TIME_ZONE = os.getenv("DJANGO_TIME_ZONE", "Europe/Moscow")
USE_I18N = True
# В продакшене с полноценным PostgreSQL: DJANGO_USE_TZ=1 (по умолчанию).
# Для локального кластера из scripts/pg_dev.py (в pgserver нет tzdata) в .env
# указано DJANGO_USE_TZ=0 и DJANGO_TIME_ZONE=GMT.
USE_TZ = env_bool("DJANGO_USE_TZ", True)

# ---------------------------------------------------------------------------
# Статика и фронтенд
# ---------------------------------------------------------------------------
STATIC_URL = "/assets/"
STATICFILES_DIRS = [FRONTEND_DIR / "assets"]
STATIC_ROOT = BASE_DIR / "staticfiles"

# Фото профиля и вещей хранятся как data URL (base64) в БД. Лимит на строку
# data URL и на размер JSON-тела запроса (иначе Django отклонит большие фото).
PHOTO_MAX_LENGTH = int(os.getenv("PHOTO_MAX_LENGTH", 6_000_000))
DATA_UPLOAD_MAX_MEMORY_SIZE = int(os.getenv("DATA_UPLOAD_MAX_MEMORY_SIZE", 10 * 1024 * 1024))

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# ---------------------------------------------------------------------------
# Аутентификация
# ---------------------------------------------------------------------------
LOGIN_URL = "/login.html"
LOGIN_REDIRECT_URL = "/dashboard.html"
LOGOUT_REDIRECT_URL = "/index.html"

SESSION_COOKIE_AGE = 60 * 60 * 24 * 14  # 14 дней
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_HTTPONLY = False  # JS читает csrftoken для запросов к API
X_FRAME_OPTIONS = "DENY"

# Работа за reverse-proxy (Caddy в Docker): доверяем X-Forwarded-Proto,
# чтобы Django считал HTTPS-запросы защищёнными (нужно для Secure-cookie и CSRF).
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# В продакшене (DEBUG=0) cookie сессии и CSRF — только по HTTPS.
# Для локальной проверки по HTTP/IP можно выставить DJANGO_SECURE_COOKIES=0.
SECURE_COOKIES = env_bool("DJANGO_SECURE_COOKIES", not DEBUG)
SESSION_COOKIE_SECURE = SECURE_COOKIES
CSRF_COOKIE_SECURE = SECURE_COOKIES

# Письма (пока используется консольный бэкенд; понадобится для подтверждения почты)
EMAIL_BACKEND = os.getenv(
    "DJANGO_EMAIL_BACKEND",
    "django.core.mail.backends.console.EmailBackend",
)
DEFAULT_FROM_EMAIL = os.getenv("DEFAULT_FROM_EMAIL", "noreply@nashol-verni.local")
