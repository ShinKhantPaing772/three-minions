import json
import re

from tests.conftest import token

ACCOUNT_ID = re.compile(r'"u_[a-z0-9_]+"')


def test_public_responses_never_carry_account_ids(client):
    owner = token(client, "owner")
    client.patch("/api/v1/businesses/bannock-bakehouse", headers=owner,
                 json={"changes": {"owner_content": {"text": "Fresh today"}}})
    client.patch("/api/v1/businesses/bannock-bakehouse", headers=owner,
                 json={"changes": {"owner_content": {"text": "Fresh again"}}})
    paths = ["/businesses?limit=100", "/businesses/bannock-bakehouse", "/businesses/bannock-bakehouse/facts",
             "/board?limit=100", "/board/post_001", "/events", "/notices", "/insights/gaps", "/categories", "/town"]
    for path in paths:
        r = client.get(f"/api/v1{path}")
        assert r.status_code == 200, path
        assert not ACCOUNT_ID.search(r.text), (path, ACCOUNT_ID.findall(r.text)[:3])


def test_one_notice(client):
    listed = client.get("/api/v1/notices").json()
    first = (listed["active"] + listed["recent"])[0]
    n = client.get(f"/api/v1/notices/{first['id']}").json()
    assert n["text"] == first["text"] and n["state"] in {"active", "resolved", "expired"}
    assert client.get("/api/v1/notices/ntc_nope").status_code == 404


def test_only_the_verified_owner_can_confirm_facts(client):
    url = "/api/v1/businesses/bannock-bakehouse/confirm"
    assert client.post(url).status_code == 401
    for role in ("resident", "admin"):
        assert client.post(url, headers=token(client, role)).status_code == 403
    owner = token(client, "owner")
    assert client.post("/api/v1/businesses/hartley-plumbing/confirm", headers=owner).status_code == 403

    before = client.get("/api/v1/businesses/bannock-bakehouse").json()
    first = client.post(url, headers=owner).json()
    assert "hours" in first["confirmed"]
    facts = client.get("/api/v1/businesses/bannock-bakehouse/facts").json()
    assert facts["sources"]["hours"]["source"] == "confirmed by verified owner"
    history = [h for h in facts["history"] if h["source"] == "confirmed by verified owner"]
    assert history and all(json.dumps(h["old"]) == json.dumps(h["new"]) for h in history)
    assert client.get("/api/v1/businesses/bannock-bakehouse").json()["hours"] == before["hours"]

    # Pressing it again the same day records nothing new.
    assert client.post(url, headers=owner).json()["confirmed"] == []


def test_my_posts_are_private_to_their_author(client):
    assert client.get("/api/v1/board/mine").status_code == 401
    resident, owner = token(client, "resident"), token(client, "owner")
    made = client.post("/api/v1/board", headers=resident,
                       json={"kind": "general", "title": "My own post", "body": "Waiting for review"}).json()
    mine = client.get("/api/v1/board/mine", headers=resident).json()
    assert next(p for p in mine if p["id"] == made["id"])["status"] == "pending"
    assert made["id"] not in {p["id"] for p in client.get("/api/v1/board/mine", headers=owner).json()}
