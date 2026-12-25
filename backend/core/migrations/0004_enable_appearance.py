from django.db import migrations, models


def enable_appearance(apps, schema_editor):
    """Тёмная тема готова — сразу открываем выбор темы в профиле.

    Двухфакторную аутентификацию не трогаем: она остаётся выключенной,
    пока администратор не включит её в настройках сервиса.
    """
    SiteSettings = apps.get_model("core", "SiteSettings")
    SiteSettings.objects.update_or_create(pk=1, defaults={"appearance_enabled": True})


class Migration(migrations.Migration):
    dependencies = [
        ("core", "0003_sitesettings_singleton"),
    ]

    operations = [
        migrations.AlterField(
            model_name="sitesettings",
            name="appearance_enabled",
            field=models.BooleanField(
                default=True,
                help_text=(
                    "Включено по умолчанию — в профиле доступен выбор темы: светлая, "
                    "тёмная или системная. Выключите, чтобы скрыть блок «Внешний вид»."
                ),
                verbose_name="Внешний вид доступен",
            ),
        ),
        migrations.RunPython(enable_appearance, migrations.RunPython.noop),
    ]
