"""Region Four puzzles - the Playfair cipher on a 5x5 key square (I and J share a cell)."""
from __future__ import annotations

from apps.cryptolib import build_square, digraphs, pair_rule, playfair_decrypt, playfair_encrypt
from apps.cryptolib.playfair import clean

from .base import Puzzle, StageResult, text_feedback
from .common import mc_stage

KEYWORDS = ["MONARCHY", "GLYPHS", "SQUARE", "ORRERY", "WARDEN", "BRONZE", "TABLET", "LANTERN", "CIPHER", "MATRIX"]
LETTERS = "ABCDEFGHIKLMNOPQRSTUVWXYZ"
RULES = ("Same ROW: take the letter to the right (wrap around).  Same COLUMN: take the letter below (wrap around).  "
         "Otherwise (a rectangle): take the letter in YOUR row at the OTHER letter's column.  I and J share one cell.")
UNDO = "To DECRYPT use left instead of right, and above instead of below. The rectangle rule is the same."


def sq_block(square, note=""):
    return {"type": "square", "square": square, "note": note}


def pick_pairs(rng, sq, count=2, want=("rectangle", "other")):
    """Random digraphs with distinct letters, mixing the rectangle rule with a row/column rule."""
    for _ in range(500):
        pairs = []
        while len(pairs) < count:
            a, b = rng.sample(LETTERS, 2); pairs.append((a, b))
        rules = [pair_rule(sq, a, b) for a, b in pairs]
        if "rectangle" in rules and any(r != "rectangle" for r in rules):
            return pairs
    return pairs


def grid_input(sq, n, ph):
    return {"placeholder": ph, "maxlength": 8, "grid": {"square": sq, "count": n}}


class GridOracle(Puzzle):
    id, region_id, title, mandatory, stage_count = "grid_oracle", "playfair", "The Grid Oracle", True, 2
    OPTIONS = [("caesar", "Caesar shift \u2014 one fixed shift for every letter"),
               ("affine", "Affine \u2014 one multiply-and-add rule for every letter"),
               ("playfair", "Playfair \u2014 letters are encrypted in PAIRS using a square"),
               ("railfence", "Rail fence \u2014 letters are rearranged")]
    WRONG = {"caesar": "In a Caesar cipher the same letter always becomes the same letter. Find a letter that appears twice below \u2014 does it?",
             "affine": "An affine cipher also turns a given letter into the same letter every time. Look for a repeated letter.",
             "railfence": "A rail fence only reorders letters. Here new letters appear."}

    def generate(self, rng):
        key = rng.choice(KEYWORDS); sq = build_square(key)
        for _ in range(2000):
            letters = rng.sample(LETTERS, 5); letters.append(letters[0] if rng.random() < .5 else letters[2])
            plain = "".join(letters)
            dg = digraphs(plain)
            if len(dg) != 3 or "".join(a + b for a, b in dg) != plain:
                continue
            enc = playfair_encrypt(plain, key); mapping = {}
            consistent = all(mapping.setdefault(p, c) == c for p, c in zip(plain, enc))
            if not consistent and len(set(enc)) > 2:
                break
        pairs = pick_pairs(rng, sq)
        return {"key": key, "sq": sq, "plain": plain, "cipher": enc, "pairs": pairs, "answer": "".join(playfair_encrypt(a + b, key) for a, b in pairs)}

    def public_stage(self, p, i):
        if i == 0:
            dg = " ".join(a + b for a, b in digraphs(p["plain"])); enc = " ".join(p["cipher"][k:k + 2] for k in range(0, len(p["cipher"]), 2))
            return mc_stage(0, 2, "Name the cipher", "The oracle encrypted this message. Notice the repeated letter. Which cipher is it?",
                            [{"type": "pairs", "items": [{"plain": dg, "cipher": enc}]}, sq_block(p["sq"], "the key square"), {"type": "text", "label": "Rules", "value": RULES}],
                            self.OPTIONS, ["The same plaintext letter turns into DIFFERENT cipher letters. That cannot happen with a one-letter-at-a-time cipher.",
                                           "Which cipher works on pairs of letters?"])
        pr = "  ".join(a + b for a, b in p["pairs"])
        return {"index": 1, "total": 2, "kind": "text", "title": "Encrypt two pairs",
                "prompt": f"Encrypt each pair with the key square. Click the 4 cipher letters in order: first pair first. Pairs: {pr}",
                "clue": [sq_block(p["sq"], "click the answer letters"), {"type": "text", "label": "Rules", "value": RULES}],
                "hints": ["Find both letters in the square. Same row? Same column? Neither?", "Rectangle: imagine the rectangle whose corners are your two letters, and take the OTHER two corners (same row as each letter)."],
                "input": grid_input(p["sq"], 4, "4 letters")}

    def check(self, p, i, ans):
        if i == 0:
            ans = str(ans)
            return StageResult(ans == "playfair", "Playfair: pairs of letters on a square." if ans == "playfair" else self.WRONG.get(ans, "Look again."), invalid=ans not in {o[0] for o in self.OPTIONS})
        g = clean(str(ans))
        if g == p["answer"]:
            return StageResult(True, "The grid lights up in agreement.")
        return StageResult(False, text_feedback(p["answer"], g), invalid=not g)

    def reveal(self, p, i):
        return "Playfair works on digraphs (pairs) using a 5\u00d75 key square, so one letter can encrypt differently depending on its partner." if i == 0 else \
            "Each pair is solved by one of the three rules: row, column or rectangle."


