import json
import re
from pathlib import Path

import pytest

from app.core.security import create_token
from app.db import SessionLocal
from app.models import User
from app.services import ratelimit
from tests.conftest import token

SEED = Path(__file__).resolve().parents[2] / "data" / "seed"
MINE = "evt_042"  # organized by the demo owner's bakery
API = "/api/v1"


@pytest.fixture(autouse=True)
def fresh_limits():
    ratelimit._hits.clear()


def form(**over):
    return {"title": "Sourdough morning", "type": "class", "description": "Bring a jar.", "starts": "2099-03-07T09:00",
            "ends": "2099-03-07T11:00", "attendance_mode": "in_person", "location_text": "59 Market Square",
            "organizer": {"kind": "business", "id": "bannock-bakehouse"}, "is_free": True, "tickets": [], **over}


def who(client):
    return {r: token(client, r) for r in ("admin", "owner", "resident")}


def group_organiser():
    """A seed person who organizes a group, and that group. No demo account does."""
    rows = json.loads((SEED / "memberships.json").read_text())
    with SessionLocal() as db:
        for m in rows:
            user = db.get(User, m["user_id"])
            if m["role"] == "organiser" and m["status"] == "active" and user and user.account_status == "active" and "admin" not in user.roles:
                return {"Authorization": f"Bearer {create_token(user)}"}, m["group_id"]
    raise AssertionError("no organiser in the seed")


def queue(client, admin):
    return client.get(f"{API}/admin/queue", headers=admin).json()


def decide(client, admin, item_id, decision, reason=None):
    return client.post(f"{API}/admin/queue/{item_id}/decision", headers=admin,
                       json={"decision": decision, "reason_code": "other", "reason": reason or "A reason for the test", "check": "in_person"})


def listed(client):
    return {e["id"] for e in client.get(f"{API}/events?include_past=true").json()}


def create_live(client, admin, **over):
    r = client.post(f"{API}/events", headers=admin, json={"event": form(**over)})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def test_only_people_who_run_an_organizer_can_create_for_it(client):
    h = who(client)
    body = {"event": form()}
    assert client.post(f"{API}/events", json=body).status_code == 401
    assert client.post(f"{API}/events", headers=h["resident"], json=body).status_code == 403
    for organizer in ({"kind": "business", "id": "hartley-plumbing"}, {"kind": "town", "id": "fergie"}):
        r = client.post(f"{API}/events", headers=h["owner"], json={"event": form(organizer=organizer)})
        assert r.status_code == 403
    assert client.get(f"{API}/event-organizers", headers=h["resident"]).json()["organizers"] == []
    names = {o["id"] for o in client.get(f"{API}/event-organizers", headers=h["owner"]).json()["organizers"]}
    assert "bannock-bakehouse" in names and "hartley-plumbing" not in names


def test_a_group_organiser_manages_their_group_only(client):
    headers, group = group_organiser()
    ok = client.post(f"{API}/events", headers=headers, json={"event": form(title="Group night", organizer={"kind": "group", "id": group})})
    assert ok.status_code == 201 and ok.json()["status"] == "pending"
    assert client.post(f"{API}/events", headers=headers, json={"event": form()}).status_code == 403
    assert client.get(f"{API}/events/{MINE}/manage", headers=headers).status_code == 403


def test_an_owners_new_event_is_published_only_after_review(client):
    h = who(client)
    made = client.post(f"{API}/events", headers=h["owner"], json={"event": form(title="Review me first")}).json()
    assert made["status"] == "pending" and made["id"] not in listed(client)
    assert client.get(f"{API}/events/{made['id']}").status_code == 404
    again = client.post(f"{API}/events", headers=h["owner"], json={"event": form(title="Review me first")})
    assert again.status_code == 409
    item = next(i for i in queue(client, h["admin"]) if i.get("event_id") == made["id"])
    assert item["action"] == "create" and {p["field"] for p in item["preview"]} >= {"title", "starts"}
    assert decide(client, h["admin"], item["id"], "approve").status_code == 200
    shown = client.get(f"{API}/events/{made['id']}").json()
    assert shown["starts"] == "2099-03-07T09:00-05:00" and shown["history"][0]["source"] == "organizer"
    mine = client.get(f"{API}/requests/mine", headers=h["owner"]).json()
    assert next(r for r in mine if r.get("event_id") == made["id"])["status"] == "approved"


