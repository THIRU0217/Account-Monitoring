import threading
from conftest import login

INV = {"docType": "invoice", "billType": "gst", "mode": "sqft", "customer": "Test Client", "phone": "9876543210", "gst": 18, "discount": 0,
       "advance": 1000, "date": "2026-12-10",
       "lines": [{"desc": "16/MM-8/4-2/MM EB", "pdesc": "Walnut", "h": "7", "w": "4", "qty": "2", "rate": "120"}, {"desc": "", "h": "", "w": "", "qty": "", "rate": ""}]}


def test_auth(client, admin):
    assert client.get("/api/bootstrap").status_code == 401
    assert client.post("/api/auth/login", json={"username": "admin", "password": "nope"}).status_code == 401
    r = client.get("/api/auth/me", headers=admin)
    assert r.json()["role"] == "admin"


def test_bootstrap_defaults(client, admin):
    d = client.get("/api/bootstrap", headers=admin).json()
    assert d["settings"]["phone"] == "7200111006" and len(d["items"]) == 8 and len(d["jobs"]) == 4
    assert d["nextNo"] == 1 and d["invoices"] == []


def test_invoice_flow(client, admin, staff):
    r = client.post("/api/invoices", json=INV, headers=staff)
    assert r.status_code == 201, r.text
    inv = r.json()
    assert inv["no"] == "JW-0001" and len(inv["lines"]) == 1 and inv["payments"][0]["amount"] == 1000 and inv["createdBy"] == "ravi"
    # total = 7*4*2*120 = 6720 *1.18 = 7929.60 ; paid 1000
    assert client.post("/api/invoices/JW-0001/payments", json={"amount": 9000}, headers=staff).status_code == 400
    r = client.post("/api/invoices/JW-0001/payments", json={"amount": 2000}, headers=staff)
    assert sum(p["amount"] for p in r.json()["payments"]) == 3000
    assert client.post("/api/invoices/JW-0001/reminders", headers=staff).json()["reminders"]
    assert client.patch("/api/invoices/JW-0001", json={"phone": "98765 00000"}, headers=staff).json()["phone"] == "98765 00000"
    assert client.delete("/api/invoices/JW-0001", headers=staff).status_code == 403


def test_validation(client, staff):
    bad = {**INV, "customer": ""}
    assert client.post("/api/invoices", json=bad, headers=staff).status_code == 422
    empty = {**INV, "lines": [{"desc": "x", "h": 0, "w": 0, "qty": 0, "rate": 0}]}
    assert client.post("/api/invoices", json=empty, headers=staff).status_code == 400


def test_proforma_convert(client, staff):
    pro = client.post("/api/invoices", json={**INV, "docType": "proforma", "mode": "item", "billType": "nongst", "advance": 0,
                      "lines": [{"desc": "Wardrobe", "qty": 1, "rate": 12000}]}, headers=staff).json()
    assert pro["no"] == "PF-0001" and pro["docType"] == "proforma"
    c = client.post("/api/invoices/PF-0001/convert", headers=staff).json()
    assert c["docType"] == "invoice" and c["no"] == "JW-0002" and c["proformaNo"] == "PF-0001"
    assert client.post("/api/invoices/JW-0002/convert", headers=staff).status_code == 400


def test_admin_only(client, admin, staff):
    t = {"type": "month", "start": "2026-12-01", "end": "2026-12-31", "revenue": 200000, "profit": 0}
    assert client.put("/api/targets", json=t, headers=staff).status_code == 403
    assert client.put("/api/targets", json=t, headers=admin).json()["revenue"] == 200000
    assert client.put("/api/targets", json={**t, "revenue": 250000}, headers=admin).json()["revenue"] == 250000
    assert len(client.get("/api/bootstrap", headers=admin).json()["targets"]) == 1
    assert client.put("/api/targets", json={**t, "revenue": 0}, headers=admin).status_code == 200
    assert client.get("/api/bootstrap", headers=admin).json()["targets"] == []
    assert client.patch("/api/settings", json={"company": "X"}, headers=staff).status_code == 403
    assert client.patch("/api/settings", json={"company": "MAS Interior Factory", "bogus": 1}, headers=admin).status_code == 200
    assert client.get("/api/users", headers=staff).status_code == 403


