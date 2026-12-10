from __future__ import annotations

import re
from dataclasses import dataclass


@dataclass
class StageResult:
    correct: bool
    feedback: str
    invalid: bool = False  # malformed input: does not count as a wrong attempt


class Puzzle:
    id: str = ""
    region_id: str = ""
    title: str = ""
    mandatory: bool = True
    stage_count: int = 1
    lore: str | None = None  # optional-puzzle reward text

    def generate(self, rng) -> dict:  # pragma: no cover - interface
        raise NotImplementedError

    def public_stage(self, params: dict, index: int) -> dict:  # pragma: no cover
        raise NotImplementedError

    def check(self, params: dict, index: int, answer) -> StageResult:  # pragma: no cover
        raise NotImplementedError

    def reveal(self, params: dict, index: int) -> str:  # pragma: no cover
        raise NotImplementedError

    def meta(self) -> dict:
        return {"id": self.id, "region": self.region_id, "title": self.title,
                "mandatory": self.mandatory}


_INT_RE = re.compile(r"^\s*-?\d+\s*$")


def parse_int(value):
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, str) and _INT_RE.match(value):
        return int(value)
    return None


def letters_only(text: str) -> str:
    return "".join(ch for ch in text.upper() if "A" <= ch <= "Z")


def text_feedback(expected: str, given: str) -> str:
    """Helpful, non-revealing feedback for a wrong free-text answer."""
    g, e = letters_only(given), letters_only(expected)
    if not g:
        return "Write your answer into the glyph-slot first."
    if len(g) != len(e):
        return f"Your answer has {len(g)} letters, but the message has {len(e)}. Check for missed letters."
    right = sum(1 for a, b in zip(g, e) if a == b)
    return f"{right} of {len(e)} letters are in the right place. Re-check the letters that feel off."
