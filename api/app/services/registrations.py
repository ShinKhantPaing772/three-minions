"""Event registration: tickets with a door code, and checking people in at the door.

Registrations are Records (collection "registrations"), keyed by their door code, so nothing here
needs a new database table. On the server the seed loader keeps existing data, so a new table
would never be created there.

Rules in one place:
- An event takes registrations only when its organizer turns registration on (an organizer's
  change waits for review, like any edit), and only while it's listed, not cancelled or
  postponed, and not over. Events that repeat, happen only online or send people to their own
  RSVP link can't turn it on (app/services/events.py).
- Anyone can register, signed in or not. A signed-in person holds one ticket per event.
- Capacity counts people, not sign-ups, and is never oversold: the event's row is locked while
  spots are taken.
- The QR code carries only the door code. The private ticket link (the code plus a secret)
  opens and cancels a ticket. Nobody can list other people's tickets.
- Organizers see totals. The only name they see is the one on a ticket they scan.
"""
import re
import secrets
from datetime import datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app.core.config import settings
from app.models import Business, Record, User
from app.services import events as ev
from app.services import wallet
from app.services.hours import now_in_town

COLLECTION = "registrations"
# Crockford's base 32: no I, L, O or U, so a code read aloud or typed from paper comes out right.
CODE_CHARS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
CODE_LENGTH = 8
# The door stays open this long after an event's listed end, or after its start when no end is listed.
AFTER_END = timedelta(hours=2)
AFTER_START = timedelta(hours=12)


def shown(code: str) -> str:
    """7KQ4M2XD, written the way people read it: 7KQ4-M2XD."""
    return f"{code[:4]}-{code[4:]}"


def site_url() -> str:
    first = next((o.strip() for o in settings.cors_origins.split(",") if o.strip()), "")
    return (settings.site_url or first).rstrip("/")


def scan_value(code: str) -> str:
    """What a ticket's QR code says: a link that opens the check-in for whoever runs the event."""
    return f"{site_url()}/c/{code}"


# ---- The event ------------------------------------------------------------

def public_event(db: Session, event_id: str, lock: bool = False) -> Record:
    """A listed event. Locked, the row stays locked until the request commits, so two people can't
    take the last spot at once."""
    q = select(Record).where(Record.collection == "events", Record.id == event_id)
    r = db.scalar(q.with_for_update().execution_options(populate_existing=True) if lock else q)
    if r is None or r.data.get("moderation_status") != "approved" or r.data.get("hidden"):
        raise HTTPException(404, "No event with that id")
    return r


def _end(e: dict) -> datetime:
    return datetime.fromisoformat(e.get("ends") or e["starts"])


def party_max(e: dict) -> int:
    return int(e.get("party_max") or ev.DEFAULT_PARTY)


def closed_reason(e: dict, now: datetime | None = None) -> str | None:
    """Why this event isn't taking registrations, or None when it is (full or not)."""
    if not e.get("registration"):
        return "This event doesn't take registrations on Fergie"
    if e.get("event_status") in ("cancelled", "postponed"):
        return f"This event is {e['event_status']}, so it isn't taking registrations"
    if _end(e) < (now or now_in_town()):
        return "This event has already happened"
    return None


def door_closed(e: dict, now: datetime | None = None) -> str | None:
    """Why nobody can be checked in now, or None when the door is open."""
    if e.get("hidden"):
        return "This event isn't listed any more"
    if e.get("event_status") in ("cancelled", "postponed"):
        return f"This event is {e['event_status']}"
    last = datetime.fromisoformat(e["ends"]) + AFTER_END if e.get("ends") else datetime.fromisoformat(e["starts"]) + AFTER_START
    if (now or now_in_town()) > last:
        return "This event is over"
    return None


