import io

import pytest
from openpyxl import load_workbook
from sqlalchemy import text

from app import excel
from app.db import engine
from app.main import add_missing_columns

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
LINE = {"desc": "Loft", "qty": 1, "rate": 1000}


def set_cols(client, headers, custom, hidden=()):
    return client.patch("/api/settings", json={"customColumns": custom, "hiddenColumns": list(hidden)}, headers=headers)


def make(client, headers, **extra):
    return client.post("/api/invoices", headers=headers, json={"customer": "C", "mode": "item", "billType": "nongst", "lines": [{**LINE, **extra}]})


@pytest.fixture(autouse=True)
def reset_columns(client, admin):
    yield
    set_cols(client, admin, [])


def test_column_settings_are_validated(client, admin, staff):
    assert set_cols(client, staff, [{"label": "Brand"}]).status_code == 403
    for bad in ([{"label": ""}], [{"label": "Qty"}], [{"label": "size"}], [{"label": "A"}, {"label": "a"}], [{"label": "x" * 31}],
                [{"label": f"C{i}"} for i in range(7)], [{"label": f"C{i}"} for i in range(4)], "nope", [5]):
        assert set_cols(client, admin, bad).status_code == 400, bad
    assert set_cols(client, admin, [], ["invoice"]).status_code == 400  # only Product description, Size, Sq.ft can be hidden
    r = set_cols(client, admin, [{"label": "  Brand  ", "type": "number"}, {"label": "Finish", "onBill": False}], ["size"])
    assert r.status_code == 200, r.text
    cols = r.json()["customColumns"]
    assert [c["label"] for c in cols] == ["Brand", "Finish"] and cols[0]["type"] == "number" and cols[1]["onBill"] is False
    assert all(len(c["key"]) == 7 for c in cols) and r.json()["hiddenColumns"] == ["size"]
    # keys survive a save, so values already entered stay attached to their column
    again = set_cols(client, admin, [{**cols[0], "label": "Make"}, cols[1]]).json()["customColumns"]
    assert [c["key"] for c in again] == [c["key"] for c in cols]


def test_values_are_saved_and_each_bill_keeps_its_own_columns(client, admin, staff):
    brand = set_cols(client, admin, [{"label": "Brand"}, {"label": "Thickness", "type": "number"}]).json()["customColumns"]
    b, t = brand[0]["key"], brand[1]["key"]
    inv = make(client, staff, extra={b: "Greenply ", t: "18", "zzz": "dropped"})
    assert inv.status_code == 201, inv.text
    inv = inv.json()
    assert inv["lines"][0]["extra"] == {b: "Greenply", t: "18"}
    assert [c["label"] for c in inv["layout"]["cols"]] == ["Brand", "Thickness"]
    assert make(client, staff, extra={t: "thick"}).status_code == 400  # a number column must hold a number
    assert make(client, staff, extra={t: "nan"}).status_code == 400
    assert make(client, staff, extra=None).status_code == 201

    # the client renames one column and removes the other: the bill made earlier is not changed
    set_cols(client, admin, [{**brand[0], "label": "Make"}])
    old = next(i for i in client.get("/api/bootstrap", headers=admin).json()["invoices"] if i["no"] == inv["no"])
    assert [c["label"] for c in old["layout"]["cols"]] == ["Brand", "Thickness"] and old["lines"][0]["extra"][t] == "18"
    new = make(client, staff, extra={b: "Century", t: "99"}).json()
    assert new["lines"][0]["extra"] == {b: "Century"} and [c["label"] for c in new["layout"]["cols"]] == ["Make"]


def test_old_bills_without_a_layout_still_load(client, admin):
    plain = make(client, admin).json()
    assert plain["layout"] == {"cols": [], "hidden": []} or plain["layout"]["cols"] == []
    with engine.begin() as c:
        c.execute(text("update invoices set layout = null where no = :n"), {"n": plain["no"]})
    got = next(i for i in client.get("/api/bootstrap", headers=admin).json()["invoices"] if i["no"] == plain["no"])
    assert got["layout"] is None


def test_backup_restore_keeps_columns_and_values(client, admin):
    cols = set_cols(client, admin, [{"label": "Brand"}], ["area"]).json()["customColumns"]
    no = make(client, admin, extra={cols[0]["key"]: "Kitply"}).json()["no"]
    backup = client.get("/api/backup", headers=admin).json()
    assert backup["settings"]["customColumns"][0]["label"] == "Brand"
    set_cols(client, admin, [])
    assert client.post("/api/backup/restore", json=backup, headers=admin).status_code == 200
    d = client.get("/api/bootstrap", headers=admin).json()
    inv = next(i for i in d["invoices"] if i["no"] == no)
    assert inv["lines"][0]["extra"] == {cols[0]["key"]: "Kitply"} and inv["layout"]["hidden"] == ["area"]
    assert d["settings"]["customColumns"][0]["label"] == "Brand" and d["settings"]["hiddenColumns"] == ["area"]
    # a damaged column setting inside a backup is ignored instead of breaking the restore
    backup["settings"]["customColumns"] = [{"label": "Qty"}]
    assert client.post("/api/backup/restore", json=backup, headers=admin).status_code == 200


def test_excel_template_export_and_import_use_the_extra_columns(client, admin):
    cols = set_cols(client, admin, [{"label": "Brand"}, {"label": "Thickness", "type": "number"}]).json()["customColumns"]
    head = lambda blob: [c.value for c in load_workbook(io.BytesIO(blob))["Invoices"][1]]
    assert head(client.get("/api/excel/template", headers=admin).content)[-2:] == ["Brand", "Thickness"]

    def upload(rows, dry=False):
        content = excel.build_workbook({"Invoices": rows}, custom=cols)
        return client.post(f"/api/excel/import?dry_run={str(dry).lower()}", headers=admin, files={"file": ("x.xlsx", content, XLSX)}).json()

    base = {"date": "01-12-2026", "customer": "X", "qty": 1, "rate": 100}
    r = upload([{**base, "no": "COL-1", "x:" + cols[0]["key"]: "Kitply", "x:" + cols[1]["key"]: "18"}])
    assert r["ok"], r
    inv = next(i for i in client.get("/api/bootstrap", headers=admin).json()["invoices"] if i["no"] == "COL-1")
    assert inv["lines"][0]["extra"] == {cols[0]["key"]: "Kitply", cols[1]["key"]: "18"} and len(inv["layout"]["cols"]) == 2
    bad = upload([{**base, "no": "COL-2", "x:" + cols[1]["key"]: "thick"}])
    assert not bad["ok"] and "Thickness" in " ".join(bad["errors"])
    # the exported file carries the values and uploads again without changes
    exported = client.get("/api/excel/export", headers=admin).content
    sheet = load_workbook(io.BytesIO(exported))["Invoices"]
    names = [c.value for c in sheet[1]]
    row = next(r for r in sheet.iter_rows(min_row=2, values_only=True) if r[0] == "COL-1")
    assert row[names.index("Brand")] == "Kitply"
    again = client.post("/api/excel/import?dry_run=false", headers=admin, files={"file": ("x.xlsx", exported, XLSX)}).json()
    assert again["ok"] and not any(again["added"].values()), again


def test_existing_database_gets_the_new_column(client, admin):
    with engine.begin() as c:
        c.execute(text("alter table invoices drop column layout"))
    add_missing_columns()
    add_missing_columns()  # running it again changes nothing
    assert make(client, admin).status_code == 201
