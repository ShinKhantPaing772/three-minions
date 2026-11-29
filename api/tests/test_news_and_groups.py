"""Local news and community groups: public lists that send people on, and never say who anyone is."""
import re

from app.db import SessionLocal
from app.models import Record, User

ACCOUNT_ID = re.compile(r'"u_[a-z0-9_]+"')
EMAIL_ADDRESS = re.compile(r"[\w.+-]+@[\w-]+(\.[\w-]+)+")
PRIVATE_KEYS = {"user_id", "byline_user_id", "visitor_id", "session_id", "email", "members", "memberships", "organisers"}


def _keys(value) -> set[str]:
    if isinstance(value, dict):
        return set(value) | {k for v in value.values() for k in _keys(v)}
    if isinstance(value, list):
        return {k for v in value for k in _keys(v)}
    return set()


def _stories(client) -> dict:
    return {s["id"]: s for s in client.get("/api/v1/news").json()["stories"]}


def test_news_is_newest_first_and_links_out_to_each_outlet(client):
    r = client.get("/api/v1/news")
    assert r.status_code == 200
    stories, outlets = r.json()["stories"], {o["id"]: o for o in r.json()["outlets"]}
    assert len(stories) == 32 and len(outlets) == 3
    assert [s["published"] for s in stories] == sorted((s["published"] for s in stories), reverse=True)
    for s in stories:
        assert s["outlet"] == {k: outlets[s["outlet"]["id"]][k] for k in ("id", "name", "website")}
        assert s["url"].startswith(s["outlet"]["website"])  # the full story is on the outlet's own site
    assert sum(o["stories"] for o in outlets.values()) == len(stories)


def test_bylines_and_mentions_are_names(client):
    stories = _stories(client)
    assert stories["news_001"]["byline"] == "Rania Ashdown"  # the reporter's display name, not the account
    assert any(s["byline"] == "Staff" for s in stories.values())  # a written byline stays as written
    assert stories["news_002"]["about"] == {"kind": "event", "id": "evt_001", "name": "Santa Claus Parade", "street": None}
    assert stories["news_004"]["about"]["kind"] == "business" and stories["news_004"]["about"]["name"]
    assert all(ref["name"] for s in stories.values() for ref in [s["about"], *s["mentions"]] if ref)


def test_a_closed_account_names_nobody_and_a_hidden_event_drops_out(client):
    with SessionLocal() as db:
        db.get(User, "u_030").account_status = "erased"
        event = db.get(Record, ("events", "evt_001"))
        before = dict(event.data)
        event.data = {**before, "hidden": {"state": "removed", "at": "2026-11-28T09:00"}}
        db.commit()
    try:
        r = client.get("/api/v1/news")
        stories = {s["id"]: s for s in r.json()["stories"]}
        assert stories["news_001"]["byline"] is None and "Rania Ashdown" not in r.text
        assert stories["news_002"]["about"] is None  # the story stays; the link to the removed event goes
    finally:
        with SessionLocal() as db:
            db.get(User, "u_030").account_status = "active"
            db.get(Record, ("events", "evt_001")).data = before
            db.commit()


def test_groups_list_public_fields_with_named_meeting_places(client):
    r = client.get("/api/v1/groups")
    assert r.status_code == 200
    groups = r.json()
    assert len(groups) == 15
    assert [g["name"].casefold() for g in groups] == sorted(g["name"].casefold() for g in groups)
    by_id = {g["id"]: g for g in groups}
    assert set(by_id["fergie-pipe-band"]) == {"id", "name", "description", "kind", "verification",
                                              "membership_policy", "website", "external_url", "meets"}
    assert by_id["fergie-pipe-band"]["meets"]["venue"]["name"] == "Fergie Pipe & Drum School"
    assert by_id["st-andrews"]["meets"]["venue"] == {"kind": "place", "id": "st-andrews-hall",
                                                     "name": "St. Andrew's Church Hall", "street": "Kirk Street"}
    assert {g["verification"] for g in groups} == {"verified", "pending", "unverified"}
    online = by_id["fergie-community-fb"]
    assert online["meets"] is None and online["external_url"].startswith("https://")
    assert all(g["website"] or g["external_url"] for g in groups)  # every group can be reached on its own site
    assert all(g["meets"]["venue"]["name"] for g in groups if g["meets"])


def test_news_and_groups_never_carry_people(client):
    for path in ("/news", "/groups"):
        r = client.get(f"/api/v1{path}")
        assert r.status_code == 200
        assert "user_id" not in r.text and "visitor_id" not in r.text, path
        assert not _keys(r.json()) & PRIVATE_KEYS, (path, _keys(r.json()) & PRIVATE_KEYS)
        assert not ACCOUNT_ID.search(r.text), (path, ACCOUNT_ID.findall(r.text)[:3])
        assert not EMAIL_ADDRESS.search(r.text), path
