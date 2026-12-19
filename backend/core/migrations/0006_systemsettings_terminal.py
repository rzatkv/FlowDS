from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("core", "0005_systemsettings_connections")]
    operations = [
        migrations.AddField(model_name="systemsettings", name="terminal_enabled",
                            field=models.BooleanField(default=True)),
        migrations.AddField(model_name="systemsettings", name="terminal_device_ids",
                            field=models.JSONField(blank=True, default=list)),
    ]