def organizer_name(db: Session, organizer: dict | None) -> str | None:
    kind, ident = (organizer or {}).get("kind"), (organizer or {}).get("id")
    if kind == "business":
        b = db.get(Business, ident)
        return b.name if b else None
    if kind == "group":
        g = db.get(Record, ("groups", ident))
        return g.data.get("name") if g else None
    return "Town of Fergie" if kind == "town" else (organizer or {}).get("name")


def place(db: Session, e: dict) -> str | None:
    return e.get("location_text") or ev.venue_name(db, e)


def event_summary(db: Session, e: dict) -> dict:
    """What a ticket says about its event."""
    return {"id": e["id"], "title": e.get("title"), "starts": e.get("starts"), "ends": e.get("ends"),
            "place": place(db, e), "attendance_mode": e.get("attendance_mode"), "event_status": e.get("event_status"),
            "is_free": bool(e.get("is_free")), "tickets": e.get("tickets") or [],
            "organizer": organizer_name(db, e.get("organizer")), "unavailable": (e.get("hidden") or {}).get("state")}


# ---- Tickets ----------------------------------------------------------------

def rows(db: Session) -> list[Record]:
    return list(db.scalars(select(Record).where(Record.collection == COLLECTION)))


def _active(event_id: str, all_rows: list[Record]) -> list[Record]:
    return [r for r in all_rows if r.data.get("event_id") == event_id and r.data.get("status") == "active"]


def people(db: Session, event_id: str) -> int:
    return sum(r.data["party"] for r in _active(event_id, rows(db)))


def spots_left(db: Session, e: dict) -> int | None:
    cap = e.get("capacity")
    return max(cap - people(db, e["id"]), 0) if cap else None


def public_status(db: Session, e: dict) -> dict | None:
    """For the event page: whether people can register, and how many spots are left. Totals only."""
    if not e.get("registration"):
        return None
    taken, cap = people(db, e["id"]), e.get("capacity")
    left = max(cap - taken, 0) if cap else None
    reason = closed_reason(e) or ("This event is full" if left == 0 else None)
    return {"open": reason is None, "closed": reason, "party_max": party_max(e), "capacity": cap or None,
            "spots_left": left, "people": taken}


def held_by(db: Session, event_id: str, user: User) -> Record | None:
    return next((r for r in _active(event_id, rows(db)) if r.data.get("user_id") == user.id), None)


def _new_code(db: Session) -> str:
    while True:
        code = "".join(secrets.choice(CODE_CHARS) for _ in range(CODE_LENGTH))
        if db.get(Record, (COLLECTION, code)) is None:
            return code


def register(db: Session, e: dict, name: str, party: int, user: User | None) -> Record:
    code = _new_code(db)
    record = Record(collection=COLLECTION, id=code, data={
        "event_id": e["id"], "code": code, "secret": secrets.token_urlsafe(18), "user_id": user.id if user else None,
        "name": name, "party": party, "status": "active", "created": ev.now_stamp(), "checked_in": None})
    db.add(record)
    return record


def token(record: Record) -> str:
    """The private ticket link's last part: the door code, then a secret only the ticket holder has."""
    return record.id + record.data["secret"]


def by_token(db: Session, value: str) -> Record:
    code, secret = value[:CODE_LENGTH], value[CODE_LENGTH:]
    record = db.get(Record, (COLLECTION, code)) if len(code) == CODE_LENGTH and secret else None
    if record is None or not secrets.compare_digest(secret.encode(), (record.data.get("secret") or "").encode()):
        raise HTTPException(404, "No ticket with that link")
    return record


def ticket_out(db: Session, record: Record, with_token: bool = False) -> dict:
    """The ticket, for the person holding it. Never who holds it."""
    d = record.data
    e = db.get(Record, ("events", d["event_id"]))
    open_door = e is not None and door_closed(e.data) is None
    out = {"code": record.id, "shown_code": shown(record.id), "scan": scan_value(record.id), "status": d["status"],
           "name": d["name"], "party": d["party"], "created": ev.stored_time(d.get("created")),
           "checked_in": ev.stored_time(d.get("checked_in")),
           "event": event_summary(db, e.data) if e else None,
           "google_wallet": wallet.ready() and d["status"] == "active" and open_door,
           # Whether it was made while signed in, never by whom. The website keeps only tickets
           # made without an account in the browser; the rest come from the account at sign-in.
           "account": bool(d.get("user_id"))}
    return out | {"token": token(record)} if with_token else out


