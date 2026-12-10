"""Multiplicative cipher: E(x) = (a * x) mod 26, D(y) = (a^-1 * y) mod 26.

Only multipliers coprime to 26 are valid keys (otherwise two letters collide and decryption is ambiguous).
Valid: 1 3 5 7 9 11 15 17 19 21 23 25.  (a = 1 changes nothing, so the game never uses it.)
"""
from __future__ import annotations

from math import gcd

from .alphabet import MODULUS, InvalidKeyError, index_to_letter, is_ascii_letter, letter_to_index

VALID_MULTIPLIERS = tuple(a for a in range(1, MODULUS) if gcd(a, MODULUS) == 1)


def validate_multiplier(a) -> int:
    if isinstance(a, bool) or not isinstance(a, int):
        raise InvalidKeyError("The multiplier must be a whole number.")
    if gcd(a % MODULUS, MODULUS) != 1:
        raise InvalidKeyError(
            f"{a} cannot be a multiplier: it shares a factor with 26, so different letters would collide. "
            f"Valid multipliers: {', '.join(map(str, VALID_MULTIPLIERS))}.")
    return a % MODULUS


def mod_inverse(a: int) -> int:
    """a^-1 mod 26, i.e. the number that undoes multiplication by a."""
    a = validate_multiplier(a)
    return next(x for x in range(1, MODULUS) if (a * x) % MODULUS == 1)


def _map_letters(text: str, fn) -> str:
    return "".join(index_to_letter(fn(letter_to_index(c)), lower=c.islower()) if is_ascii_letter(c) else c for c in text)


def multiplicative_encrypt(text: str, a: int) -> str:
    a = validate_multiplier(a)
    return _map_letters(text, lambda x: (a * x) % MODULUS)


def multiplicative_decrypt(text: str, a: int) -> str:
    inv = mod_inverse(a)
    return _map_letters(text, lambda y: (inv * y) % MODULUS)


def find_multiplier(plain: str, cipher: str):
    """The unique valid multiplier mapping plain -> cipher, or None (no key, or not unique)."""
    found = [a for a in VALID_MULTIPLIERS if multiplicative_encrypt(plain, a).upper() == cipher.upper()]
    return found[0] if len(found) == 1 else None
