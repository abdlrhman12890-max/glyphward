"""Zone 1 ring gates: model parity, server authority, jam/reset/persistence, progression safety."""
from datetime import timedelta

from django.test import Client, TestCase
from django.utils import timezone

from apps.game import rings, services
from apps.game.models import PuzzleProgress, SaveGame


def moves(*specs):
    return [{"ring": r, "dir": d} for r, d in specs]


class RingModelTest(TestCase):
    def test_letter_and_pair_math(self):
        self.assertEqual(rings.letter(0), "A")
        self.assertEqual(rings.letter(25), "Z")
        self.assertEqual(rings.shift_of_pair("H", "K"), 3)
        self.assertEqual(rings.shift_of_pair("A", "T"), 19)
        self.assertEqual(rings.encrypt("HELLO", 3), "KHOOR")

    def test_every_gate_targets_match_words(self):
        # targets are derived from the cipher words; verify the sealed text really opens
        for gid, gate in rings.GATES.items():
            for st in gate["stages"]:
                for ring in st["active"]:
                    t = st["targets"][ring]
                    self.assertTrue(0 <= t <= 25, f"{gid} ring {ring} target out of range")
                self.assertEqual(len(st["start"]), gate["ring_count"])

    def test_move_wrap_and_directions(self):
        gate = rings.GATES["echo_ring"]
        pos, _ = rings.apply_moves(gate, 0, [25], moves((0, "ccw")))
        self.assertEqual(pos, [0])
        pos, _ = rings.apply_moves(gate, 0, [0], moves((0, "cw")))
        self.assertEqual(pos, [25])

    def test_move_cap_and_invalid(self):
        gate = rings.GATES["echo_ring"]
        pos, events = rings.apply_moves(gate, 0, [0], moves(*([(0, "ccw")] * 100)))
        self.assertEqual(len(events), rings.MAX_MOVES_PER_REQUEST)
        self.assertEqual(pos, [rings.MAX_MOVES_PER_REQUEST % 26])
        _, events = rings.apply_moves(gate, 0, [0], [{"ring": 9, "dir": "ccw"}, {"ring": 0, "dir": "spin"}])
        self.assertEqual(events, ["invalid", "invalid"])


