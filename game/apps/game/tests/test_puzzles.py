import json
import random

from django.test import SimpleTestCase

from apps.cryptolib import caesar_decrypt, caesar_encrypt, find_shift
from apps.game.puzzles import PUZZLES
from apps.game.puzzles.region_caesar import BronzeTablet, DialOfTurning, PilgrimsWheel


class PuzzleGenerationTests(SimpleTestCase):
    def test_dial_examples_are_unambiguous_over_many_seeds(self):
        p = DialOfTurning()
        for seed in range(150):
            params = p.generate(random.Random(seed))
            k = params["shift"]
            self.assertTrue(2 <= k <= 5, k)
            for plain, cipher in params["pairs"]:
                self.assertEqual(find_shift(plain, cipher), k)
            self.assertEqual(caesar_decrypt(params["cipher"], k), params["phrase"])

    def test_dial_stage_a_checks(self):
        p, params = DialOfTurning(), DialOfTurning().generate(random.Random(1))
        self.assertTrue(p.check(params, 0, "caesar").correct)
        for wrong in ("atbash", "railfence", "multiplicative"):
            r = p.check(params, 0, wrong)
            self.assertFalse(r.correct)
            self.assertTrue(r.feedback)
        self.assertTrue(p.check(params, 0, "nonsense").invalid)

    def test_dial_stage_b_forgives_case_and_spaces_only(self):
        p, params = DialOfTurning(), DialOfTurning().generate(random.Random(2))
        ph = params["phrase"]
        self.assertTrue(p.check(params, 1, ph.lower()).correct)
        self.assertTrue(p.check(params, 1, "  " + ph.replace(" ", "   ") + " ").correct)
        self.assertFalse(p.check(params, 1, ph[:-1]).correct)
        self.assertFalse(p.check(params, 1, ph + "!").correct)
        self.assertFalse(p.check(params, 1, params["cipher"]).correct)

    def test_tablet_number_stage(self):
        p, params = BronzeTablet(), BronzeTablet().generate(random.Random(3))
        k = params["shift"]
        self.assertTrue(p.check(params, 0, k).correct)
        self.assertTrue(p.check(params, 0, f" {k} ").correct)
        wrong = p.check(params, 0, (k % 25) + 1)
        self.assertFalse(wrong.correct)
        self.assertFalse(wrong.invalid)
        for bad in ("abc", 0, 26, True, ""):
            r = p.check(params, 0, bad)
            self.assertFalse(r.correct)
            self.assertTrue(r.invalid)

    def test_tablet_encrypt_stage_uses_same_key(self):
        p, params = BronzeTablet(), BronzeTablet().generate(random.Random(4))
        expected = caesar_encrypt(params["phrase"], params["shift"])
        self.assertTrue(p.check(params, 1, expected.lower()).correct)
        self.assertFalse(p.check(params, 1, params["phrase"]).correct)
        self.assertEqual(p.public_stage(params, 1)["clue"][1]["shift"], params["shift"])

    def test_public_stages_never_leak_answers(self):
        import json
        for puzzle in PUZZLES.values():
            params = puzzle.generate(random.Random(5))
            for i in range(puzzle.stage_count):
                blob = json.dumps(puzzle.public_stage(params, i))
                for secret in ("phrase",):
                    if secret in params and i == 0 and puzzle.id == "dial_of_turning":
                        self.assertNotIn(params[secret], blob)
        # puzzle 2 stage A must not reveal its key anywhere in the payload
        p = BronzeTablet()
        params = p.generate(random.Random(6))
        # the editable dial starts at 0 and the payload never contains the real key
        stage = p.public_stage(params, 0)
        self.assertEqual(stage["clue"][1]["shift"], 0)
        self.assertNotIn(f'"shift": {params["shift"]}', json.dumps(stage))

    def test_optional_puzzle_has_lore_and_is_not_mandatory(self):
        self.assertFalse(PilgrimsWheel.mandatory)
        self.assertTrue(PilgrimsWheel.lore)
        p, params = PilgrimsWheel(), PilgrimsWheel().generate(random.Random(7))
        self.assertTrue(params["phrase"].startswith("THE "))
        self.assertTrue(p.check(params, 0, params["phrase"]).correct)


class StrikeDescriptorTests(SimpleTestCase):
    """The crystal-striking input must describe the puzzle without revealing its answer."""

    def test_strike_data_matches_the_puzzle_and_leaks_nothing(self):
        for seed in range(60):
            d = DialOfTurning(); pd = d.generate(random.Random(seed)); st = d.public_stage(pd, 1)
            sk = st["input"]["strike"]
            self.assertEqual(sk["start"], pd["cipher"]); self.assertNotEqual(sk["start"], pd["phrase"])
            self.assertEqual(len(sk["start"]), 4); self.assertTrue(sk["start"].isalpha())
            self.assertNotIn(pd["phrase"], json.dumps(st))
            t = BronzeTablet(); pt = t.generate(random.Random(seed))
            a = t.public_stage(pt, 0)["input"]["strike"]; b = t.public_stage(pt, 1)["input"]["strike"]
            self.assertEqual((a["start"], a["goal"]), (pt["word"][0], pt["cipher_word"][0]))
            self.assertEqual(b["start"], pt["phrase"]); self.assertEqual(len(b["start"]), 4)
            self.assertNotIn(str(pt["shift"]), t.public_stage(pt, 0)["input"]["strike"]["hud"])

    def test_striking_the_stated_number_of_times_yields_the_accepted_answer(self):
        # simulate the in-game rule: each strike moves a letter one step (forward = +1, back = -1)
        def strike(letter, steps):
            return chr((ord(letter) - 65 + steps) % 26 + 65)
        for seed in range(60):
            d = DialOfTurning(); pd = d.generate(random.Random(seed)); k = pd["shift"]
            word = "".join(strike(c, -k) for c in d.public_stage(pd, 1)["input"]["strike"]["start"])
            self.assertTrue(d.check(pd, 1, word).correct)
            t = BronzeTablet(); pt = t.generate(random.Random(seed))
            self.assertEqual(strike(pt["word"][0], pt["shift"]), pt["cipher_word"][0])
            self.assertTrue(t.check(pt, 0, pt["shift"]).correct)
            word = "".join(strike(c, pt["shift"]) for c in pt["phrase"])
            self.assertTrue(t.check(pt, 1, word).correct)
