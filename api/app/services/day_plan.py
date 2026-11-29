"""A day in Fergie: suggested stops for one visit, from listed hours and map points.

The rules, which the page also explains:
- A business is suggested only if its listing says it's open for the whole stop. One with no listed
  hours is never assumed open: it's named separately instead.
- Among places that fit a stop equally well, the pick is random. Nothing else ranks them: not payment,
  popularity, reviews or how complete a listing is.
- The same seed gives the same pick, so a plan can be shared and opened again.
"""
import hashlib
import math
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from app.core.config import settings
from app.services.hours import _ranges_for, open_now, visit

# What a visitor can ask for, and which kinds of listing answer it. Kinds left out are errands or
# lessons rather than somewhere to drop in on, such as hardware, groceries or a dance school.
INTERESTS = {
    "eat": "Food and drink",
    "shops": "Shops",
    "arts": "Arts and museums",
    "farms": "Farms and markets",
    "outdoors": "Parks and trails",
}
SHOPS = ("Antiques", "Bookshop", "Florist", "Furniture", "Gifts", "Health food store", "Highland outfitter",
         "Outdoor & rentals", "Quilts & fabric", "Thrift store", "Toys", "Yarn shop")
ARTS = ("Art gallery", "Museum", "Pottery studio")
OUTDOOR_KINDS = ("park", "trail")
MEALS = {
    "coffee": ("Coffee or breakfast", ("Bakery", "Café", "Diner", "Tea room")),
    "lunch": ("Lunch", ("Café", "Diner", "Pizza", "Pub", "Restaurant", "Takeout")),
    "treat": ("A treat", ("Bakery", "Brewery", "Café", "Chocolatier", "Cidery", "Ice cream & candy", "Tea room")),
    "supper": ("Supper", ("Diner", "Pizza", "Pub", "Restaurant", "Takeout")),
}
# When each meal may begin, in minutes after midnight.
MEAL_TIMES = {"coffee": (0, 11 * 60), "lunch": (11 * 60 + 15, 14 * 60), "treat": (14 * 60, 17 * 60),
              "supper": (17 * 60, 20 * 60 + 30)}
MINUTES = {"coffee": 30, "lunch": 60, "treat": 30, "supper": 75, "shops": 30, "arts": 60, "farms": 45, "outdoors": 45}
# Outdoor places have no hours, so they're only suggested in rough daylight.
DAYLIGHT = (8 * 60, 17 * 60)

SQUARE = {"lat": 43.70475, "lon": -80.37835}
# On foot, everything stays this close to Market Square, and each walk is no longer than this, in a straight line.
WALK_AREA = 1200
WALK_LEG = 900
# Streets aren't straight lines, and visitors stroll.
DETOUR, METRES_A_MINUTE = 1.3, 75
DRIVE_METRES_A_MINUTE = 500
MAX_STOPS = 8
# When this many listings post special hours for one date, it's likely a holiday, and the usual weekly
# hours of a listing that posted nothing can't be relied on.
HOLIDAY_LISTINGS = 3
LATEST = 23 * 60


def metres(a: dict, b: dict) -> float:
    mid = math.radians((a["lat"] + b["lat"]) / 2)
    return math.hypot((a["lat"] - b["lat"]) * 111_320, (a["lon"] - b["lon"]) * 111_320 * math.cos(mid))


def _rank(seed: int, ident: str) -> bytes:
    """A random place in line for each candidate, the same every time for one seed. Leaving one out
    doesn't move the others."""
    return hashlib.sha256(f"{seed}:{ident}".encode()).digest()


def _up(minutes: float) -> int:
    return int(math.ceil(minutes / 5) * 5)


def _clock(minutes: int) -> str:
    return f"{minutes // 60 % 24:02d}:{minutes % 60:02d}"


def _travel(here: dict | None, there: dict, by: str) -> dict | None:
    if here is None:
        return None
    far = metres(here, there)
    drive = by == "car" and far > WALK_LEG
    pace = DRIVE_METRES_A_MINUTE if drive else METRES_A_MINUTE
    return {"how": "drive" if drive else "walk", "metres": int(round(far / 10) * 10),
            "minutes": max(5, _up(far * DETOUR / pace + (5 if drive else 0)))}


def open_throughout(b: dict, start: datetime, end: datetime) -> bool:
    if not open_now(b, start):
        return False
    closes = visit(b, start)["closes"]
    return closes is None or datetime.fromisoformat(closes) >= end.replace(tzinfo=None)


def _kinds(want: str) -> tuple[str, str | None, tuple[str, ...]]:
    """The interest a stop belongs to, the business category to look in, and the kinds that count."""
    if want in MEALS:
        return "eat", "food-drink", MEALS[want][1]
    return want, {"shops": "shopping", "arts": "arts-culture", "farms": "farms-markets"}.get(want), \
        {"shops": SHOPS, "arts": ARTS}.get(want, ())


