import random
import re

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import is_admin, is_verified_owner, optional_user
from app.db import get_db
from app.models import Business, Record, User
from app.services.business_posts import live_deals, owner_posts
from app.services.facts import without_accounts
from app.services.hours import open_now, today_hours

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


def _tokens(text: str) -> list[str]:
    return [t for t in re.split(r"[^a-z0-9]+", text.lower()) if len(t) > 1]


def _score(b: dict, terms: list[str]) -> int:
    name = b["name"].lower()
    hay = " ".join(str(x) for x in [b.get("description"), b.get("subcategory"), b.get("category"),
                                    " ".join(b.get("tags") or []), " ".join(b.get("cuisine") or [])]).lower()
    score = 0
    for t in terms:
        alts = [t, *SYNONYMS.get(t, [])]
        if any(a in name for a in alts):
            score += 5
        elif any(a in hay for a in alts):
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
    viewer: User | None = Depends(optional_user),
    db: Session = Depends(get_db),
):
    """`order=shuffle` gives every business the same chance of being near the top. The same seed gives the
    same order, so the pages of one browse never repeat or skip a business. A search still puts its best
    matches first; only equally good matches are shuffled."""
    rows = db.scalars(select(Business).order_by(Business.name)).all()
    if order == "shuffle":
        random.Random(seed).shuffle(rows)
    if category:
        rows = [b for b in rows if b.category == category]
    if open:
        rows = [b for b in rows if open_now(b.data)]
    if q and q.strip():
        terms = _tokens(q)
        scored = [(s, b) for b in rows if (s := _score(b.data, terms))]
        tiebreak = (lambda b: 0) if order == "shuffle" else (lambda b: b.name)  # sorted() keeps the shuffle for ties
        rows = [b for _, b in sorted(scored, key=lambda x: (-x[0], tiebreak(x[1])))]
    total = len(rows)
    return {"total": total, "items": [public_business(b) for b in rows[offset:offset + limit]]}


@router.get("/businesses/{business_id}")
def get_business(business_id: str, request: Request, viewer: User | None = Depends(optional_user),
                 db: Session = Depends(get_db)):
    b = db.get(Business, business_id)
    if b is None:
        raise HTTPException(404, "No business with that id")
    out = public_business(b, viewer, db)
    out.update(owner_posts(db, b.id, b.data))
    if is_admin(viewer):
        out["claim"] = b.data.get("claim")
    return out


@router.get("/categories")
def categories(db: Session = Depends(get_db)):
    rows = db.scalars(select(Record).where(Record.collection == "categories")).all()
    counts: dict[str, int] = {}
    for b in db.scalars(select(Business)).all():
        counts[b.category] = counts.get(b.category, 0) + 1
    return [{**r.data, "count": counts.get(r.data["id"], 0)} for r in rows]


@router.get("/town")
def town(db: Session = Depends(get_db)):
    r = db.get(Record, ("town", "town"))
    if r is None:
        raise HTTPException(503, "Seed not loaded")
    return r.data