@pytest.mark.parametrize("bad", [
    {"starts": "next Tuesday"}, {"starts": "2099-02-30T10:00"}, {"starts": "2099-03-07T09:00-05:00"}, {"starts": ""},
    {"ends": "2099-03-07T08:00"}, {"title": "x"}, {"type": "party"}, {"location_text": " "},
    {"attendance_mode": "online", "online_url": None}, {"rsvp_url": "javascript:alert(1)"},
    {"is_free": False, "tickets": [{"name": "Adult", "price": -1}]}, {"capacity": 0},
    {"organizer": {"kind": "business", "id": "nope"}}, {"moderation_status": "approved"},
])
def test_bad_events_are_refused_and_the_list_keeps_working(client, bad):
    h = who(client)
    r = client.post(f"{API}/events", headers=h["admin"], json={"event": form(**bad)})
    assert r.status_code == 422, (bad, r.text)
    assert client.get(f"{API}/events").status_code == 200


def test_past_times_are_refused_for_new_events(client):
    r = client.post(f"{API}/events", headers=who(client)["owner"],
                    json={"event": form(starts="2001-01-01T10:00", ends=None)})
    assert r.status_code == 422


def test_an_edit_waits_and_the_old_version_stays_public(client):
    h = who(client)
    eid = create_live(client, h["admin"], title="Original title")
    page = client.get(f"{API}/events/{eid}/manage", headers=h["owner"]).json()
    same = client.put(f"{API}/events/{eid}", headers=h["owner"], json={"event": page["event"], "base_version": page["version"]})
    assert same.status_code == 422  # nothing changed
    changed = {**page["event"], "title": "New title", "starts": "2099-03-08T09:00", "ends": "2099-03-08T11:00"}
    r = client.put(f"{API}/events/{eid}", headers=h["owner"], json={"event": changed, "base_version": page["version"]})
    assert r.json()["status"] == "pending"
    assert client.get(f"{API}/events/{eid}").json()["title"] == "Original title"
    item = next(i for i in queue(client, h["admin"]) if i.get("event_id") == eid)
    assert {"field": "title", "old": "Original title", "new": "New title"} in item["preview"]
    assert decide(client, h["admin"], item["id"], "approve").status_code == 200
    now = client.get(f"{API}/events/{eid}").json()
    assert now["title"] == "New title" and now["event_status"] == "rescheduled"
    assert now["previous_starts"] == ["2099-03-07T09:00-05:00"]


def test_an_older_edit_cannot_overwrite_a_newer_change(client):
    h = who(client)
    eid = create_live(client, h["admin"], title="Moving target")
    page = client.get(f"{API}/events/{eid}/manage", headers=h["owner"]).json()
    client.put(f"{API}/events/{eid}", headers=h["owner"],
               json={"event": {**page["event"], "title": "Owner's idea"}, "base_version": page["version"]})
    client.put(f"{API}/events/{eid}", headers=h["admin"],
               json={"event": {**page["event"], "title": "Admin's fix"}, "base_version": page["version"]})
    item = next(i for i in queue(client, h["admin"]) if i.get("event_id") == eid)
    assert decide(client, h["admin"], item["id"], "approve").status_code == 409
    assert client.get(f"{API}/events/{eid}").json()["title"] == "Admin's fix"
    stale = client.put(f"{API}/events/{eid}", headers=h["admin"],
                       json={"event": {**page["event"], "title": "Stale"}, "base_version": page["version"]})
    assert stale.status_code == 409
    assert decide(client, h["admin"], item["id"], "reject").status_code == 200


def test_editing_cannot_hand_an_event_to_or_take_it_from_someone_else(client):
    h = who(client)
    theirs = create_live(client, h["admin"], title="Not the bakery's", organizer={"kind": "business", "id": "hartley-plumbing"})
    assert client.put(f"{API}/events/{theirs}", headers=h["owner"], json={"event": form(), "base_version": 1}).status_code == 403
    assert client.post(f"{API}/events/{theirs}/actions", headers=h["owner"],
                       json={"action": "remove", "reason": "not mine"}).status_code == 403
    eid = create_live(client, h["admin"], title="The bakery's")
    moved = client.put(f"{API}/events/{eid}", headers=h["owner"],
                       json={"event": form(title="The bakery's", organizer={"kind": "business", "id": "hartley-plumbing"}), "base_version": 1})
    assert moved.status_code == 403


