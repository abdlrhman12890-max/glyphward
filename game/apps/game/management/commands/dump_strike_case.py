import json
import random

from django.core.management.base import BaseCommand

from apps.game.puzzles import get_puzzle
from apps.game.tests.helpers import correct_answers


class Command(BaseCommand):
    help = "Print a generated puzzle (public stages + the correct answers) as JSON, for the Node cross-check tests."

    def add_arguments(self, parser):
        parser.add_argument("puzzle_id")
        parser.add_argument("seed", type=int)

    def handle(self, *args, **o):
        p = get_puzzle(o["puzzle_id"]); params = p.generate(random.Random(o["seed"]))
        self.stdout.write(json.dumps({"stages": [p.public_stage(params, i) for i in range(p.stage_count)], "answers": correct_answers(p.id, params)}))
