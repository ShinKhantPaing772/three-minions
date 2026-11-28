from datetime import datetime
from zoneinfo import ZoneInfo

from app.services.recurrence import upcoming_dates

NOW = datetime(2026, 11, 28, 6, 0, tzinfo=ZoneInfo("America/Toronto"))  # a Saturday


def days(event, **kw):
    return [d["starts"][:10] for d in upcoming_dates(event, NOW, **kw)]


def weekly(day, starts="2026-11-21T08:00-05:00", **rule):
    return {"starts": starts, "ends": None, "recurrence": {"freq": "weekly", "by_day": [day], "from": "2026-11-07",
                                                          "until": None, "except": [], **rule}}


def test_a_weekly_event_with_an_old_stored_date_still_happens_today():
    market = weekly("Sa", until="2027-04-24", **{"except": ["2026-12-26"]})
    assert days(market, horizon=35) == ["2026-11-28", "2026-12-05", "2026-12-12", "2026-12-19", "2027-01-02"]


def test_dates_stop_at_until_and_a_finished_series_has_none():
    assert days(weekly("Sa", until="2026-12-05")) == ["2026-11-28", "2026-12-05"]
    assert days(weekly("Sa", until="2026-11-21")) == []


def test_monthly_patterns():
    council = {"starts": "2026-12-08T19:00-05:00", "recurrence": {"freq": "monthly", "by_month_week": "2-Tu", "from": "2026-01-13"}}
    assert days(council, horizon=80) == ["2026-12-08", "2027-01-12", "2027-02-09"]
    tour = {"starts": "2026-09-27T14:00-04:00", "recurrence": {"freq": "monthly", "by_month_week": "last-Su", "from": "2026-05-31"}}
    assert days(tour, horizon=70) == ["2026-11-29", "2026-12-27", "2027-01-31"]


def test_a_date_that_has_finished_today_is_left_out_and_times_survive_the_clock_change():
    early = weekly("Sa", starts="2026-11-21T04:00-05:00")
    assert days(early, horizon=8) == ["2026-12-05"]
    later = upcoming_dates(weekly("Tu", starts="2026-11-24T10:30-05:00"), NOW, horizon=120)
    march = next(d for d in later if d["starts"] >= "2027-03-15")
    assert march["starts"].endswith("T10:30-04:00") and later[0]["starts"].endswith("T10:30-05:00")


def test_an_unknown_pattern_is_not_guessed():
    assert upcoming_dates({"starts": "2026-12-01T10:00-05:00", "recurrence": {"freq": "daily"}}, NOW) == []
    assert upcoming_dates({"starts": "2026-12-01T10:00-05:00", "recurrence": None}, NOW) == []
