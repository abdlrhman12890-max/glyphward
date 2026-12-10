from django.test import Client, TestCase
from django.utils import timezone
import json

from apps.game import config, services
from apps.game.models import BossFight, BossRecord, SaveGame
from apps.game.services import GameError
from .helpers import correct_answers

ORDER = config.REGION_ORDER


def solve(save, pid):
    if pid in services.rings.GATES:
        from .helpers import solve_ring
        return solve_ring(save, pid)
    services.open_puzzle(save, pid)
    prm = save.puzzles.get(puzzle_id=pid).params
    out = None
    for a in correct_answers(pid, prm):
        out = services.submit_answer(save, pid, a); assert out["correct"], (pid, out)
    return out


def solve_region(save, rid):
    for p in services.PUZZLES.values():
        if p.region_id == rid and p.mandatory:
            solve(save, p.id)


def age(token, seconds=300):
    BossFight.objects.filter(token=token).update(started_at=timezone.now() - timezone.timedelta(seconds=seconds))


def beat_region(save, rid):
    solve_region(save, rid)
    tok = services.start_boss_fight(save, rid)["token"]; age(tok)
    return services.report_boss_victory(save, rid, tok, {"hits_landed": 99})


def unlock_final(save):
    for rid in ORDER:
        beat_region(save, rid)


class RegionOrderTests(TestCase):
    def setUp(self):
        self.s = SaveGame.objects.create()

    def test_regions_unlock_in_order(self):
        p = services.build_progress(self.s)
        self.assertEqual([p["regions"][r]["unlocked"] for r in ORDER], [True, False, False, False])
        beat_region(self.s, "caesar")
        self.assertTrue(services.build_progress(self.s)["regions"]["multiplicative"]["unlocked"])
        self.assertFalse(services.build_progress(self.s)["regions"]["affine"]["unlocked"])

    def test_cannot_skip_ahead_even_with_the_puzzles_solved(self):
        solve_region(self.s, "affine")
        with self.assertRaises(GameError) as cm:
            services.start_boss_fight(self.s, "affine")
        self.assertEqual(cm.exception.code, "region_locked")
        with self.assertRaises(GameError):
            services.set_checkpoint(self.s, "affine_start")

    def test_each_regional_boss_needs_its_own_gate(self):
        beat_region(self.s, "caesar")
        with self.assertRaises(GameError) as cm:
            services.start_boss_fight(self.s, "multiplicative")
        self.assertEqual(cm.exception.code, "gate_sealed")
        solve_region(self.s, "multiplicative"); services.start_boss_fight(self.s, "multiplicative")

    def test_victory_hit_requirements_follow_the_boss(self):
        beat_region(self.s, "caesar"); solve_region(self.s, "multiplicative")
        tok = services.start_boss_fight(self.s, "multiplicative")["token"]; age(tok)
        with self.assertRaises(GameError):
            services.report_boss_victory(self.s, "multiplicative", tok, {"hits_landed": 31})      # 64 HP, 2 dmg/hit
        services.report_boss_victory(self.s, "multiplicative", tok, {"hits_landed": 32})
        # Playfair's damage-boost ability lowers the minimum number of hits (30 HP / max 3 per hit = 10)
        for r in ("affine",): beat_region(self.s, r)
        solve_region(self.s, "playfair"); tok = services.start_boss_fight(self.s, "playfair")["token"]; age(tok)
        with self.assertRaises(GameError):
            services.report_boss_victory(self.s, "playfair", tok, {"hits_landed": 9})
        services.report_boss_victory(self.s, "playfair", tok, {"hits_landed": 10})

    def test_attempts_earned_per_required_puzzle_only_and_never_duplicate(self):
        for rid in ORDER:
            solve_region(self.s, rid)
        for p in services.PUZZLES.values():
            if not p.mandatory: solve(self.s, p.id)                        # optional puzzles add nothing
        self.assertEqual(services.build_progress(self.s)["final"]["attempts_earned"], 7)
        for p in services.PUZZLES.values():                                # replaying everything adds nothing
            services.open_puzzle(self.s, p.id)
            if p.mandatory: self.assertFalse(services.submit_answer(self.s, p.id, "x")["reward"]["attempt_awarded"])
        self.assertEqual(services.build_progress(self.s)["final"]["attempts_earned"], 7)


