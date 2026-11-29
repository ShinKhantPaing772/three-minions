"""What an admin needs beside a queue item to decide it: what's there now, what it answers,
and what to check it against. Only the admin queue uses this, which is refused to everyone
else. It names people by display name only, never by email."""
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import BoardPost, Business, BusinessRole, Record, Reply, ReviewItem, User

REPLY_STATE = {"visible": "Still public", "hidden_pending_review": "Hidden until you decide",
               "removed": "Already removed", "deleted": "Deleted by its author"}


def fact(label: str, value, field: str | None = None) -> dict:
    """One line of context. `field` tells the website how to put a structured value in words."""
    return {"label": label, "value": value, "field": field}


# The facts an admin can correct with one value. Hours and other structured facts aren't here:
# typed into a single box they'd be refused. (path, label, kind of input)
FIXABLE = (("phone", "Phone", "text"), ("website", "Website", "url"), ("booking_url", "Booking link", "url"),
           ("address.street", "Street address", "text"), ("name", "Business name", "text"),
           ("hours_note", "Hours note", "text"), ("description", "Description", "long"), ("status", "Open or closed", "status"))


def fixable(business: Business) -> list[dict]:
    return [{"field": path, "label": label, "input": kind,
             "current": business.status if path == "status" else _get(business.data, path)}
            for path, label, kind in FIXABLE]


def _name(db: Session, user_id: str | None) -> str:
    user = db.get(User, user_id) if user_id else None
    return user.display_name if user else "Unknown"


def _get(data: dict, path: str):
    for part in path.split("."):
        data = data.get(part) if isinstance(data, dict) else None
    return data


def _source(business: Business, field: str) -> str | None:
    """Where the current value came from, and when."""
    found = [s for s in business.data.get("sources") or [] if field.split(".")[0] in (s.get("fields") or [])]
    if not found:
        return None
    latest = max(found, key=lambda s: s.get("as_of") or "")
    return f"{latest.get('source')}, {latest.get('as_of')}".replace("_", " ")


def _owns(db: Session, user_id: str | None, business_id: str | None = None) -> list[str]:
    """Businesses this person is a verified owner of."""
    rows = db.scalars(select(BusinessRole).where(BusinessRole.user_id == user_id, BusinessRole.role == "owner")).all()
    found = [db.get(Business, r.business_id) for r in rows if business_id in (None, r.business_id)]
    return [b.name for b in found if b and b.claim_status == "verified"]


def shoutout_context(db: Session, shoutout: dict) -> dict:
    """Whether the writer has a stake in the business, and how many shoutouts it and they already have."""
    business = db.get(Business, shoutout.get("business_id"))
    author = shoutout.get("author_user_id")
    rows = [r.data for r in db.scalars(select(Record).where(Record.collection == "shoutouts")).all()]
    part_of = db.scalar(select(BusinessRole).where(BusinessRole.user_id == author,
                                                   BusinessRole.business_id == shoutout.get("business_id"))) is not None
    return {"facts": [
        fact("For", business.name if business else "A business that's no longer listed"),
        fact("Shoutouts it already shows", sum(1 for r in rows if r.get("business_id") == shoutout.get("business_id") and r.get("status") == "approved")),
        fact("Writer is part of this business", "Yes" if part_of else "No"),
        fact("Other shoutouts by this writer", sum(1 for r in rows if r.get("author_user_id") == author) - 1),
    ]}


def new_business_context(db: Session, item: ReviewItem) -> dict:
    """What the sender already runs, and listings on the same street, to spot a duplicate."""
    p = item.data.get("proposed") or {}
    street = (p.get("street") or "").lower()
    same_street = [b.name for b in db.scalars(select(Business)).all()
                   if street and ((b.data.get("address") or {}).get("street") or "").lower() == street]
    return {"facts": [fact("Already listed at this address", ", ".join(same_street) or "Nothing"),
                      fact("This person already owns", ", ".join(_owns(db, item.submitted_by)) or "No verified business")]}


def _contact(business: Business) -> list[dict]:
    d = business.data
    address = d.get("address") or {}
    return [fact("Listed phone", d.get("phone")),
            fact("Listed website", d.get("website")),
            fact("Listed address", address.get("street"))]


def _linked(db: Session, link) -> str:
    """A post's link in words, such as "Bannock Bakehouse (business)"."""
    if not isinstance(link, dict):
        return str(link)
    kind, ident = link.get("kind"), link.get("id")
    name = None
    if kind == "business":
        found = db.get(Business, ident)
        name = found.name if found else None
    elif kind in ("event", "notice"):
        found = db.get(Record, (f"{kind}s", ident))
        name = found.data.get("title") if found else None
    elif kind == "place":
        town = db.get(Record, ("town", "town"))
        name = next((p["name"] for p in (town.data.get("places", []) if town else []) if p["id"] == ident), None)
    return f"{name or ident} ({kind})"


