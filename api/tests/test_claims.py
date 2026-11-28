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
