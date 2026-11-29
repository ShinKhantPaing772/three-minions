from datetime import datetime, timedelta

from app.models import Activity
from app.services.gaps import _public, _trend, find_gaps


def test_gaps_found_and_small_signals_hidden(client):
    r = client.get("/api/v1/insights/gaps").json()
    labels = {g["label"].lower() for g in r["gaps"]}
    assert {"swimming lessons", "bike repair", "dog groomer", "ev charger"} <= labels
    assert not any("falconry" in g["label"].lower() or "piano" in g["label"].lower() for g in r["gaps"])
    assert r["hidden_small_signals"] >= 3
    assert all(g["visitors"] >= r["min_visitors"] for g in r["gaps"])


def test_gaps_never_expose_visitor_ids(client):
    assert "v_" not in str(client.get("/api/v1/insights/gaps").json())


def test_gaps_never_send_a_count_of_people_under_the_limit(client):
    r = client.get("/api/v1/insights/gaps").json()
    low = r["min_visitors"]
    for g in r["gaps"]:
        assert "weekly_visitors" not in g
        assert len(g["trend_visitors"]) == len(r["windows"]) == r["weeks"] - r["window_weeks"] + 1
        assert all(n is None or (n >= low and n % r["count_step"] == 0) for n in g["trend_visitors"])
        if g["out_of_town_share"] is not None:
            outside = round(g["out_of_town_share"] * g["visitors"])
            assert low <= outside <= g["visitors"] - low


def test_trend_says_more_or_fewer_only_when_the_published_counts_make_it_certain():
    assert _trend(30, None, 10) == "falling"  # at most 9 against at least 30
    assert _trend(None, 30, 10) == "rising"
    assert _trend(40, 20, 10) == "falling"
    assert _trend(10, 25, 10) == "rising"
    assert _trend(15, 10, 10) == "steady"  # 15 to 19, then 10 to 14: could be hardly any change
    assert _trend(10, None, 10) == "unclear"
    assert _trend(None, 10, 10) == "unclear"
    assert _trend(None, None, 10) == "unclear"


def test_a_points_count_is_rounded_down():
    assert [_public(n, 10) for n in (9, 10, 14, 15, 33)] == [None, 10, 10, 15, 30]


class _Rows:
    """Stands in for the database: some searches, and no businesses."""

    def __init__(self, searches):
        self.searches, self.calls = searches, 0

    def scalars(self, _query):
        self.calls += 1
        rows = self.searches if self.calls == 1 else []
        return type("Result", (), {"all": lambda _self: rows})()


def _search(n, when, visitor=None, region="fergie", query="kite repair"):
    return Activity(id=n, timestamp=when.isoformat(timespec="seconds"), event="search", query=query, results_count=0,
                    visitor_id=visitor, visitor_region=region)


def _steady_weeks(weeks=13, per_week=12):
    """The same twelve people searching every week."""
    first = datetime(2026, 6, 1, 12)
    return [_search(w * 100 + i, first + timedelta(weeks=w, hours=i), f"v_{i}") for w in range(weeks) for i in range(per_week)]


def test_a_few_late_searches_do_not_make_a_steady_need_look_like_it_is_fading():
    searches = _steady_weeks()
    before = find_gaps(_Rows(searches))
    late = max(datetime.fromisoformat(r.timestamp) for r in searches) + timedelta(weeks=3)
    after = find_gaps(_Rows(searches + [_search(9000, late, "v_late", query="something else")]))
    assert before["gaps"][0]["trend"] == after["gaps"][0]["trend"] == "steady"
    assert after["period"] == before["period"] and after["searches_analysed"] == len(searches)


def test_only_searches_inside_the_dates_shown_are_counted():
    searches = _steady_weeks(weeks=20)
    r = find_gaps(_Rows(searches))
    inside = [s for s in searches if s.timestamp[:10] >= r["period"]["from"]]
    assert r["searches_analysed"] == len(inside) == 13 * 12


def test_searches_without_consent_never_count_as_people():
    searches = _steady_weeks()
    first = datetime(2026, 6, 1, 13)
    # Fifty searches nobody agreed to have counted, all from outside town.
    anonymous = [_search(5000 + i, first + timedelta(days=i), None, "toronto") for i in range(50)]
    r = find_gaps(_Rows(searches + anonymous))["gaps"][0]
    assert r["visitors"] == 12 and r["trend_visitors"] == [10] * 10
    assert r["out_of_town_share"] is None
    assert r["searches"] == len(searches) + 50


def test_outside_share_needs_both_groups_to_be_big_enough():
    def share(outside, inside):
        start = datetime(2026, 6, 1, 12)
        people = [_search(i, start + timedelta(minutes=i), f"v_{i}", "toronto" if i < outside else "fergie") for i in range(outside + inside)]
        return find_gaps(_Rows(people))["gaps"][0]["out_of_town_share"]

    assert share(10, 10) == 0.5
    assert share(9, 30) is None  # the outside group is too small
    assert share(30, 9) is None  # taking the share from the total would give away the rest


def test_being_welcome_somewhere_is_not_a_related_service(client):
    gaps = {g["key"]: g for g in client.get("/api/v1/insights/gaps").json()["gaps"]}
    related = {b["name"] for b in gaps["dog groomer"]["closest_businesses"]}
    assert "Bannock Brewing Co." not in related  # dogs welcome on its patio
    assert "Sauder Kennels" in related
