"""Раздача статических HTML-страниц фронтенда из корня проекта.

Django отдаёт готовые страницы (index.html, login.html, ...) как есть,
благодаря чему фронтенд и API живут на одном origin — сессионные cookie
и CSRF работают без CORS.
"""
from pathlib import Path

from django.conf import settings
from django.http import Http404, HttpResponse
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_safe


# require_safe = GET и HEAD: HEAD нужен для curl -I, мониторинга и проверки
# доступности (браузеру для страниц достаточно GET).
@require_safe
@ensure_csrf_cookie
def serve_page(request, page="index.html"):
    """Отдать HTML-файл из FRONTEND_DIR (только файлы из корня, только .html)."""
    name = Path(page).name
    if not name.endswith(".html"):
        raise Http404("Страница не найдена")

    frontend_dir = Path(settings.FRONTEND_DIR).resolve()
    target = (frontend_dir / name).resolve()
    if target.parent != frontend_dir or not target.is_file():
        raise Http404("Страница не найдена")

    response = HttpResponse(
        target.read_text(encoding="utf-8"),
        content_type="text/html; charset=utf-8",
    )
    response["Cache-Control"] = "no-store" if settings.DEBUG else "no-cache"
    return response
