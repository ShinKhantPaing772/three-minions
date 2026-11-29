"""Registering for events: tickets, spots, and checking people in at the door."""
import json
from urllib.parse import urlparse

import jwt
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

from app.core.config import settings
from app.services import ratelimit
from tests.conftest import token
from tests.test_events import API, create_live, decide, form, queue, who

OTHER_BUSINESS = "fergie-curling-club"  # the demo owner doesn't run it


@pytest.fixture(autouse=True)
def fresh_limits():
    ratelimit._hits.clear()


def registering(client, admin, **over) -> str:
    """A new event, published by an admin, that takes registrations."""
    return create_live(client, admin, **{"registration": True, "capacity": 5, "party_max": 3, **over})


def sign_up(client, event_id, headers=None, name="Sam P.", party=1):
    return client.post(f"{API}/events/{event_id}/registrations", headers=headers or {}, json={"name": name, "party": party})


def scan(client, event_id, headers, text):
    return client.post(f"{API}/events/{event_id}/check-in", headers=headers, json={"text": text})


def test_events_take_registrations_only_when_turned_on(client):
    h = who(client)
    plain = create_live(client, h["admin"])
    assert sign_up(client, plain).status_code == 409
    assert client.get(f"{API}/events/{plain}/registration").status_code == 404
    assert client.get(f"{API}/events/{plain}").json()["registration_status"] is None
    on = registering(client, h["admin"])
    status = client.get(f"{API}/events/{on}").json()["registration_status"]
    assert status == {"open": True, "closed": None, "party_max": 3, "capacity": 5, "spots_left": 5, "people": 0}


def test_an_organizers_switch_waits_for_review(client):
    h = who(client)
    event_id = create_live(client, h["admin"])
    manage = client.get(f"{API}/events/{event_id}/manage", headers=h["owner"]).json()
    assert manage["event"]["registration"] is False and manage["event"]["party_max"] == 4
    sent = {**manage["event"], "registration": True, "capacity": 30}
    r = client.put(f"{API}/events/{event_id}", headers=h["owner"], json={"event": sent, "base_version": manage["version"]})
    assert r.status_code == 200 and r.json()["status"] == "pending", r.text
    assert sign_up(client, event_id).status_code == 409  # not until an admin approves it
    item = next(i for i in queue(client, h["admin"]) if i.get("event_id") == event_id and i.get("action") == "edit")
    assert decide(client, h["admin"], item["id"], "approve").status_code == 200
    assert sign_up(client, event_id).status_code == 201


def test_saving_an_unchanged_form_changes_nothing(client):
    h = who(client)
    event_id = create_live(client, h["admin"])
    manage = client.get(f"{API}/events/{event_id}/manage", headers=h["admin"]).json()
    r = client.put(f"{API}/events/{event_id}", headers=h["admin"], json={"event": manage["event"], "base_version": manage["version"]})
    assert r.status_code == 422 and "Nothing has changed" in r.text


@pytest.mark.parametrize("over, words", [
    ({"rsvp_url": "https://example.org/rsvp"}, "one way to sign up"),
    ({"attendance_mode": "online", "location_text": None, "online_url": "https://example.org/meet"}, "in person"),
    ({"party_max": 11}, "party_max"),
])
def test_registration_needs_an_in_person_event_without_its_own_rsvp_link(client, over, words):
    r = client.post(f"{API}/events", headers=token(client, "admin"), json={"event": form(registration=True, **over)})
    assert r.status_code == 422 and words in r.text


def test_a_residents_suggestion_cant_turn_registration_on(client):
    r = client.post(f"{API}/event-suggestions", headers=token(client, "resident"),
                    json={"event": form(title="Street party", registration=True)})
    assert r.status_code == 422 and "organizer" in r.text


def test_repeating_events_cant_take_registrations(client):
    admin = token(client, "admin")
    manage = client.get(f"{API}/events/evt_002/manage", headers=admin).json()  # a weekly market
    r = client.put(f"{API}/events/evt_002", headers=admin, json={"event": {**manage["event"], "registration": True}, "base_version": manage["version"]})
    assert r.status_code == 422 and "repeats" in r.text


def test_anyone_can_register_and_only_the_ticket_link_opens_the_ticket(client):
    event_id = registering(client, token(client, "admin"))
    r = sign_up(client, event_id, party=2)
    assert r.status_code == 201, r.text
    t = r.json()
    assert t["status"] == "active" and t["party"] == 2 and t["name"] == "Sam P." and len(t["code"]) == 8
    assert t["scan"].endswith(f"/c/{t['code']}") and t["shown_code"] == f"{t['code'][:4]}-{t['code'][4:]}"
    opened = client.get(f"{API}/tickets/{t['token']}")
    assert opened.status_code == 200 and opened.json()["event"]["id"] == event_id and "token" not in opened.json()
    # The door code alone, or a wrong secret, opens nothing.
    assert client.get(f"{API}/tickets/{t['code']}").status_code == 404
    assert client.get(f"{API}/tickets/{t['code']}{'x' * 24}").status_code == 404
    assert client.get(f"{API}/events/{event_id}/registration").json()["people"] == 2


