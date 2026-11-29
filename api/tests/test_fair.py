import json
from datetime import datetime
from pathlib import Path

import pytest
from sqlalchemy import select

from app.db import SessionLocal
from app.models import BusinessRole, Reply, ReviewItem
from app.services import fair, ratelimit
from app.services.hours import now_in_town
from tests.conftest import token

API = "/api/v1"
SEED_QUEUE = Path(__file__).resolve().parents[2] / "data" / "seed" / "review_queue.json"
# The sample cases the demo admin is shown deciding. Named from the seed's own list, because an ID made
# while the tests run is random and can start the same way, such as rq_04a9f3c1.
WALKTHROUGH = {i["id"] for i in json.loads(SEED_QUEUE.read_text(encoding="utf-8")) if i["id"].startswith(("rq_00", "rq_04"))}


@pytest.fixture(autouse=True)
def fresh_limits():
    ratelimit._hits.clear()


def who(client):
    return {r: token(client, r) for r in ("admin", "owner", "resident")}


def pending(client, admin, kind=""):
    return client.get(f"{API}/admin/queue" + (f"?kind={kind}" if kind else ""), headers=admin).json()


def decide(client, admin, item_id, decision, code=None, note=None):
    return client.post(f"{API}/admin/queue/{item_id}/decision", headers=admin,
                       json={"decision": decision, "reason_code": code, "reason": note})


def reported_reply(client, text, why="off_topic", post="post_001"):
    """The demo resident replies, the demo owner reports it. Returns (reply id, queue item id)."""
    h = who(client)
    rid = client.post(f"{API}/board/{post}/replies", headers=h["resident"], json={"text": text}).json()["id"]
    assert client.post(f"{API}/board/replies/{rid}/report", headers=h["owner"], json={"reason": why}).status_code < 300
    item = next(i for i in pending(client, h["admin"], "reported_reply") if i["snapshot"] == text)
    return rid, item["id"]


def removal(client, resident, item_id):
    return next((d for d in client.get(f"{API}/decisions/mine", headers=resident).json() if d["id"] == item_id), None)


def shown(client, rid, post="post_001"):
    return any(r["id"] == rid and not r["deleted"] for r in client.get(f"{API}/board/{post}").json()["replies"])


# ---- Reasons --------------------------------------------------------------

def test_turning_down_or_removing_needs_a_reason_from_the_list(client):
    admin = who(client)["admin"]
    rid, item = reported_reply(client, "Needs a reason either way")
    for decision, code, note in (("approve", None, None), ("approve", "because", None), ("approve", "no_rule", None),
                                 ("reject", None, "I just think so"), ("approve", "other", "  no ")):
        assert decide(client, admin, item, decision, code, note).status_code == 422, (decision, code)
    assert shown(client, rid)
    assert decide(client, admin, item, "approve", "off_topic").status_code == 200


def test_accepting_something_needs_no_reason(client):
    h = who(client)
    pid = client.post(f"{API}/board", headers=h["resident"], json={"kind": "general", "title": "No reason needed", "body": "Hello all"}).json()["id"]
    assert decide(client, h["admin"], f"post:{pid}", "approve").status_code == 200


def test_a_rejected_post_never_gets_a_reason_the_admin_did_not_choose(client):
    h = who(client)
    pid = client.post(f"{API}/board", headers=h["resident"], json={"kind": "general", "title": "Rejected once", "body": "Hello all"}).json()["id"]
    assert decide(client, h["admin"], f"post:{pid}", "reject").status_code == 422
    assert decide(client, h["admin"], f"post:{pid}", "reject", "spam", "It sells something").status_code == 200
    mine = next(p for p in client.get(f"{API}/board/mine", headers=h["resident"]).json() if p["id"] == pid)
    assert mine["rejection_reason"] == f"{fair.REASONS['spam']}. It sells something"


