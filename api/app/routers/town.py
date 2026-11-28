"""Town notices and the demo reset."""
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import require_admin
from app.db import get_db
from app.models import Record
from app.services.hours import now_in_town

router = APIRouter(tags=["town"])


@router.get("/notices")
def notices(db: Session = Depends(get_db)):
    now = now_in_town().strftime("%Y-%m-%dT%H:%M")
    rows = [r.data for r in db.scalars(select(Record).where(Record.collection == "notices")).all()]
    active = [n for n in rows if not n.get("resolved") and (not n.get("expires") or n["expires"] > now)]
    recent = sorted((n for n in rows if n not in active), key=lambda n: n["issued"], reverse=True)[:15]
    return {"active": sorted(active, key=lambda n: n["issued"], reverse=True), "recent": recent}


@router.get("/notices/{notice_id}")
def notice(notice_id: str, db: Session = Depends(get_db)):
    r = db.get(Record, ("notices", notice_id))
    if r is None:
        raise HTTPException(404, "No notice with that id")
    n, now = r.data, now_in_town().strftime("%Y-%m-%dT%H:%M")
    state = "resolved" if n.get("resolved") else "expired" if n.get("expires") and n["expires"] <= now else "active"
    fields = ("id", "kind", "severity", "issued", "expires", "resolved", "street", "neighbourhood", "text", "source")
    return {k: n.get(k) for k in fields} | {"state": state}


@router.post("/admin/reset-demo")
def reset_demo(_: object = Depends(require_admin), db: Session = Depends(get_db)):
    """Reload the Fergie seed, undoing every change made through the demo. Run before judging, never during."""
    from scripts.load_seed import main as load_seed
    # The admin check left this request's transaction open on the users table.
    # Postgres can't drop that table until it ends, so close it first.
    db.close()
    load_seed()
    return {"status": "reset"}
