import json

from django.conf import settings
from django.contrib.auth import authenticate, update_session_auth_hash
from django.contrib.auth import login as auth_login
from django.contrib.auth import logout as auth_logout
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import IntegrityError
from django.http import JsonResponse
from django.middleware.csrf import get_token
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_POST

from .models import User

MAX_PHOTO_LENGTH = settings.PHOTO_MAX_LENGTH


def _validate_photo(photo):
    """Вернуть текст ошибки для фото или None, если data URL корректен."""
    if len(photo) > MAX_PHOTO_LENGTH:
        return "Фото слишком большое — выберите файл поменьше."
    if photo and not photo.startswith("data:image/"):
        return "Некорректный формат фотографии."
    return None


def _json(payload, status=200):
    return JsonResponse(payload, status=status, json_dumps_params={"ensure_ascii": False})


def _read_body(request):
    """Достать данные из JSON-тела (или обычной form-urlencoded формы)."""
    try:
        if request.content_type == "application/json":
            raw = request.body.decode("utf-8") or "{}"
            data = json.loads(raw)
            return data if isinstance(data, dict) else None
        return request.POST.dict()
    except (ValueError, UnicodeDecodeError):
        return None


def _user_payload(user):
    return {
        "id": user.pk,
        "name": user.name,
        "email": user.email,
        "phone": user.phone,
        "photo": user.photo,
        "email_verified": user.email_verified,
    }


def _features_payload():
    """Доступность функций, управляемых из админки (см. core.SiteSettings)."""
    from core.models import SiteSettings

    site_settings = SiteSettings.load()
    return {
        "two_factor": site_settings.two_factor_enabled,
        "appearance": site_settings.appearance_enabled,
    }


@require_GET
@ensure_csrf_cookie
def csrf(request):
    """Установить cookie csrftoken и вернуть его значение."""
    return _json({"ok": True, "csrfToken": get_token(request)})


@require_GET
def me(request):
    """Текущий пользователь по сессии и доступные функции сервиса."""
    if request.user.is_authenticated:
        return _json(
            {
                "authenticated": True,
                "user": _user_payload(request.user),
                "features": _features_payload(),
            }
        )
    return _json({"authenticated": False, "features": _features_payload()})


@require_POST
def register(request):
    """Регистрация пользователя по e-mail и паролю."""
    data = _read_body(request)
    if data is None:
        return _json({"ok": False, "message": "Некорректный формат запроса."}, status=400)

    name = str(data.get("name") or "").strip()
    email = str(data.get("email") or "").strip().lower()
    password = str(data.get("password") or "")
    password_repeat = str(data.get("password_repeat", data.get("repeat", "")) or "")
    terms = bool(data.get("terms"))
    privacy = bool(data.get("privacy"))

    errors = {}

    if not name:
        errors["name"] = ["Укажите имя."]
    elif len(name) > 150:
        errors["name"] = ["Имя слишком длинное (максимум 150 символов)."]

    if not email:
        errors["email"] = ["Укажите электронную почту."]
    else:
        try:
            validate_email(email)
        except ValidationError:
            errors["email"] = ["Введите корректный e-mail."]
        else:
            if len(email) > 254:
                errors["email"] = ["E-mail слишком длинный."]
            elif User.objects.filter(email__iexact=email).exists():
                errors["email"] = ["Пользователь с таким e-mail уже зарегистрирован."]

    if not password:
        errors["password"] = ["Придумайте пароль."]
    elif len(password) < 8:
        errors["password"] = ["Пароль должен содержать минимум 8 символов."]
    elif len(password) > 128:
        errors["password"] = ["Пароль слишком длинный (максимум 128 символов)."]
    else:
        candidate = User(email=email, name=name)
        try:
            validate_password(password, user=candidate)
        except ValidationError as exc:
            errors["password"] = list(exc.messages)

    if password != password_repeat:
        errors["password_repeat"] = ["Пароли не совпадают."]

    if not terms:
        errors["terms"] = ["Необходимо согласиться с условиями использования."]
    if not privacy:
        errors["privacy"] = ["Необходимо согласие на обработку персональных данных."]

    if errors:
        return _json(
            {"ok": False, "message": "Проверьте выделенные поля.", "errors": errors},
            status=400,
        )

    try:
        user = User.objects.create_user(email=email, name=name, password=password)
    except IntegrityError:
        return _json(
            {
                "ok": False,
                "message": "Проверьте выделенные поля.",
                "errors": {"email": ["Пользователь с таким e-mail уже зарегистрирован."]},
            },
            status=400,
        )

    auth_login(request, user)
    return _json(
        {"ok": True, "user": _user_payload(user), "features": _features_payload()},
        status=201,
    )


@require_POST
def login_view(request):
    """Вход по e-mail и паролю (сессионная аутентификация)."""
    data = _read_body(request)
    if data is None:
        return _json({"ok": False, "message": "Некорректный формат запроса."}, status=400)

    email = str(data.get("email") or "").strip().lower()
    password = str(data.get("password") or "")

    errors = {}
    if not email:
        errors["email"] = ["Укажите электронную почту."]
    if not password:
        errors["password"] = ["Введите пароль."]
    if errors:
        return _json({"ok": False, "message": "Заполните все поля.", "errors": errors}, status=400)

    user = authenticate(request, email=email, password=password)
    if user is None:
        return _json({"ok": False, "message": "Неверный e-mail или пароль."}, status=400)

    auth_login(request, user)
    return _json({"ok": True, "user": _user_payload(user), "features": _features_payload()})


@require_POST
def logout_view(request):
    """Выход из аккаунта."""
    auth_logout(request)
    return _json({"ok": True})