def test_expense_and_version(client, admin, staff):
    v1 = client.get("/api/version", headers=staff).json()["version"]
    e = client.post("/api/expenses", json={"date": "2026-12-05", "cat": "Rent", "amount": 15000}, headers=staff).json()
    assert client.get("/api/version", headers=staff).json()["version"] > v1
    assert client.delete(f"/api/expenses/{e['id']}", headers=staff).status_code == 403
    assert client.delete(f"/api/expenses/{e['id']}", headers=admin).status_code == 200


def test_unique_numbers_under_concurrency(client, staff):
    results, errs = [], []
    def go():
        r = client.post("/api/invoices", json={**INV, "advance": 0}, headers=staff)
        (results if r.status_code == 201 else errs).append(r.json().get("no") or r.text)
    ts = [threading.Thread(target=go) for _ in range(12)]
    [t.start() for t in ts]; [t.join() for t in ts]
    assert not errs, errs
    assert len(set(results)) == 12


def test_backup_roundtrip_and_legacy_restore(client, admin):
    b = client.get("/api/backup", headers=admin)
    data = b.json()
    n = len(data["invoices"])
    assert n >= 14 and "payments" in data["invoices"][0]
    # restore the same file -> identical counts, numbers continue after the highest
    assert client.post("/api/backup/restore", json=data, headers=admin).json()["invoices"] == n
    d2 = client.get("/api/bootstrap", headers=admin).json()
    assert len(d2["invoices"]) == n and d2["nextNo"] > 13
    # legacy file from the old single-file app (has adminPin, no ids, payments without ids)
    legacy = {"invoices": [{"no": "JW-0005", "date": "2026-11-02", "customer": "Old Client", "mode": "sqft", "gst": 18, "discount": 0,
              "lines": [{"desc": "A", "h": 2, "w": 3, "qty": 1, "rate": 50}], "payments": [{"date": "2026-11-03", "amount": 100}]}],
              "expenses": [{"id": "x1", "date": "2026-11-05", "cat": "Rent", "amount": 5000}], "targets": [], "settings": {"adminPin": "1234", "company": "MAS Interior Factory"},
              "nextNo": 6, "nextProNo": 1}
    assert client.post("/api/backup/restore", json=legacy, headers=admin).json()["invoices"] == 1
    d3 = client.get("/api/bootstrap", headers=admin).json()
    assert d3["invoices"][0]["customer"] == "Old Client" and d3["nextNo"] == 6 and "adminPin" not in d3["settings"]
    # a corrupt file changes nothing
    r = client.post("/api/backup/restore", json={"invoices": [{"no": "Z1", "date": "garbage"}]}, headers=admin)
    assert r.status_code == 400
    assert len(client.get("/api/bootstrap", headers=admin).json()["invoices"]) == 1


def test_users_and_password(client, admin):
    assert client.post("/api/users", json={"username": "ravi", "password": "StaffPass#1"}, headers=admin).status_code == 409
    u = client.get("/api/users", headers=admin).json()
    me = [x for x in u if x["username"] == "admin"][0]
    assert client.patch(f"/api/users/{me['id']}", json={"active": False}, headers=admin).status_code == 400
    # a separate account is used for the password change, because it ends that account's old tokens
    assert client.post("/api/users", json={"username": "pwuser", "password": "OldPass#12345"}, headers=admin).status_code == 201
    h = login(client, "pwuser", "OldPass#12345")
    r = client.post("/api/auth/change-password", json={"current": "OldPass#12345", "new": "NewPass#12345"}, headers=h)
    assert r.status_code == 200
    login(client, "pwuser", "NewPass#12345")
    from app import security
    security._fails.clear()
    for _ in range(9):
        client.post("/api/auth/login", json={"username": "ghost", "password": "x"})
    assert client.post("/api/auth/login", json={"username": "ghost", "password": "x"}).status_code == 429
    security._fails.clear()


def test_area_text_is_forgiven(client, admin):
    """A client typed 'Nil' in the Sq.ft box and Save failed with 'Input should be a valid number'."""
    h = admin
    for typed, want in [("Nil", 0), ("1,200", 1200), ("120 sq.ft", 120), ("", 0), (45.5, 45.5)]:
        body = {"customer": "Area Test", "mode": "item", "lines": [{"desc": "Door", "qty": 1, "rate": 100, "area": typed}]}
        r = client.post("/api/invoices", json=body, headers=h)
        assert r.status_code == 201, (typed, r.text)
        assert r.json()["lines"][0]["area"] == want


