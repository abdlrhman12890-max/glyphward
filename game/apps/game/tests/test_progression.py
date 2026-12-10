import random
import time
from unittest import mock

from django.test import TestCase
from django.utils import timezone

from apps.cryptolib import caesar_encrypt
from apps.game import config, services
from apps.game.models import BossFight, BossRecord, SaveGame
from apps.game.services import GameError


def solve(save, pid):
    """Solve a puzzle through the real service layer (reads the stored secret params)."""
    if pid in services.rings.GATES:
        from .helpers import solve_ring
        return solve_ring(save, pid)
    services.open_puzzle(save, pid)
    pp = save.puzzles.get(puzzle_id=pid)
    p = services.get_puzzle(pid)
    prm = pp.params
    if pid == "dial_of_turning":
        answers = ["caesar", prm["phrase"]]
    elif pid == "bronze_tablet":
        answers = [prm["shift"], caesar_encrypt(prm["phrase"], prm["shift"])]
    else:
        answers = [prm["phrase"]]
    out = None
    for a in answers:
        out = services.submit_answer(save, pid, a)
        assert out["correct"], out
    return out


class RulesTests(TestCase):
    def test_completion_percent(self):
        self.assertEqual(services.completion_percent(0, False), 0)
        self.assertEqual(services.completion_percent(1, False), 20)
        self.assertEqual(services.completion_percent(4, False), 80)
        self.assertEqual(services.completion_percent(4, True), 100)

    def test_attempts_never_negative(self):
        self.assertEqual(services.attempts_remaining(2, 5), 0)
        self.assertEqual(services.attempts_remaining(3, 1), 2)


class PuzzleProgressionTests(TestCase):
    def setUp(self):
        self.save_game = SaveGame.objects.create()

    def test_key_is_stable_across_reopens(self):
        services.open_puzzle(self.save_game, "bronze_tablet")
        first = self.save_game.puzzles.get(puzzle_id="bronze_tablet").params
        services.open_puzzle(self.save_game, "bronze_tablet")
        self.assertEqual(first, self.save_game.puzzles.get(puzzle_id="bronze_tablet").params)

    def test_answer_requires_open_and_unknown_puzzle_rejected(self):
        with self.assertRaises(GameError):
            services.submit_answer(self.save_game, "dial_of_turning", "caesar")
        with self.assertRaises(GameError):
            services.open_puzzle(self.save_game, "nope")

    def test_wrong_answers_do_not_advance_and_are_counted(self):
        services.open_puzzle(self.save_game, "dial_of_turning")
        r = services.submit_answer(self.save_game, "dial_of_turning", "atbash")
        self.assertFalse(r["correct"])
        self.assertEqual(self.save_game.puzzles.get().stage_index, 0)
        self.assertEqual(r["wrong_answers"], 1)

    def test_gate_opens_only_when_all_mandatory_solved(self):
        p0 = services.build_progress(self.save_game)
        self.assertFalse(p0["regions"]["caesar"]["gate_open"])
        solve(self.save_game, "echo_ring")        # optional ring gate must NOT open the boss gate
        self.assertFalse(services.build_progress(self.save_game)["regions"]["caesar"]["gate_open"])
        solve(self.save_game, "pilgrims_wheel")   # legacy optional must NOT open the gate
        self.assertFalse(services.build_progress(self.save_game)["regions"]["caesar"]["gate_open"])
        solve(self.save_game, "grand_gate")       # the mandatory Grand Gate opens it
        self.assertTrue(services.build_progress(self.save_game)["regions"]["caesar"]["gate_open"])

    def test_attempts_awarded_once_per_mandatory_puzzle_only(self):
        out = solve(self.save_game, "grand_gate")
        self.assertTrue(out["reward"]["attempt_awarded"])
        self.assertEqual(services.build_progress(self.save_game)["final"]["attempts_earned"], 1)
        with self.assertRaises(GameError):
            services.ring_confirm(self.save_game, "grand_gate", 0)   # already solved: nothing more can be awarded
        self.assertEqual(services.build_progress(self.save_game)["final"]["attempts_earned"], 1)
        solve(self.save_game, "echo_ring")
        solve(self.save_game, "dial_of_turning")
        self.assertEqual(services.build_progress(self.save_game)["final"]["attempts_earned"], 1)

    def test_checkpoint_rules(self):
        services.set_checkpoint(self.save_game, "caesar_mid")
        self.save_game.refresh_from_db()
        self.assertEqual(self.save_game.checkpoint_id, "caesar_mid")
        with self.assertRaises(GameError):
            services.set_checkpoint(self.save_game, "caesar_threshold")   # gate still sealed
        with self.assertRaises(GameError):
            services.set_checkpoint(self.save_game, "made_up")
        solve(self.save_game, "grand_gate")
        services.set_checkpoint(self.save_game, "caesar_threshold")


