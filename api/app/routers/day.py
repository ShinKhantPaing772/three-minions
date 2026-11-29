"""A day in Fergie: a suggested visit, open to everyone. Nothing about the visitor is asked for or kept."""
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Business, Record
from app.routers import events
from app.services import day_plan
from app.services.hours import now_in_town
from app.services.recurrence import dates_between, understood

router = APIRouter(tags=["day"])

DAYS_AHEAD = 90


def _events_on(db: Session, day: date, start: str, end: str, now_stamp: str) -> list[dict]:
    """Public events on that day that haven't finished by the time the visit starts."""
    names = events._names(db)
    out = []
    for e in events._all(db):
        if not events._public(e):
            continue
        dates = dates_between(e, day, day) if understood(e.get("recurrence")) else [{"starts": e["starts"], "ends": e.get("ends")}]
        for d in dates:
            first, last = d["starts"], d.get("ends") or d["starts"]
            if not first[:10] <= day.isoformat() <= last[:10]:
                continue
            begins = first[11:16] if first[:10] == day.isoformat() else "00:00"
            finishes = last[11:16] if last[:10] == day.isoformat() else "23:59"
            if finishes < start or last[:16] < now_stamp:
                continue
            venue = events._venue(names, e.get("venue"))
            out.append({"id": e["id"], "title": e.get("title"), "starts": d["starts"], "ends": d.get("ends"),
                        "event_status": e.get("event_status"), "is_free": bool(e.get("is_free")),
                        "online": e.get("attendance_mode") == "online",
                        "place": (venue or {}).get("name") or e.get("location_text"),
                        "during_visit": begins < end and finishes >= start})
    return sorted(out, key=lambda x: (not x["during_visit"], x["starts"], x["title"] or ""))


def _notices_on(db: Session, day: date) -> list[dict]:
    """Town notices in force at some point that day, so a closure isn't a surprise."""
    out = []
    for r in db.scalars(select(Record).where(Record.collection == "notices")):
        n = r.data
        begins, until = n.get("starts") or n.get("issued") or "", n.get("expires")
        if n.get("resolved") or begins[:10] > day.isoformat() or (until and until[:10] < day.isoformat()):
            continue
        out.append({"id": n["id"], "kind": n.get("kind"), "text": n.get("text"), "street": n.get("street"),
                    "issued": n.get("issued") or ""})
    return sorted(out, key=lambda n: n["issued"], reverse=True)


@router.get("/day-plan")
def plan(
    day: date | None = Query(None, alias="date"),
    start: str = Query("10:00", pattern=r"^([01]\d|2[0-1]):[0-5]\d$"),
    hours: int = Query(5, ge=2, le=10),
    interest: list[str] = Query(["eat", "shops", "outdoors"], max_length=len(day_plan.INTERESTS)),
    by: str = Query("walk", pattern="^(walk|car)$"),
    seed: int = Query(0, ge=0, le=2**31),
    skip: list[str] = Query([], max_length=40, description="Places to leave out, for swapping a stop"),
    db: Session = Depends(get_db),
):
    unknown = [i for i in interest if i not in day_plan.INTERESTS]
    if unknown:
        raise HTTPException(422, f"Unknown interest: {', '.join(unknown)}")
    now = now_in_town()
    today = now.date()
    day = day or today
    if not today <= day <= today + timedelta(days=DAYS_AHEAD):
        raise HTTPException(422, f"Choose a day from today to {DAYS_AHEAD} days ahead")
    begins = int(start[:2]) * 60 + int(start[3:])
    # Today's plan can't start in the past.
    moved = day == today and begins < now.hour * 60 + now.minute
    if moved:
        begins = min(day_plan._up(now.hour * 60 + now.minute), day_plan.LATEST)
    town = db.get(Record, ("town", "town"))
    businesses = [b.data for b in db.scalars(select(Business).order_by(Business.id))]
    result = day_plan.build(businesses, (town.data.get("places") or []) if town else [], day=day.isoformat(),
                            start=begins, hours=hours, interests=list(dict.fromkeys(interest)), by=by, seed=seed,
                            skip=set(skip))
    started = day_plan._clock(begins)
    return {"date": day.isoformat(), "today": today.isoformat(), "last_date": (today + timedelta(days=DAYS_AHEAD)).isoformat(),
            "start": started, "start_moved": moved, "by": by,
            "interests": [{"id": k, "label": v} for k, v in day_plan.INTERESTS.items()],
            **result,
            "events": _events_on(db, day, started, result["ends"], now.strftime("%Y-%m-%dT%H:%M")),
            "notices": _notices_on(db, day)}
