"""Events: who may manage them, what a valid one looks like, and how changes are applied.

Events are Records (collection "events"), so nothing here needs a new database table.
Rules in one place:
- Admins manage any event. Otherwise it's the verified owner of the organizing business,
  or an active organizer of the organizing group. Town events are for admins only.
- A non-admin's new event or edit waits in the review queue. That includes every repeating event.
- Whether an event repeats is chosen only when it's created. An edit can't start, stop or change
  the pattern, and a repeating event can't take registrations on Fergie (check_series).
- Removing, cancelling or postponing takes effect at once (so nobody relies on wrong
  information) and still goes to the queue, where an admin confirms it or restores the event.
"""
import copy
import re
from datetime import date, datetime
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app.core.config import settings
from app.core.security import is_admin, is_verified_owner, owned_business_ids
from app.models import Business, Record, ReviewItem, User
from app.services.hours import now_in_town
from app.services.recurrence import WEEKDAYS, falls_on, understood

TYPES = ("class", "festival", "fundraiser", "kids", "market", "meeting", "music", "sport", "theatre", "tour")
LOCAL_TIME = re.compile(r"\d{4}-\d\d-\d\dT\d\d:\d\d")
# What an editor can change. Everything else on a record stays as it is.
EDITABLE = ("title", "type", "description", "starts", "ends", "location_text", "attendance_mode", "online_url",
            "organizer", "is_free", "tickets", "age_range", "rsvp_url", "capacity", "features", "registration", "party_max")
# Registration on Fergie (app/services/registrations.py): how many people one sign-up can bring.
DEFAULT_PARTY = 4
MAX_PARTY = 10
# A suggestion comes from someone who doesn't run the event, so it can't collect registrations for it.
SUGGESTION_REGISTRATION = "Only the event's organizer can turn on registration, so leave it off in a suggestion"
REPEAT_ON_CREATE = "Whether an event repeats is set when it's created, so it can't be changed in an edit"
# What an event offers, so anyone can tell before they go whether it works for them. A fixed list,
# not free text: every event describes itself the same way, whoever runs it and whether or not they pay.
# The organizer says these are true; the page says so too.
FEATURES = {
    "food_free": "Free food",
    "food_for_sale": "Food for sale",
    "vegetarian": "Vegetarian options",
    "allergy_info": "Ingredients and allergens listed",
    "step_free": "Step-free access",
    "accessible_washroom": "Accessible washroom",
    "seating": "Seating available",
    "quiet_space": "Quiet space",
    "asl": "ASL interpretation",
    "french": "In French or bilingual",
    "family": "Family friendly",
    "childcare": "Childcare on site",
    "pay_what_you_can": "Pay what you can",
    "free_parking": "Free parking",
    "bike_parking": "Bike parking",
    "dogs": "Dogs welcome",
}
STATUS_ACTIONS = {"cancel": "cancelled", "postpone": "postponed"}


# ---- Who ---------------------------------------------------------------

def organiser_group_ids(db: Session, user: User) -> set[str]:
    rows = db.scalars(select(Record).where(Record.collection == "memberships")).all()
    return {r.data.get("group_id") for r in rows if r.data.get("user_id") == user.id
            and r.data.get("role") == "organiser" and r.data.get("status") == "active"}


def can_manage(db: Session, user: User | None, organizer: dict | None) -> bool:
    if user is None:
        return False
    if is_admin(user):
        return True
    kind, ident = (organizer or {}).get("kind"), (organizer or {}).get("id")
    if kind == "business":
        return is_verified_owner(db, user, ident)
    if kind == "group":
        return ident in organiser_group_ids(db, user)
    return False


def organizer_choices(db: Session, user: User) -> list[dict]:
    """Who this person may post events as."""
    groups = {r.id: r.data.get("name") for r in db.scalars(select(Record).where(Record.collection == "groups"))}
    if is_admin(user):
        businesses = db.scalars(select(Business).where(Business.status == "open").order_by(Business.name)).all()
        return ([{"kind": "town", "id": "fergie", "name": "Town of Fergie"}]
                + [{"kind": "business", "id": b.id, "name": b.name} for b in businesses]
                + [{"kind": "group", "id": i, "name": n} for i, n in sorted(groups.items(), key=lambda x: x[1])])
    mine = [db.get(Business, i) for i in owned_business_ids(db, user)]
    return ([{"kind": "business", "id": b.id, "name": b.name} for b in mine if b]
            + [{"kind": "group", "id": i, "name": groups[i]} for i in sorted(organiser_group_ids(db, user)) if i in groups])


# ---- What --------------------------------------------------------------

