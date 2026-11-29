"""Fair decisions: shared reasons and claim checks, a waiting target, and nobody judging their own case."""
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import BoardPost, Business, BusinessRole, Record, Reply, User
from app.services.events import organiser_group_ids

# ---- Reasons -------------------------------------------------------------
# Written to be read by the person affected.

REASONS = {
    "personal_info": "It shares someone's private information",
    "attack": "It attacks or insults a person",
    "spam": "It's spam or advertising",
    "off_topic": "It doesn't belong in this space",
    "wrong_info": "The information isn't right",
    "duplicate": "It's already there",
    "unverified": "We couldn't confirm it",
    "already_right": "What's there is already right",
    "gone": "It has closed or isn't happening",
    "no_rule": "It doesn't break a rule",
    "other": "Another reason, explained in a note",
}
MIN_NOTE = 5

REMOVING_WORDS = ("personal_info", "attack", "spam", "off_topic", "wrong_info", "duplicate", "other")
KEEPING_WORDS = ("no_rule", "unverified", "other")
NEW_THINGS = ("create", "publish", "edit", "request", None)  # event changes that put new words on the site


def options(kind: str, decision: str, action: str | None = None) -> tuple[str, ...] | None:
    """The reasons a decision must pick from, or None if it needs none. A reason is needed
    whenever someone is turned down or has something taken away."""
    approve = decision == "approve"
    if kind == "reported_reply":
        return REMOVING_WORDS if approve else KEEPING_WORDS
    if kind == "appeal":
        return KEEPING_WORDS if approve else REMOVING_WORDS
    if kind == "removal_request":
        return ("gone", "duplicate", "other") if approve else ("unverified", "wrong_info", "other")
    if approve:
        return None
    if kind in ("board_post", "shoutout"):
        return REMOVING_WORDS
    if kind == "correction_flag":
        return ("already_right", "unverified", "other")
    if kind in ("claim", "creator_work", "new_business"):
        return ("unverified", "wrong_info", "duplicate", "other")
    if kind == "edit":
        return ("unverified", "wrong_info", "duplicate", "personal_info", "spam", "other")
    if kind == "event" and action not in NEW_THINGS:
        return ("wrong_info", "unverified", "other")  # turning down a cancellation or removal
    return ("unverified", "wrong_info", "duplicate", "personal_info", "attack", "spam", "off_topic", "other")


def listed(codes: tuple[str, ...] | None) -> list[dict] | None:
    return None if codes is None else [{"code": c, "label": REASONS[c]} for c in codes]


def reason_text(codes: tuple[str, ...] | None, code: str | None, note: str | None) -> str | None:
    """The reason as it will be shown. Raises ValueError if one was needed and not properly given."""
    note = (note or "").strip()
    if codes is None:
        return note or None
    if code not in codes:
        raise ValueError("Choose a reason from the list")
    if code == "other":
        if len(note) < MIN_NOTE:
            raise ValueError("Write the reason in the note")
        return note
    return f"{REASONS[code]}. {note}" if note else REASONS[code]


# ---- Checking a claim ----------------------------------------------------
# The same ways of checking for everyone. Only the method is saved: no documents, no contact details.

CLAIM_CHECKS = {
    "listed_phone": "Called the number already on the listing",
    "listed_website": "Contacted them through the website already on the listing",
    "in_person": "Visited in person",
    "registration": "Saw a business registration document",
}
_NEEDS = {"listed_phone": "phone", "listed_website": "website"}


def claim_checks(business: Business | None) -> list[dict]:
    """The ways this claim can be checked. A listed phone or website is only offered if there is one."""
    data = business.data if business else {}
    return [{"code": c, "label": label} for c, label in CLAIM_CHECKS.items() if c not in _NEEDS or data.get(_NEEDS[c])]


# ---- Waiting -------------------------------------------------------------
# How long a case should wait at most. A label only: nothing is decided or reordered by it.

REVIEW_TARGET_DAYS = 7


def overdue(submitted: str | None, now: datetime) -> bool:
    """More than the target number of full days since it was sent. `now` is the town's time."""
    if not submitted:
        return False
    sent = datetime.fromisoformat(submitted)
    return (now.replace(tzinfo=None) - sent.replace(tzinfo=None)).days > REVIEW_TARGET_DAYS


# ---- Conflicts -----------------------------------------------------------

def _part_of(db: Session, admin: User, business_id: str | None) -> bool:
    return bool(business_id) and db.scalar(select(BusinessRole).where(
        BusinessRole.user_id == admin.id, BusinessRole.business_id == business_id)) is not None


def _runs(db: Session, admin: User, organizer: dict | None) -> bool:
    kind, ident = (organizer or {}).get("kind"), (organizer or {}).get("id")
    if kind == "business":
        return _part_of(db, admin, ident)
    return kind == "group" and ident in organiser_group_ids(db, admin)


def conflict(db: Session, admin: User, *, submitted_by: str | None = None, business_id: str | None = None,
             data: dict | None = None) -> str | None:
    """Why this admin shouldn't decide a case, or None. Covers what they sent or wrote, what's on
    their own post or event, and anything about a business, event or work that's theirs."""
    d = data or {}
    why = None
    if submitted_by == admin.id:
        why = "You sent this."
    elif _part_of(db, admin, business_id):
        why = "It's about a business you're part of."
    elif _runs(db, admin, d.get("organizer")) or _runs(db, admin, (d.get("proposed") or {}).get("organizer")):
        why = "It's about an event you run."
    if why is None and d.get("reply_id"):
        reply = db.get(Reply, d["reply_id"])
        if reply is not None and reply.data.get("author_user_id") == admin.id:
            why = "You wrote this reply."
    post_id = d.get("post_id") or d.get("event_id")
    if why is None and post_id:
        if str(post_id).startswith("evt_"):
            record = db.get(Record, ("events", post_id))
            if record is not None and _runs(db, admin, record.data.get("organizer")):
                why = "It's about an event you run."
        elif (post := db.get(BoardPost, post_id)) is not None and post.author_user_id == admin.id:
            why = "It's on a post you wrote."
    if why is None and d.get("creator_id"):
        creator = db.get(Record, ("creators", d["creator_id"]))
        if creator is not None and creator.data.get("user_id") == admin.id:
            why = "It's about your own work."
    if why is None and business_id and db.get(Business, business_id) is None:
        return None
    return f"{why} Another admin needs to decide it." if why else None
