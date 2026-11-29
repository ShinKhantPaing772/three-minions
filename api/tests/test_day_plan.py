"""A day in Fergie: only places listed as open, picked at random among equals, with nothing assumed."""
import collections
import json
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from app.services import day_plan
from app.services.hours import now_in_town, open_now

SEED = Path(__file__).resolve().parents[2] / "data" / "seed"
BUSINESSES = json.loads((SEED / "businesses.json").read_text(encoding="utf-8"))
PLACES = json.loads((SEED / "town.json").read_text(encoding="utf-8"))["places"]
BY_ID = {b["id"]: b for b in BUSINESSES}
TOWN = ZoneInfo("America/Toronto")
EVERYTHING = list(day_plan.INTERESTS)
DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]


def build(day="2026-12-05", start=600, hours=8, interests=EVERYTHING, by="walk", seed=1, skip=(), businesses=BUSINESSES, places=PLACES):
    return day_plan.build(businesses, places, day=day, start=start, hours=hours, interests=list(interests), by=by,
                          seed=seed, skip=set(skip))


def mins(text):
    return int(text[:2]) * 60 + int(text[3:])


def shop(ident, name, kind="Gifts", hours=None, **more):
    return {"id": ident, "name": name, "category": "shopping", "subcategory": kind, "status": "open",
            "geo": {"lat": 43.7048, "lon": -80.3784},
            "hours": {d: [["09:00", "21:00"]] for d in DAYS} if hours is None else hours, **more}


def test_every_business_stop_is_open_for_the_whole_stop():
    for seed in range(12):
        for day in ("2026-12-05", "2026-12-07", "2026-12-24", "2027-07-10"):
            for stop in build(day=day, seed=seed, by="car")["stops"]:
                if stop["type"] != "business":
                    continue
                at = datetime.fromisoformat(f"{day}T00:00").replace(tzinfo=TOWN)
                for m in range(mins(stop["arrive"]), mins(stop["leave"]), 5):
                    assert open_now(BY_ID[stop["id"]], at + timedelta(minutes=m)), (day, stop["name"], m)
                assert BY_ID[stop["id"]]["status"] != "closed"


def test_stops_run_in_order_inside_the_visit_and_never_repeat():
    for seed in range(20):
        result = build(seed=seed, by="car")
        stops = result["stops"]
        assert stops and len(stops) <= day_plan.MAX_STOPS
        assert len({s["id"] for s in stops}) == len(stops)
        clock = 600
        for s in stops:
            travel = s["travel"]["minutes"] if s["travel"] else 0
            assert mins(s["arrive"]) >= clock + travel
            clock = mins(s["leave"])
        assert clock <= mins(result["ends"]) == 600 + 8 * 60


def test_on_foot_stays_near_the_square_with_short_walks():
    for seed in range(20):
        for s in build(seed=seed)["stops"]:
            assert day_plan.metres(day_plan.SQUARE, s["geo"]) <= day_plan.WALK_AREA
            if s["travel"]:
                assert s["travel"]["how"] == "walk" and s["travel"]["metres"] <= day_plan.WALK_LEG


def test_a_seed_gives_the_same_plan_and_seeds_differ():
    assert build(seed=7) == build(seed=7)
    assert len({tuple(s["id"] for s in build(seed=n)["stops"]) for n in range(10)}) > 5


def test_only_the_interests_asked_for():
    for seed in range(10):
        assert {s["interest"] for s in build(interests=["eat", "shops"], seed=seed)["stops"]} <= {"eat", "shops"}


def test_places_that_fit_equally_get_an_even_chance_whatever_their_names_or_listing():
    # Names at both ends of the alphabet, one with a full listing and offers, one bare.
    twins = [shop("a", "Aardvark Gifts", description="x" * 500, deals=[{"title": "Sale"}], tags=["best"]),
             shop("m", "Middle Gifts"), shop("z", "Zed Gifts")]
    first = collections.Counter(build(interests=["shops"], seed=n, businesses=twins, places=[])["stops"][0]["id"] for n in range(900))
    assert set(first) == {"a", "m", "z"}
    assert all(240 <= n <= 360 for n in first.values()), first


