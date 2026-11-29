"""Searching town notices: every notice however old, and only what the public already sees."""
from sqlalchemy import select

from app.db import SessionLocal
from app.models import Record
from tests.conftest import token

API = "/api/v1/notices"


def listed(body):
    return [*body["active"], *body["upcoming"], *body["recent"]]


def search(client, q):
    r = client.get(API, params={"q": q})
    assert r.status_code == 200, r.text
    return r.json()


def on_record():
    with SessionLocal() as db:
        return [r.data for r in db.scalars(select(Record).where(Record.collection == "notices"))]


def test_without_a_search_the_page_still_shows_only_the_latest_earlier_ones(client):
    body = client.get(API).json()
    assert len(body["recent"]) == 15 < body["earlier_total"]
    assert client.get(API, params={"q": "  "}).json()["recent"] == body["recent"]


def test_a_search_finds_a_notice_too_old_for_the_page(client):
    usual = {n["id"] for n in listed(client.get(API).json())}
    older = next(n for n in on_record() if n["id"] not in usual and n.get("street"))
    found = search(client, f'{older["kind"].replace("_", " ")} {older["street"]}')
    assert older["id"] in {n["id"] for n in listed(found)}
    assert len(found["recent"]) == found["earlier_total"]


def test_a_search_can_return_more_than_the_usual_fifteen(client):
    assert len(listed(search(client, "town"))) > 16


def test_every_word_has_to_be_there_and_capitals_dont_matter(client):
    water = {n["id"] for n in listed(search(client, "water"))}
    assert water and {n["id"] for n in listed(search(client, "WATER"))} == water
    assert listed(search(client, "water zzzznothing")) == []


def test_a_neighbourhood_is_found_by_its_name(client):
    flats = {n["id"] for n in on_record() if n.get("neighbourhood") == "mill-flats"}
    assert flats and flats <= {n["id"] for n in listed(search(client, "Mill Flats"))}


def test_results_are_newest_first_within_each_group(client):
    recent = search(client, "water")["recent"]
    assert [n["issued"] for n in recent] == sorted((n["issued"] for n in recent), reverse=True)


def test_old_wording_and_who_edited_are_never_searched_or_shown(client):
    admin = token(client, "admin")
    made = client.post("/api/v1/admin/notices", headers=admin,
                       json={"kind": "parking", "severity": "low", "text": "Quixotic wording before the edit."}).json()
    try:
        assert client.patch(f'/api/v1/admin/notices/{made["id"]}', headers=admin, json={"text": "Plain wording now."}).status_code == 200
        assert listed(search(client, "quixotic")) == []
        r = client.get(API, params={"q": "plain wording now"})
        assert made["id"] in {n["id"] for n in listed(r.json())}
        assert '"history"' not in r.text and "u_demo" not in r.text
        assert listed(search(client, "u_demo")) == []
    finally:
        # Other tests read every notice, so this one doesn't stay.
        with SessionLocal() as db:
            db.delete(db.get(Record, ("notices", made["id"])))
            db.commit()


def test_the_admin_form_still_gets_every_kind_during_a_search(client):
    assert search(client, "zzzznothing")["kinds"] == client.get(API).json()["kinds"]


def test_a_very_long_search_is_turned_down(client):
    assert client.get(API, params={"q": "a" * 101}).status_code == 422
