"""An event's venue carries its own step-free fact, never a guess: the town's record for a place,
and the business's premises facts for a business."""
import json
from pathlib import Path

TOWN = json.loads((Path(__file__).resolve().parents[2] / "data" / "seed" / "town.json").read_text(encoding="utf-8"))
PLACES = {p["id"]: p for p in TOWN["places"]}


def first_venue(client, event_ids: list[str]) -> dict:
    """The venue of the first of these events that's still listed (other tests remove some)."""
    for event_id in event_ids:
        venue = client.get(f"/api/v1/events/{event_id}").json().get("venue")
        if venue:
            return venue
    raise AssertionError("none of these events is listed with a venue")


def test_a_place_venue_carries_the_towns_access_fact(client):
    venue = first_venue(client, ["evt_007", "evt_008", "evt_010", "evt_017"])
    assert venue["kind"] == "place"
    assert venue["access"] == PLACES[venue["id"]]["accessible"]


def test_a_business_venue_carries_its_premises_fact(client):
    venue = first_venue(client, ["evt_040", "evt_002", "evt_005", "evt_003"])
    assert venue["kind"] == "business"
    business = client.get(f"/api/v1/businesses/{venue['id']}").json()
    assert venue["access"] == (business.get("attributes") or {}).get("wheelchair")
