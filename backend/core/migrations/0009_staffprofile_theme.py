from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("core", "0008_execution_error_otp_attempts")]
    operations = [
        migrations.AddField(
            model_name="staffprofile",
            name="theme",
            field=models.JSONField(blank=True, default=dict),
        ),
    ]
