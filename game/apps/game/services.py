"""Progression rules. All permanent state changes go through here, never through the client."""
from __future__ import annotations

import random
import secrets
import uuid
from datetime import timedelta

from django.db import IntegrityError, transaction
from django.utils import timezone

from . import config, rings
from .models import BossFight, BossRecord, PuzzleProgress, SaveGame
from .puzzles import PUZZLES, get_puzzle


class GameError(Exception):
    def __init__(self, code: str, message: str, status: int = 400):
        super().__init__(message)
        self.code, self.message, self.status = code, message, status


# ---------------------------------------------------------------- pure rules
def completion_percent(regional_defeated: int, final_defeated: bool) -> int:
    """Boss-encounter completion out of 5. 4 regional bosses => 80, + final boss => 100."""
    total = regional_defeated + (1 if final_defeated else 0)
    return round(100 * total / config.TOTAL_BOSS_ENCOUNTERS)


def attempts_remaining(earned: int, used: int) -> int:
    return max(0, earned - used)


def halve_current_hp(hp: int) -> int:
    """The Halving Strike: half of the boss's CURRENT health, rounded half up, never negative.

    200 -> 100, 100 -> 50, 2 -> 1, 3 -> 2 (1.5 rounds up), 1 -> 1 (0.5 rounds up, so the strike alone never kills).
    """
    return max(0, (int(hp) + 1) // 2)


# ---------------------------------------------------------------- queries
def solved_puzzle_ids(save: SaveGame) -> set[str]:
    return set(save.puzzles.filter(solved_at__isnull=False).values_list("puzzle_id", flat=True))


def defeated_boss_ids(save: SaveGame) -> set[str]:
    return set(save.boss_records.values_list("boss_id", flat=True))


def region_gate_open(save: SaveGame, region_id: str, solved: set[str] | None = None) -> bool:
    solved = solved_puzzle_ids(save) if solved is None else solved
    needed = {p.id for p in PUZZLES.values() if p.region_id == region_id and p.mandatory}
    return bool(needed) and needed <= solved


def region_unlocked(save: SaveGame, region_id: str, defeated: set[str] | None = None) -> bool:
    """Regions are played in order: a region opens when the previous region's boss is defeated."""
    defeated = defeated_boss_ids(save) if defeated is None else defeated
    i = config.REGION_ORDER.index(region_id)
    return i == 0 or config.REGION_ORDER[i - 1] in defeated


def final_boss_unlocked(save: SaveGame) -> bool:
    return set(config.REGION_ORDER) <= defeated_boss_ids(save)


def attempts_earned(solved: set[str]) -> int:
    """One attempt per distinct required puzzle ever solved - derived, so it can never be duplicated."""
    # Zone 2 has one required puzzle (the one-word gate) instead of two, so it is worth two attempts: the total stays 7.
    weight = {"furnace_gate": 2}
    return sum(weight.get(p.id, 1) for p in PUZZLES.values() if p.mandatory and p.id in solved)


def build_progress(save: SaveGame) -> dict:
    solved = solved_puzzle_ids(save)
    defeated = defeated_boss_ids(save)
    regions = {}
    for rid, region in config.REGIONS.items():
        plist = [p for p in PUZZLES.values() if p.region_id == rid]
        mandatory = [p for p in plist if p.mandatory]
        regions[rid] = {
            "name": region["name"],
            "unlocked": region_unlocked(save, rid, defeated),
            "mandatory_total": len(mandatory),
            "mandatory_solved": sum(1 for p in mandatory if p.id in solved),
            "gate_open": region_gate_open(save, rid, solved),
            "boss_defeated": region["boss_id"] in defeated,
            "puzzles": [{**p.meta(), "solved": p.id in solved} for p in plist],
        }
    earned = attempts_earned(solved)
    remaining = attempts_remaining(earned, save.final_attempts_used)
    regional_defeated = len(defeated & set(config.REGION_ORDER))
    unlocked = final_boss_unlocked(save)
    failed = unlocked and not save.final_boss_defeated and remaining == 0
    return {
        "checkpoint": save.checkpoint_id,
        "regions": regions,
        "lore": [p.lore for p in PUZZLES.values() if p.lore and p.id in solved],
        "final": {
            "unlocked": unlocked,
            "attempts_earned": earned,
            "attempts_used": save.final_attempts_used,
            "attempts_remaining": remaining,
            "defeated": save.final_boss_defeated,
            "failed": failed,
            "can_challenge": unlocked and not save.final_boss_defeated and remaining > 0,
        },
        "ending": "victory" if save.final_boss_defeated else ("failure" if failed else None),
        "regional_bosses_defeated": regional_defeated,
        "total_boss_encounters": config.TOTAL_BOSS_ENCOUNTERS,
        "completion_percent": completion_percent(regional_defeated, save.final_boss_defeated),
    }


# ---------------------------------------------------------------- puzzles
def open_puzzle(save: SaveGame, puzzle_id: str) -> dict:
    puzzle = get_puzzle(puzzle_id)
    if puzzle is None:
        raise GameError("unknown_puzzle", "That puzzle does not exist.", 404)
    if getattr(puzzle, "is_ring", False):
        return open_ring_gate(save, puzzle)
    pp = save.puzzles.filter(puzzle_id=puzzle_id).first()
    if pp is None:
        params = puzzle.generate(random.Random(secrets.randbits(64)))
        try:
            with transaction.atomic():
                pp = PuzzleProgress.objects.create(game=save, puzzle_id=puzzle_id, params=params)
        except IntegrityError:  # a parallel request created it first
            pp = save.puzzles.get(puzzle_id=puzzle_id)
    if pp.solved_at:
        return {"solved": True, "puzzle": puzzle.meta(), "summary": puzzle.reveal(pp.params, puzzle.stage_count - 1),
                "lore": puzzle.lore}
    return {"solved": False, "puzzle": puzzle.meta(), "stage": puzzle.public_stage(pp.params, pp.stage_index)}


def submit_answer(save: SaveGame, puzzle_id: str, answer) -> dict:
    puzzle = get_puzzle(puzzle_id)
    if puzzle is None:
        raise GameError("unknown_puzzle", "That puzzle does not exist.", 404)
    with transaction.atomic():
        pp = save.puzzles.select_for_update().filter(puzzle_id=puzzle_id).first()
        if pp is None:
            raise GameError("not_opened", "Open the puzzle before answering it.", 409)
        if pp.solved_at:
            # Replaying a solved puzzle can never award anything again.
            return {"correct": True, "already_solved": True, "puzzle_complete": True,
                    "feedback": "This seal is already broken.", "reward": {"attempt_awarded": False}}
        stage = pp.stage_index
        result = puzzle.check(pp.params, stage, answer)
        if not result.correct:
            if not result.invalid:
                pp.wrong_answers += 1
                pp.save(update_fields=["wrong_answers"])
            return {"correct": False, "feedback": result.feedback, "puzzle_complete": False,
                    "wrong_answers": pp.wrong_answers}
        out = {"correct": True, "feedback": result.feedback, "explanation": puzzle.reveal(pp.params, stage)}
        if stage + 1 >= puzzle.stage_count:
            pp.solved_at = timezone.now()
            pp.save(update_fields=["solved_at"])
            out.update(puzzle_complete=True, lore=puzzle.lore,
                       reward={"attempt_awarded": puzzle.mandatory})
        else:
            pp.stage_index = stage + 1
            pp.save(update_fields=["stage_index"])
            out.update(puzzle_complete=False, next_stage=puzzle.public_stage(pp.params, pp.stage_index))
        return out


# ---------------------------------------------------------------- zone 1 ring gates
# The server owns ring positions; the client sends only bounded move inputs.
def _get_ring_gate(puzzle_id: str):
    puzzle = get_puzzle(puzzle_id)
    if puzzle is None or not getattr(puzzle, "is_ring", False):
        raise GameError("unknown_puzzle", "That puzzle does not exist.", 404)
    return puzzle, rings.get_gate(puzzle.gate_id)


def _ring_positions(pp: PuzzleProgress, gate: dict) -> list[int]:
    pos = pp.ring_state.get("positions")
    if not isinstance(pos, list) or len(pos) != gate["ring_count"] or not all(isinstance(v, int) for v in pos):
        pos = rings.initial_positions(gate, pp.stage_index)
    return pos


def _fit_stage(pp: PuzzleProgress, gate: dict) -> None:
    """A gate redesigned with fewer stages must not strand a save that was past the new last stage."""
    n = len(gate["stages"])
    if not pp.solved_at and pp.stage_index >= n:
        pp.stage_index = 0
        pp.ring_state = {"positions": rings.initial_positions(gate, 0)}
        pp.move_seq += 1
        pp.save(update_fields=["stage_index", "ring_state", "move_seq"])


def _jam_remaining(pp: PuzzleProgress) -> int:
    if not pp.jam_until:
        return 0
    left = (pp.jam_until - timezone.now()).total_seconds()
    return max(0, int(left + 0.999))


def _ring_view(puzzle, gate: dict, pp: PuzzleProgress) -> dict:
    stage = min(pp.stage_index, len(gate["stages"]) - 1)
    view = {
        "solved": bool(pp.solved_at),
        "puzzle": puzzle.meta(),
        "ring": {
            "kind": "ring",
            "rings": gate["ring_count"],
            "positions": _ring_positions(pp, gate),
            "letters": [rings.letter(s) for s in _ring_positions(pp, gate)],
            "stage": rings.stage_view(gate, stage),
            "seq": pp.move_seq,
            "wrong_answers": pp.wrong_answers,
            "jam_remaining": _jam_remaining(pp),
            "frequency": gate.get("frequency"),
            "lore": puzzle.lore,
        },
    }
    if pp.solved_at:
        view["ring"]["open_view"] = True
    return view


def open_ring_gate(save: SaveGame, puzzle) -> dict:
    _, gate = _get_ring_gate(puzzle.id)
    with transaction.atomic():
        pp = save.puzzles.select_for_update().filter(puzzle_id=puzzle.id).first()
        if pp is None:
            pp = PuzzleProgress.objects.create(
                game=save, puzzle_id=puzzle.id, params={"gate": puzzle.gate_id},
                ring_state={"positions": rings.initial_positions(gate, 0)})
        _fit_stage(pp, gate)
        if not pp.solved_at and not pp.ring_state.get("positions"):
            pp.ring_state = {"positions": rings.initial_positions(gate, pp.stage_index)}
            pp.save(update_fields=["ring_state"])
        return _ring_view(puzzle, gate, pp)


def _check_seq(pp: PuzzleProgress, base_seq) -> None:
    if base_seq is None or int(base_seq) != pp.move_seq:
        raise GameError("stale_seq", "The gate state moved on; reopen to resynchronise.", 409)


def _locked_pp(save: SaveGame, puzzle_id: str, base_seq=None) -> PuzzleProgress:
    pp = save.puzzles.select_for_update().filter(puzzle_id=puzzle_id).first()
    if pp is None:
        raise GameError("not_opened", "Open the gate before touching it.", 409)
    if pp.solved_at:
        raise GameError("already_solved", "This gate already stands open.", 409)
    gate = rings.get_gate(puzzle_id)
    if gate:
        _fit_stage(pp, gate)
    if base_seq is not None:
        _check_seq(pp, base_seq)
    return pp


def ring_move(save: SaveGame, puzzle_id: str, base_seq, moves) -> dict:
    puzzle, gate = _get_ring_gate(puzzle_id)
    if not isinstance(moves, list):
        raise GameError("bad_moves", "Moves must be a list.", 400)
    with transaction.atomic():
        pp = _locked_pp(save, puzzle_id, base_seq)
        if _jam_remaining(pp) > 0:
            raise GameError("jammed", "The tumblers are jammed.", 423)
        positions, events = rings.apply_moves(gate, pp.stage_index, _ring_positions(pp, gate), moves)
        pp.ring_state = {"positions": positions}
        pp.move_seq += 1
        pp.save(update_fields=["ring_state", "move_seq"])
        return {"positions": positions, "letters": [rings.letter(s) for s in positions],
                "events": events, "seq": pp.move_seq}


def ring_reset(save: SaveGame, puzzle_id: str, base_seq) -> dict:
    puzzle, gate = _get_ring_gate(puzzle_id)
    with transaction.atomic():
        pp = _locked_pp(save, puzzle_id, base_seq)
        if _jam_remaining(pp) > 0:
            raise GameError("jammed", "The reset lever will not move while the lock is jammed.", 423)
        positions = rings.initial_positions(gate, pp.stage_index)
        pp.ring_state = {"positions": positions}
        pp.move_seq += 1
        pp.save(update_fields=["ring_state", "move_seq"])
        return {"positions": positions, "letters": [rings.letter(s) for s in positions],
                "events": ["reset"], "seq": pp.move_seq}


def ring_confirm(save: SaveGame, puzzle_id: str, base_seq) -> dict:
    puzzle, gate = _get_ring_gate(puzzle_id)
    with transaction.atomic():
        pp = _locked_pp(save, puzzle_id, base_seq)
        if _jam_remaining(pp) > 0:
            raise GameError("jammed", "The tumblers are jammed.", 423)
        stage_idx = pp.stage_index
        stage = gate["stages"][stage_idx]
        positions = _ring_positions(pp, gate)
        if rings.check_confirm(gate, stage_idx, positions):
            out = {"correct": True, "stage_cleared": stage_idx, "feedback": "The lock turns."}
            if stage_idx + 1 >= len(gate["stages"]):
                pp.solved_at = timezone.now()
                pp.save(update_fields=["solved_at"])
                out.update(puzzle_complete=True, opened=stage["plain"], sealed=stage["sealed"],
                           lore=puzzle.lore, reward={"attempt_awarded": puzzle.mandatory})
            else:
                pp.stage_index = stage_idx + 1
                pp.ring_state = {"positions": rings.initial_positions(gate, pp.stage_index)}
                pp.move_seq += 1
                pp.save(update_fields=["stage_index", "ring_state", "move_seq"])
                nxt = gate["stages"][pp.stage_index]
                out.update(puzzle_complete=False, opened=stage["plain"], sealed=stage["sealed"],
                           next_stage=rings.stage_view(gate, pp.stage_index),
                           positions=pp.ring_state["positions"],
                           letters=[rings.letter(s) for s in pp.ring_state["positions"]],
                           seq=pp.move_seq, ratchet=nxt["ratchet"])
            return out
        # wrong pull: count it, never touches boss attempts; jam where the design says so
        pp.wrong_answers += 1
        events = []
        if stage["jam"]:
            pp.jam_until = timezone.now() + timedelta(seconds=rings.JAM_SECONDS)
            pp.save(update_fields=["wrong_answers", "jam_until"])
            events.append("jam")
        else:
            pp.save(update_fields=["wrong_answers"])
        out = {"correct": False, "feedback": stage["fail"], "events": events,
               "wrong_answers": pp.wrong_answers, "jam_remaining": _jam_remaining(pp)}
        if pp.wrong_answers >= rings.HINT_AFTER_WRONG and stage["hints"]:
            out["hint"] = stage["hints"][min(pp.wrong_answers - rings.HINT_AFTER_WRONG, len(stage["hints"]) - 1)]
        return out


# ---------------------------------------------------------------- checkpoints
def set_checkpoint(save: SaveGame, checkpoint_id: str) -> None:
    cp = config.CHECKPOINTS.get(checkpoint_id)
    if cp is None:
        raise GameError("unknown_checkpoint", "Unknown checkpoint.", 404)
    if cp["region"] == "final":
        if not final_boss_unlocked(save):
            raise GameError("checkpoint_locked", "The Sovereign's Court is still sealed.", 403)
    else:
        if not region_unlocked(save, cp["region"]):
            raise GameError("checkpoint_locked", "That region is not open yet. Defeat the previous guardian first.", 403)
        if cp["requires_gate"] and not region_gate_open(save, cp["region"]):
            raise GameError("checkpoint_locked", "That glyph-rest lies beyond a sealed gate.", 403)
    save.checkpoint_id = checkpoint_id
    save.save(update_fields=["checkpoint_id", "updated_at"])


# ---------------------------------------------------------------- bosses
def _boss_cfg(boss_id: str) -> dict:
    cfg = config.BOSSES.get(boss_id)
    if cfg is None or boss_id == "final":
        raise GameError("unknown_boss", "Unknown boss.", 404)
    return cfg


def _parse_token(token):
    try:
        return uuid.UUID(str(token))
    except (ValueError, AttributeError, TypeError):
        return None


def start_boss_fight(save: SaveGame, boss_id: str) -> dict:
    cfg = _boss_cfg(boss_id)
    if not region_unlocked(save, cfg["region"]):
        raise GameError("region_locked", "This region is not open yet.", 403)
    if not region_gate_open(save, cfg["region"]):
        raise GameError("gate_sealed", "The gate to this boss is still sealed.", 403)
    if boss_id in defeated_boss_ids(save):
        raise GameError("already_defeated", "This boss is already defeated.", 409)
    # Any older unfinished REGIONAL fight is abandoned (no cost); only one token is ever live.
    save.fights.filter(outcome=BossFight.ACTIVE).exclude(boss_id="final").update(outcome=BossFight.ABORTED, ended_at=timezone.now())
    fight = BossFight.objects.create(game=save, boss_id=boss_id)
    return {"token": str(fight.token)}


def abort_boss_fight(save: SaveGame, token: str) -> None:
    token = _parse_token(token)
    if token is None:
        return
    save.fights.filter(token=token, outcome=BossFight.ACTIVE).exclude(boss_id="final").update(outcome=BossFight.ABORTED, ended_at=timezone.now())


def _needed_hits(cfg: dict) -> int:
    if "min_hits" in cfg:
        return cfg["min_hits"]
    return -(-cfg["max_hp"] // (cfg.get("max_hit_damage") or config.PLAYER["sword"]["damage"]))   # ceil division


def _check_victory_claim(fight, cfg, stats):
    elapsed = timezone.now() - fight.started_at
    if elapsed < timedelta(seconds=cfg["min_fight_seconds"]):
        raise GameError("too_fast", "That victory arrived implausibly fast.", 422)
    hits = stats.get("hits_landed") if isinstance(stats, dict) else None
    if not isinstance(hits, int) or isinstance(hits, bool) or hits < _needed_hits(cfg):
        raise GameError("implausible", "The reported hits cannot defeat this boss.", 422)


def report_boss_victory(save: SaveGame, boss_id: str, token: str, stats: dict) -> dict:
    cfg = _boss_cfg(boss_id)
    token = _parse_token(token)
    if token is None:
        raise GameError("bad_token", "No active fight matches this victory claim.", 409)
    with transaction.atomic():
        fight = save.fights.select_for_update().filter(token=token, boss_id=boss_id).first()
        if fight is None or fight.outcome != BossFight.ACTIVE:
            raise GameError("bad_token", "No active fight matches this victory claim.", 409)
        if not region_gate_open(save, cfg["region"]):
            raise GameError("gate_sealed", "The gate to this boss is still sealed.", 403)
        _check_victory_claim(fight, cfg, stats)
        fight.outcome, fight.ended_at = BossFight.VICTORY, timezone.now()
        fight.save(update_fields=["outcome", "ended_at"])
        BossRecord.objects.get_or_create(game=save, boss_id=boss_id)  # idempotent
    return build_progress(save)


# ---------------------------------------------------------------- the final boss and its attempts
def _consume_attempt(save: SaveGame) -> None:
    earned = attempts_earned(solved_puzzle_ids(save))
    save.final_attempts_used = min(earned, save.final_attempts_used + 1)      # can never exceed what was earned
    save.save(update_fields=["final_attempts_used", "updated_at"])


def _require_final_open(save: SaveGame) -> None:
    if not final_boss_unlocked(save):
        raise GameError("final_locked", "The Cipher Sovereign cannot be challenged until all four guardians are defeated.", 403)
    if save.final_boss_defeated:
        raise GameError("already_defeated", "The Cipher Sovereign is already defeated.", 409)


def start_final_fight(save: SaveGame) -> dict:
    with transaction.atomic():
        _require_final_open(save)
        # Leaving an unfinished final fight (closing the game, quitting) counts as a lost attempt: no free retries.
        for old in save.fights.select_for_update().filter(boss_id="final", outcome=BossFight.ACTIVE):
            old.outcome, old.ended_at = BossFight.ABORTED, timezone.now(); old.save(update_fields=["outcome", "ended_at"])
            _consume_attempt(save)
        remaining = attempts_remaining(attempts_earned(solved_puzzle_ids(save)), save.final_attempts_used)
        if remaining <= 0:
            raise GameError("no_attempts", "No attempts remain.", 403)
        fight = BossFight.objects.create(game=save, boss_id="final")
    return {"token": str(fight.token), "attempts_remaining": remaining}


def final_death(save: SaveGame, token: str) -> dict:
    """The player died in the final fight: this fight ends and exactly one attempt is consumed."""
    if not final_boss_unlocked(save):
        raise GameError("final_locked", "The final boss is still sealed.", 403)
    token = _parse_token(token)
    if token is None:
        raise GameError("bad_token", "No active final fight matches.", 409)
    with transaction.atomic():
        fight = save.fights.select_for_update().filter(token=token, boss_id="final").first()
        if fight is None or fight.outcome != BossFight.ACTIVE:
            raise GameError("bad_token", "No active final fight matches.", 409)
        fight.outcome, fight.ended_at = BossFight.ABORTED, timezone.now(); fight.save(update_fields=["outcome", "ended_at"])
        _consume_attempt(save)
    return build_progress(save)


def final_victory(save: SaveGame, token: str, stats: dict) -> dict:
    _require_final_open(save)
    token = _parse_token(token)
    if token is None:
        raise GameError("bad_token", "No active final fight matches.", 409)
    cfg = config.BOSSES["final"]
    with transaction.atomic():
        _require_final_open(save)
        fight = save.fights.select_for_update().filter(token=token, boss_id="final").first()
        if fight is None or fight.outcome != BossFight.ACTIVE:
            raise GameError("bad_token", "No active final fight matches.", 409)
        _check_victory_claim(fight, cfg, stats)
        fight.outcome, fight.ended_at = BossFight.VICTORY, timezone.now(); fight.save(update_fields=["outcome", "ended_at"])
        save.final_boss_defeated = True; save.save(update_fields=["final_boss_defeated", "updated_at"])
    return build_progress(save)
