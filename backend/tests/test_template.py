import io

from openpyxl import load_workbook
from sqlalchemy import text

from app import excel
from app.db import engine
from app.main import add_missing_columns

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def settings(client, h):
    return client.get("/api/bootstrap", headers=h).json()["settings"]


def invoice(client, h, **kw):
    return client.post("/api/invoices", headers=h, json={"customer": "P", "mode": "item", "billType": "nongst", "lines": [{"desc": "Item", "qty": 1, "rate": 1000}], **kw})


def test_defaults_terms_and_modes(client, admin):
    s = settings(client, admin)
    assert s["terms"].startswith("Terms & Conditions") and "Crafted with Care, Built to Last." in s["terms"]
    assert s["paymentModes"][:3] == ["Cash", "GPay", "PhonePe"] and "Net banking" in s["paymentModes"]


def test_payment_mode_on_advance_and_later_payments(client, admin, staff):
    inv = invoice(client, staff, advance=100, advanceMode="GPay", advanceRef=" T123 ").json()
    assert inv["payments"][0]["mode"] == "GPay" and inv["payments"][0]["ref"] == "T123"
    r = client.post(f"/api/invoices/{inv['no']}/payments", json={"amount": 200, "mode": "Cash"}, headers=staff).json()
    assert [p["mode"] for p in r["payments"]] == ["GPay", "Cash"]
    assert client.post(f"/api/invoices/{inv['no']}/payments", json={"amount": 5, "mode": "x" * 31}, headers=staff).status_code == 422
    plain = client.post(f"/api/invoices/{inv['no']}/payments", json={"amount": 5}, headers=staff).json()
    assert plain["payments"][-1]["mode"] == ""
    backup = client.get("/api/backup", headers=admin).json()
    assert client.post("/api/backup/restore", json=backup, headers=admin).status_code == 200
    got = next(i for i in client.get("/api/bootstrap", headers=admin).json()["invoices"] if i["no"] == inv["no"])
    assert [p["mode"] for p in got["payments"]] == ["GPay", "Cash", ""] and got["payments"][0]["ref"] == "T123"


def test_template_settings(client, admin, staff):
    assert client.patch("/api/settings", json={"terms": "x"}, headers=staff).status_code == 403
    p = lambda body: client.patch("/api/settings", json=body, headers=admin)
    assert p({"terms": "x" * 3001}).status_code == 400
    assert p({"paymentModes": "Cash"}).status_code == 400
    assert p({"paymentModes": [f"m{i}" for i in range(13)]}).status_code == 400
    r = p({"paymentModes": [" Cash ", "cash2", "Cash", "", "Bank  transfer"], "terms": "  1. Pay in 7 days.  "}).json()
    assert r["paymentModes"] == ["Cash", "cash2", "Bank transfer"] and r["terms"] == "1. Pay in 7 days."
    cols = p({"customColumns": [{"label": "Brand", "key": "c0a1b2c"}]}).json()
    assert cols["columnOrder"] == ["desc", "pdesc", "hw", "size", "qty", "area", "c0a1b2c", "rate", "amount"]  # default: extras before Rate
    order = ["desc", "qty", "size", "c0a1b2c", "rate", "bogus", "qty"]  # description, quantity, size, extra, price; unknown ids and repeats dropped
    r = p({"columnOrder": order}).json()
    assert r["columnOrder"][:5] == ["desc", "qty", "size", "c0a1b2c", "rate"] and sorted(r["columnOrder"]) == sorted(["desc", "pdesc", "hw", "size", "qty", "area", "c0a1b2c", "rate", "amount"])
    inv = invoice(client, admin).json()
    assert inv["layout"]["order"] == r["columnOrder"]
    # removing the extra column drops it from the order, and a bill made earlier keeps its own order
    r2 = p({"customColumns": []}).json()
    assert "c0a1b2c" not in r2["columnOrder"]
    old = next(i for i in client.get("/api/bootstrap", headers=admin).json()["invoices"] if i["no"] == inv["no"])
    assert "c0a1b2c" in old["layout"]["order"]


def test_excel_payment_mode_and_database_upgrade(client, admin):
    content = excel.build_workbook({"Invoices": [{"no": "PM-1", "date": "01-12-2026", "customer": "c", "qty": 1, "rate": 500}],
                                    "Payments": [{"no": "PM-1", "amount": 200, "mode": "UPI", "ref": "R9"}]})
    r = client.post("/api/excel/import?dry_run=false", headers=admin, files={"file": ("x.xlsx", content, XLSX)}).json()
    assert r["ok"], r
    inv = next(i for i in client.get("/api/bootstrap", headers=admin).json()["invoices"] if i["no"] == "PM-1")
    assert inv["payments"][0]["mode"] == "UPI" and inv["payments"][0]["ref"] == "R9"
    sheet = load_workbook(io.BytesIO(client.get("/api/excel/export", headers=admin).content))["Payments"]
    row = next(dict(zip([c.value for c in sheet[1]], r)) for r in sheet.iter_rows(min_row=2, values_only=True) if r[0] == "PM-1")
    assert row["Mode"] == "UPI"
    with engine.begin() as c:
        c.execute(text("alter table payments drop column mode"))
        c.execute(text("alter table payments drop column ref"))
    add_missing_columns()
    assert invoice(client, admin, advance=10, advanceMode="Cash").status_code == 201
