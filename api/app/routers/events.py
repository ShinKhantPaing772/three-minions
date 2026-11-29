"""Events: public pages, organizers' changes, and comments."""
import secrets
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import is_admin, is_verified_owner, optional_user, require_admin, require_signed_in
from app.db import get_db
from app.models import Business, Record, Reply, ReviewItem, User
from app.services import events as ev
from app.services import fair, registrations
from app.services.creators import public_creators
from app.services.hours import now_in_town
from app.services.ratelimit import limit
from app.services.recurrence import dates_between, understood, upcoming_dates
from app.services.wordfilter import check_clean

router = APIRouter(tags=["events"])


def _names(db: Session) -> dict:
    town = db.get(Record, ("town", "town"))
    names = {("place", p["id"]): p["name"] for p in (town.data.get("places", []) if town else [])}
    names |= {("group", r.id): r.data.get("name") for r in db.scalars(select(Record).where(Record.collection == "groups"))}
    names |= {("business", b.id): b.name for b in db.scalars(select(Business))}
    names[("town", "fergie")] = "Town of Fergie"
    # Streets, for venues. These are the same addresses the town map and the directory show.
    places = town.data.get("places", []) if town else []
    names |= {("street", "place", p["id"]): (p.get("address") or {}).get("street") for p in places}
    names |= {("street", "business", b.id): (b.data.get("address") or {}).get("street") for b in db.scalars(select(Business))}
    # Step-free access, only where it's recorded: the town's places say "accessible", businesses "wheelchair".
    names |= {("access", "place", p["id"]): p.get("accessible") for p in places if p.get("accessible")}
    names |= {("access", "business", b.id): (b.data.get("attributes") or {}).get("wheelchair")
              for b in db.scalars(select(Business)) if (b.data.get("attributes") or {}).get("wheelchair") in ("yes", "limited", "no")}
    return names


def _venue(names: dict, ref: dict | None) -> dict | None:
    out = _ref(names, ref)
    return out and {**out, "street": names.get(("street", out.get("kind"), out.get("id"))),
                    "step_free": names.get(("access", out.get("kind"), out.get("id")))}


def _ref(names: dict, ref: dict | None) -> dict | None:
    if not ref:
        return None
    # A "community" organizer has no record of its own: its name is stored on the event.
    fallback = "Town of Fergie" if ref.get("kind") == "town" else ref.get("name")
    return {**ref, "name": names.get((ref.get("kind"), ref.get("id")), fallback)}


def _event_out(e: dict, names: dict) -> dict:
    return {k: e.get(k) for k in ("id", "title", "type", "starts", "ends", "location_text", "description", "is_free",
                                   "tickets", "event_status", "previous_starts", "rsvp_url", "online_url", "attendance_mode",
                                   "age_range", "recurrence", "capacity", "last_updated", "registration", "party_max")} | {
        "features": [f for f in ev.FEATURES if f in (e.get("features") or [])],
        "venue": _venue(names, e.get("venue")), "organizer": _ref(names, e.get("organizer"))}


def _dated(e: dict, now: datetime) -> tuple[dict, bool]:
    """The event as of now, and whether it still has a date ahead. A repeating event shows its
    next date, with the ones after it in `dates`."""
    if understood(e.get("recurrence")):
        dates = upcoming_dates(e, now)
        if dates:
            return {**e, **dates[0], "dates": dates}, True
        return {**e, "dates": []}, False
    ahead = datetime.fromisoformat(e.get("ends") or e["starts"]) >= now
    return {**e, "dates": [{"starts": e["starts"], "ends": e.get("ends")}] if ahead else []}, ahead


def _public(e: dict) -> bool:
    return e.get("moderation_status") == "approved" and not e.get("hidden")


def _all(db: Session) -> list[dict]:
    return [r.data for r in db.scalars(select(Record).where(Record.collection == "events")).all()]


# ---- Who's going: totals only --------------------------------------------
# Residents can say they're going or interested. Pages show how many, never who: not even the
# names the seed lets people show. Booking a place stays with the organizer's own RSVP link.

RSVP_KINDS = ("going", "interested")


def _rsvp_rows(db: Session) -> list[Record]:
    return list(db.scalars(select(Record).where(Record.collection == "rsvps")))


def _rsvp_counts(db: Session) -> dict[str, dict]:
    counts: dict[str, dict] = {}
    for r in _rsvp_rows(db):
        if (status := r.data.get("status")) in RSVP_KINDS:
            counts.setdefault(r.data.get("event_id"), dict.fromkeys(RSVP_KINDS, 0))[status] += 1
    return counts