class PairSeal(Puzzle):
    id, region_id, title, mandatory, stage_count = "pair_seal", "playfair", "The Pair Seal", True, 2
    OPTIONS = [("row", "They are in the same ROW"), ("column", "They are in the same COLUMN"), ("rectangle", "They are in different rows AND columns (rectangle)")]

    def generate(self, rng):
        key = rng.choice(KEYWORDS); sq = build_square(key)
        a, b = rng.sample(LETTERS, 2)
        pairs = pick_pairs(rng, sq)
        cipher = "".join(playfair_encrypt(x + y, key) for x, y in pairs)
        return {"key": key, "sq": sq, "ask": (a, b), "rule": pair_rule(sq, a, b), "pairs": pairs, "cipher": cipher}

    def public_stage(self, p, i):
        if i == 0:
            a, b = p["ask"]
            return mc_stage(0, 2, "Which rule?", f"Look at the pair {a}{b} in the key square. Which Playfair rule applies?",
                            [sq_block(p["sq"], f"find {a} and {b}"), {"type": "text", "label": "Rules", "value": RULES}], self.OPTIONS,
                            ["Locate each letter. Compare their rows, then their columns."])
        enc = "  ".join(p["cipher"][k:k + 2] for k in range(0, len(p["cipher"]), 2))
        plain = "".join(playfair_decrypt(p["cipher"][k:k + 2], p["key"]) for k in range(0, len(p["cipher"]), 2))
        return {"index": 1, "total": 2, "kind": "text", "title": "Break the seal",
                "prompt": f"Decrypt each pair (left and above this time). Click the 4 plain letters in order. Pairs: {enc}",
                "clue": [sq_block(p["sq"], "click the answer letters"), {"type": "text", "label": "Decrypting", "value": UNDO}],
                "hints": ["Decrypting a row pair: move each letter one step LEFT.", "A rectangle pair is the same both ways."],
                "input": grid_input(p["sq"], 4, "4 letters")}

    def check(self, p, i, ans):
        if i == 0:
            ans = str(ans)
            return StageResult(ans == p["rule"], "Correct." if ans == p["rule"] else "Not that rule. Find both letters again.", invalid=ans not in {o[0] for o in self.OPTIONS})
        want = "".join(playfair_decrypt(p["cipher"][k:k + 2], p["key"]) for k in range(0, len(p["cipher"]), 2))
        g = clean(str(ans))
        return StageResult(True, "The seal breaks.") if g == want else StageResult(False, text_feedback(want, g), invalid=not g)

    def reveal(self, p, i):
        return f"The rule for {p['ask'][0]}{p['ask'][1]} is: {p['rule']}." if i == 0 else "Decryption mirrors encryption: left instead of right, above instead of below."


class RepeatRule(Puzzle):
    id, region_id, title, mandatory, stage_count = "repeat_rule", "playfair", "The Double Letter", False, 1
    lore = ("A pair may never hold the same letter twice, so the Weavers slip a filler letter, X, between twins. "
            "BALLOON becomes BA LX LO ON: the gaps in a message reveal the filler to those who know to look.")
    OPTIONS = [("a", "BA LX LO ON"), ("b", "BA LL OO N?"), ("c", "BAL LOO N"), ("d", "BA LL OO NX")]

    def generate(self, rng):
        return {}

    def public_stage(self, p, i):
        return mc_stage(0, 1, "Twin letters", "How is the word BALLOON split into Playfair pairs?",
                        [{"type": "text", "label": "Rule", "value": "A pair can never contain two equal letters. Insert X after the first of two equal letters, and pad a lone last letter with X."}],
                        self.OPTIONS, ["LL cannot stay together."])

    def check(self, p, i, ans):
        return StageResult(str(ans) == "a", "Yes: BA LX LO ON." if str(ans) == "a" else "Remember: equal letters can't share a pair, and X is the filler.", invalid=str(ans) not in {o[0] for o in self.OPTIONS})

    def reveal(self, p, i):
        return "Filler letters keep every pair made of two different letters."
