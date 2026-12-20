from django.db import migrations, models


def forwards(apps, schema_editor):
    Service = apps.get_model("core", "Service")
    for service in Service.objects.all().iterator():
        service.reset_mode = "jalali_monthly" if service.reset_monthly else "none"
        # Existing services keep working untouched: period starts at
        # creation, no end date (so no expiry auto-block) until admin sets one.
        service.starts_at = service.created_at
        service.period_anchor_at = service.created_at
        service.save(update_fields=["reset_mode", "starts_at", "period_anchor_at"])


class Migration(migrations.Migration):
    dependencies = [("core", "0009_staffprofile_theme")]
    operations = [
        migrations.AddField(
            model_name="deviceoperations",
            name="ended_shell",
            field=models.ForeignKey(blank=True, null=True, on_delete=models.SET_NULL,
                                    related_name="+", to="core.shell"),
        ),
        migrations.AlterField(
            model_name="service",
            name="status",
            field=models.CharField(
                choices=[("active", "active"), ("limited", "limited"), ("blocked", "blocked"),
                         ("inactive", "inactive"), ("ended", "ended"), ("deleted", "deleted")],
                default="active", max_length=16),
        ),
        migrations.AddField(
            model_name="service",
            name="reset_mode",
            field=models.CharField(
                choices=[("jalali_monthly", "jalali_monthly"), ("billing", "billing"),
                         ("none", "none")],
                default="jalali_monthly", max_length=16),
        ),
        migrations.AddField(model_name="service", name="starts_at",
                            field=models.DateTimeField(blank=True, null=True)),
        migrations.AddField(model_name="service", name="ends_at",
                            field=models.DateTimeField(blank=True, null=True)),
        migrations.AddField(model_name="service", name="next_starts_at",
                            field=models.DateTimeField(blank=True, null=True)),
        migrations.AddField(model_name="service", name="next_ends_at",
                            field=models.DateTimeField(blank=True, null=True)),
        migrations.AddField(model_name="service", name="expiry_blocked",
                            field=models.BooleanField(default=False)),
        migrations.AddField(model_name="service", name="period_anchor_at",
                            field=models.DateTimeField(blank=True, null=True)),
        migrations.AddField(model_name="service", name="baseline_bytes",
                            field=models.BigIntegerField(default=0)),
        migrations.AddField(model_name="service", name="last_cumulative_bytes",
                            field=models.BigIntegerField(default=0)),
        migrations.RunPython(forwards, migrations.RunPython.noop),
    ]