def _counts_for(counts: dict, event_id: str) -> dict:
    return counts.get(event_id) or dict.fromkeys(RSVP_KINDS, 0)


@router.get("/events")
def events(include_past: bool = False, db: Session = Depends(get_db)):
    now = now_in_town()
    names = _names(db)
    counts = _rsvp_counts(db)
    out = []
    for e in _all(db):
        if not _public(e):
            continue
        current, ahead = _dated(e, now)
        if ahead or include_past:
            out.append(_event_out(current, names) | {"dates": current["dates"], "rsvps": _counts_for(counts, e["id"])})
    return sorted(out, key=lambda e: datetime.fromisoformat(e["starts"]))


MAX_CALENDAR_DAYS = 45


@router.get("/events/calendar")
def calendar(first: date = Query(alias="from"), last: date = Query(alias="to"), db: Session = Depends(get_db)):
    """What's listed on each day of a stretch, such as the weeks a month view shows. Past days
    are included, so a month looks complete. An event over several days appears on each."""
    if not 0 <= (last - first).days < MAX_CALENDAR_DAYS:
        raise HTTPException(422, f"Ask for 1 to {MAX_CALENDAR_DAYS} days")
    now = now_in_town()
    out = []
    for e in _all(db):
        if not _public(e):
            continue
        if understood(e.get("recurrence")):
            dates = dates_between(e, first, last)
        else:
            dates = [{"starts": e["starts"], "ends": e.get("ends")}]
        for d in dates:
            day = max(date.fromisoformat(d["starts"][:10]), first)
            end = min(date.fromisoformat((d["ends"] or d["starts"])[:10]), last)
            while day <= end:
                out.append({"id": e["id"], "title": e.get("title"), "day": day.isoformat(), "starts": d["starts"],
                            "event_status": e.get("event_status"), "is_free": bool(e.get("is_free")),
                            "ended": datetime.fromisoformat(d["ends"] or d["starts"]) < now})
                day += timedelta(days=1)
    return sorted(out, key=lambda x: (x["day"], datetime.fromisoformat(x["starts"]), x["title"] or ""))


def _performers(db: Session, names: dict, refs: list | None) -> list[dict]:
    """Who's performing, by name, for performers with something public to show: a group, a business or a
    creator the public may see. Anyone else is left out."""
    if not refs:
        return []
    creators = {c["id"]: c["name"] for c in public_creators(db)}
    out = []
    for ref in refs:
        kind, ident = ref.get("kind"), ref.get("id")
        name = creators.get(ident) if kind == "creator" else names.get((kind, ident)) if kind in ("group", "business") else None
        if name:
            out.append({"kind": kind, "id": ident, "name": name})
    return out


@router.get("/events/{event_id}")
def event(event_id: str, db: Session = Depends(get_db)):
    r = db.get(Record, ("events", event_id))
    if r is None or r.data.get("moderation_status") != "approved":
        raise HTTPException(404, "No event with that id")
    hidden = r.data.get("hidden")
    if hidden:
        # A shared link says why it's gone, and nothing else about the event.
        return {"id": event_id, "unavailable": hidden.get("state") or "removed"}
    names = _names(db)
    fields = {"title", "type", "description", "starts", "ends", "location_text", "event_status"}
    history = [{"at": h["at"], "what": h["what"], "source": h["source"],
                "changed": sorted({c["field"] for c in h.get("changes") or []}),
                "earlier": {c["field"]: c["old"] for c in h.get("changes") or [] if c["field"] in fields}}
               for h in r.data.get("history") or []]
    current, _ = _dated(r.data, now_in_town())
    return _event_out(current, names) | {"dates": current["dates"], "history": history,
                                         "rsvps": _counts_for(_rsvp_counts(db), event_id),
                                         "registration_status": registrations.public_status(db, r.data),
                                         "performers": _performers(db, names, r.data.get("performers"))}


def _rsvp_event(db: Session, event_id: str) -> dict:
    r = db.get(Record, ("events", event_id))
    if r is None or not _public(r.data):
        raise HTTPException(404, "No event with that id")
    return r.data


def _mine(db: Session, user: User, event_id: str) -> Record | None:
    return next((r for r in _rsvp_rows(db) if r.data.get("event_id") == event_id and r.data.get("user_id") == user.id), None)