def test_removal_hides_at_once_and_an_admin_can_restore_or_confirm(client):
    h = who(client)
    eid = create_live(client, h["admin"], title="Hide me")
    client.post(f"{API}/events/{eid}/comments", headers=h["resident"], json={"text": "See you there"})
    url = f"{API}/events/{eid}/actions"
    assert client.post(url, headers=h["resident"], json={"action": "remove", "reason": "I say so"}).status_code == 403
    assert client.post(url, headers=h["owner"], json={"action": "remove", "reason": "Listed twice"}).json()["status"] == "pending"
    assert eid not in listed(client)
    assert client.get(f"{API}/events/{eid}").json() == {"id": eid, "unavailable": "review"}
    assert client.get(f"{API}/events/{eid}/comments").status_code == 404
    assert client.post(url, headers=h["owner"], json={"action": "remove", "reason": "Listed twice"}).status_code == 409
    items = queue(client, h["admin"])
    assert items[0]["urgent"]  # removals and cancellations come first
    item = next(i for i in items if i.get("event_id") == eid)
    assert client.post(f"{API}/admin/events/{eid}/restore", headers=h["admin"]).status_code == 409
    decide(client, h["admin"], item["id"], "reject", "It isn't a duplicate")
    assert eid in listed(client) and client.get(f"{API}/events/{eid}/comments").json()[0]["text"] == "See you there"

    client.post(url, headers=h["owner"], json={"action": "remove", "reason": "Really remove it"})
    item = next(i for i in queue(client, h["admin"]) if i.get("event_id") == eid)
    decide(client, h["admin"], item["id"], "approve")
    assert client.get(f"{API}/events/{eid}").json()["unavailable"] == "removed" and eid not in listed(client)
    assert client.post(f"{API}/admin/events/{eid}/restore", headers=h["owner"]).status_code == 403
    assert client.post(f"{API}/admin/events/{eid}/restore", headers=h["admin"]).status_code == 200
    assert eid in listed(client)


@pytest.mark.parametrize("action,state", [("cancel", "cancelled"), ("postpone", "postponed")])
def test_cancel_and_postpone_show_at_once_and_can_be_undone(client, action, state):
    h = who(client)
    eid = create_live(client, h["admin"], title=f"To be {state}")
    client.post(f"{API}/events/{eid}/actions", headers=h["owner"], json={"action": action, "reason": "Oven broke"})
    assert client.get(f"{API}/events/{eid}").json()["event_status"] == state and eid in listed(client)
    item = next(i for i in queue(client, h["admin"]) if i.get("event_id") == eid)
    assert item["urgent"] and item["action"] == action
    decide(client, h["admin"], item["id"], "reject")
    assert client.get(f"{API}/events/{eid}").json()["event_status"] == "scheduled"


def test_a_pending_edit_never_unhides_an_event(client):
    h = who(client)
    eid = create_live(client, h["admin"], title="Edit then remove")
    client.put(f"{API}/events/{eid}", headers=h["owner"], json={"event": form(title="Edited later"), "base_version": 1})
    edit = next(i for i in queue(client, h["admin"]) if i.get("event_id") == eid)
    client.post(f"{API}/events/{eid}/actions", headers=h["admin"], json={"action": "remove", "reason": "Wrong listing"})
    assert decide(client, h["admin"], edit["id"], "approve").status_code == 409
    assert eid not in listed(client)


def test_a_repeating_events_dates_cannot_change(client):
    h = who(client)
    seed = json.loads((SEED / "events.json").read_text())
    eid = next(e["id"] for e in seed if e["recurrence"] and e["moderation_status"] == "approved")
    page = client.get(f"{API}/events/{eid}/manage", headers=h["admin"]).json()
    assert page["repeats"]
    moved = {**page["event"], "starts": "2099-01-01T10:00", "ends": None}
    assert client.put(f"{API}/events/{eid}", headers=h["admin"], json={"event": moved, "base_version": page["version"]}).status_code == 422


def test_the_two_waiting_seed_events_reach_the_queue(client):
    admin = who(client)["admin"]
    waiting = [i for i in queue(client, admin) if i["id"].startswith("event:")]
    assert len(waiting) == 2
    eid = waiting[0]["id"][6:]
    assert eid not in listed(client)
    assert decide(client, admin, waiting[0]["id"], "approve").status_code == 200
    assert eid in listed(client)


