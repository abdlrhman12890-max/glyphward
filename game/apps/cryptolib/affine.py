"""Affine cipher: E(x) = (a * x + b) mod 26, D(y) = a^-1 * (y - b) mod 26.  a must be coprime to 26."""
from __future__ import annotations

from .alphabet import MODULUS, InvalidKeyError, index_to_letter, is_ascii_letter, letter_to_index
from .multiplicative import VALID_MULTIPLIERS, mod_inverse, validate_multiplier


def validate_affine_key(a, b):
    a = validate_multiplier(a)
    if isinstance(b, bool) or not isinstance(b, int) or not 0 <= b < MODULUS:
        raise InvalidKeyError("The shift b must be a whole number from 0 to 25.")
    return a, b


def _map(text, fn):
    return "".join(index_to_letter(fn(letter_to_index(c)), lower=c.islower()) if is_ascii_letter(c) else c for c in text)


def affine_encrypt(text: str, a: int, b: int) -> str:
    a, b = validate_affine_key(a, b)
    return _map(text, lambda x: (a * x + b) % MODULUS)


def affine_decrypt(text: str, a: int, b: int) -> str:
    a, b = validate_affine_key(a, b)
    inv = mod_inverse(a)
    return _map(text, lambda y: (inv * (y - b)) % MODULUS)


def find_affine_keys(pairs):
    """All (a, b) that map every (plain_letter, cipher_letter) pair. Two well-chosen pairs give exactly one."""
    out = []
    for a in VALID_MULTIPLIERS:
        for b in range(MODULUS):
            if all(affine_encrypt(p, a, b) == c.upper() for p, c in pairs):
                out.append((a, b))
    return out
