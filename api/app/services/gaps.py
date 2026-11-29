"""Empty Storefront: what Fergie looks for and can't find, from the town's own searches.

Group-level only. A gap is shown only when at least MIN_VISITORS different consenting visitors
searched for it; smaller signals are counted but never shown, so no gap points at a person.
Every other count of people follows the same rule: under MIN_VISITORS, it is never sent.
Counts for part of the time are also rounded down, which makes it much harder to subtract
them from each other or from the total to work out a hidden one.
People are counted only if they agreed, and once each, so one person searching fifty times
can't invent demand.
"""
import re
from collections import defaultdict
from datetime import datetime, timedelta
from statistics import median

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Activity, Business

MIN_VISITORS = 10
GENERIC = {"repair", "lessons", "service", "services", "shop", "store", "groomer", "charger"}
ACRONYMS = {"ev": "EV", "atm": "ATM", "bnb": "B&B"}
WEEKS = 13
WINDOW_WEEKS = 4  # each point on the trend line counts the people of this many weeks
STEP = 5  # a point's count of people is rounded down to a multiple of this
QUIET_SHARE = 0.25  # a week with fewer searches than this share of a usual week can't be compared
STOP = {"a", "an", "the", "in", "near", "me", "for", "fergie", "and", "of", "to", "open", "now", "best", "cheap"}
# Words people use for the same need. Grouping only merges queries people actually typed.
CANON = {"bicycle": "bike", "bikes": "bike", "cycling": "bike", "fix": "repair", "repairs": "repair",
         "mechanic": "repair", "swim": "swimming", "swimming": "swimming", "pool": "swimming",
         "lesson": "lessons", "classes": "lessons", "class": "lessons", "grooming": "groomer",
         "groomers": "groomer", "charging": "charger", "chargers": "charger", "station": "charger",
         "electric": "ev", "car": "", "vehicle": ""}


def normalise(query: str) -> str:
    words = []
    for w in re.split(r"[^a-z0-9]+", (query or "").lower()):
        w = CANON.get(w, w)
        if w and w not in STOP:
            words.append(w)
    return " ".join(sorted(set(words)))


def find_gaps(db: Session, min_visitors: int = MIN_VISITORS) -> dict:
    rows = db.scalars(select(Activity).where(Activity.event == "search")).all()
    if not rows:
        return {"gaps": [], "hidden_small_signals": 0, "searches_analysed": 0}
    timed = [(datetime.fromisoformat(r.timestamp), r) for r in rows]
    end = _window_end([t for t, _ in timed])
    start = end - timedelta(weeks=WEEKS)
    # Only searches inside the dates we show are counted, in time order.
    timed = sorted(((t, r) for t, r in timed if start < t <= end), key=lambda x: (x[0], x[1].id))
    # Where each week begins: at midnight, so no day is in two of them.
    cuts = [(start + timedelta(weeks=i)).replace(hour=0, minute=0, second=0, microsecond=0) for i in range(1, WEEKS)]

    groups: dict[str, dict] = defaultdict(lambda: {"queries": defaultdict(int), "searches": 0, "zero": 0,
                                                    "regions": {}, "weeks": [set() for _ in range(WEEKS)]})
    for ts, r in timed:
        key = normalise(r.query or "")
        if not key:
            continue
        g = groups[key]
        g["queries"][(r.query or "").strip().lower()] += 1
        g["searches"] += 1
        if r.results_count == 0:
            g["zero"] += 1
        who = r.visitor_id  # only kept for people who agreed to be counted
        if not who:
            continue
        # the latest region we have for each person
        g["regions"][who] = r.visitor_region or g["regions"].get(who)
        g["weeks"][sum(ts >= cut for cut in cuts)].add(who)

    gaps, hidden = [], 0
    for key, g in groups.items():
        if g["zero"] / g["searches"] < 0.5:
            continue  # the town mostly finds what it's looking for
        people = len(g["regions"])
        if people < min_visitors:
            hidden += 1
            continue
        top_query = max(g["queries"].items(), key=lambda kv: kv[1])[0]
        counts = [_public(len(set().union(*g["weeks"][i:i + WINDOW_WEEKS])), min_visitors)
                  for i in range(WEEKS - WINDOW_WEEKS + 1)]
        outside = sum(1 for region in g["regions"].values() if region and region != "fergie")
        # Both sides must be big enough, or the share would give away the small one.
        share_shown = min(outside, people - outside) >= min_visitors
        gaps.append({
            "key": key,
            "label": _label(top_query),
            "example_queries": sorted(g["queries"], key=lambda q: -g["queries"][q])[:4],
            "visitors": people,
            "searches": g["searches"],
            "zero_result_share": round(g["zero"] / g["searches"], 2),
            "trend_visitors": counts,
            "trend": _trend(counts[0], counts[-1], min_visitors),
            "out_of_town_share": round(outside / people, 2) if share_shown else None,
            "closest_businesses": _closest(db, key),
        })
    gaps.sort(key=lambda x: -x["visitors"])
    oldest, newest = timed[0][0], timed[-1][0]
    firsts = [oldest, *cuts]
    lasts = [*(cut - timedelta(days=1) for cut in cuts), newest]
    windows = [{"from": a.date().isoformat(), "to": b.date().isoformat()}
               for a, b in zip(firsts, lasts[WINDOW_WEEKS - 1:])]
    return {"gaps": gaps, "hidden_small_signals": hidden, "min_visitors": min_visitors, "count_step": STEP,
            "windows": windows, "window_weeks": WINDOW_WEEKS, "weeks": WEEKS, "searches_analysed": len(timed),
            "period": {"from": oldest.date().isoformat(), "to": newest.date().isoformat()}}