def _web_address(value: str | None) -> str | None:
    value = (value or "").strip() or None
    if value and not re.fullmatch(r"https?://[^\s]+", value, re.IGNORECASE):
        raise ValueError("Links must start with http:// or https://")
    return value


class Organizer(BaseModel):
    """A business, a group, the town, or someone else named in words ("community"), such as
    neighbours holding a bake sale. Only admins manage a community event once it's published."""
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    kind: Literal["business", "group", "town", "community"]
    id: str = Field(min_length=1, max_length=80)
    name: str | None = Field(None, max_length=80)

    @model_validator(mode="after")
    def named(self):
        if self.kind != "community":
            self.name = None  # known organizers are named from their own records
        elif not self.name or len(self.name) < 3:
            raise ValueError("Say who is organizing it")
        else:
            self.id = "community"
        return self


class Ticket(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=60)
    price: float = Field(ge=0, le=10_000, allow_inf_nan=False)


class Repeat(BaseModel):
    """How a new event repeats: weekly on some days, or monthly on the nth (or last) weekday.
    The same two patterns app/services/recurrence.py works dates out for."""
    model_config = ConfigDict(extra="forbid")
    freq: Literal["weekly", "monthly"]
    by_day: list[str] = Field(default_factory=list, max_length=7)
    by_month_week: str | None = Field(None, max_length=8)
    until: date | None = None

    @model_validator(mode="after")
    def known(self):
        if self.freq == "weekly":
            self.by_day = [d for d in WEEKDAYS if d in self.by_day]  # one of each, Monday first
            self.by_month_week = None
            if not self.by_day:
                raise ValueError("Choose the days it repeats on")
        else:
            self.by_day = []
        if not understood(self.rule()):
            raise ValueError("Choose which week of the month and which day it repeats on")
        return self

    def rule(self, first: date | None = None) -> dict:
        """The stored shape, the same as the seed's."""
        r = {"freq": self.freq, "by_day": self.by_day} if self.freq == "weekly" else {"freq": self.freq, "by_month_week": self.by_month_week}
        return {**r, "from": first.isoformat() if first else None, "until": self.until.isoformat() if self.until else None, "except": []}


class EventIn(BaseModel):
    """What the form sends. Times are Fergie's wall-clock time, such as 2026-12-05T18:30."""
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(min_length=3, max_length=120)
    type: Literal[TYPES]
    description: str = Field("", max_length=2000)
    starts: str
    ends: str | None = None
    attendance_mode: Literal["in_person", "online", "mixed"] = "in_person"
    location_text: str | None = Field(None, max_length=200)
    online_url: str | None = Field(None, max_length=500)
    organizer: Organizer
    is_free: bool = True
    tickets: list[Ticket] = Field(default_factory=list, max_length=6)
    age_range: str | None = Field(None, max_length=20)
    rsvp_url: str | None = Field(None, max_length=500)
    capacity: int | None = Field(None, ge=1, le=100_000)
    features: list[str] = Field(default_factory=list, max_length=len(FEATURES))
    # People register on Fergie and get a ticket to show at the door. Capacity is then the number of spots.
    registration: bool = False
    party_max: int = Field(DEFAULT_PARTY, ge=1, le=MAX_PARTY)
    # Only when it's created: edits refuse it (REPEAT_ON_CREATE).
    repeat: Repeat | None = None

    @field_validator("features")
    @classmethod
    def known_features(cls, v: list[str]) -> list[str]:
        unknown = [f for f in v if f not in FEATURES]
        if unknown:
            raise ValueError(f"Unknown options: {', '.join(unknown)}")
        return [f for f in FEATURES if f in v]  # one of each, always in the list's order

    @field_validator("starts", "ends")
    @classmethod
    def local_time(cls, v: str | None) -> str | None:
        if v is None or v == "":
            return None
        if not LOCAL_TIME.fullmatch(v):
            raise ValueError("Use a date and time like 2026-12-05T18:30")
        parsed = datetime.fromisoformat(v)  # rejects dates that don't exist
        if not 2000 <= parsed.year <= 2100:
            raise ValueError("That year looks wrong")
        return v

    @field_validator("online_url", "rsvp_url")
    @classmethod
    def links(cls, v: str | None) -> str | None:
        return _web_address(v)

    @model_validator(mode="after")
    def whole(self):
        if not self.starts:
            raise ValueError("A start date and time is needed")
        if self.ends and self.ends <= self.starts:
            raise ValueError("The end must be after the start")
        self.location_text = self.location_text or None
        self.age_range = self.age_range or None
        if self.attendance_mode != "online" and not self.location_text:
            raise ValueError("Say where it happens")
        if self.attendance_mode != "in_person" and not self.online_url:
            raise ValueError("An online event needs a link to join")
        if self.registration and self.rsvp_url:
            raise ValueError("Choose one way to sign up: registration on Fergie or your own RSVP link")
        if self.registration and self.attendance_mode == "online":
            raise ValueError("Registration on Fergie is for events people come to in person")
        if self.repeat:
            first = datetime.fromisoformat(self.starts).date()
            if self.registration:
                raise ValueError("A repeating event can't take registrations on Fergie yet")
            if self.ends and datetime.fromisoformat(self.ends).date() != first:
                raise ValueError("A repeating event has to end on the day it starts")
            if not falls_on(self.repeat.rule(), first):
                raise ValueError("The first date has to be one of the days it repeats on")
            if self.repeat.until and self.repeat.until < first:
                raise ValueError("The last date can't be before the first one")
        if self.is_free:
            self.tickets = []
        return self