@router.get("/events/{event_id}/rsvp")
def my_rsvp(event_id: str, user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    """Only the signed-in person's own answer. Nobody can see anyone else's."""
    _rsvp_event(db, event_id)
    mine = _mine(db, user, event_id)
    status = mine.data.get("status") if mine else None
    return {"status": status if status in RSVP_KINDS else None, "counts": _counts_for(_rsvp_counts(db), event_id)}


class RsvpIn(BaseModel):
    status: str = Field(pattern="^(going|interested)$")


@router.put("/events/{event_id}/rsvp")
def set_rsvp(event_id: str, body: RsvpIn, request: Request,
             user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    e = _rsvp_event(db, event_id)
    if e.get("event_status") in ("cancelled", "postponed"):
        raise HTTPException(409, "This event is cancelled or postponed, so it isn't taking answers")
    _, ahead = _dated(e, now_in_town())
    if not ahead:
        raise HTTPException(409, "This event has already happened")
    limit(request, "rsvp", 60, 3600)
    mine = _mine(db, user, event_id)
    stamp = now_in_town().strftime("%Y-%m-%d")
    if mine is None:
        rid = f"rsvp_{secrets.token_hex(5)}"
        # Never shown with a name here, whatever the seed's show_my_name says for older answers.
        db.add(Record(collection="rsvps", id=rid, data={"user_id": user.id, "event_id": event_id, "status": body.status,
                                                         "show_my_name": False, "created": stamp}))
    else:
        mine.data = {**mine.data, "status": body.status, "updated": stamp}
    db.commit()
    return {"status": body.status, "counts": _counts_for(_rsvp_counts(db), event_id)}


@router.delete("/events/{event_id}/rsvp")
def clear_rsvp(event_id: str, user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    """Take your answer back. It's kept as cancelled, as the seed does, and no longer counted."""
    _rsvp_event(db, event_id)
    if (mine := _mine(db, user, event_id)) is not None:
        mine.data = {**mine.data, "status": "cancelled", "updated": now_in_town().strftime("%Y-%m-%d")}
        db.commit()
    return {"status": None, "counts": _counts_for(_rsvp_counts(db), event_id)}


# ---- Organizers ----------------------------------------------------------

@router.get("/event-organizers")
def event_organizers(user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    return {"types": list(ev.TYPES), "features": ev.FEATURES, "organizers": ev.organizer_choices(db, user)}


@router.get("/my-events")
def my_events(user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    """Events this person manages. Admins see hidden ones too, so they can restore them."""
    names = _names(db)
    mine = {(o["kind"], o["id"]) for o in ev.organizer_choices(db, user)}
    waiting: dict[str, list[str]] = {}
    for item in ev.pending_items(db):
        waiting.setdefault(item.data.get("event_id"), []).append(item.data["action"])
    out = []
    for e in _all(db):
        organizer = e.get("organizer") or {}
        relevant = e.get("hidden") or e.get("history") if is_admin(user) else (organizer.get("kind"), organizer.get("id")) in mine
        if relevant and e.get("moderation_status") == "approved":
            out.append(_event_out(e, names) | {"hidden": (e.get("hidden") or {}).get("state"), "waiting": waiting.get(e["id"], [])})
    return sorted(out, key=lambda e: e["starts"], reverse=True)


def _managed(db: Session, user: User, event_id: str) -> Record:
    record = ev.get_event(db, event_id)
    if record.data.get("moderation_status") != "approved" or not ev.can_manage(db, user, record.data.get("organizer")):
        raise HTTPException(403, "Only this event's organizer or an admin can do that")
    return record


@router.get("/events/{event_id}/manage")
def manage(event_id: str, user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    record = _managed(db, user, event_id)
    data = record.data
    return {"id": event_id, "event": ev.as_form(ev.with_place(data, ev.venue_name(db, data))), "version": data.get("version") or 0,
            "event_status": data.get("event_status"), "repeats": bool(data.get("recurrence")),
            "hidden": (data.get("hidden") or {}).get("state"),
            "waiting": [i.data["action"] for i in ev.pending_items(db, event_id)]}


def _queue(db: Session, user: User, action: str, event_id: str, title: str, organizer: dict, details: str, **extra) -> ReviewItem:
    item = ReviewItem(id=f"rq_{secrets.token_hex(4)}", kind="event", status="pending",
                      business_id=organizer["id"] if organizer.get("kind") == "business" else None,
                      submitted_by=user.id, submitted=ev.now_stamp(),
                      data={"action": action, "event_id": event_id, "event_title": title, "organizer": organizer,
                            "details": details, "urgent": action in ("remove", "cancel", "postpone"), **extra})
    db.add(item)
    return item


class CreateIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    event: ev.EventIn
    request_id: str | None = Field(None, max_length=64, description="Admins: the text request this answers")


@router.post("/events", status_code=201)
def create(body: CreateIn, request: Request, user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    fields = ev.as_fields(body.event)
    ev.check_organizer(db, fields["organizer"])
    if not ev.can_manage(db, user, fields["organizer"]):
        raise HTTPException(403, "You can only add events for a business you own or a group you organize")
    limit(request, "event", 20, 3600)
    if datetime.fromisoformat(fields["ends"] or fields["starts"]) < now_in_town():
        raise HTTPException(422, "That time has already passed")
    event_id = f"evt_{secrets.token_hex(4)}"
    # Only an admin's own event goes live at once. Everyone else's, repeating ones included, waits for an admin.
    if is_admin(user):
        ev.new_event(db, event_id, fields, "admin")
        if body.request_id:
            item = db.get(ReviewItem, body.request_id)
            if item is None or item.kind != "event" or item.status != "pending" or item.data.get("action"):
                raise HTTPException(404, "No open event request with that id")
            item.status, item.reviewed_by = "approved", user.id
            item.data = {**item.data, "action": "request", "event_id": event_id, "event_title": fields["title"],
                         "decided": now_in_town().strftime("%Y-%m-%d")}
        db.commit()
        return {"status": "live", "id": event_id}
    mine = [i for i in ev.pending_items(db) if i.submitted_by == user.id and i.data["action"] == "create"]
    if any(i.data["proposed"]["title"] == fields["title"] and i.data["proposed"]["starts"] == fields["starts"] for i in mine):
        raise HTTPException(409, "That event is already waiting for review")
    _queue(db, user, "create", event_id, fields["title"], fields["organizer"], "New event", proposed=fields)
    db.commit()
    return {"status": "pending", "id": event_id, "message": "Thanks. Your event will appear once an admin approves it."}


class EditIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    event: ev.EventIn
    base_version: int = Field(ge=0, description="The version the form was opened on")


@router.put("/events/{event_id}")
def edit(event_id: str, body: EditIn, request: Request, user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    record = _managed(db, user, event_id)
    if body.event.repeat is not None:
        raise HTTPException(422, ev.REPEAT_ON_CREATE)
    fields = ev.as_fields(body.event)
    ev.check_organizer(db, fields["organizer"])
    # Moving an event to another organizer needs the right to manage that one too.
    if not ev.can_manage(db, user, fields["organizer"]):
        raise HTTPException(403, "You can't move an event to an organizer you don't manage")
    limit(request, "event", 20, 3600)
    if record.data.get("hidden") and not is_admin(user):
        raise HTTPException(409, "This event is hidden while it's reviewed")
    if (record.data.get("version") or 0) != body.base_version:
        raise HTTPException(409, "This event changed while you were editing. Reload and try again.")
    place = ev.venue_name(db, record.data)
    changes = ev.differences(record.data, fields, place)
    if not changes:
        raise HTTPException(422, "Nothing has changed")
    ev.check_series(record.data, changes)
    if is_admin(user):
        ev.apply_edit(record, changes, "admin", place)
        db.commit()
        return {"status": "live", "id": event_id}
    if any(i.data["action"] == "edit" for i in ev.pending_items(db, event_id)):
        raise HTTPException(409, "An edit to this event is already waiting for review")
    _queue(db, user, "edit", event_id, record.data["title"], record.data["organizer"], "Changes to an event",
           proposed=changes, before={k: ev.with_place(record.data, place).get(k) for k in changes}, base_version=body.base_version)
    db.commit()
    return {"status": "pending", "id": event_id,
            "message": "Thanks. Your changes will appear once an admin approves them. The event stays as it is until then."}


class ActionIn(BaseModel):
    action: str = Field(pattern="^(remove|cancel|postpone)$")
    reason: str = Field(min_length=5, max_length=500)


@router.post("/events/{event_id}/actions")
def act(event_id: str, body: ActionIn, request: Request, user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    """Remove, cancel or postpone. It happens now; an organizer's change is then reviewed."""
    record = _managed(db, user, event_id)
    limit(request, "event-action", 20, 3600)
    if record.data.get("hidden"):
        raise HTTPException(409, "This event is already hidden")
    if body.action != "remove" and record.data.get("event_status") == ev.STATUS_ACTIONS[body.action]:
        raise HTTPException(409, f"This event is already {ev.STATUS_ACTIONS[body.action]}")
    admin = is_admin(user)
    waiting = {i.data["action"] for i in ev.pending_items(db, event_id)}
    if not admin and (body.action in waiting or (body.action != "remove" and waiting & set(ev.STATUS_ACTIONS))):
        raise HTTPException(409, "A change like this is already waiting for review")
    undo = ev.take_action(record, body.action, "admin" if admin else "organizer")
    if not admin:
        _queue(db, user, body.action, event_id, record.data["title"], record.data["organizer"], body.reason.strip(), undo=undo)
    db.commit()
    return {"status": "live" if admin else "pending", "message": "Done." if admin else
            "Done now. An admin will check it and can restore the event."}


@router.post("/admin/events/{event_id}/restore")
def restore(event_id: str, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    record = ev.get_event(db, event_id)
    if not record.data.get("hidden"):
        raise HTTPException(409, "This event isn't hidden")
    if any(i.data["action"] == "remove" for i in ev.pending_items(db, event_id)):
        raise HTTPException(409, "Decide the removal request in the review queue instead")
    data = {**record.data, "hidden": None, "history": list(record.data.get("history") or [])}
    ev.save(record, data, "restored", "admin")
    db.commit()
    return {"status": "restored"}


# ---- Reports and suggestions -----------------------------------------------

class ReportIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    details: str = Field(min_length=5, max_length=1000)
    removal: bool = False


@router.post("/events/{event_id}/report", status_code=202)
def report_event(event_id: str, body: ReportIn, request: Request,
                 user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    """Anyone, signed in or not, can report a wrong detail or ask for a listing to come down.
    Nothing changes until an admin decides."""
    r = db.get(Record, ("events", event_id))
    if r is None or not _public(r.data):
        raise HTTPException(404, "No event with that id")
    limit(request, "flag", 10, 3600)
    item = ReviewItem(id=f"rq_{secrets.token_hex(4)}", kind="removal_request" if body.removal else "correction_flag",
                      status="pending", business_id=None, submitted_by=user.id if user else None, submitted=ev.now_stamp(),
                      data={"details": body.details, "event_id": event_id, "event_title": r.data.get("title")})
    db.add(item)
    db.commit()
    return {"status": "pending", "message": "Thanks. An admin will look at this."}


MAX_WAITING_SUGGESTIONS = 5


@router.get("/event-suggestions/choices")
def suggestion_choices(user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    """Who a suggested event can be said to be organized by. All of these names are already public."""
    businesses = db.scalars(select(Business).where(Business.status == "open").order_by(Business.name)).all()
    groups = db.scalars(select(Record).where(Record.collection == "groups")).all()
    return {"types": list(ev.TYPES), "features": ev.FEATURES,
            "organizers": [{"kind": "business", "id": b.id, "name": b.name} for b in businesses]
            + [{"kind": "group", "id": g.id, "name": g.data.get("name")} for g in sorted(groups, key=lambda g: g.data.get("name") or "")]}


class SuggestionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    event: ev.EventIn


@router.post("/event-suggestions", status_code=202)
def suggest_event(body: SuggestionIn, request: Request,
                  user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    """Any signed-in person can suggest an event. It always waits for an admin, and suggesting
    it gives no right to change it later."""
    fields = ev.as_fields(body.event)
    ev.check_organizer(db, fields["organizer"])
    if fields["organizer"]["kind"] == "town":
        raise HTTPException(422, "Only the town can add its own events. Choose Someone else and say who it is.")
    if fields["registration"]:
        raise HTTPException(422, ev.SUGGESTION_REGISTRATION)
    if datetime.fromisoformat(fields["ends"] or fields["starts"]) < now_in_town():
        raise HTTPException(422, "That time has already passed")
    waiting = [i for i in ev.pending_items(db) if i.submitted_by == user.id and i.data["action"] == "create"]
    if any(i.data["proposed"]["title"] == fields["title"] and i.data["proposed"]["starts"] == fields["starts"] for i in waiting):
        raise HTTPException(409, "That event is already waiting for review")
    if len([i for i in waiting if i.data.get("suggested")]) >= MAX_WAITING_SUGGESTIONS:
        raise HTTPException(429, "You have several suggestions waiting. Send more once an admin has checked them.")
    limit(request, "suggestion", 5, 3600)
    event_id = f"evt_{secrets.token_hex(4)}"
    item = _queue(db, user, "create", event_id, fields["title"], fields["organizer"], "Suggested event",
                  proposed=fields, suggested=True)
    # It isn't the organizer's own request, so it isn't tied to their business.
    item.business_id = None
    db.commit()
    return {"status": "pending", "id": event_id, "message": "Thanks. An admin will check your suggestion before it appears."}


# ---- Changing your own waiting request -------------------------------------
# Until an admin decides, whoever sent a new event, a suggestion or an edit can keep changing it.
# The admin always reviews the latest version; earlier ones are kept on the request.

EDITABLE_REQUESTS = ("create", "edit")


def _my_waiting_request(db: Session, user: User, item_id: str) -> ReviewItem:
    item = db.get(ReviewItem, item_id)
    # Someone else's request looks the same as one that doesn't exist.
    if item is None or item.kind != "event" or item.submitted_by != user.id or item.data.get("action") not in EDITABLE_REQUESTS:
        raise HTTPException(404, "No event request of yours with that id")
    if item.status != "pending":
        raise HTTPException(409, "An admin has already decided this request, so it can't be changed")
    return item


def _choices(db: Session, user: User, suggested: bool) -> dict:
    return suggestion_choices(user, db) if suggested else event_organizers(user, db)


@router.get("/event-requests/{item_id}")
def my_request(item_id: str, user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    """A waiting request, in the shape the form edits, with the same choices the form had."""
    item = _my_waiting_request(db, user, item_id)
    d = item.data
    if d["action"] == "create":
        # A new event can still choose how it repeats until an admin decides.
        event = {**ev.as_form(d["proposed"]), "repeat": ev.repeat_form(d["proposed"].get("recurrence"))}
    else:
        record = ev.get_event(db, d["event_id"])
        event = ev.as_form({**ev.with_place(record.data, ev.venue_name(db, record.data)), **d["proposed"]})
    return {"id": item.id, "action": d["action"], "suggested": bool(d.get("suggested")), "event_id": d.get("event_id"),
            "event": event, "revisions": len(d.get("revisions") or []), "revised": d.get("revised"),
            "repeats": d["action"] == "edit" and bool(ev.get_event(db, d["event_id"]).data.get("recurrence")),
            **_choices(db, user, bool(d.get("suggested")))}


class RequestEdit(BaseModel):
    model_config = ConfigDict(extra="forbid")
    event: ev.EventIn


@router.put("/event-requests/{item_id}")
def change_my_request(item_id: str, body: RequestEdit, request: Request,
                      user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    item = _my_waiting_request(db, user, item_id)
    limit(request, "event-request-edit", 30, 3600)
    d = item.data
    fields = ev.as_fields(body.event)
    ev.check_organizer(db, fields["organizer"])
    if d["action"] == "create":
        # The same rules as sending it the first time.
        if d.get("suggested"):
            if fields["organizer"]["kind"] == "town":
                raise HTTPException(422, "Only the town can add its own events. Choose Someone else and say who it is.")
            if fields["registration"]:
                raise HTTPException(422, ev.SUGGESTION_REGISTRATION)
        elif not ev.can_manage(db, user, fields["organizer"]):
            raise HTTPException(403, "You can only add events for a business you own or a group you organize")
        if datetime.fromisoformat(fields["ends"] or fields["starts"]) < now_in_town():
            raise HTTPException(422, "That time has already passed")
        if ev.as_form(fields) == ev.as_form(d["proposed"]) and fields["recurrence"] == d["proposed"].get("recurrence"):
            raise HTTPException(422, "Nothing has changed")
        new = {"proposed": fields, "event_title": fields["title"], "organizer": fields["organizer"]}
        if not d.get("suggested"):
            item.business_id = fields["organizer"]["id"] if fields["organizer"]["kind"] == "business" else None
    else:
        record = _managed(db, user, d["event_id"])
        if body.event.repeat is not None:
            raise HTTPException(422, ev.REPEAT_ON_CREATE)
        if not ev.can_manage(db, user, fields["organizer"]):
            raise HTTPException(403, "You can't move an event to an organizer you don't manage")
        if (record.data.get("version") or 0) != d.get("base_version"):
            raise HTTPException(409, "The event itself has changed since you sent this. Reload it and send your changes again.")
        place = ev.venue_name(db, record.data)
        changes = ev.differences(record.data, fields, place)
        if not changes:
            raise HTTPException(422, "That's the same as the event now. To drop your request, leave it for an admin to turn down.")
        ev.check_series(record.data, changes)
        if changes == d["proposed"]:
            raise HTTPException(422, "Nothing has changed")
        new = {"proposed": changes, "before": {k: ev.with_place(record.data, place).get(k) for k in changes}}
    stamp = ev.now_stamp()
    revisions = [*(d.get("revisions") or []), {"at": d.get("revised") or item.submitted, "proposed": d["proposed"]}]
    item.data = {**d, **new, "revisions": revisions, "revised": stamp}
    db.commit()
    return {"status": "pending", "id": item.id, "revised": stamp,
            "message": "Saved. The admin will review this latest version. You can keep changing it until they decide."}


# ---- Comments --------------------------------------------------------------
# Comments are stored as replies, so reporting and moderation work as they do on the board.

def _open_event(db: Session, event_id: str) -> None:
    r = db.get(Record, ("events", event_id))
    if r is None or not _public(r.data):
        raise HTTPException(404, "No event with that id")


REACTIONS = "comment_reactions"


def _runners(db: Session, organizer: dict | None, user_ids: set[str]) -> set[str]:
    """Which of these people run the organizer: its verified owner, or an active organizer of
    the group. Being an admin doesn't count."""
    kind, ident = (organizer or {}).get("kind"), (organizer or {}).get("id")
    if kind == "business":
        return {i for i in user_ids if is_verified_owner(db, db.get(User, i), ident)}
    if kind == "group":
        rows = db.scalars(select(Record).where(Record.collection == "memberships")).all()
        return user_ids & {r.data.get("user_id") for r in rows if r.data.get("group_id") == ident
                           and r.data.get("role") == "organiser" and r.data.get("status") == "active"}
    return set()


def _reactions(db: Session, comment_ids: set[str], viewer: User | None) -> dict[str, dict]:
    """Totals for each comment, and the viewer's own choice. Never who else reacted."""
    out = {i: {"helpful": 0, "not_helpful": 0, "my_reaction": None} for i in comment_ids}
    for r in db.scalars(select(Record).where(Record.collection == REACTIONS)).all():
        totals = out.get(r.data.get("comment_id"))
        if totals is None:
            continue
        totals[r.data["value"]] += 1
        if viewer is not None and r.data.get("user_id") == viewer.id:
            totals["my_reaction"] = r.data["value"]
    return out


@router.get("/events/{event_id}/comments")
def comments(event_id: str, viewer: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    _open_event(db, event_id)
    rows = db.scalars(select(Reply).where(Reply.post_id == event_id)).all()
    visible = [r for r in rows if r.status == "visible"]
    ids = {r.data.get("author_user_id") for r in visible} - {None}
    names = {u.id: u.display_name for u in db.scalars(select(User).where(User.id.in_(ids)))} if ids else {}
    reactions = _reactions(db, {r.id for r in visible}, viewer)
    runners = _runners(db, db.get(Record, ("events", event_id)).data.get("organizer"), ids)
    out = [{"id": r.id, "parent_id": r.data.get("parent_reply_id"), "removed": False,
            "author": names.get(r.data.get("author_user_id"), "A neighbour"), "text": r.data.get("text"),
            "created": r.data.get("created"), "edited": r.data.get("edited"),
            "from_organizer": r.data.get("author_user_id") in runners,
            "mine": viewer is not None and r.data.get("author_user_id") == viewer.id, **reactions[r.id]}
           for r in visible]
    # A removed or hidden comment that has replies keeps its place, with nothing of what it said.
    needed = {c["parent_id"] for c in out if c["parent_id"]}
    out += [{"id": r.id, "parent_id": None, "removed": True, "author": None, "text": None, "created": r.data.get("created"),
             "edited": None, "from_organizer": False, "mine": False, "helpful": 0, "not_helpful": 0, "my_reaction": None}
            for r in rows if r.id in needed and r.status != "visible"]
    return sorted(out, key=lambda c: (c["created"] or "", c["id"]))


def _visible_comment(db: Session, event_id: str, comment_id: str) -> Reply:
    r = db.get(Reply, comment_id)
    if r is None or r.post_id != event_id or r.status != "visible":
        raise HTTPException(404, "No comment with that id")
    return r


class CommentIn(BaseModel):
    text: str = Field(min_length=1, max_length=1000)
    parent_id: str | None = Field(None, max_length=64)


@router.post("/events/{event_id}/comments", status_code=201)
def add_comment(event_id: str, body: CommentIn, request: Request,
                user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    _open_event(db, event_id)
    text = body.text.strip()
    if not text:
        raise HTTPException(422, "Write something first")
    check_clean(text)
    parent = None
    if body.parent_id:
        target = _visible_comment(db, event_id, body.parent_id)
        # One level of replies: answering a reply joins the same conversation.
        parent = target.data.get("parent_reply_id") or target.id
    # A double click shouldn't say the same thing twice.
    for r in db.scalars(select(Reply).where(Reply.post_id == event_id, Reply.status == "visible")).all():
        if r.data.get("author_user_id") == user.id and r.data.get("text") == text and r.data.get("parent_reply_id") == parent:
            return {"id": r.id}
    limit(request, "comment", 20, 3600)
    rid = f"rep_{secrets.token_hex(4)}"
    db.add(Reply(id=rid, post_id=event_id, status="visible", data={
        "id": rid, "post_id": event_id, "parent_reply_id": parent, "author_user_id": user.id,
        "created": ev.now_stamp(), "text": text, "status": "visible"}))
    db.commit()
    return {"id": rid}


class CommentEdit(BaseModel):
    text: str = Field(min_length=1, max_length=1000)


@router.patch("/events/{event_id}/comments/{comment_id}")
def edit_comment(event_id: str, comment_id: str, body: CommentEdit, request: Request,
                 user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    """Only the author can change their words, admins included. The earlier words are kept for
    moderation and the comment is marked as edited."""
    _open_event(db, event_id)
    r = _visible_comment(db, event_id, comment_id)
    if r.data.get("author_user_id") != user.id:
        raise HTTPException(403, "You can only edit your own comments")
    text = body.text.strip()
    if not text:
        raise HTTPException(422, "Write something first")
    check_clean(text)
    if text != r.data.get("text"):
        limit(request, "comment-edit", 30, 3600)
        now = ev.now_stamp()
        r.data = {**r.data, "text": text, "edited": now,
                  "earlier": [*(r.data.get("earlier") or []), {"text": r.data.get("text"), "until": now}]}
        db.commit()
    return {"id": r.id}


class ReactionIn(BaseModel):
    value: str | None = Field(None, pattern="^(helpful|not_helpful)$")


@router.post("/events/{event_id}/comments/{comment_id}/reaction")
def react_to_comment(event_id: str, comment_id: str, body: ReactionIn, request: Request,
                     user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    """One choice per person per comment; sending null takes it back."""
    _open_event(db, event_id)
    r = _visible_comment(db, event_id, comment_id)
    if r.data.get("author_user_id") == user.id:
        raise HTTPException(403, "You can't rate your own comment")
    limit(request, "comment-react", 120, 3600)
    key = (REACTIONS, f"{user.id}:{comment_id}")
    existing = db.get(Record, key)
    if body.value is None:
        if existing is not None:
            db.delete(existing)
    elif existing is None:
        db.add(Record(collection=key[0], id=key[1], data={"user_id": user.id, "comment_id": comment_id, "value": body.value}))
    else:
        existing.data = {**existing.data, "value": body.value}
    db.commit()
    return _reactions(db, {comment_id}, user)[comment_id]


@router.delete("/events/{event_id}/comments/{comment_id}")
def delete_comment(event_id: str, comment_id: str, reason_code: str | None = Query(None, max_length=32),
                   reason: str | None = Query(None, max_length=500),
                   user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    r = db.get(Reply, comment_id)
    if r is None or r.post_id != event_id or r.status == "removed":
        raise HTTPException(404, "No comment with that id")
    own = r.data.get("author_user_id") == user.id
    if not own and not is_admin(user):
        raise HTTPException(403, "You can only delete your own comments")
    why = None
    if not own:
        # Removing someone else's comment needs a reason they'll see, can be appealed, and
        # isn't open to an admin who runs the event.
        if conflict := fair.conflict(db, user, data={"post_id": event_id}):
            raise HTTPException(403, conflict)
        try:
            why = fair.reason_text(fair.options("reported_reply", "approve"), reason_code, reason)
        except ValueError as e:
            raise HTTPException(422, str(e))
        today = now_in_town().strftime("%Y-%m-%d")
        db.add(ReviewItem(id=f"rq_{secrets.token_hex(4)}", kind="reported_reply", status="removed", business_id=None,
                          submitted_by=None, submitted=ev.now_stamp(), reviewed_by=user.id,
                          data={"reply_id": comment_id, "post_id": event_id, "snapshot": r.data.get("text"),
                                "details": "Removed by an admin without a report.", "public_reason": reason_code,
                                "decision_reason": why, "decided": today,
                                "removed_for": why, "removed_on": today, "removed_by": user.id}))
    r.status = "removed"
    r.data = {**r.data, "status": "removed", "deleted_by_author": own,
              "removal_reason": "deleted by its author" if own else why}
    db.commit()
    return {"status": "removed"}
