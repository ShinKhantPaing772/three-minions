"""Who's going: pages show totals only, and each person sees and changes only their own answer."""
from tests.conftest import token

EVENT = "evt_051"  # Canada Day in the Park, next July


def _counts(client, event_id=EVENT):
    return client.get(f"/api/v1/events/{event_id}").json()["rsvps"]


def test_event_pages_show_totals_and_no_names(client):
    counts = _counts(client)
    assert set(counts) == {"going", "interested"} and counts["going"] > 0
    listed = next(e for e in client.get("/api/v1/events").json() if e["id"] == EVENT)
    assert listed["rsvps"] == counts
    # Nothing that names a person, even for people who chose to show their name in the seed.
    page = str(client.get(f"/api/v1/events/{EVENT}").json())
    assert "user_id" not in page and "show_my_name" not in page


def test_signed_out_people_cant_answer(client):
    assert client.put(f"/api/v1/events/{EVENT}/rsvp", json={"status": "going"}).status_code == 401
    assert client.get(f"/api/v1/events/{EVENT}/rsvp").status_code == 401


def test_going_interested_and_taking_it_back(client):
    h = token(client, "resident")
    client.delete(f"/api/v1/events/{EVENT}/rsvp", headers=h)  # start with no answer, whatever the seed says
    before = _counts(client)
    r = client.put(f"/api/v1/events/{EVENT}/rsvp", headers=h, json={"status": "going"})
    assert r.status_code == 200 and r.json()["counts"]["going"] == before["going"] + 1
    assert client.get(f"/api/v1/events/{EVENT}/rsvp", headers=h).json()["status"] == "going"
    # Changing your mind moves you, not adds you twice.
    r = client.put(f"/api/v1/events/{EVENT}/rsvp", headers=h, json={"status": "interested"}).json()
    assert r["counts"] == {"going": before["going"], "interested": before["interested"] + 1}
    r = client.delete(f"/api/v1/events/{EVENT}/rsvp", headers=h).json()
    assert r["status"] is None and r["counts"] == before


def test_only_going_or_interested(client):
    r = client.put(f"/api/v1/events/{EVENT}/rsvp", headers=token(client, "resident"), json={"status": "maybe"})
    assert r.status_code == 422


def test_no_answers_for_cancelled_or_past_events(client):
    events = client.get("/api/v1/events?include_past=true").json()
    h = token(client, "resident")
    cancelled = next((e for e in events if e["event_status"] == "cancelled"), None)
    if cancelled:
        assert client.put(f"/api/v1/events/{cancelled['id']}/rsvp", headers=h, json={"status": "going"}).status_code == 409
    past = next((e for e in events if not e["dates"] and not e.get("recurrence")), None)
    if past:
        assert client.put(f"/api/v1/events/{past['id']}/rsvp", headers=h, json={"status": "going"}).status_code == 409
    assert cancelled or past
