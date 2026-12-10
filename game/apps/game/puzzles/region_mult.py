"""Region Two puzzles - the multiplicative cipher  E(x) = a*x mod 26  (keys here: 3, 5, 7, 9)."""
from __future__ import annotations

from apps.cryptolib import mod_inverse, multiplicative_decrypt, multiplicative_encrypt, normalize_answer

from .base import Puzzle, StageResult, parse_int, text_feedback
from .common import INVERTIBLE_LETTERS, LONGER, WORDS4, inv_note, mc_stage, not_atbash, not_caesar, not_rail, two_words

KEYS = (3, 5, 7, 9)
RULE = ("Letters are numbers: A=0, B=1 \u2026 Z=25. Multiply the number by the key and keep the remainder after dividing by 26. "
        "Note that A (0) always stays A.")


def dial_mul(examples):
    return {"type": "mul", "examples": examples,
            "hud": "Strike the key crystal (left = +1, right = \u22121) until BOTH examples show a green check. The crystal's number is the multiplier."}


class ProductPlate(Puzzle):
    id, region_id, title, mandatory, stage_count = "product_plate", "multiplicative", "The Product Plate", False, 2
    OPTIONS = [("caesar", "Caesar shift \u2014 every letter moves the same distance"),
               ("atbash", "Atbash mirror \u2014 A\u2194Z, B\u2194Y \u2026"),
               ("railfence", "Rail fence \u2014 letters are rearranged, not replaced"),
               ("multiplicative", "Multiplication \u2014 each letter's number is multiplied by a key")]
    WRONG = {"caesar": "A Caesar shift would move A somewhere else. Here A stays put and the gaps between letters grow.",
             "atbash": "Atbash always turns A into Z. Does A become Z here?",
             "railfence": "A rail fence only reorders letters; check whether the same letters appear in the ciphertext."}

    def generate(self, rng):
        for _ in range(400):
            a = rng.choice(KEYS); w1, w2 = two_words(rng, WORDS4 + LONGER)
            pairs = [(w, multiplicative_encrypt(w, a)) for w in (w1, w2)]
            if all(not_caesar(p, c) and not_atbash(p, c) and not_rail(p, c) for p, c in pairs):
                word = rng.choice([w for w in WORDS4 if w not in (w1, w2)])
                return {"a": a, "inv": mod_inverse(a), "pairs": pairs, "word": word, "cipher": multiplicative_encrypt(word, a)}
        raise RuntimeError("no unambiguous multiplicative example")

    def public_stage(self, p, i):
        if i == 0:
            return mc_stage(0, 2, "Name the cipher", "Two plaintext words and what the plate turned them into. Which cipher is it?",
                            [{"type": "pairs", "items": [{"plain": x, "cipher": y} for x, y in p["pairs"]]}, {"type": "text", "label": "Rule", "value": RULE}],
                            self.OPTIONS, ["Find the letter A in a word (if there is one). Where does it go?",
                                           "Write each letter as a number. Is every ciphertext number a multiple of one fixed number, wrapping at 26?"])
        a, inv = p["a"], p["inv"]
        return {"index": 1, "total": 2, "kind": "text", "title": "Undo the multiplier",
                "prompt": f"The plate multiplied by {a}. To read the message, multiply every letter by {inv} instead: strike each crystal once from the RIGHT.",
                "clue": [{"type": "cipher", "label": "Inscription", "value": p["cipher"]}, {"type": "text", "label": "Inverse", "value": inv_note(a, inv)}],
                "hints": [f"Example: B is 1. 1 \u00d7 {inv} = {inv} \u2192 {multiplicative_encrypt('B', inv)}.", "Each crystal needs exactly one strike from the right."],
                "input": {"placeholder": "Type the plain word", "maxlength": 12,
                          "strike": {"start": p["cipher"], "goal": None, "op": {"type": "mul", "a": a, "inv": inv},
                                     "hud": f"\u00d7{a} undone by \u00d7{inv}: strike each crystal ONCE from the RIGHT."}}}

    def check(self, p, i, ans):
        if i == 0:
            ans = str(ans)
            return StageResult(ans == "multiplicative", "Multiplication it is: every number was multiplied by the same key." if ans == "multiplicative"
                               else self.WRONG.get(ans, "Look at the pairs again."), invalid=ans not in {o[0] for o in self.OPTIONS})
        if normalize_answer(ans) == p["word"]:
            return StageResult(True, "The plate yields its word.")
        return StageResult(False, text_feedback(p["word"], str(ans)), invalid=not str(ans).strip())

    def reveal(self, p, i):
        return ("Multiplicative cipher: E(x) = a\u00b7x mod 26. A always maps to A, and only keys coprime to 26 are valid." if i == 0
                else f"Decryption multiplies by the modular inverse: D(y) = {p['inv']}\u00b7y mod 26.")


