import pytest

from app import security
from test_security import LINE, make_user


@pytest.fixture(autouse=True)
def fresh_throttle():
    security._fails.clear()
    yield
    security._fails.clear()


def bill(client, who, advance=0):
    r = client.post("/api/invoices", json={"customer": "Void test", "billType": "nongst", "gst": 0, "advance": advance, "lines": [{**LINE, "rate": 100}]}, headers=who)  # total 600
    assert r.status_code == 201, r.text
    return r.json()


def get(client, admin, no):
    return next(i for i in client.get("/api/bootstrap", headers=admin).json()["invoices"] if i["no"] == no)


def test_voiding_a_payment_restores_the_balance_and_is_logged(client, admin):
    staff = make_user(client, admin, "void_staff")
    inv = bill(client, staff, advance=100)
    no = inv["no"]
    paid = client.post(f"/api/invoices/{no}/payments", json={"amount": 500, "mode": "GPay"}, headers=staff).json()
    assert sum(p["amount"] for p in paid["payments"]) == 600  # fully paid
    wrong = paid["payments"][1]
    r = client.delete(f"/api/invoices/{no}/payments/{wrong['id']}", headers=admin)
    assert r.status_code == 200
    assert [p["amount"] for p in r.json()["payments"]] == [100]
    assert [p["amount"] for p in get(client, admin, no)["payments"]] == [100]  # balance is 500 again
    assert client.post(f"/api/invoices/{no}/payments", json={"amount": 500}, headers=staff).status_code == 200  # it can be paid again
    entry = next(x for x in client.get("/api/audit", params={"action": "payment.void"}, headers=admin).json()["items"] if x["ref"] == no)
    assert entry["user"] == "admin" and "500.00" in entry["detail"] and "recorded by void_staff" in entry["detail"] and "GPay" in entry["detail"]


def test_staff_cannot_void_and_a_wrong_id_does_not_delete_anything(client, admin):
    staff = make_user(client, admin, "void_staff2")
    one, other = bill(client, staff, advance=100), bill(client, staff, advance=100)
    pid = one["payments"][0]["id"]
    assert client.delete(f"/api/invoices/{one['no']}/payments/{pid}", headers=staff).status_code == 403
    assert client.delete(f"/api/invoices/{one['no']}/payments/{pid}").status_code == 401
    assert len(get(client, admin, one["no"])["payments"]) == 1
    assert client.delete(f"/api/invoices/{one['no']}/payments/999999", headers=admin).status_code == 404
    assert client.delete(f"/api/invoices/{one['no']}/payments/{other['payments'][0]['id']}", headers=admin).status_code == 404  # another invoice's payment
    assert client.delete(f"/api/invoices/{one['no']}/payments/abc", headers=admin).status_code == 404  # no route match must not fall through to deleting the invoice
    assert get(client, admin, one["no"]) and len(get(client, admin, other["no"])["payments"]) == 1


def test_void_bumps_the_data_version(client, admin):
    staff = make_user(client, admin, "void_staff3")
    inv = bill(client, staff, advance=100)
    v = client.get("/api/version", headers=admin).json()["version"]
    client.delete(f"/api/invoices/{inv['no']}/payments/{inv['payments'][0]['id']}", headers=admin)
    assert client.get("/api/version", headers=admin).json()["version"] == v + 1
