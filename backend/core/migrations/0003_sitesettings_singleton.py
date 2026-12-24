from django.db import migrations


def create_settings(apps, schema_editor):
    SiteSettings = apps.get_model("core", "SiteSettings")
    SiteSettings.objects.get_or_create(pk=1)


def noop(apps, schema_editor):
    pass


class Migration(migrations.Migration):
    dependencies = [
        ("core", "0002_sitesettings"),
    ]

    operations = [
        migrations.RunPython(create_settings, noop),
    ]
