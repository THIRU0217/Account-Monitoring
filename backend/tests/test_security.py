import pytest
from conftest import login

from app import excel, security

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
LINE = {"desc": "Panel", "h": 2, "w": 3, "qty": 1, "rate": 100}


@pytest.fixture(autouse=True)
def fresh_throttle():
    security._fails.clear()
    yield
    security._fails.clear()


def make_user(client, admin, name, pw="StaffPass#1", role="staff"):
    assert client.post("/api/users", json={"username": name, "password": pw, "role": role}, headers=admin).status_code == 201
    return login(client, name, pw)


def user_id(client, admin, name):
    return next(u["id"] for u in client.get("/api/users", headers=admin).json() if u["username"] == name)


def data(client, admin):
    return client.get("/api/bootstrap", headers=admin).json()


def test_backup_restore_keeps_creators(client, admin):
    a, b = make_user(client, admin, "cr_anu"), make_user(client, admin, "cr_bala")
    inv = client.post("/api/invoices", json={"customer": "Creators", "gst": 0, "billType": "nongst", "lines": [LINE], "advance": 100}, headers=a).json()
    assert client.post(f"/api/invoices/{inv['no']}/payments", json={"amount": 50}, headers=b).status_code == 200
    assert client.post(f"/api/invoices/{inv['no']}/reminders", headers=b).status_code == 200
    assert client.post("/api/expenses", json={"date": "2026-12-01", "cat": "Rent", "desc": "creators", "amount": 10}, headers=b).status_code == 201

    def who(d):
        i = next(x for x in d["invoices"] if x["no"] == inv["no"])
        e = next(x for x in d["expenses"] if x["desc"] == "creators")
        return i["createdBy"], [p["createdBy"] for p in i["payments"]], [r["sentBy"] for r in i["reminders"]], e["createdBy"]

    before = who(data(client, admin))
    assert before == ("cr_anu", ["cr_anu", "cr_bala"], ["cr_bala"], "cr_bala")
    backup = client.get("/api/backup", headers=admin).json()
    assert client.post("/api/backup/restore", json=backup, headers=admin).status_code == 200
    assert who(data(client, admin)) == before


def test_old_backup_without_creators_uses_the_admin(client, admin):
    old = {"invoices": [{"no": "OLD-1", "date": "2026-10-01", "customer": "Old", "gst": 0, "lines": [{"desc": "A", "h": 1, "w": 1, "qty": 1, "rate": 10}],
                         "payments": [{"date": "2026-10-02", "amount": 5}], "reminders": [{"date": "2026-10-03"}]}],
           "expenses": [{"date": "2026-10-01", "cat": "Rent", "amount": 1}]}
    assert client.post("/api/backup/restore", json=old, headers=admin).status_code == 200
    d = data(client, admin)
    i = d["invoices"][0]
    assert i["createdBy"] == "admin" and i["payments"][0]["createdBy"] == "admin" and i["reminders"][0]["sentBy"] == "admin" and d["expenses"][0]["createdBy"] == "admin"


def test_excel_import_uses_created_by_column(client, admin):
    content = excel.build_workbook({
        "Invoices": [{"no": "XL-1", "date": "01-12-2026", "customer": "c", "qty": 1, "rate": 500, "by": "meena"},
                     {"no": "XL-2", "date": "01-12-2026", "customer": "c", "qty": 1, "rate": 500}],
        "Payments": [{"no": "XL-1", "amount": 100, "by": "meena"}, {"no": "XL-2", "amount": 100}],
        "Expenses": [{"date": "01-12-2026", "cat": "Rent", "desc": "xl", "amount": 7, "by": "meena"}]})
    assert client.post("/api/excel/import?dry_run=false", headers=admin, files={"file": ("x.xlsx", content, XLSX)}).json()["ok"]
    d = {i["no"]: i for i in data(client, admin)["invoices"]}
    assert d["XL-1"]["createdBy"] == "meena" and d["XL-1"]["payments"][0]["createdBy"] == "meena"
    assert d["XL-2"]["createdBy"] == "admin" and d["XL-2"]["payments"][0]["createdBy"] == "admin"
    assert next(e for e in data(client, admin)["expenses"] if e["desc"] == "xl")["createdBy"] == "meena"


