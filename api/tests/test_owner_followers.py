"""Followers on owner insights: a total for the owner only, hidden below 5, never who."""
import json
from collections import Counter
from pathlib import Path

from tests.conftest import token

FOLLOWS = json.loads((Path(__file__).resolve().parents[2] / "data" / "seed" / "follows.json").read_text(encoding="utf-8"))
COUNTS = Counter(f["target_id"] for f in FOLLOWS if f["target_kind"] == "business")


def test_the_owner_sees_how_many_follow_their_business(client):
    out = client.get("/api/v1/owner/businesses/bannock-bakehouse/insights", headers=token(client, "owner")).json()
    assert out["followers"] == COUNTS["bannock-bakehouse"] >= 5
    assert "user_id" not in str(out)


def test_fewer_than_five_followers_isnt_shown(client):
    small = next(b for b, n in COUNTS.items() if 0 < n < 5)
    out = client.get(f"/api/v1/owner/businesses/{small}/insights", headers=token(client, "admin")).json()
    assert out["followers"] is None


def test_nobody_else_sees_it(client):
    assert client.get("/api/v1/owner/businesses/bannock-bakehouse/insights", headers=token(client, "resident")).status_code == 403
    assert "followers" not in client.get("/api/v1/businesses/bannock-bakehouse").json()
