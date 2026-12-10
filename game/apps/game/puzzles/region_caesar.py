"""Region One puzzles - all use the Caesar cipher (shift ciphers, see cryptolib/caesar.py).

Each puzzle's random key is generated ONCE when the player first opens it and stored
server-side, so the key never changes while the puzzle is unsolved.
"""
from __future__ import annotations

from apps.cryptolib import (
    caesar_decrypt, caesar_encrypt, find_shift, normalize_answer,
)
from apps.cryptolib.distractors import atbash, fits_multiplicative, same_letter_multiset

from .base import Puzzle, StageResult, parse_int, text_feedback

WORDS = ["GLYPH", "BRONZE", "ORRERY", "CIPHER", "TABLET", "WARDEN", "LATCH", "RUNES"]
DECRYPT_PHRASES = ["GATE", "TURN", "DAWN", "DOOR"]
ENCRYPT_PHRASES = ["OPEN", "WAKE", "WALK", "ROAD"]
PILGRIM_PHRASES = ["THE ROAD", "THE GATE", "THE WHEEL"]

WRAP_NOTE = ("Letters wrap around: after Z comes A again, so with shift 3 the letter X becomes A. "
             "Only letters change; spaces stay put. In this region every key is small: 2 to 5.")


def pick_shift(rng) -> int:
    """Region One keys are deliberately small (2..5) so no counting marathons."""
    return rng.randint(2, 5)


def dial_block(shift, editable: bool, note: str = "") -> dict:
    return {"type": "dial", "shift": shift, "editable": editable, "note": note}


# ----------------------------------------------------------------------------------------
class DialOfTurning(Puzzle):
    id = "dial_of_turning"
    region_id = "caesar"
    title = "The Dial of Turning"
    mandatory = False  # legacy: replaced by the ring gates (Grand Gate is the seal now)
    stage_count = 2

    OPTIONS = [
        ("caesar", "Caesar shift \u2014 every letter moves the same number of places"),
        ("atbash", "Atbash mirror \u2014 A\u2194Z, B\u2194Y, C\u2194X \u2026"),
        ("railfence", "Rail fence \u2014 the letters are rearranged, not replaced"),
        ("multiplicative", "Multiplication \u2014 each letter's position is multiplied by a number"),
    ]
    WRONG = {
        "atbash": "Atbash would turn A into Z and B into Y whatever the message. Compare the first letters of each pair: is that what happened?",
        "railfence": "A rail fence only reorders letters, so the same letters would appear in the ciphertext. Compare them with the plaintext.",
        "multiplicative": "A multiplication cipher always sends A (position 0) to A. Look for how each pair of letters differs instead.",
    }

    def generate(self, rng) -> dict:
        for _ in range(200):
            k = pick_shift(rng)
            w1, w2 = rng.sample(WORDS, 2)
            if len(w1) < 5 or len(w2) < 5:
                continue
            pairs = [(w, caesar_encrypt(w, k)) for w in (w1, w2)]
            ok = all(
                find_shift(p, c) == k
                and atbash(p) != c
                and not fits_multiplicative(p, c)
                and not same_letter_multiset(p, c)
                for p, c in pairs
            )
            if ok:
                phrase = rng.choice(DECRYPT_PHRASES)
                return {"shift": k, "pairs": pairs, "phrase": phrase,
                        "cipher": caesar_encrypt(phrase, k)}
        raise RuntimeError("could not generate an unambiguous Caesar example")

    def public_stage(self, params, index):
        if index == 0:
            return {
                "index": 0, "total": 2, "kind": "choice", "title": "Name the cipher",
                "prompt": "The dial's guardian shows two matching pairs. Which cipher turned each word into its glyph-twin?",
                "clue": [{"type": "pairs", "items": [{"plain": p, "cipher": c} for p, c in params["pairs"]]}],
                "options": [{"id": i, "label": l} for i, l in self.OPTIONS],
                "hints": ["Compare the first letter of each plaintext with the first letter of its twin. How far apart are they in the alphabet?",
                          "Now compare the second letters. If every pair of letters is separated by the same distance, the rule is a single repeated movement."],
            }
        k = params["shift"]
        return {
            "index": 1, "total": 2, "kind": "text", "title": "Turn it back",
            "prompt": f"The dial is locked at shift {k}: the scribe moved every letter FORWARD by {k}. "
                      f"Move each letter BACK by {k} to read the inscription.",
            "clue": [dial_block(k, False, f"Shift {k}: top row = plain letters, bottom row = what they became."),
                     {"type": "cipher", "label": "Inscription", "value": params["cipher"]},
                     {"type": "text", "label": "Rule", "value": WRAP_NOTE}],
            "hints": ["Find an inscription letter in the BOTTOM row; the letter directly above it is the plain letter.",
                      "Take the first word on its own. Spaces are not letters and stay where they are."],
            "input": {"placeholder": "Type the plain message", "maxlength": 80,
                      "strike": {"start": params["cipher"], "goal": None,
                                 "hud": f"Shift {k}: face LEFT and strike each crystal {k} times (letters move BACK)."}},
        }

    def check(self, params, index, answer):
        if index == 0:
            answer = str(answer)
            if answer == "caesar":
                return StageResult(True, "The dial hums. Every letter moved by the same amount: a Caesar shift.")
            return StageResult(False, self.WRONG.get(answer, "Not that cipher. Look at the pairs again."),
                               invalid=answer not in {o[0] for o in self.OPTIONS})
        if normalize_answer(answer) == params["phrase"]:
            return StageResult(True, "The inscription is read. The dial turns, and a seal cracks.")
        return StageResult(False, text_feedback(params["phrase"], str(answer)),
                           invalid=not str(answer).strip())

    def reveal(self, params, index):
        if index == 0:
            return "Caesar cipher: E(x) = (x + k) mod 26. Every letter moves k places; Z wraps to A."
        return (f"Decryption is the reverse: D(y) = (y \u2212 k) mod 26. With k = {params['shift']}, "
                f"{caesar_encrypt('A', params['shift'])} goes back to A.")


