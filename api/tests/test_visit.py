"""When a business closes, or next opens. It must agree with open-now."""
import json
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from app.services.hours import open_now, visit

TOWN = ZoneInfo("America/Toronto")
SEED = json.loads((Path(__file__).resolve().parents[2] / "data" / "seed" / "businesses.json").read_text(encoding="utf-8"))
DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]


def at(text: str) -> datetime:
    return datetime.fromisoformat(text).replace(tzinfo=TOWN)


def shop(days: dict, **more) -> dict:
    return {"status": "open", "hours": {d: days.get(d, []) for d in DAYS}, **more}


def test_closed_saturday_evening_opens_tuesday():
    bakery = shop({"tue": [["07:00", "17:00"]], "sat": [["07:00", "16:00"]]})
    assert visit(bakery, at("2026-11-28T18:00")) == {"closes": None, "opens": "2026-12-01T07:00"}
    assert visit(bakery, at("2026-11-28T09:00")) == {"closes": "2026-11-28T16:00", "opens": None}
    assert visit(bakery, at("2026-11-28T16:00"))["opens"] == "2026-12-01T07:00"  # closing time is closed


def test_a_break_in_the_day_gives_the_afternoon_opening():
    split = shop({"mon": [["09:00", "12:00"], ["13:00", "17:00"]]})
    assert visit(split, at("2026-11-30T12:30"))["opens"] == "2026-11-30T13:00"
    assert visit(split, at("2026-11-30T10:00"))["closes"] == "2026-11-30T12:00"


def test_hours_past_midnight_and_back_to_back_hours_join_up():
    pub = shop({"fri": [["17:00", "02:00"]]})
    assert visit(pub, at("2026-11-27T23:00"))["closes"] == "2026-11-28T02:00"
    assert visit(pub, at("2026-11-28T01:00"))["closes"] == "2026-11-28T02:00"
    late = shop({"mon": [["09:00", "00:00"]], "tue": [["00:00", "03:00"]]})
    assert visit(late, at("2026-11-30T22:00"))["closes"] == "2026-12-01T03:00"


def test_holidays_and_special_hours_count():
    exceptions = [{"date": "2026-12-01", "closed": True}, {"date": "2026-12-02", "closed": False, "hours": [["10:00", "12:00"]]}]
    bakery = shop({"tue": [["07:00", "17:00"]], "wed": [["07:00", "17:00"]]}, hours_exceptions=exceptions)
    assert visit(bakery, at("2026-11-30T20:00"))["opens"] == "2026-12-02T10:00"


def test_a_seasonal_business_reopens_with_its_season():
    stand = shop({d: [["10:00", "16:00"]] for d in DAYS}, seasonal={"open_from": "05-01", "open_to": "10-15"})
    assert visit(stand, at("2026-11-28T12:00"))["opens"] == "2027-05-01T10:00"


def test_nothing_is_guessed():
    unknown = {"closes": None, "opens": None}
    assert visit({"status": "open", "hours": None}) == unknown
    assert visit(shop({d: [["09:00", "17:00"]] for d in DAYS}) | {"status": "closed"}) == unknown
    assert visit(shop({}), at("2026-11-28T12:00")) == unknown  # no day ever opens
    always = shop({d: [["00:00", "00:00"]] for d in DAYS})
    assert visit(always, at("2026-11-28T12:00")) == unknown  # round the clock: no closing time to give


def test_it_agrees_with_open_now_for_every_business_in_the_seed():
    moment = at("2026-11-27T00:15")
    while moment < at("2027-01-04T00:00"):
        for b in SEED:
            v, is_open = visit(b, moment), open_now(b, moment)
            assert not (v["opens"] and is_open), (b["id"], moment)
            assert not (v["closes"] and not is_open), (b["id"], moment)
            if v["opens"]:  # it's open at the time given, and shut the minute before
                opens = datetime.fromisoformat(v["opens"]).replace(tzinfo=TOWN)
                assert open_now(b, opens) and not open_now(b, opens - timedelta(minutes=1)), (b["id"], moment)
        moment += timedelta(hours=7, minutes=13)


def test_the_business_page_carries_the_visit_times(client):
    out = client.get("/api/v1/businesses/bannock-bakehouse").json()
    assert set(out["visit"]) == {"closes", "opens"} and bool(out["visit"]["closes"]) is bool(out["open_now"])
