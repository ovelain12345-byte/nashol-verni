import io
import uuid
from datetime import timezone as dt_timezone

import qrcode
from django.conf import settings
from django.db.models import Max, Q
from django.http import Http404, HttpResponse, JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_GET, require_http_methods, require_POST

from .models import Conversation, Item, Message

MAX_PHOTO_LENGTH = settings.PHOTO_MAX_LENGTH
MAX_DESCRIPTION_LENGTH = 500
MAX_MESSAGE_LENGTH = 2000


def _json(payload, status=200):
    return JsonResponse(payload, status=status, json_dumps_params={"ensure_ascii": False})


def _read_body(request):
    try:
        if request.content_type == "application/json":
            import json

            raw = request.body.decode("utf-8") or "{}"
            data = json.loads(raw)
            return data if isinstance(data, dict) else None
        return request.POST.dict()
    except (ValueError, UnicodeDecodeError):
        return None


def iso(dt):
    """Дата-время в UTC с суффиксом Z (фронтенд сам переводит в местное время)."""
    if dt is None:
        return None
    if timezone.is_naive(dt):
        # При USE_TZ=False Django хранит локальное системное время — считаем его
        # местным и переводим в UTC, чтобы браузер показал корректное время.
        dt = dt.astimezone()
    return dt.astimezone(dt_timezone.utc).isoformat().replace("+00:00", "Z")


# ---------------------------------------------------------------------------
# Вещи владельца
# ---------------------------------------------------------------------------
def _validate_item_fields(name, category, description, photo):
    errors = {}
    if not name:
        errors["name"] = ["Укажите название вещи."]
    elif len(name) > 120:
        errors["name"] = ["Название слишком длинное (максимум 120 символов)."]
    if not category:
        errors["category"] = ["Выберите категорию."]
    elif len(category) > 40:
        errors["category"] = ["Слишком длинное название категории."]
    if len(description) > MAX_DESCRIPTION_LENGTH:
        errors["description"] = [
            f"Описание слишком длинное (максимум {MAX_DESCRIPTION_LENGTH} символов)."
        ]
    if len(photo) > MAX_PHOTO_LENGTH:
        errors["photo"] = ["Фото слишком большое — выберите файл поменьше."]
    elif photo and not photo.startswith("data:image/"):
        errors["photo"] = ["Некорректный формат фотографии."]
    return errors


def _item_payload(item, include_photo=True):
    payload = {
        "id": item.pk,
        "name": item.name,
        "category": item.category,
        "description": item.description,
        "status": item.status,
        "status_label": item.get_status_display(),
        "qr_token": str(item.qr_token),
        "public_path": item.public_path,
        "created_at": iso(item.created_at),
        "updated_at": iso(item.updated_at),
    }
    if include_photo:
        payload["photo"] = item.photo
    else:
        # Список вещей не тянет многомегабайтные data URL: фото отдаётся
        # только в детальном ответе (карточка/редактирование/QR).
        payload["has_photo"] = bool(item.photo)
    return payload


@require_http_methods(["GET", "POST"])
def items_collection(request):
    if not request.user.is_authenticated:
        return _json({"ok": False, "message": "Требуется вход в аккаунт."}, status=401)

    if request.method == "GET":
        items = request.user.items.all()
        return _json(
            {"ok": True, "items": [_item_payload(item, include_photo=False) for item in items]}
        )

    data = _read_body(request)
    if data is None:
        return _json({"ok": False, "message": "Некорректный формат запроса."}, status=400)

    name = str(data.get("name") or "").strip()
    category = str(data.get("category") or "").strip()
    description = str(data.get("description") or "").strip()
    photo = str(data.get("photo") or "")
    errors = _validate_item_fields(name, category, description, photo)
    if errors:
        return _json(
            {"ok": False, "message": "Проверьте выделенные поля.", "errors": errors},
            status=400,
        )

    item = Item.objects.create(
        owner=request.user,
        name=name,
        category=category,
        description=description,
        photo=photo,
    )
    return _json({"ok": True, "item": _item_payload(item)}, status=201)