def test_an_admin_can_answer_a_text_only_request_with_an_event(client):
    h = who(client)
    r = client.post(f"{API}/events", headers=h["admin"], json={"event": form(title="Kids' clay day"), "request_id": "rq_008"})
    assert r.status_code == 201
    assert "rq_008" not in {i["id"] for i in queue(client, h["admin"])}


def test_comments_and_their_moderation(client):
    h = who(client)
    eid = create_live(client, h["admin"], title="Talk about it")
    url = f"{API}/events/{eid}/comments"
    assert client.post(url, json={"text": "hi"}).status_code == 401
    assert client.post(url, headers=h["resident"], json={"text": "   "}).status_code == 422
    cid = client.post(url, headers=h["resident"], json={"text": "Is there parking?"}).json()["id"]
    assert client.post(url, headers=h["resident"], json={"text": "Is there parking?"}).json()["id"] == cid
    assert len(client.get(url).json()) == 1  # sent twice, shown once
    assert client.get(url).json()[0]["mine"] is False
    assert client.get(url, headers=h["resident"]).json()[0]["mine"] is True
    assert client.delete(f"{url}/{cid}", headers=h["owner"]).status_code == 403

    # A report of personal information hides the comment before any admin looks.
    client.post(f"{API}/board/replies/{cid}/report", headers=h["owner"], json={"reason": "personal_info"})
    assert client.get(url).json() == []
    item = next(i for i in queue(client, h["admin"]) if i["kind"] == "reported_reply" and i.get("event_id") == eid)
    decide(client, h["admin"], item["id"], "reject")
    assert [c["id"] for c in client.get(url).json()] == [cid]

    # Once its author deletes it, "keep" on an old report can't bring it back.
    client.post(f"{API}/board/replies/{cid}/report", headers=h["owner"], json={"reason": "spam"})
    item = next(i for i in queue(client, h["admin"]) if i["kind"] == "reported_reply" and i.get("event_id") == eid)
    assert client.delete(f"{url}/{cid}", headers=h["resident"]).status_code == 200
    decide(client, h["admin"], item["id"], "reject")
    assert client.get(url).json() == []


def test_public_event_responses_carry_no_account_ids(client):
    h = who(client)
    eid = create_live(client, h["admin"], title="No ids")
    client.post(f"{API}/events/{eid}/comments", headers=h["resident"], json={"text": "hello"})
    client.put(f"{API}/events/{eid}", headers=h["admin"], json={"event": form(title="No ids at all"), "base_version": 1})
    for path in (f"/events/{eid}", f"/events/{eid}/comments", "/events?include_past=true"):
        body = client.get(f"{API}{path}").text
        assert not re.search(r'"u_[a-z0-9_]+"', body), path


def comment(client, who_headers, eid, text, parent=None):
    r = client.post(f"{API}/events/{eid}/comments", headers=who_headers, json={"text": text, "parent_id": parent})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def thread(client, eid, headers=None):
    return {c["id"]: c for c in client.get(f"{API}/events/{eid}/comments", headers=headers or {}).json()}


def test_replies_stay_one_level_and_outlive_a_deleted_parent(client):
    h = who(client)
    eid = create_live(client, h["admin"], title="Thread")
    other = create_live(client, h["admin"], title="Other thread")
    top = comment(client, h["resident"], eid, "Is there parking?")
    answer = comment(client, h["owner"], eid, "Yes, behind the shop.", parent=top)
    again = comment(client, h["resident"], eid, "Thanks!", parent=answer)
    assert {thread(client, eid)[i]["parent_id"] for i in (answer, again)} == {top}
    elsewhere = comment(client, h["resident"], other, "Different event")
    bad = client.post(f"{API}/events/{eid}/comments", headers=h["owner"], json={"text": "x", "parent_id": elsewhere})
    assert bad.status_code == 404

    client.delete(f"{API}/events/{eid}/comments/{top}", headers=h["resident"])
    left = thread(client, eid)
    assert left[top]["removed"] and left[top]["text"] is None and left[top]["author"] is None
    assert left[answer]["text"] == "Yes, behind the shop."
    gone = client.post(f"{API}/events/{eid}/comments", headers=h["owner"], json={"text": "late", "parent_id": top})
    assert gone.status_code == 404


