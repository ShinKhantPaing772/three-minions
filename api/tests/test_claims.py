from tests.conftest import token


def test_verified_owner_edit_goes_live(client):
    h = token(client, "owner")
    r = client.patch("/api/v1/businesses/bannock-bakehouse", headers=h,
                     json={"changes": {"hours_note": "Fresh rye on Fridays"}})
    assert r.json()["status"] == "live"
    b = client.get("/api/v1/businesses/bannock-bakehouse").json()
    assert b["hours_note"] == "Fresh rye on Fridays"
    f = client.get("/api/v1/businesses/bannock-bakehouse/facts").json()
    assert f["sources"]["hours_note"]["source"] == "verified owner" and f["history"]


def test_owner_cannot_edit_someone_elses_business_directly(client):
    r = client.patch("/api/v1/businesses/thistle-and-thorn", headers=token(client, "owner"),
                     json={"changes": {"phone": "+1-519-555-0199"}})
    assert r.json()["status"] == "pending"
    assert client.get("/api/v1/businesses/thistle-and-thorn").json()["phone"] != "+1-519-555-0199"


def test_owner_cannot_change_registry_fields(client):
    r = client.patch("/api/v1/businesses/bannock-bakehouse", headers=token(client, "owner"),
                     json={"changes": {"name": "Best Bakery"}})
    assert r.status_code == 422


def test_claim_and_flag(client):
    r = client.post("/api/v1/businesses/hartley-plumbing/claim", headers=token(client, "resident"),
                    json={"details": "I run the front desk and can show the registration."})
    assert r.status_code == 202
    assert client.post("/api/v1/businesses/hartley-plumbing/claim", json={"details": "x" * 20}).status_code == 401
    r = client.post("/api/v1/businesses/fergie-roofing/flag", json={"field": "phone", "details": "Goes to a fax"})
    assert r.status_code == 202


def test_owner_sets_whats_offered_through_the_premises_facts(client):
    h = token(client, "owner")
    url = "/api/v1/businesses/bannock-bakehouse"
    r = client.patch(url, headers=h, json={"changes": {"attributes.wheelchair": "yes", "attributes.diet.vegan": "yes",
                                                       "attributes.quiet_hours": "yes", "attributes.dog": "no"}})
    assert r.status_code == 200 and r.json()["status"] == "live"
    a = client.get(url).json()["attributes"]
    assert (a["wheelchair"], a["diet"]["vegan"], a["quiet_hours"], a["dog"]) == ("yes", "yes", "yes", "no")
    # The facts say who supplied them and when, like every other fact on the page.
    assert a["attributes_source"] == "verified owner" and a["attributes_as_of"]
    assert client.get(f"{url}/facts").json()["sources"]["attributes"]["source"] == "verified owner"


def test_whats_offered_only_takes_known_values(client):
    h = token(client, "owner")
    url = "/api/v1/businesses/bannock-bakehouse"
    assert client.patch(url, headers=h, json={"changes": {"attributes.wheelchair": "sort of"}}).status_code == 422
    assert client.patch(url, headers=h, json={"changes": {"attributes.diet.vegan": "always"}}).status_code == 422


def test_someone_elses_whats_offered_change_waits_for_review(client):
    h = token(client, "resident")
    url = "/api/v1/businesses/bannock-bakehouse"
    before = client.get(url).json()["attributes"].get("delivery")
    r = client.patch(url, headers=h, json={"changes": {"attributes.delivery": "yes"}})
    assert r.json()["status"] == "pending"
    assert client.get(url).json()["attributes"].get("delivery") == before
