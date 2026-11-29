import random
import re

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.security import is_admin, is_verified_owner, optional_user
from app.db import get_db
from app.models import Business, Record, User
from app.services import amenities as amenity_rules
from app.services.business_posts import live_deals, owner_posts
from app.services.facts import without_accounts
from app.services.hours import now_in_town, open_now, today_hours, visit

router = APIRouter(tags=["directory"])

# Fields a visitor never sees. Claim ownership is shown as a status, not a person.
PRIVATE_FIELDS = {"claim"}

# Small synonym list so everyday words find businesses. Extend as the search logs show gaps.
SYNONYMS = {
    "coffee": ["cafe", "espresso"], "cafe": ["coffee"], "food": ["restaurant", "food-drink"],
    "plumber": ["plumbing"], "doctor": ["clinic", "health"], "vet": ["veterinary", "animal"],
    "haircut": ["salon", "barber"], "bread": ["bakery", "bakehouse"], "beer": ["pub", "brewery"],
}


def public_business(b: Business, viewer: User | None = None, db: Session | None = None) -> dict:
    data = without_accounts({k: v for k, v in b.data.items() if k not in PRIVATE_FIELDS})
    data["claim_status"] = b.claim_status
    data["open_now"] = open_now(b.data)
    data["today"] = today_hours(b.data)
    data["live_deals"] = live_deals(b.data)
    if db is not None:
        data["viewer_is_owner"] = is_verified_owner(db, viewer, b.id)
    return data


# Everyday words for what a listing calls something else. Each was checked against the listings. They
# name kinds of service, never a business, and match whole words, so "taxes" finds the accountant and
# not the taxi.
SAME_AS = {
    "mechanic": ("auto repair", "small engine"), "hairdresser": ("hair salon",), "counsellor": ("counselling",),
    "therapist": ("counselling", "therapy"), "drugstore": ("pharmacy",), "bookstore": ("bookshop",),
    "taxes": ("tax",), "motel": ("hotel",),
}
# Whole searches whose words don't appear together in any listing, and what to look for instead.
PHRASES = {
    "car repair": "auto repair", "car mechanic": "auto repair", "furnace repair": "furnace", "family lawyer": "lawyer",
    "dance classes": "dance", "feed store": "feed", "place to stay": "lodging",
}
# Words that say nothing about what's wanted. Left out unless they're all that was typed.
FILLER = {"and", "hours", "near", "me"}


# The order of the groups when the directory is grouped by hours. A business that lists no hours may well
# be open, so it comes before the ones we know are closed.
HOURS_GROUPS = ("open", "unlisted", "closed", "gone")


def hours_group(b: dict, at=None) -> str:
    if b.get("status") == "closed":
        return "gone"  # permanently
    is_open = open_now(b, at)
    return "unlisted" if is_open is None else "open" if is_open else "closed"


def _tokens(text: str) -> list[str]:
    words = [t for t in re.split(r"[^a-z0-9]+", text.lower()) if t]
    words = PHRASES.get(" ".join(words), " ".join(words)).split()
    terms = [t for t in words if len(t) > 1]
    return [t for t in terms if t not in FILLER] or terms


def _has(term: str, text: str) -> bool:
    """The word as typed may be part of a longer one, so half-typed words still suggest. A word we
    swapped in for it has to match whole, with or without a plural ending."""
    if term in text or any(a in text for a in SYNONYMS.get(term, [])):
        return True
    return any(re.search(rf"\b{re.escape(a)}(s|es)?\b", text) for a in SAME_AS.get(term, ()))


def _score(b: dict, terms: list[str]) -> int:
    name = b["name"].lower()
    hay = " ".join(str(x) for x in [b.get("description"), b.get("subcategory"), b.get("category"),
                                    " ".join(b.get("tags") or []), " ".join(b.get("cuisine") or [])]).lower()
    score = 0
    for t in terms:
        if _has(t, name):
            score += 5
        elif _has(t, hay):
            score += 2
        else:
            return 0  # every term must match something
    return score


