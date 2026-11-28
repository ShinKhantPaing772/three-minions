"""Empty Storefront: what Fergie looks for and can't find, from the town's own searches.

Group-level only. A gap is shown only when at least MIN_VISITORS different consenting visitors
searched for it; smaller signals are counted but never shown, so no gap points at a person.
Each visitor counts once per gap, so one person searching fifty times can't invent demand.
"""
import re
from collections import defaultdict
from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Activity, Business

MIN_VISITORS = 10
GENERIC = {"repair", "lessons", "service", "services", "shop", "store", "groomer", "charger"}
ACRONYMS = {"ev": "EV", "atm": "ATM", "bnb": "B&B"}
WEEKS = 13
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
    end = max(datetime.fromisoformat(r.timestamp) for r in rows)
    start = end - timedelta(weeks=WEEKS)

    groups: dict[str, dict] = defaultdict(lambda: {"queries": defaultdict(int), "searches": 0, "zero": 0,
                                                    "visitors": set(), "anon": 0, "out_of_town": 0,
                                                    "weekly": [0] * WEEKS, "counted": set()})
    for r in rows:
        key = normalise(r.query or "")
        if not key:
            continue
        g = groups[key]
        g["queries"][(r.query or "").strip().lower()] += 1
        g["searches"] += 1
        if r.results_count == 0:
            g["zero"] += 1
        who = r.visitor_id
        if who:
            g["visitors"].add(who)
        else:
            g["anon"] += 1
        # each visitor adds at most once per week to the trend and once to out-of-town
        ts = datetime.fromisoformat(r.timestamp)
        week = min(WEEKS - 1, max(0, (ts - start).days // 7))
        mark = (who or f"anon{r.id}", week)
        if mark not in g["counted"]:
            g["counted"].add(mark)
            g["weekly"][week] += 1
            if r.visitor_region and r.visitor_region != "fergie":
                g["out_of_town"] += 1

    gaps, hidden = [], 0
    for key, g in groups.items():
        if g["zero"] / g["searches"] < 0.5:
            continue  # the town mostly finds what it's looking for
        if len(g["visitors"]) < min_visitors:
            hidden += 1
            continue
        top_query = max(g["queries"].items(), key=lambda kv: kv[1])[0]
        weekly = g["weekly"]
        first, last = sum(weekly[:4]), sum(weekly[-4:])
        gaps.append({
            "key": key,
            "label": _label(top_query),
            "example_queries": sorted(g["queries"], key=lambda q: -g["queries"][q])[:4],
            "visitors": len(g["visitors"]),
            "searches": g["searches"],
            "zero_result_share": round(g["zero"] / g["searches"], 2),
            "weekly_visitors": weekly,
            "trend": "rising" if last > first * 1.25 else "falling" if last < first * 0.75 else "steady",
            "out_of_town_share": round(g["out_of_town"] / max(1, sum(weekly)), 2),
            "closest_businesses": _closest(db, key),
        })
    gaps.sort(key=lambda x: -x["visitors"])
    return {"gaps": gaps, "hidden_small_signals": hidden, "min_visitors": min_visitors,
            "searches_analysed": len(rows), "period": {"from": start.date().isoformat(), "to": end.date().isoformat()}}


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
