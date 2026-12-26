from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("core", "0013_serviceperiodarchive")]
    operations = [
        migrations.AddField(
            model_name="trafficsample",
            name="used_bytes",
            field=models.BigIntegerField(default=0),
        ),
    ]
