"""Asking to add a business: signed-in only, always reviewed, and the sender owns it once approved."""
from tests.conftest import token

NEW = {"name": "Riverside Bike Repair", "category": "auto-transport", "subcategory": "Bicycle shop",
       "street": "12 Mill Street", "neighbourhood": "mill-flats", "description": "Tune-ups and flat fixes.",
       "phone": "519-555-0199", "website": "https://riverside-bikes.example",
       "details": "I rent the unit beside the mill; the lease is in my name."}


def _queued(client, admin, name):
    items = client.get("/api/v1/admin/queue?kind=new_business", headers=admin).json()
    items = items["items"] if isinstance(items, dict) else items
    return next(i for i in items if i.get("business_name") == name)


def test_signed_out_people_cant_ask_to_add_a_business(client):
    assert client.post("/api/v1/business-requests", json=NEW).status_code == 401


def test_a_new_business_waits_for_review_then_belongs_to_its_sender(client):
    resident, admin = token(client, "resident"), token(client, "admin")
    r = client.post("/api/v1/business-requests", headers=resident, json=NEW)
    assert r.status_code == 202 and r.json()["status"] == "pending"
    # Nothing is listed yet.
    names = [b["name"] for b in client.get("/api/v1/businesses?q=Riverside Bike").json()["items"]]
    assert NEW["name"] not in names
    # Asking twice is caught.
    assert client.post("/api/v1/business-requests", headers=resident, json=NEW).status_code == 409
    mine = client.get("/api/v1/requests/mine", headers=resident).json()
    assert any(m["kind"] == "new_business" and m["proposed_name"] == NEW["name"] for m in mine)

    item = _queued(client, admin, NEW["name"])
    r = client.post(f"/api/v1/admin/queue/{item['id']}/decision", headers=admin, json={"decision": "approve"})
    assert r.status_code == 200 and r.json()["effect"] == "Business added"

    me = client.get("/api/v1/auth/me", headers=resident).json()
    bid = next(b for b in me["owned_businesses"] if b.startswith("riverside-bike-repair"))
    page = client.get(f"/api/v1/businesses/{bid}").json()
    assert page["name"] == NEW["name"] and page["claim_status"] == "verified"
    # Unknown facts stay unknown, and what was given says where it came from.
    assert page["hours"] is None and not page.get("geo")
    sources = client.get(f"/api/v1/businesses/{bid}/facts").json()["sources"]
    assert "approved by an admin" in sources["name"]["source"]
    # The new owner's edits go live without review, like any verified owner's.
    r = client.patch(f"/api/v1/businesses/{bid}", headers=resident, json={"changes": {"hours_note": "Closed in January"}})
    assert r.json()["status"] == "live"
    # The same business can't be added again.
    again = {**NEW, "details": "Trying a second copy of the same listing."}
    assert client.post("/api/v1/business-requests", headers=token(client, "owner"), json=again).status_code == 409


def test_a_new_business_needs_a_known_category_and_neighbourhood(client):
    h = token(client, "owner")
    assert client.post("/api/v1/business-requests", headers=h, json={**NEW, "name": "Odd One", "category": "nope"}).status_code == 422
    assert client.post("/api/v1/business-requests", headers=h, json={**NEW, "name": "Odd Two", "neighbourhood": "mars"}).status_code == 422


def test_turning_down_a_new_business_needs_a_reason_and_lists_nothing(client):
    h, admin = token(client, "owner"), token(client, "admin")
    name = "Bannock Candle Co"
    assert client.post("/api/v1/business-requests", headers=h, json={**NEW, "name": name, "street": "4 Bannock Drive",
                                                                      "neighbourhood": "north-ward"}).status_code == 202
    item = _queued(client, admin, name)
    url = f"/api/v1/admin/queue/{item['id']}/decision"
    assert client.post(url, headers=admin, json={"decision": "reject"}).status_code == 422
    assert client.post(url, headers=admin, json={"decision": "reject", "reason_code": "unverified"}).status_code == 200
    assert name not in [b["name"] for b in client.get("/api/v1/businesses?q=Candle").json()["items"]]
