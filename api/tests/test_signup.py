import json
from pathlib import Path

import pytest

from app.db import SessionLocal
from app.routers.auth import SIGNUP_TRIES, SIGNUPS
from app.services import names, ratelimit

SEED = Path(__file__).resolve().parents[2] / "data" / "seed"


@pytest.fixture(autouse=True)
def fresh_limits():
    ratelimit._hits.clear()
    yield
    ratelimit._hits.clear()


def sign_up(client, name, email):
    return client.post("/api/v1/auth/signup", json={"display_name": name, "email": email, "password": "long enough"})


@pytest.mark.parametrize("name", [
    "Demo Admin", "demo   admin", "DemoAdmin", "Adm1n", "A d m i n", "Site Moderator", "Fergie Official",
    "Town of Fergie", "The Town of Fergie", "Bannock Bakehouse", "bannock-bakehouse", "Thistle and Thorn",
    "Fergie Lions Club", "A neighbour", "Demo Business Owner",
    "\u0410dmin",            # a Cyrillic letter that looks like "A"
    "Bannock\u200bBakehouse",  # an invisible character
    "\uff21\uff44\uff4d\uff49\uff4e",  # full-width letters
])
def test_names_that_could_pass_for_staff_or_a_business_are_refused(client, name):
    r = sign_up(client, name, "someone@example.com")
    assert r.status_code == 422, (name, r.text)


@pytest.mark.parametrize("name", [
    "Maria O'Brien", "Jos\u00e9 \u00c1lvarez", "Badminton Bob", "Fergie Gardener",
    "\u041c\u0430\u0440\u0438\u044f \u0418\u0432\u0430\u043d\u043e\u0432\u0430",  # all Cyrillic
    "\u674e\u4f1f",
])
def test_ordinary_names_are_accepted(client, name):
    r = sign_up(client, name, f"person{abs(hash(name))}@example.com")
    assert r.status_code == 201, (name, r.text)
    assert r.json()["user"]["display_name"] == name


def test_no_resident_already_in_the_town_would_be_turned_away(client):
    people = [u for u in json.loads((SEED / "users.json").read_text())
              if not u.get("is_demo") and "admin" not in u.get("roles", [])]
    with SessionLocal() as db:
        refused = [u["display_name"] for u in people if names.problem(db, names.tidy(u["display_name"]))]
    assert not refused


def test_the_response_never_carries_the_email(client):
    r = sign_up(client, "Quiet Resident", "quiet@example.com")
    assert r.status_code == 201 and "quiet@example.com" not in r.text
    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {r.json()['access_token']}"})
    assert "quiet@example.com" not in me.text


def test_one_connection_can_only_make_so_many_accounts(client):
    for n in range(SIGNUPS):
        assert sign_up(client, f"Neighbour Number {n}", f"limit{n}@example.com").status_code == 201
    r = sign_up(client, "One Too Many", "limit-extra@example.com")
    assert r.status_code == 429 and "hour" in r.json()["detail"]


def test_failed_attempts_are_limited_too(client):
    for _ in range(SIGNUP_TRIES):
        assert sign_up(client, "Demo Admin", "probe@example.com").status_code == 422
    assert sign_up(client, "Plain Person", "probe@example.com").status_code == 429
