"""Open-now from a business's weekly hours, dated exceptions and seasonal window."""
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from app.core.config import settings

DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]


def now_in_town() -> datetime:
    return datetime.now(ZoneInfo(settings.town_timezone))


def _minutes(hhmm: str) -> int:
    h, m = hhmm.split(":")
    return int(h) * 60 + int(m)


def _in_season(b: dict, day: datetime) -> bool:
    season = b.get("seasonal")
    if not season:
        return True
    md = day.strftime("%m-%d")
    start, end = season["open_from"], season["open_to"]
    return start <= md <= end if start <= end else (md >= start or md <= end)


def _ranges_for(b: dict, day: datetime) -> list[list[str]] | None:
    """Opening ranges for a calendar day, or None if closed that day."""
    if not _in_season(b, day):
        return None
    for ex in b.get("hours_exceptions") or []:
        if ex.get("date") == day.strftime("%Y-%m-%d"):
            return None if ex.get("closed") else ex.get("hours") or None
    hours = b.get("hours") or {}
    return hours.get(DAYS[day.weekday()]) or None


def open_now(b: dict, at: datetime | None = None) -> bool | None:
    """True / False, or None when the business publishes no hours."""
    if b.get("status") == "closed":
        return False
    if not b.get("hours"):
        return None
    at = at or now_in_town()
    t = at.hour * 60 + at.minute
    for ranges, offset in ((_ranges_for(b, at), 0), (_ranges_for(b, at - timedelta(days=1)), 1440)):
        for start, end in ranges or []:
            s, e = _minutes(start), _minutes(end)
            if e <= s:  # closes after midnight
                e += 1440
            if s <= t + offset < e:
                return True
    return False


def today_hours(b: dict, at: datetime | None = None) -> dict:
    at = at or now_in_town()
    note = next((ex.get("note") for ex in b.get("hours_exceptions") or []
                 if ex.get("date") == at.strftime("%Y-%m-%d")), None)
    return {"day": DAYS[at.weekday()], "ranges": _ranges_for(b, at) or [], "note": note,
            "in_season": _in_season(b, at)}


# How far ahead to look for the next opening: a little over a year, so a seasonal business's next season is found.
LOOK_AHEAD_DAYS = 370
# Open for longer than this without a break, and there's no closing time worth giving.
ROUND_THE_CLOCK = timedelta(days=7)


def visit(b: dict, at: datetime | None = None) -> dict:
    """When an open business closes, or a closed one next opens, as town clock times ("2026-12-01T07:00").
    Holidays, special hours, seasons and hours past midnight count, as they do for open_now. Both are None
    when the listing doesn't say: no hours, permanently closed, no opening found, or open round the clock."""
    out = {"closes": None, "opens": None}
    if b.get("status") == "closed" or not b.get("hours"):
        return out
    at = (at or now_in_town()).replace(tzinfo=None)
    today = datetime(at.year, at.month, at.day)
    spans: list[list[datetime]] = []
    # From yesterday, whose hours may run past midnight into today.
    for n in range(-1, LOOK_AHEAD_DAYS + 1):
        day = today + timedelta(days=n)
        for start, end in sorted(_ranges_for(b, day) or []):
            s, e = _minutes(start), _minutes(end)
            if e <= s:  # closes after midnight
                e += 1440
            opens, closes = day + timedelta(minutes=s), day + timedelta(minutes=e)
            if spans and opens <= spans[-1][1]:  # carries straight on from the one before
                spans[-1][1] = max(spans[-1][1], closes)
            else:
                spans.append([opens, closes])
        # Enough once something starts after now and has had a chance to be joined to what follows.
        if spans and spans[-1][0] > at and day > spans[-1][1]:
            break
    for opens, closes in spans:
        if opens <= at < closes:
            if closes - at <= ROUND_THE_CLOCK:
                out["closes"] = closes.isoformat(timespec="minutes")
            return out
        if opens > at:
            out["opens"] = opens.isoformat(timespec="minutes")
            return out
    return out
