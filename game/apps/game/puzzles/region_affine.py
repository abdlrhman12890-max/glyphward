"""Region Three puzzles - the affine cipher  E(x) = a*x + b mod 26  (keys here: a in 3,5,7;  b in 2..9)."""
from __future__ import annotations

from apps.cryptolib import affine_decrypt, affine_encrypt, mod_inverse, normalize_answer

from .base import Puzzle, StageResult, text_feedback
from .common import LONGER, WORDS4, mc_stage, not_atbash, not_caesar, not_mult, not_rail, two_words
from apps.cryptolib.distractors import fits_multiplicative

A_KEYS = (3, 5, 7)
RULE = ("Two steps, always in this order: first MULTIPLY the letter's number by a, then ADD b, and keep the remainder after dividing by 26 "
        "(A=0 \u2026 Z=25).")


def eval_step_text(a, b):
    inv = mod_inverse(a)
    return f"Undo it in REVERSE order: first subtract {b}, then multiply by {inv}.   ({a} \u00d7 {inv} = {a * inv} = 1 mod 26)"


class TwinGears(Puzzle):
    id, region_id, title, mandatory, stage_count = "twin_gears", "affine", "The Twin Gears", True, 2
    OPTIONS = [("caesar", "Caesar shift \u2014 every letter moves the same distance"),
               ("multiplicative", "Multiplication only \u2014 A always stays A"),
               ("atbash", "Atbash mirror \u2014 A\u2194Z, B\u2194Y \u2026"),
               ("affine", "Affine \u2014 multiply AND add")]
    WRONG = {"caesar": "A pure shift keeps equal gaps between letters. Compare the gaps in the two words.",
             "multiplicative": "A pure multiplication always sends A to A. Is that true in these pairs? (Check any letter A, or the first letter.)",
             "atbash": "Atbash turns A into Z, B into Y \u2026 always the mirror. That is not what happens here."}

    def generate(self, rng):
        for _ in range(600):
            a, b = rng.choice(A_KEYS), rng.randint(2, 9); w1, w2 = two_words(rng, WORDS4 + LONGER)
            pairs = [(w, affine_encrypt(w, a, b)) for w in (w1, w2)]
            if all(not_caesar(p, c) and not_atbash(p, c) and not_rail(p, c) and not_mult(p, c) for p, c in pairs):
                word = rng.choice([w for w in WORDS4 if w not in (w1, w2)])
                return {"a": a, "b": b, "inv": mod_inverse(a), "pairs": pairs, "word": word, "cipher": affine_encrypt(word, a, b)}
        raise RuntimeError("no unambiguous affine example")

    def public_stage(self, p, i):
        if i == 0:
            return mc_stage(0, 2, "Name the cipher", "Two gears, two examples. Which cipher turned each word into its twin?",
                            [{"type": "pairs", "items": [{"plain": x, "cipher": y} for x, y in p["pairs"]]}, {"type": "text", "label": "Rule", "value": RULE}],
                            self.OPTIONS, ["Does the first letter keep its place, or move by a fixed amount, or neither?",
                                           "If it is neither a pure shift nor a pure multiplication, both gears must be turning."])
        a, b, inv = p["a"], p["b"], p["inv"]
        return {"index": 1, "total": 2, "kind": "text", "title": "Run the gears backward",
                "prompt": f"The key is a={a}, b={b}. Undo each letter: subtract {b}, then multiply by {inv}. Strike each crystal once from the RIGHT (that does both steps).",
                "clue": [{"type": "cipher", "label": "Inscription", "value": p["cipher"]}, {"type": "text", "label": "Undo", "value": eval_step_text(a, b)}],
                "hints": [f"Example: B (1) \u2192 1 \u2212 {b} = {1 - b} \u2192 \u00d7{inv} \u2192 {affine_decrypt('B', a, b)}.", "One strike from the right per crystal."],
                "input": {"placeholder": "Type the plain word", "maxlength": 12,
                          "strike": {"start": p["cipher"], "goal": None, "op": {"type": "affine", "a": a, "b": b, "inv": inv},
                                     "hud": f"E(x) = {a}x + {b}: strike each crystal ONCE from the RIGHT to undo it."}}}

    def check(self, p, i, ans):
        if i == 0:
            ans = str(ans)
            return StageResult(ans == "affine", "Two gears: multiply, then add." if ans == "affine" else self.WRONG.get(ans, "Look at the pairs again."),
                               invalid=ans not in {o[0] for o in self.OPTIONS})
        return StageResult(True, "The gears release the word.") if normalize_answer(ans) == p["word"] else StageResult(False, text_feedback(p["word"], str(ans)), invalid=not str(ans).strip())

    def reveal(self, p, i):
        return ("Affine cipher: E(x) = a\u00b7x + b mod 26, a combination of the multiplicative and Caesar ciphers." if i == 0
                else f"Decryption: D(y) = {p['inv']}\u00b7(y \u2212 {p['b']}) mod 26.")