def post_context(db: Session, post: BoardPost) -> list[dict]:
    d = post.data
    return [fact("Kind of post", (post.kind or "").replace("_", " ")),
            fact("Neighbourhood", (d.get("neighbourhood") or "").replace("-", " ") or None),
            fact("Links to", ", ".join(_linked(db, x) for x in d.get("links") or []) or "Nothing")]


def reply_context(db: Session, item: ReviewItem) -> dict:
    d = item.data
    reply = db.get(Reply, d.get("reply_id"))
    parent_id = reply.data.get("parent_reply_id") if reply else None
    parent = db.get(Reply, parent_id) if parent_id else None
    post_id = d.get("post_id") or (reply.post_id if reply else None)
    on_event = str(post_id).startswith("evt_")
    if on_event:
        record = db.get(Record, ("events", post_id))
        title, about = (record.data.get("title"), record.data.get("description")) if record else (None, None)
    else:
        post = db.get(BoardPost, post_id) if post_id else None
        title, about = (post.data.get("title"), post.data.get("body")) if post else (None, None)
    facts = [fact("Right now", REPLY_STATE.get(reply.status, reply.status) if reply else "No longer there"),
             fact("Written by", _name(db, reply.data.get("author_user_id")) if reply else None),
             fact("On the event" if on_event else "On the post", title),
             fact("What that says", about)]
    if parent:
        # A removed or deleted reply has nothing left to quote.
        facts.append(fact("It answers", parent.data.get("text") if parent.status == "visible" else "A reply that's no longer showing"))
    count = d.get("report_count")
    if count:
        facts.append(fact("Reports", count))
    return {"facts": facts, "link": {"label": "Open the page it's on", "href": f"/{'events' if on_event else 'board'}/{post_id}"}}


def business_context(db: Session, item: ReviewItem, business: Business) -> dict:
    d = item.data
    if item.kind == "claim":
        others = [r for r in db.scalars(select(ReviewItem).where(
            ReviewItem.kind == "claim", ReviewItem.status == "pending", ReviewItem.business_id == business.id)).all() if r.id != item.id]
        return {"facts": [fact("This business now", business.claim_status.replace("_", " ")), *_contact(business),
                          fact("Other claims waiting on it", len(others)),
                          fact("This person already owns", ", ".join(_owns(db, item.submitted_by)) or "No verified business")]}
    if item.kind == "edit":
        proposed = d.get("proposed") or {}
        return {"facts": [fact(f"Current value came from ({k.split('.')[0].replace('_', ' ')})", _source(business, k) or "No source on record") for k in proposed],
                "compare": [{"field": k, "old": _get(business.data, k), "new": v} for k, v in proposed.items()]}
    owner = "Yes" if item.submitted_by and _owns(db, item.submitted_by, business.id) else "No"
    if item.kind == "removal_request":
        return {"facts": [fact("The listing now says", business.status.replace("_", " ")),
                          fact("Ownership", business.claim_status.replace("_", " ")),
                          fact("Sent by its verified owner", owner), *_contact(business)]}
    if item.kind == "correction_flag":
        field = d.get("field")
        current = [fact(f"Current {field.replace('_', ' ')}", _get(business.data, field), field),
                   fact("It came from", _source(business, field))] if field else [
            *_contact(business), fact("Opening hours", business.data.get("hours"), "hours")]
        return {"facts": [*current, fact("Sent by its verified owner", owner)], "fixable": fixable(business)}
    return {"facts": []}


def event_report_context(record: Record | None) -> dict:
    if record is None:
        return {"facts": [fact("The event", "No longer there")]}
    e = record.data
    return {"facts": [fact("Showing now", "No, it's hidden" if e.get("hidden") else "Yes"),
                      fact("Starts", e.get("starts"), "starts"), fact("Ends", e.get("ends"), "ends"),
                      fact("Typed place", e.get("location_text")),
                      fact("Status", (e.get("event_status") or "").replace("_", " ")),
                      fact("Description", e.get("description"))]}


def creator_context(db: Session, item: ReviewItem) -> dict:
    record = db.get(Record, ("creators", item.data.get("creator_id")))
    if record is None:
        return {"facts": []}
    creator = record.data
    work = next((w for w in creator.get("works") or [] if w.get("id") == item.data.get("work_id")), {})
    return {"facts": [fact("Creator", creator.get("name")), fact("Work", work.get("title")),
                      fact("Licence", work.get("licence")), fact("Ownership on record", work.get("ownership")),
                      fact("Sent by the creator", "Yes" if creator.get("user_id") and creator.get("user_id") == item.submitted_by else "No")]}
