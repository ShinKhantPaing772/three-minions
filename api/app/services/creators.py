"""Local creators and their works, as the public may see them.

Two rules decide what shows. A work appears only when it's confirmed as its creator's own and no
upload of it is waiting for review or was turned down: until then even its title stays private, so
nobody's work is published under their name on someone else's say-so. And a creator whose linked
account is erased or suspended doesn't appear at all.

Only the fields listed here leave the server. Account ids never do.
"""
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Business, Record, ReviewItem, User

CREATOR_FIELDS = ("name", "discipline", "bio", "website")
WORK_FIELDS = ("id", "title", "medium", "series", "year", "dimensions", "edition", "licence", "credit_line")


def _held_works(db: Session) -> set[tuple]:
    """(creator id, work id) of uploads an admin hasn't approved."""
    rows = db.scalars(select(ReviewItem).where(ReviewItem.kind == "creator_work",
                                               ReviewItem.status.in_(("pending", "rejected")))).all()
    return {(r.data.get("creator_id"), r.data.get("work_id")) for r in rows}


def _places(db: Session) -> dict:
    """What a work can depict, by id."""
    town = db.get(Record, ("town", "town"))
    places = {p["id"]: {"kind": "place", "id": p["id"], "name": p.get("name")} for p in (town.data.get("places") or [])} if town else {}
    return places | {b.id: {"kind": "business", "id": b.id, "name": b.name} for b in db.scalars(select(Business))}


def _work(creator_id: str, work: dict, held: set, places: dict) -> dict | None:
    if work.get("ownership") != "confirmed" or (creator_id, work.get("id")) in held:
        return None
    selling = bool(work.get("open_to_selling_prints"))
    return {k: work.get(k) for k in WORK_FIELDS} | {
        "open_to_selling_prints": selling, "price_from": work.get("price_from") if selling else None,
        "depicts": places.get(work.get("depicts_place_id"))}


def public_creators(db: Session) -> list[dict]:
    """Every creator the public may see, in name order, each with the works that may show."""
    records = list(db.scalars(select(Record).where(Record.collection == "creators")))
    linked = {r.data.get("user_id") for r in records} - {None}
    active = {u.id for u in db.scalars(select(User).where(User.id.in_(linked))) if u.account_status == "active"} if linked else set()
    held, places = _held_works(db), _places(db)
    out = []
    for r in records:
        if r.data.get("user_id") and r.data["user_id"] not in active:
            continue
        works = [w for w in (_work(r.id, w, held, places) for w in r.data.get("works") or []) if w]
        out.append({"id": r.id, **{k: r.data.get(k) for k in CREATOR_FIELDS}, "works": works})
    return sorted(out, key=lambda c: (c["name"] or "").casefold())
