import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from fastapi import HTTPException
from pydantic import ValidationError

from backend import main as api


class QueueApiTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = TemporaryDirectory()
        self.original_db_path = api.DB_PATH
        api.DB_PATH = Path(self.temp_dir.name) / "test-queue.db"
        api.initialize_db()
        with api.database() as db:
            user_id = db.execute(
                "INSERT INTO users(name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)",
                ("Test User", "user@example.com", api.hash_password("password-user"), "user", api.now_iso()),
            ).lastrowid
            admin_id = db.execute(
                "INSERT INTO users(name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)",
                ("Test Admin", "admin@example.com", api.hash_password("password-admin"), "admin", api.now_iso()),
            ).lastrowid
        self.user = {"id": user_id, "name": "Test User", "email": "user@example.com", "role": "user"}
        self.admin = {"id": admin_id, "name": "Test Admin", "email": "admin@example.com", "role": "admin"}

    def tearDown(self):
        api.DB_PATH = self.original_db_path
        self.temp_dir.cleanup()

    def test_user_registration_and_login_issue_session(self):
        registered = api.register(api.RegisterRequest(
            name="New User", email="NEW@example.com", password="safe-password"
        ))
        self.assertEqual(registered["user"]["email"], "new@example.com")
        self.assertEqual(registered["user"]["role"], "user")
        authenticated = api.current_user(f"Bearer {registered['token']}")
        self.assertEqual(authenticated["id"], registered["user"]["id"])

        logged_in = api.login(api.LoginRequest(email="new@example.com", password="safe-password"))
        self.assertEqual(api.current_user(f"Bearer {logged_in['token']}")["role"], "user")

    def test_server_root_reports_that_backend_is_running(self):
        self.assertIn("ishlayapti", api.root()["message"])

    def test_registration_rejects_duplicate_and_login_rejects_wrong_password(self):
        api.register(api.RegisterRequest(name="New User", email="same@example.com", password="safe-password"))
        with self.assertRaises(HTTPException) as duplicate:
            api.register(api.RegisterRequest(name="Other User", email="SAME@example.com", password="safe-password"))
        self.assertEqual(duplicate.exception.status_code, 409)
        with self.assertRaises(HTTPException) as wrong_password:
            api.login(api.LoginRequest(email="same@example.com", password="wrong-password"))
        self.assertEqual(wrong_password.exception.status_code, 401)

    def test_logout_revokes_session(self):
        signed_in = api.register(api.RegisterRequest(
            name="New User", email="logout@example.com", password="safe-password"
        ))
        session_user = api.current_user(f"Bearer {signed_in['token']}")
        api.logout(session_user)
        with self.assertRaises(HTTPException) as revoked:
            api.current_user(f"Bearer {signed_in['token']}")
        self.assertEqual(revoked.exception.status_code, 401)

    def test_non_admin_cannot_use_admin_actions(self):
        with self.assertRaises(HTTPException) as forbidden:
            api.admin_user(self.user)
        self.assertEqual(forbidden.exception.status_code, 403)
        with self.assertRaises(HTTPException) as unauthenticated:
            api.current_user(None)
        self.assertEqual(unauthenticated.exception.status_code, 401)

    def test_user_ticket_creation_is_associated_with_account(self):
        ticket = api.create_ticket(api.TicketRequest(service="bank"), self.user)
        state = api.get_state(self.user)
        self.assertEqual(ticket["number"], "B-001")
        self.assertEqual(state["myTickets"][0]["id"], ticket["id"])

    def test_admin_can_call_and_complete_ticket(self):
        ticket = api.create_ticket(api.TicketRequest(service="bank"), self.user)
        called = api.call_next(self.admin)
        finished = api.finish_ticket(ticket["id"], api.StatusRequest(status="done"), self.admin)
        self.assertEqual(called["status"], "called")
        self.assertEqual(finished["status"], "done")

    def test_only_one_ticket_can_be_called_at_a_time(self):
        api.create_ticket(api.TicketRequest(service="bank"), self.user)
        api.create_ticket(api.TicketRequest(service="clinic"), self.user)
        api.call_next(self.admin)
        with self.assertRaises(HTTPException) as error:
            api.call_next(self.admin)
        self.assertEqual(error.exception.status_code, 409)

    def test_skip_ticket_and_empty_queue(self):
        ticket = api.create_ticket(api.TicketRequest(service="clinic"), self.user)
        api.call_next(self.admin)
        skipped = api.finish_ticket(ticket["id"], api.StatusRequest(status="skipped"), self.admin)
        self.assertEqual(skipped["status"], "skipped")
        with self.assertRaises(HTTPException) as error:
            api.call_next(self.admin)
        self.assertEqual(error.exception.status_code, 404)

    def test_duplicate_finish_and_invalid_service_rejected(self):
        with self.assertRaises(ValidationError):
            api.TicketRequest(service="unknown")
        ticket = api.create_ticket(api.TicketRequest(service="public"), self.user)
        api.call_next(self.admin)
        api.finish_ticket(ticket["id"], api.StatusRequest(status="done"), self.admin)
        with self.assertRaises(HTTPException) as error:
            api.finish_ticket(ticket["id"], api.StatusRequest(status="done"), self.admin)
        self.assertEqual(error.exception.status_code, 404)


if __name__ == "__main__":
    unittest.main()
