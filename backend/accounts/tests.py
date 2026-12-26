import json

from django.conf import settings
from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.urls import reverse

User = get_user_model()

REGISTER_URL = "/api/auth/register/"
LOGIN_URL = "/api/auth/login/"
LOGOUT_URL = "/api/auth/logout/"
ME_URL = "/api/auth/me/"
CSRF_URL = "/api/auth/csrf/"


def post_json(client, url, payload):
    return client.post(url, data=json.dumps(payload), content_type="application/json")


class RegisterApiTests(TestCase):
    def setUp(self):
        self.client = Client()
        self.valid_payload = {
            "name": "Гоша",
            "email": "Gosha@Example.ru",
            "password": "Shtorm-2026!",
            "password_repeat": "Shtorm-2026!",
            "terms": True,
            "privacy": True,
        }

    def test_register_creates_user_and_logs_in(self):
        response = post_json(self.client, REGISTER_URL, self.valid_payload)
        self.assertEqual(response.status_code, 201)
        body = response.json()
        self.assertTrue(body["ok"])
        self.assertEqual(body["user"]["name"], "Гоша")
        self.assertEqual(body["user"]["email"], "gosha@example.ru")

        user = User.objects.get(email="gosha@example.ru")
        self.assertTrue(user.check_password("Shtorm-2026!"))
        self.assertFalse(user.check_password("Shtorm-2026"))
        self.assertTrue(user.is_active)
        self.assertFalse(user.is_staff)

        me = self.client.get(ME_URL).json()
        self.assertTrue(me["authenticated"])
        self.assertEqual(me["user"]["email"], "gosha@example.ru")

    def test_register_rejects_duplicate_email(self):
        User.objects.create_user(email="gosha@example.ru", name="Гоша", password="Shtorm-2026!")
        response = post_json(self.client, REGISTER_URL, self.valid_payload)
        self.assertEqual(response.status_code, 400)
        body = response.json()
        self.assertFalse(body["ok"])
        self.assertIn("email", body["errors"])
        self.assertEqual(User.objects.filter(email="gosha@example.ru").count(), 1)

    def test_register_validates_fields(self):
        payload = {
            "name": "",
            "email": "not-an-email",
            "password": "12345",
            "password_repeat": "54321",
            "terms": False,
            "privacy": False,
        }
        response = post_json(self.client, REGISTER_URL, payload)
        self.assertEqual(response.status_code, 400)
        errors = response.json()["errors"]
        for field in ("name", "email", "password", "password_repeat", "terms", "privacy"):
            self.assertIn(field, errors, field)
        self.assertEqual(User.objects.count(), 0)

    def test_register_rejects_common_password(self):
        payload = dict(self.valid_payload, password="password", password_repeat="password")
        response = post_json(self.client, REGISTER_URL, payload)
        self.assertEqual(response.status_code, 400)
        self.assertIn("password", response.json()["errors"])

    def test_register_rejects_invalid_json(self):
        response = self.client.post(REGISTER_URL, data="{bad", content_type="application/json")
        self.assertEqual(response.status_code, 400)
        self.assertFalse(response.json()["ok"])


