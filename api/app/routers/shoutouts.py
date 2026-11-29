"""Shoutouts: a resident's few words recommending a local business, shown on its page.

Not star ratings. Nothing is scored, averaged or ranked, and shoutouts never change the directory's order.
Every shoutout waits for an admin before it shows. One per person per business, and never for a business
you're part of (both are the seed's own rules).
"""
import secrets

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import require_signed_in
from app.db import get_db
from app.models import Business, BusinessRole, Record, User
from app.services.hours import now_in_town
from app.services.ratelimit import limit
from app.services.wordfilter import check_clean
from app.routers.reactions import counts_for as reaction_counts

router = APIRouter(tags=["shoutouts"])

COLLECTION = "shoutouts"
MAX_LEN = 280


def all_shoutouts(db: Session) -> list[Record]:
    return list(db.scalars(select(Record).where(Record.collection == COLLECTION)))


def _business(db: Session, business_id: str) -> Business:
    b = db.get(Business, business_id)
    if b is None:
        raise HTTPException(404, "No business with that id")
    return b


@router.get("/businesses/{business_id}/shoutouts")
def list_shoutouts(business_id: str, db: Session = Depends(get_db)):
    """Approved shoutouts, newest first, with the writer's display name only (as on the board)."""
    _business(db, business_id)
    rows = sorted((r for r in all_shoutouts(db) if r.data.get("business_id") == business_id and r.data.get("status") == "approved"),
                  key=lambda r: (r.data.get("created") or "", r.id), reverse=True)
    names = {u.id: u.display_name for u in db.scalars(select(User).where(
        User.id.in_({r.data.get("author_user_id") for r in rows if r.data.get("author_user_id")}))).all()}
    totals = reaction_counts(db, "shoutout", [r.id for r in rows])
    return {"items": [{"id": r.id, "text": r.data.get("text"), "created": r.data.get("created"),
                       "author": names.get(r.data.get("author_user_id"), "A neighbour"), "reactions": totals[r.id]} for r in rows],
            "count": len(rows)}


@router.get("/businesses/{business_id}/shoutouts/mine")
def my_shoutout(business_id: str, user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    """The signed-in person's own shoutout for this business, if any, and whether they may write one."""
    _business(db, business_id)
    mine = next((r for r in all_shoutouts(db) if r.data.get("business_id") == business_id
                 and r.data.get("author_user_id") == user.id), None)
    part_of = db.scalar(select(BusinessRole).where(BusinessRole.user_id == user.id, BusinessRole.business_id == business_id)) is not None
    return {"shoutout": {"id": mine.id, "text": mine.data.get("text"), "status": mine.data.get("status"),
                         "reason": mine.data.get("decision_reason") if mine.data.get("status") == "rejected" else None}
            if mine else None,
            "can_write": mine is None and not part_of,
            "why_not": "You can't write a shoutout for a business you're part of." if part_of else None}


class ShoutoutIn(BaseModel):
    text: str = Field(min_length=3, max_length=MAX_LEN)


@router.post("/businesses/{business_id}/shoutouts", status_code=202)
def send_shoutout(business_id: str, body: ShoutoutIn, request: Request,
                  user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    b = _business(db, business_id)
    text = " ".join(body.text.split())
    if len(text) < 3:
        raise HTTPException(422, "Write a few words")
    check_clean(text, "shoutout")
    if db.scalar(select(BusinessRole).where(BusinessRole.user_id == user.id, BusinessRole.business_id == business_id)):
        raise HTTPException(403, "You can't write a shoutout for a business you're part of")
    if any(r.data.get("business_id") == business_id and r.data.get("author_user_id") == user.id for r in all_shoutouts(db)):
        raise HTTPException(409, f"You've already written a shoutout for {b.name}")
    limit(request, "shoutout", 10, 3600)
    sid = f"so_{secrets.token_hex(4)}"
    db.add(Record(collection=COLLECTION, id=sid, data={
        "id": sid, "author_user_id": user.id, "business_id": business_id, "status": "pending",
        "text": text, "created": now_in_town().strftime("%Y-%m-%dT%H:%M")}))
    db.commit()
    return {"status": "pending", "id": sid,
            "message": "Thanks. An admin will check it, then it shows on the business's page."}
