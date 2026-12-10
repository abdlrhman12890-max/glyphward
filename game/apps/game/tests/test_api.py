import json

from django.test import Client, TestCase

from apps.cryptolib import caesar_encrypt
from apps.game.models import BossFight, SaveGame
from django.utils import timezone


class ApiTests(TestCase):
    def setUp(self):
        self.c = Client(enforce_csrf_checks=True)
        self.c.get("/")  # sets the CSRF cookie
        self.token = self.c.cookies["csrftoken"].value

    def post(self, url, data=None):
        return self.c.post(url, json.dumps(data or {}), content_type="application/json",
                           HTTP_X_CSRFTOKEN=self.token)

    def test_csrf_enforced(self):
        r = self.c.post("/api/new/", "{}", content_type="application/json")
        self.assertEqual(r.status_code, 403)

    def test_index_and_config(self):
        self.assertEqual(self.c.get("/").status_code, 200)
        cfg = self.c.get("/api/config/").json()
        self.assertEqual(cfg["bosses"]["caesar"]["ability"]["id"], "wandering_reach")
        self.assertNotIn("shift", json.dumps(cfg["puzzles"]))

    def test_state_before_and_after_new_game(self):
        self.assertFalse(self.c.get("/api/state/").json()["exists"])
        prog = self.post("/api/new/").json()["progress"]
        self.assertEqual(prog["completion_percent"], 0)
        self.assertTrue(self.c.get("/api/state/").json()["exists"])

    def test_requires_save(self):
        r = self.post("/api/puzzle/dial_of_turning/open/")
        self.assertEqual(r.status_code, 404)
        self.assertEqual(r.json()["error"], "no_save")

    def test_full_puzzle_flow_and_no_secret_leak(self):
        self.post("/api/new/")
        opened = self.post("/api/puzzle/bronze_tablet/open/").json()
        self.assertEqual(opened["stage"]["kind"], "number")
        raw = json.dumps(opened)
        save = SaveGame.objects.get()
        k = save.puzzles.get().params["shift"]
        self.assertNotIn(f'"shift": {k}', raw)
        wrong = self.post("/api/puzzle/bronze_tablet/answer/", {"answer": (k % 25) + 1}).json()
        self.assertFalse(wrong["correct"])
        ok = self.post("/api/puzzle/bronze_tablet/answer/", {"answer": k}).json()
        self.assertTrue(ok["correct"] and not ok["puzzle_complete"])
        self.assertEqual(ok["next_stage"]["kind"], "text")
        phrase = save.puzzles.get().params["phrase"]
        done = self.post("/api/puzzle/bronze_tablet/answer/", {"answer": caesar_encrypt(phrase, k).lower()}).json()
        self.assertTrue(done["puzzle_complete"])
        self.assertFalse(done["reward"]["attempt_awarded"])   # legacy puzzle: optional since the ring-gate redesign
        self.assertEqual(done["progress"]["final"]["attempts_earned"], 0)

    def test_bad_requests_handled(self):
        self.post("/api/new/")
        r = self.c.post("/api/puzzle/dial_of_turning/answer/", "not json", content_type="application/json",
                        HTTP_X_CSRFTOKEN=self.token)
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self.post("/api/puzzle/dial_of_turning/answer/", {}).status_code, 400)
        self.assertEqual(self.post("/api/checkpoint/", {"id": "zzz"}).status_code, 404)
        self.assertEqual(self.c.get("/api/new/").status_code, 405)

    def test_client_cannot_claim_boss_victory(self):
        self.post("/api/new/")
        r = self.post("/api/boss/caesar/start/")
        self.assertEqual(r.status_code, 403)                       # gate sealed
        r = self.post("/api/boss/caesar/victory/", {"token": "x", "stats": {"hits_landed": 99}})
        self.assertEqual(r.status_code, 409)

    def test_persistence_across_requests(self):
        self.post("/api/new/")
        self.post("/api/checkpoint/", {"id": "caesar_mid"})
        prog = self.c.get("/api/state/").json()["progress"]
        self.assertEqual(prog["checkpoint"], "caesar_mid")
        # New client without the cookie has no save
        self.assertFalse(Client().get("/api/state/").json()["exists"])