class LoginLogoutApiTests(TestCase):
    def setUp(self):
        self.client = Client()
        self.user = User.objects.create_user(
            email="kirill@example.ru", name="Кирилл", password="Shtorm-2026!"
        )

    def test_login_success(self):
        response = post_json(
            self.client, LOGIN_URL, {"email": "Kirill@Example.ru", "password": "Shtorm-2026!"}
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["ok"])
        self.assertEqual(response.json()["user"]["name"], "Кирилл")
        self.assertTrue(self.client.get(ME_URL).json()["authenticated"])

    def test_login_wrong_password(self):
        response = post_json(
            self.client, LOGIN_URL, {"email": "kirill@example.ru", "password": "wrong-password"}
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["message"], "Неверный e-mail или пароль.")
        self.assertFalse(self.client.get(ME_URL).json()["authenticated"])

    def test_login_requires_fields(self):
        response = post_json(self.client, LOGIN_URL, {"email": "", "password": ""})
        self.assertEqual(response.status_code, 400)
        self.assertIn("email", response.json()["errors"])
        self.assertIn("password", response.json()["errors"])

    def test_logout(self):
        self.assertTrue(self.client.login(email="kirill@example.ru", password="Shtorm-2026!"))
        response = post_json(self.client, LOGOUT_URL, {})
        self.assertEqual(response.status_code, 200)
        self.assertFalse(self.client.get(ME_URL).json()["authenticated"])

    def test_me_unauthenticated(self):
        response = self.client.get(ME_URL)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertFalse(data["authenticated"])
        self.assertEqual(data["features"], {"two_factor": False, "appearance": True})

    def test_api_post_requires_csrf(self):
        client = Client(enforce_csrf_checks=True)
        payload = {"email": "kirill@example.ru", "password": "Shtorm-2026!"}

        without_token = post_json(client, LOGIN_URL, payload)
        self.assertEqual(without_token.status_code, 403)

        token_response = client.get(CSRF_URL)
        self.assertEqual(token_response.status_code, 200)
        token = token_response.json()["csrfToken"]
        with_token = client.post(
            LOGIN_URL,
            data=json.dumps(payload),
            content_type="application/json",
            HTTP_X_CSRFTOKEN=token,
        )
        self.assertEqual(with_token.status_code, 200)
        self.assertTrue(with_token.json()["ok"])


class ProfileAndPasswordApiTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email="kirill@example.ru", name="Кирилл", password="Shtorm-2026!"
        )
        self.client = Client()
        self.assertTrue(self.client.login(email="kirill@example.ru", password="Shtorm-2026!"))

    def test_profile_update(self):
        response = post_json(
            self.client,
            "/api/auth/profile/",
            {"name": "Кирилл Новый", "email": "New@Example.ru", "phone": "+7 900 000-00-00"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["ok"])
        self.user.refresh_from_db()
        self.assertEqual(self.user.name, "Кирилл Новый")
        self.assertEqual(self.user.email, "new@example.ru")
        self.assertEqual(self.user.phone, "+7 900 000-00-00")
        self.assertFalse(self.user.email_verified)
        me = self.client.get(ME_URL).json()
        self.assertEqual(me["user"]["email"], "new@example.ru")

    def test_profile_requires_auth(self):
        client = Client()
        response = post_json(
            client, "/api/auth/profile/", {"name": "X", "email": "x@example.ru", "phone": ""}
        )
        self.assertEqual(response.status_code, 401)
        self.assertFalse(response.json()["ok"])

    def test_profile_rejects_busy_email_and_bad_input(self):
        User.objects.create_user(email="other@example.ru", name="Другой", password="Shtorm-2026!")
        busy = post_json(
            self.client,
            "/api/auth/profile/",
            {"name": "Кирилл", "email": "other@example.ru", "phone": ""},
        )
        self.assertEqual(busy.status_code, 400)
        self.assertIn("email", busy.json()["errors"])

        bad = post_json(
            self.client, "/api/auth/profile/", {"name": "", "email": "bad", "phone": "1" * 40}
        )
        self.assertEqual(bad.status_code, 400)
        errors = bad.json()["errors"]
        self.assertIn("name", errors)
        self.assertIn("email", errors)
        self.assertIn("phone", errors)

    def test_profile_photo_update_clear_and_limit(self):
        big_photo = "data:image/webp;base64," + "A" * 2_000_000
        response = post_json(self.client, "/api/auth/photo/", {"photo": big_photo})
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["ok"])
        self.assertEqual(response.json()["user"]["photo"], big_photo)
        self.user.refresh_from_db()
        self.assertEqual(self.user.photo, big_photo)
        me = self.client.get(ME_URL).json()
        self.assertEqual(me["user"]["photo"], big_photo)

        # Обычное сохранение профиля без ключа photo не стирает фото
        profile = post_json(
            self.client,
            "/api/auth/profile/",
            {"name": "Кирилл Новый", "email": "kirill@example.ru", "phone": ""},
        )
        self.assertEqual(profile.status_code, 200)
        self.user.refresh_from_db()
        self.assertEqual(self.user.photo, big_photo)

        # Фото можно обновить и через общий профиль
        small_photo = "data:image/png;base64," + "C" * 40
        profile_with_photo = post_json(
            self.client,
            "/api/auth/profile/",
            {
                "name": "Кирилл Новый",
                "email": "kirill@example.ru",
                "phone": "",
                "photo": small_photo,
            },
        )
        self.assertEqual(profile_with_photo.status_code, 200)
        self.user.refresh_from_db()
        self.assertEqual(self.user.photo, small_photo)

        cleared = post_json(self.client, "/api/auth/photo/", {"photo": ""})
        self.assertEqual(cleared.status_code, 200)
        self.user.refresh_from_db()
        self.assertEqual(self.user.photo, "")

        invalid = post_json(self.client, "/api/auth/photo/", {"photo": "not-a-data-url"})
        self.assertEqual(invalid.status_code, 400)
        self.assertIn("photo", invalid.json()["errors"])
        too_big = "data:image/jpeg;base64," + "A" * settings.PHOTO_MAX_LENGTH
        self.assertEqual(
            post_json(self.client, "/api/auth/photo/", {"photo": too_big}).status_code, 400
        )
        self.assertEqual(post_json(Client(), "/api/auth/photo/", {"photo": ""}).status_code, 401)

    def test_change_password_success_keeps_session(self):
        response = post_json(
            self.client,
            "/api/auth/password/change/",
            {
                "current_password": "Shtorm-2026!",
                "password": "New-Pass-2026!",
                "password_repeat": "New-Pass-2026!",
            },
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["ok"])
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("New-Pass-2026!"))
        self.assertFalse(self.user.check_password("Shtorm-2026!"))
        self.assertTrue(self.client.get(ME_URL).json()["authenticated"])

    def test_change_password_wrong_current_and_mismatch(self):
        wrong = post_json(
            self.client,
            "/api/auth/password/change/",
            {
                "current_password": "wrong-current",
                "password": "New-Pass-2026!",
                "password_repeat": "New-Pass-2026!",
            },
        )
        self.assertEqual(wrong.status_code, 400)
        self.assertIn("current_password", wrong.json()["errors"])

        mismatch = post_json(
            self.client,
            "/api/auth/password/change/",
            {
                "current_password": "Shtorm-2026!",
                "password": "New-Pass-2026!",
                "password_repeat": "Other-Pass-2026!",
            },
        )
        self.assertEqual(mismatch.status_code, 400)
        self.assertIn("password_repeat", mismatch.json()["errors"])
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("Shtorm-2026!"))

    def test_change_password_requires_auth(self):
        response = post_json(
            Client(),
            "/api/auth/password/change/",
            {
                "current_password": "Shtorm-2026!",
                "password": "New-Pass-2026!",
                "password_repeat": "New-Pass-2026!",
            },
        )
        self.assertEqual(response.status_code, 401)


