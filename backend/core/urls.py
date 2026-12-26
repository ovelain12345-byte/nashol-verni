from django.urls import path

from . import views

app_name = "core"

urlpatterns = [
    # Вещи владельца
    path("items/", views.items_collection, name="items"),
    path("items/<int:pk>/", views.item_detail, name="item-detail"),
    path("items/<int:pk>/qr/", views.item_qr, name="item-qr"),
    # Публичная страница вещи по QR-токену
    path("public/items/<uuid:token>/", views.public_item, name="public-item"),
    path("public/items/<uuid:token>/contact/", views.public_item_contact, name="public-item-contact"),
    # Чаты
    path("chats/", views.conversations_collection, name="chats"),
    path("chats/<int:pk>/", views.conversation_detail, name="chat-detail"),
    path("chats/<int:pk>/messages/", views.conversation_message, name="chat-messages"),
    path("chats/<int:pk>/return/", views.conversation_return, name="chat-return"),
    # Уведомления: новые входящие сообщения + статусы чатов/вещей
    path("notifications/", views.notifications, name="notifications"),
]
