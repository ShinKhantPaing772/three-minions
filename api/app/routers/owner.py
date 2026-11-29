"""Owner insights: group-level traffic for a verified owner. Businesses see the town, not people."""
from collections import Counter, defaultdict
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import is_admin, is_verified_owner, optional_user, owned_business_ids, require_signed_in
from app.db import get_db
from app.models import Activity, Business, Record, User
from app.services.ratelimit import limit
from app.services.tracking import log_event

router = APIRouter(tags=["owner"])
# A figure is published only when at least this many different people who agreed to be counted are behind
# it, and then rounded down to a multiple of STEP. Visits aren't people: one person can make many. The
# rounding makes it much harder to work out a hidden figure from the totals around it.
MIN_PEOPLE = 5
STEP = 5
WEEKS = 13
OTHER = "Other (small groups)"
EVENTS = {"search", "page_view", "contact_click", "share"}


def _published(count: int, people: set) -> int | None:
    """The count as an owner may see it, or None if too few people are behind it."""
    return count - count % STEP if len(people) >= MIN_PEOPLE and count >= MIN_PEOPLE else None


def _breakdown(counter: Counter, people: dict) -> dict:
    """Each group that may show. The rest are added together and shown only if, between them, they pass the
    same test. A visit without consent adds to a count, but never counts as a person."""
    shown, rest, rest_people = {}, 0, set()
    for k, n in counter.items():
        value = _published(n, people.get(k, set()))
        if value is None:
            rest += n
            rest_people |= people.get(k, set())
        else:
            shown[k] = value
    # Ordered by what's published, then by name, so the order says nothing about the exact counts.
    shown = dict(sorted(shown.items(), key=lambda kv: (-kv[1], kv[0])))
    if (other := _published(rest, rest_people)) is not None:
        shown[OTHER] = other
    return shown


def _followers(db: Session, business_id: str) -> int | None:
    """How many people with an open account follow this business: a total, never who, and none below MIN_PEOPLE.
    Shown only to its owner, so it never becomes a public popularity score."""
    who = {r.data.get("user_id") for r in db.scalars(select(Record).where(Record.collection == "follows"))
           if r.data.get("target_kind") == "business" and r.data.get("target_id") == business_id}
    open_accounts = {u.id for u in db.scalars(select(User).where(User.id.in_(who - {None})))
                     if (u.account_status or "active") == "active"} if who else set()
    return len(open_accounts) if len(open_accounts) >= MIN_PEOPLE else None


def _report(period: dict | None, weeks: list, totals: dict, **groups: dict) -> dict:
    return {"period": period, "weeks": weeks, "totals": totals,
            **{k: groups.get(k, {}) for k in ("contacts", "how_found", "regions", "searches")},
            "min_people": MIN_PEOPLE, "count_step": STEP,
            "privacy": f"A figure shows only when at least {MIN_PEOPLE} people who agreed to be counted are behind it, "
                       f"and is rounded down to a multiple of {STEP}. Smaller groups are added into 'Other', or left out. "
                       f"Followers are different: an exact total, shown from {MIN_PEOPLE} up."}


@router.get("/owner/businesses")
def my_businesses(user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    return [{"id": b.id, "name": b.name} for b in (db.get(Business, i) for i in owned_business_ids(db, user)) if b]


@router.get("/owner/businesses/{business_id}/insights")
def insights(business_id: str, user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    if not (is_verified_owner(db, user, business_id) or is_admin(user)):
        raise HTTPException(403, "Only the verified owner can see this business's insights")
    town = db.get(Record, ("town", "town"))
    sample_ends = town.data.get("seed_anchor_date") if town else None
    rows = db.scalars(select(Activity).where(Activity.business_id == business_id)).all()
    followers = _followers(db, business_id)
    if not rows:
        return _report(None, [], {"views": None, "contact_clicks": None, "contact_rate": None}) | {"sample_ends": sample_ends, "followers": followers}
    # Thirteen whole weeks of calendar days, ending with the latest one that has a visit.
    last = max(datetime.fromisoformat(r.timestamp) for r in rows).date()
    first = last - timedelta(days=7 * WEEKS - 1)
    weekly, week_people = Counter(), defaultdict(set)
    contacts, found, regions = Counter(), Counter(), Counter()
    people: dict[str, dict] = {"contacts": defaultdict(set), "found": defaultdict(set), "regions": defaultdict(set)}
    viewers, contactors, sessions = set(), set(), set()
    views = clicks = 0

    def count(counter: Counter, group: str, key: str, who: str | None):
        counter[key] += 1
        if who:
            people[group][key].add(who)

    for r in rows:
        day = datetime.fromisoformat(r.timestamp).date()
        if day < first:
            continue
        w = (day - first).days // 7
        who = r.visitor_id or None  # only kept with consent
        if r.event == "page_view":
            views += 1
            weekly[w] += 1
            if who:
                viewers.add(who)
                week_people[w].add(who)
            if r.referrer:
                count(found, "found", r.referrer, who)
            if r.visitor_region:
                count(regions, "regions", r.visitor_region, who)
            if r.session_id:
                sessions.add(r.session_id)
        elif r.event == "contact_click":
            clicks += 1
            if who:
                contactors.add(who)
            count(contacts, "contacts", r.action or "other", who)
    # what people searched in the same visit before opening this page
    terms, term_people = Counter(), defaultdict(set)
    if sessions:
        for s in db.scalars(select(Activity).where(Activity.event == "search", Activity.session_id.in_(sessions))).all():
            if s.query:
                terms[s.query] += 1
                if s.visitor_id:
                    term_people[s.query].add(s.visitor_id)
    shown_views, shown_clicks = _published(views, viewers), _published(clicks, contactors)
    # From the published figures only: a rate from the exact ones would give them away.
    rate = round(shown_clicks / shown_views, 2) if shown_views and shown_clicks is not None else None
    return _report(
        {"from": first.isoformat(), "to": last.isoformat()},
        [{"from": (first + timedelta(weeks=i)).isoformat(), "to": (first + timedelta(weeks=i, days=6)).isoformat(),
          "views": _published(weekly[i], week_people[i])} for i in range(WEEKS)],
        {"views": shown_views, "contact_clicks": shown_clicks, "contact_rate": rate},
        contacts=_breakdown(contacts, people["contacts"]), how_found=_breakdown(found, people["found"]),
        regions=_breakdown(regions, people["regions"]), searches=_breakdown(terms, term_people),
    ) | {"sample_ends": sample_ends, "followers": followers}


class TrackIn(BaseModel):
    event: str = Field(max_length=32)
    business_id: str | None = Field(None, max_length=80)
    action: str | None = Field(None, max_length=32)
    query: str | None = Field(None, max_length=100)
    results_count: int | None = Field(None, ge=0, le=10000)
    referrer: str | None = Field(None, max_length=32)


@router.post("/track", status_code=204)
def track(body: TrackIn, request: Request, user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    """First-party events from the browser. Identifiers are kept only with consent (see tracking.py)."""
    limit(request, "track", 120, 60)
    if body.event not in EVENTS:
        raise HTTPException(422, f"event must be one of {sorted(EVENTS)}")
    log_event(db, request, body.event, user, business_id=body.business_id, action=body.action,
              query=(body.query or "").strip().lower() or None, results_count=body.results_count,
              visitor_region="unknown")
