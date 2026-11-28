"""First-party activity log, same columns as data/seed/activity.csv.

Without consent we keep the event but drop every identifier (visitor, session, user).
Task S8 adds the consent banner that sets the X-Consent and X-Visitor headers.
"""
from datetime import datetime

from fastapi import Request
from sqlalchemy.orm import Session

from app.models import Activity, User
from app.services.hours import now_in_town


def log_event(db: Session, request: Request, event: str, user: User | None = None, **fields) -> None:
    consent = request.headers.get("x-consent", "unknown")
    identified = consent == "accepted"
    db.add(Activity(
        timestamp=now_in_town().strftime("%Y-%m-%dT%H:%M:%S"),
        session_id=request.headers.get("x-session") if identified else None,
        visitor_id=request.headers.get("x-visitor") if identified else None,
        user_id=user.id if (identified and user) else None,
        consent=consent,
        event=event,
        device="mobile" if "mobile" in request.headers.get("user-agent", "").lower() else "desktop",
        **{"referrer": request.headers.get("x-referrer-kind"), **fields},
    ))
    db.commit()
