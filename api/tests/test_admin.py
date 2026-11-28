from app.db import SessionLocal
from app.models import Record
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
    r = client.post("/api/v1/admin/queue/rq_001/decision", headers=h, json={"decision": "approve", "check": "in_person"})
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


def _queue(client):
    return client.get("/api/v1/admin/queue", headers=token(client, "admin")).json()


def _facts(item):
    return {f["label"]: f["value"] for f in item["context"]["facts"]}


def test_a_suggested_edit_shows_the_current_value_beside_the_new_one(client):
    sent = client.patch("/api/v1/businesses/thistle-and-thorn", headers=token(client, "resident"),
                        json={"changes": {"hours.mon": []}, "note": "Closed Mondays"}).json()
    [change] = next(i for i in _queue(client) if i["id"] == sent["queue_id"])["context"]["compare"]
    business = client.get("/api/v1/businesses/thistle-and-thorn").json()
    assert change["field"] == "hours.mon" and change["new"] == []
    assert change["old"] == business["hours"].get("mon")


def test_a_claim_shows_what_to_check_it_against(client):
    sent = client.post("/api/v1/businesses/thistle-and-thorn/claim", headers=token(client, "resident"),
                       json={"details": "Call the number on the listing."}).json()
    facts = _facts(next(i for i in _queue(client) if i["id"] == sent["queue_id"]))
    assert facts["Listed phone"]
    assert {"This business now", "Listed phone", "Other claims waiting on it", "This person already owns"} <= set(facts)


def test_a_reported_reply_says_where_it_is_and_whether_people_can_see_it(client):
    post = client.get("/api/v1/board/post_001").json()
    reply = post["replies"][0]
    client.post(f"/api/v1/board/replies/{reply['id']}/report", headers=token(client, "resident"), json={"reason": "personal_info"})
    items = _queue(client)
    item = next(i for i in items if i["kind"] == "reported_reply" and i.get("snapshot") == reply["text"])
    facts = _facts(item)
    assert facts["Right now"] == "Hidden until you decide" and facts["On the post"] == post["title"]
    assert facts["Written by"] and item["context"]["link"]["href"] == "/board/post_001"
    assert item["urgent"] and items[0]["urgent"]  # urgent ones come first


def test_every_waiting_item_comes_with_something_to_compare_against(client):
    items = _queue(client)
    plain = [i for i in items if i["kind"] != "event" and not (i.get("context") or {}).get("facts")]
    assert not plain, [i["id"] for i in plain]
    assert "@" not in str([i.get("context") for i in items if i["kind"] in ("claim", "reported_reply", "creator_work")])


def test_a_posts_links_are_named_not_shown_as_raw_data(client):
    values = [str(_facts(i)["Links to"]) for i in _queue(client) if i["kind"] == "board_post"]
    assert values and not [v for v in values if "{" in v]


def test_a_mistake_report_offers_only_fields_that_can_be_fixed_with_one_value(client):
    h = token(client, "admin")
    sent = client.post("/api/v1/businesses/thistle-and-thorn/flag", json={"details": "The phone number is wrong"}).json()
    offered = next(i for i in _queue(client) if i["id"] == sent["queue_id"])["context"]["fixable"]
    business = client.get("/api/v1/businesses/thistle-and-thorn").json()
    current = {f["field"]: f["current"] for f in offered}
    assert current["phone"] == business["phone"] and current["address.street"] == business["address"]["street"]
    assert not {"hours", "category", "geo"} & set(current)
    # Every field offered really can be saved through the same decision route.
    values = {"url": "https://fixed.example", "status": "open"}
    changes = {f["field"]: values.get(f["input"], "Corrected value") for f in offered if f["field"] != "status"}
    r = client.post(f"/api/v1/admin/queue/{sent['queue_id']}/decision", headers=h,
                    json={"decision": "approve", "changes": changes})
    assert r.status_code == 200, r.text


def _archive(client, status="decided"):
    r = client.get(f"/api/v1/admin/queue?status={status}&kind=reported_reply", headers=token(client, "admin"))
    assert r.status_code == 200, r.text
    return r.json()


def test_the_archive_never_repeats_words_removed_for_personal_details(client):
    for status in ("decided", "removed"):
        assert "yellow house" not in str(_archive(client, status))
    item = next(i for i in _archive(client) if i["id"] == "rq_041")
    assert item["withheld"] == "personal_info" and item["snapshot"] is None and item["appeal_waiting"]


