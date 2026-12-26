from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [("core", "0012_monitor_collect_degraded")]
    operations = [
        migrations.CreateModel(
            name="ServicePeriodArchive",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("period_started_at", models.DateTimeField(blank=True, null=True)),
                ("period_ended_at", models.DateTimeField()),
                ("reset_mode", models.CharField(blank=True, max_length=16)),
                ("reason", models.CharField(blank=True, max_length=32)),
                ("monthly_traffic_bytes", models.BigIntegerField(default=0)),
                ("extra_traffic_bytes", models.BigIntegerField(default=0)),
                ("used_bytes", models.BigIntegerField(default=0)),
                ("baseline_bytes", models.BigIntegerField(default=0)),
                ("last_cumulative_bytes", models.BigIntegerField(default=0)),
                ("has_gap", models.BooleanField(default=False)),
                ("gap_started_at", models.DateTimeField(blank=True, null=True)),
                ("gap_ended_at", models.DateTimeField(blank=True, null=True)),
                ("created_at", models.DateTimeField(auto_now_add=True, db_index=True)),
                ("service", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="period_archives", to="core.service")),
            ],
            options={"ordering": ["-period_ended_at", "-id"]},
        ),
    ]
