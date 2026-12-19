from django.db import migrations

from core.names import normalize_customer_name


def normalize_existing(apps, schema_editor):
    Customer = apps.get_model("core", "Customer")
    for customer in Customer.objects.all().iterator():
        normalized = normalize_customer_name(customer.full_name)
        if normalized != customer.full_name:
            customer.full_name = normalized
            customer.save(update_fields=["full_name"])


class Migration(migrations.Migration):
    dependencies = [("core", "0006_systemsettings_terminal")]
    operations = [
        migrations.RunPython(normalize_existing, migrations.RunPython.noop),
    ]
