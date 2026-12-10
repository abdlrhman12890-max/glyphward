"""A complete game over HTTP (CSRF on, real session cookie), once to the failure ending and once to the victory ending."""
import json

from django.test import Client, TestCase
from django.utils import timezone

from apps.game import config
from apps.game.models import BossFight, SaveGame
from .helpers import correct_answers

ORDER = config.REGION_ORDER


class PlaythroughTests(TestCase):
    def setUp(self):
        self.c = Client(enforce_csrf_checks=True); self.c.get("/"); self.t = self.c.cookies["csrftoken"].value

    def post(self, url, data=None):
        return self.c.post(url, json.dumps(data or {}), content_type="application/json", HTTP_X_CSRFTOKEN=self.t)

    def state(self):
        return self.c.get("/api/state/").json()["progress"]

    def solve(self, pid):
        from apps.game import rings
        if pid in rings.GATES:
            gate = rings.GATES[pid]
            self.assertEqual(self.post(f"/api/puzzle/{pid}/open/").status_code, 200)
            out = None
            for _ in gate["stages"]:
                pp = SaveGame.objects.get().puzzles.get(puzzle_id=pid)
                st = gate["stages"][pp.stage_index]
                full = list(st["start"])
                for r in st["active"]:
                    full[r] = st["targets"][r]
                pp.ring_state = {"positions": full}
                pp.save(update_fields=["ring_state"])
                out = self.post(f"/api/puzzle/{pid}/confirm/", {"seq": pp.move_seq}).json()
                self.assertTrue(out["correct"], (pid, out))
            return out
        self.assertEqual(self.post(f"/api/puzzle/{pid}/open/").status_code, 200)
        prm = SaveGame.objects.get().puzzles.get(puzzle_id=pid).params
        out = None
        for a in correct_answers(pid, prm):
            out = self.post(f"/api/puzzle/{pid}/answer/", {"answer": a}).json(); self.assertTrue(out["correct"], (pid, out))
        return out

    def age(self, token):
        BossFight.objects.filter(token=token).update(started_at=timezone.now() - timezone.timedelta(seconds=600))

    def play_to_final_door(self):
        self.post("/api/new/")
        for i, rid in enumerate(ORDER):
            if i:   # entering a region needs the previous guardian
                self.assertEqual(self.post("/api/checkpoint/", {"id": f"{rid}_start"}).status_code, 200)
            self.assertEqual(self.post(f"/api/boss/{rid}/start/").status_code, 403, "gate still sealed")
            required = [p["id"] for p in self.state()["regions"][rid]["puzzles"] if p["mandatory"]]
            before = self.state()["final"]["attempts_earned"]
            gained = 0
            for k, pid in enumerate(required):
                res = self.solve(pid); self.assertTrue(res["reward"]["attempt_awarded"])
                gained += 2 if pid == "furnace_gate" else 1      # Zone 2's single seal is worth two attempts
                self.assertEqual(res["progress"]["final"]["attempts_earned"], before + gained)
            self.assertTrue(self.state()["regions"][rid]["gate_open"])
            tok = self.post(f"/api/boss/{rid}/start/").json()["token"]; self.age(tok)
            self.assertEqual(self.post(f"/api/boss/{rid}/victory/", {"token": tok, "stats": {"hits_landed": 1}}).status_code, 422, "too few hits")
            ok = self.post(f"/api/boss/{rid}/victory/", {"token": tok, "stats": {"hits_landed": 60}})
            self.assertEqual(ok.status_code, 200); self.assertTrue(ok.json()["progress"]["regions"][rid]["boss_defeated"])
            self.assertEqual(ok.json()["progress"]["completion_percent"], 20 * (i + 1))
            if rid != ORDER[-1]:
                self.assertFalse(ok.json()["progress"]["final"]["unlocked"], "the final boss stays locked")
        p = self.state(); self.assertTrue(p["final"]["unlocked"]); self.assertEqual(p["final"]["attempts_remaining"], 7); self.assertEqual(p["completion_percent"], 80)

    def test_failure_ending_after_all_seven_attempts_are_spent(self):
        self.play_to_final_door()
        self.assertEqual(self.post("/api/checkpoint/", {"id": "final_start"}).status_code, 200)
        for n in range(7):
            r = self.post("/api/final/start/"); self.assertEqual(r.status_code, 200); self.assertEqual(r.json()["attempts_remaining"], 7 - n)
            d = self.post("/api/final/death/", {"token": r.json()["token"]}).json()["progress"]
            self.assertEqual(d["final"]["attempts_remaining"], 6 - n)
            self.assertEqual(d["completion_percent"], 80, "dying never erases the regional bosses"); self.assertTrue(all(x["boss_defeated"] for x in d["regions"].values()))
        end = self.state(); self.assertEqual(end["ending"], "failure"); self.assertEqual(end["completion_percent"], 80)
        self.assertEqual(self.post("/api/final/start/").status_code, 403)
        self.assertEqual(self.state()["final"]["attempts_remaining"], 0)

    def test_victory_ending_gives_100_percent_and_survives_a_reload(self):
        self.play_to_final_door()
        tok = self.post("/api/final/start/").json()["token"]; self.post("/api/final/death/", {"token": tok})        # lose once first
        tok = self.post("/api/final/start/").json()["token"]; self.age(tok)
        v = self.post("/api/final/victory/", {"token": tok, "stats": {"hits_landed": 40}}).json()["progress"]
        self.assertEqual((v["ending"], v["completion_percent"], v["final"]["attempts_remaining"]), ("victory", 100, 6))
        fresh = Client(); fresh.cookies = self.c.cookies                                                            # "reload": same cookie, new client
        again = fresh.get("/api/state/").json()["progress"]; self.assertEqual(again["ending"], "victory"); self.assertEqual(again["completion_percent"], 100)
        self.assertEqual(self.post("/api/final/start/").status_code, 409)

    def test_skipping_ahead_over_http_is_refused(self):
        self.post("/api/new/")
        for rid in ORDER[1:]:
            self.assertEqual(self.post("/api/checkpoint/", {"id": f"{rid}_start"}).status_code, 403)
            self.assertEqual(self.post(f"/api/boss/{rid}/start/").status_code, 403)
        self.assertEqual(self.post("/api/checkpoint/", {"id": "final_start"}).status_code, 403)
        self.assertEqual(self.post("/api/final/start/").status_code, 403)