def _matches(b: dict, want: str) -> bool:
    _, category, kinds = _kinds(want)
    return b.get("category") == category and (not kinds or b.get("subcategory") in kinds)


def build(businesses: list[dict], places: list[dict], *, day: str, start: int, hours: int, interests: list[str],
          by: str, seed: int, skip: set[str]) -> dict:
    """`start` is minutes after midnight, town time. Returns the stops, in order, and what was left out."""
    midnight = datetime.fromisoformat(day).replace(tzinfo=ZoneInfo(settings.town_timezone))
    when = lambda m: midnight + timedelta(minutes=m)  # noqa: E731
    end = min(start + hours * 60, LATEST)

    def near_enough(geo: dict | None) -> bool:
        return bool(geo) and (by == "car" or metres(SQUARE, geo) <= WALK_AREA)

    standing = [b for b in businesses if b.get("status") != "closed"]
    special = lambda b: next((x for x in b.get("hours_exceptions") or [] if x.get("date") == day), None)  # noqa: E731
    holiday = sum(1 for b in standing if special(b)) >= HOLIDAY_LISTINGS
    outdoors = [p for p in places if p.get("kind") in OUTDOOR_KINDS]
    used: set[str] = set()
    kinds_used: set[str] = set()
    meals_had: set[str] = set()
    stops: list[dict] = []
    # Which interest goes first is random too, so no kind of place always gets the best hours.
    turns = sorted((i for i in interests if i != "eat"), key=lambda i: _rank(seed, i))
    turn, now, here = 0, start, None

    while now < end - 20 and len(stops) < MAX_STOPS:
        wants = []
        if "eat" in interests:
            wants = [m for m, (first, last) in MEAL_TIMES.items() if first <= now <= last and m not in meals_had]
        wants += turns[turn:] + turns[:turn]
        picked = None
        for want in wants:
            length = MINUTES[want]
            fits = []
            pool = outdoors if want == "outdoors" else [b for b in standing if _matches(b, want)]
            for c in pool:
                geo = c.get("geo")
                if c["id"] in used or c["id"] in skip or not near_enough(geo):
                    continue
                way = _travel(here, geo, by)
                if by == "walk" and way and way["metres"] > WALK_LEG:
                    continue
                arrive = _up(now + (way["minutes"] if way else 0))
                leave = arrive + length
                if leave > end:
                    continue
                if want == "outdoors":
                    if arrive < DAYLIGHT[0] or leave > DAYLIGHT[1]:
                        continue
                elif not open_throughout(c, when(arrive), when(leave)):
                    continue
                fits.append((c, way, arrive, leave))
            if not fits:
                continue
            # A different kind of place is preferred, so a day isn't three antique shops in a row.
            fresh = [f for f in fits if f[0].get("subcategory") not in kinds_used or want == "outdoors"]
            fits = fresh or fits
            choice = min(fits, key=lambda f: _rank(seed, f[0]["id"]))
            picked = (want, *choice, len(fits))
            break
        if picked is None:
            now += 15
            continue
        want, c, way, arrive, leave, choices = picked
        outside = want == "outdoors"
        address = c.get("address") or {}
        on_day = None if outside else special(c)
        stops.append({
            "type": "place" if outside else "business", "id": c["id"], "name": c["name"],
            "slot": MEALS[want][0] if want in MEALS else INTERESTS[want], "interest": _kinds(want)[0],
            "what": c.get("kind") if outside else c.get("subcategory"),
            "description": c.get("description") if outside else None,
            "arrive": _clock(arrive), "leave": _clock(leave), "travel": way, "choices": choices,
            "hours": None if outside else _ranges_for(c, when(arrive)),
            "special_note": (on_day or {}).get("note"), "hours_note": c.get("hours_note"),
            # A likely holiday, and this listing hasn't said what it does on it.
            "call_first": holiday and not outside and on_day is None,
            "step_free": c.get("accessible") if outside else (c.get("attributes") or {}).get("wheelchair"),
            "street": address.get("street"), "phone": c.get("phone"), "geo": c.get("geo"),
        })
        used.add(c["id"])
        if not outside:
            kinds_used.add(c.get("subcategory"))
        if want in MEALS:
            meals_had.add(want)
        else:
            turn = (turns.index(want) + 1) % len(turns)
        now, here = leave, c.get("geo")

    # Places that might suit, but whose listing gives no hours. Shuffled, like everything of equal standing.
    wanted = [w for i in interests if i != "outdoors" for w in (MEALS if i == "eat" else [i])]
    unlisted = [b for b in standing if not b.get("hours") and near_enough(b.get("geo"))
                and any(_matches(b, w) for w in wanted)]
    unlisted.sort(key=lambda b: _rank(seed, b["id"]))
    return {"stops": stops, "ends": _clock(end), "holiday": holiday,
            "unlisted": [{"id": b["id"], "name": b["name"], "what": b.get("subcategory"), "phone": b.get("phone")}
                         for b in unlisted]}
