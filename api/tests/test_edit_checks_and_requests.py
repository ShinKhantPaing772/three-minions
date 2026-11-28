import json
from pathlib import Path

import pytest

from app.services.facts import ADMIN_ONLY, EDITABLE
from app.services.validate import check_fact
from tests.conftest import token

SEED = Path(__file__).resolve().parents[2] / "data" / "seed"
BAKERY = "/api/v1/businesses/bannock-bakehouse"


def test_every_seed_fact_passes_the_checks():
    for b in json.loads((SEED / "businesses.json").read_text()):
        for field in EDITABLE | ADMIN_ONLY:
            if field in b:
                check_fact(field, b[field])


@pytest.mark.parametrize("changes", [
    {"hours": {"mon": [["banana", "soon"]]}},
    {"hours": {"mon": [["09:00"]]}},
    {"hours": {"funday": []}},
    {"hours": "always"},
    {"hours.mon": [["25:00", "26:00"]]},
    {"hours.mon": None},
    {"seasonal": {"open_from": "May"}},
    {"hours_exceptions": "closed sometimes"},
    {"tags": [1, 2]},
    {"payment": "cash"},
    {"status": "gone"},
    {"website": "javascript:alert(1)"},
    {"booking_url": "data:text/html,hi"},
    {"description": {"not": "text"}},
    {"description.deeper": "x"},
    {"owner_content": {"edited_by": "u_x", "other": 1}},
])
def test_bad_facts_are_refused_and_the_site_keeps_working(client, changes):
    owner = token(client, "owner")
    before = client.get(BAKERY).json()
    r = client.patch(BAKERY, headers=owner, json={"changes": changes})
    assert r.status_code == 422, (changes, r.text)
    assert client.get("/api/v1/businesses?open=true&q=bakery").status_code == 200
    after = client.get(BAKERY).json()
    assert after["hours"] == before["hours"] and after.get("website") == before.get("website")


def test_owner_can_change_weekly_hours_including_closed_and_split_days(client):
    owner = token(client, "owner")
    original = client.get(BAKERY).json()["hours"]
    week = {**original, "mon": [], "tue": [["07:00", "11:00"], ["13:00", "17:00"]], "sat": [["18:00", "01:00"]]}
    r = client.patch(BAKERY, headers=owner, json={"changes": {"hours": week}})
    assert r.json()["status"] == "live"
    assert client.get(BAKERY).json()["hours"] == week
    assert client.get(f"{BAKERY}/facts").json()["sources"]["hours"]["source"] == "verified owner"
    client.patch(BAKERY, headers=owner, json={"changes": {"hours": original}})


def test_removal_request_waits_in_the_queue(client):
    r = client.post("/api/v1/businesses/hartley-plumbing/flag",
                    json={"details": "This shop has shut for good.", "removal": True})
    assert r.status_code == 202
    queue = client.get("/api/v1/admin/queue", headers=token(client, "admin")).json()
    item = next(i for i in queue if i["id"] == r.json()["queue_id"])
    assert item["kind"] == "removal_request"
    assert client.get("/api/v1/businesses/hartley-plumbing").json()["status"] == "open"


def test_people_see_only_their_own_requests_and_why_they_were_turned_down(client):
    assert client.get("/api/v1/requests/mine").status_code == 401
    resident, owner, admin = (token(client, r) for r in ("resident", "owner", "admin"))
    made = client.post("/api/v1/businesses/hartley-plumbing/flag", headers=resident,
                       json={"details": "The phone number is wrong."}).json()["queue_id"]

    def mine(who):
        return {i["id"]: i for i in client.get("/api/v1/requests/mine", headers=who).json()}

    assert mine(resident)[made]["status"] == "pending" and mine(resident)[made]["reason"] is None
    assert made not in mine(owner)
    client.post(f"/api/v1/admin/queue/{made}/decision", headers=admin,
                json={"decision": "reject", "reason_code": "other", "reason": "We called and the number works."})
    seen = mine(resident)[made]
    assert seen["status"] == "rejected" and seen["reason"] == "We called and the number works."
    assert set(seen) == {"id", "kind", "status", "submitted", "decided", "details", "business", "reason"}


def test_an_approval_note_is_not_shown_to_the_submitter(client):
    resident, admin = token(client, "resident"), token(client, "admin")
    made = client.post("/api/v1/businesses/thistle-and-thorn/flag", headers=resident,
                       json={"details": "Please check the listing."}).json()["queue_id"]
    client.post(f"/api/v1/admin/queue/{made}/decision", headers=admin,
                json={"decision": "approve", "reason": "private admin note"})
    assert "private admin note" not in client.get("/api/v1/requests/mine", headers=resident).text
