from app.db import SessionLocal
from app.models import BoardPost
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


def _post_with_thread(client):
    """An approved post and a second-level reply on it, from the seed."""
    for p in client.get("/api/v1/board", params={"limit": 100}).json()["items"]:
        full = client.get(f"/api/v1/board/{p['id']}").json()
        deep = [r for r in full["replies"] if r["depth"] == 2]
        if deep:
            return full, deep[0]
    raise AssertionError("seed has no second-level reply")


def test_reply_to_reply_stays_two_levels_deep(client):
    h = token(client, "resident")
    post, deep = _post_with_thread(client)
    r = client.post(f"/api/v1/board/{post['id']}/replies", headers=h,
                    json={"text": "Same here", "parent_reply_id": deep["id"]})
    assert r.status_code == 201
    assert r.json()["depth"] == 2 and r.json()["parent_reply_id"] == deep["parent_reply_id"]


def test_reply_parent_must_be_on_same_post(client):
    h = token(client, "resident")
    post, deep = _post_with_thread(client)
    other = next(p for p in client.get("/api/v1/board").json()["items"] if p["id"] != post["id"])
    r = client.post(f"/api/v1/board/{other['id']}/replies", headers=h,
                    json={"text": "Wrong thread", "parent_reply_id": deep["id"]})
    assert r.status_code == 422
    r = client.post(f"/api/v1/board/{other['id']}/replies", headers=h,
                    json={"text": "Ghost", "parent_reply_id": "rep_missing"})
    assert r.status_code == 422


def test_author_can_edit_own_reply_only(client):
    resident, owner = token(client, "resident"), token(client, "owner")
    post, _ = _post_with_thread(client)
    rid = client.post(f"/api/v1/board/{post['id']}/replies", headers=resident, json={"text": "Typo hre"}).json()["id"]

    assert client.patch(f"/api/v1/board/replies/{rid}", json={"text": "x"}).status_code == 401
    assert client.patch(f"/api/v1/board/replies/{rid}", headers=owner, json={"text": "Hijack"}).status_code == 403
    r = client.patch(f"/api/v1/board/replies/{rid}", headers=resident, json={"text": "Typo here"})
    assert r.status_code == 200 and r.json()["edited"]

    shown = next(x for x in client.get(f"/api/v1/board/{post['id']}").json()["replies"] if x["id"] == rid)
    assert shown["text"] == "Typo here" and shown["edited"]
    assert "history" not in shown and "author_user_id" not in shown


def test_my_replies_lists_only_own_ids(client):
    resident, owner = token(client, "resident"), token(client, "owner")
    post, _ = _post_with_thread(client)
    rid = client.post(f"/api/v1/board/{post['id']}/replies", headers=resident, json={"text": "Mine"}).json()["id"]
    assert client.get(f"/api/v1/board/{post['id']}/replies/mine").status_code == 401
    assert rid in client.get(f"/api/v1/board/{post['id']}/replies/mine", headers=resident).json()["reply_ids"]
    assert rid not in client.get(f"/api/v1/board/{post['id']}/replies/mine", headers=owner).json()["reply_ids"]


def test_reply_hidden_by_report_cannot_be_edited(client):
    resident = token(client, "resident")
    post, _ = _post_with_thread(client)
    rid = client.post(f"/api/v1/board/{post['id']}/replies", headers=resident, json={"text": "Oops"}).json()["id"]
    client.post(f"/api/v1/board/replies/{rid}/report", headers=token(client, "admin"), json={"reason": "personal_info"})
    assert client.patch(f"/api/v1/board/replies/{rid}", headers=resident, json={"text": "Hidden now"}).status_code == 409


def test_author_can_delete_own_reply_only(client):
    resident, owner = token(client, "resident"), token(client, "owner")
    post, _ = _post_with_thread(client)
    rid = client.post(f"/api/v1/board/{post['id']}/replies", headers=resident, json={"text": "Never mind"}).json()["id"]
    assert client.delete(f"/api/v1/board/replies/{rid}").status_code == 401
    assert client.delete(f"/api/v1/board/replies/{rid}", headers=owner).status_code == 403
    assert client.delete(f"/api/v1/board/replies/{rid}", headers=resident).status_code == 200
    assert all(r["id"] != rid for r in client.get(f"/api/v1/board/{post['id']}").json()["replies"])
    assert client.delete(f"/api/v1/board/replies/{rid}", headers=resident).status_code == 404
    assert client.patch(f"/api/v1/board/replies/{rid}", headers=resident, json={"text": "Back"}).status_code == 404


def test_deleted_reply_with_answers_leaves_empty_placeholder(client):
    resident, owner = token(client, "resident"), token(client, "owner")
    post, _ = _post_with_thread(client)
    top = client.post(f"/api/v1/board/{post['id']}/replies", headers=resident, json={"text": "Who has a ladder?"}).json()["id"]
    client.post(f"/api/v1/board/{post['id']}/replies", headers=owner, json={"text": "I do", "parent_reply_id": top})
    client.delete(f"/api/v1/board/replies/{top}", headers=resident)
    shown = next(r for r in client.get(f"/api/v1/board/{post['id']}").json()["replies"] if r["id"] == top)
    assert shown["deleted"] and shown["text"] is None and shown["author"] is None


