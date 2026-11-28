from datetime import datetime
from zoneinfo import ZoneInfo

from app.services.hours import open_now
from tests.conftest import token


def test_demo_logins_map_to_seed_accounts(client):
    for role, uid in [("admin", "u_demo_admin"), ("resident", "u_demo_resident"), ("owner", "u_demo_owner")]:
        me = client.get("/api/v1/auth/me", headers=token(client, role)).json()
        assert me["id"] == uid
    owner = client.get("/api/v1/auth/me", headers=token(client, "owner")).json()
    assert "bannock-bakehouse" in owner["owned_businesses"]


def test_unknown_demo_role_refused(client):
    assert client.post("/api/v1/auth/demo/root").status_code == 404


def test_signup_then_login(client):
    r = client.post("/api/v1/auth/signup", json={"display_name": "New Neighbour",
                                                 "email": "new@example.com", "password": "longenough"})
    assert r.status_code == 201
    assert r.json()["user"]["roles"] == ["resident"]
    r = client.post("/api/v1/auth/login", data={"username": "new@example.com", "password": "longenough"})
    assert r.status_code == 200
    assert client.post("/api/v1/auth/login", data={"username": "new@example.com", "password": "nope"}).status_code == 401


def test_directory_works_without_account(client):
    r = client.get("/api/v1/businesses", params={"q": "bakery"})
    assert r.status_code == 200
    names = [b["name"] for b in r.json()["items"]]
    assert any("Bannock" in n for n in names)


def test_public_business_hides_claim_owner(client):
    b = client.get("/api/v1/businesses/thistle-and-thorn").json()
    assert "claim" not in b and b["claim_status"] == "verified"
    admin = client.get("/api/v1/businesses/thistle-and-thorn", headers=token(client, "admin")).json()
    assert admin["claim"]["owner_user_id"]


def test_tracking_drops_ids_without_consent(client):
    from app.db import SessionLocal
    from app.models import Activity
    client.post("/api/v1/track", json={"event": "search", "query": "zebra grooming", "results_count": 0},
                headers={"x-visitor": "v_x", "x-consent": "declined"})
    client.post("/api/v1/track", json={"event": "search", "query": "zebra grooming", "results_count": 0},
                headers={"x-visitor": "v_y", "x-consent": "accepted"})
    with SessionLocal() as db:
        ids = {r.visitor_id for r in db.query(Activity).filter(Activity.query == "zebra grooming")}
        assert ids == {None, "v_y"}


def test_open_now_handles_after_midnight_and_closed_days():
    tz = ZoneInfo("America/Toronto")
    pub = {"status": "open", "hours": {d: [["11:00", "01:00"]] for d in ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]}}
    assert open_now(pub, datetime(2026, 11, 28, 0, 30, tzinfo=tz)) is True   # Fri night into Sat
    assert open_now(pub, datetime(2026, 11, 28, 3, 0, tzinfo=tz)) is False
    bakery = {"status": "open", "hours": {"mon": []}, "hours_exceptions": []}
    assert open_now(bakery, datetime(2026, 11, 30, 10, 0, tzinfo=tz)) is False  # Monday, closed
