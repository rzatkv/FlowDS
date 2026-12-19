from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("core", "0004_staffprofile_avatar")]
    operations = [
        migrations.AddField(model_name="systemsettings", name="google_login_enabled",
                            field=models.BooleanField(default=False)),
        migrations.AddField(model_name="systemsettings", name="telegram_bot_username",
                            field=models.CharField(blank=True, max_length=255)),
        migrations.AddField(model_name="systemsettings", name="telegram_login_enabled",
                            field=models.BooleanField(default=False)),
    ]