@require_http_methods(["GET", "POST", "PUT", "PATCH", "DELETE"])
def item_detail(request, pk):
    if not request.user.is_authenticated:
        return _json({"ok": False, "message": "Требуется вход в аккаунт."}, status=401)

    item = Item.objects.filter(pk=pk, owner=request.user).first()
    if item is None:
        return _json({"ok": False, "message": "Вещь не найдена."}, status=404)

    if request.method == "GET":
        return _json({"ok": True, "item": _item_payload(item)})

    if request.method == "DELETE":
        item.delete()
        return _json({"ok": True})

    data = _read_body(request)
    if data is None:
        return _json({"ok": False, "message": "Некорректный формат запроса."}, status=400)

    name = str(data.get("name", item.name) or "").strip()
    category = str(data.get("category", item.category) or "").strip()
    description = str(data.get("description", item.description) or "").strip()
    photo = str(data.get("photo", item.photo) or "")
    errors = _validate_item_fields(name, category, description, photo)
    if errors:
        return _json(
            {"ok": False, "message": "Проверьте выделенные поля.", "errors": errors},
            status=400,
        )

    item.name = name
    item.category = category
    item.description = description
    item.photo = photo
    item.save()
    return _json({"ok": True, "item": _item_payload(item)})


@require_GET
def item_qr(request, pk):
    if not request.user.is_authenticated:
        return _json({"ok": False, "message": "Требуется вход в аккаунт."}, status=401)
    item = Item.objects.filter(pk=pk, owner=request.user).first()
    if item is None:
        raise Http404("Вещь не найдена")

    public_url = request.build_absolute_uri(item.public_path)
    image = qrcode.make(public_url)
    buf = io.BytesIO()
    image.save(buf, format="PNG")
    response = HttpResponse(buf.getvalue(), content_type="image/png")
    if request.GET.get("download"):
        response["Content-Disposition"] = (
            f'attachment; filename="qr-item-{item.pk}.png"'
        )
    return response


# ---------------------------------------------------------------------------
# Публичная страница вещи (по QR-токену)
# ---------------------------------------------------------------------------
@require_GET
def public_item(request, token):
    try:
        uuid.UUID(str(token))
    except ValueError:
        return _json({"ok": False, "message": "Вещь не найдена."}, status=404)

    item = Item.objects.filter(qr_token=token).first()
    if item is None or item.status != Item.STATUS_ACTIVE:
        return _json(
            {"ok": False, "message": "Вещь не найдена или QR-код отключён."}, status=404
        )
    return _json(
        {
            "ok": True,
            "item": {
                "name": item.name,
                "category": item.category,
                "description": item.description,
                "photo": item.photo,
            },
        }
    )


@require_POST
def public_item_contact(request, token):
    """Нашедший открывает чат с владельцем (чат создаётся при первом обращении)."""
    if not request.user.is_authenticated:
        return _json({"ok": False, "message": "Требуется вход в аккаунт."}, status=401)

    try:
        uuid.UUID(str(token))
    except ValueError:
        return _json({"ok": False, "message": "Вещь не найдена."}, status=404)

    item = Item.objects.filter(qr_token=token).select_related("owner").first()
    if item is None or item.status != Item.STATUS_ACTIVE:
        return _json(
            {"ok": False, "message": "Вещь не найдена или QR-код отключён."}, status=404
        )
    if item.owner_id == request.user.id:
        return _json(
            {"ok": False, "message": "Это ваша вещь — написать самому себе нельзя."},
            status=400,
        )

    conversation, created = Conversation.objects.get_or_create(
        item=item, finder=request.user
    )
    return _json(
        {
            "ok": True,
            "conversation_id": conversation.pk,
            "created": created,
        }
    )



# ---------------------------------------------------------------------------
# Чаты
# ---------------------------------------------------------------------------
def _conversation_payload(conversation, user, include_photo=True):
    is_owner = conversation.item.owner_id == user.id
    finder_name = (conversation.finder.name or conversation.finder.email.split("@")[0]).strip()
    last = conversation.messages.order_by("-created_at", "-id").first()
    item = {"id": conversation.item_id, "name": conversation.item.name}
    if include_photo:
        item["photo"] = conversation.item.photo
    return {
        "id": conversation.pk,
        "role": "owner" if is_owner else "finder",
        "status": conversation.status,
        "status_label": conversation.status_label,
        "is_closed": conversation.status == Conversation.STATUS_RETURNED,
        "name": finder_name if is_owner else "Владелец вещи",
        "finder_name": finder_name if is_owner else None,
        "item": item,
        "last_message": last.text if last else "",
        "last_message_at": iso(last.created_at if last else conversation.updated_at),
        "created_at": iso(conversation.created_at),
        "updated_at": iso(conversation.updated_at),
    }