def stored_time(local: str | None) -> str | None:
    """Fergie wall-clock time with its offset, the same shape as the seed. Every stored time has
    one: comparing times with and without an offset would break the whole events list."""
    if not local:
        return None
    return datetime.fromisoformat(local).replace(tzinfo=ZoneInfo(settings.town_timezone)).isoformat(timespec="minutes")


def local_time(stored: str | None) -> str | None:
    if not stored:
        return None
    return datetime.fromisoformat(stored).astimezone(ZoneInfo(settings.town_timezone)).strftime("%Y-%m-%dT%H:%M")


def as_fields(body: EventIn) -> dict:
    """The validated form, in the shape events are stored in."""
    d = body.model_dump()
    d["starts"], d["ends"] = stored_time(body.starts), stored_time(body.ends)
    d["organizer"] = {k: v for k, v in d["organizer"].items() if v is not None}
    d["tickets"] = [{"name": t.name, "price": int(t.price) if t.price == int(t.price) else t.price,
                     "currency": "CAD", "availability": "in_stock"} for t in body.tickets]
    if body.attendance_mode == "online":
        d["location_text"] = None
    if body.attendance_mode == "in_person":
        d["online_url"] = None
    first = datetime.fromisoformat(body.starts).date()
    return {**{k: d[k] for k in EDITABLE}, "recurrence": body.repeat.rule(first) if body.repeat else None}


def repeat_form(rule: dict | None) -> dict | None:
    """A stored rule, back in the shape the form sends."""
    if not rule:
        return None
    return {"freq": rule.get("freq"), "by_day": rule.get("by_day") or [], "by_month_week": rule.get("by_month_week"), "until": rule.get("until")}


def as_form(e: dict) -> dict:
    """A stored event, back in the shape the form edits."""
    return {**{k: e.get(k) for k in EDITABLE}, "description": e.get("description") or "",
            "starts": local_time(e.get("starts")), "ends": local_time(e.get("ends")),
            "attendance_mode": e.get("attendance_mode") or "in_person", "is_free": bool(e.get("is_free")),
            "tickets": [{"name": t["name"], "price": t["price"]} for t in e.get("tickets") or []],
            "features": [f for f in FEATURES if f in (e.get("features") or [])],
            # Most events predate registration, so a missing setting reads as off, not as a change.
            "registration": bool(e.get("registration")), "party_max": e.get("party_max") or DEFAULT_PARTY}


def check_organizer(db: Session, organizer: dict) -> None:
    kind, ident = organizer["kind"], organizer["id"]
    if kind == "community":
        return
    found = (db.get(Business, ident) if kind == "business"
             else db.get(Record, ("groups", ident)) if kind == "group" else ident == "fergie")
    if not found:
        raise HTTPException(422, "No organizer with that id")


def venue_name(db: Session, e: dict) -> str | None:
    """The name of the place or business an event is linked to, if it is linked to one."""
    venue = e.get("venue") or {}
    if venue.get("kind") == "business":
        business = db.get(Business, venue.get("id"))
        return business.name if business else None
    town = db.get(Record, ("town", "town"))
    places = town.data.get("places", []) if town and venue.get("kind") == "place" else []
    return next((p["name"] for p in places if p["id"] == venue.get("id")), None)


def with_place(e: dict, place: str | None) -> dict:
    """Many events say where they are only through the venue link. For editing, the venue's
    name stands in as the typed place, so leaving it alone keeps the link."""
    if e.get("location_text") or e.get("attendance_mode") == "online":
        return e
    return {**e, "location_text": place}


def differences(e: dict, fields: dict, place: str | None = None) -> dict:
    """Only what really changes. Compared in the form's shape, so a saved-unchanged form changes nothing."""
    e = with_place(e, place)
    before = as_form(e)
    after = as_form({**e, **fields})
    return {k: fields[k] for k in EDITABLE if before[k] != after[k]}