class PagesAndAdminTests(TestCase):
    def setUp(self):
        self.admin_user = User.objects.create_superuser(
            email="admin@example.ru", name="Администратор", password="Admin-Pass-2026!"
        )

    def test_frontend_pages_are_served(self):
        for url in ("/", "/login.html", "/register.html", "/dashboard.html", "/assets/css/style.css"):
            response = self.client.get(url)
            self.assertEqual(response.status_code, 200, url)
        self.assertContains(self.client.get("/login.html"), "Вход")

    def test_head_requests_supported(self):
        for url in ("/", "/offer.html", "/login.html", "/assets/css/style.css"):
            self.assertEqual(self.client.head(url).status_code, 200, url)

    def test_new_landing_is_served_and_wired(self):
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "assets/landing/landing.css")
        self.assertContains(response, "assets/landing/landing.js")
        self.assertContains(response, "https://t.me/III_cult")
        self.assertContains(response, 'href="offer.html"')
        self.assertContains(response, 'id="loginBtn"')
        self.assertContains(response, 'id="i-logo"')
        # Старые элементы макета, которые убрали по требованию
        for absent in ("Перейти в магазин", "ВКонтакте", "YouTube", 'data-open="dl-login"', "Получить код"):
            self.assertNotContains(response, absent)
        for asset in (
            "/assets/landing/landing.css",
            "/assets/landing/landing.js",
            "/assets/landing/img/03596b4a55.webp",
            "/assets/landing/fonts/nv-text-400.woff",
        ):
            self.assertEqual(self.client.get(asset).status_code, 200, asset)

    def test_admin_requires_login(self):
        response = self.client.get("/admin/")
        self.assertEqual(response.status_code, 302)
        self.assertIn("/admin/login/", response["Location"])

    def test_admin_user_management_pages_for_superuser(self):
        self.assertTrue(
            self.client.login(email="admin@example.ru", password="Admin-Pass-2026!")
        )
        self.assertEqual(self.client.get("/admin/").status_code, 200)
        users_page = self.client.get("/admin/accounts/user/")
        self.assertEqual(users_page.status_code, 200)
        self.assertContains(users_page, "admin@example.ru")

        add_page = self.client.get("/admin/accounts/user/add/")
        self.assertEqual(add_page.status_code, 200)

        change_page = self.client.get(f"/admin/accounts/user/{self.admin_user.pk}/change/")
        self.assertEqual(change_page.status_code, 200)

    def test_admin_can_create_user(self):
        self.client.login(email="admin@example.ru", password="Admin-Pass-2026!")
        response = self.client.post(
            "/admin/accounts/user/add/",
            data={
                "email": "new-user@example.ru",
                "name": "Новый пользователь",
                "phone": "+7 (900) 000-00-00",
                "usable_password": "true",
                "password1": "Shtorm-2026!",
                "password2": "Shtorm-2026!",
                "is_active": "on",
            },
        )
        self.assertEqual(response.status_code, 302)
        created = User.objects.get(email="new-user@example.ru")
        self.assertTrue(created.check_password("Shtorm-2026!"))
        self.assertFalse(created.is_staff)