def test_tokens_end_on_password_reset_change_and_disable(client, admin):
    h = make_user(client, admin, "tok_a")
    uid = user_id(client, admin, "tok_a")
    assert client.get("/api/bootstrap", headers=h).status_code == 200
    assert client.patch(f"/api/users/{uid}", json={"password": "Reset#Pass123"}, headers=admin).status_code == 200
    assert client.get("/api/auth/me", headers=h).status_code == 401  # reset ended the old login

    h2 = login(client, "tok_a", "Reset#Pass123")  # temporary password: must change it first
    r = client.post("/api/auth/change-password", json={"current": "Reset#Pass123", "new": "Mine#Pass1234"}, headers=h2)
    assert r.status_code == 200
    assert client.get("/api/auth/me", headers=h2).status_code == 401  # the token used for the change is replaced
    h3 = {"Authorization": f"Bearer {r.json()['token']}"}
    assert client.get("/api/bootstrap", headers=h3).status_code == 200

    assert client.patch(f"/api/users/{uid}", json={"active": False}, headers=admin).status_code == 200
    assert client.get("/api/auth/me", headers=h3).status_code == 401
    assert client.patch(f"/api/users/{uid}", json={"active": True}, headers=admin).status_code == 200
    assert client.get("/api/auth/me", headers=h3).status_code == 401  # enabling again does not bring the old token back
    assert client.get("/api/bootstrap", headers=login(client, "tok_a", "Mine#Pass1234")).status_code == 200


def test_must_change_blocks_everything_but_the_password_change(client, admin):
    make_user(client, admin, "mc_a")
    uid = user_id(client, admin, "mc_a")
    client.patch(f"/api/users/{uid}", json={"password": "Temp#Pass1234"}, headers=admin)
    h = login(client, "mc_a", "Temp#Pass1234")
    for path in ("/api/bootstrap", "/api/version"):
        r = client.get(path, headers=h)
        assert r.status_code == 403 and r.json()["detail"] == "password_change_required", path
    assert client.post("/api/invoices", json={"customer": "x", "lines": [LINE]}, headers=h).status_code == 403
    assert client.get("/api/auth/me", headers=h).json()["mustChange"] is True
    assert client.get("/api/health").status_code == 200
    r = client.post("/api/auth/change-password", json={"current": "Temp#Pass1234", "new": "Mine#Pass1234"}, headers=h)
    assert r.status_code == 200
    h2 = {"Authorization": f"Bearer {r.json()['token']}"}
    assert client.get("/api/bootstrap", headers=h2).status_code == 200


def test_throttle_trims_the_username_and_limits_each_address(client):
    for _ in range(8):
        assert client.post("/api/auth/login", json={"username": "thr_one", "password": "x"}).status_code == 401
    assert client.post("/api/auth/login", json={"username": "thr_one", "password": "x"}).status_code == 429
    assert client.post("/api/auth/login", json={"username": "thr_one ", "password": "x"}).status_code == 429  # a trailing space is the same account
    assert client.post("/api/auth/login", json={"username": " THR_ONE", "password": "x"}).status_code == 429
    security._fails.clear()
    for n in range(30):  # many different accounts from one address
        assert client.post("/api/auth/login", json={"username": f"spray{n}", "password": "x"}).status_code == 401
    assert client.post("/api/auth/login", json={"username": "someone_new", "password": "x"}).status_code == 429


def test_throttle_forgets_old_keys():
    for n in range(security.MAX_KEYS + 500):
        security.login_failed(f"junk{n}", "1.1.1.1")
    assert len(security._fails) <= security.MAX_KEYS


def test_editing_a_user_bumps_the_data_version(client, admin):
    make_user(client, admin, "ver_a")
    uid = user_id(client, admin, "ver_a")
    v = client.get("/api/version", headers=admin).json()["version"]
    client.patch(f"/api/users/{uid}", json={"fullName": "Changed"}, headers=admin)
    assert client.get("/api/version", headers=admin).json()["version"] == v + 1
