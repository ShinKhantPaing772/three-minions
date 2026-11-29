"""Thanks and Helpful on replies, shoutouts and owners' updates: totals only, your own to give and take back."""
from sqlalchemy import select

from app.db import SessionLocal
from app.models import Record, Reply
from tests.conftest import token


def _visible_reply(not_by: str) -> Reply:
    with SessionLocal() as db:
        return next(r for r in db.scalars(select(Reply).where(Reply.status == "visible"))
                    if r.data.get("author_user_id") != not_by and r.post_id == "post_155")


def _count(client, reply: Reply, kind: str) -> int:
    post = client.get(f"/api/v1/board/{reply.post_id}").json()
    return next(r for r in post["replies"] if r["id"] == reply.id)["reactions"][kind]


def test_reply_totals_are_public_and_name_nobody(client):
    post = client.get("/api/v1/board/post_155").json()
    shown = [r for r in post["replies"] if not r["deleted"]]
    assert shown and all(set(r["reactions"]) == {"thanks", "helpful"} for r in shown)
    assert "user_id" not in str([r["reactions"] for r in shown])


def test_thanks_on_a_reply_and_taking_it_back(client):
    h = token(client, "resident")
    reply = _visible_reply("u_demo_resident")
    url = f"/api/v1/reactions/reply/{reply.id}/helpful"
    client.delete(url, headers=h)
    before = _count(client, reply, "helpful")
    assert client.post(url, headers=h).json()["helpful"] == before + 1
    assert client.post(url, headers=h).json()["helpful"] == before + 1  # twice counts once
    assert client.get(f"/api/v1/reactions/reply/mine?ids={reply.id}", headers=h).json() == {"reacted": {reply.id: ["helpful"]}, "own": []}
    assert client.delete(url, headers=h).json()["helpful"] == before
    assert _count(client, reply, "helpful") == before


def test_signed_out_people_cant_react(client):
    reply = _visible_reply("")
    assert client.post(f"/api/v1/reactions/reply/{reply.id}/thanks").status_code == 401


def test_each_kind_takes_only_its_own_reactions(client):
    h = token(client, "resident")
    reply = _visible_reply("u_demo_resident")
    assert client.post(f"/api/v1/reactions/reply/{reply.id}/me_too", headers=h).status_code == 422
    shoutout = client.get("/api/v1/businesses/thistle-and-thorn/shoutouts").json()["items"][-1]
    assert client.post(f"/api/v1/reactions/shoutout/{shoutout['id']}/helpful", headers=h).status_code == 422
    assert client.post(f"/api/v1/reactions/post/{reply.post_id}/thanks", headers=h).status_code == 404


def test_no_reacting_to_what_you_wrote(client):
    h = token(client, "resident")
    with SessionLocal() as db:
        mine = next((r for r in db.scalars(select(Record).where(Record.collection == "shoutouts"))
                     if r.data.get("author_user_id") == "u_demo_resident" and r.data.get("status") == "approved"), None)
    assert mine is not None
    assert client.post(f"/api/v1/reactions/shoutout/{mine.id}/thanks", headers=h).status_code == 403
    # The page is told it's theirs, so it shows the totals without buttons.
    assert client.get(f"/api/v1/reactions/shoutout/mine?ids={mine.id}", headers=h).json()["own"] == [mine.id]


def test_thanks_on_an_owners_update(client):
    h = token(client, "resident")
    update = client.get("/api/v1/businesses/two-rivers-hvac").json()["updates"][0]
    url = f"/api/v1/reactions/business_update/{update['id']}/thanks"
    client.delete(url, headers=h)
    before = update["reactions"]["thanks"] if update["reactions"] else 0
    assert client.post(url, headers=h).json()["thanks"] >= before
    after = next(u for u in client.get("/api/v1/businesses/two-rivers-hvac").json()["updates"] if u["id"] == update["id"])
    assert after["reactions"]["thanks"] == client.delete(url, headers=h).json()["thanks"] + 1


def test_hidden_things_take_no_reactions(client):
    h = token(client, "resident")
    with SessionLocal() as db:
        pending = next(r for r in db.scalars(select(Record).where(Record.collection == "shoutouts")) if r.data.get("status") == "pending")
    assert client.post(f"/api/v1/reactions/shoutout/{pending.id}/thanks", headers=h).status_code == 404
    assert client.post("/api/v1/reactions/reply/rep_nope/thanks", headers=h).status_code == 404
