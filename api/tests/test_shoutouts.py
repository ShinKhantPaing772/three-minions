"""Shoutouts: reviewed before they show, one per person per business, never for your own business."""
from tests.conftest import token

URL = "/api/v1/businesses/{}/shoutouts"


def _pending(client, admin, text):
    items = client.get("/api/v1/admin/queue?kind=shoutout", headers=admin).json()
    return next(i for i in items if i["details"] == text)


def test_public_list_shows_approved_only_and_no_account_ids(client):
    body = client.get(URL.format("thistle-and-thorn")).json()
    assert body["count"] == len(body["items"]) > 0
    for s in body["items"]:
        assert set(s) == {"id", "text", "created", "author", "reactions"}
    # A pending seed shoutout (so_013) isn't public.
    assert all(s["id"] != "so_013" for s in client.get(URL.format("brubacher-cheese")).json()["items"])


def test_signed_out_people_cant_send_one(client):
    assert client.post(URL.format("thistle-and-thorn"), json={"text": "Lovely spot"}).status_code == 401


def test_a_shoutout_waits_for_review_then_shows(client):
    resident, admin = token(client, "resident"), token(client, "admin")
    text = "The fiddle nights are the best thing in town."
    r = client.post(URL.format("thistle-and-thorn"), headers=resident, json={"text": text})
    assert r.status_code == 202 and r.json()["status"] == "pending"
    assert text not in [s["text"] for s in client.get(URL.format("thistle-and-thorn")).json()["items"]]
    # One per person per business.
    assert client.post(URL.format("thistle-and-thorn"), headers=resident, json={"text": "Again!"}).status_code == 409
    mine = client.get(URL.format("thistle-and-thorn") + "/mine", headers=resident).json()
    assert mine["shoutout"]["status"] == "pending" and mine["can_write"] is False
    assert any(m["kind"] == "shoutout" and m["details"] == text for m in client.get("/api/v1/requests/mine", headers=resident).json())

    item = _pending(client, admin, text)
    assert item["business_name"] == "The Thistle & Thorn"
    r = client.post(f"/api/v1/admin/queue/{item['id']}/decision", headers=admin, json={"decision": "approve"})
    assert r.status_code == 200
    assert text in [s["text"] for s in client.get(URL.format("thistle-and-thorn")).json()["items"]]


def test_turning_one_down_needs_a_reason_and_keeps_it_off_the_page(client):
    resident, admin = token(client, "resident"), token(client, "admin")
    text = "Best bread for miles around here."
    assert client.post(URL.format("bannock-bakehouse"), headers=resident, json={"text": text}).status_code == 202
    url = f"/api/v1/admin/queue/{_pending(client, admin, text)['id']}/decision"
    assert client.post(url, headers=admin, json={"decision": "reject"}).status_code == 422
    assert client.post(url, headers=admin, json={"decision": "reject", "reason_code": "spam"}).status_code == 200
    assert text not in [s["text"] for s in client.get(URL.format("bannock-bakehouse")).json()["items"]]
    mine = client.get(URL.format("bannock-bakehouse") + "/mine", headers=resident).json()["shoutout"]
    assert mine["status"] == "rejected" and mine["reason"]


def test_no_shoutouts_for_your_own_business(client):
    owner = token(client, "owner")
    r = client.post(URL.format("bannock-bakehouse"), headers=owner, json={"text": "We're great, honestly."})
    assert r.status_code == 403
    assert client.get(URL.format("bannock-bakehouse") + "/mine", headers=owner).json()["can_write"] is False


def test_an_admin_cant_decide_their_own_shoutout(client):
    admin = token(client, "admin")
    text = "Kind staff and quick service every time."
    assert client.post(URL.format("hartley-plumbing"), headers=admin, json={"text": text}).status_code == 202
    item = _pending(client, admin, text)
    assert item["conflict"]
    assert client.post(f"/api/v1/admin/queue/{item['id']}/decision", headers=admin, json={"decision": "approve"}).status_code == 403


def test_vulgar_words_are_refused(client):
    r = client.post(URL.format("spark-electric"), headers=token(client, "resident"), json={"text": "Fucking brilliant work"})
    assert r.status_code == 422