def test_spots_count_people_and_are_never_oversold(client):
    event_id = registering(client, token(client, "admin"))
    assert sign_up(client, event_id, party=3).status_code == 201
    r = sign_up(client, event_id, party=3)
    assert r.status_code == 409 and "Only 2 spots are left" in r.text
    assert sign_up(client, event_id, party=2).status_code == 201
    r = sign_up(client, event_id)
    assert r.status_code == 409 and "full" in r.text
    status = client.get(f"{API}/events/{event_id}/registration").json()
    assert status["open"] is False and status["spots_left"] == 0 and status["closed"] == "This event is full"


def test_a_registration_is_for_up_to_the_events_party_size(client):
    event_id = registering(client, token(client, "admin"))
    r = sign_up(client, event_id, party=4)
    assert r.status_code == 422 and "up to 3 people" in r.text
    assert sign_up(client, event_id, party=0).status_code == 422
    assert sign_up(client, event_id, name=" ").status_code == 422


def test_a_signed_in_person_holds_one_ticket_and_sees_it_in_my_tickets(client):
    h = who(client)
    event_id = registering(client, h["admin"])
    first = sign_up(client, event_id, headers=h["resident"])
    assert first.status_code == 201
    again = sign_up(client, event_id, headers=h["resident"])
    assert again.status_code == 409 and "already registered" in again.text
    mine = client.get(f"{API}/my-tickets", headers=h["resident"]).json()
    assert any(t["code"] == first.json()["code"] and t["token"] == first.json()["token"] for t in mine)
    assert not any(t["code"] == first.json()["code"] for t in client.get(f"{API}/my-tickets", headers=h["owner"]).json())
    assert client.get(f"{API}/my-tickets").status_code == 401


def test_cancelling_frees_the_spots_and_a_cancelled_ticket_wont_check_in(client):
    h = who(client)
    event_id = registering(client, h["admin"], capacity=2)
    t = sign_up(client, event_id, party=2).json()
    assert sign_up(client, event_id).status_code == 409
    r = client.post(f"{API}/tickets/{t['token']}/cancel")
    assert r.status_code == 200 and r.json()["status"] == "cancelled"
    assert sign_up(client, event_id).status_code == 201
    assert scan(client, event_id, h["owner"], t["code"]).json()["result"] == "cancelled"


def test_only_the_organizer_or_an_admin_checks_people_in(client):
    h = who(client)
    event_id = registering(client, h["admin"])
    code = sign_up(client, event_id).json()["code"]
    for anyone in ({}, h["resident"]):
        assert client.get(f"{API}/events/{event_id}/door", headers=anyone).status_code in (401, 403)
        assert scan(client, event_id, anyone, code).status_code in (401, 403)
        assert client.get(f"{API}/door-codes/{code}", headers=anyone).status_code in (401, 404)
    assert client.get(f"{API}/events/{event_id}/door", headers=h["owner"]).status_code == 200
    assert client.get(f"{API}/events/{event_id}/door", headers=h["admin"]).status_code == 200
    # An owner can't check people in to someone else's event.
    other = registering(client, h["admin"], organizer={"kind": "business", "id": OTHER_BUSINESS})
    assert client.get(f"{API}/events/{other}/door", headers=h["owner"]).status_code == 403


def test_checking_in_once_then_already_then_undo(client):
    h = who(client)
    event_id = registering(client, h["admin"])
    t = sign_up(client, event_id, party=2, name="Robin").json()
    # What a scanner reads is the ticket's link; a wallet app may add words around the code; people type it in lower case.
    first = scan(client, event_id, h["owner"], t["scan"]).json()
    assert first["result"] == "checked_in" and first["name"] == "Robin" and first["party"] == 2
    assert first["counts"]["checked_in_people"] == 2 and first["counts"]["checked_in_signups"] == 1
    again = scan(client, event_id, h["owner"], f"Fergie ticket {t['shown_code']} for Robin").json()
    assert again["result"] == "already" and again["checked_in"] == first["checked_in"]
    undone = client.post(f"{API}/events/{event_id}/check-in/undo", headers=h["owner"], json={"code": t["shown_code"].lower()})
    assert undone.status_code == 200 and undone.json()["counts"]["checked_in_people"] == 0
    assert scan(client, event_id, h["owner"], t["shown_code"].lower()).json()["result"] == "checked_in"
    assert scan(client, event_id, h["owner"], "ZZZZ-ZZZZ").json()["result"] == "not_found"


