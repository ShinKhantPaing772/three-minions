"""C3: claim a business, edit it, report a mistake, see a fact's history."""
import secrets

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import is_admin, is_verified_owner, optional_user, require_signed_in
from app.db import get_db
from app.models import Business, FactChange, Record, ReviewItem, User
from app.services.facts import apply_changes, confirm_facts, fact_sources, without_accounts
from app.services import new_business
from app.services.hours import now_in_town
from app.services.ratelimit import limit

router = APIRouter(tags=["claims"])


def _business(db: Session, business_id: str) -> Business:
    b = db.get(Business, business_id)
    if b is None:
        raise HTTPException(404, "No business with that id")
    return b


def _queue(db: Session, kind: str, business_id: str | None, by: str | None, details: str, **extra) -> ReviewItem:
    item = ReviewItem(id=f"rq_{secrets.token_hex(4)}", kind=kind, status="pending", business_id=business_id,
                      submitted_by=by, submitted=now_in_town().strftime("%Y-%m-%dT%H:%M"),
                      data={"details": details, **extra})
    db.add(item)
    db.commit()
    return item


class ClaimIn(BaseModel):
    details: str = Field(min_length=10, max_length=1000, description="How an admin can confirm you own it")


@router.post("/businesses/{business_id}/claim", status_code=202)
def claim(business_id: str, body: ClaimIn, request: Request,
          user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    limit(request, "claim", 5, 3600)
    _business(db, business_id)
    if is_verified_owner(db, user, business_id):
        raise HTTPException(409, "You already own this business")
    dupe = db.scalar(select(ReviewItem).where(ReviewItem.kind == "claim", ReviewItem.status == "pending",
                                              ReviewItem.business_id == business_id,
                                              ReviewItem.submitted_by == user.id))
    if dupe:
        raise HTTPException(409, "Your claim is already waiting for review")
    item = _queue(db, "claim", business_id, user.id, body.details.strip())
    return {"status": "pending", "queue_id": item.id,
            "message": "Thanks. An admin will check your claim before you can edit this page."}


class NewBusinessIn(BaseModel):
    name: str = Field(max_length=200)
    category: str = Field(max_length=64)
    subcategory: str | None = Field(None, max_length=64)
    street: str = Field(max_length=200)
    neighbourhood: str = Field(max_length=64)
    description: str | None = Field(None, max_length=2000)
    phone: str | None = Field(None, max_length=40)
    website: str | None = Field(None, max_length=500)
    details: str = Field(min_length=10, max_length=1000, description="How an admin can confirm you run it")


@router.get("/business-requests/options")
def new_business_options(db: Session = Depends(get_db)):
    """The categories and neighbourhoods a new listing can choose from."""
    return {"categories": [{"id": k, "name": v} for k, v in new_business.categories(db).items()],
            "neighbourhoods": [{"id": k, "name": v} for k, v in new_business.neighbourhoods(db).items()]}


@router.post("/business-requests", status_code=202)
def request_new_business(body: NewBusinessIn, request: Request,
                         user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    """Ask to add a business you run. Nothing is listed until an admin approves it."""
    try:
        proposed = new_business.clean(db, body.model_dump())
    except ValueError as e:
        raise HTTPException(422, str(e))
    # Counted once the form is filled in properly, so fixing a mistake doesn't use up a try.
    limit(request, "new_business", 10, 3600)
    if (b := new_business.already_listed(db, proposed["name"], proposed["street"])):
        raise HTTPException(409, f"{b.name} is already listed. If you run it, open its page and claim it.")
    for it in db.scalars(select(ReviewItem).where(ReviewItem.kind == "new_business", ReviewItem.status == "pending",
                                                  ReviewItem.submitted_by == user.id)).all():
        if (it.data.get("proposed") or {}).get("name", "").lower() == proposed["name"].lower():
            raise HTTPException(409, "You've already asked to add this business. It's waiting for review.")
    item = _queue(db, "new_business", None, user.id, body.details.strip(), proposed=proposed)
    return {"status": "pending", "queue_id": item.id,
            "message": "Thanks. An admin will check it before it's listed. You'll be its owner once it is."}


class EditIn(BaseModel):
    changes: dict = Field(description='{"field" or "field.sub": new value}', max_length=20)
    note: str | None = Field(None, max_length=500)


@router.patch("/businesses/{business_id}")
def edit_business(business_id: str, body: EditIn, request: Request,
                  user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    """A verified owner's edits to their own business go live now. Everyone else's wait for review."""
    limit(request, "edit", 30, 3600)
    b = _business(db, business_id)
    if is_verified_owner(db, user, business_id) or is_admin(user):
        source = "verified owner" if not is_admin(user) else "admin"
        try:
            changed = apply_changes(db, b, body.changes, by=user.id, source=source,
                                    allow_admin_fields=is_admin(user))
        except ValueError as e:
            raise HTTPException(422, str(e))
        db.commit()
        return {"status": "live", "changed": changed}
    item = _queue(db, "edit", business_id, user.id, (body.note or "Suggested edit").strip(), proposed=body.changes)
    return {"status": "pending", "queue_id": item.id, "message": "Thanks. An admin will review your suggestion."}


@router.post("/businesses/{business_id}/confirm")
def confirm(business_id: str, request: Request,
            user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    """A verified owner says their details are still right. Only they can: it's their word on the page."""
    limit(request, "confirm", 20, 3600)
    b = _business(db, business_id)
    if not is_verified_owner(db, user, business_id):
        raise HTTPException(403, "Only this business's verified owner can confirm its details")
    confirmed = confirm_facts(db, b, by=user.id, source="confirmed by verified owner")
    db.commit()
    return {"status": "live", "confirmed": confirmed}


class FlagIn(BaseModel):
    field: str | None = Field(None, max_length=64)
    details: str = Field(min_length=5, max_length=1000)
    removal: bool = False


@router.post("/businesses/{business_id}/flag", status_code=202)
def flag(business_id: str, body: FlagIn, request: Request,
         user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    """Anyone, signed in or not, can report a wrong fact or ask for a listing to come down."""
    limit(request, "flag", 10, 3600)
    _business(db, business_id)
    kind = "removal_request" if body.removal else "correction_flag"
    item = _queue(db, kind, business_id, user.id if user else None, body.details.strip(), field=body.field)
    return {"status": "pending", "queue_id": item.id, "message": "Thanks. An admin will look at this."}


@router.get("/requests/mine")
def my_requests(user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    """What the signed-in person has asked for, and what was decided. Only their own requests.

    Never includes who reviewed it, anyone else's account, or the text of a reported reply.
    An admin's reason is shown only when the request was turned down.
    """
    rows = db.scalars(select(ReviewItem).where(ReviewItem.submitted_by == user.id)
                      .order_by(ReviewItem.submitted.desc())).all()
    out = []
    for it in rows:
        b = db.get(Business, it.business_id) if it.business_id else None
        turned_down = it.status in ("rejected", "kept")  # "kept": the reported reply stays up
        out.append({"id": it.id, "kind": it.kind, "status": it.status, "submitted": it.submitted,
                    "decided": it.data.get("decided"), "details": it.data.get("details"),
                    "business": {"id": b.id, "name": b.name} if b else None,
                    "reason": it.data.get("decision_reason") if turned_down else None})
        if it.kind == "event" and it.data.get("action"):
            out[-1] |= {"action": it.data["action"], "event_id": it.data.get("event_id"), "event_title": it.data.get("event_title"),
                        "suggested": bool(it.data.get("suggested")), "revised": it.data.get("revised"),
                        "editable": it.status == "pending" and it.data["action"] in ("create", "edit")}
        elif it.kind == "new_business":
            out[-1]["proposed_name"] = (it.data.get("proposed") or {}).get("name")
        elif it.kind in ("correction_flag", "removal_request") and it.data.get("event_id"):
            out[-1] |= {"event_id": it.data["event_id"], "event_title": it.data.get("event_title")}
    for r in db.scalars(select(Record).where(Record.collection == "shoutouts")).all():
        d = r.data
        if d.get("author_user_id") != user.id:
            continue
        b = db.get(Business, d.get("business_id"))
        out.append({"id": f"shoutout:{r.id}", "kind": "shoutout", "status": d.get("status"), "submitted": d.get("created"),
                    "decided": d.get("decided"), "details": d.get("text"),
                    "business": {"id": b.id, "name": b.name} if b else None,
                    "reason": d.get("decision_reason") if d.get("status") == "rejected" else None})
    out.sort(key=lambda x: x.get("submitted") or "", reverse=True)
    return out


@router.get("/businesses/{business_id}/facts")
def facts(business_id: str, db: Session = Depends(get_db)):
    """Where each fact came from, and every change to it (who is shown as a role, not a person)."""
    b = _business(db, business_id)
    changes = db.scalars(select(FactChange).where(FactChange.business_id == business_id)
                         .order_by(FactChange.changed_at.desc())).all()
    return {"sources": fact_sources(b.data), "last_updated": b.data.get("last_updated"),
            "history": [{"field": c.field, "old": without_accounts(c.old_value), "new": without_accounts(c.new_value), "source": c.source,
                         "changed_at": c.changed_at.isoformat() if c.changed_at else None} for c in changes]}
