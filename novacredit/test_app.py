import os
import secrets
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from app import app, db, seed

HEADERS = {"X-Nova": "1"}
LOGIN = dict(email="team@nova.test", password=secrets.token_urlsafe(20))


class NovaTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.enterContext(patch.dict(os.environ))
        os.environ.pop("NOVA_DEMO_PASSWORD", None)
        self.enterContext(patch("demo_config.ENV_FILE", Path(temp.name) / ".env"))
        app.config.update(
            DATABASE=temp.name + "/test.sqlite3", TESTING=True, FORWARD=False
        )
        with app.app_context():
            seed(LOGIN["password"])
        self.client = app.test_client()

    def login(self):
        response = self.client.post("/api/login", json=LOGIN, headers=HEADERS)
        self.assertEqual(response.status_code, 200)
        self.assertIn("HttpOnly", response.headers["Set-Cookie"])
        self.assertIn("SameSite=Strict", response.headers["Set-Cookie"])

    def test_auth(self):
        for path in ["dashboard", "customers", "customers/NC-1001", "audit"]:
            self.assertEqual(self.client.get("/api/" + path).status_code, 401)
        self.assertEqual(self.client.post("/api/login", json=LOGIN).status_code, 403)
        self.assertEqual(
            self.client.post("/api/login", json={}, headers=HEADERS).status_code, 400
        )
        self.login()
        self.assertEqual(
            self.client.post("/api/logout", headers=HEADERS).status_code, 200
        )
        self.assertEqual(self.client.get("/api/dashboard").status_code, 401)

    def test_expiry_and_role(self):
        self.login()
        with app.app_context():
            db().execute("UPDATE users SET role='disabled'")
            db().commit()
        self.assertEqual(self.client.get("/api/customers").status_code, 403)
        with app.app_context():
            db().execute("UPDATE sessions SET expires=0")
            db().commit()
        self.assertEqual(self.client.get("/api/customers").status_code, 401)

    def test_throttle(self):
        for _ in range(6):
            self.assertEqual(
                self.client.post(
                    "/api/login", json=dict(LOGIN, password="bad"), headers=HEADERS
                ).status_code,
                401,
            )
        self.assertEqual(
            self.client.post("/api/login", json=LOGIN, headers=HEADERS).status_code, 429
        )

    def test_data(self):
        self.login()
        with app.app_context():
            self.assertFalse(db().execute("PRAGMA foreign_key_check").fetchall())
            records = db().execute("SELECT * FROM portfolio").fetchall()
            self.assertEqual(len(records), 160)
            for r in records:
                self.assertTrue(r["email"].endswith("@example.test"))
                self.assertTrue(r["national_id"].startswith("TEST-ID-"))
                self.assertRegex(r["masked"], r"^•••• •••• •••• [0-9]{4}$")
                self.assertGreaterEqual(r["available"], 0)
        self.assertEqual(
            self.client.get("/api/dashboard").json["stats"]["customers"], 160
        )
        get = self.client.get
        self.assertEqual(get("/api/customers?q=Avery").json["total"], 10)
        pages = [get(f"/api/customers?page={n}").json["items"] for n in range(1, 17)]
        self.assertTrue(all(len(page) == 10 for page in pages))
        self.assertEqual(
            [item["name"] for page in pages for item in page],
            sorted(record["name"] for record in records),
        )
        self.assertEqual(get("/api/customers?page=-1").status_code, 400)
        self.assertEqual(get("/api/customers?status=bad").status_code, 400)
        self.assertEqual(get("/api/customers/bad").status_code, 404)
        self.assertTrue(
            all(
                r["status"] == "Active"
                for r in get("/api/customers?status=Active").json["items"]
            )
        )

    def test_profile_and_audit(self):
        self.login()
        path = "/api/customers/NC-1001"
        for status, code in [("bad", 400), ("Frozen", 200)]:
            self.assertEqual(
                self.client.patch(
                    path, json=dict(status=status), headers=HEADERS
                ).status_code,
                code,
            )
        self.assertEqual(self.client.get(path).json["customer"]["status"], "Frozen")
        actions = self.client.get("/api/audit").json["items"]
        self.assertEqual(actions[0]["action"], "Profile opened")
        self.assertEqual(actions[1]["target"], "NC-1001")

    @patch("app.urlopen", side_effect=OSError)
    def test_soc_offline(self, send):
        app.config["FORWARD"] = True
        self.login()
        self.assertTrue(send.called)
        self.assertNotIn(LOGIN["password"].encode(), send.call_args.args[0].data)
        self.assertEqual(self.client.get("/api/audit").json["total"], 1)

    def test_totals_and_daily_series(self):
        self.login()
        result = self.client.get("/api/dashboard").json
        with app.app_context():
            conn = db()
            self.assertEqual(conn.execute("PRAGMA integrity_check").fetchone()[0], "ok")
            self.assertEqual(
                result["stats"]["customers"],
                conn.execute("SELECT count(*) FROM customers").fetchone()[0],
            )
            for status in ("Active", "Pending", "Frozen"):
                count = conn.execute(
                    "SELECT count(*) FROM cards c JOIN accounts a ON c.account=a.number WHERE a.status=?",
                    (status,),
                ).fetchone()[0]
                self.assertEqual(result["stats"][status.lower()], count)
            totals = {}
            for row in conn.execute(
                "SELECT posted,amount FROM transactions ORDER BY posted"
            ):
                day = row[0][:10]
                item = totals.setdefault(day, dict(day=day, volume=0, purchases=0))
                item["volume"] += row[1]
                item["purchases"] += 1
            self.assertEqual(result["daily"], list(totals.values()))
            self.assertEqual(
                [r["posted"] for r in result["recent"]],
                [
                    r[0]
                    for r in conn.execute(
                        "SELECT posted FROM transactions ORDER BY posted DESC LIMIT 7"
                    )
                ],
            )

    def test_profile_persistence(self):
        import sqlite3

        self.login()
        path = "/api/customers/NC-1001"
        original = self.client.get(path).json
        for status in ["Frozen", "Pending", "Active"]:
            self.assertEqual(
                self.client.patch(
                    path, json={"status": status}, headers=HEADERS
                ).status_code,
                200,
            )
            record = self.client.get(path).json
            self.assertEqual(record["transactions"], original["transactions"])
            c = record["customer"]
            self.assertEqual(
                c["available"],
                c["credit_limit"] - sum(t["amount"] for t in record["transactions"]),
            )
            with sqlite3.connect(app.config["DATABASE"]) as fresh:
                persisted = fresh.execute(
                    "SELECT status,masked FROM accounts JOIN cards ON account=number WHERE customer='NC-1001'"
                ).fetchone()
                self.assertEqual(persisted, (status, c["masked"]))
            fresh.close()
            self.assertEqual(
                self.client.get("/api/customers?q=NC-1001&status=" + status).json[
                    "total"
                ],
                1,
            )

    def test_session_and_write_guards(self):
        self.login()
        token = self.client.get_cookie("nova").value
        path = "/api/customers/NC-1001"
        for headers in [{}, dict(HEADERS, Origin="https://example.test")]:
            self.assertEqual(
                self.client.patch(
                    path, json={"status": "Frozen"}, headers=headers
                ).status_code,
                403,
            )
        self.client.post("/api/logout", headers=HEADERS)
        self.client.set_cookie("nova", token)
        self.assertEqual(self.client.get(path).status_code, 401)
        self.login()
        actions = [r["action"] for r in self.client.get("/api/audit").json["items"]]
        self.assertEqual(
            actions, ["Signed in", "Access denied", "Signed out", "Signed in"]
        )

    @patch("app.urlopen")
    def test_event_contract(self, send):
        import json

        app.config["FORWARD"] = True
        self.login()
        self.client.get("/api/customers/NC-1001")
        req = send.call_args.args[0]
        self.assertEqual(req.full_url, "http://127.0.0.1:8000/event")
        self.assertEqual(req.get_method(), "POST")
        event = json.loads(req.data)
        self.assertEqual(
            set(event),
            {"timestamp", "attacker_ip", "event_type", "command", "target_asset"},
        )
        self.assertEqual(event["command"], "NovaCredit Profile opened")
        self.assertEqual(event["target_asset"], "NC-1001")
        self.assertEqual(event["event_type"], "COMMAND")
        self.assertNotIn(LOGIN["password"], str(event))

    def test_existing_database_ignores_seed_password(self):
        from app import initialize

        with app.app_context(), patch.dict("os.environ", NOVA_PASSWORD="x"):
            initialize()
        self.login()

    def test_reject_unusable_first_password(self):
        from app import initialize
        import os

        app.config["DATABASE"] += ".empty"
        with app.app_context():
            for bad in (
                "x",
                " " * 14,
                secrets.token_urlsafe(125),
                secrets.token_urlsafe(12) + "\n",
            ):
                with patch.dict(os.environ, NOVA_PASSWORD=bad), self.assertRaises(
                    SystemExit
                ):
                    initialize()
                self.assertIsNone(
                    db()
                    .execute("SELECT 1 FROM sqlite_master WHERE name='users'")
                    .fetchone()
                )
            with patch.dict(os.environ, NOVA_PASSWORD=LOGIN["password"]):
                initialize()
        self.login()

    def test_local_password_recovery(self):
        from app import initialize

        self.login()
        new = secrets.token_urlsafe(24)
        with app.app_context(), patch("app.getpass.getpass", side_effect=[new, new]):
            initialize(reset=True)
            self.assertEqual(
                db().execute("SELECT count(*) FROM customers").fetchone()[0], 160
            )
            self.assertEqual(
                db().execute("SELECT count(*) FROM transactions").fetchone()[0], 2053
            )
            self.assertEqual(
                db()
                .execute("SELECT action FROM audit ORDER BY id DESC LIMIT 1")
                .fetchone()[0],
                "Local password reset",
            )
        self.assertEqual(self.client.get("/api/dashboard").status_code, 401)
        self.assertEqual(
            self.client.post("/api/login", json=LOGIN, headers=HEADERS).status_code, 401
        )
        self.assertEqual(
            self.client.post(
                "/api/login", json=dict(LOGIN, password=new), headers=HEADERS
            ).status_code,
            200,
        )
        self.assertEqual(self.client.get("/api/dashboard").status_code, 200)

    def test_recovery_errors_leave_database_untouched(self):
        from app import initialize
        import os

        with app.app_context(), patch(
            "app.getpass.getpass",
            side_effect=[secrets.token_urlsafe(20), secrets.token_urlsafe(20)],
        ), self.assertRaises(SystemExit):
            initialize(reset=True)
        self.login()
        app.config["DATABASE"] += ".missing"
        with app.app_context(), self.assertRaises(SystemExit):
            initialize(reset=True)
        self.assertFalse(os.path.exists(app.config["DATABASE"]))