def test_a_decision_moves_a_report_into_the_archive(client):
    h = token(client, "admin")
    reply = client.get("/api/v1/board/post_001").json()["replies"][-1]
    client.post(f"/api/v1/board/replies/{reply['id']}/report", headers=token(client, "resident"), json={"reason": "off_topic"})
    item = next(i for i in _queue(client) if i["kind"] == "reported_reply" and i.get("snapshot") == reply["text"])
    assert item["id"] not in [i["id"] for i in _archive(client)]
    client.post(f"/api/v1/admin/queue/{item['id']}/decision", headers=h, json={"decision": "reject", "reason_code": "other", "reason": "It's on topic"})
    assert item["id"] not in [i["id"] for i in _queue(client)]
    done = _archive(client)
    assert done[0]["id"] == item["id"]  # newest decision first
    assert done[0]["status"] == "kept" and done[0]["decision_reason"] == "It's on topic"
    assert done[0]["decided"] and done[0]["decided_by"] and done[0]["snapshot"] == reply["text"]


def test_only_admins_can_read_the_archive(client):
    url = "/api/v1/admin/queue?status=decided"
    assert client.get(url).status_code == 401
    assert client.get(url, headers=token(client, "resident")).status_code == 403


def _all_decided(client):
    return client.get("/api/v1/admin/queue?status=decided", headers=token(client, "admin")).json()


def _decide(client, item_id, decision, reason=None):
    r = client.post(f"/api/v1/admin/queue/{item_id}/decision", headers=token(client, "admin"),
                    json={"decision": decision, "reason_code": "other", "reason": reason or "A reason for the test", "check": "in_person"})
    assert r.status_code == 200, r.text


def test_a_rejected_post_is_recorded_without_repeating_its_words(client):
    h = token(client, "resident")
    pid = client.post("/api/v1/board", headers=h, json={"kind": "general", "title": "Zebra title nobody repeats",
                                                        "body": "Zebra body with a private address"}).json()["id"]
    _decide(client, f"post:{pid}", "reject", "Names a private person")
    done = _all_decided(client)
    item = next(i for i in done if i["id"] == f"post:{pid}")
    assert item["status"] == "rejected" and item["decision_reason"] == "Names a private person"
    assert item["withheld"] == "turned_down" and item["decided"] and item["decided_by"]
    assert "Zebra" not in str(done)


def test_a_published_post_shows_in_the_archive_with_its_words(client):
    h = token(client, "resident")
    pid = client.post("/api/v1/board", headers=h, json={"kind": "general", "title": "Giraffe sighting",
                                                        "body": "By the bandstand"}).json()["id"]
    _decide(client, f"post:{pid}", "approve")
    item = next(i for i in _all_decided(client) if i["id"] == f"post:{pid}")
    assert item["title"] == "Giraffe sighting" and item["details"] == "By the bandstand" and item["post_id"] == pid


def test_turned_down_edits_and_claim_wording_are_not_repeated(client):
    h = token(client, "resident")
    edit = client.patch("/api/v1/businesses/thistle-and-thorn", headers=h,
                        json={"changes": {"phone": "+1-519-555-0777"}, "note": "Walrus note"}).json()["queue_id"]
    claim = client.post("/api/v1/businesses/kirk-street-noodle/claim", headers=h,
                        json={"details": "Call me on my own number, walrus"}).json()["queue_id"]
    _decide(client, edit, "reject")
    _decide(client, claim, "reject")
    done = _all_decided(client)
    assert "walrus" not in str(done).lower() and "555-0777" not in str(done)
    by_id = {i["id"]: i for i in done}
    assert by_id[edit]["withheld"] == "turned_down" and by_id[claim]["withheld"] == "claim"


def test_a_decided_listing_event_joins_the_archive(client):
    waiting = next(i for i in _queue(client) if i["id"].startswith("event:"))
    key = ("events", waiting["id"][6:])
    with SessionLocal() as db:
        before = dict(db.get(Record, key).data)
    try:
        _decide(client, waiting["id"], "approve")
        item = next(i for i in _all_decided(client) if i["id"] == waiting["id"])
        assert item["status"] == "approved" and item["decided_by"] and item["event_title"]
        public = client.get(f"/api/v1/events/{waiting['id'][6:]}").json()
        assert "review" not in public
    finally:
        # Later tests expect both seed events to still be waiting.
        with SessionLocal() as db:
            db.get(Record, key).data = before
            db.commit()


def test_every_section_has_an_archive_that_loads(client):
    for kind in ("board_post", "claim", "edit", "correction_flag", "removal_request", "reported_reply", "event", "creator_work"):
        r = client.get(f"/api/v1/admin/queue?status=decided&kind={kind}", headers=token(client, "admin"))
        assert r.status_code == 200, kind
        assert all(i["kind"] == kind and i["status"] != "pending" for i in r.json())
