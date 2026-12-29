from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("core", "0015_traffic_rollup")]
    operations = [
        migrations.AddField(model_name="systemsettings", name="email_host",
                            field=models.CharField(blank=True, max_length=255)),
        migrations.AddField(model_name="systemsettings", name="email_port",
                            field=models.PositiveIntegerField(default=587)),
        migrations.AddField(model_name="systemsettings", name="email_username",
                            field=models.CharField(blank=True, max_length=255)),
        migrations.AddField(model_name="systemsettings", name="email_password_enc",
                            field=models.TextField(blank=True)),
        migrations.AddField(model_name="systemsettings", name="email_from_address",
                            field=models.EmailField(blank=True, max_length=254)),
        migrations.AddField(model_name="systemsettings", name="email_from_name",
                            field=models.CharField(blank=True, max_length=255)),
        migrations.AddField(model_name="systemsettings", name="email_security",
                            field=models.CharField(choices=[("tls", "tls"), ("ssl", "ssl"), ("none", "none")],
                                                   default="tls", max_length=8)),
        migrations.AddField(model_name="systemsettings", name="email_timeout",
                            field=models.PositiveSmallIntegerField(default=15)),
    ]