def test_only_the_author_can_edit_and_the_edit_is_marked(client):
    h = who(client)
    eid = create_live(client, h["admin"], title="Edit words")
    cid = comment(client, h["resident"], eid, "Does it start at nine?")
    url = f"{API}/events/{eid}/comments/{cid}"
    assert client.patch(url, json={"text": "no"}).status_code == 401
    for role in ("owner", "admin"):
        assert client.patch(url, headers=h[role], json={"text": "changed by someone else"}).status_code == 403
    assert client.patch(url, headers=h["resident"], json={"text": "   "}).status_code == 422
    assert thread(client, eid)[cid]["edited"] is None
    client.patch(url, headers=h["resident"], json={"text": "Does it start at ten?"})
    seen = thread(client, eid)[cid]
    assert seen["text"] == "Does it start at ten?" and seen["edited"]
    assert "Does it start at nine?" not in client.get(f"{API}/events/{eid}/comments").text


def test_an_edit_after_a_report_is_shown_to_the_admin_and_hidden_comments_cannot_be_edited(client):
    h = who(client)
    eid = create_live(client, h["admin"], title="Reported then edited")
    cid = comment(client, h["resident"], eid, "Something rude")
    client.post(f"{API}/board/replies/{cid}/report", headers=h["owner"], json={"reason": "unkind"})
    client.patch(f"{API}/events/{eid}/comments/{cid}", headers=h["resident"], json={"text": "Something polite"})
    item = next(i for i in queue(client, h["admin"]) if i.get("event_id") == eid)
    assert item["snapshot"] == "Something rude" and item["edited_to"] == "Something polite"
    client.post(f"{API}/board/replies/{cid}/report", headers=h["owner"], json={"reason": "personal_info"})
    assert client.patch(f"{API}/events/{eid}/comments/{cid}", headers=h["resident"], json={"text": "again"}).status_code == 404


def test_reactions_count_each_person_once_and_never_say_who(client):
    h = who(client)
    eid = create_live(client, h["admin"], title="Reactions")
    cid = comment(client, h["resident"], eid, "Bring a chair")
    url = f"{API}/events/{eid}/comments/{cid}/reaction"
    assert client.post(url, json={"value": "helpful"}).status_code == 401
    assert client.post(url, headers=h["resident"], json={"value": "helpful"}).status_code == 403  # own comment
    assert client.post(url, headers=h["owner"], json={"value": "love"}).status_code == 422
    for _ in range(3):
        client.post(url, headers=h["owner"], json={"value": "helpful"})
    client.post(url, headers=h["admin"], json={"value": "not_helpful"})
    seen = thread(client, eid, h["owner"])[cid]
    assert (seen["helpful"], seen["not_helpful"], seen["my_reaction"]) == (1, 1, "helpful")
    assert client.post(url, headers=h["owner"], json={"value": "not_helpful"}).json()["not_helpful"] == 2
    assert client.post(url, headers=h["owner"], json={"value": None}).json() == {"helpful": 0, "not_helpful": 1, "my_reaction": None}
    public = client.get(f"{API}/events/{eid}/comments")
    assert public.json()[0]["my_reaction"] is None and not re.search(r'"u_[a-z0-9_]+"', public.text)


def test_the_calendar_includes_past_days_repeats_and_hides_hidden_events(client):
    h = who(client)
    url = f"{API}/events/calendar?from=2026-11-01&to=2026-12-05"
    days = client.get(url).json()
    market = sorted(d["day"] for d in days if d["id"] == "evt_002")
    assert market == ["2026-11-07", "2026-11-14", "2026-11-21", "2026-11-28", "2026-12-05"]
    eid = create_live(client, h["admin"], title="Three day fair", starts="2099-05-01T09:00", ends="2099-05-03T17:00")
    span = f"{API}/events/calendar?from=2099-05-01&to=2099-05-31"
    assert [d["day"] for d in client.get(span).json() if d["id"] == eid] == ["2099-05-01", "2099-05-02", "2099-05-03"]
    client.post(f"{API}/events/{eid}/actions", headers=h["admin"], json={"action": "remove", "reason": "gone now"})
    assert not [d for d in client.get(span).json() if d["id"] == eid]
    for bad in ("from=2026-01-01&to=2026-12-31", "from=2026-12-02&to=2026-12-01", "from=soon&to=later"):
        assert client.get(f"{API}/events/calendar?{bad}").status_code == 422


def venue_only(client):
    """A listed seed event that says where it is only through its venue link, and doesn't repeat."""
    for e in client.get(f"{API}/events").json():
        if e["venue"] and not e["location_text"] and e["attendance_mode"] == "in_person" and not e["recurrence"]:
            return e
    raise AssertionError("no such event in the seed")


