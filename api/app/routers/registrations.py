"""Event registration: signing up, tickets, and checking people in at the door.

The rules are in app/services/registrations.py. Every permission is checked here, on the server.
"""
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.core.security import optional_user, require_signed_in
from app.db import get_db
from app.models import Record, User
from app.services import events as ev
from app.services import registrations as reg
from app.services import wallet
from app.services.ratelimit import limit

router = APIRouter(tags=["registrations"])


# ---- Registering ------------------------------------------------------------

@router.get("/events/{event_id}/registration")
def registration_status(event_id: str, db: Session = Depends(get_db)):
    """Whether this event takes registrations now, and how many spots are left. Totals only."""
    status = reg.public_status(db, reg.public_event(db, event_id).data)
    if status is None:
        raise HTTPException(404, "This event doesn't take registrations on Fergie")
    return status


class RegisterIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=60, description="The name on the ticket. The organizer sees it when they scan the ticket.")
    party: int = Field(1, ge=1, le=ev.MAX_PARTY, description="How many people, the person registering included")


@router.post("/events/{event_id}/registrations", status_code=201)
def register(event_id: str, body: RegisterIn, request: Request,
             user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    """Anyone can register, with or without an account. The answer carries the private ticket link,
    which is the only way back to the ticket for someone who isn't signed in."""
    e = reg.public_event(db, event_id, lock=True).data
    if reason := reg.closed_reason(e):
        raise HTTPException(409, reason)
    most = reg.party_max(e)
    if body.party > most:
        raise HTTPException(422, f"One registration can be for up to {most} {'person' if most == 1 else 'people'}")
    if user is not None and reg.held_by(db, event_id, user):
        raise HTTPException(409, "You're already registered for this event. Your ticket is in My tickets.")
    limit(request, "register", 10, 3600)
    left = reg.spots_left(db, e)
    if left is not None and body.party > left:
        raise HTTPException(409, "This event is full" if left == 0 else f"Only {left} {'spot is' if left == 1 else 'spots are'} left")
    record = reg.register(db, e, body.name, body.party, user)
    db.commit()
    return reg.ticket_out(db, record, with_token=True)


# ---- Your tickets -----------------------------------------------------------

@router.get("/my-tickets")
def my_tickets(user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    """Tickets made while signed in to this account. Tickets made without an account are found
    only through their own links."""
    return reg.mine(db, user)


@router.get("/tickets/{token}")
def ticket(token: str, db: Session = Depends(get_db)):
    return reg.ticket_out(db, reg.by_token(db, token))


@router.post("/tickets/{token}/cancel")
def cancel_ticket(token: str, request: Request, db: Session = Depends(get_db)):
    record = reg.by_token(db, token)
    limit(request, "ticket-cancel", 30, 3600)
    reg.cancel(record)
    db.commit()
    return reg.ticket_out(db, record)


@router.get("/tickets/{token}/google-wallet")
def google_wallet(token: str, db: Session = Depends(get_db)):
    """Sends the browser to Google with a signed pass for this ticket. Nothing goes to Google until then."""
    record = reg.by_token(db, token)
    if not wallet.ready():
        raise HTTPException(404, "Google Wallet isn't set up on this site")
    event = db.get(Record, ("events", record.data["event_id"]))
    if record.data["status"] != "active":
        raise HTTPException(409, "This ticket is cancelled")
    if event is None or (closed := reg.door_closed(event.data)):
        raise HTTPException(409, closed if event else "This event isn't listed any more")
    return RedirectResponse(reg.google_wallet_link(db, record, event.data), status_code=302)


# ---- At the door ------------------------------------------------------------

def _door_event(db: Session, user: User, event_id: str) -> Record:
    record = ev.get_event(db, event_id)
    if record.data.get("moderation_status") != "approved" or not ev.can_manage(db, user, record.data.get("organizer")):
        raise HTTPException(403, "Only this event's organizer or an admin can check people in")
    return record


@router.get("/events/{event_id}/door")
def door(event_id: str, user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    """The check-in page: totals, never a list of who registered."""
    e = _door_event(db, user, event_id).data
    return {"event": reg.event_summary(db, e), "registration": bool(e.get("registration")),
            "closed": reg.door_closed(e), "counts": reg.counts(db, e)}


class ScanIn(BaseModel):
    text: str = Field(min_length=1, max_length=500, description="What the scanner read, or the code someone typed")


@router.post("/events/{event_id}/check-in")
def check_in(event_id: str, body: ScanIn, request: Request,
             user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    record = _door_event(db, user, event_id)
    limit(request, "check-in", 600, 3600)
    if closed := reg.door_closed(record.data):
        raise HTTPException(409, closed)
    result = reg.check_in(db, reg.find(db, body.text), record.data)
    db.commit()
    return result | {"counts": reg.counts(db, record.data)}


class UndoIn(BaseModel):
    code: str = Field(min_length=8, max_length=20)


@router.post("/events/{event_id}/check-in/undo")
def undo_check_in(event_id: str, body: UndoIn, user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    """For a ticket checked in by mistake."""
    record = _door_event(db, user, event_id)
    ticket = reg.find(db, body.code)
    if ticket is None or ticket.data["event_id"] != event_id:
        raise HTTPException(404, "No ticket for this event with that code")
    reg.undo_check_in(ticket)
    db.commit()
    return {"result": "undone", **reg.door_view(ticket), "counts": reg.counts(db, record.data)}


@router.get("/door-codes/{code}")
def door_code(code: str, request: Request, user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    """A ticket scanned with a phone's own camera opens /c/<code>. Whoever runs that event sees the
    ticket and can check it in; anyone else gets the same answer as for a code that doesn't exist."""
    limit(request, "door-code", 300, 3600)
    ticket = reg.find(db, code)
    event = db.get(Record, ("events", ticket.data["event_id"])) if ticket else None
    if event is None or not ev.can_manage(db, user, event.data.get("organizer")):
        raise HTTPException(404, "No ticket with that code for an event you run")
    return {"event": {"id": event.id, "title": event.data.get("title")}, "closed": reg.door_closed(event.data),
            **reg.door_view(ticket)}
