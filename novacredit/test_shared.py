import io
import os
import secrets
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

from app import app, db, initialize
from demo_config import KEY, setup_demo, shared_password, restrict_windows_access


class SharedDemoTest(unittest.TestCase):
    def setUp(self):
        folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.env = folder / ".env"
        self.enterContext(patch("demo_config.ENV_FILE", self.env))
        self.enterContext(patch.dict(os.environ))
        for key in (KEY, "NOVA_PASSWORD"):
            os.environ.pop(key, None)
        app.config.update(
            DATABASE=str(folder / "demo.sqlite3"), TESTING=True, FORWARD=False
        )
        self.client = app.test_client()
        self.password = secrets.token_urlsafe(22)
        self.log = self.enterContext(redirect_stdout(io.StringIO()))

    def start(self, reset=False):
        with app.app_context():
            initialize(reset)

    def configure(self, password):
        with patch("demo_config.getpass", side_effect=[password, password]):
            setup_demo()

    def login(self, password):
        return self.client.post(
            "/api/login",
            json={"email": "team@nova.test", "password": password},
            headers={"X-Nova": "1"},
        ).status_code

    def snapshot(self):
        with app.app_context():
            return {
                table: [tuple(row) for row in db().execute("SELECT * FROM " + table)]
                for table in (
                    "users",
                    "sessions",
                    "customers",
                    "accounts",
                    "cards",
                    "transactions",
                    "audit",
                )
            }

    def test_setup_and_repeat_start(self):
        secret = self.password + " '$" + "{HOME} #\\\\end"
        self.env.write_text("# retained\nOTHER=unchanged", encoding="utf-8")
        self.configure(secret)
        self.assertIn("OTHER=unchanged", self.env.read_text())
        self.assertEqual(shared_password(), secret)
        if os.name != "nt":
            self.assertEqual(self.env.stat().st_mode & 0o777, 0o600)
        self.start()
        self.assertEqual(self.login(secret), 200)
        before = self.snapshot()
        self.start()
        self.assertEqual(before, self.snapshot())
        self.assertEqual(self.client.get("/api/dashboard").status_code, 200)
        self.assertNotIn(secret, self.log.getvalue())
        self.assertNotIn(secret, str(before))
        self.assertEqual(self.client.get("/.env").status_code, 404)

    def test_existing_db_and_rotation(self):
        os.environ["NOVA_PASSWORD"] = self.password
        self.start()
        self.assertEqual(self.login(self.password), 200)
        original = self.snapshot()
        for _ in range(2):
            new = secrets.token_urlsafe(20)
            self.configure(new)
            self.start()
            after = self.snapshot()
            for table in ("customers", "accounts", "cards", "transactions"):
                self.assertEqual(original[table], after[table])
            self.assertEqual(
                after["audit"][: len(original["audit"])], original["audit"]
            )
            self.assertEqual(after["audit"][-1][3], "Shared password synchronized")
            self.assertEqual(after["sessions"], [])
            self.assertEqual(self.client.get("/api/dashboard").status_code, 401)
            self.assertEqual(self.login(self.password), 401)
            self.assertEqual(self.login(new), 200)
            self.assertNotIn(new, self.log.getvalue())
            self.password = new

    def test_process_override_and_fallback(self):
        self.configure(self.password)
        override = secrets.token_urlsafe(22)
        os.environ[KEY] = override
        self.start()
        self.assertEqual(self.login(override), 200)
        with self.assertRaises(SystemExit):
            setup_demo()
        del os.environ[KEY]
        self.start()
        self.assertEqual(self.login(self.password), 200)
        with self.assertRaises(SystemExit):
            self.start(reset=True)
        self.env.unlink()
        self.start()
        self.assertEqual(self.login(self.password), 200)
        with patch("app.getpass.getpass", side_effect=[override, override]):
            self.start(reset=True)
        self.assertEqual(self.login(override), 200)

    def test_invalid_config_fails_closed(self):
        self.configure(self.password)
        self.start()
        before = self.snapshot()
        for bad in ("", "x", secrets.token_urlsafe(140)):
            os.environ[KEY] = bad
            with self.assertRaises(SystemExit):
                self.start()
        self.assertEqual(self.snapshot(), before)

    def test_mismatch_and_failed_save_do_not_replace_file(self):
        self.configure(self.password)
        original = self.env.read_bytes()
        with patch(
            "demo_config.getpass",
            side_effect=[self.password, secrets.token_urlsafe(20)],
        ), self.assertRaises(SystemExit):
            setup_demo()
        with patch(
            "demo_config.os.replace", side_effect=PermissionError
        ), self.assertRaises(SystemExit):
            self.configure(secrets.token_urlsafe(20))
        self.assertEqual(self.env.read_bytes(), original)
        self.assertEqual(list(self.env.parent.glob(".env.*")), [])

    def test_disabled_account_stays_disabled(self):
        self.configure(self.password)
        self.start()
        with app.app_context():
            db().execute("UPDATE users SET role='disabled'")
            db().commit()
        self.configure(secrets.token_urlsafe(20))
        before = self.snapshot()
        with self.assertRaises(SystemExit):
            self.start()
        self.assertEqual(self.snapshot(), before)

    def test_rate_limit_survives_rotation(self):
        self.configure(self.password)
        self.start()
        for _ in range(6):
            self.assertEqual(self.login(secrets.token_urlsafe(16)), 401)
        new = secrets.token_urlsafe(20)
        self.configure(new)
        self.start()
        self.assertEqual(self.login(new), 429)

    def test_windows_acl_command(self):
        with patch.dict(os.environ, SystemRoot="C:/Windows"), patch(
            "demo_config.subprocess.check_output",
            return_value=b'"demo","S-1-5-21-1234"',
        ), patch("demo_config.subprocess.run") as run:
            restrict_windows_access("file")
            self.assertEqual(
                run.call_args.args[0][1:],
                ["file", "/inheritance:r", "/grant:r", "*S-1-5-21-1234:F"],
            )
            self.assertTrue(run.call_args.kwargs["check"])
