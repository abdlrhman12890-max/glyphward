"""Tiny helpers for *other* ciphers, used to prove a Caesar example is unambiguous.

When the game asks "which cipher made this?", the example must fit Caesar and
must NOT also fit any of the wrong answers on offer. These helpers let the puzzle
generator check that mathematically instead of hoping.
"""
from __future__ import annotations

from .alphabet import MODULUS, letter_to_index, index_to_letter


def atbash(text: str) -> str:
    """Mirror alphabet: A<->Z, B<->Y, ... (x -> 25 - x). Letters only; case folded to upper."""
    out = []
    for ch in text.upper():
        if "A" <= ch <= "Z":
            out.append(index_to_letter(MODULUS - 1 - letter_to_index(ch)))
        else:
            out.append(ch)
    return "".join(out)


def multiply_text(text: str, a: int) -> str:
    """x -> (a * x) mod 26 on letters (not necessarily invertible; see Region Two)."""
    out = []
    for ch in text.upper():
        if "A" <= ch <= "Z":
            out.append(index_to_letter(a * letter_to_index(ch)))
        else:
            out.append(ch)
    return "".join(out)


def fits_multiplicative(plain: str, cipher: str) -> bool:
    """True if ANY multiplier a in 0..25 maps ``plain`` onto ``cipher``."""
    plain, cipher = plain.upper(), cipher.upper()
    return any(multiply_text(plain, a) == cipher for a in range(MODULUS))


def same_letter_multiset(a: str, b: str) -> bool:
    """True if b could be a rearrangement (transposition) of a."""
    return sorted(a.upper().replace(" ", "")) == sorted(b.upper().replace(" ", ""))
