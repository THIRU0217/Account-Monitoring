import pytest
from sqlalchemy import inspect
from conftest import login

from app import security
from app.db import engine
from test_security import LINE, make_user, user_id


@pytest.fixture(autouse=True)
def fresh_throttle():
    security._fails.clear()
    yield
    security._fails.clear()


def rows(client, admin, **q):
    r = client.get("/api/audit", params={"limit": 200, **q}, headers=admin).json()
    return r["items"] if isinstance(r, dict) else r


def test_login_events_never_hold_a_password(client, admin):
    make_user(client, admin, "aud_login", pw="Secret#Pass99")
    client.post("/api/auth/login", json={"username": "aud_login", "password": "WrongSecret#77"})
    client.post("/api/auth/login", json={"username": "nobody_here", "password": "WrongSecret#77"})
    mine = [r for r in rows(client, admin) if r["user"] in ("aud_login", "nobody_here")]
    assert {(r["user"], r["action"]) for r in mine} >= {("aud_login", "login.success"), ("aud_login", "login.fail"), ("nobody_here", "login.fail")}
    assert "Secret#Pass99" not in str(rows(client, admin)) and "WrongSecret#77" not in str(rows(client, admin))
    users = {u["username"]: u for u in client.get("/api/users", headers=admin).json()}
    assert users["aud_login"]["lastLogin"]


def test_invoice_patch_and_reminder_are_logged(client, admin):
    staff = make_user(client, admin, "aud_staff")
    inv = client.post("/api/invoices", json={"customer": "Before Name", "phone": "111", "gst": 0, "billType": "nongst", "lines": [LINE]}, headers=staff).json()
    no = inv["no"]
    assert client.patch(f"/api/invoices/{no}", json={"customer": "After Name", "phone": "111", "address": "New road"}, headers=staff).status_code == 200
    assert client.patch(f"/api/invoices/{no}", json={"phone": "111"}, headers=staff).status_code == 200  # nothing changed: no entry
    assert client.post(f"/api/invoices/{no}/reminders", headers=staff).status_code == 200
    mine = [r for r in rows(client, admin, limit=200) if r["ref"] == no]
    patches = [r for r in mine if r["action"] == "invoice.patch"]
    assert len(patches) == 1 and patches[0]["user"] == "aud_staff"
    assert "customer: 'Before Name' -> 'After Name'" in patches[0]["detail"] and "address: '' -> 'New road'" in patches[0]["detail"] and "phone" not in patches[0]["detail"]
    assert [r["user"] for r in mine if r["action"] == "reminder.send"] == ["aud_staff"]


def test_user_update_lists_fields_but_not_the_password(client, admin):
    make_user(client, admin, "aud_upd")
    uid = user_id(client, admin, "aud_upd")
    client.patch(f"/api/users/{uid}", json={"fullName": "Anu K", "role": "admin", "password": "TopSecret#1234", "active": False}, headers=admin)
    entry = next(r for r in rows(client, admin) if r["action"] == "user.update" and r["ref"] == "aud_upd")
    assert "name '' -> 'Anu K'" in entry["detail"] and "role staff -> admin" in entry["detail"] and "disabled" in entry["detail"] and "password reset" in entry["detail"]
    assert "TopSecret" not in str(rows(client, admin))


def test_indexes_exist(client):
    names = {i["name"] for t in ("audit_log", "invoices", "payments", "expenses") for i in inspect(engine).get_indexes(t)}
    assert {"ix_audit_user_ts", "ix_audit_action_ts", "ix_invoices_created_by", "ix_payments_created_by", "ix_payments_date", "ix_expenses_created_by", "ix_expenses_date"} <= names