def _participant_conversation(pk, user):
    conversation = (
        Conversation.objects.filter(pk=pk)
        .select_related("item", "item__owner", "finder")
        .first()
    )
    if conversation is None:
        return None
    if conversation.item.owner_id != user.id and conversation.finder_id != user.id:
        return None
    return conversation


def _message_payload(message, is_owner, user_id):
    return {
        "id": message.pk,
        "text": message.text,
        "from_me": message.sender_id == user_id,
        "sender_name": (
            (message.sender.name or "Нашедший")
            if is_owner
            else ("Вы" if message.sender_id == user_id else "Владелец вещи")
        ),
        "created_at": iso(message.created_at),
    }


@require_GET
def conversations_collection(request):
    if not request.user.is_authenticated:
        return _json({"ok": False, "message": "Требуется вход в аккаунт."}, status=401)

    role = request.GET.get("role", "all")
    if role == "finder":
        queryset = Conversation.objects.filter(finder=request.user)
    elif role == "owner":
        queryset = Conversation.objects.filter(item__owner=request.user)
    else:
        # Все чаты пользователя: и как владельца вещи, и как нашедшего.
        queryset = Conversation.objects.filter(
            Q(item__owner=request.user) | Q(finder=request.user)
        ).distinct()
    queryset = queryset.select_related("item", "finder").order_by("-updated_at")
    return _json(
        {
            "ok": True,
            "chats": [
                _conversation_payload(c, request.user, include_photo=False)
                for c in queryset
            ],
        }
    )


@require_GET
def conversation_detail(request, pk):
    if not request.user.is_authenticated:
        return _json({"ok": False, "message": "Требуется вход в аккаунт."}, status=401)

    conversation = _participant_conversation(pk, request.user)
    if conversation is None:
        return _json({"ok": False, "message": "Чат не найден."}, status=404)

    is_owner = conversation.item.owner_id == request.user.id
    payload = _conversation_payload(conversation, request.user)
    payload["messages"] = [
        _message_payload(message, is_owner, request.user.id)
        for message in conversation.messages.select_related("sender").all()
    ]
    return _json({"ok": True, "chat": payload})


@require_http_methods(["GET", "POST"])
def conversation_message(request, pk):
    """GET — сообщения после указанного id (для live-обновления), POST — отправка."""
    if not request.user.is_authenticated:
        return _json({"ok": False, "message": "Требуется вход в аккаунт."}, status=401)

    conversation = _participant_conversation(pk, request.user)
    if conversation is None:
        return _json({"ok": False, "message": "Чат не найден."}, status=404)
    is_owner = conversation.item.owner_id == request.user.id

    if request.method == "GET":
        after_raw = (request.GET.get("after") or "").strip()
        try:
            after_id = int(after_raw) if after_raw else 0
        except ValueError:
            after_id = 0
        messages_qs = conversation.messages.select_related("sender")
        if after_id > 0:
            messages_qs = messages_qs.filter(pk__gt=after_id)
        return _json(
            {
                "ok": True,
                "messages": [
                    _message_payload(message, is_owner, request.user.id)
                    for message in messages_qs
                ],
                "status": conversation.status,
                "status_label": conversation.status_label,
                "is_closed": conversation.status == Conversation.STATUS_RETURNED,
            }
        )

    if conversation.status == Conversation.STATUS_RETURNED:
        return _json(
            {
                "ok": False,
                "message": "Чат закрыт: вещь возвращена. История переписки сохранена.",
            },
            status=409,
        )

    data = _read_body(request)
    if data is None:
        return _json({"ok": False, "message": "Некорректный формат запроса."}, status=400)

    text = str(data.get("text") or "").strip()
    if not text:
        return _json(
            {"ok": False, "message": "Введите сообщение.", "errors": {"text": ["Введите сообщение."]}},
            status=400,
        )
    if len(text) > MAX_MESSAGE_LENGTH:
        return _json(
            {
                "ok": False,
                "message": "Сообщение слишком длинное.",
                "errors": {"text": [f"Максимум {MAX_MESSAGE_LENGTH} символов."]},
            },
            status=400,
        )

    message = Message.objects.create(
        conversation=conversation, sender=request.user, text=text
    )
    if conversation.item.owner_id == request.user.id and conversation.status == Conversation.STATUS_NEW:
        conversation.status = Conversation.STATUS_INWORK
        conversation.status_changed_by = request.user
    conversation.save()

    return _json(
        {
            "ok": True,
            "message": {
                "id": message.pk,
                "text": message.text,
                "from_me": True,
                "created_at": iso(message.created_at),
            },
            "status": conversation.status,
            "status_label": conversation.status_label,
        },
        status=201,
    )