def test_every_waiting_item_lists_the_reasons_each_choice_needs(client):
    admin = who(client)["admin"]
    for item in pending(client, admin):
        for decision, options in item["reason_options"].items():
            expected = fair.options(item["kind"], decision, item.get("action"))
            assert (options and [o["code"] for o in options]) == (expected and list(expected))
        assert item["reason_options"]["reject"], item["id"]  # turning someone down always needs one


# ---- Nobody judges their own case ----------------------------------------

def test_an_admin_cannot_decide_what_they_sent_or_wrote_or_what_is_theirs(client):
    h = who(client)
    admin = h["admin"]
    me = client.get(f"{API}/auth/me", headers=admin).json()["id"]
    # Sent by the admin.
    sent = client.post(f"{API}/businesses/thistle-and-thorn/flag", headers=admin, json={"details": "The admin's own report"}).json()["queue_id"]
    # Written by the admin, reported by someone else.
    rid = client.post(f"{API}/board/post_001/replies", headers=admin, json={"text": "The admin's own reply"}).json()["id"]
    client.post(f"{API}/board/replies/{rid}/report", headers=h["resident"], json={"reason": "spam"})
    wrote = next(i for i in pending(client, admin, "reported_reply") if i["snapshot"] == "The admin's own reply")["id"]
    # About a business the admin is part of.
    about = client.post(f"{API}/businesses/hartley-plumbing/flag", headers=h["resident"], json={"details": "About the admin's shop"}).json()["queue_id"]
    with SessionLocal() as db:
        role = BusinessRole(user_id=me, business_id="hartley-plumbing", role="staff")
        db.add(role)
        db.commit()
        role_id = role.id
    try:
        items = {i["id"]: i for i in pending(client, admin)}
        for item_id in (sent, wrote, about):
            assert "Another admin needs to decide it" in items[item_id]["conflict"], item_id
            for decision in ("approve", "reject"):
                r = decide(client, admin, item_id, decision, "other", "Trying anyway")
                assert r.status_code == 403, (item_id, r.text)
        assert all(i["id"] in {x["id"] for x in pending(client, admin)} for i in ({"id": sent}, {"id": wrote}, {"id": about}))
    finally:
        with SessionLocal() as db:
            db.delete(db.get(BusinessRole, role_id))
            db.commit()


def test_the_demo_admin_is_free_to_decide_the_walkthrough_items(client):
    admin = who(client)["admin"]
    assert WALKTHROUGH
    assert not [i["id"] for i in pending(client, admin) if i["conflict"] and i["id"] in WALKTHROUGH]


# ---- Telling the author, and one appeal ----------------------------------

def test_the_author_is_told_why_and_nothing_about_who_reported(client):
    h = who(client)
    rid, item = reported_reply(client, "Told why this went")
    decide(client, h["admin"], item, "approve", "attack", "Please leave names out")
    got = removal(client, h["resident"], item)
    assert got["reason"] == f"{fair.REASONS['attack']}. Please leave names out"
    assert got["words"] == "Told why this went" and got["can_appeal"] and got["where"]["href"] == "/board/post_001"
    text = client.get(f"{API}/decisions/mine", headers=h["resident"]).text
    assert "u_demo" not in text and "Demo Business Owner" not in text and "Demo Admin" not in text and "report" not in text.lower()
    assert removal(client, h["owner"], item) is None
    assert client.get(f"{API}/decisions/mine").status_code == 401


def test_only_the_author_can_appeal_and_only_once(client):
    h = who(client)
    _, item = reported_reply(client, "Appeal this one once")
    url = f"{API}/decisions/{item}/appeal"
    body = {"details": "I think this was fair to say."}
    assert client.post(url, headers=h["resident"], json=body).status_code == 404  # not removed yet
    decide(client, h["admin"], item, "approve", "off_topic")
    assert client.post(url, json=body).status_code == 401
    assert client.post(url, headers=h["owner"], json=body).status_code == 404
    assert client.post(url, headers=h["resident"], json={"details": "short"}).status_code == 422
    assert client.post(url, headers=h["resident"], json=body).status_code == 202
    assert client.post(url, headers=h["resident"], json=body).status_code == 409
    assert removal(client, h["resident"], item)["appeal"]["state"] == "waiting"