def _window_end(times: list[datetime]) -> datetime:
    """Where the last week with enough searches to compare ends.

    A handful of searches long after the rest would otherwise stretch the dates over a nearly
    empty week, and every need would look like it was fading.
    """
    latest = max(times)
    per_week: dict[int, int] = defaultdict(int)  # weeks back from the latest search
    for t in times:
        per_week[(latest - t) // timedelta(weeks=1)] += 1
    enough = median(per_week.values()) * QUIET_SHARE
    back = min(week for week, count in per_week.items() if count >= enough)
    return latest - timedelta(weeks=back)


def _public(count: int, minimum: int) -> int | None:
    """A point's count of people as it is published: rounded down, or nothing if the group is too small."""
    return max(minimum, count - count % STEP) if count >= minimum else None


def _trend(first: int | None, last: int | None, minimum: int) -> str:
    """Decided from the published counts alone, so the label can't give away more than the chart.

    It compares the line's first and last points. A published count stands for itself up to the next
    step, and a hidden one for anything under the minimum. "More" or "fewer" is said only when it's
    true wherever in those ranges they fall.
    """
    if first is None and last is None:
        return "unclear"
    (first_low, first_high), (last_low, last_high) = (
        (0, minimum - 1) if n is None else (n, n + STEP - 1) for n in (first, last))
    if last_high < first_low * 0.75:
        return "falling"
    if last_low > first_high * 1.25:
        return "rising"
    return "unclear" if first is None or last is None else "steady"


def _closest(db: Session, key: str) -> list[dict]:
    """Businesses that touch part of the need, e.g. a hardware store for 'bike repair'."""
    words = [w for w in key.split() if len(w) > 2 and w not in GENERIC]
    out = []
    for b in db.scalars(select(Business).where(Business.status == "open")).all():
        hay = _what_it_does(b)
        hits = sum(1 for w in words if re.search(rf"\b{re.escape(w)}s?\b", hay))
        if hits:
            out.append((hits, b.name, b.id))
    return [{"id": i, "name": n} for _, n, i in sorted(out, reverse=True)[:3]]


def _what_it_does(b: Business) -> str:
    """A listing's words about the business itself. Who is welcome there isn't something it offers:
    a brewery with dogs welcome on the patio is no help to someone looking for a dog groomer."""
    description = [s for s in re.split(r"(?<=[.!?])\s+", b.data.get("description") or "") if "welcome" not in s.lower()]
    tags = [t for t in b.data.get("tags") or [] if "friendly" not in t.lower()]
    return " ".join([b.name, str(b.data.get("subcategory") or ""), *description, *tags]).lower()


def _label(q: str) -> str:
    words = [ACRONYMS.get(w, w) for w in q.split()]
    return " ".join(words)[:1].upper() + " ".join(words)[1:]
