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
