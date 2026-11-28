from tests.conftest import token


def _active(client):
    return client.get("/api/v1/notices").json()["active"]


def _any_notice(client):
    data = client.get("/api/v1/notices").json()
    return (data["active"] or data["recent"])[0]


def test_every_notice_has_a_map_location(client):
    data = client.get("/api/v1/notices").json()
    for n in data["active"] + data["recent"]:
        assert n["location"] and n["location"]["basis"] in ("street", "neighbourhood")
        assert 43 < n["location"]["lat"] < 44.5 and -81 < n["location"]["lon"] < -79.5


def test_only_admins_can_edit_a_notice(client):
    nid = _any_notice(client)["id"]
    url = f"/api/v1/admin/notices/{nid}"
    assert client.patch(url, json={"text": "Changed by a visitor"}).status_code == 401
    assert client.patch(url, headers=token(client, "resident"), json={"text": "Changed by a resident"}).status_code == 403
    assert client.patch(url, headers=token(client, "owner"), json={"text": "Changed by an owner"}).status_code == 403
    assert client.get(f"/api/v1/notices/{nid}").json()["text"] not in ("Changed by a resident", "Changed by an owner")

    r = client.patch(url, headers=token(client, "admin"), json={"text": "Water main repaired; road reopening at 6 pm."})
    assert r.status_code == 200
    shown = client.get(f"/api/v1/notices/{nid}").json()
    assert shown["text"] == "Water main repaired; road reopening at 6 pm." and shown["edited"]
    assert "history" not in shown and "edited_by" not in shown


def test_changing_the_street_moves_the_marker(client):
    nid = _any_notice(client)["id"]
    h = token(client, "admin")
    a = client.patch(f"/api/v1/admin/notices/{nid}", headers=h, json={"street": "Station Street"}).json()["location"]
    b = client.patch(f"/api/v1/admin/notices/{nid}", headers=h, json={"street": "Orchard Road"}).json()["location"]
    assert a["basis"] == b["basis"] == "street" and (a["lat"], a["lon"]) != (b["lat"], b["lon"])


def test_resolving_moves_a_notice_out_of_active(client):
    active = _active(client)
    assert active, "seed should have an active notice"
    nid = active[0]["id"]
    r = client.patch(f"/api/v1/admin/notices/{nid}", headers=token(client, "admin"), json={"resolved": "2026-11-28T12:00"})
    assert r.json()["state"] == "resolved"
    assert all(n["id"] != nid for n in _active(client))


def test_notice_edit_rejects_bad_values(client):
    nid = _any_notice(client)["id"]
    h = token(client, "admin")
    url = f"/api/v1/admin/notices/{nid}"
    assert client.patch(url, headers=h, json={"neighbourhood": "atlantis"}).status_code == 422
    assert client.patch(url, headers=h, json={"expires": "tomorrow"}).status_code == 422
    assert client.patch(url, headers=h, json={"text": None}).status_code == 422
    assert client.patch(url, headers=h, json={"resolved": "1999-01-01T00:00"}).status_code == 422
    assert client.patch("/api/v1/admin/notices/ntc_missing", headers=h, json={"text": "Nope nope"}).status_code == 404


def test_admin_can_schedule_a_future_notice(client):
    h = token(client, "admin")
    body = {"kind": "road_closure", "severity": "full", "street": "Mill Street", "neighbourhood": "mill-flats",
            "text": "Mill Street closed for the Santa Claus parade.", "starts": "2099-12-05T09:00", "expires": "2099-12-05T14:00"}
    assert client.post("/api/v1/admin/notices", json=body).status_code == 401
    assert client.post("/api/v1/admin/notices", headers=token(client, "resident"), json=body).status_code == 403
    r = client.post("/api/v1/admin/notices", headers=h, json=body)
    assert r.status_code == 201 and r.json()["state"] == "upcoming" and r.json()["location"]["basis"] == "street"
    nid = r.json()["id"]
    data = client.get("/api/v1/notices").json()
    assert any(n["id"] == nid for n in data["upcoming"])
    assert all(n["id"] != nid for n in data["active"] + data["recent"])  # not in the banner or the past list


def test_moving_the_start_to_now_makes_it_active(client):
    h = token(client, "admin")
    nid = client.post("/api/v1/admin/notices", headers=h, json={
        "kind": "snow_clearing", "severity": "parking_ban", "street": "Queen Street", "text": "Overnight parking ban for plowing.",
        "starts": "2099-01-10T22:00"}).json()["id"]
    r = client.patch(f"/api/v1/admin/notices/{nid}", headers=h, json={"starts": "2020-01-01T00:00"})
    assert r.json()["state"] == "active"
    assert any(n["id"] == nid for n in client.get("/api/v1/notices").json()["active"])


def test_new_notice_rejects_bad_values(client):
    h = token(client, "admin")
    base = {"kind": "road_closure", "severity": "full", "text": "Closed for repairs."}
    assert client.post("/api/v1/admin/notices", headers=h, json={**base, "kind": "Not A Kind!"}).status_code == 422
    assert client.post("/api/v1/admin/notices", headers=h,
                       json={**base, "starts": "2099-02-02T10:00", "expires": "2099-02-02T09:00"}).status_code == 422
    assert client.post("/api/v1/admin/notices", headers=h, json={**base, "neighbourhood": "atlantis"}).status_code == 422
