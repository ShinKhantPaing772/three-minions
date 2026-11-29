"""Town notices and the demo reset."""
import secrets
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import require_admin
from app.db import get_db
from app.models import Record, User
from app.services.hours import now_in_town
from app.services.notice_geo import Locator
from app.services.text_search import SEARCH_MAX, plain, says_all

router = APIRouter(tags=["town"])

PUBLIC_FIELDS = ("id", "kind", "severity", "issued", "starts", "expires", "resolved", "street", "neighbourhood", "text",
                 "source", "edited")
EDITABLE = ("text", "severity", "street", "neighbourhood", "starts", "expires", "resolved")
KIND = r"^[a-z][a-z_]{1,31}$"
RECENT_SHOWN = 15
STAMP = r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$"


def _now() -> str:
    return now_in_town().strftime("%Y-%m-%dT%H:%M")


def _state(n: dict, now: str) -> str:
    """A notice with a start still ahead is "upcoming": listed, but not yet in the banner."""
    if n.get("resolved"):
        return "resolved"
    if n.get("starts") and n["starts"] > now:
        return "upcoming"
    return "expired" if n.get("expires") and n["expires"] <= now else "active"


def _public(n: dict, locator: Locator, now: str) -> dict:
    # Who edited and the old wording stay with admins: only the date of the last edit is public.
    return {k: n.get(k) for k in PUBLIC_FIELDS} | {"state": _state(n, now), "location": locator.locate(n)}


def _areas(db: Session) -> dict[str, str]:
    """Neighbourhood names by id, so a search can use the name people know."""
    town = db.get(Record, ("town", "town"))
    return {a["id"]: a["name"] for a in (town.data.get("neighbourhoods") or [])} if town else {}


@router.get("/notices")
def notices(db: Session = Depends(get_db),
            # Written this way so that Ask Fergie, which calls this directly, gets a real None.
            search: Annotated[str | None, Query(alias="q", max_length=SEARCH_MAX,
                                                description="Words to find. A search covers every notice, however old.")] = None):
    now, locator = _now(), Locator(db)
    rows = [_public(r.data, locator, now) for r in db.scalars(select(Record).where(Record.collection == "notices")).all()]
    kinds = sorted({n["kind"] for n in rows if n.get("kind")})  # every kind on record, for the admin form
    # Only what the public already sees is searched: never who edited a notice or its old wording.
    words = plain(search or "").split()
    if words:
        areas = _areas(db)
        rows = [n for n in rows if says_all(words, n.get("text"), (n.get("kind") or "").replace("_", " "), n.get("street"),
                                            areas.get(n.get("neighbourhood"), n.get("neighbourhood")), n.get("source"))]
    active = sorted((n for n in rows if n["state"] == "active"), key=lambda n: n["issued"], reverse=True)
    upcoming = sorted((n for n in rows if n["state"] == "upcoming"), key=lambda n: n["starts"])
    earlier = sorted((n for n in rows if n["state"] in ("resolved", "expired")), key=lambda n: n["issued"], reverse=True)
    # Without a search the page stays short, with the latest few. A search leaves none out.
    recent = earlier if words else earlier[:RECENT_SHOWN]
    return {"active": active, "upcoming": upcoming, "recent": recent, "kinds": kinds, "earlier_total": len(earlier)}


@router.get("/notices/{notice_id}")
def notice(notice_id: str, db: Session = Depends(get_db)):
    r = db.get(Record, ("notices", notice_id))
    if r is None:
        raise HTTPException(404, "No notice with that id")
    return _public(r.data, Locator(db), _now())


class NoticeEdit(BaseModel):
    text: str | None = Field(None, min_length=3, max_length=600)
    severity: str | None = Field(None, min_length=1, max_length=32)
    street: str | None = Field(None, max_length=80)
    neighbourhood: str | None = Field(None, max_length=64)
    starts: str | None = Field(None, pattern=STAMP)
    expires: str | None = Field(None, pattern=STAMP)
    resolved: str | None = Field(None, pattern=STAMP)


class NoticeNew(BaseModel):
    kind: str = Field(pattern=KIND)
    text: str = Field(min_length=3, max_length=600)
    severity: str = Field(min_length=1, max_length=32)
    street: str | None = Field(None, max_length=80)
    neighbourhood: str | None = Field(None, max_length=64)
    starts: str | None = Field(None, pattern=STAMP)
    expires: str | None = Field(None, pattern=STAMP)


def _check_place_and_times(db: Session, n: dict) -> None:
    """Rules every notice must meet after a change, whoever made it."""
    area = n.get("neighbourhood")
    if area is not None:
        town = db.get(Record, ("town", "town"))
        known = ({a["id"] for a in (town.data.get("neighbourhoods") or [])} if town else set()) | {"rural"}
        if area not in known:
            raise HTTPException(422, f"neighbourhood must be one of {sorted(known)}")
    begins = n.get("starts") or n.get("issued") or ""
    if n.get("expires") and n["expires"] <= begins:
        raise HTTPException(422, "A notice has to end after it takes effect")
    if n.get("resolved") and n["resolved"] < (n.get("issued") or ""):
        raise HTTPException(422, "A notice can't be resolved before it was issued")


@router.post("/admin/notices", status_code=201)
def create_notice(body: NoticeNew, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    """Admins post a notice now, or schedule one with a start time still ahead."""
    now = _now()
    nid = f"ntc_{secrets.token_hex(4)}"
    n = {"id": nid, "kind": body.kind, "severity": body.severity.strip(), "issued": now, "starts": body.starts,
         "expires": body.expires, "resolved": None, "street": (body.street or "").strip() or None,
         "neighbourhood": body.neighbourhood or None, "text": body.text.strip(), "source": "Town of Fergie (fictional)",
         "edited": None, "history": [{"at": now, "by": admin.id, "changes": {"created": [None, nid]}}]}
    if not n["text"] or not n["severity"]:
        raise HTTPException(422, "A notice needs its text and severity")
    _check_place_and_times(db, n)
    db.add(Record(collection="notices", id=nid, data=n))
    db.commit()
    return _public(n, Locator(db), now)


@router.patch("/admin/notices/{notice_id}")
def edit_notice(notice_id: str, body: NoticeEdit, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    """Only admins change a town notice. Each change is kept with who made it and when."""
    r = db.get(Record, ("notices", notice_id))
    if r is None:
        raise HTTPException(404, "No notice with that id")
    sent = {k: getattr(body, k) for k in body.model_fields_set if k in EDITABLE}
    if any(k in sent and not (sent[k] or "").strip() for k in ("text", "severity")):
        raise HTTPException(422, "A notice needs its text and severity")
    for k in ("text", "severity", "street"):
        if isinstance(sent.get(k), str):
            sent[k] = sent[k].strip() or None
    _check_place_and_times(db, {**r.data, **sent})
    changes = {k: [r.data.get(k), v] for k, v in sent.items() if r.data.get(k) != v}
    if changes:
        now = _now()
        history = [*(r.data.get("history") or []), {"at": now, "by": admin.id, "changes": changes}]
        r.data = {**r.data, **{k: v for k, (_, v) in changes.items()}, "edited": now, "history": history}
        db.commit()
    return _public(r.data, Locator(db), _now())


@router.post("/admin/reset-demo")
def reset_demo(_: object = Depends(require_admin), db: Session = Depends(get_db)):
    """Reload the Fergie seed, undoing every change made through the demo. Run before judging, never during."""
    from scripts.load_seed import main as load_seed
    # The admin check left this request's transaction open on the users table.
    # Postgres can't drop that table until it ends, so close it first.
    db.close()
    load_seed()
    return {"status": "reset"}