@require_POST
def conversation_return(request, pk):
    if not request.user.is_authenticated:
        return _json({"ok": False, "message": "Требуется вход в аккаунт."}, status=401)

    conversation = _participant_conversation(pk, request.user)
    if conversation is None:
        return _json({"ok": False, "message": "Чат не найден."}, status=404)
    if conversation.item.owner_id != request.user.id:
        return _json(
            {"ok": False, "message": "Отметить возврат вещи может только её владелец."},
            status=403,
        )

    conversation.status = Conversation.STATUS_RETURNED
    conversation.status_changed_by = request.user
    conversation.save()
    return _json(
        {
            "ok": True,
            "status": conversation.status,
            "status_label": conversation.status_label,
        }
    )


# ---------------------------------------------------------------------------
# Уведомления (опрос из браузера: новые сообщения и статусы)
# ---------------------------------------------------------------------------
@require_GET
def notifications(request):
    """События для всплывающих уведомлений и звуков в личном кабинете.

    Первый запрос (без `after`) — «тихая» инициализация: возвращает текущие
    статусы и last_message_id, но не сами сообщения. Далее клиент передаёт
    `after=<last_message_id>` и получает только входящие сообщения новее него.
    Статусы чатов/вещей клиент сравнивает со своим сохранённым снимком.
    """
    if not request.user.is_authenticated:
        return _json({"ok": False, "message": "Требуется вход в аккаунт."}, status=401)

    user = request.user
    conversations = (
        Conversation.objects.filter(Q(item__owner=user) | Q(finder=user))
        .select_related("item", "finder", "status_changed_by")
        .distinct()
    )

    latest_message_id = (
        Message.objects.filter(
            Q(conversation__item__owner=user) | Q(conversation__finder=user)
        ).aggregate(last=Max("id"))["last"]
        or 0
    )

    after_raw = (request.GET.get("after") or "").strip()
    after = None
    if after_raw:
        try:
            after = int(after_raw)
        except ValueError:
            after = None

    messages = []
    if after is not None:
        fresh = (
            Message.objects.filter(
                Q(conversation__item__owner=user) | Q(conversation__finder=user),
                pk__gt=after,
            )
            .exclude(sender=user)
            .select_related("conversation", "conversation__item", "conversation__finder", "sender")
            .order_by("pk")[:100]
        )
        for message in fresh:
            conversation = message.conversation
            is_owner = conversation.item.owner_id == user.id
            sender_name = (
                (message.sender.name or message.sender.email.split("@")[0]).strip()
                if is_owner
                else "Владелец вещи"
            )
            messages.append(
                {
                    "id": message.pk,
                    "chat_id": conversation.pk,
                    "role": "owner" if is_owner else "finder",
                    "sender_name": sender_name,
                    "item_name": conversation.item.name,
                    "text": message.text,
                    "created_at": iso(message.created_at),
                }
            )

    chats = []
    for conversation in conversations.order_by("-updated_at"):
        is_owner = conversation.item.owner_id == user.id
        finder_name = (
            conversation.finder.name or conversation.finder.email.split("@")[0] or "Нашедший"
        ).strip()
        chats.append(
            {
                "id": conversation.pk,
                "role": "owner" if is_owner else "finder",
                "status": conversation.status,
                "status_label": conversation.status_label,
                "name": finder_name if is_owner else "Владелец вещи",
                "finder_name": finder_name if is_owner else None,
                "item": {"id": conversation.item_id, "name": conversation.item.name},
                "status_changed_by": conversation.status_changed_by_id,
                "updated_at": iso(conversation.updated_at),
            }
        )

    items = [
        {
            "id": item.pk,
            "name": item.name,
            "status": item.status,
            "status_label": item.get_status_display(),
            "updated_at": iso(item.updated_at),
        }
        for item in user.items.all()
    ]

    return _json(
        {
            "ok": True,
            "user_id": user.pk,
            "last_message_id": latest_message_id,
            "messages": messages,
            "chats": chats,
            "items": items,
        }
    )
