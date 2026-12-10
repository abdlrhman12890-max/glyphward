from django.test import SimpleTestCase

from apps.cryptolib import (InvalidKeyError, caesar_decrypt, caesar_encrypt, find_shift,
                            normalize_answer, validate_shift)
from apps.cryptolib.distractors import atbash, fits_multiplicative


class CaesarTests(SimpleTestCase):
    def test_spec_example_shift_3(self):
        self.assertEqual(caesar_encrypt("ABX", 3), "DEA")

    def test_wraparound(self):
        self.assertEqual(caesar_encrypt("XYZ", 3), "ABC")
        self.assertEqual(caesar_decrypt("ABC", 3), "XYZ")

    def test_case_and_non_letters_preserved(self):
        self.assertEqual(caesar_encrypt("Hello, World 42!", 1), "Ifmmp, Xpsme 42!")

    def test_round_trip_all_shifts(self):
        text = "The Quick Brown Fox, jumps over 13 lazy dogs."
        for k in range(1, 26):
            self.assertEqual(caesar_decrypt(caesar_encrypt(text, k), k), text)

    def test_rot13_known_value(self):
        self.assertEqual(caesar_encrypt("HELLO", 13), "URYYB")

    def test_non_ascii_passes_through(self):
        self.assertEqual(caesar_encrypt("caf\u00e9", 1), "dbg\u00e9")

    def test_validate_shift_rejects_bad_keys(self):
        for bad in (0, 26, -1, 100, 3.5, "3", None, True):
            with self.assertRaises(InvalidKeyError):
                validate_shift(bad)
        self.assertEqual(validate_shift(25), 25)

    def test_encrypt_rejects_non_int(self):
        with self.assertRaises(InvalidKeyError):
            caesar_encrypt("A", "3")

    def test_find_shift(self):
        self.assertEqual(find_shift("LANTERN", caesar_encrypt("LANTERN", 9)), 9)
        self.assertIsNone(find_shift("ABC", "ABD"))
        self.assertIsNone(find_shift("ABC", "AB"))
        self.assertIsNone(find_shift("A B", "DxE"))

    def test_normalize_answer_forgives_only_harmless_differences(self):
        self.assertEqual(normalize_answer("  open   the gate "), "OPEN THE GATE")
        self.assertNotEqual(normalize_answer("open the gat"), "OPEN THE GATE")
        self.assertNotEqual(normalize_answer("open the gate!"), "OPEN THE GATE")

    def test_distractor_helpers(self):
        self.assertEqual(atbash("ABC"), "ZYX")
        self.assertTrue(fits_multiplicative("BCD", "BCD"))   # a = 1
        self.assertFalse(fits_multiplicative("LANTERN", caesar_encrypt("LANTERN", 5)))