@pytest.mark.parametrize("decision, code, back, state", [("approve", "no_rule", True, "restored"),
                                                         ("reject", "off_topic", False, "declined")])
def test_an_admin_answers_an_appeal_with_a_reason(client, decision, code, back, state):
    h = who(client)
    rid, item = reported_reply(client, f"Answer this appeal: {state}")
    decide(client, h["admin"], item, "approve", "off_topic")
    client.post(f"{API}/decisions/{item}/appeal", headers=h["resident"], json={"details": "Please look again."})
    waiting = next(i for i in pending(client, h["admin"], "appeal") if i["id"] == f"appeal:{item}")
    assert waiting["details"] == "Please look again." and waiting["note"]  # same admin removed it
    assert decide(client, h["resident"], waiting["id"], decision, code).status_code == 403
    assert decide(client, h["admin"], waiting["id"], decision).status_code == 422
    assert decide(client, h["admin"], waiting["id"], decision, code).status_code == 200
    assert shown(client, rid) is back
    got = removal(client, h["resident"], item)
    assert got["appeal"]["state"] == state and got["appeal"]["reason"] == fair.REASONS[code] and not got["can_appeal"]
    assert got["reason"] == fair.REASONS["off_topic"]  # why it was removed isn't overwritten
    assert decide(client, h["admin"], waiting["id"], decision, code).status_code == 404
    done = client.get(f"{API}/admin/queue?status=decided&kind=appeal", headers=h["admin"]).json()
    assert next(i for i in done if i["id"] == waiting["id"])["decision_reason"] == fair.REASONS[code]


def test_keeping_a_second_report_does_not_bring_a_removed_reply_back(client):
    h = who(client)
    rid, first = reported_reply(client, "Reported twice over")
    client.post(f"{API}/board/replies/{rid}/report", headers=h["admin"], json={"reason": "spam"})
    with SessionLocal() as db:
        ids = [i.id for i in db.scalars(select(ReviewItem).where(ReviewItem.kind == "reported_reply", ReviewItem.status == "pending"))
               if i.data.get("reply_id") == rid and i.id != first]
        second = db.get(ReviewItem, ids[0])
        second.submitted_by = None  # as if someone other than the admin had sent it
        db.commit()
    decide(client, h["admin"], first, "approve", "spam")
    assert decide(client, h["admin"], ids[0], "reject", "no_rule").status_code == 200
    assert not shown(client, rid)
    with SessionLocal() as db:
        assert db.get(Reply, rid).status == "removed"


def test_personal_details_behind_an_appeal_are_sent_only_when_asked_for(client):
    h = who(client)
    # The sample data has one appeal waiting, about a reply that identified a home.
    listing = client.get(f"{API}/admin/queue", headers=h["admin"])
    assert "yellow house" not in listing.text
    item = next(i for i in listing.json() if i["id"] == "appeal:rq_041")
    assert item["can_reveal"] and item["snapshot"] is None
    assert client.get(f"{API}/admin/appeals/rq_041/words", headers=h["resident"]).status_code == 403
    assert "yellow house" in client.get(f"{API}/admin/appeals/rq_041/words", headers=h["admin"]).json()["words"]
    assert decide(client, h["admin"], "appeal:rq_041", "reject", "personal_info").status_code == 200
    assert client.get(f"{API}/admin/appeals/rq_041/words", headers=h["admin"]).status_code == 404
    assert "yellow house" not in client.get(f"{API}/admin/queue?status=decided", headers=h["admin"]).text


def test_an_admin_deleting_a_comment_needs_a_reason_its_author_sees(client):
    h = who(client)
    eid = next(e["id"] for e in client.get(f"{API}/events").json() if e["organizer"]["kind"] == "town")
    url = f"{API}/events/{eid}/comments"
    cid = client.post(url, headers=h["resident"], json={"text": "Removed from the page itself"}).json()["id"]
    assert client.delete(f"{url}/{cid}", headers=h["admin"]).status_code == 422
    assert client.delete(f"{url}/{cid}?reason_code=off_topic", headers=h["admin"]).status_code == 200
    got = next(d for d in client.get(f"{API}/decisions/mine", headers=h["resident"]).json() if d["words"] == "Removed from the page itself")
    assert got["reason"] == fair.REASONS["off_topic"] and got["can_appeal"]


