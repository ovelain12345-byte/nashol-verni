"""Идемпотентное создание первого администратора из переменных окружения.

Используется в entrypoint Docker-контейнера при первом запуске:
если заданы DJANGO_SUPERUSER_EMAIL и DJANGO_SUPERUSER_PASSWORD, администратор
создаётся (или ему возвращаются флаги staff/superuser). Пароль существующего
пользователя команда не меняет — это безопаснее для повторных деплоев.
"""
import os

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = "Создать суперпользователя из DJANGO_SUPERUSER_* (если он ещё не создан)."

    def handle(self, *args, **options):
        email = (os.getenv("DJANGO_SUPERUSER_EMAIL") or "").strip().lower()
        password = os.getenv("DJANGO_SUPERUSER_PASSWORD") or ""
        name = (os.getenv("DJANGO_SUPERUSER_NAME") or "Администратор").strip() or "Администратор"

        if not email or not password:
            self.stdout.write("DJANGO_SUPERUSER_* не заданы — пропускаю создание администратора.")
            return

        if password.startswith("CHANGE_ME") or len(password) < 8:
            self.stderr.write(
                "DJANGO_SUPERUSER_PASSWORD выглядит как заглушка или слишком короткий — "
                "администратор не создан. Задайте надёжный пароль в .env."
            )
            return

        if email.endswith("@example.com") or email.endswith("@example.ru"):
            self.stderr.write(
                "DJANGO_SUPERUSER_EMAIL похож на заглушку (example.com/example.ru) — "
                "администратор не создан. Укажите реальный e-mail в .env."
            )
            return

        User = get_user_model()
        user = User.objects.filter(email__iexact=email).first()
        if user:
            changed = []
            if not user.is_staff:
                user.is_staff = True
                changed.append("is_staff")
            if not user.is_superuser:
                user.is_superuser = True
                changed.append("is_superuser")
            if not user.is_active:
                user.is_active = True
                changed.append("is_active")
            if changed:
                user.save(update_fields=changed)
                self.stdout.write(self.style.SUCCESS(f"Администратор {email}: обновлены флаги ({', '.join(changed)})."))
            else:
                self.stdout.write(f"Администратор {email} уже существует — оставляю как есть.")
            return

        User.objects.create_superuser(email=email, name=name, password=password)
        self.stdout.write(self.style.SUCCESS(f"Администратор {email} создан."))