def test_no_listed_hours_is_never_assumed_open():
    unknown = shop("q", "Quiet Gifts", hours={})
    unknown["hours"] = None
    result = build(interests=["shops"], businesses=[unknown], places=[])
    assert result["stops"] == []
    assert [u["id"] for u in result["unlisted"]] == ["q"]


def test_closed_for_good_is_left_out_everywhere():
    gone = shop("g", "Gone Gifts", status="closed")
    result = build(interests=["shops"], businesses=[gone], places=[])
    assert result["stops"] == [] and result["unlisted"] == []


def test_errands_and_lessons_are_not_suggested():
    errands = [shop("h", "A Hardware", kind="Hardware"), shop("f", "A Farm Supply", kind="Farm supply")]
    assert build(interests=["shops"], businesses=errands, places=[])["stops"] == []


def test_outdoor_places_only_in_daylight():
    for seed in range(10):
        for s in build(interests=["outdoors"], start=15 * 60, hours=8, seed=seed)["stops"]:
            assert mins(s["leave"]) <= day_plan.DAYLIGHT[1]


def test_a_likely_holiday_says_to_call_first_unless_the_listing_posted_hours():
    posted = {"date": "2026-12-25", "closed": False, "hours": [["10:00", "20:00"]], "note": "Holiday hours"}
    shops = [shop(i, f"Shop {i}", kind=k, hours_exceptions=[posted]) for i, k in (("a", "Gifts"), ("b", "Toys"), ("c", "Antiques"))]
    shops.append(shop("d", "Silent Gifts", kind="Bookshop"))
    result = build(day="2026-12-25", interests=["shops"], businesses=shops, places=[])
    assert result["holiday"]
    assert {s["id"]: s["call_first"] for s in result["stops"]} == {"a": False, "b": False, "c": False, "d": True}
    ordinary = build(day="2026-12-08", interests=["shops"], businesses=shops, places=[])
    assert not ordinary["holiday"] and not any(s["call_first"] for s in ordinary["stops"])


def test_swapping_a_stop_leaves_it_out():
    before = build(seed=3)["stops"]
    after = build(seed=3, skip=[before[0]["id"]])["stops"]
    assert before[0]["id"] not in {s["id"] for s in after}


# ---- The public endpoint -------------------------------------------------

def soon(days=7):
    return (now_in_town().date() + timedelta(days=days)).isoformat()


def test_anyone_can_plan_a_day_and_nothing_private_comes_back(client):
    r = client.get(f"/api/v1/day-plan?date={soon()}&seed=5")
    assert r.status_code == 200
    body = r.json()
    assert {"date", "start", "ends", "stops", "unlisted", "events", "notices", "interests", "holiday"} <= set(body)
    for word in ("user_id", "visitor_id", "session_id", "email", "claim", "history"):
        assert f'"{word}"' not in r.text


def test_bad_choices_are_turned_down(client):
    yesterday = (now_in_town().date() - timedelta(days=1)).isoformat()
    for query in (f"date={yesterday}", f"date={soon(200)}", f"date={soon()}&interest=casino",
                  f"date={soon()}&start=25:00", f"date={soon()}&hours=40", f"date={soon()}&by=plane"):
        assert client.get(f"/api/v1/day-plan?{query}").status_code == 422, query


def test_todays_plan_cannot_start_in_the_past(client):
    body = client.get(f"/api/v1/day-plan?date={now_in_town().date().isoformat()}&start=00:00").json()
    now = now_in_town()
    assert body["start_moved"] or (now.hour, now.minute) == (0, 0)
    assert mins(body["start"]) >= min(now.hour * 60 + now.minute - 5, day_plan.LATEST)


def test_hidden_and_waiting_events_stay_off_the_plan(client):
    public = {e["id"] for e in client.get("/api/v1/events?include_past=true").json()}
    for n in range(1, 40):
        for e in client.get(f"/api/v1/day-plan?date={soon(n)}").json()["events"]:
            assert e["id"] in public
