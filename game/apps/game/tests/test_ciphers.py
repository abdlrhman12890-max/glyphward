from django.test import SimpleTestCase

from apps.cryptolib import (InvalidKeyError, VALID_MULTIPLIERS, affine_decrypt, affine_encrypt, build_square, digraphs,
                            find_affine_keys, find_multiplier, mod_inverse, multiplicative_decrypt, multiplicative_encrypt,
                            pair_rule, playfair_decrypt, playfair_encrypt, validate_affine_key, validate_multiplier)
from apps.cryptolib.alphabet import CipherError


class MultiplicativeTests(SimpleTestCase):
    def test_valid_multipliers_are_exactly_those_coprime_to_26(self):
        self.assertEqual(VALID_MULTIPLIERS, (1, 3, 5, 7, 9, 11, 15, 17, 19, 21, 23, 25))

    def test_invalid_multipliers_rejected_with_explanation(self):
        for bad in (0, 2, 4, 13, 26, 52, 3.0, "3", None, True):
            with self.assertRaises(InvalidKeyError):
                validate_multiplier(bad)
        with self.assertRaisesRegex(InvalidKeyError, "share"):
            validate_multiplier(13)

    def test_known_values(self):
        self.assertEqual(multiplicative_encrypt("ABC", 3), "ADG")          # 0,1,2 -> 0,3,6
        self.assertEqual(multiplicative_encrypt("Z", 3), "X")              # 25*3=75 mod 26 = 23 -> X
        self.assertEqual({a: mod_inverse(a) for a in (3, 5, 7, 9)}, {3: 9, 5: 21, 7: 15, 9: 3})

    def test_a_maps_to_a_and_roundtrip_for_every_valid_key(self):
        text = "Hello, World! The Quick Brown Fox"
        for a in VALID_MULTIPLIERS:
            enc = multiplicative_encrypt(text, a)
            self.assertEqual(multiplicative_decrypt(enc, a), text)
            self.assertEqual(multiplicative_encrypt("A", a), "A")
        self.assertEqual(len({multiplicative_encrypt(chr(65 + i), 7) for i in range(26)}), 26, "a bijection")

    def test_find_multiplier_is_unique_for_invertible_letters_only(self):
        self.assertEqual(find_multiplier("BD", multiplicative_encrypt("BD", 7)), 7)
        self.assertIsNone(find_multiplier("A", "A"), "A->A fits every key, so it determines nothing")


class AffineTests(SimpleTestCase):
    def test_known_value_and_roundtrip(self):
        self.assertEqual(affine_encrypt("HELLO", 5, 8), "RCLLA")           # classic textbook example
        for a in VALID_MULTIPLIERS:
            for b in range(26):
                self.assertEqual(affine_decrypt(affine_encrypt("Attack at dawn!", a, b), a, b), "Attack at dawn!")

    def test_degenerate_cases_match_the_simpler_ciphers(self):
        self.assertEqual(affine_encrypt("HELLO", 1, 3), "KHOOR")           # a=1 is Caesar
        self.assertEqual(affine_encrypt("HELLO", 7, 0), multiplicative_encrypt("HELLO", 7))

    def test_invalid_keys(self):
        for a, b in ((2, 1), (13, 1), (5, -1), (5, 26), (5, 1.5), (True, 1)):
            with self.assertRaises(InvalidKeyError):
                validate_affine_key(a, b)

    def test_two_pairs_with_invertible_difference_give_one_key(self):
        pairs = [("B", affine_encrypt("B", 7, 4)), ("E", affine_encrypt("E", 7, 4))]     # 4-1=3 is invertible
        self.assertEqual(find_affine_keys(pairs), [(7, 4)])


class PlayfairTests(SimpleTestCase):
    def test_key_square(self):
        sq = build_square("PLAYFAIR EXAMPLE")
        self.assertEqual(["".join(r) for r in sq], ["PLAYF", "IREXM", "BCDGH", "KNOQS", "TUVWZ"])
        self.assertEqual(["".join(r) for r in build_square("monarchy")][0], "MONAR")
        self.assertEqual(len({c for r in sq for c in r}), 25)

    def test_classic_textbook_vector(self):
        # Wikipedia: key "PLAYFAIR EXAMPLE", "Hide the gold in the tree stump"
        self.assertEqual([a + b for a, b in digraphs("Hide the gold in the tree stump")],
                         "HI DE TH EG OL DI NT HE TR EX ES TU MP".split())
        enc = playfair_encrypt("Hide the gold in the tree stump", "PLAYFAIR EXAMPLE")
        self.assertEqual(enc, "BMODZBXDNABEKUDMUIXMMOUVIF")
        self.assertEqual(playfair_decrypt(enc, "PLAYFAIR EXAMPLE"), "HIDETHEGOLDINTHETREXESTUMP")

    def test_each_rule(self):
        sq = build_square("PLAYFAIR EXAMPLE")
        self.assertEqual(pair_rule(sq, "P", "F"), "row"); self.assertEqual(pair_rule(sq, "L", "R"), "column")
        self.assertEqual(pair_rule(sq, "H", "I"), "rectangle")
        self.assertEqual(playfair_encrypt("PF", "PLAYFAIR EXAMPLE"), "LP")      # row, wraps right: F->P
        self.assertEqual(playfair_encrypt("LR", "PLAYFAIR EXAMPLE"), "RC")      # column: down
        self.assertEqual(playfair_encrypt("HI", "PLAYFAIR EXAMPLE"), "BM")      # rectangle

    def test_j_is_merged_and_padding_rules(self):
        self.assertEqual(playfair_encrypt("JAM", "KEY"), playfair_encrypt("IAM", "KEY"))
        self.assertEqual([a + b for a, b in digraphs("BALLOON")], ["BA", "LX", "LO", "ON"])
        self.assertEqual([a + b for a, b in digraphs("ABC")], ["AB", "CX"]); self.assertEqual([a + b for a, b in digraphs("ABX")], ["AB", "XZ"])
        with self.assertRaises(CipherError):
            playfair_decrypt("ABC", "KEY")

    def test_roundtrip_many_keys(self):
        for key in ("MONARCHY", "KEYWORD", "GLYPH", "SQUARE", "ORRERY"):
            for msg in ("HELP", "GATE", "TURN", "SEAL", "ROAD"):
                enc = playfair_encrypt(msg, key); self.assertEqual(playfair_decrypt(enc, key), msg)
