import pytest
from conftest import login

from app import security
from test_security import LINE, make_user


@pytest.fixture(autouse=True)
def fresh_throttle():
    security._fails.clear()
    yield
    security._fails.clear()


def seed(client, admin):
    """Invoices and expenses in Jan, Feb and Mar 2024 (a year no other test uses)."""
    clear(client, admin, start="2024-01-01", end="2024-12-31", dryRun=False)  # every test starts from an empty 2024
    users = [u["username"] for u in client.get("/api/users", headers=admin).json()]
    staff = login(client, "clr_staff", "StaffPass#1") if "clr_staff" in users else make_user(client, admin, "clr_staff")
    nos = {}
    for month in (1, 2, 3):
        r = client.post("/api/invoices", json={"customer": f"Clear {month}", "billType": "nongst", "gst": 0, "date": f"2024-0{month}-15", "advance": 100,
                                               "lines": [{**LINE, "rate": 100 * month}]}, headers=staff)  # 600 x month
        assert r.status_code == 201, r.text
        nos[month] = r.json()["no"]
        client.post("/api/expenses", json={"date": f"2024-0{month}-20", "cat": "Rent", "desc": "clear-test", "amount": 10 * month}, headers=staff)
    client.post("/api/invoices", json={"customer": "Pro", "docType": "proforma", "billType": "nongst", "gst": 0, "date": "2024-02-01", "lines": [LINE]}, headers=staff)
    client.post(f"/api/invoices/{nos[2]}/reminders", headers=staff)
    return staff, nos


def clear(client, admin, **body):
    return client.post("/api/admin/clear-range", json=body, headers=admin)


def present(client, admin):
    d = client.get("/api/bootstrap", headers=admin).json()
    return {i["no"] for i in d["invoices"]}, [e for e in d["expenses"] if e["desc"] == "clear-test"], d["nextNo"]


def test_preview_changes_nothing_and_reports_the_amounts(client, admin):
    _, nos = seed(client, admin)
    before = present(client, admin)
    r = clear(client, admin, start="2024-02-01", end="2024-02-29")
    assert r.status_code == 200
    j = r.json()
    assert j["dryRun"] is True and j["invoices"] == 1 and j["proformas"] == 1 and j["billed"] == 1200 and j["payments"] == 1 and j["paid"] == 100
    assert j["reminders"] == 1 and j["expenses"] == 1 and j["expenseTotal"] == 20 and j["targets"] == 0
    assert {s["no"] for s in j["sample"]} >= {nos[2]}
    assert present(client, admin) == before


def test_clearing_a_range_removes_only_that_range_and_keeps_numbering(client, admin):
    _, nos = seed(client, admin)
    _, _, next_before = present(client, admin)
    r = clear(client, admin, start="2024-02-01", end="2024-02-29", dryRun=False)
    assert r.status_code == 200 and r.json()["invoices"] == 1
    have, expenses, next_after = present(client, admin)
    assert nos[1] in have and nos[3] in have and nos[2] not in have
    assert sorted(e["amount"] for e in expenses) == [10, 30]
    assert next_after == next_before  # a cleared number is never handed out again
    entry = next(x for x in client.get("/api/audit", params={"action": "data.clear_range"}, headers=admin).json()["items"])
    assert entry["user"] == "admin" and entry["ref"] == "2024-02-01..2024-02-29" and "1 invoices" in entry["detail"] and "1 expenses" in entry["detail"]


def test_choosing_only_expenses_keeps_the_invoices(client, admin):
    _, nos = seed(client, admin)
    clear(client, admin, start="2024-01-01", end="2024-03-31", invoices=False, dryRun=False)
    have, expenses, _ = present(client, admin)
    assert set(nos.values()) <= have and expenses == []


def test_targets_inside_the_range(client, admin):
    client.put("/api/targets", json={"type": "month", "start": "2023-05-01", "end": "2023-05-31", "revenue": 1000}, headers=admin)
    client.put("/api/targets", json={"type": "month", "start": "2023-06-01", "end": "2023-06-30", "revenue": 1000}, headers=admin)
    assert clear(client, admin, start="2023-05-01", end="2023-05-31", invoices=False, expenses=False, targets=True).json()["targets"] == 1
    clear(client, admin, start="2023-05-15", end="2023-06-30", invoices=False, expenses=False, targets=True, dryRun=False)  # May starts before the range, so only June goes
    starts = {t["start"] for t in client.get("/api/bootstrap", headers=admin).json()["targets"]}
    assert "2023-05-01" in starts and "2023-06-01" not in starts


def test_checks_and_permissions(client, admin):
    staff = make_user(client, admin, "clr_staff2")
    assert clear(client, admin, start="2024-03-01", end="2024-02-01").status_code == 400
    assert clear(client, admin, start="2024-01-01", end="2024-02-01", invoices=False, expenses=False).status_code == 400
    assert client.post("/api/admin/clear-range", json={"start": "2024-01-01", "end": "2024-02-01", "dryRun": False}, headers=staff).status_code == 403
    assert client.post("/api/admin/clear-range", json={"start": "2024-01-01", "end": "2024-02-01"}).status_code == 401
    assert client.post("/api/admin/clear-range", json={"start": "bad", "end": "2024-02-01"}, headers=admin).status_code == 422
