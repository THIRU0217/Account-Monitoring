import io

from openpyxl import load_workbook

from app import excel

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def upload(client, headers, content, dry=False):
    return client.post(f"/api/excel/import?dry_run={str(dry).lower()}", headers=headers,
                       files={"file": ("x.xlsx", content, XLSX)})


def data(client, admin):
    return client.get("/api/bootstrap", headers=admin).json()


def row(no, **kw):
    return {"no": no, "date": "15/04/2025", "customer": "=2+3", "h": 2, "w": 3, "qty": 1, "rate": 100, **kw}


def test_template_layout_and_admin_only(client, admin, staff):
    assert client.get("/api/excel/template", headers=staff).status_code == 403
    assert client.get("/api/excel/export", headers=staff).status_code == 403
    assert upload(client, staff, excel.build_workbook()).status_code == 403
    wb = load_workbook(io.BytesIO(client.get("/api/excel/template", headers=admin).content))
    assert wb.sheetnames == ["Invoices", "Payments", "Expenses", "Price List", "Instructions"]
    assert wb["Invoices"].freeze_panes == "B2" and wb["Invoices"]["A1"].value == "Invoice No"
    r = upload(client, admin, excel.build_workbook()).json()
    assert r["ok"] and not any(r["added"].values())


def test_import_preview_import_and_repeat(client, admin):
    before = data(client, admin)
    content = excel.build_workbook({
        "Invoices": [row("OLD/24-25/7", gst=18), row("OLD/24-25/7", qty=2), row("JW-0900", phone="9000000000")],
        "Payments": [{"no": "OLD/24-25/7", "amount": "1,000"}, {"no": "OLD/24-25/7", "amount": "1,000"}],
        "Expenses": [{"date": "01-04-2025", "cat": "materials - plywood / laminate", "amount": "₹5,000"}],
        "Price List": [{"kind": "job", "name": "Excel test job", "rate": 10}],
    })
    want = {"invoices": 2, "payments": 2, "expenses": 1, "prices": 1}
    r = upload(client, admin, content, dry=True).json()
    assert r["ok"] and r["added"] == want, r
    assert len(data(client, admin)["invoices"]) == len(before["invoices"])  # preview saves nothing

    r = upload(client, admin, content).json()
    assert r["ok"] and r["added"] == want, r
    d = data(client, admin)
    inv = next(i for i in d["invoices"] if i["no"] == "OLD/24-25/7")
    assert inv["date"] == "2025-04-15" and len(inv["lines"]) == 2 and inv["gst"] == 18 and inv["mode"] == "interior"
    assert d["nextNo"] == 901
    assert any(e["cat"] == "Materials – plywood / laminate" and e["amount"] == 5000 for e in d["expenses"])

    again = upload(client, admin, content).json()
    assert again["ok"] and not any(again["added"].values()) and again["skipped"] == {"invoices": 2, "payments": 2, "expenses": 1, "prices": 1}

    # a bill number with slashes still works everywhere in the API
    assert client.post("/api/invoices/OLD%2F24-25%2F7/payments", json={"amount": 1}, headers=admin).status_code == 200
    assert client.delete("/api/invoices/OLD%2F24-25%2F7", headers=admin).status_code == 200


def test_bad_rows_import_nothing(client, admin):
    n = len(data(client, admin)["invoices"])
    content = excel.build_workbook({
        "Invoices": [row("GOOD-1"), row("BAD-1", date="31/02/2025"), row("BAD-2", qty="abc"), row("BAD-3", rate=None),
                     row("BAD-4"), row("BAD-4", customer="Someone else")],
        "Payments": [{"no": "NOPE", "amount": 5}, {"no": "GOOD-1", "amount": 999999}],
    })
    r = upload(client, admin, content).json()
    text = " ".join(r["errors"])
    assert not r["ok"] and all(x in text for x in ("31/02/2025", "abc", "BAD-3", "BAD-4", "NOPE", "more than its total")), text
    assert len(data(client, admin)["invoices"]) == n
    assert upload(client, admin, b"not excel").status_code == 400


def test_export_can_be_uploaded_again(client, admin):
    assert upload(client, admin, excel.build_workbook({"Invoices": [row("RT-1", gst=18, offer=7.382813)],
                                                       "Payments": [{"no": "RT-1", "amount": 100}]})).json()["ok"]
    exported = client.get("/api/excel/export", headers=admin).content
    wb = load_workbook(io.BytesIO(exported))
    assert "Summary" in wb.sheetnames
    names = [c for c in wb["Invoices"]["C"] if c.value == "=2+3"]
    assert names and all(c.data_type == "s" for c in names)  # text, not a formula
    r = upload(client, admin, exported).json()
    assert r["ok"] and not any(r["added"].values()), r
    before = data(client, admin)
    assert client.post("/api/admin/clear", headers=admin).status_code == 200
    r = upload(client, admin, exported).json()
    assert r["ok"], r
    after = data(client, admin)
    strip = lambda d: sorted((i["no"], i["date"], i["customer"], i["gst"], i["discount"], len(i["lines"]),
                              sum(p["amount"] for p in i["payments"])) for i in d["invoices"])
    assert strip(after) == strip(before)


def test_offer_percent_and_total_sqft(client, admin):
    inv = client.post("/api/invoices", headers=admin, json={
        "customer": "Offer", "mode": "item", "billType": "nongst", "offer": "10",
        "lines": [{"desc": "Loft", "qty": 1, "rate": 21375, "area": "57"}]}).json()
    assert inv["discount"] == 2137.5 and inv["lines"][0]["area"] == 57
    bad = client.post("/api/invoices", headers=admin, json={"customer": "x", "mode": "item", "offer": 101,
                                                           "lines": [{"qty": 1, "rate": 5}]})
    assert bad.status_code == 422
    assert upload(client, admin, excel.build_workbook({"Invoices": [
        {"no": "OFF-1", "date": "01-12-2026", "customer": "c", "qty": 1, "rate": 1000, "area": 12.5, "offer": 5}]})).json()["ok"]
    got = next(i for i in data(client, admin)["invoices"] if i["no"] == "OFF-1")
    assert got["discount"] == 50 and got["lines"][0]["area"] == 12.5
    summary = load_workbook(io.BytesIO(client.get("/api/excel/export", headers=admin).content))["Summary"]
    head = [c.value for c in summary[1]]
    line = next(dict(zip(head, [c.value for c in r])) for r in summary.iter_rows(min_row=2) if r[0].value == "OFF-1")
    assert line["Offer %"] == 5 and line["Offer Amount"] == 50 and line["Total Sq.ft"] == 12.5


def test_earlier_rupee_discount_column_still_imports(client, admin):
    wb = load_workbook(io.BytesIO(excel.build_workbook({"Invoices": [
        {"no": "DISC-1", "date": "01-12-2026", "customer": "c", "qty": 1, "rate": 1000}]})))
    ws = wb["Invoices"]
    col = [c.value for c in ws[1]].index("Offer %") + 1
    ws.cell(1, col, "Discount")
    ws.cell(2, col, 75)
    out = io.BytesIO()
    wb.save(out)
    assert upload(client, admin, out.getvalue()).json()["ok"]
    assert next(i for i in data(client, admin)["invoices"] if i["no"] == "DISC-1")["discount"] == 75