@require_POST
def profile(request):
    """Обновление имени, e-mail и телефона текущего пользователя."""
    if not request.user.is_authenticated:
        return _json({"ok": False, "message": "Требуется вход в аккаунт."}, status=401)

    data = _read_body(request)
    if data is None:
        return _json({"ok": False, "message": "Некорректный формат запроса."}, status=400)

    user = request.user
    name = str(data.get("name") or "").strip()
    email = str(data.get("email") or "").strip().lower()
    phone = str(data.get("phone") or "").strip()
    # Фото необязательно в этом запросе: без ключа "photo" оставляем как есть.
    has_photo = "photo" in data
    photo = str(data.get("photo") or "") if has_photo else user.photo

    errors = {}
    if has_photo:
        photo_error = _validate_photo(photo)
        if photo_error:
            errors["photo"] = [photo_error]
    if not name:
        errors["name"] = ["Укажите имя."]
    elif len(name) > 150:
        errors["name"] = ["Имя слишком длинное (максимум 150 символов)."]
    if not email:
        errors["email"] = ["Укажите электронную почту."]
    else:
        try:
            validate_email(email)
        except ValidationError:
            errors["email"] = ["Введите корректный e-mail."]
        else:
            if User.objects.filter(email__iexact=email).exclude(pk=user.pk).exists():
                errors["email"] = ["Этот e-mail уже занят другим пользователем."]
    if len(phone) > 32:
        errors["phone"] = ["Телефон слишком длинный (максимум 32 символа)."]

    if errors:
        return _json(
            {"ok": False, "message": "Проверьте выделенные поля.", "errors": errors},
            status=400,
        )

    email_changed = email != user.email
    user.name = name
    user.email = email
    user.phone = phone
    if email_changed:
        user.email_verified = False
    update_fields = ["name", "email", "phone", "email_verified"]
    if has_photo:
        user.photo = photo
        update_fields.append("photo")
    try:
        user.save(update_fields=update_fields)
    except IntegrityError:
        return _json(
            {
                "ok": False,
                "message": "Проверьте выделенные поля.",
                "errors": {"email": ["Этот e-mail уже занят другим пользователем."]},
            },
            status=400,
        )
    return _json({"ok": True, "user": _user_payload(user)})


@require_POST
def profile_photo(request):
    """Обновить или удалить только фото профиля (без остальных полей)."""
    if not request.user.is_authenticated:
        return _json({"ok": False, "message": "Требуется вход в аккаунт."}, status=401)

    data = _read_body(request)
    if data is None or "photo" not in data:
        return _json({"ok": False, "message": "Некорректный формат запроса."}, status=400)

    photo = str(data.get("photo") or "")
    photo_error = _validate_photo(photo)
    if photo_error:
        return _json(
            {
                "ok": False,
                "message": "Проверьте выделенные поля.",
                "errors": {"photo": [photo_error]},
            },
            status=400,
        )

    user = request.user
    user.photo = photo
    user.save(update_fields=["photo"])
    return _json({"ok": True, "user": _user_payload(user)})


@require_POST
def change_password(request):
    """Смена пароля авторизованным пользователем."""
    if not request.user.is_authenticated:
        return _json({"ok": False, "message": "Требуется вход в аккаунт."}, status=401)

    data = _read_body(request)
    if data is None:
        return _json({"ok": False, "message": "Некорректный формат запроса."}, status=400)

    current_password = str(data.get("current_password") or "")
    password = str(data.get("password") or "")
    password_repeat = str(data.get("password_repeat", data.get("repeat", "")) or "")

    errors = {}
    if not current_password:
        errors["current_password"] = ["Введите текущий пароль."]
    elif not request.user.check_password(current_password):
        errors["current_password"] = ["Текущий пароль неверен."]

    if not password:
        errors["password"] = ["Введите новый пароль."]
    elif len(password) < 8:
        errors["password"] = ["Пароль должен содержать минимум 8 символов."]
    elif len(password) > 128:
        errors["password"] = ["Пароль слишком длинный (максимум 128 символов)."]
    else:
        try:
            validate_password(password, user=request.user)
        except ValidationError as exc:
            errors["password"] = list(exc.messages)

    if password != password_repeat:
        errors["password_repeat"] = ["Пароли не совпадают."]

    if errors:
        return _json(
            {"ok": False, "message": "Проверьте выделенные поля.", "errors": errors},
            status=400,
        )

    request.user.set_password(password)
    request.user.save(update_fields=["password"])
    update_session_auth_hash(request, request.user)
    return _json({"ok": True})


@require_POST
def delete_account(request):
    """Удаление аккаунта текущего пользователя (подтверждение словом и паролем)."""
    if not request.user.is_authenticated:
        return _json({"ok": False, "message": "Требуется вход в аккаунт."}, status=401)

    data = _read_body(request)
    if data is None:
        return _json({"ok": False, "message": "Некорректный формат запроса."}, status=400)

    confirm = str(data.get("confirm") or "").strip()
    password = str(data.get("password") or "")
    errors = {}
    if confirm != "УДАЛИТЬ":
        errors["confirm"] = ["Для подтверждения введите слово УДАЛИТЬ."]
    if not password:
        errors["password"] = ["Введите пароль."]
    elif not request.user.check_password(password):
        errors["password"] = ["Неверный пароль."]

    if errors:
        return _json(
            {"ok": False, "message": "Проверьте выделенные поля.", "errors": errors},
            status=400,
        )

    user = request.user
    auth_logout(request)
    user.delete()
    return _json({"ok": True})
