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
MIN_PEOPLE = 5  # any bucket smaller than this is folded into "Other" or hidden
WEEKS = 13
EVENTS = {"search", "page_view", "contact_click", "share"}


def _suppress(counter: Counter, people: dict) -> dict:
    shown, other = {}, 0
    for k, n in counter.most_common():
        if len(people.get(k, ())) >= MIN_PEOPLE:
            shown[k] = n
        else:
            other += n
    if other:
        shown["Other (small groups)"] = other
    return shown


def _followers(db: Session, business_id: str) -> int | None:
    """How many people with an open account follow this business: a total, never who, and none below MIN_PEOPLE.
    Shown only to its owner, so it never becomes a public popularity score."""
    who = {r.data.get("user_id") for r in db.scalars(select(Record).where(Record.collection == "follows"))
           if r.data.get("target_kind") == "business" and r.data.get("target_id") == business_id}
    open_accounts = {u.id for u in db.scalars(select(User).where(User.id.in_(who - {None})))
                     if (u.account_status or "active") == "active"} if who else set()
    return len(open_accounts) if len(open_accounts) >= MIN_PEOPLE else None


@router.get("/owner/businesses")
def my_businesses(user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    return [{"id": b.id, "name": b.name} for b in (db.get(Business, i) for i in owned_business_ids(db, user)) if b]


@router.get("/owner/businesses/{business_id}/insights")
def insights(business_id: str, user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    if not (is_verified_owner(db, user, business_id) or is_admin(user)):
        raise HTTPException(403, "Only the verified owner can see this business's insights")
    rows = db.scalars(select(Activity).where(Activity.business_id == business_id)).all()
    followers = _followers(db, business_id)
    if not rows:
        return {"weeks": [], "totals": {}, "contacts": {}, "how_found": {}, "regions": {}, "searches": {}, "followers": followers}
    end = max(datetime.fromisoformat(r.timestamp) for r in rows)
    start = end - timedelta(weeks=WEEKS)
    weekly = [{"views": 0, "contacts": 0} for _ in range(WEEKS)]
    contacts, found, regions = Counter(), Counter(), Counter()
    people: dict[str, dict] = {"contacts": defaultdict(set), "found": defaultdict(set), "regions": defaultdict(set)}
    sessions = set()
    for r in rows:
        ts = datetime.fromisoformat(r.timestamp)
        if ts < start:
            continue
        w = min(WEEKS - 1, (ts - start).days // 7)
        who = r.visitor_id or f"anon{r.id}"
        if r.event == "page_view":
            weekly[w]["views"] += 1
            if r.referrer:
                found[r.referrer] += 1
                people["found"][r.referrer].add(who)
            if r.visitor_region:
                regions[r.visitor_region] += 1
                people["regions"][r.visitor_region].add(who)
            if r.session_id:
                sessions.add(r.session_id)
        elif r.event == "contact_click":
            weekly[w]["contacts"] += 1
            contacts[r.action or "other"] += 1
            people["contacts"][r.action or "other"].add(who)
    # what people searched in the same visit before opening this page
    terms, term_people = Counter(), defaultdict(set)
    if sessions:
        for s in db.scalars(select(Activity).where(Activity.event == "search", Activity.session_id.in_(sessions))).all():
            if s.query:
                terms[s.query] += 1
                term_people[s.query].add(s.visitor_id)
    views = sum(w["views"] for w in weekly)
    clicks = sum(w["contacts"] for w in weekly)
    return {
        "period": {"from": start.date().isoformat(), "to": end.date().isoformat()},
        "weeks": weekly,
        "totals": {"views": views, "contact_clicks": clicks, "contact_rate": round(clicks / views, 2) if views else 0},
        "contacts": _suppress(contacts, people["contacts"]),
        "how_found": _suppress(found, people["found"]),
        "regions": _suppress(regions, people["regions"]),
        "searches": _suppress(terms, term_people),
        "followers": followers,
        "privacy": f"Counts only. Groups smaller than {MIN_PEOPLE} people are folded into 'Other'.",
    }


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
