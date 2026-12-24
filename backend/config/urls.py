from django.conf import settings
from django.contrib import admin
from django.urls import include, path, re_path
from django.views.static import serve as static_serve

from config.views import serve_page

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/auth/", include("accounts.urls")),
    path("api/", include("core.urls")),
    # Статика фронтенда (css/js/img/шрифты). В продакшене её лучше отдавать
    # через nginx или WhiteNoise, но для локального запуска оставляем так.
    re_path(
        r"^assets/(?P<path>.*)$",
        static_serve,
        {"document_root": str(settings.STATICFILES_DIRS[0])},
        name="assets",
    ),
    path("", serve_page, {"page": "index.html"}, name="home"),
    re_path(r"^(?P<page>[A-Za-z0-9_-]+\.html)$", serve_page, name="page"),
]