def test_a_ticket_for_another_event_says_so(client):
    h = who(client)
    here, there = registering(client, h["admin"]), registering(client, h["admin"], title="Rye bread class")
    code = sign_up(client, there).json()["code"]
    r = scan(client, here, h["owner"], code).json()
    assert r["result"] == "other_event" and r["event_title"] == "Rye bread class" and "name" not in r


def test_organizers_see_totals_and_never_a_list_of_names(client):
    h = who(client)
    event_id = registering(client, h["admin"])
    sign_up(client, event_id, name="Alex Secretname", party=2)
    sign_up(client, event_id, headers=h["resident"])
    door = client.get(f"{API}/events/{event_id}/door", headers=h["owner"])
    assert door.json()["counts"] == {"signups": 2, "people": 3, "checked_in_signups": 0, "checked_in_people": 0,
                                     "capacity": 5, "spots_left": 2}
    for text in (door.text, client.get(f"{API}/events/{event_id}").text, client.get(f"{API}/events").text):
        assert "Secretname" not in text and "u_demo_resident" not in text and "user_id" not in text


def test_ticket_responses_carry_no_account_ids_or_secrets_of_others(client):
    h = who(client)
    event_id = registering(client, h["admin"])
    t = sign_up(client, event_id, headers=h["resident"]).json()
    for text in (json.dumps(t), client.get(f"{API}/tickets/{t['token']}").text, client.get(f"{API}/my-tickets", headers=h["resident"]).text):
        assert "u_demo_resident" not in text and "user_id" not in text
    # A ticket says whether it belongs to an account, so the website keeps only guests' tickets in the browser.
    assert t["account"] is True and sign_up(client, event_id).json()["account"] is False
    assert "secret" not in client.get(f"{API}/tickets/{t['token']}").json()


def test_the_door_code_page_shows_a_ticket_only_to_whoever_runs_the_event(client):
    h = who(client)
    event_id = registering(client, h["admin"])
    t = sign_up(client, event_id, name="Kim").json()
    r = client.get(f"{API}/door-codes/{t['code']}", headers=h["owner"])
    assert r.status_code == 200 and r.json()["name"] == "Kim" and r.json()["event"]["id"] == event_id
    assert client.get(f"{API}/door-codes/{t['code']}", headers=h["resident"]).status_code == 404


@pytest.mark.parametrize("action", ["cancel", "postpone"])
def test_cancelled_or_postponed_events_take_no_registrations_or_check_ins(client, action):
    h = who(client)
    event_id = registering(client, h["admin"])
    code = sign_up(client, event_id).json()["code"]
    client.post(f"{API}/events/{event_id}/actions", headers=h["admin"], json={"action": action, "reason": "Weather, for the test"})
    assert sign_up(client, event_id).status_code == 409
    assert scan(client, event_id, h["owner"], code).status_code == 409


def test_google_wallet_is_offered_only_when_set_up(client, monkeypatch):
    event_id = registering(client, token(client, "admin"))
    t = sign_up(client, event_id, name="Jo", party=2).json()
    assert t["google_wallet"] is False
    assert client.get(f"{API}/tickets/{t['token']}/google-wallet", follow_redirects=False).status_code == 404

    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    pem = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()).decode()
    monkeypatch.setattr(settings, "google_wallet_issuer_id", "3388000000012345678")
    monkeypatch.setattr(settings, "google_wallet_service_account",
                        json.dumps({"client_email": "wallet@fergie-test.iam.gserviceaccount.com", "private_key": pem}))
    assert client.get(f"{API}/tickets/{t['token']}").json()["google_wallet"] is True
    r = client.get(f"{API}/tickets/{t['token']}/google-wallet", follow_redirects=False)
    assert r.status_code == 302
    link = urlparse(r.headers["location"])
    assert link.netloc == "pay.google.com" and link.path.startswith("/gp/v/save/")
    claims = jwt.decode(link.path.rsplit("/", 1)[1], key.public_key(), algorithms=["RS256"], audience="google")
    assert claims["iss"] == "wallet@fergie-test.iam.gserviceaccount.com" and claims["typ"] == "savetowallet"
    ticket = claims["payload"]["eventTicketObjects"][0]
    assert ticket["barcode"] == {"type": "QR_CODE", "value": t["scan"], "alternateText": t["shown_code"]}
    assert ticket["ticketHolderName"] == "Jo" and ticket["classId"] == claims["payload"]["eventTicketClasses"][0]["id"]
    # A cancelled ticket can't be saved.
    client.post(f"{API}/tickets/{t['token']}/cancel")
    assert client.get(f"{API}/tickets/{t['token']}/google-wallet", follow_redirects=False).status_code == 409
