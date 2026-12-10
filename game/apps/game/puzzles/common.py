"""Helpers shared by the region puzzle modules."""
from __future__ import annotations

from apps.cryptolib import find_shift
from apps.cryptolib.distractors import atbash, fits_multiplicative, same_letter_multiset

WORDS4 = ["GATE", "TURN", "DOOR", "ROAD", "OPEN", "WAKE", "WALK", "SEAL", "FIRE", "GOLD", "RUNE", "DUSK",
          "HOLD", "FORM", "TIDE", "LAMP", "BONE", "CAVE", "WIND", "STAR"]
LONGER = ["GLYPH", "BRONZE", "ORRERY", "CIPHER", "TABLET", "WARDEN", "LATCH", "RUNES", "SIGIL", "TOWER"]
INVERTIBLE_LETTERS = "BDFHJLPRTVXZ"          # letter positions coprime to 26: a pair on these fixes the multiplier uniquely


def two_words(rng, pool):
    return rng.sample(pool, 2)


def not_caesar(plain, cipher):
    return find_shift(plain, cipher) is None


def not_atbash(plain, cipher):
    return atbash(plain) != cipher


def not_rail(plain, cipher):
    return not same_letter_multiset(plain, cipher)


def not_mult(plain, cipher):
    return not fits_multiplicative(plain, cipher)


def mc_stage(index, total, title, prompt, clue, options, hints):
    return {"index": index, "total": total, "kind": "choice", "title": title, "prompt": prompt, "clue": clue,
            "options": [{"id": i, "label": l} for i, l in options], "hints": hints}


def inv_note(a, inv):
    return f"To UNDO \u00d7{a}, multiply by {inv}  (because {a} \u00d7 {inv} = {a * inv} = 1 mod 26)."