def check_series(e: dict, changes: dict) -> None:
    if e.get("recurrence") and ({"starts", "ends"} & set(changes)):
        raise HTTPException(422, "This event repeats, so its dates can't be changed here yet")
    if e.get("recurrence") and changes.get("registration"):
        raise HTTPException(422, "This event repeats, so it can't take registrations on Fergie yet")


# ---- Changing ------------------------------------------------------------

def get_event(db: Session, event_id: str) -> Record:
    r = db.get(Record, ("events", event_id))
    if r is None:
        raise HTTPException(404, "No event with that id")
    return r


def now_stamp() -> str:
    return now_in_town().strftime("%Y-%m-%dT%H:%M")


def save(record: Record, data: dict, what: str, source: str, changes: list[dict] | None = None) -> None:
    """Every change bumps the version and is written to the event's history. History says whether
    an admin or an organizer supplied it, never which person."""
    data["version"] = (data.get("version") or 0) + 1
    data["last_updated"] = now_stamp()
    data.setdefault("history", []).append({"at": data["last_updated"], "what": what, "source": source, "changes": changes or []})
    record.data = data
    flag_modified(record, "data")


def apply_edit(record: Record, changes: dict, source: str, place: str | None = None) -> None:
    data = copy.deepcopy(record.data)
    was = with_place(data, place)
    log = [{"field": k, "old": was.get(k), "new": v} for k, v in changes.items()]
    moved = "starts" in changes and data.get("starts") and changes["starts"] != data["starts"]
    if moved:
        data["previous_starts"] = [*(data.get("previous_starts") or []), data["starts"]]
        data["event_status"] = "rescheduled"
    if "location_text" in changes:
        data["venue"] = None  # the old venue link would now name the wrong place
    data.update(changes)
    save(record, data, "edited", source, log)


def new_event(db: Session, event_id: str, fields: dict, source: str) -> None:
    record = Record(collection="events", id=event_id, data={})
    db.add(record)
    save(record, {"recurrence": None, **fields, "id": event_id, "venue": None, "performers": [], "parent_event_id": None,
                  "previous_starts": [], "event_status": "scheduled", "moderation_status": "approved",
                  "source": "added on the portal"}, "created", source)


def pending_items(db: Session, event_id: str | None = None) -> list[ReviewItem]:
    rows = db.scalars(select(ReviewItem).where(ReviewItem.kind == "event", ReviewItem.status == "pending")).all()
    return [r for r in rows if r.data.get("action") and (event_id is None or r.data.get("event_id") == event_id)]


def take_action(record: Record, action: str, source: str) -> dict:
    """Remove, cancel or postpone now. Returns what's needed to put it back."""
    data = copy.deepcopy(record.data)
    undo = {"event_status": data.get("event_status"), "hidden": data.get("hidden")}
    if action == "remove":
        data["hidden"] = {"state": "review" if source == "organizer" else "removed", "at": now_stamp()}
        save(record, data, "removal requested" if source == "organizer" else "removed", source)
    else:
        data["event_status"] = STATUS_ACTIONS[action]
        save(record, data, STATUS_ACTIONS[action], source,
             [{"field": "event_status", "old": undo["event_status"], "new": data["event_status"]}])
    return undo


def decide_change(db: Session, item: ReviewItem, approve: bool) -> str:
    """An admin's decision on a queued event change. Returns a short description of the effect."""
    action, event_id, d = item.data["action"], item.data.get("event_id"), item.data
    if action == "create":
        if approve:
            new_event(db, event_id, d["proposed"], "resident" if d.get("suggested") else "organizer")
        return "Event published" if approve else "Event not published"
    record = get_event(db, event_id)
    if action == "edit":
        if approve:
            if (record.data.get("version") or 0) != d.get("base_version"):
                raise HTTPException(409, "This event has changed since the edit was sent. "
                                         "Reject it and ask the organizer to send it again.")
            apply_edit(record, d["proposed"], "organizer", venue_name(db, record.data))
        return "Changes applied" if approve else "Changes not applied"

    data = copy.deepcopy(record.data)
    if action == "remove":
        if approve:
            data["hidden"] = {**(data.get("hidden") or {}), "state": "removed"}
            save(record, data, "removal confirmed", "admin")
        else:
            data["hidden"] = d["undo"].get("hidden")
            save(record, data, "restored", "admin")
        return "Removal confirmed" if approve else "Event restored"
    if not approve and data.get("event_status") == STATUS_ACTIONS[action]:
        data["event_status"] = d["undo"].get("event_status") or "scheduled"
        save(record, data, "restored", "admin")
    elif approve:
        save(record, data, f"{STATUS_ACTIONS[action]} confirmed", "admin")
    return f"{STATUS_ACTIONS[action].capitalize()} confirmed" if approve else "Event restored"