def _inv(**kw):
    b = {"customer": "Edge", "mode": "item", "lines": [{"desc": "Door", "qty": 1, "rate": 100}]}
    b.update(kw)
    return b


def test_typed_numbers_are_understood(client, admin):
    r = client.post("/api/invoices", json=_inv(lines=[{"desc": "D", "qty": "2", "rate": "₹1,500"}], gst="18%", offer="10%", advance="1,000"), headers=admin)
    assert r.status_code == 201, r.text
    j = r.json()
    assert j["lines"][0]["rate"] == 1500 and j["gst"] == 18


def test_bad_input_is_refused(client, admin):
    import datetime as dt
    far = (dt.date.today() + dt.timedelta(days=400)).isoformat()
    bad = [
        _inv(lines=[{"desc": "D", "qty": "two", "rate": 5}]),
        _inv(lines=[{"desc": "D", "qty": 1, "rate": -5}]),
        _inv(customer="   "),
        _inv(advance=999999),
        _inv(gst=500),
        _inv(lines=[{"desc": "D", "qty": 1, "rate": 1e30}]),
        _inv(date="2099-01-01"),
        _inv(date=far),
        _inv(lines=[{"desc": "  ", "qty": 1, "rate": 100}]),
    ]
    for b in bad:
        r = client.post("/api/invoices", json=b, headers=admin)
        assert r.status_code in (400, 422), (b, r.status_code)
    assert client.post("/api/invoices", json=_inv(advance=100), headers=admin).status_code == 201  # advance equal to total is fine


def test_factory_and_interior_bills(client, admin, staff):
    fac = client.post("/api/invoices", headers=staff, json={"customer": "F", "mode": "factory", "billType": "nongst", "lines": [{"desc": "Cut", "area": 100, "rate": 50, "qty": 7}]})
    assert fac.status_code == 201 and fac.json()["mode"] == "factory", fac.text
    pay = client.post(f"/api/invoices/{fac.json()['no']}/payments", json={"amount": 9999}, headers=staff)
    assert pay.status_code != 200 or sum(p["amount"] for p in pay.json()["payments"]) <= 5000  # priced on sq.ft, qty ignored
    ok = client.post("/api/invoices", headers=admin, json={"customer": "I", "mode": "interior", "billType": "nongst", "advance": 2400,
                     "lines": [{"desc": "Wardrobe", "h": 2, "w": 3, "qty": 2, "rate": 200}]})
    assert ok.status_code == 201, ok.text  # 2 x 3 x 2 x 200 = 2400, so the advance equals the total
    fixed = client.post("/api/invoices", headers=admin, json={"customer": "I", "mode": "interior", "billType": "nongst", "advance": 3000, "lines": [{"desc": "Transport", "qty": 1, "rate": 3000}]})
    assert fixed.status_code == 201, fixed.text
    for mode, line in [("interior", {"desc": "x", "h": 2, "qty": 1, "rate": 5}), ("factory", {"desc": "x", "rate": 5})]:
        r = client.post("/api/invoices", headers=admin, json={"customer": "B", "mode": mode, "lines": [line, {"desc": "y", "h": 1, "w": 1, "area": 1, "qty": 1, "rate": 5}]})
        assert r.status_code == 400, (mode, r.text)


def test_partner_shares_are_admin_only(client, admin, staff):
    shares = client.get("/api/bootstrap", headers=admin).json()["settings"]["partners"]
    assert [(p["name"], p["share"]) for p in shares] == [("A", 35), ("B", 35), ("C", 30)]
    assert "partners" not in client.get("/api/bootstrap", headers=staff).json()["settings"]
    three = [{"name": "A", "share": 50}, {"name": "B", "share": 30}, {"name": "C", "share": 20}]
    assert client.patch("/api/settings", json={"partners": three}, headers=staff).status_code == 403
    assert client.patch("/api/settings", json={"partners": three}, headers=admin).status_code == 200
    bad = [{"name": "A", "share": 90}, {"name": "B", "share": 30}, {"name": "C", "share": 20}]
    assert client.patch("/api/settings", json={"partners": bad}, headers=admin).status_code == 400
