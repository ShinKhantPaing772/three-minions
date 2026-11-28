from tests.conftest import token


def test_owner_insights_group_level_only(client):
    r = client.get("/api/v1/owner/businesses/bannock-bakehouse/insights", headers=token(client, "owner"))
    assert r.status_code == 200
    d = r.json()
    assert d["totals"]["views"] > 0 and d["contacts"]
    assert "v_" not in str(d) and "u_" not in str(d)


def test_insights_refused_to_others(client):
    url = "/api/v1/owner/businesses/bannock-bakehouse/insights"
    assert client.get(url).status_code == 401
    assert client.get(url, headers=token(client, "resident")).status_code == 403
    assert client.get("/api/v1/owner/businesses/thistle-and-thorn/insights", headers=token(client, "owner")).status_code == 403