def test_every_linked_venue_is_named_with_its_street(client):
    linked = [e for e in client.get(f"{API}/events?include_past=true").json() if e["venue"]]
    assert linked and all(e["venue"]["name"] and e["venue"]["street"] for e in linked)


def test_editing_something_else_keeps_the_venue(client):
    admin = who(client)["admin"]
    e = venue_only(client)
    managed = client.get(f"{API}/events/{e['id']}/manage", headers=admin).json()
    assert managed["event"]["location_text"] == e["venue"]["name"]  # the form isn't left blank
    body = {**managed["event"], "description": "A new description."}
    r = client.put(f"{API}/events/{e['id']}", headers=admin, json={"event": body, "base_version": managed["version"]})
    assert r.status_code == 200, r.text
    after = client.get(f"{API}/events/{e['id']}").json()
    assert after["venue"] == e["venue"] and after["location_text"] is None
    assert after["history"][-1]["changed"] == ["description"]


def test_changing_the_place_drops_the_old_venue_and_remembers_it(client):
    admin = who(client)["admin"]
    e = venue_only(client)
    managed = client.get(f"{API}/events/{e['id']}/manage", headers=admin).json()
    body = {**managed["event"], "location_text": "59 Market Square"}
    r = client.put(f"{API}/events/{e['id']}", headers=admin, json={"event": body, "base_version": managed["version"]})
    assert r.status_code == 200, r.text
    after = client.get(f"{API}/events/{e['id']}").json()
    assert after["venue"] is None and after["location_text"] == "59 Market Square"
    assert after["history"][-1]["earlier"]["location_text"] == e["venue"]["name"]


def test_waiting_seed_events_show_the_admin_where_they_are(client):
    waiting = [i for i in queue(client, who(client)["admin"]) if i["id"].startswith("event:")]
    assert all(any(c["field"] == "location_text" and c["new"] for c in i["preview"]) for i in waiting)


# ---- Reports, suggestions, finished dates and the organizer label ----------

def waiting_item(client, admin, details):
    return next(i for i in queue(client, admin) if i.get("details") == details)


def test_anyone_can_report_a_mistake_and_nothing_changes_until_an_admin_decides(client):
    admin = who(client)["admin"]
    eid = create_live(client, admin)
    before = client.get(f"{API}/events/{eid}").json()
    assert client.post(f"{API}/events/{eid}/report", json={"details": "   x   "}).status_code == 422
    assert client.post(f"{API}/events/evt_nope/report", json={"details": "Wrong time here"}).status_code == 404
    assert client.post(f"{API}/events/{eid}/report", json={"details": "Wrong time here"}).status_code == 202
    assert client.get(f"{API}/events/{eid}").json() == before
    item = waiting_item(client, admin, "Wrong time here")
    assert item["kind"] == "correction_flag" and item["event_id"] == eid
    assert decide(client, admin, item["id"], "approve").status_code == 200
    assert client.get(f"{API}/events/{eid}").json() == before  # fixing is done with the edit form


@pytest.mark.parametrize("decision, gone", [("approve", True), ("reject", False)])
def test_a_request_to_take_an_event_down_waits_for_an_admin(client, decision, gone):
    h = who(client)
    eid = create_live(client, h["admin"])
    client.post(f"{API}/events/{eid}/report", headers=h["resident"], json={"details": "This is a duplicate", "removal": True})
    assert eid in listed(client)
    mine = next(r for r in client.get(f"{API}/requests/mine", headers=h["resident"]).json() if r.get("event_id") == eid)
    assert mine["status"] == "pending" and mine["kind"] == "removal_request"
    item = waiting_item(client, h["admin"], "This is a duplicate")
    assert client.post(f"{API}/admin/queue/{item['id']}/decision", headers=h["resident"],
                       json={"decision": "approve"}).status_code == 403
    assert decide(client, h["admin"], item["id"], decision).status_code == 200
    assert (eid not in listed(client)) is gone


