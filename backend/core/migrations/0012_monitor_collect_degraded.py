from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("core", "0011_trafficpurchase_idempotency_key")]
    operations = [
        migrations.AddField(
            model_name="monitor",
            name="last_collect_attempt_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="monitor",
            name="collect_degraded",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="monitor",
            name="degraded_since",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="monitor",
            name="degraded_reason",
            field=models.TextField(blank=True),
        ),
        migrations.AddField(
            model_name="monitor",
            name="last_gap_started_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="monitor",
            name="last_gap_ended_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="monitor",
            name="last_health_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="monitor",
            name="disk_used_percent",
            field=models.FloatField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="monitor",
            name="disk_critical",
            field=models.BooleanField(default=False),
        ),
    ]