def mine(db: Session, user: User) -> list[dict]:
    out = [ticket_out(db, r, with_token=True) for r in rows(db) if r.data.get("user_id") == user.id]
    return sorted(out, key=lambda t: (t["event"] or {}).get("starts") or "")


def cancel(record: Record) -> None:
    if record.data["status"] != "active":
        return
    if record.data.get("checked_in"):
        raise HTTPException(409, "This ticket was used at the door, so it can't be cancelled")
    record.data = {**record.data, "status": "cancelled", "cancelled": ev.now_stamp()}
    flag_modified(record, "data")


def google_wallet_link(db: Session, record: Record, e: dict) -> str:
    d = record.data
    return wallet.save_link(event=e, place=place(db, e), code=record.id, shown_code=shown(record.id), name=d["name"],
                            party=d["party"], scan_value=scan_value(record.id), site=site_url())


# ---- At the door ------------------------------------------------------------

_IN_LINK = re.compile(r"/C/([0-9A-Z]{4}-?[0-9A-Z]{4})(?![0-9A-Z])")
_ON_ITS_OWN = re.compile(r"(?<![0-9A-Z])([0-9A-Z]{4}-?[0-9A-Z]{4})(?![0-9A-Z])")
_MISREAD = str.maketrans("OIL", "011")


def codes_in(text: str) -> list[str]:
    """Door codes that might be in whatever was scanned or typed: a ticket's link, the code with or
    without its dash, or other words a wallet app put around it. A code in a ticket link comes first."""
    upper = text.upper()
    out: list[str] = []
    for found in _IN_LINK.findall(upper) + _ON_ITS_OWN.findall(upper):
        code = found.replace("-", "").translate(_MISREAD)
        if all(c in CODE_CHARS for c in code) and code not in out:
            out.append(code)
    return out


def find(db: Session, text: str) -> Record | None:
    for code in codes_in(text)[:10]:
        if (record := db.get(Record, (COLLECTION, code))) is not None:
            return record
    return None


def door_view(record: Record) -> dict:
    """What the door sees for a scanned ticket: the name on it, and how many it's for."""
    d = record.data
    return {"code": record.id, "shown_code": shown(record.id), "name": d["name"], "party": d["party"],
            "status": d["status"], "checked_in": ev.stored_time(d.get("checked_in"))}


def counts(db: Session, e: dict) -> dict:
    active = _active(e["id"], rows(db))
    inside = [r for r in active if r.data.get("checked_in")]
    taken, cap = sum(r.data["party"] for r in active), e.get("capacity")
    return {"signups": len(active), "people": taken, "checked_in_signups": len(inside),
            "checked_in_people": sum(r.data["party"] for r in inside), "capacity": cap or None,
            "spots_left": max(cap - taken, 0) if cap else None}


def check_in(db: Session, record: Record | None, e: dict) -> dict:
    if record is None:
        return {"result": "not_found"}
    if record.data["event_id"] != e["id"]:
        other = db.get(Record, ("events", record.data["event_id"]))
        listed = other is not None and not other.data.get("hidden")
        return {"result": "other_event", "event_title": other.data.get("title") if listed else None}
    if record.data["status"] != "active":
        return {"result": "cancelled", **door_view(record)}
    if record.data.get("checked_in"):
        return {"result": "already", **door_view(record)}
    record.data = {**record.data, "checked_in": ev.now_stamp()}
    flag_modified(record, "data")
    return {"result": "checked_in", **door_view(record)}


def undo_check_in(record: Record) -> None:
    if record.data.get("checked_in"):
        record.data = {**record.data, "checked_in": None}
        flag_modified(record, "data")