def test_reaction_toggles_on_and_off(client):
    h = token(client, "resident")
    # Someone else's post: nobody can react to their own.
    pid = next(p["id"] for p in client.get("/api/v1/board").json()["items"] if p["author"] != "Demo Resident")
    start = client.get(f"/api/v1/board/{pid}").json()["reaction_counts"].get("thanks", 0)
    assert client.post(f"/api/v1/board/{pid}/reactions/thanks", headers=h).json()["thanks"] == start + 1
    assert client.post(f"/api/v1/board/{pid}/reactions/thanks", headers=h).json()["thanks"] == start + 1  # no double count
    assert "thanks" in client.get(f"/api/v1/board/{pid}/reactions/mine", headers=h).json()["kinds"]
    assert client.delete(f"/api/v1/board/{pid}/reactions/thanks", headers=h).json().get("thanks", 0) == start
    assert client.delete(f"/api/v1/board/{pid}/reactions/thanks", headers=h).json().get("thanks", 0) == start
    assert "thanks" not in client.get(f"/api/v1/board/{pid}/reactions/mine", headers=h).json()["kinds"]
    assert client.delete(f"/api/v1/board/{pid}/reactions/thanks").status_code == 401


def test_seeded_reaction_counts_as_mine_and_can_be_taken_back(client):
    h = token(client, "admin")  # the seed has u_demo_admin's "me too" on post_035
    assert "me_too" in client.get("/api/v1/board/post_035/reactions/mine", headers=h).json()["kinds"]
    before = client.get("/api/v1/board/post_035").json()["reaction_counts"]["me_too"]
    assert client.post("/api/v1/board/post_035/reactions/me_too", headers=h).json()["me_too"] == before
    assert client.delete("/api/v1/board/post_035/reactions/me_too", headers=h).json()["me_too"] == before - 1


def test_deleted_reply_stays_deleted_after_reports(client):
    resident, owner, admin = token(client, "resident"), token(client, "owner"), token(client, "admin")
    post = client.get("/api/v1/board").json()["items"][0]
    rid = client.post(f"/api/v1/board/{post['id']}/replies", headers=resident, json={"text": "Short lived"}).json()["id"]
    assert client.post(f"/api/v1/board/replies/{rid}/report", headers=owner, json={"reason": "spam"}).status_code < 300
    assert client.delete(f"/api/v1/board/replies/{rid}", headers=resident).status_code == 200
    # A new report can't be filed on it, even one that would hide it at once.
    r = client.post(f"/api/v1/board/replies/{rid}/report", headers=owner, json={"reason": "personal_info"})
    assert r.status_code == 404
    # Keeping the reply on the earlier report doesn't bring it back.
    items = client.get("/api/v1/admin/queue", headers=admin).json()
    item = next(i for i in items if i["kind"] == "reported_reply" and i.get("snapshot") == "Short lived")
    assert client.post(f"/api/v1/admin/queue/{item['id']}/decision", headers=admin,
                       json={"decision": "reject", "reason_code": "no_rule"}).status_code == 200
    assert all(x["id"] != rid or x["deleted"] for x in client.get(f"/api/v1/board/{post['id']}").json()["replies"])


def test_board_orders_new_approvals_by_when_they_were_published(client):
    resident, admin = token(client, "resident"), token(client, "admin")
    pid = client.post("/api/v1/board", headers=resident,
                      json={"kind": "general", "title": "Waited a long time", "body": "Written weeks ago."}).json()["id"]
    # As if it had been waiting for review since before every post now on the board.
    with SessionLocal() as db:
        db.get(BoardPost, pid).created = "2026-01-05T09:00"
        db.commit()
    assert client.post(f"/api/v1/admin/queue/post:{pid}/decision", headers=admin,
                       json={"decision": "approve"}).status_code == 200
    first = client.get("/api/v1/board?limit=1").json()["items"][0]
    assert first["id"] == pid
    assert first["created"] == "2026-01-05T09:00"          # still says when it was written
    assert first["published"] > first["created"]


def test_posts_without_a_publish_time_keep_their_written_order(client):
    items = client.get("/api/v1/board?limit=100").json()["items"]
    older = [p["created"] for p in items if p["published"] is None]
    assert older == sorted(older, reverse=True)


def test_every_approved_post_is_on_exactly_one_page(client):
    total = client.get("/api/v1/board?limit=1").json()["total"]
    seen = [p["id"] for offset in range(0, total, 20)
            for p in client.get(f"/api/v1/board?limit=20&offset={offset}").json()["items"]]
    assert len(seen) == total == len(set(seen))


def test_board_says_which_posts_the_admin_wrote(client):
    assert client.get("/api/v1/board/post_002").json()["from_admin"] is True
    resident = client.get("/api/v1/board/post_081").json()
    assert resident["from_admin"] is False
    assert not {"author_user_id", "user_id", "email"} & set(resident)
