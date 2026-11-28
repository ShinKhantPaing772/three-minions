from tests.conftest import token


def test_queue_refused_to_non_admins(client):
    assert client.get("/api/v1/admin/queue").status_code == 401
    for role in ("resident", "owner"):
        assert client.get("/api/v1/admin/queue", headers=token(client, role)).status_code == 403
        assert client.post("/api/v1/admin/queue/rq_001/decision", headers=token(client, role),
                           json={"decision": "approve"}).status_code == 403


def test_approve_claim_makes_demo_owner_verified(client):
    h = token(client, "admin")
    kinds = {i["kind"] for i in client.get("/api/v1/admin/queue", headers=h).json()}
    assert {"claim", "edit", "board_post"} <= kinds
    r = client.post("/api/v1/admin/queue/rq_001/decision", headers=h, json={"decision": "approve"})
    assert r.json()["status"] == "approved"
    me = client.get("/api/v1/auth/me", headers=token(client, "owner")).json()
    assert "gorge-view-bnb" in me["owned_businesses"]


def test_approve_pending_post_publishes_it(client):
    h = token(client, "admin")
    post = next(i for i in client.get("/api/v1/admin/queue", headers=h).json() if i["kind"] == "board_post")
    client.post(f"/api/v1/admin/queue/{post['id']}/decision", headers=h, json={"decision": "approve"})
    assert client.get(f"/api/v1/board/{post['id'][5:]}").status_code == 200


def test_approve_suggested_edit_applies_it(client):
    h = token(client, "admin")
    client.post("/api/v1/admin/queue/rq_004/decision", headers=h, json={"decision": "approve"})
    assert client.get("/api/v1/businesses/thistle-and-thorn").json()["hours"]["mon"] == []
