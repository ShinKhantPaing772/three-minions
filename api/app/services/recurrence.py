"""Upcoming dates for repeating events.

A repeating event stores one date and a rule. These dates are worked out from that rule, so a
weekly market doesn't drop off the list once its stored date has passed.
"""
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from app.core.config import settings

WEEKDAYS = {"Mo": 0, "Tu": 1, "We": 2, "Th": 3, "Fr": 4, "Sa": 5, "Su": 6}
HORIZON_DAYS = 400


def _matches(rule: dict, day: date) -> bool:
    if rule.get("freq") == "weekly":
        return day.weekday() in {WEEKDAYS.get(d) for d in rule.get("by_day") or []}
    if rule.get("freq") == "monthly":
        which, _, name = (rule.get("by_month_week") or "").partition("-")
        if day.weekday() != WEEKDAYS.get(name):
            return False
        if which == "last":
            return (day + timedelta(days=7)).month != day.month
        return which.isdigit() and (day.day - 1) // 7 + 1 == int(which)
    return False


def falls_on(rule: dict, day: date) -> bool:
    """Whether a repeating event's rule lands on this day (skipped dates and the end date aside)."""
    return _matches(rule, day)


def understood(rule: dict | None) -> bool:
    """False for a pattern we can't work out; such an event keeps its stored date."""
    if not rule:
        return False
    if rule.get("freq") == "weekly":
        days = rule.get("by_day") or []
        return bool(days) and all(d in WEEKDAYS for d in days)
    which, _, name = (rule.get("by_month_week") or "").partition("-")
    return rule.get("freq") == "monthly" and name in WEEKDAYS and which in {"1", "2", "3", "4", "last"}


def dates_between(event: dict, first_day: date, last_day: date) -> list[dict]:
    """[{starts, ends}] for every date of a repeating event from first_day to last_day, past or not.
    Each keeps the event's wall-clock time, so a 10:30 storytime stays 10:30 across a clock change."""
    rule = event.get("recurrence")
    if not understood(rule):
        return []
    zone = ZoneInfo(settings.town_timezone)
    first = datetime.fromisoformat(event["starts"]).astimezone(zone)
    length = datetime.fromisoformat(event["ends"]) - datetime.fromisoformat(event["starts"]) if event.get("ends") else None
    day = max(date.fromisoformat(rule["from"]) if rule.get("from") else first_day, first_day)
    last = min(last_day, date.fromisoformat(rule["until"])) if rule.get("until") else last_day
    skipped = set(rule.get("except") or [])
    out = []
    while day <= last:
        if day.isoformat() not in skipped and _matches(rule, day):
            starts = datetime.combine(day, time(first.hour, first.minute), tzinfo=zone)
            ends = starts + length if length else None
            out.append({"starts": starts.isoformat(timespec="minutes"),
                        "ends": ends.isoformat(timespec="minutes") if ends else None})
        day += timedelta(days=1)
    return out


def upcoming_dates(event: dict, now: datetime, horizon: int = HORIZON_DAYS) -> list[dict]:
    """The dates that haven't finished yet, soonest first, up to `horizon` days ahead."""
    today = now.astimezone(ZoneInfo(settings.town_timezone)).date()
    # Yesterday too, for something that runs past midnight.
    return [d for d in dates_between(event, today - timedelta(days=1), today + timedelta(days=horizon))
            if datetime.fromisoformat(d["ends"] or d["starts"]) >= now]
