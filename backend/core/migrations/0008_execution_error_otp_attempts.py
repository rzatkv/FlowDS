from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("core", "0007_customer_name_english")]
    operations = [
        migrations.AddField(
            model_name="execution",
            name="error",
            field=models.TextField(blank=True, default=""),
        ),
        migrations.AddField(
            model_name="otpcode",
            name="attempts",
            field=models.PositiveSmallIntegerField(default=0),
        ),
    ]
