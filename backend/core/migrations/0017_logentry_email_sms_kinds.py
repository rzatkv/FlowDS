from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("core", "0016_email_settings")]
    operations = [
        migrations.AlterField(
            model_name="logentry", name="kind",
            field=models.CharField(choices=[("system", "system"), ("terminal", "terminal"),
                ("api", "api"), ("admin", "admin"), ("email", "email"), ("sms", "sms")],
                db_index=True, max_length=16)),
    ]
