"""Local creators and their work: public pages that send people on to the creator's own site.

Only works whose ownership is confirmed are shown. One still being checked (an admin decides "creator work"
requests in the queue) stays off the page, so nobody's work is shown under someone else's name. Accounts are
never named: a creator's linked user is kept in the database only. Follower totals are shown only from 5 up.
"""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Record

router = APIRouter(tags=["creators"])

MIN_FOLLOWERS = 5
WORK_FIELDS = ("id", "title", "medium", "series", "year", "dimensions", "edition", "licence",
               "open_to_selling_prints", "price_from", "credit_line")


def _places(db: Session) -> dict[str, str]:
    town = db.get(Record, ("town", "town"))
    return {p["id"]: p.get("name") for p in ((town.data.get("places") or []) if town else [])}


def _followers(db: Session) -> dict[str, int]:
    counts: dict[str, int] = {}
    for r in db.scalars(select(Record).where(Record.collection == "follows")):
        if r.data.get("target_kind") == "creator":
            counts[r.data.get("target_id")] = counts.get(r.data.get("target_id"), 0) + 1
    return counts


def _summary(c: dict, followers: dict[str, int]) -> dict:
    works = [w for w in c.get("works") or [] if w.get("ownership") == "confirmed"]
    n = followers.get(c["id"], 0)
    return {"id": c["id"], "name": c.get("name"), "discipline": c.get("discipline"), "bio": c.get("bio"),
            "website": c.get("website"), "work_count": len(works),
            "sells_prints": any(w.get("open_to_selling_prints") for w in works),
            # Small totals are hidden, as on owner insights.
            "followers": n if n >= MIN_FOLLOWERS else None}


@router.get("/creators")
def creators(db: Session = Depends(get_db)):
    followers = _followers(db)
    rows = [r.data for r in db.scalars(select(Record).where(Record.collection == "creators"))]
    return sorted((_summary(c, followers) for c in rows), key=lambda c: (c["name"] or "").casefold())


@router.get("/creators/{creator_id}")
def creator(creator_id: str, db: Session = Depends(get_db)):
    r = db.get(Record, ("creators", creator_id))
    if r is None:
        raise HTTPException(404, "No creator with that id")
    places = _places(db)
    works = []
    for w in r.data.get("works") or []:
        if w.get("ownership") != "confirmed":
            continue
        place = w.get("depicts_place_id")
        works.append({**{k: w.get(k) for k in WORK_FIELDS},
                      "depicts": {"id": place, "name": places.get(place)} if place and places.get(place) else None})
    works.sort(key=lambda w: (-(w["year"] or 0), w["title"] or ""))
    pending = sum(1 for w in r.data.get("works") or [] if w.get("ownership") != "confirmed")
    return {**_summary(r.data, _followers(db)), "works": works, "works_being_checked": pending}
