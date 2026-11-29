"""A signed-in person asks to add a business they run. An admin checks it first; once approved, the
listing is created with every fact traced to that approval, and the sender becomes its verified owner."""
import re

from sqlalchemy import func, select
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app.models import Business, BusinessRole, FactChange, Record, ReviewItem, User
from app.services.validate import check_fact

# What the request form asks for, in the order it's shown.
FIELDS = ("name", "category", "subcategory", "street", "neighbourhood", "description", "phone", "website")


def categories(db: Session) -> dict[str, str]:
    return {r.data["id"]: r.data.get("name", r.data["id"])
            for r in db.scalars(select(Record).where(Record.collection == "categories")).all()}


def neighbourhoods(db: Session) -> dict[str, str]:
    town = db.get(Record, ("town", "town"))
    return {n["id"]: n.get("name", n["id"]) for n in ((town.data.get("neighbourhoods") or []) if town else [])}


def clean(db: Session, raw: dict) -> dict:
    """The request as it will be saved. Raises ValueError with a message for the sender."""
    out = {k: (raw[k].strip() or None) if isinstance(raw.get(k), str) else None for k in FIELDS}
    if not out["name"] or len(out["name"]) < 2:
        raise ValueError("Give the business's name")
    if out["category"] not in categories(db):
        raise ValueError("Choose a category from the list")
    if not out["street"]:
        raise ValueError("Give the street address")
    if out["neighbourhood"] not in neighbourhoods(db):
        raise ValueError("Choose a neighbourhood from the list")
    for field in ("description", "phone", "website"):
        check_fact(field, out[field])
    for field, limit in (("name", 200), ("subcategory", 64), ("street", 200)):
        if out[field] and len(out[field]) > limit:
            raise ValueError(f"The {field} is too long")
    return out


def already_listed(db: Session, name: str, street: str | None = None) -> Business | None:
    """A listing with the same name, so nobody adds a second copy of a business that's already here."""
    for b in db.scalars(select(Business).where(func.lower(Business.name) == name.lower())).all():
        if street is None or ((b.data.get("address") or {}).get("street") or "").lower() == street.lower():
            return b
    return None


def _new_id(db: Session, name: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:60] or "business"
    candidate, n = base, 2
    while db.get(Business, candidate) is not None:
        candidate, n = f"{base}-{n}", n + 1
    return candidate


def create(db: Session, item: ReviewItem, stamp: str) -> Business:
    """Make the listing from an approved request. Facts the sender didn't give stay unknown."""
    p = item.data.get("proposed") or {}
    if already_listed(db, p["name"], p.get("street")):
        raise ValueError("A business with this name and address is already listed")
    bid = _new_id(db, p["name"])
    source = "added by its owner, approved by an admin"
    data = {
        "id": bid, "name": p["name"], "category": p["category"], "subcategory": p.get("subcategory"),
        "schema_type": "LocalBusiness", "description": p.get("description"), "status": "open",
        "address": {"street": p["street"], "neighbourhood": p["neighbourhood"], "town": "Fergie", "province": "ON"},
        # No coordinates: we don't guess where it is, so it isn't placed on the map.
        "geo": None, "phone": p.get("phone"), "website": p.get("website"), "booking_url": None, "social": {},
        "hours": None, "hours_note": None, "hours_exceptions": [], "seasonal": None, "price_level": None,
        "attributes": {}, "tags": [], "payment": [], "owner_content": None, "deals": [], "history": [],
        "claim": {"status": "verified", "owner_user_id": item.submitted_by},
        "sources": [], "last_updated": stamp, "data_note": None,
    }
    given = [f for f in ("name", "category", "subcategory", "address", "description", "phone", "website") if data.get(f)]
    data["sources"].append({"fields": given, "source": source, "as_of": stamp})
    business = Business(id=bid, name=data["name"], category=data["category"], status="open", claim_status="verified", data=data)
    db.add(business)
    for f in given:
        db.add(FactChange(business_id=bid, field=f, old_value=None, new_value=data[f], changed_by=item.submitted_by, source=source))
    db.add(BusinessRole(user_id=item.submitted_by, business_id=bid, role="owner", since=stamp))
    if (u := db.get(User, item.submitted_by)) and "business_owner" not in (u.roles or []):
        u.roles = [*(u.roles or []), "business_owner"]
        flag_modified(u, "roles")
    return business
