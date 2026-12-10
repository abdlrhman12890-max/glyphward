import json
import random

from django.test import SimpleTestCase

from apps.cryptolib import find_affine_keys, find_multiplier, find_shift, multiplicative_encrypt
from apps.game.puzzles import PUZZLES, puzzles_for_region
from .helpers import correct_answers

NEW = [p for p in PUZZLES.values() if p.region_id != "caesar"]


class RegionPuzzleTests(SimpleTestCase):
    def test_every_puzzle_accepts_its_correct_answers_in_order(self):
        for p in PUZZLES.values():
            if getattr(p, "is_ring", False):
                continue   # ring gates are turned, not typed; covered by test_rings.py
            for seed in range(80):
                prm = p.generate(random.Random(seed)); ans = correct_answers(p.id, prm)
                self.assertEqual(len(ans), p.stage_count, p.id)
                for i, a in enumerate(ans):
                    r = p.check(prm, i, a); self.assertTrue(r.correct, f"{p.id} seed {seed} stage {i}: {r.feedback}")

    def test_every_puzzle_rejects_obviously_wrong_answers_without_crashing(self):
        for p in NEW:
            prm = p.generate(random.Random(3))
            for i in range(p.stage_count):
                good = correct_answers(p.id, prm)[i]
                for bad in ("", "   ", "zzzz", "99", "0,0", "A", None, 7, "x" * 200):
                    r = p.check(prm, i, bad)
                    self.assertFalse(r.correct and str(bad) != str(good), f"{p.id} stage {i} accepted {bad!r}")

    def test_each_region_has_the_designed_puzzle_mix(self):
        for rid in ("multiplicative", "affine", "playfair"):
            ps = puzzles_for_region(rid)
            m, o = (1, 3) if rid == "multiplicative" else (2, 1)     # Zone 2: one-word gate is the only seal
            self.assertEqual(sum(1 for p in ps if p.mandatory), m, rid); self.assertEqual(sum(1 for p in ps if not p.mandatory), o, rid)
            self.assertTrue(any(p.lore for p in ps if not p.mandatory))
        # caesar after the ring-gate redesign: the Grand Gate is the only seal; five ring gates + three legacy puzzles are optional
        ps = puzzles_for_region("caesar")
        self.assertEqual({p.id for p in ps if p.mandatory}, {"grand_gate"})
        self.assertEqual(sum(1 for p in ps if not p.mandatory), 8)

    def test_multiplicative_key_stage_is_unique_and_examples_unambiguous(self):
        for seed in range(150):
            p = PUZZLES["factor_altar"]; prm = p.generate(random.Random(seed)); plain = "".join(x for x, _ in prm["ex"]); cipher = "".join(y for _, y in prm["ex"])
            self.assertEqual(find_multiplier(plain, cipher), prm["a"]); self.assertIn(prm["a"], (3, 5, 7, 9))
            q = PUZZLES["product_plate"]; qp = q.generate(random.Random(seed))
            for x, y in qp["pairs"]:
                self.assertIsNone(find_shift(x, y)); self.assertEqual(find_multiplier(x, y), qp["a"])

    def test_affine_key_stage_has_exactly_one_solution(self):
        for seed in range(150):
            prm = PUZZLES["key_forge"].generate(random.Random(seed))
            self.assertEqual(find_affine_keys(prm["ex"]), [(prm["a"], prm["b"])], seed)
            self.assertIn(prm["a"], (3, 5, 7)); self.assertTrue(2 <= prm["b"] <= 9)

    def test_playfair_examples(self):
        for seed in range(80):
            prm = PUZZLES["grid_oracle"].generate(random.Random(seed))
            m = {}; self.assertFalse(all(m.setdefault(a, b) == b for a, b in zip(prm["plain"], prm["cipher"])), "needs a repeated letter with two outputs")
            self.assertEqual(len(prm["answer"]), 4); self.assertNotIn("J", prm["answer"])

    def test_public_stages_do_not_leak_answers(self):
        for p in NEW:
            prm = p.generate(random.Random(11)); ans = correct_answers(p.id, prm)
            for i in range(p.stage_count):
                blob = json.dumps(p.public_stage(prm, i)); a = ans[i]
                if isinstance(a, str) and len(a) >= 4 and a.isalpha() and a.upper() == a:
                    self.assertNotIn(f'"{a}"', blob, f"{p.id} stage {i} leaks {a}")
                if p.id == "factor_altar" and i == 0:
                    self.assertNotIn(f'"a": {prm["a"]}', blob)

    def test_strike_ops_in_the_descriptors_round_trip(self):
        # apply the op the client will apply and check the server accepts the result
        for seed in range(60):
            p = PUZZLES["product_plate"]; prm = p.generate(random.Random(seed)); op = p.public_stage(prm, 1)["input"]["strike"]["op"]
            out = "".join(chr((ord(c) - 65) * op["inv"] % 26 + 65) for c in prm["cipher"])
            self.assertTrue(p.check(prm, 1, out).correct)
            p = PUZZLES["twin_gears"]; prm = p.generate(random.Random(seed)); op = p.public_stage(prm, 1)["input"]["strike"]["op"]
            out = "".join(chr(op["inv"] * ((ord(c) - 65) - op["b"]) % 26 + 65) for c in prm["cipher"])
            self.assertTrue(p.check(prm, 1, out).correct)
            p = PUZZLES["key_forge"]; prm = p.generate(random.Random(seed)); op = p.public_stage(prm, 1)["input"]["strike"]["op"]
            out = "".join(chr((op["a"] * (ord(c) - 65) + op["b"]) % 26 + 65) for c in prm["word"])
            self.assertTrue(p.check(prm, 1, out).correct)


class ZoneDifficultyTests(SimpleTestCase):
    def test_zone2_boss_is_at_least_7x_zone1_by_effective_difficulty(self):
        from apps.game import config
        def D(b):
            tempo = 1 / (sum(b["idle_time"]) / 2 + sum(b["recover_time"]) / 2)
            return b["max_hp"] * tempo * b["max_hit_damage"] * len(b["attacks"])
        self.assertGreaterEqual(D(config.BOSSES["multiplicative"]) / D(config.BOSSES["caesar"]), 7)