def test_a_residents_suggestion_waits_for_review_and_gives_no_rights(client):
    h = who(client)
    body = {"event": form(title="Maple Street bake sale", organizer={"kind": "community", "id": "x", "name": "Maple Street neighbours"})}
    assert client.post(f"{API}/event-suggestions", json=body).status_code == 401
    assert client.get(f"{API}/event-suggestions/choices").status_code == 401
    r = client.post(f"{API}/event-suggestions", headers=h["resident"], json=body)
    assert r.status_code == 202, r.text
    eid = r.json()["id"]
    assert eid not in listed(client) and client.get(f"{API}/events/{eid}").status_code == 404
    assert client.post(f"{API}/event-suggestions", headers=h["resident"], json=body).status_code == 409
    item = waiting_item(client, h["admin"], "Suggested event")
    assert item["suggested"] and item["business_id"] is None
    assert decide(client, h["admin"], item["id"], "approve").status_code == 200
    e = client.get(f"{API}/events/{eid}").json()
    assert e["organizer"] == {"kind": "community", "id": "community", "name": "Maple Street neighbours"}
    assert e["history"][0]["source"] == "resident"
    assert client.get(f"{API}/events/{eid}/manage", headers=h["resident"]).status_code == 403
    # An admin can still edit it, and saving it unchanged keeps the organizer's name.
    managed = client.get(f"{API}/events/{eid}/manage", headers=h["admin"]).json()
    saved = client.put(f"{API}/events/{eid}", headers=h["admin"],
                       json={"event": {**managed["event"], "description": "Cakes."}, "base_version": managed["version"]})
    assert saved.status_code == 200, saved.text
    assert client.get(f"{API}/events/{eid}").json()["history"][-1]["changed"] == ["description"]


def test_suggestions_for_a_business_are_not_tied_to_it_and_are_limited(client):
    h = who(client)
    hartley = {"kind": "business", "id": "hartley-plumbing"}
    assert client.post(f"{API}/event-suggestions", headers=h["resident"],
                       json={"event": form(organizer={"kind": "town", "id": "fergie"})}).status_code == 422
    for bad in ({"kind": "community", "id": "x"}, {"kind": "business", "id": "no-such-shop"}):
        assert client.post(f"{API}/event-suggestions", headers=h["resident"], json={"event": form(organizer=bad)}).status_code == 422
    assert client.post(f"{API}/event-suggestions", headers=h["resident"],
                       json={"event": form(starts="2001-01-01T09:00", ends=None, organizer=hartley)}).status_code == 422
    for n in range(5):
        r = client.post(f"{API}/event-suggestions", headers=h["resident"], json={"event": form(title=f"Idea {n}", organizer=hartley)})
        assert r.status_code == 202, r.text
    ratelimit._hits.clear()
    assert client.post(f"{API}/event-suggestions", headers=h["resident"],
                       json={"event": form(title="Idea 6", organizer=hartley)}).status_code == 429
    assert all(i["business_id"] is None for i in queue(client, h["admin"]) if i.get("suggested"))


def test_the_calendar_says_which_dates_have_finished(client):
    admin = who(client)["admin"]
    eid = create_live(client, admin, starts="2099-03-07T09:00", ends="2099-03-07T11:00")
    future = client.get(f"{API}/events/calendar?from=2099-03-07&to=2099-03-07").json()
    assert [i["ended"] for i in future if i["id"] == eid] == [False]
    past = client.get(f"{API}/events/calendar?from=2020-01-01&to=2020-02-01").json()
    assert all(i["ended"] for i in past)


def test_only_whoever_runs_the_event_is_labelled_organizer(client):
    h = who(client)
    eid = create_live(client, h["admin"])  # organized by the demo owner's bakery
    for person, text in (("owner", "See you there"), ("resident", "Is there parking?"), ("admin", "Noted")):
        assert client.post(f"{API}/events/{eid}/comments", headers=h[person], json={"text": text}).status_code == 201
    labels = {c["text"]: c["from_organizer"] for c in client.get(f"{API}/events/{eid}/comments").json()}
    assert labels == {"See you there": True, "Is there parking?": False, "Noted": False}


def test_a_group_organiser_is_labelled_on_their_groups_event(client):
    admin = who(client)["admin"]
    headers, group = group_organiser()
    eid = create_live(client, admin, organizer={"kind": "group", "id": group})
    client.post(f"{API}/events/{eid}/comments", headers=headers, json={"text": "Bring boots"})
    assert [c["from_organizer"] for c in client.get(f"{API}/events/{eid}/comments").json()] == [True]


# ---- Options and editing your own waiting request ---------------------------

def _my_waiting(client, headers, title):
    return next(r for r in client.get(f"{API}/requests/mine", headers=headers).json()
                if r.get("event_title") == title and r["status"] == "pending")


