from tests.conftest import token


def test_events_and_notices_public(client):
    ev = client.get("/api/v1/events?include_past=true").json()
    assert ev and all(e["organizer"] is None or "name" in e["organizer"] for e in ev)
    n = client.get("/api/v1/notices").json()
    assert "active" in n and n["recent"]


def test_reset_is_admin_only(client):
    assert client.post("/api/v1/admin/reset-demo", headers=token(client, "resident")).status_code == 403