class FactorAltar(Puzzle):
    id, region_id, title, mandatory, stage_count = "factor_altar", "multiplicative", "The Factor Altar", False, 2

    def generate(self, rng):
        a = rng.choice(KEYS); x1, x2 = rng.sample(INVERTIBLE_LETTERS, 2)
        return {"a": a, "ex": [(x, multiplicative_encrypt(x, a)) for x in (x1, x2)], "word": rng.choice(WORDS4)}

    def public_stage(self, p, i):
        if i == 0:
            ex = [{"plain": x, "cipher": y} for x, y in p["ex"]]
            return {"index": 0, "total": 2, "kind": "number", "title": "Find the multiplier",
                    "prompt": "The altar shows two letters and what they became. Both were multiplied by the same key. Which key?",
                    "clue": [{"type": "pairs", "items": ex}, {"type": "text", "label": "Rule", "value": RULE}],
                    "hints": ["B is 1, so B's cipher letter tells you the key directly: its number IS the key.", "Check the second pair with the key you found."],
                    "input": {"placeholder": "Key", "min": 1, "max": 25, "dial": dial_mul(ex)}}
        a = p["a"]
        return {"index": 1, "total": 2, "kind": "text", "title": "Encrypt with it",
                "prompt": f"Use your key \u00d7{a}: multiply every letter of the message. Strike each crystal once from the LEFT.",
                "clue": [{"type": "text", "label": "Message to inscribe", "value": p["word"]}],
                "hints": ["A stays A. Letters are numbers: B=1, C=2 \u2026", f"Example: B \u2192 {multiplicative_encrypt('B', a)}."],
                "input": {"placeholder": "Type the encrypted word", "maxlength": 12,
                          "strike": {"start": p["word"], "goal": None, "op": {"type": "mul", "a": a, "inv": mod_inverse(a)},
                                     "hud": f"\u00d7{a}: strike each crystal ONCE from the LEFT."}}}

    def check(self, p, i, ans):
        if i == 0:
            n = parse_int(ans)
            if n is None or not 1 <= n <= 25:
                return StageResult(False, "Enter a whole number from 1 to 25.", invalid=True)
            if n == p["a"]:
                return StageResult(True, "The key fits both pairs.")
            x, y = p["ex"][0]
            return StageResult(False, f"With \u00d7{n}, {x} becomes {chr((ord(x) - 65) * n % 26 + 65)}, but the altar shows {y}.")
        want = multiplicative_encrypt(p["word"], p["a"])
        return StageResult(True, "The altar accepts your product.") if normalize_answer(ans) == want else StageResult(False, text_feedback(want, str(ans)), invalid=not str(ans).strip())

    def reveal(self, p, i):
        return (f"For B (=1): a\u00b71 = a, so the cipher letter's number is the key: a = {p['a']}." if i == 0
                else f"Encryption: E(x) = {p['a']}\u00b7x mod 26.")


class ZeroTrap(Puzzle):
    id, region_id, title, mandatory, stage_count = "zero_trap", "multiplicative", "The Zero Trap", False, 1
    lore = ("Multiplication has a trap: multiply by an even number or by 13 and two different letters land on the same cipher letter, "
            "and the message can never be read back. The keepers of the Engine only ever used keys that share no factor with 26.")
    OPTIONS = [("collide", "Different letters would become the SAME cipher letter, so decryption is ambiguous"),
               ("big", "13 is too big to fit in the alphabet"),
               ("prime", "13 is prime, and prime numbers are forbidden"),
               ("zero", "13 times any letter is always A")]

    def generate(self, rng):
        return {}

    def public_stage(self, p, i):
        return mc_stage(0, 1, "Why not 13?", "Multiplying by 13 breaks the cipher. Why?",
                        [{"type": "text", "label": "Try it", "value": "B (1) \u00d7 13 = 13 \u2192 N.   D (3) \u00d7 13 = 39 = 13 \u2192 N.   Both become N."}],
                        self.OPTIONS, ["Look at the example: two different letters give the same result."])

    def check(self, p, i, ans):
        return StageResult(str(ans) == "collide", "Yes: 13 shares a factor with 26, so letters collide." if str(ans) == "collide" else "Not quite. Look at what B and D become.",
                           invalid=str(ans) not in {o[0] for o in self.OPTIONS})

    def reveal(self, p, i):
        return "A key is valid only if gcd(a, 26) = 1; otherwise the map is not one-to-one."


class FurnaceGate(Puzzle):
    """Zone 2 gate: ONE short word. A plain-then-sealed example shows the rule (x3); the player decodes the sealed word."""
    id, region_id, title, mandatory, stage_count = "furnace_gate", "multiplicative", "The Furnace Gate", True, 1
    lore = "The smiths of the Furnace never wrote a word once. They wrote it three times over, and let the fire do the rest."
    EXAMPLE = ("BED", "DMJ")
    WORD = "FIRE"

    def generate(self, rng):
        return {}

    def public_stage(self, p, i):
        table = "A0 B1 C2 D3 E4 F5 G6 H7 I8 J9 K10 L11 M12 N13 O14 P15 Q16 R17 S18 T19 U20 V21 W22 X23 Y24 Z25"
        return {"index": 0, "total": 1, "kind": "text", "title": "The Furnace Gate",
                "prompt": "The gate was sealed with a secret rule. The smith left one example: a plain word, then the same word sealed. Find the rule, then read the sealed word.",
                "clue": [{"type": "pairs", "label": "Example", "items": [{"plain": self.EXAMPLE[0], "cipher": self.EXAMPLE[1]}]},
                         {"type": "cipher", "label": "Sealed word", "value": multiplicative_encrypt(self.WORD, 3)},
                         {"type": "text", "label": "Letter numbers", "value": table}],
                "hints": ["Look at B (number 1). It became D (number 3). The rule multiplies every letter number by that key.",
                          "The sealed word used the same key. To undo it, multiply by 9 instead, then subtract 26 until the number is 0 to 25.",
                          "Example: P is 15. 15 \u00d7 9 = 135. 135 \u2212 130 = 5, which is F."],
                "input": {"placeholder": "Type the plain word", "maxlength": 8}}

    def check(self, p, i, ans):
        if normalize_answer(ans) == self.WORD:
            return StageResult(True, "The gate glows and the bolts slide back.")
        return StageResult(False, text_feedback(self.WORD, str(ans)), invalid=not str(ans).strip())

    def reveal(self, p, i):
        return "The gate multiplied each letter number by 3 (mod 26). Undo it by multiplying by 9: 3 \u00d7 9 = 27, which is 1 more than 26."
