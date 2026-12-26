import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone


class Item(models.Model):
    """Вещь, добавленная пользователем (с уникальным QR-токеном)."""

    STATUS_ACTIVE = "active"
    STATUS_OFF = "off"
    STATUS_CHOICES = [
        (STATUS_ACTIVE, "Активен"),
        (STATUS_OFF, "Отключён"),
    ]

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="items",
        verbose_name="Владелец",
    )
    name = models.CharField("Название", max_length=120)
    category = models.CharField("Категория", max_length=40)
    description = models.TextField("Описание", blank=True)
    photo = models.TextField("Фото (data URL)", blank=True)
    status = models.CharField(
        "Статус QR", max_length=10, choices=STATUS_CHOICES, default=STATUS_ACTIVE
    )
    qr_token = models.UUIDField("Токен QR", default=uuid.uuid4, unique=True, editable=False)
    created_at = models.DateTimeField("Дата добавления", default=timezone.now)
    updated_at = models.DateTimeField("Обновлено", auto_now=True)

    class Meta:
        verbose_name = "Вещь"
        verbose_name_plural = "Вещи"
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.name} ({self.owner})"

    @property
    def is_active(self):
        return self.status == self.STATUS_ACTIVE

    @property
    def public_path(self):
        return f"/item.html?t={self.qr_token}"


class Conversation(models.Model):
    """Переписка нашедшего с владельцем по конкретной вещи."""

    STATUS_NEW = "new"
    STATUS_INWORK = "inwork"
    STATUS_RETURNED = "returned"
    STATUS_CHOICES = [
        (STATUS_NEW, "Новая"),
        (STATUS_INWORK, "В работе"),
        (STATUS_RETURNED, "Возвращена"),
    ]

    item = models.ForeignKey(
        Item, on_delete=models.CASCADE, related_name="conversations", verbose_name="Вещь"
    )
    finder = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="found_conversations",
        verbose_name="Нашедший",
    )
    status = models.CharField(
        "Статус", max_length=10, choices=STATUS_CHOICES, default=STATUS_NEW
    )
    # Кто последним изменил статус (владелец при ответе/возврате). Нужно, чтобы
    # уведомления о смене статуса не приходили самому инициатору действия.
    status_changed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
        verbose_name="Кто изменил статус",
    )
    created_at = models.DateTimeField("Создан", default=timezone.now)
    updated_at = models.DateTimeField("Обновлён", default=timezone.now)

    class Meta:
        verbose_name = "Чат"
        verbose_name_plural = "Чаты"
        ordering = ["-updated_at"]
        constraints = [
            models.UniqueConstraint(fields=["item", "finder"], name="unique_item_finder_chat")
        ]

    def __str__(self):
        return f"{self.item.name} — {self.finder}"

    def save(self, *args, **kwargs):
        self.updated_at = timezone.now()
        super().save(*args, **kwargs)

    @property
    def owner(self):
        return self.item.owner

    @property
    def status_label(self):
        return dict(self.STATUS_CHOICES).get(self.status, self.status)


class Message(models.Model):
    """Сообщение в чате."""

    conversation = models.ForeignKey(
        Conversation, on_delete=models.CASCADE, related_name="messages", verbose_name="Чат"
    )
    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="chat_messages",
        verbose_name="Отправитель",
    )
    text = models.TextField("Текст")
    created_at = models.DateTimeField("Отправлено", default=timezone.now)

    class Meta:
        verbose_name = "Сообщение"
        verbose_name_plural = "Сообщения"
        ordering = ["created_at", "id"]

    def __str__(self):
        return f"{self.sender}: {self.text[:40]}"


class SiteSettings(models.Model):
    """Единые переключатели сервиса, управляемые из админки.

    Пока функции выключены, соответствующие разделы в профиле недоступны.
    Администратор может вернуть их, включив флажок (или действие) в админке.
    """

    two_factor_enabled = models.BooleanField(
        "Двухфакторная аутентификация доступна",
        default=False,
        help_text=(
            "Выключено — раздел «Двухфакторная аутентификация / Приложение-аутентификатор» "
            "в профиле и настройка 2FA недоступны. Включите, чтобы вернуть функцию."
        ),
    )
    appearance_enabled = models.BooleanField(
        "Внешний вид доступен",
        default=True,
        help_text=(
            "Включено по умолчанию — в профиле доступен выбор темы: светлая, тёмная "
            "или системная. Выключите, чтобы скрыть блок «Внешний вид»."
        ),
    )
    updated_at = models.DateTimeField("Обновлено", auto_now=True)

    class Meta:
        verbose_name = "Настройки сервиса"
        verbose_name_plural = "Настройки сервиса"

    def __str__(self):
        return "Настройки сервиса"

    def save(self, *args, **kwargs):
        self.pk = 1
        super().save(*args, **kwargs)

    @classmethod
    def load(cls):
        obj, _created = cls.objects.get_or_create(pk=1)
        return obj