def test_deleting_your_own_comment_is_not_a_removal_to_appeal(client):
    h = who(client)
    eid = client.get(f"{API}/events").json()[0]["id"]
    url = f"{API}/events/{eid}/comments"
    cid = client.post(url, headers=h["resident"], json={"text": "I will delete this myself"}).json()["id"]
    assert client.delete(f"{url}/{cid}", headers=h["resident"]).status_code == 200
    assert "I will delete this myself" not in client.get(f"{API}/decisions/mine", headers=h["resident"]).text


# ---- Checking a claim -----------------------------------------------------

def new_claim(client, business):
    h = who(client)
    return client.post(f"{API}/businesses/{business}/claim", headers=h["resident"],
                       json={"details": "Please check with the business."}).json()["queue_id"]


def test_verifying_an_owner_needs_to_say_how_it_was_checked(client):
    h = who(client)
    item = new_claim(client, "fergie-tree-care")
    for check in (None, "", "trust_me"):
        r = client.post(f"{API}/admin/queue/{item}/decision", headers=h["admin"], json={"decision": "approve", "check": check})
        assert r.status_code == 422, check
    assert next(i for i in pending(client, h["admin"], "claim") if i["id"] == item)
    r = client.post(f"{API}/admin/queue/{item}/decision", headers=h["admin"], json={"decision": "approve", "check": "listed_phone"})
    assert r.status_code == 200, r.text
    done = client.get(f"{API}/admin/queue?status=decided&kind=claim", headers=h["admin"]).json()
    assert next(i for i in done if i["id"] == item)["checked_how"] == fair.CLAIM_CHECKS["listed_phone"]
    assert "checked_how" not in client.get(f"{API}/requests/mine", headers=h["resident"]).text


def test_turning_a_claim_down_needs_a_reason_but_no_check(client):
    h = who(client)
    item = new_claim(client, "highland-grind")
    assert decide(client, h["admin"], item, "reject", "unverified").status_code == 200


def test_a_listed_phone_or_website_is_only_offered_when_there_is_one():
    class Listing:
        data = {"phone": "+1-519-555-0000", "website": None}
    assert [c["code"] for c in fair.claim_checks(Listing())] == ["listed_phone", "in_person", "registration"]


def test_every_waiting_claim_lists_the_ways_to_check_it(client):
    claims = pending(client, who(client)["admin"], "claim")
    assert claims and all({"in_person", "registration"} <= {c["code"] for c in i["check_options"]} for i in claims)


# ---- Waiting --------------------------------------------------------------

@pytest.mark.parametrize("sent, late", [("2026-11-28T09:00", False), ("2026-11-21T12:00", False),
                                        ("2026-11-20T12:01", False), ("2026-11-20T12:00", True), (None, False)])
def test_overdue_means_more_than_the_target_in_full_days(sent, late):
    assert fair.overdue(sent, datetime(2026, 11, 28, 12, 0)) is late


def test_waiting_items_say_whether_they_are_overdue(client):
    h = who(client)
    fresh = client.post(f"{API}/businesses/thistle-and-thorn/flag", headers=h["resident"],
                        json={"details": "A brand new report."}).json()["queue_id"]
    items = {i["id"]: i for i in pending(client, h["admin"])}
    assert items[fresh]["overdue"] is False and items[fresh]["target_days"] == fair.REVIEW_TARGET_DAYS
    assert not any(i["overdue"] for k, i in items.items() if k.startswith("event:"))
    for i in items.values():
        if not i["id"].startswith("event:"):
            assert i["overdue"] is fair.overdue(i["submitted"], now_in_town()), i["id"]
