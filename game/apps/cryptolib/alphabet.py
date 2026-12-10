"""Alphabet conventions shared by every cipher in Glyphward.

Convention (also shown to the player in-game):
  * The alphabet is the 26 ASCII letters A-Z; A=0, B=1, ... Z=25.
  * Case is preserved by the shift ciphers: 'a' shifts to a lowercase letter.
  * Only ASCII letters are transformed. Spaces, digits, punctuation and any
    non-ASCII character pass through unchanged.
  * Arithmetic wraps around modulo 26 (so with shift 3, X -> A, Y -> B, Z -> C).
"""
from __future__ import annotations

ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
MODULUS = 26


class CipherError(ValueError):
    """Base class for invalid cipher input."""


class InvalidKeyError(CipherError):
    """Raised when a key is not valid for the cipher it was given to."""


def is_ascii_letter(ch: str) -> bool:
    return ("A" <= ch <= "Z") or ("a" <= ch <= "z")


def letter_to_index(ch: str) -> int:
    if not is_ascii_letter(ch):
        raise CipherError(f"{ch!r} is not an ASCII letter")
    return ord(ch.upper()) - ord("A")


def index_to_letter(index: int, *, lower: bool = False) -> str:
    ch = chr(ord("A") + (index % MODULUS))
    return ch.lower() if lower else ch


def normalize_answer(text: str) -> str:
    """Normalise a player's free-text answer for comparison.

    Harmless differences are forgiven (case, leading/trailing space, repeated
    internal whitespace). Anything else - wrong letters, missing letters, extra
    punctuation - is NOT forgiven; no fuzzy matching is performed.
    """
    return " ".join(str(text).split()).upper()
