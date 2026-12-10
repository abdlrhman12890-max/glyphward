# Generated for the Zone 1 ring-gate redesign (server-owned ring state).
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("game", "0001_initial"),
    ]

    operations = [
        migrations.AddField(
            model_name="puzzleprogress",
            name="ring_state",
            field=models.JSONField(blank=True, default=dict),
        ),
        migrations.AddField(
            model_name="puzzleprogress",
            name="move_seq",
            field=models.PositiveIntegerField(default=0),
        ),
        migrations.AddField(
            model_name="puzzleprogress",
            name="jam_until",
            field=models.DateTimeField(blank=True, null=True),
        ),
    ]