@router.get("/businesses")
def search_businesses(
    request: Request,
    q: str | None = Query(None, max_length=100),
    category: str | None = Query(None, max_length=64),
    open: bool = False,
    limit: int = Query(30, ge=1, le=100),
    offset: int = Query(0, ge=0),
    order: str = Query("name", pattern="^(name|shuffle)$"),
    seed: int = Query(0, ge=0, le=2**31),
    by_hours: bool = False,
    amenity: list[str] = Query([], max_length=10, description="Options the place must offer, e.g. step_free"),
    viewer: User | None = Depends(optional_user),
    db: Session = Depends(get_db),
):
    """`order=shuffle` gives every business the same chance of being near the top. The same seed gives the
    same order, so the pages of one browse never repeat or skip a business. A search still puts its best
    matches first; only equally good matches are shuffled.

    `by_hours=true` puts businesses that are open now first, then ones with no listed hours, then closed
    ones. Each group keeps the order it had. In a search this only arranges equally good matches.

    `amenity` keeps only places whose facts say they offer every option asked for. A place whose
    listing doesn't say is left out, not counted as "no". `amenity_counts` says, for each option, how
    many of these results also offer it: what adding that option would find."""
    unknown = [a for a in amenity if a not in amenity_rules.FILTERS]
    if unknown:
        raise HTTPException(422, f"Unknown option: {', '.join(unknown)}")
    rows = db.scalars(select(Business).order_by(Business.name)).all()
    if order == "shuffle":
        random.Random(seed).shuffle(rows)
    if category:
        rows = [b for b in rows if b.category == category]
    if open:
        rows = [b for b in rows if open_now(b.data)]
    if amenity:
        rows = [b for b in rows if all(amenity_rules.offers(b.data, a) for a in amenity)]
    amenity_counts = {k: 0 for k in amenity_rules.FILTERS}
    for b in rows:
        for k in amenity_rules.offered(b.data):
            amenity_counts[k] += 1
    groups = None
    if by_hours:
        at = now_in_town()  # one moment for everyone, so the order and the counts agree
        group = {b.id: hours_group(b.data, at) for b in rows}
        rows = sorted(rows, key=lambda b: HOURS_GROUPS.index(group[b.id]))  # sorted() keeps the order within a group
    if q and q.strip():
        terms = _tokens(q)
        scored = [(s, b) for b in rows if (s := _score(b.data, terms))]
        # sorted() keeps the shuffle, or the hours groups, for ties
        tiebreak = (lambda b: 0) if order == "shuffle" or by_hours else (lambda b: b.name)
        rows = [b for _, b in sorted(scored, key=lambda x: (-x[0], tiebreak(x[1])))]
    elif by_hours:
        groups = {g: sum(group[b.id] == g for b in rows) for g in HOURS_GROUPS}
    total = len(rows)
    items = [public_business(b) for b in rows[offset:offset + limit]]
    if by_hours:
        for item, b in zip(items, rows[offset:offset + limit]):
            item["hours_group"] = group[b.id]
    return {"total": total, "items": items, "amenity_counts": amenity_counts, **({"groups": groups} if groups else {})}


@router.get("/businesses/{business_id}")
def get_business(business_id: str, request: Request, viewer: User | None = Depends(optional_user),
                 db: Session = Depends(get_db)):
    b = db.get(Business, business_id)
    if b is None:
        raise HTTPException(404, "No business with that id")
    out = public_business(b, viewer, db)
    out.update(owner_posts(db, b.id, b.data))
    out["visit"] = visit(b.data)
    if is_admin(viewer):
        out["claim"] = b.data.get("claim")
    return out


@router.get("/categories")
def categories(db: Session = Depends(get_db)):
    rows = db.scalars(select(Record).where(Record.collection == "categories")).all()
    # Counted by the database, so a page that shows the categories doesn't load every listing to do it.
    counts = dict(db.execute(select(Business.category, func.count()).group_by(Business.category)).tuples().all())
    return [{**r.data, "count": counts.get(r.data["id"], 0)} for r in rows]


@router.get("/town")
def town(db: Session = Depends(get_db)):
    r = db.get(Record, ("town", "town"))
    if r is None:
        raise HTTPException(503, "Seed not loaded")
    return r.data
