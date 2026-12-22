from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("core", "0010_service_periods")]
    operations = [
        migrations.AddField(
            model_name="trafficpurchase",
            name="idempotency_key",
            field=models.CharField(blank=True, max_length=128, null=True, unique=True),
        ),
    ]