class BossProgressionTests(TestCase):
    def setUp(self):
        self.s = SaveGame.objects.create()

    def open_gate(self):
        solve(self.s, "grand_gate")

    def age_fight(self, token, seconds):
        BossFight.objects.filter(token=token).update(started_at=timezone.now() - timezone.timedelta(seconds=seconds))

    def test_cannot_fight_with_sealed_gate(self):
        with self.assertRaises(GameError) as cm:
            services.start_boss_fight(self.s, "caesar")
        self.assertEqual(cm.exception.code, "gate_sealed")

    def test_victory_requires_valid_token_time_and_hits(self):
        self.open_gate()
        tok = services.start_boss_fight(self.s, "caesar")["token"]
        hits = config.BOSSES["caesar"]["max_hp"]
        for bad in ("00000000-0000-0000-0000-000000000000", "garbage"):
            with self.assertRaises(GameError):
                services.report_boss_victory(self.s, "caesar", bad, {"hits_landed": hits})
        with self.assertRaises(GameError) as cm:   # instantly
            services.report_boss_victory(self.s, "caesar", tok, {"hits_landed": hits})
        self.assertEqual(cm.exception.code, "too_fast")
        self.age_fight(tok, 60)
        for bad_stats in ({}, {"hits_landed": 3}, {"hits_landed": True}, {"hits_landed": "99"}):
            with self.assertRaises(GameError):
                services.report_boss_victory(self.s, "caesar", tok, bad_stats)
        self.assertEqual(BossRecord.objects.count(), 0)
        prog = services.report_boss_victory(self.s, "caesar", tok, {"hits_landed": hits})
        self.assertTrue(prog["regions"]["caesar"]["boss_defeated"])
        self.assertEqual(prog["completion_percent"], 20)

    def test_token_cannot_be_replayed_and_new_fight_after_victory_refused(self):
        self.open_gate()
        tok = services.start_boss_fight(self.s, "caesar")["token"]
        self.age_fight(tok, 60)
        services.report_boss_victory(self.s, "caesar", tok, {"hits_landed": 99})
        with self.assertRaises(GameError):
            services.report_boss_victory(self.s, "caesar", tok, {"hits_landed": 99})
        with self.assertRaises(GameError):
            services.start_boss_fight(self.s, "caesar")
        self.assertEqual(BossRecord.objects.count(), 1)

    def test_new_fight_invalidates_old_token_and_abort_works(self):
        self.open_gate()
        t1 = services.start_boss_fight(self.s, "caesar")["token"]
        t2 = services.start_boss_fight(self.s, "caesar")["token"]
        self.age_fight(t1, 60); self.age_fight(t2, 60)
        with self.assertRaises(GameError):
            services.report_boss_victory(self.s, "caesar", t1, {"hits_landed": 99})
        services.abort_boss_fight(self.s, t2)
        with self.assertRaises(GameError):
            services.report_boss_victory(self.s, "caesar", t2, {"hits_landed": 99})

    def test_final_boss_stays_locked_with_only_caesar_defeated(self):
        self.open_gate()
        tok = services.start_boss_fight(self.s, "caesar")["token"]
        self.age_fight(tok, 60)
        prog = services.report_boss_victory(self.s, "caesar", tok, {"hits_landed": 99})
        self.assertFalse(prog["final"]["unlocked"])
        # even with attempts earned, unlocking needs all four regional bosses
        for b in ("multiplicative", "affine"):
            BossRecord.objects.create(game=self.s, boss_id=b)
        self.assertFalse(services.build_progress(self.s)["final"]["unlocked"])
        BossRecord.objects.create(game=self.s, boss_id="playfair")
        p = services.build_progress(self.s)
        self.assertTrue(p["final"]["unlocked"])
        self.assertEqual(p["completion_percent"], 80)

    def test_unknown_boss(self):
        with self.assertRaises(GameError):
            services.start_boss_fight(self.s, "dragon")
