import json
import uuid

from django.conf import settings
from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.urls import reverse

from .models import Conversation, Item, Message

User = get_user_model()
ITEMS_URL = "/api/items/"
CHATS_URL = "/api/chats/"


def post_json(client, url, payload=None):
    return client.post(
        url,
        data=json.dumps(payload or {}),
        content_type="application/json",
    )


def make_user(email, name, password="Shtorm-2026!"):
    return User.objects.create_user(email=email, name=name, password=password)


class ItemApiTests(TestCase):
    def setUp(self):
        self.owner = make_user("owner@example.ru", "Владелец")
        self.other = make_user("other@example.ru", "Другой")
        self.client = Client()
        self.client.login(email="owner@example.ru", password="Shtorm-2026!")

    def _create(self, **overrides):
        payload = {"name": "Рюкзак", "category": "Аксессуары", "description": "Чёрный", "photo": ""}
        payload.update(overrides)
        return post_json(self.client, ITEMS_URL, payload)

    def test_requires_auth(self):
        anonymous = Client()
        self.assertEqual(anonymous.get(ITEMS_URL).status_code, 401)
        self.assertEqual(post_json(anonymous, ITEMS_URL, {"name": "X", "category": "Другое"}).status_code, 401)

    def test_create_and_list_own_items(self):
        response = self._create()
        self.assertEqual(response.status_code, 201)
        item = response.json()["item"]
        self.assertEqual(item["name"], "Рюкзак")
        self.assertEqual(item["owner"] if "owner" in item else self.owner.pk, self.owner.pk)
        self.assertTrue(uuid.UUID(item["qr_token"]))
        self.assertIn("/item.html?t=", item["public_path"])
        self.assertTrue(item["created_at"].endswith("Z"))

        listing = self.client.get(ITEMS_URL).json()
        self.assertTrue(listing["ok"])
        self.assertEqual([i["name"] for i in listing["items"]], ["Рюкзак"])

        # Чужие вещи не попадают в список
        Item.objects.create(owner=self.other, name="Чужая вещь", category="Другое")
        listing = self.client.get(ITEMS_URL).json()
        self.assertEqual([i["name"] for i in listing["items"]], ["Рюкзак"])

    def test_create_validation(self):
        response = self._create(name="", category="", description="x" * 600, photo="not-a-data-url")
        self.assertEqual(response.status_code, 400)
        errors = response.json()["errors"]
        for field in ("name", "category", "description", "photo"):
            self.assertIn(field, errors)
        self.assertEqual(Item.objects.count(), 0)

    def test_ownership_isolation(self):
        item = self._create().json()["item"]
        other_client = Client()
        other_client.login(email="other@example.ru", password="Shtorm-2026!")
        self.assertEqual(other_client.get(f"/api/items/{item['id']}/").status_code, 404)
        self.assertEqual(post_json(other_client, f"/api/items/{item['id']}/", {"name": "Взлом"}).status_code, 404)
        self.assertEqual(other_client.delete(f"/api/items/{item['id']}/").status_code, 404)
        self.assertEqual(other_client.get(f"/api/items/{item['id']}/qr/").status_code, 404)
        self.assertTrue(Item.objects.filter(pk=item["id"]).exists())

    def test_update_and_delete_item(self):
        item_id = self._create().json()["item"]["id"]
        updated = post_json(
            self.client,
            f"/api/items/{item_id}/",
            {"name": "Рюкзак новый", "category": "Другое", "description": "Описание", "photo": ""},
        )
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.json()["item"]["name"], "Рюкзак новый")
        self.assertEqual(updated.json()["item"]["category"], "Другое")

        deleted = self.client.delete(f"/api/items/{item_id}/")
        self.assertEqual(deleted.status_code, 200)
        self.assertFalse(Item.objects.filter(pk=item_id).exists())

    def test_large_photo_limit_and_photo_only_update(self):
        big_photo = "data:image/jpeg;base64," + "A" * 2_000_000
        created = self._create(photo=big_photo)
        self.assertEqual(created.status_code, 201)
        item = created.json()["item"]
        self.assertEqual(len(item["photo"]), len(big_photo))

        # Список вещей не тащит тяжёлый data URL, детальный ответ — отдаёт
        listed = self.client.get(ITEMS_URL).json()["items"][0]
        self.assertNotIn("photo", listed)
        self.assertTrue(listed["has_photo"])
        detail = self.client.get(f"/api/items/{item['id']}/").json()["item"]
        self.assertEqual(detail["photo"], big_photo)

        # PATCH только с photo — так фото меняется прямо на карточке вещи
        new_photo = "data:image/webp;base64," + "B" * 300
        patched = post_json(self.client, f"/api/items/{item['id']}/", {"photo": new_photo})
        self.assertEqual(patched.status_code, 200)
        self.assertEqual(patched.json()["item"]["photo"], new_photo)
        self.assertEqual(patched.json()["item"]["name"], "Рюкзак")

        too_big = "data:image/jpeg;base64," + "A" * settings.PHOTO_MAX_LENGTH
        rejected = self._create(photo=too_big)
        self.assertEqual(rejected.status_code, 400)
        self.assertIn("photo", rejected.json()["errors"])

    def test_qr_png_endpoint(self):
        item_id = self._create().json()["item"]["id"]
        response = self.client.get(f"/api/items/{item_id}/qr/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], "image/png")
        self.assertTrue(response.content.startswith(b"\x89PNG"))
        download = self.client.get(f"/api/items/{item_id}/qr/?download=1")
        self.assertIn("attachment", download["Content-Disposition"])
        self.assertEqual(Client().get(f"/api/items/{item_id}/qr/").status_code, 401)

    def test_public_item_by_token(self):
        item = self._create().json()["item"]
        public = self.client.get(f"/api/public/items/{item['qr_token']}/")
        self.assertEqual(public.status_code, 200)
        self.assertEqual(public.json()["item"]["name"], "Рюкзак")
        self.assertNotIn("owner", public.json()["item"])

        self.assertEqual(self.client.get("/api/public/items/not-a-uuid/").status_code, 404)
        item_obj = Item.objects.get(pk=item["id"])
        item_obj.status = Item.STATUS_OFF
        item_obj.save()
        self.assertEqual(self.client.get(f"/api/public/items/{item['qr_token']}/").status_code, 404)


class ChatApiTests(TestCase):
    def setUp(self):
        self.owner = make_user("owner@example.ru", "Владелец")
        self.finder = make_user("finder@example.ru", "Нашедший")
        self.other = make_user("other@example.ru", "Другой")
        self.item = Item.objects.create(owner=self.owner, name="Рюкзак", category="Аксессуары")
        self.owner_client = Client()
        self.owner_client.login(email="owner@example.ru", password="Shtorm-2026!")
        self.finder_client = Client()
        self.finder_client.login(email="finder@example.ru", password="Shtorm-2026!")
        self.other_client = Client()
        self.other_client.login(email="other@example.ru", password="Shtorm-2026!")
        self.contact_url = f"/api/public/items/{self.item.qr_token}/contact/"

    def _start_chat(self):
        response = post_json(self.finder_client, self.contact_url)
        self.assertEqual(response.status_code, 200)
        return response.json()["conversation_id"]

    def test_contact_requires_auth_and_creates_once(self):
        self.assertEqual(post_json(Client(), self.contact_url).status_code, 401)
        first = post_json(self.finder_client, self.contact_url)
        second = post_json(self.finder_client, self.contact_url)
        self.assertEqual(first.status_code, 200)
        self.assertTrue(first.json()["created"])
        self.assertFalse(second.json()["created"])
        self.assertEqual(first.json()["conversation_id"], second.json()["conversation_id"])
        self.assertEqual(Conversation.objects.count(), 1)

    def test_owner_cannot_contact_own_item(self):
        response = post_json(self.owner_client, self.contact_url)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(Conversation.objects.count(), 0)

    def test_conversation_lists_by_role(self):
        conversation_id = self._start_chat()
        owner_list = self.owner_client.get(CHATS_URL, {"role": "owner"}).json()["chats"]
        finder_list = self.finder_client.get(CHATS_URL, {"role": "finder"}).json()["chats"]
        other_list = self.other_client.get(CHATS_URL, {"role": "owner"}).json()["chats"]
        self.assertEqual([c["id"] for c in owner_list], [conversation_id])
        self.assertEqual(owner_list[0]["finder_name"], "Нашедший")
        self.assertEqual(owner_list[0]["item"]["name"], "Рюкзак")
        self.assertEqual([c["id"] for c in finder_list], [conversation_id])
        self.assertIsNone(finder_list[0]["finder_name"])
        self.assertEqual(finder_list[0]["name"], "Владелец вещи")
        self.assertEqual(other_list, [])

    def test_all_chats_include_owner_and_finder_roles_after_return(self):
        conversation_id = self._start_chat()
        # Возвращаем вещь: чат остаётся в списках обоих участников
        post_json(self.owner_client, f"/api/chats/{conversation_id}/return/")
        # Второй чат: владелец становится нашедшим для вещи другого пользователя
        other_item = Item.objects.create(owner=self.other, name="Ключи", category="Аксессуары")
        other_conv, _ = Conversation.objects.get_or_create(item=other_item, finder=self.owner)

        owner_all = self.owner_client.get(CHATS_URL, {"role": "all"}).json()["chats"]
        self.assertEqual(
            {(c["id"], c["role"]) for c in owner_all},
            {(conversation_id, "owner"), (other_conv.pk, "finder")},
        )
        returned = next(c for c in owner_all if c["id"] == conversation_id)
        self.assertEqual(returned["status"], "returned")
        self.assertTrue(returned["is_closed"])

        finder_all = self.finder_client.get(CHATS_URL, {"role": "all"}).json()["chats"]
        self.assertEqual({(c["id"], c["role"]) for c in finder_all}, {(conversation_id, "finder")})
        self.assertEqual(finder_all[0]["status"], "returned")

        # Без параметра role тоже возвращаются все чаты пользователя
        default_list = self.owner_client.get(CHATS_URL).json()["chats"]
        self.assertEqual(
            {(c["id"], c["role"]) for c in default_list},
            {(conversation_id, "owner"), (other_conv.pk, "finder")},
        )

        # Закрытый чат по-прежнему доступен обоим для просмотра истории
        self.assertEqual(self.finder_client.get(f"/api/chats/{conversation_id}/").status_code, 200)
        self.assertEqual(self.owner_client.get(f"/api/chats/{conversation_id}/").status_code, 200)

    def test_message_flow_and_statuses(self):
        conversation_id = self._start_chat()
        detail_url = f"/api/chats/{conversation_id}/"
        messages_url = f"/api/chats/{conversation_id}/messages/"

        # Нашедший пишет первым — статус остаётся «Новая»
        first = post_json(self.finder_client, messages_url, {"text": "Здравствуйте! Я нашёл вашу вещь"})
        self.assertEqual(first.status_code, 201)
        self.assertEqual(first.json()["status"], "new")

        # Владелец отвечает — статус становится «В работе»
        reply = post_json(self.owner_client, messages_url, {"text": "Спасибо! Где она сейчас?"})
        self.assertEqual(reply.status_code, 201)
        self.assertEqual(reply.json()["status"], "inwork")

        owner_view = self.owner_client.get(detail_url).json()["chat"]
        finder_view = self.finder_client.get(detail_url).json()["chat"]
        self.assertEqual(len(owner_view["messages"]), 2)
        self.assertEqual([m["from_me"] for m in owner_view["messages"]], [False, True])
        self.assertEqual([m["from_me"] for m in finder_view["messages"]], [True, False])
        self.assertEqual(owner_view["messages"][0]["sender_name"], "Нашедший")
        self.assertEqual(finder_view["messages"][1]["sender_name"], "Владелец вещи")
        # Данные владельца (e-mail/имя) не утекают нашедшему
        self.assertNotIn("owner@example.ru", json.dumps(finder_view, ensure_ascii=False))
        self.assertNotIn("Владелец", json.dumps(finder_view, ensure_ascii=False).replace("Владелец вещи", ""))

        # Третий пользователь не имеет доступа
        self.assertEqual(self.other_client.get(detail_url).status_code, 404)
        self.assertEqual(
            post_json(self.other_client, messages_url, {"text": "Привет"}).status_code, 404
        )

        listing = self.owner_client.get(CHATS_URL, {"role": "owner"}).json()["chats"]
        self.assertEqual(listing[0]["last_message"], "Спасибо! Где она сейчас?")

    def test_message_validation_and_auth(self):
        conversation_id = self._start_chat()
        messages_url = f"/api/chats/{conversation_id}/messages/"
        self.assertEqual(post_json(self.finder_client, messages_url, {"text": "   "}).status_code, 400)
        self.assertEqual(
            post_json(self.finder_client, messages_url, {"text": "x" * 2001}).status_code, 400
        )
        self.assertEqual(post_json(Client(), messages_url, {"text": "Привет"}).status_code, 401)
        self.assertEqual(
            post_json(Client(), f"/api/chats/{conversation_id}/messages/", {"text": "Привет"}).status_code,
            401,
        )
        self.assertEqual(Message.objects.count(), 0)

    def test_return_only_owner(self):
        conversation_id = self._start_chat()
        return_url = f"/api/chats/{conversation_id}/return/"
        self.assertEqual(post_json(self.finder_client, return_url).status_code, 403)
        self.assertEqual(post_json(self.other_client, return_url).status_code, 404)
        response = post_json(self.owner_client, return_url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "returned")
        conversation = Conversation.objects.get(pk=conversation_id)
        self.assertEqual(conversation.status, "returned")

    def test_deleting_item_cascades_chat_and_messages(self):
        conversation_id = self._start_chat()
        post_json(self.finder_client, f"/api/chats/{conversation_id}/messages/", {"text": "Привет"})
        self.assertEqual(Message.objects.count(), 1)
        self.owner_client.delete(f"/api/items/{self.item.pk}/")
        self.assertEqual(Conversation.objects.count(), 0)
        self.assertEqual(Message.objects.count(), 0)

    def test_messages_get_after_and_closed_chat(self):
        conversation_id = self._start_chat()
        messages_url = f"/api/chats/{conversation_id}/messages/"

        first = post_json(self.finder_client, messages_url, {"text": "Первое"}).json()["message"]
        second = post_json(self.owner_client, messages_url, {"text": "Второе"}).json()["message"]

        all_messages = self.finder_client.get(messages_url).json()
        self.assertEqual([m["text"] for m in all_messages["messages"]], ["Первое", "Второе"])
        self.assertEqual(all_messages["status"], "inwork")
        self.assertFalse(all_messages["is_closed"])

        # Опрос только новых сообщений: after=<id>
        newer = self.owner_client.get(messages_url, {"after": second["id"]}).json()
        self.assertEqual(newer["messages"], [])
        newer_finder = self.finder_client.get(messages_url, {"after": first["id"]}).json()
        self.assertEqual([m["text"] for m in newer_finder["messages"]], ["Второе"])
        self.assertEqual(newer_finder["messages"][0]["from_me"], False)

        # Возврат закрывает чат для обоих участников
        post_json(self.owner_client, f"/api/chats/{conversation_id}/return/")
        detail = self.finder_client.get(f"/api/chats/{conversation_id}/").json()["chat"]
        self.assertTrue(detail["is_closed"])
        self.assertEqual(detail["status"], "returned")

        closed_finder = post_json(self.finder_client, messages_url, {"text": "Ещё одно"})
        closed_owner = post_json(self.owner_client, messages_url, {"text": "И ещё"})
        self.assertEqual(closed_finder.status_code, 409)
        self.assertEqual(closed_owner.status_code, 409)
        self.assertEqual(Message.objects.filter(conversation_id=conversation_id).count(), 2)

        # История после закрытия доступна
        still = self.finder_client.get(messages_url).json()
        self.assertEqual([m["text"] for m in still["messages"]], ["Первое", "Второе"])
        self.assertTrue(still["is_closed"])
        self.assertEqual(Client().get(messages_url).status_code, 401)

    def test_chats_require_auth(self):
        self.assertEqual(Client().get(CHATS_URL).status_code, 401)
        self.assertEqual(Client().get(CHATS_URL, {"role": "finder"}).status_code, 401)


class SiteSettingsTests(TestCase):
    def setUp(self):
        from .models import SiteSettings

        self.site = SiteSettings.load()
        self.user = make_user("user@example.ru", "Юзер")
        self.client = Client()
        self.client.login(email="user@example.ru", password="Shtorm-2026!")

    def test_defaults_and_me_features(self):
        self.assertFalse(self.site.two_factor_enabled)
        self.assertTrue(self.site.appearance_enabled)
        me = self.client.get("/api/auth/me/").json()
        self.assertEqual(me["features"], {"two_factor": False, "appearance": True})
        self.assertEqual(Client().get("/api/auth/me/").json()["features"], {"two_factor": False, "appearance": True})

    def test_flags_exposed_after_enable(self):
        from .models import SiteSettings

        self.site.two_factor_enabled = True
        self.site.appearance_enabled = True
        self.site.save()
        me = self.client.get("/api/auth/me/").json()
        self.assertEqual(me["features"], {"two_factor": True, "appearance": True})
        self.assertEqual(Client().get("/api/auth/me/").json()["features"], {"two_factor": True, "appearance": True})
        self.assertEqual(SiteSettings.objects.count(), 1)

    def test_admin_can_return_features_with_action(self):
        admin = User.objects.create_superuser(
            email="admin@example.ru", name="Админ", password="Shtorm-2026!"
        )
        self.site.appearance_enabled = False
        self.site.save()
        client = Client()
        client.force_login(admin)
        listing = client.get("/admin/core/sitesettings/")
        self.assertEqual(listing.status_code, 200)
        response = client.post(
            "/admin/core/sitesettings/",
            {"action": "enable_two_factor", "_selected_action": [str(self.site.pk)]},
        )
        self.assertEqual(response.status_code, 302)
        self.site.refresh_from_db()
        self.assertTrue(self.site.two_factor_enabled)
        self.assertFalse(self.site.appearance_enabled)

        change_url = f"/admin/core/sitesettings/{self.site.pk}/change/"
        self.assertEqual(client.get(change_url).status_code, 200)


class NotificationApiTests(TestCase):
    """API уведомлений: новые входящие сообщения и смена статусов."""

    NOTIFICATIONS_URL = "/api/notifications/"

    def setUp(self):
        self.owner = make_user("owner@example.ru", "Владелец")
        self.finder = make_user("finder@example.ru", "Нашедший")
        self.other = make_user("other@example.ru", "Другой")
        self.item = Item.objects.create(owner=self.owner, name="Рюкзак", category="Аксессуары")
        self.owner_client = Client()
        self.owner_client.login(email="owner@example.ru", password="Shtorm-2026!")
        self.finder_client = Client()
        self.finder_client.login(email="finder@example.ru", password="Shtorm-2026!")
        self.other_client = Client()
        self.other_client.login(email="other@example.ru", password="Shtorm-2026!")
        contact = post_json(
            self.finder_client, f"/api/public/items/{self.item.qr_token}/contact/"
        )
        self.assertEqual(contact.status_code, 200)
        self.chat_id = contact.json()["conversation_id"]

    def _send(self, client, text):
        return post_json(client, f"/api/chats/{self.chat_id}/messages/", {"text": text})

    def _notifications(self, client, after=None):
        url = self.NOTIFICATIONS_URL + (f"?after={after}" if after is not None else "")
        return client.get(url).json()

    def test_requires_auth(self):
        self.assertEqual(Client().get(self.NOTIFICATIONS_URL).status_code, 401)

    def test_baseline_silent_then_incoming_message_once(self):
        first = self._send(self.finder_client, "Привет, нашёл ваш рюкзак")
        self.assertEqual(first.status_code, 201)

        owner_base = self._notifications(self.owner_client)
        self.assertEqual(owner_base["messages"], [])
        self.assertEqual(owner_base["last_message_id"], first.json()["message"]["id"])
        self.assertEqual(owner_base["user_id"], self.owner.pk)
        self.assertEqual([c["id"] for c in owner_base["chats"]], [self.chat_id])
        self.assertEqual(owner_base["items"][0]["status"], "active")

        second = self._send(self.finder_client, "Где встретимся?")
        self.assertEqual(second.status_code, 201)
        owner_new = self._notifications(self.owner_client, after=owner_base["last_message_id"])
        self.assertEqual(len(owner_new["messages"]), 1)
        message = owner_new["messages"][0]
        self.assertEqual(message["text"], "Где встретимся?")
        self.assertEqual(message["chat_id"], self.chat_id)
        self.assertEqual(message["role"], "owner")
        self.assertEqual(message["sender_name"], "Нашедший")
        self.assertEqual(message["item_name"], "Рюкзак")
        self.assertEqual(owner_new["last_message_id"], second.json()["message"]["id"])
        self.assertEqual(
            self._notifications(self.owner_client, after=owner_new["last_message_id"])["messages"],
            [],
        )

        # Собственные сообщения не приходят как уведомления
        finder_base = self._notifications(self.finder_client)
        self.assertEqual(finder_base["messages"], [])
        finder_new = self._notifications(self.finder_client, after=finder_base["last_message_id"])
        self.assertEqual(finder_new["messages"], [])

    def test_chat_status_actor_and_item_status(self):
        self._send(self.finder_client, "Нашёл")
        finder_base = self._notifications(self.finder_client)
        owner_base = self._notifications(self.owner_client)

        reply = self._send(self.owner_client, "Спасибо! Давайте встретимся")
        self.assertEqual(reply.status_code, 201)
        self.assertEqual(reply.json()["status"], "inwork")

        # Нашедший получает и сообщение, и смену статуса (автор — владелец)
        finder_new = self._notifications(self.finder_client, after=finder_base["last_message_id"])
        self.assertEqual(len(finder_new["messages"]), 1)
        self.assertEqual(finder_new["messages"][0]["sender_name"], "Владелец вещи")
        chat = next(c for c in finder_new["chats"] if c["id"] == self.chat_id)
        self.assertEqual(chat["status"], "inwork")
        self.assertEqual(chat["status_changed_by"], self.owner.pk)

        # Владелец — инициатор, поэтому его клиент не показывает уведомление о статусе
        owner_new = self._notifications(self.owner_client, after=owner_base["last_message_id"])
        self.assertEqual(owner_new["messages"], [])
        chat = next(c for c in owner_new["chats"] if c["id"] == self.chat_id)
        self.assertEqual(chat["status"], "inwork")
        self.assertEqual(chat["status_changed_by"], self.owner.pk)

        returned = post_json(self.owner_client, f"/api/chats/{self.chat_id}/return/", {})
        self.assertEqual(returned.status_code, 200)
        finder_ret = self._notifications(self.finder_client, after=finder_new["last_message_id"])
        self.assertEqual(finder_ret["messages"], [])
        chat = next(c for c in finder_ret["chats"] if c["id"] == self.chat_id)
        self.assertEqual(chat["status"], "returned")
        self.assertEqual(chat["status_label"], "Возвращена")
        self.assertEqual(chat["status_changed_by"], self.owner.pk)

        # Статус QR-кода вещи (вкл/выкл) тоже приходит владельцу
        Item.objects.filter(pk=self.item.pk).update(status=Item.STATUS_OFF)
        owner_items = self._notifications(self.owner_client)
        self.assertEqual(owner_items["items"][0]["status"], "off")
        self.assertEqual(owner_items["items"][0]["status_label"], "Отключён")

    def test_other_user_sees_nothing(self):
        self._send(self.finder_client, "Привет")
        other = self._notifications(self.other_client)
        self.assertEqual(other["messages"], [])
        self.assertEqual(other["chats"], [])
        self.assertEqual(other["items"], [])
        other_after = self._notifications(self.other_client, after=0)
        self.assertEqual(other_after["messages"], [])

