from django.contrib import admin

from .models import Conversation, Item, Message, SiteSettings


class ConversationInline(admin.TabularInline):
    model = Conversation
    extra = 0
    fields = ("finder", "status", "created_at", "updated_at")
    readonly_fields = ("created_at", "updated_at")
    show_change_link = True


@admin.register(Item)
class ItemAdmin(admin.ModelAdmin):
    list_display = ("name", "owner", "category", "status", "created_at", "qr_token")
    list_filter = ("status", "category", "created_at")
    search_fields = ("name", "description", "owner__email", "owner__name", "qr_token")
    readonly_fields = ("qr_token", "created_at", "updated_at")
    inlines = [ConversationInline]
    date_hierarchy = "created_at"


class MessageInline(admin.TabularInline):
    model = Message
    extra = 0
    fields = ("sender", "text", "created_at")
    readonly_fields = ("created_at",)
    can_delete = False


@admin.register(Conversation)
class ConversationAdmin(admin.ModelAdmin):
    list_display = ("id", "item", "finder", "status", "updated_at")
    list_filter = ("status", "updated_at")
    search_fields = ("item__name", "item__owner__email", "finder__email", "finder__name")
    readonly_fields = ("created_at", "updated_at")
    inlines = [MessageInline]


@admin.register(Message)
class MessageAdmin(admin.ModelAdmin):
    list_display = ("id", "conversation", "sender", "text", "created_at")
    list_filter = ("created_at",)
    search_fields = ("text", "sender__email", "sender__name")
    readonly_fields = ("created_at",)


@admin.register(SiteSettings)
class SiteSettingsAdmin(admin.ModelAdmin):
    """Единственная запись: доступность 2FA и внешнего вида в профиле."""

    fieldsets = (
        (
            "Двухфакторная аутентификация",
            {
                "fields": ("two_factor_enabled",),
                "description": (
                    "Пока выключено, раздел «Двухфакторная аутентификация / "
                    "Приложение-аутентификатор» в профиле недоступен. "
                    "Поставьте галочку и сохраните, чтобы вернуть функцию."
                ),
            },
        ),
        (
            "Внешний вид",
            {
                "fields": ("appearance_enabled",),
                "description": (
                    "Пока выключено, блок «Внешний вид» (выбор темы) в профиле недоступен. "
                    "Поставьте галочку и сохраните, чтобы вернуть функцию."
                ),
            },
        ),
        ("Служебное", {"fields": ("updated_at",)}),
    )
    readonly_fields = ("updated_at",)
    list_display = ("two_factor_enabled", "appearance_enabled", "updated_at")
    actions = [
        "enable_two_factor",
        "disable_two_factor",
        "enable_appearance",
        "disable_appearance",
    ]

    def has_add_permission(self, request):
        return not SiteSettings.objects.exists()

    def has_delete_permission(self, request, obj=None):
        return False

    @admin.action(description="Вернуть двухфакторную аутентификацию (включить)")
    def enable_two_factor(self, request, queryset):
        queryset.update(two_factor_enabled=True)
        self.message_user(request, "Двухфакторная аутентификация снова доступна в профиле.")

    @admin.action(description="Скрыть двухфакторную аутентификацию (выключить)")
    def disable_two_factor(self, request, queryset):
        queryset.update(two_factor_enabled=False)
        self.message_user(request, "Двухфакторная аутентификация скрыта в профиле.")

    @admin.action(description="Вернуть внешний вид (включить)")
    def enable_appearance(self, request, queryset):
        queryset.update(appearance_enabled=True)
        self.message_user(request, "Блок «Внешний вид» снова доступен в профиле.")

    @admin.action(description="Скрыть внешний вид (выключить)")
    def disable_appearance(self, request, queryset):
        queryset.update(appearance_enabled=False)
        self.message_user(request, "Блок «Внешний вид» скрыт в профиле.")