# ----------------------------------------------------------------------------------------
class BronzeTablet(Puzzle):
    id = "bronze_tablet"
    region_id = "caesar"
    title = "The Bronze Tablet"
    mandatory = False  # legacy: replaced by the ring gates (Grand Gate is the seal now)
    stage_count = 2

    def generate(self, rng) -> dict:
        k = pick_shift(rng)
        word = rng.choice(WORDS)
        return {"shift": k, "word": word, "cipher_word": caesar_encrypt(word, k),
                "phrase": rng.choice(ENCRYPT_PHRASES)}

    def public_stage(self, params, index):
        if index == 0:
            return {
                "index": 0, "total": 2, "kind": "number", "title": "Find the shift",
                "prompt": "The tablet has lost its key. It shows one word and its glyph-twin, both made with the same shift. "
                          "How many places was each letter moved forward?",
                "clue": [{"type": "pairs", "items": [{"plain": params["word"], "cipher": params["cipher_word"]}]},
                         dial_block(0, True, "Turn the dial until the top letter of the word lines up with its twin below."),
                         {"type": "text", "label": "Rule", "value": WRAP_NOTE}],
                "options": [],
                "hints": ["Pick just the first letter pair. Count forward from the plain letter to its twin, wrapping past Z if you must.",
                          "Turn the dial with the arrows and watch the first letter. When it matches, check a second letter too."],
                "input": {"placeholder": "Shift (2\u20135)", "min": 1, "max": 25,
                          "strike": {"start": params["word"][0], "goal": params["cipher_word"][0],
                                     "hud": "Strike the crystal until it shows the GOAL letter. Strikes from the left move it forward. The number of steps is the shift."}},
            }
        return {
            "index": 1, "total": 2, "kind": "text", "title": "Inscribe the answer",
            "prompt": f"Now use the key you found. Encrypt this message by moving every letter FORWARD by {params['shift']}.",
            "clue": [{"type": "text", "label": "Message to inscribe", "value": params["phrase"]},
                     dial_block(params["shift"], False, f"Your key: shift {params['shift']}.")],
            "hints": ["Find the plain letter in the TOP row; the letter below it is what you write.",
                      "Keep the spaces where they are and write only letters in between."],
            "input": {"placeholder": "Type the encrypted message", "maxlength": 80,
                      "strike": {"start": params["phrase"], "goal": None,
                                 "hud": f"Shift {params['shift']}: face RIGHT and strike each crystal {params['shift']} times (letters move FORWARD)."}},
        }

    def check(self, params, index, answer):
        if index == 0:
            n = parse_int(answer)
            if n is None or not 1 <= n <= 25:
                return StageResult(False, "Enter a whole number from 1 to 25.", invalid=True)
            if n == params["shift"]:
                return StageResult(True, "The tablet's key falls into place.")
            moved = caesar_encrypt(params["word"][0], n)
            return StageResult(False, f"With shift {n}, {params['word'][0]} becomes {moved}, "
                                      f"but the tablet shows {params['cipher_word'][0]}.")
        if normalize_answer(answer) == caesar_encrypt(params["phrase"], params["shift"]):
            return StageResult(True, "Bronze rings. The tablet accepts your inscription.")
        return StageResult(False, text_feedback(caesar_encrypt(params["phrase"], params["shift"]), str(answer)),
                           invalid=not str(answer).strip())

    def reveal(self, params, index):
        if index == 0:
            return f"Key recovered by comparing one pair: the shift is k = {params['shift']}. One matching pair is enough."
        return f"Encryption: E(x) = (x + {params['shift']}) mod 26 for each letter."


# ----------------------------------------------------------------------------------------
class PilgrimsWheel(Puzzle):
    id = "pilgrims_wheel"
    region_id = "caesar"
    title = "The Pilgrim's Wheel"
    mandatory = False
    stage_count = 1
    lore = ("Pilgrims once walked the Rotunda counting shifts like prayers. They believed a message "
            "could be hidden in plain sight: only the road between letters mattered, never the letters themselves.")

    def generate(self, rng) -> dict:
        k = pick_shift(rng)
        phrase = rng.choice(PILGRIM_PHRASES)
        return {"shift": k, "phrase": phrase, "cipher": caesar_encrypt(phrase, k)}

    def public_stage(self, params, index):
        return {
            "index": 0, "total": 1, "kind": "text", "title": "A pilgrim's note",
            "prompt": "A pilgrim left a note with no key. Their habit: every note begins with the word THE. "
                      "Use that to find the shift, then read the whole note.",
            "clue": [{"type": "cipher", "label": "Note", "value": params["cipher"]},
                     dial_block(0, True, "Turn the dial until the first word reads THE."),
                     {"type": "text", "label": "Rule", "value": WRAP_NOTE}],
            "hints": ["The first word has three letters. Which shift turns its first letter into T?"],
            "input": {"placeholder": "Type the plain note", "maxlength": 80},
        }

    def check(self, params, index, answer):
        if normalize_answer(answer) == params["phrase"]:
            return StageResult(True, "The wheel clicks. A hidden memory unfolds.")
        return StageResult(False, text_feedback(params["phrase"], str(answer)), invalid=not str(answer).strip())

    def reveal(self, params, index):
        return f"A known word at the start (a 'crib') revealed the shift: k = {params['shift']}."