class KeyForge(Puzzle):
    id, region_id, title, mandatory, stage_count = "key_forge", "affine", "The Key Forge", True, 2

    def generate(self, rng):
        a, b = rng.choice(A_KEYS), rng.randint(2, 9)
        for _ in range(200):
            x1, x2 = rng.sample("ABCDEFGHIJKLMNOPQRSTUVWXYZ", 2)
            if (ord(x1) - ord(x2)) % 2 == 1 and (ord(x1) - ord(x2)) % 13 != 0:      # difference invertible mod 26 -> unique key
                break
        return {"a": a, "b": b, "ex": [(x, affine_encrypt(x, a, b)) for x in (x1, x2)], "word": rng.choice(WORDS4)}

    def public_stage(self, p, i):
        if i == 0:
            ex = [{"plain": x, "cipher": y} for x, y in p["ex"]]
            return {"index": 0, "total": 2, "kind": "text", "title": "Find both keys",
                    "prompt": "The forge shows two letters and their results. Find the multiplier a and the shift b that make BOTH work.",
                    "clue": [{"type": "pairs", "items": ex}, {"type": "text", "label": "Rule", "value": RULE}],
                    "hints": ["Try the multiplier first: a is 3, 5 or 7. Then see what is left over for b.", "Both examples must show a green check at the same time."],
                    "input": {"placeholder": "a,b  (for example 5,8)", "maxlength": 8,
                              "dial": {"type": "affine", "examples": ex, "hud": "Strike the crystals (left = +1, right = \u22121): a is the first, b the second. Both examples must turn green."}}}
        a, b = p["a"], p["b"]
        return {"index": 1, "total": 2, "kind": "text", "title": "Forge a message",
                "prompt": f"Your key: a={a}, b={b}. Encrypt the word: strike each crystal once from the LEFT (that multiplies, then adds).",
                "clue": [{"type": "text", "label": "Message to inscribe", "value": p["word"]}],
                "hints": [f"Example: B (1) \u2192 {a}\u00b71 + {b} = {a + b} \u2192 {affine_encrypt('B', a, b)}."],
                "input": {"placeholder": "Type the encrypted word", "maxlength": 12,
                          "strike": {"start": p["word"], "goal": None, "op": {"type": "affine", "a": a, "b": b, "inv": mod_inverse(a)},
                                     "hud": f"E(x) = {a}x + {b}: strike each crystal ONCE from the LEFT."}}}

    def check(self, p, i, ans):
        if i == 0:
            parts = [t for t in str(ans).replace(" ", "").split(",")]
            if len(parts) != 2 or not all(t.lstrip("-").isdigit() for t in parts):
                return StageResult(False, "Answer as two numbers: a,b  (for example 5,8).", invalid=True)
            a, b = int(parts[0]), int(parts[1])
            if (a, b) == (p["a"], p["b"]):
                return StageResult(True, "Both examples fit: the forge accepts the key.")
            x, y = p["ex"][0]
            got = chr(((ord(x) - 65) * a + b) % 26 + 65)
            return StageResult(False, f"With a={a}, b={b}: {x} becomes {got}, but the forge shows {y}." if got != y else
                               "The first example fits, but the second does not. Check both.")
        want = affine_encrypt(p["word"], p["a"], p["b"])
        return StageResult(True, "The forge hammers out your message.") if normalize_answer(ans) == want else StageResult(False, text_feedback(want, str(ans)), invalid=not str(ans).strip())

    def reveal(self, p, i):
        return ("Two equations, two unknowns: subtract the pairs to find a, then b follows." if i == 0 else f"E(x) = {p['a']}\u00b7x + {p['b']} mod 26.")


class OrderMatters(Puzzle):
    id, region_id, title, mandatory, stage_count = "order_matters", "affine", "Order Matters", False, 1
    lore = ("In the Twin Engine the two gears are never swapped: the multiplier turns first, the shifter second. "
            "To run the engine backward you must reverse the order, undoing the last gear first.")
    OPTIONS = [("rev", "Subtract 8 first, then multiply by 21"), ("same", "Multiply by 21 first, then subtract 8"), ("only", "Just multiply by 5 again"), ("add", "Add 8, then multiply by 5")]

    def generate(self, rng):
        return {}

    def public_stage(self, p, i):
        return mc_stage(0, 1, "Reverse the engine", "A message was encrypted with y = 5x + 8 (mod 26). To decrypt, what do you do?",
                        [{"type": "text", "label": "Remember", "value": "5 \u00d7 21 = 105 = 1 (mod 26), so \u00d721 undoes \u00d75."}], self.OPTIONS,
                        ["The last thing the encryption did must be the first thing you undo."])

    def check(self, p, i, ans):
        return StageResult(str(ans) == "rev", "Yes: undo the last gear first." if str(ans) == "rev" else "Think of putting on socks then shoes: you undo the shoes first.",
                           invalid=str(ans) not in {o[0] for o in self.OPTIONS})

    def reveal(self, p, i):
        return "D(y) = a\u207b\u00b9 \u00b7 (y \u2212 b) mod 26."
