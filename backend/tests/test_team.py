import pytest

from app import security
from app.core import today
from app.db import SessionLocal
from app.models import AuditLog
from test_security import LINE, make_user, user_id

RANGE = {"from": "2025-03-01", "to": "2025-03-31"}


@pytest.fixture(autouse=True)
def fresh_throttle():
    security._fails.clear()
    yield
    security._fails.clear()


def inv(client, who, date, rate=100, advance=0, doc="invoice"):
    body = {"customer": "Team test", "billType": "nongst", "gst": 0, "date": date, "docType": doc, "advance": advance, "lines": [{**LINE, "rate": rate}]}
    r = client.post("/api/invoices", json=body, headers=who)
    assert r.status_code == 201, r.text
    return r.json()


def team(client, admin, **q):
    r = client.get("/api/admin/team-activity", params=q, headers=admin)
    assert r.status_code == 200, r.text
    return {u["username"]: u for u in r.json()["users"]}, r.json()


def test_per_user_totals_for_a_date_range(client, admin):
    a, b = make_user(client, admin, "tm_a"), make_user(client, admin, "tm_b")
    a1 = inv(client, a, "2025-03-10", rate=100, advance=100)      # 6 sq.ft x 100 = 600
    inv(client, a, "2025-03-12", rate=200)                         # 1200
    inv(client, a, "2025-02-27", rate=900)                         # before the range
    assert client.post(f"/api/invoices/{a1['no']}/payments", json={"amount": 300, "date": "2025-03-11"}, headers=b).status_code == 200
    assert client.post(f"/api/invoices/{a1['no']}/payments", json={"amount": 50, "date": "2025-04-02"}, headers=b).status_code == 200  # after the range
    assert client.post(f"/api/invoices/{a1['no']}/reminders", headers=b).status_code == 200  # logged today, not in March 2025
    for date, amt in (("2025-03-11", 50), ("2025-04-20", 70)):
        assert client.post("/api/expenses", json={"date": date, "cat": "Rent", "amount": amt}, headers=b).status_code == 201

    users, body = team(client, admin, **RANGE)
    assert (users["tm_a"]["invoices"], users["tm_a"]["billed"]) == (2, 1800)
    assert (users["tm_a"]["payments"], users["tm_a"]["collected"]) == (1, 100)  # the advance, dated with the invoice
    assert (users["tm_b"]["invoices"], users["tm_b"]["payments"], users["tm_b"]["collected"]) == (0, 1, 300)
    assert (users["tm_b"]["expenses"], users["tm_b"]["expenseTotal"], users["tm_b"]["reminders"]) == (1, 50, 0)
    assert users["tm_a"]["role"] == "staff" and users["tm_a"]["active"] is True and users["tm_a"]["lastLogin"] and users["tm_a"]["lastActivity"]
    assert body["totals"]["billed"] >= 1800 and body["from"] == "2025-03-01"
    assert team(client, admin, **{"from": "2025-03-01", "to": "2025-04-30"})[0]["tm_b"]["expenseTotal"] == 120
    assert team(client, admin, **{"from": str(today()), "to": str(today())})[0]["tm_b"]["reminders"] == 1


def test_proforma_conversions_are_counted_for_the_person_who_converted(client, admin):
    a, b = make_user(client, admin, "tm_pro_a"), make_user(client, admin, "tm_pro_b")
    pro = inv(client, a, str(today()), doc="proforma")
    assert client.post(f"/api/invoices/{pro['no']}/convert", headers=b).status_code == 200
    users, _ = team(client, admin, **{"from": str(today()), "to": str(today())})
    assert users["tm_pro_b"]["converted"] == 1 and users["tm_pro_a"]["converted"] == 0


def test_disabled_users_appear_only_with_activity_and_quiet_active_users_show_zeros(client, admin):
    c, _ = make_user(client, admin, "tm_c"), make_user(client, admin, "tm_d")
    make_user(client, admin, "tm_e")
    client.post("/api/expenses", json={"date": "2025-03-05", "cat": "Rent", "amount": 5}, headers=c)
    for name in ("tm_c", "tm_d"):
        client.patch(f"/api/users/{user_id(client, admin, name)}", json={"active": False}, headers=admin)
    users, _ = team(client, admin, **RANGE)
    assert users["tm_c"]["active"] is False and users["tm_c"]["expenses"] == 1
    assert "tm_d" not in users
    assert users["tm_e"]["invoices"] == 0 and users["tm_e"]["active"] is True


def test_dates_are_checked(client, admin):
    assert client.get("/api/admin/team-activity", params={"from": "2025-04-01", "to": "2025-03-01"}, headers=admin).status_code == 400
    assert client.get("/api/admin/team-activity", params={"from": "nonsense"}, headers=admin).status_code == 422
    assert client.get("/api/admin/team-activity", headers=admin).status_code == 200  # defaults to this month


def test_audit_filters_and_paging(client, admin):
    with SessionLocal() as db:
        for n in range(210):
            db.add(AuditLog(username="bulk_user", action="bulk.test" if n % 2 else "bulk.other", ref=str(n)))
        db.commit()

    def get(**q):
        r = client.get("/api/audit", params=q, headers=admin)
        assert r.status_code == 200, r.text
        return r.json()

    page = get(user="bulk_user", limit=500)  # asked for more than the cap
    assert page["total"] == 210 and len(page["items"]) == 200
    assert all(x["user"] == "bulk_user" for x in page["items"])
    rest = get(user="bulk_user", offset=200, limit=200)
    assert len(rest["items"]) == 10 and rest["items"][0]["ref"] not in {x["ref"] for x in page["items"]}  # no overlap, nothing lost
    assert get(user="bulk_user", action="bulk.test")["total"] == 105
    assert "bulk.test" in get()["actions"]
    assert get(user="bulk_user", **{"from": str(today()), "to": str(today())})["total"] == 210
    assert get(user="bulk_user", **{"from": "2020-01-01", "to": "2020-01-31"})["total"] == 0
    assert get(user="nobody_at_all")["items"] == []
    assert get(limit=3)["items"][0]["ts"] >= get(limit=3)["items"][-1]["ts"]  # newest first
    assert client.get("/api/audit", params={"limit": 0}, headers=admin).status_code == 422


def test_staff_cannot_see_team_activity_or_the_log(client, admin):
    s = make_user(client, admin, "tm_staff")
    assert client.get("/api/admin/team-activity", headers=s).status_code == 403
    assert client.get("/api/audit", headers=s).status_code == 403
    assert client.get("/api/admin/team-activity").status_code == 401
