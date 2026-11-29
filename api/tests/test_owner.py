from collections import Counter

from sqlalchemy import select

from app.db import SessionLocal
from app.models import Activity
from app.routers.owner import OTHER, _breakdown, _published
from tests.conftest import token


def test_owner_insights_group_level_only(client):
    r = client.get("/api/v1/owner/businesses/bannock-bakehouse/insights", headers=token(client, "owner"))
    assert r.status_code == 200
    d = r.json()
    assert d["totals"]["views"] > 0 and d["contacts"]
    assert "v_" not in str(d) and "u_" not in str(d)


def test_insights_refused_to_others(client):
    url = "/api/v1/owner/businesses/bannock-bakehouse/insights"
    assert client.get(url).status_code == 401
    assert client.get(url, headers=token(client, "resident")).status_code == 403
    assert client.get("/api/v1/owner/businesses/thistle-and-thorn/insights", headers=token(client, "owner")).status_code == 403


def _published_numbers(d: dict) -> list:
    groups = [v for k in ("contacts", "how_found", "regions", "searches") for v in d[k].values()]
    return [x for x in [d["totals"]["views"], d["totals"]["contact_clicks"], *(w["views"] for w in d["weeks"]), *groups] if x is not None]


def test_owner_never_gets_a_small_or_exact_count(client):
    d = client.get("/api/v1/owner/businesses/bannock-bakehouse/insights", headers=token(client, "owner")).json()
    assert _published_numbers(d)
    assert all(x >= d["min_people"] == 5 and x % d["count_step"] == 0 for x in _published_numbers(d))
    # Weekly contacts were mostly under five, so they aren't sent at all.
    assert all(set(w) == {"from", "to", "views"} for w in d["weeks"]) and len(d["weeks"]) == 13
    totals = d["totals"]
    assert totals["contact_rate"] == round(totals["contact_clicks"] / totals["views"], 2)


def test_published_needs_five_people_not_five_visits():
    assert _published(40, {"a"}) is None
    assert _published(40, {"a", "b", "c", "d"}) is None
    assert _published(14, set("abcde")) == 10
    assert _published(4, set("abcde")) is None


def test_small_groups_are_shown_together_only_if_they_pass_the_same_test():
    counts = Counter({"big": 12, "one_person": 30, "tiny": 4})
    alone = _breakdown(counts, {"big": set("abcdef"), "one_person": {"z"}, "tiny": set("abcd")})
    assert alone == {"big": 10, OTHER: 30}  # the two small ones have five different people between them
    assert _breakdown(counts, {"big": set("abcdef"), "one_person": {"z"}, "tiny": {"z"}}) == {"big": 10}
    assert _breakdown(Counter({"x": 9}), {}) == {}  # visits without consent never count as people


def test_order_follows_published_figures_then_names():
    people = {k: set("abcde") for k in ("b", "a")}
    assert list(_breakdown(Counter({"b": 9, "a": 6}), people)) == ["a", "b"]  # both show 5


def test_insights_on_one_busy_stranger_stay_hidden(client):
    """Many visits from one person, and visits without consent, publish nothing at all."""
    bid = "thistle-and-thorn"
    with SessionLocal() as db:
        before = {r.id for r in db.scalars(select(Activity).where(Activity.business_id == bid))}
        for i in range(40):
            db.add(Activity(timestamp="2027-05-01T10:00:00", business_id=bid, event="page_view" if i % 2 else "contact_click",
                            consent="accepted" if i < 20 else "declined", visitor_id="v_only" if i < 20 else None,
                            referrer="direct", visitor_region="fergie", action="call", device="desktop"))
        db.commit()
    try:
        d = client.get(f"/api/v1/owner/businesses/{bid}/insights", headers=token(client, "admin")).json()
        assert d["period"]["to"] == "2027-05-01"
        assert _published_numbers(d) == [] and d["totals"]["contact_rate"] is None
    finally:
        with SessionLocal() as db:
            for r in db.scalars(select(Activity).where(Activity.business_id == bid)):
                if r.id not in before:
                    db.delete(r)
            db.commit()