def test_events_carry_only_known_options_in_a_fixed_order(client):
    h = who(client)
    eid = create_live(client, h["admin"], title="Soup supper", features=["step_free", "food_free", "food_free"])
    assert client.get(f"{API}/events/{eid}").json()["features"] == ["food_free", "step_free"]
    bad = client.post(f"{API}/events", headers=h["admin"], json={"event": form(features=["vip_lounge"])})
    assert bad.status_code == 422
    assert "food_free" in client.get(f"{API}/event-organizers", headers=h["owner"]).json()["features"]


def test_a_suggestion_can_be_changed_again_and_again_until_decided(client):
    h = who(client)
    # Earlier tests fill the demo resident's quota of waiting suggestions, so another resident sends this one.
    h["resident"], _ = group_organiser()
    sent = form(title="Carol sing", organizer={"kind": "community", "id": "x", "name": "Kirk Street neighbours"})
    assert client.post(f"{API}/event-suggestions", headers=h["resident"], json={"event": sent}).status_code == 202
    req = _my_waiting(client, h["resident"], "Carol sing")
    assert req["editable"]
    url = f"{API}/event-requests/{req['id']}"

    page = client.get(url, headers=h["resident"]).json()
    assert page["suggested"] and page["event"]["title"] == "Carol sing" and "food_free" in page["features"]
    first = client.put(url, headers=h["resident"], json={"event": {**page["event"], "features": ["food_free"]}})
    assert first.status_code == 200
    second = client.put(url, headers=h["resident"], json={"event": {**page["event"], "title": "Carol sing and cocoa",
                                                                   "features": ["food_free", "family"]}})
    assert second.status_code == 200
    assert client.get(url, headers=h["resident"]).json()["revisions"] == 2

    item = next(i for i in queue(client, h["admin"]) if i["id"] == req["id"])
    assert decide(client, h["admin"], item["id"], "approve").status_code == 200
    live = next(e for e in client.get(f"{API}/events").json() if e["title"] == "Carol sing and cocoa")
    assert live["features"] == ["food_free", "family"]
    # Once decided, it's settled.
    assert client.put(url, headers=h["resident"], json={"event": page["event"]}).status_code == 409


def test_only_the_sender_can_see_or_change_a_request(client):
    h = who(client)
    client.post(f"{API}/events", headers=h["owner"], json={"event": form(title="Bread basics")})
    req = _my_waiting(client, h["owner"], "Bread basics")
    url = f"{API}/event-requests/{req['id']}"
    assert client.get(url).status_code == 401
    assert client.get(url, headers=h["resident"]).status_code == 404
    assert client.put(url, headers=h["resident"], json={"event": form(title="Hijacked")}).status_code == 404
    assert client.put(url, headers=h["admin"], json={"event": form(title="Hijacked")}).status_code == 404
    # The owner can't move their request to an organizer they don't run.
    moved = form(title="Bread basics", organizer={"kind": "business", "id": "hartley-plumbing"})
    assert client.put(url, headers=h["owner"], json={"event": moved}).status_code == 403
    assert client.put(url, headers=h["owner"], json={"event": form(title="Bread basics")}).status_code == 422  # nothing changed


def test_a_waiting_edit_can_be_changed_and_still_needs_review(client):
    h = who(client)
    page = client.get(f"{API}/events/{MINE}/manage", headers=h["owner"]).json()
    r = client.put(f"{API}/events/{MINE}", headers=h["owner"],
                   json={"event": {**page["event"], "description": "First try."}, "base_version": page["version"]})
    assert r.status_code == 200 and r.json()["status"] == "pending"
    req = next(x for x in client.get(f"{API}/requests/mine", headers=h["owner"]).json()
               if x.get("event_id") == MINE and x.get("action") == "edit" and x["status"] == "pending")
    url = f"{API}/event-requests/{req['id']}"
    mine = client.get(url, headers=h["owner"]).json()
    assert mine["event"]["description"] == "First try."
    again = client.put(url, headers=h["owner"], json={"event": {**mine["event"], "description": "Second try.", "features": ["seating"]}})
    assert again.status_code == 200
    item = next(i for i in queue(client, h["admin"]) if i["id"] == req["id"])
    assert {p["field"] for p in item["preview"]} == {"description", "features"}
    assert client.get(f"{API}/events/{MINE}").json()["description"] != "Second try."  # not live until approved
    decide(client, h["admin"], req["id"], "reject", "Testing")
