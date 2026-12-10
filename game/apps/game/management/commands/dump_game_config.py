import json

from django.core.management.base import BaseCommand

from apps.game import config
from apps.game.puzzles import PUZZLES


class Command(BaseCommand):
    help = "Print the game config JSON (used by the Node tests)."

    def handle(self, *args, **opts):
        self.stdout.write(json.dumps({
            "player": config.PLAYER, "bosses": config.BOSSES, "regions": config.REGIONS,
            "checkpoints": config.CHECKPOINTS, "final_region": config.FINAL_REGION, "controls": config.CONTROLS,
            "puzzles": [p.meta() for p in PUZZLES.values()],
        }))
