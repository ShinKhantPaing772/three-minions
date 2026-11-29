"""An event's venue says whether it's step-free, only from what the venue's own record says."""
from app.db import SessionLocal
from app.models import Business


def test_a_town_place_venue_carries_its_access(client):
    assert client.get("/api/v1/events/evt_001").json()["venue"]["step_free"] == "yes"  # Market Square
    assert client.get("/api/v1/events/evt_007").json()["venue"]["step_free"] == "limited"  # Mill Pond


def test_a_business_venue_carries_its_listed_access(client):
    assert client.get("/api/v1/events/evt_002").json()["venue"]["step_free"] == "limited"  # Veterans Hall


def test_unknown_access_stays_unknown(client):
    """A business that doesn't say isn't shown as anything."""
    with SessionLocal() as db:
        b = db.get(Business, "veterans-hall")
        before = b.data
        b.data = {**before, "attributes": {k: v for k, v in (before.get("attributes") or {}).items() if k != "wheelchair"}}
        db.commit()
    try:
        assert client.get("/api/v1/events/evt_002").json()["venue"]["step_free"] is None
    finally:
        with SessionLocal() as db:
            db.get(Business, "veterans-hall").data = before
            db.commit()
