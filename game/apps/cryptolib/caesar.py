"""The Caesar (shift) cipher: E(x) = (x + k) mod 26, D(y) = (y - k) mod 26."""
from __future__ import annotations

from .alphabet import (
    MODULUS,
    InvalidKeyError,
    index_to_letter,
    is_ascii_letter,
    letter_to_index,
)


def _check_int(shift) -> int:
    # bool is a subclass of int; True/False are never a sensible key.
    if isinstance(shift, bool) or not isinstance(shift, int):
        raise InvalidKeyError("A Caesar shift must be a whole number.")
    return shift


def validate_shift(shift) -> int:
    """Validate a *puzzle* key: a whole number from 1 to 25.

    0 and 26 would leave the text unchanged, so the game never uses them as keys.
    """
    shift = _check_int(shift)
    if not 1 <= shift <= MODULUS - 1:
        raise InvalidKeyError("A Caesar shift must be between 1 and 25.")
    return shift


def shift_text(text: str, shift: int) -> str:
    """Shift every ASCII letter forward by ``shift`` (any integer; reduced mod 26)."""
    shift = _check_int(shift) % MODULUS
    out = []
    for ch in text:
        if is_ascii_letter(ch):
            out.append(index_to_letter(letter_to_index(ch) + shift, lower=ch.islower()))
        else:
            out.append(ch)
    return "".join(out)


def caesar_encrypt(text: str, shift: int) -> str:
    return shift_text(text, _check_int(shift))


def caesar_decrypt(text: str, shift: int) -> str:
    return shift_text(text, -_check_int(shift))


def find_shift(plain: str, cipher: str):
    """Return the single shift (0-25) that turns ``plain`` into ``cipher``, or None.

    None is returned when the strings are not a Caesar pair: different lengths,
    a letter/non-letter mismatch, or letters that need different shifts.
    """
    if len(plain) != len(cipher):
        return None
    found = None
    for p, c in zip(plain, cipher):
        if is_ascii_letter(p) != is_ascii_letter(c):
            return None
        if not is_ascii_letter(p):
            if p != c:
                return None
            continue
        if p.isupper() != c.isupper():
            return None
        k = (letter_to_index(c) - letter_to_index(p)) % MODULUS
        if found is None:
            found = k
        elif found != k:
            return None
    return found
