"""Zone 1 ring gates as Puzzle registry entries.

The ring gates do not use the classic generate/public_stage/check flow: their
state lives on PuzzleProgress.ring_state and moves go through the dedicated
move/reset/confirm endpoints (see services.ring_*). These classes exist so the
registry, progression math and metadata endpoints treat the six gates like any
other puzzle.
"""
from __future__ import annotations

from .base import Puzzle, StageResult
from ..rings import GATES


class RingGate(Puzzle):
    is_ring = True
    gate_id = ""
    stage_count = 1

    def __init__(self, gate_id: str):
        g = GATES[gate_id]
        self.gate_id = gate_id
        self.id = gate_id
        self.region_id = g["region_id"]
        self.title = g["title"]
        self.mandatory = g["mandatory"]
        self.stage_count = len(g["stages"])
        self.lore = g.get("lore")

    def generate(self, rng) -> dict:
        return {"gate": self.gate_id}   # no secret params: targets are derived from the cipher words

    def public_stage(self, params: dict, index: int) -> dict:
        # Ring gates are served by services.open_ring_gate; this keeps generic callers safe.
        return {"index": 0, "total": 1, "kind": "ring", "title": self.title}

    def check(self, params: dict, index: int, answer) -> StageResult:
        return StageResult(False, "Ring gates are turned, not typed. Use the ring controls.", invalid=True)

    def reveal(self, params: dict, index: int) -> str:
        return ("Caesar rings: the marker stands on plain A and the letter beside it is what A became; "
                "the shift is how far the sealed alphabet has turned (E(x) = (x + s) mod 26).")


def ring_gate_classes() -> list[RingGate]:
    return [RingGate(gid) for gid in GATES]
