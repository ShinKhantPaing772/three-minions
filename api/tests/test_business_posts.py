"""Deals show only inside their window, owner updates only until they expire and never with the author's
account, and an hours change sits beside the hours only while it's newer than the hours."""
import json
from pathlib import Path

from app.services.business_posts import live_deals, page_updates

SEED = Path(__file__).resolve().parents[2] / "data" / "seed"
TODAY = "app.services.business_posts.town_today"


def seed(name: str) -> list[dict]:
    return json.loads((SEED / f"{name}.json").read_text(encoding="utf-8"))


def test_a_deal_shows_only_inside_its_window():
    b = {"deals": [{"text": "November", "starts": "2026-11-01", "ends": "2026-11-30"},
                   {"text": "No end", "starts": "2026-01-01"},
                   {"text": "December", "starts": "2026-12-01", "ends": "2026-12-31"}]}
    assert [d["text"] for d in live_deals(b, "2026-11-30")] == ["November", "No end"]
    assert [d["text"] for d in live_deals(b, "2026-12-01")] == ["No end", "December"]
    assert live_deals({"deals": None}, "2026-11-30") == []


def test_the_business_page_carries_only_todays_deals(client, monkeypatch):
    monkeypatch.setattr(TODAY, lambda: "2026-11-28")
    b = client.get("/api/v1/businesses/mill-flats-hardware").json()
    assert [d["text"] for d in b["live_deals"]] == ["Bring a bag, get 5% off."]
    monkeypatch.setattr(TODAY, lambda: "2026-12-02")  # the deal ended on Dec 1
    assert client.get("/api/v1/businesses/mill-flats-hardware").json()["live_deals"] == []


def test_owner_updates_drop_expired_ones_and_the_author(client, monkeypatch):
    mine = [u for u in seed("business_updates") if u["business_id"] == "bannock-bakehouse"]
    lapsed = next(u for u in mine if u.get("expires"))

    monkeypatch.setattr(TODAY, lambda: lapsed["expires"])  # still shown on its last day
    shown = client.get("/api/v1/businesses/bannock-bakehouse").json()["updates"]
    assert lapsed["id"] in {u["id"] for u in shown}

    monkeypatch.setattr(TODAY, lambda: "2026-11-28")
    page = client.get("/api/v1/businesses/bannock-bakehouse").json()
    shown = page["updates"]
    assert {u["id"] for u in shown} == {u["id"] for u in mine if not u.get("expires") or u["expires"] >= "2026-11-28"}
    assert lapsed["id"] not in {u["id"] for u in shown}
    assert [u["created"] for u in shown] == sorted((u["created"] for u in shown), reverse=True)
    assert all(set(u) == {"id", "kind", "created", "expires", "text", "url", "reactions"} for u in shown)
    assert page["hours_updates"] == []


def test_the_seed_hours_change_sits_beside_the_hours():
    # Read from the seed, not the test database: another test approves the queued fix to these hours.
    business = next(b for b in seed("businesses") if b["id"] == "thistle-and-thorn")
    mine = [u for u in seed("business_updates") if u["business_id"] == "thistle-and-thorn"]
    shown = page_updates(mine, business, "2026-11-28")
    assert [u["kind"] for u in shown["hours_updates"]] == ["hours_change"]
    assert shown["updates"] and all(u["kind"] != "hours_change" for u in shown["updates"])


def test_an_hours_change_older_than_the_checked_hours_is_not_repeated():
    change = {"id": "upd_x", "kind": "hours_change", "created": "2026-11-08T09:00", "text": "Closed Mondays"}
    news = {"id": "upd_y", "kind": "new_in", "created": "2026-11-09T09:00", "text": "Cider is in"}
    checked = lambda day: {"sources": [{"fields": ["hours"], "source": "verified owner", "as_of": day}]}
    before = page_updates([change, news], checked("2026-10-30"), "2026-11-28")
    assert [u["id"] for u in before["hours_updates"]] == ["upd_x"]
    after = page_updates([change, news], checked("2026-11-20"), "2026-11-28")
    assert after["hours_updates"] == [] and [u["id"] for u in after["updates"]] == ["upd_y"]
