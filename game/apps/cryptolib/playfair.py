"""Playfair cipher on a 5x5 key square.

Conventions (shown to the player and enforced here):
  * 25-letter alphabet: J is merged into I (every J becomes I, in keys and messages).
  * Key square: the keyword (duplicates removed) followed by the unused letters, filled row by row.
  * Message -> digraphs: letters only; if both letters of a pair are equal, insert X after the first
    (so TREE -> TR EX E?), and if one letter is left over, pad it with X (or Z if that letter is X).
  * Same row: take the letter to the RIGHT (wrapping).  Same column: take the letter BELOW (wrapping).
    Rectangle: take the letter in your own row at the other letter's column.
  * Decryption uses LEFT and ABOVE instead; the rectangle rule is unchanged.
"""
from __future__ import annotations

from .alphabet import CipherError

SQUARE_LETTERS = "ABCDEFGHIKLMNOPQRSTUVWXYZ"   # no J


def clean(text: str) -> str:
    return "".join("I" if c == "J" else c for c in text.upper() if "A" <= c <= "Z")


def build_square(keyword: str):
    seen, out = set(), []
    for c in clean(keyword) + SQUARE_LETTERS:
        if c not in seen:
            seen.add(c); out.append(c)
    return [out[r * 5:(r + 1) * 5] for r in range(5)]


def position(square, ch: str):
    ch = "I" if ch == "J" else ch
    for r, row in enumerate(square):
        if ch in row:
            return r, row.index(ch)
    raise CipherError(f"{ch!r} is not in the key square")


def digraphs(text: str):
    letters, out, i = list(clean(text)), [], 0
    while i < len(letters):
        a = letters[i]
        if i + 1 == len(letters):
            out.append((a, "Z" if a == "X" else "X")); break
        b = letters[i + 1]
        if a == b:
            out.append((a, "Z" if a == "X" else "X")); i += 1
        else:
            out.append((a, b)); i += 2
    return out


def _pair(square, a, b, step):
    (r1, c1), (r2, c2) = position(square, a), position(square, b)
    if a == b:
        raise CipherError("a digraph cannot contain two equal letters")
    if r1 == r2:
        return square[r1][(c1 + step) % 5], square[r2][(c2 + step) % 5]
    if c1 == c2:
        return square[(r1 + step) % 5][c1], square[(r2 + step) % 5][c2]
    return square[r1][c2], square[r2][c1]


def pair_rule(square, a, b) -> str:
    (r1, c1), (r2, c2) = position(square, a), position(square, b)
    return "row" if r1 == r2 else "column" if c1 == c2 else "rectangle"


def playfair_encrypt(text: str, keyword: str) -> str:
    sq = build_square(keyword)
    return "".join("".join(_pair(sq, a, b, 1)) for a, b in digraphs(text))


def playfair_decrypt(text: str, keyword: str) -> str:
    sq = build_square(keyword); letters = clean(text)
    if len(letters) % 2:
        raise CipherError("Playfair ciphertext must have an even number of letters")
    return "".join("".join(_pair(sq, letters[i], letters[i + 1], -1)) for i in range(0, len(letters), 2))
