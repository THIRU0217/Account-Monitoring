import pytest

from app import security
from test_security import make_user


@pytest.fixture(autouse=True)
def fresh_throttle():
    security._fails.clear()
    yield
    security._fails.clear()


def save(client, who, layout):
    return client.put("/api/auth/dashboard", json=layout, headers=who)


def mine(client, who):
    return client.get("/api/auth/me", headers=who).json()["dashboard"]


def test_a_new_user_gets_the_standard_dashboard(client, admin):
    h = make_user(client, admin, "dash_new")
    assert mine(client, h) == {"hide": [], "charts": []}
    assert client.get("/api/bootstrap", headers=h).json()["user"]["dashboard"] == {"hide": [], "charts": []}


def test_saving_adds_charts_with_their_styles(client, admin):
    h = make_user(client, admin, "dash_a")
    r = save(client, h, {"hide": ["recent", "mix", "recent"], "charts": [
        {"id": "c1", "kind": "rev_vs_target", "type": "line", "title": "  My   target  "},
        {"kind": "exp_by_cat"},                                   # no id and no style: both are filled in
        {"id": "c3", "kind": "top_customers", "type": "pie"}]})
    assert r.status_code == 200
    d = r.json()
    assert d["hide"] == ["recent", "mix"]
    assert [c["kind"] for c in d["charts"]] == ["rev_vs_target", "exp_by_cat", "top_customers"]
    assert d["charts"][0]["title"] == "My target" and d["charts"][1]["type"] == "doughnut" and d["charts"][1]["id"]
    assert mine(client, h) == d  # kept on the server
    assert client.get("/api/bootstrap", headers=h).json()["user"]["dashboard"] == d


def test_bad_layouts_are_refused(client, admin):
    h = make_user(client, admin, "dash_bad")
    assert save(client, h, {"charts": [{"kind": "made_up"}]}).status_code == 400
    assert save(client, h, {"charts": [{"kind": "rev_vs_exp", "type": "pie"}]}).status_code == 400  # a pie of months makes no sense
    assert save(client, h, {"hide": ["nothing"]}).status_code == 400
    assert save(client, h, {"charts": [{"kind": "rev_vs_exp"}] * 13}).status_code == 400
    assert save(client, h, {"charts": [{"id": "x", "kind": "rev_vs_exp"}, {"id": "x", "kind": "exp_by_cat"}]}).status_code == 400
    assert save(client, h, {"charts": "nope"}).status_code == 400
    assert client.put("/api/auth/dashboard", json=[1], headers=h).status_code == 422
    assert client.put("/api/auth/dashboard", json={}).status_code == 401
    assert mine(client, h) == {"hide": [], "charts": []}  # nothing half-saved


def test_each_person_has_their_own_dashboard_and_the_data_version_is_untouched(client, admin):
    a, b = make_user(client, admin, "dash_p"), make_user(client, admin, "dash_q")
    v = client.get("/api/version", headers=admin).json()["version"]
    save(client, a, {"charts": [{"kind": "billed_vs_collected"}]})
    assert mine(client, b) == {"hide": [], "charts": []} and len(mine(client, a)["charts"]) == 1
    assert client.get("/api/version", headers=admin).json()["version"] == v  # nobody else needs to refetch
    assert save(client, a, {"hide": [], "charts": []}).json() == {"hide": [], "charts": []}  # reset to standard
