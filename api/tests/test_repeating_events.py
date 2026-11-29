"""Repeating events: chosen only when an event is created, and always checked by an admin first."""
from datetime import timedelta

import pytest

from app.services import ratelimit
from app.services.hours import now_in_town
from tests.conftest import token
from tests.test_events import API, create_live, decide, form, listed, queue


@pytest.fixture(autouse=True)
def fresh_limits():
    ratelimit._hits.clear()


def next_tuesday():
    """A Tuesday one to two weeks away, as a plain date string."""
    day = now_in_town().date() + timedelta(days=7)
    return (day + timedelta(days=(1 - day.weekday()) % 7)).isoformat()


def weekly(**over):
    tue = next_tuesday()
    return form(**{"title": "Tuesday sourdough", "starts": f"{tue}T09:00", "ends": f"{tue}T11:00",
                   "repeat": {"freq": "weekly", "by_day": ["Tu"]}, **over})


def test_an_owners_repeating_event_waits_for_an_admin_then_lists_its_dates(client):
    owner, admin = token(client, "owner"), token(client, "admin")
    r = client.post(f"{API}/events", headers=owner, json={"event": weekly()})
    assert r.status_code == 201 and r.json()["status"] == "pending", r.text
    event_id = r.json()["id"]
    assert event_id not in listed(client)

    item = next(i for i in queue(client, admin) if i.get("event_id") == event_id)
    shown = {p["field"]: p["new"] for p in item["preview"]}
    assert shown["recurrence"]["freq"] == "weekly" and shown["recurrence"]["by_day"] == ["Tu"]

    assert decide(client, admin, item["id"], "approve").status_code == 200
    e = client.get(f"{API}/events/{event_id}").json()
    assert e["recurrence"] == {"freq": "weekly", "by_day": ["Tu"], "from": next_tuesday(), "until": None, "except": []}
    assert len(e["dates"]) > 1 and e["registration_status"] is None


def test_a_suggested_repeating_event_also_waits(client):
    resident, admin = token(client, "resident"), token(client, "admin")
    for i in queue(client, admin):  # earlier tests may have left the resident at the limit of waiting suggestions
        if i.get("suggested"):
            decide(client, admin, i["id"], "reject")
    r = client.post(f"{API}/event-suggestions", headers=resident,
                    json={"event": weekly(organizer={"kind": "community", "id": "community", "name": "Elm Street neighbours"})})
    assert r.status_code == 202, r.text
    assert r.json()["id"] not in listed(client)
    assert any(i.get("event_id") == r.json()["id"] for i in queue(client, admin))


def test_monthly_events_and_an_end_date_are_stored_as_the_seed_stores_them(client):
    admin = token(client, "admin")
    tue = next_tuesday()
    nth = (int(tue[8:]) - 1) // 7 + 1
    if nth > 4:
        pytest.skip("the chosen Tuesday is a fifth one")
    until = (now_in_town().date() + timedelta(days=200)).isoformat()
    r = client.post(f"{API}/events", headers=admin, json={"event": form(starts=f"{tue}T19:00", ends=None,
                    repeat={"freq": "monthly", "by_month_week": f"{nth}-Tu", "by_day": ["Fr"], "until": until})})
    assert r.status_code == 201, r.text
    e = client.get(f"{API}/events/{r.json()['id']}").json()
    assert e["recurrence"] == {"freq": "monthly", "by_month_week": f"{nth}-Tu", "from": tue, "until": until, "except": []}


@pytest.mark.parametrize("over, words", [
    ({"repeat": {"freq": "weekly", "by_day": []}}, "days it repeats"),
    ({"repeat": {"freq": "weekly", "by_day": ["Xx"]}}, "days it repeats"),
    ({"repeat": {"freq": "monthly", "by_month_week": "5-Tu"}}, "week of the month"),
    ({"repeat": {"freq": "weekly", "by_day": ["We"]}}, "first date has to be"),
    ({"registration": True}, "registrations"),
    ({"repeat": {"freq": "weekly", "by_day": ["Tu"], "until": "2000-01-04"}}, "last date"),
    ({"repeat": {"freq": "daily"}}, "freq"),
])
def test_patterns_that_dont_work_are_refused(client, over, words):
    r = client.post(f"{API}/events", headers=token(client, "admin"), json={"event": {**weekly(), **over}})
    assert r.status_code == 422 and words in r.text, r.text


def test_a_repeating_event_ends_on_the_day_it_starts(client):
    tue = next_tuesday()
    later = (now_in_town().date() + timedelta(days=40)).isoformat()
    r = client.post(f"{API}/events", headers=token(client, "admin"), json={"event": weekly(ends=f"{later}T11:00")})
    assert r.status_code == 422 and "end on the day" in r.text, tue


def test_an_edit_cannot_start_or_change_repeating(client):
    tue = next_tuesday()  # so the only thing wrong with the edit is that it adds a pattern
    event_id = create_live(client, token(client, "admin"), starts=f"{tue}T09:00", ends=f"{tue}T11:00")
    for who in ("admin", "owner"):
        headers = token(client, who)
        manage = client.get(f"{API}/events/{event_id}/manage", headers=headers).json()
        assert "repeat" not in manage["event"]
        r = client.put(f"{API}/events/{event_id}", headers=headers, json={
            "event": {**manage["event"], "repeat": {"freq": "weekly", "by_day": ["Tu"]}}, "base_version": manage["version"]})
        assert r.status_code == 422 and "set when it's created" in r.text


def test_a_waiting_new_event_can_still_change_how_it_repeats(client):
    owner, admin = token(client, "owner"), token(client, "admin")
    event_id = client.post(f"{API}/events", headers=owner, json={"event": weekly()}).json()["id"]
    item_id = next(i["id"] for i in queue(client, admin) if i.get("event_id") == event_id)

    mine = client.get(f"{API}/event-requests/{item_id}", headers=owner).json()
    assert mine["event"]["repeat"] == {"freq": "weekly", "by_day": ["Tu"], "by_month_week": None, "until": None}
    r = client.put(f"{API}/event-requests/{item_id}", headers=owner,
                   json={"event": {**mine["event"], "repeat": {"freq": "weekly", "by_day": ["Tu", "Th"]}}})
    assert r.status_code == 200, r.text
    r = client.put(f"{API}/event-requests/{item_id}", headers=owner, json={"event": {**mine["event"], "repeat": None}})
    assert r.status_code == 200, r.text  # back to a one-off event, still waiting
    assert client.get(f"{API}/event-requests/{item_id}", headers=owner).json()["event"]["repeat"] is None