class FinalBossTests(TestCase):
    def setUp(self):
        self.s = SaveGame.objects.create()

    def test_final_boss_locked_until_all_four_guardians_fall(self):
        for rid in ORDER[:3]:
            beat_region(self.s, rid)
            with self.assertRaises(GameError) as cm:
                services.start_final_fight(self.s)
            self.assertEqual(cm.exception.code, "final_locked")
        with self.assertRaises(GameError):
            services.set_checkpoint(self.s, "final_start")
        beat_region(self.s, "playfair")
        p = services.build_progress(self.s)
        self.assertTrue(p["final"]["unlocked"] and p["final"]["can_challenge"]); self.assertEqual(p["final"]["attempts_remaining"], 7)
        self.assertEqual(p["completion_percent"], 80); self.assertIsNone(p["ending"])
        services.set_checkpoint(self.s, "final_start")

    def test_there_is_no_way_to_report_a_final_victory_without_a_fight(self):
        unlock_final(self.s)
        with self.assertRaises(GameError):
            services.final_victory(self.s, "00000000-0000-0000-0000-000000000000", {"hits_landed": 99})
        with self.assertRaises(GameError):
            services.final_victory(self.s, "nonsense", {"hits_landed": 99})
        self.assertFalse(SaveGame.objects.get(pk=self.s.pk).final_boss_defeated)

    def test_dying_consumes_exactly_one_attempt_and_progress_is_kept(self):
        unlock_final(self.s); before = services.build_progress(self.s)
        tok = services.start_final_fight(self.s)["token"]
        p = services.final_death(self.s, tok)
        self.assertEqual(p["final"]["attempts_remaining"], 6); self.assertEqual(p["final"]["attempts_used"], 1)
        self.assertEqual(p["regions"], before["regions"], "regions, puzzles and guardians stay completed")
        with self.assertRaises(GameError):
            services.final_death(self.s, tok)                                 # the same death can't be billed twice
        self.assertEqual(services.build_progress(self.s)["final"]["attempts_remaining"], 6)

    def test_abandoning_a_final_fight_costs_an_attempt(self):
        unlock_final(self.s)
        services.start_final_fight(self.s)
        r = services.start_final_fight(self.s)                                # reloaded / quit and came back
        self.assertEqual(r["attempts_remaining"], 6)

    def test_running_out_of_attempts_gives_the_80_percent_failure_ending(self):
        unlock_final(self.s)
        for i in range(7):
            tok = services.start_final_fight(self.s)["token"]; p = services.final_death(self.s, tok)
            self.assertEqual(p["final"]["attempts_remaining"], 6 - i)
        self.assertEqual(p["final"]["attempts_remaining"], 0); self.assertTrue(p["final"]["failed"])
        self.assertEqual(p["ending"], "failure"); self.assertEqual(p["completion_percent"], 80)
        self.assertFalse(p["final"]["can_challenge"])
        with self.assertRaises(GameError) as cm:
            services.start_final_fight(self.s)
        self.assertEqual(cm.exception.code, "no_attempts")
        self.assertEqual(services.build_progress(self.s)["final"]["attempts_remaining"], 0, "never negative")

    def test_attempts_used_can_never_exceed_attempts_earned(self):
        unlock_final(self.s)
        self.s.final_attempts_used = 8; self.s.save()
        BossFight.objects.create(game=self.s, boss_id="final"); tok = str(BossFight.objects.filter(boss_id="final").first().token)
        p = services.final_death(self.s, tok); self.assertEqual(p["final"]["attempts_used"], 7); self.assertEqual(p["final"]["attempts_remaining"], 0)

    def test_victory_gives_100_percent_and_blocks_further_fights(self):
        unlock_final(self.s)
        tok = services.start_final_fight(self.s)["token"]
        with self.assertRaises(GameError) as cm:
            services.final_victory(self.s, tok, {"hits_landed": 99})
        self.assertEqual(cm.exception.code, "too_fast")
        age(tok, 10)
        with self.assertRaises(GameError):
            services.final_victory(self.s, tok, {"hits_landed": 99})          # 35 s minimum
        age(tok, 300)
        with self.assertRaises(GameError):
            services.final_victory(self.s, tok, {"hits_landed": 2})
        p = services.final_victory(self.s, tok, {"hits_landed": 20})
        self.assertEqual(p["completion_percent"], 100); self.assertEqual(p["ending"], "victory"); self.assertTrue(p["final"]["defeated"])
        with self.assertRaises(GameError):
            services.start_final_fight(self.s)
        with self.assertRaises(GameError):
            services.final_victory(self.s, tok, {"hits_landed": 20})          # token can't be replayed

    def test_regional_fight_tokens_cannot_be_used_for_the_final(self):
        unlock_final(self.s); fight = BossFight.objects.filter(boss_id="playfair").first()
        with self.assertRaises(GameError):
            services.final_victory(self.s, str(fight.token), {"hits_landed": 99})

    def test_halving_rule(self):
        for hp, want in ((200, 100), (100, 50), (2, 1), (3, 2), (5, 3), (1, 1), (0, 0)):
            self.assertEqual(services.halve_current_hp(hp), want, hp)
        for hp in range(0, 500):
            h = services.halve_current_hp(hp); self.assertTrue(0 <= h <= hp); self.assertTrue(h >= hp / 2 and h <= hp / 2 + 0.5)


class FinalApiTests(TestCase):
    def setUp(self):
        self.c = Client(enforce_csrf_checks=True); self.c.get("/"); self.t = self.c.cookies["csrftoken"].value
        self.post("/api/new/"); self.save = SaveGame.objects.get()

    def post(self, url, data=None):
        return self.c.post(url, json.dumps(data or {}), content_type="application/json", HTTP_X_CSRFTOKEN=self.t)

    def test_final_endpoints_are_guarded(self):
        self.assertEqual(self.post("/api/final/start/").status_code, 403)
        self.assertEqual(self.post("/api/final/victory/", {"token": "x", "stats": {"hits_landed": 99}}).status_code, 403)
        self.assertEqual(self.c.get("/api/final/start/").status_code, 405)
        self.assertEqual(self.post("/api/boss/final/start/").status_code, 404, "the final boss has no regional endpoint")

    def test_full_final_flow_over_http(self):
        unlock_final(self.save)
        r = self.post("/api/final/start/"); self.assertEqual(r.status_code, 200); tok = r.json()["token"]
        d = self.post("/api/final/death/", {"token": tok}).json()["progress"]; self.assertEqual(d["final"]["attempts_remaining"], 6)
        tok = self.post("/api/final/start/").json()["token"]; age(tok)
        v = self.post("/api/final/victory/", {"token": tok, "stats": {"hits_landed": 30}}); self.assertEqual(v.status_code, 200)
        self.assertEqual(v.json()["progress"]["ending"], "victory")
        self.assertEqual(self.c.get("/api/state/").json()["progress"]["completion_percent"], 100)