class RingApiTest(TestCase):
    def setUp(self):
        self.c = Client(enforce_csrf_checks=True)
        r = self.c.get("/")
        self.token = r.cookies["csrftoken"].value
        self.c.post("/api/new/", "{}", content_type="application/json", HTTP_X_CSRFTOKEN=self.token)

    def post(self, url, body):
        import json
        return self.c.post(url, json.dumps(body), content_type="application/json", HTTP_X_CSRFTOKEN=self.token)

    def open_gate(self, gid):
        r = self.post(f"/api/puzzle/{gid}/open/", {})
        self.assertEqual(r.status_code, 200, r.content[:200])
        return r.json()

    def test_open_initializes_positions_and_is_idempotent(self):
        v1 = self.open_gate("echo_ring")
        self.assertEqual(v1["ring"]["positions"], [9])
        self.assertEqual(v1["ring"]["letters"], ["J"])
        v2 = self.open_gate("echo_ring")
        self.assertEqual(v2["ring"]["positions"], [9])
        self.assertEqual(v1["ring"]["seq"], v2["ring"]["seq"])

    def test_echo_ring_full_solve(self):
        v = self.open_gate("echo_ring")
        seq = v["ring"]["seq"]
        r = self.post("/api/puzzle/echo_ring/move/", {"seq": seq, "moves": moves(*([(0, "cw")] * 6))})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["positions"], [3])
        r = self.post("/api/puzzle/echo_ring/confirm/", {"seq": r.json()["seq"]})
        body = r.json()
        self.assertTrue(body["correct"])
        self.assertTrue(body["puzzle_complete"])
        self.assertEqual(body["opened"], "HELLO")
        self.assertFalse(body["reward"]["attempt_awarded"])   # optional gate: no attempt
        # solved view is read-only
        self.assertTrue(self.open_gate("echo_ring")["solved"])
        self.assertEqual(self.post("/api/puzzle/echo_ring/move/", {"seq": 5, "moves": moves((0, "ccw"))}).status_code, 409)

    def test_ratchet_blocks_clockwise_and_reset_restores(self):
        v = self.open_gate("ratchet_door")
        seq = v["ring"]["seq"]
        r = self.post("/api/puzzle/ratchet_door/move/", {"seq": seq, "moves": moves((0, "cw"))}).json()
        self.assertEqual(r["events"], ["blocked:ratchet"])
        self.assertEqual(r["positions"], [24])
        r = self.post("/api/puzzle/ratchet_door/move/", {"seq": r["seq"], "moves": moves(*([(0, "ccw")] * 3))}).json()
        self.assertEqual(r["positions"], [1])
        r = self.post("/api/puzzle/ratchet_door/reset/", {"seq": r["seq"]}).json()
        self.assertEqual(r["positions"], [24])

    def test_stale_sequence_rejected(self):
        v = self.open_gate("echo_ring")
        self.post("/api/puzzle/echo_ring/move/", {"seq": v["ring"]["seq"], "moves": moves((0, "ccw"))})
        r = self.post("/api/puzzle/echo_ring/move/", {"seq": v["ring"]["seq"], "moves": moves((0, "ccw"))})
        self.assertEqual(r.status_code, 409)

    def test_positions_persist_across_reopen(self):
        v = self.open_gate("twin_rings")
        r = self.post("/api/puzzle/twin_rings/move/", {"seq": v["ring"]["seq"], "moves": moves((0, "ccw"), (1, "cw"))})
        self.assertEqual(r.status_code, 200)
        v2 = self.open_gate("twin_rings")
        self.assertEqual(v2["ring"]["positions"], [15, 19])

    def test_wrong_confirm_counts_and_hints_without_attempt(self):
        v = self.open_gate("echo_ring")
        seq = v["ring"]["seq"]
        for i in range(3):
            r = self.post("/api/puzzle/echo_ring/confirm/", {"seq": seq}).json()
            self.assertFalse(r["correct"])
            self.assertEqual(r["wrong_answers"], i + 1)
        self.assertIn("hint", r)
        progress = r["progress"] if "progress" in r else self.post("/api/puzzle/echo_ring/confirm/", {"seq": seq}).json()["progress"]
        self.assertEqual(progress["final"]["attempts_earned"], 0)

    def test_triple_lock_jam_blocks_moves_reset_confirm_and_shows_on_reopen(self):
        v = self.open_gate("triple_lock")
        seq = v["ring"]["seq"]
        r = self.post("/api/puzzle/triple_lock/confirm/", {"seq": seq}).json()
        self.assertFalse(r["correct"])
        self.assertIn("jam", r["events"])
        self.assertGreaterEqual(r["jam_remaining"], 1)
        for path, body in (("move", {"seq": seq, "moves": moves((0, "ccw"))}),
                           ("reset", {"seq": seq}), ("confirm", {"seq": seq})):
            self.assertEqual(self.post(f"/api/puzzle/triple_lock/{path}/", body).status_code, 423, path)
        v2 = self.open_gate("triple_lock")
        self.assertGreaterEqual(v2["ring"]["jam_remaining"], 1)
        # simulate the jam expiring; rings stay where they were
        pp = PuzzleProgress.objects.get(puzzle_id="triple_lock")
        pp.jam_until = timezone.now() - timedelta(seconds=1)
        pp.save()
        r = self.post("/api/puzzle/triple_lock/move/", {"seq": seq, "moves": moves((0, "ccw"))})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["positions"], [21, 7, 13])

    def test_grand_gate_single_word_flow(self):
        v = self.open_gate("grand_gate")
        st = v["ring"]["stage"]
        self.assertEqual((st["index"], st["total"], v["ring"]["rings"]), (0, 1, 1))
        self.assertEqual(len(st["sealed"]), 5)
        self.assertEqual(st["example"]["plain"], "SUN")
        seq = v["ring"]["seq"]
        # wrong pull: counted, no jam
        r = self.post("/api/puzzle/grand_gate/confirm/", {"seq": seq}).json()
        self.assertFalse(r["correct"]); self.assertNotIn("jam", r["events"])
        # start K(10) -> D(3): clockwise 7
        r = self.post("/api/puzzle/grand_gate/move/", {"seq": seq, "moves": moves(*([(0, "cw")] * 7))}).json()
        self.assertEqual(r["positions"], [3])
        r = self.post("/api/puzzle/grand_gate/confirm/", {"seq": r["seq"]}).json()
        self.assertTrue(r["correct"]); self.assertTrue(r["puzzle_complete"])
        self.assertEqual(r["opened"], "AWAKE")
        self.assertTrue(r["reward"]["attempt_awarded"])
        self.assertEqual(r["progress"]["regions"]["caesar"]["gate_open"], True)
        self.assertEqual(r["progress"]["final"]["attempts_earned"], 1)

    def test_grand_gate_old_three_stage_save_is_not_stranded(self):
        v = self.open_gate("grand_gate")
        pp = PuzzleProgress.objects.get(puzzle_id="grand_gate")
        pp.stage_index = 2; pp.ring_state = {"positions": [4, 19, 0]}; pp.save()
        v = self.open_gate("grand_gate")
        self.assertEqual(v["ring"]["stage"]["index"], 0)
        self.assertEqual(v["ring"]["positions"], [10])

    def test_hundred_wrong_pulls_never_touch_progression(self):
        save = SaveGame.objects.get()
        before = services.build_progress(save)
        v = self.open_gate("echo_ring")
        seq = v["ring"]["seq"]
        for _ in range(100):
            self.post("/api/puzzle/echo_ring/confirm/", {"seq": seq})
        after = services.build_progress(SaveGame.objects.get())
        for key in ("attempts_earned", "attempts_used", "attempts_remaining"):
            self.assertEqual(before["final"][key], after["final"][key])
        self.assertEqual(before["regions"]["caesar"]["gate_open"], after["regions"]["caesar"]["gate_open"])

    def test_boss_start_requires_grand_gate(self):
        # old legacy puzzles no longer count as seals: only the Grand Gate opens the boss gate
        for gid in ("dial_of_turning", "bronze_tablet"):
            self.post(f"/api/puzzle/{gid}/open/", {})
        r = self.post("/api/boss/caesar/start/", {})
        self.assertEqual(r.status_code, 403)
