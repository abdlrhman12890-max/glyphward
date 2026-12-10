from .base import Puzzle, StageResult
from .region_caesar import BronzeTablet, DialOfTurning, PilgrimsWheel
from .region_mult import FactorAltar, FurnaceGate, ProductPlate, ZeroTrap
from .region_affine import KeyForge, OrderMatters, TwinGears
from .region_playfair import GridOracle, PairSeal, RepeatRule
from .region_rings import ring_gate_classes

PUZZLES: dict[str, Puzzle] = {p.id: p for p in (DialOfTurning(), BronzeTablet(), PilgrimsWheel(), ProductPlate(), FactorAltar(), FurnaceGate(), ZeroTrap(),
                                                    TwinGears(), KeyForge(), OrderMatters(), GridOracle(), PairSeal(), RepeatRule(),
                                                    *ring_gate_classes())}


def get_puzzle(puzzle_id: str) -> Puzzle | None:
    return PUZZLES.get(puzzle_id)


def puzzles_for_region(region_id: str) -> list[Puzzle]:
    return [p for p in PUZZLES.values() if p.region_id == region_id]


__all__ = ["PUZZLES", "Puzzle", "StageResult", "get_puzzle", "puzzles_for_region"]
