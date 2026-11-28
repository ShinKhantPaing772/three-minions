from tests.conftest import token


def test_new_post_is_pending_and_hidden(client):
    h = token(client, "resident")
    r = client.post("/api/v1/board", headers=h, json={"kind": "lost_found", "title": "Lost cat", "body": "Grey tabby"})
    pid = r.json()["id"]
    assert r.json()["status"] == "pending"
    assert client.get(f"/api/v1/board/{pid}").status_code == 404           # visitor can't see it
    assert client.get(f"/api/v1/board/{pid}", headers=h).status_code == 200  # author can
    assert all(p["id"] != pid for p in client.get("/api/v1/board").json()["items"])


def test_public_board_and_reply(client):
    items = client.get("/api/v1/board").json()["items"]
    assert items and all(p["status"] == "approved" for p in items)
    h = token(client, "resident")
    assert client.post(f"/api/v1/board/{items[0]['id']}/replies", headers=h, json={"text": "Seen it!"}).status_code == 201


def test_personal_info_report_hides_reply_at_once(client):
    post = client.get("/api/v1/board/post_001").json()
    rid = post["replies"][0]["id"]
    client.post(f"/api/v1/board/replies/{rid}/report", headers=token(client, "resident"), json={"reason": "personal_info"})
    assert all(r["id"] != rid for r in client.get("/api/v1/board/post_001").json()["replies"])