class AccountDeleteApiTests(TestCase):
    def setUp(self):
        from core.models import Conversation, Item, Message

        self.user = User.objects.create_user(
            email="kirill@example.ru", name="Кирилл", password="Shtorm-2026!"
        )
        self.finder = User.objects.create_user(
            email="finder@example.ru", name="Нашедший", password="Shtorm-2026!"
        )
        self.item = Item.objects.create(owner=self.user, name="Рюкзак", category="Аксессуары")
        self.conversation = Conversation.objects.create(item=self.item, finder=self.finder)
        Message.objects.create(conversation=self.conversation, sender=self.finder, text="Привет")
        self.client = Client()
        self.assertTrue(self.client.login(email="kirill@example.ru", password="Shtorm-2026!"))

    def test_requires_auth(self):
        response = post_json(
            Client(), "/api/auth/delete/", {"confirm": "УДАЛИТЬ", "password": "Shtorm-2026!"}
        )
        self.assertEqual(response.status_code, 401)
        self.assertTrue(User.objects.filter(pk=self.user.pk).exists())

    def test_rejects_wrong_word_or_password(self):
        wrong_word = post_json(
            self.client, "/api/auth/delete/", {"confirm": "удалить", "password": "Shtorm-2026!"}
        )
        self.assertEqual(wrong_word.status_code, 400)
        self.assertIn("confirm", wrong_word.json()["errors"])

        wrong_password = post_json(
            self.client, "/api/auth/delete/", {"confirm": "УДАЛИТЬ", "password": "wrong"}
        )
        self.assertEqual(wrong_password.status_code, 400)
        self.assertIn("password", wrong_password.json()["errors"])
        self.assertTrue(User.objects.filter(pk=self.user.pk).exists())
        self.assertEqual(self.client.get(ME_URL).json()["authenticated"], True)

    def test_success_deletes_user_and_related_data(self):
        from core.models import Conversation, Item, Message

        response = post_json(
            self.client, "/api/auth/delete/", {"confirm": "УДАЛИТЬ", "password": "Shtorm-2026!"}
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["ok"])
        self.assertFalse(User.objects.filter(pk=self.user.pk).exists())
        self.assertEqual(Item.objects.count(), 0)
        self.assertEqual(Conversation.objects.count(), 0)
        self.assertEqual(Message.objects.count(), 0)
        self.assertTrue(User.objects.filter(pk=self.finder.pk).exists())
        self.assertFalse(self.client.get(ME_URL).json()["authenticated"])
