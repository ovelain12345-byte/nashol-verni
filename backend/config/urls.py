from pathlib import Path

from django.conf import settings
from django.contrib import admin
from django.urls import include, path, re_path
from django.views.static import serve as static_serve

from config.views import serve_page


def _assets_root() -> str:
    """Откуда отдавать /assets/.

    В проде (DEBUG=0) это STATIC_ROOT после collectstatic — там и наши assets,
    и статика Django admin. При включённом DEBUG (локальная разработка)
    отдаём исходные файлы из assets/, чтобы не пересобирать collectstatic.
    """
    static_root = Path(settings.STATIC_ROOT)
    if not settings.DEBUG and static_root.is_dir():
        return str(static_root)
    return str(settings.STATICFILES_DIRS[0])


ASSETS_ROOT = _assets_root()

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/auth/", include("accounts.urls")),
    path("api/", include("core.urls")),
    # Статика фронтенда (css/js/img/шрифты). В продакшене её лучше отдавать
    # через nginx или WhiteNoise, но для локального запуска оставляем так.
    re_path(
        r"^assets/(?P<path>.*)$",
        static_serve,
        {"document_root": ASSETS_ROOT},
        name="assets",
    ),
    path("", serve_page, {"page": "index.html"}, name="home"),
    re_path(r"^(?P<page>[A-Za-z0-9_-]+\.html)$", serve_page, name="page"),
]
