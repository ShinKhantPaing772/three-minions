"""Thanks and Helpful on replies, shoutouts and owners' updates. Board posts keep their own routes in board.py.

Pages show totals only, never who reacted. Reactions never reorder or hide anything, and there are no dislikes.
Each kind of thing takes the reactions the seed gives it: no "Me too" outside "looking for" posts. Nobody can
react to what they wrote themselves, so a count is always other people's.
"""
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import require_signed_in
from app.db import get_db
from app.models import BoardPost, Record, Reply, User
from app.services.hours import now_in_town
from app.services.ratelimit import limit

router = APIRouter(tags=["reactions"])

KINDS = {"reply": ("thanks", "helpful"), "shoutout": ("thanks",), "business_update": ("thanks", "helpful")}


def _rows(db: Session, target_kind: str) -> list[Record]:
    return [r for r in db.scalars(select(Record).where(Record.collection == "reactions"))
            if r.data.get("target_kind") == target_kind]


def counts_for(db: Session, target_kind: str, ids) -> dict[str, dict[str, int]]:
    """{id: {kind: total}} for the given things, with every allowed kind present."""
    wanted = set(ids)
    out = {i: dict.fromkeys(KINDS[target_kind], 0) for i in wanted}
    for r in _rows(db, target_kind):
        tid, kind = r.data.get("target_id"), r.data.get("kind")
        if tid in wanted and kind in out[tid]:
            out[tid][kind] += 1
    return out


def _author(db: Session, target_kind: str, target_id: str) -> str | None:
    """Who wrote it, or a 404 if it isn't something the public can see now."""
    if target_kind == "reply":
        r = db.get(Reply, target_id)
        post = db.get(BoardPost, r.post_id) if r else None
        if r is None or r.status != "visible" or post is None or post.status != "approved":
            raise HTTPException(404, "No reply with that id")
        return r.data.get("author_user_id")
    if target_kind == "shoutout":
        r = db.get(Record, ("shoutouts", target_id))
        if r is None or r.data.get("status") != "approved":
            raise HTTPException(404, "No shoutout with that id")
        return r.data.get("author_user_id")
    r = db.get(Record, ("business_updates", target_id))
    today = now_in_town().strftime("%Y-%m-%d")
    if r is None or (r.data.get("expires") and r.data["expires"][:10] < today):
        raise HTTPException(404, "No update with that id")
    return r.data.get("author_user_id")


def _check(target_kind: str, kind: str | None = None) -> None:
    if target_kind not in KINDS:
        raise HTTPException(404, "Reactions aren't taken there")
    if kind is not None and kind not in KINDS[target_kind]:
        raise HTTPException(422, f"Use one of: {', '.join(KINDS[target_kind])}")


def _mine(db: Session, user: User, target_kind: str, target_id: str) -> list[Record]:
    return [r for r in _rows(db, target_kind) if r.data.get("user_id") == user.id and r.data.get("target_id") == target_id]


@router.get("/reactions/{target_kind}/mine")
def my_reactions(target_kind: str, ids: str = Query(max_length=4000, description="Comma-separated ids"),
                 user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    """Which reactions the viewer gave each of these, so their buttons show as pressed, and which of these
    they wrote, so their own show no buttons. Only about the viewer: nothing on anyone else."""
    _check(target_kind)
    wanted = {i for i in ids.split(",") if i}
    reacted: dict[str, list[str]] = {}
    for r in _rows(db, target_kind):
        if r.data.get("user_id") == user.id and r.data.get("target_id") in wanted:
            reacted.setdefault(r.data["target_id"], []).append(r.data.get("kind"))
    own = []
    for i in sorted(wanted):
        try:
            if _author(db, target_kind, i) == user.id:
                own.append(i)
        except HTTPException:
            pass  # not public: nothing to say about it
    return {"reacted": reacted, "own": own}


@router.post("/reactions/{target_kind}/{target_id}/{kind}")
def react(target_kind: str, target_id: str, kind: str, request: Request,
          user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    _check(target_kind, kind)
    if _author(db, target_kind, target_id) == user.id:
        raise HTTPException(403, "You can't react to something you wrote")
    limit(request, "reaction", 120, 3600)
    if not any(r.data.get("kind") == kind for r in _mine(db, user, target_kind, target_id)):
        db.add(Record(collection="reactions", id=f"{user.id}:{target_kind}:{target_id}:{kind}",
                      data={"user_id": user.id, "target_kind": target_kind, "target_id": target_id, "kind": kind,
                            "created": now_in_town().strftime("%Y-%m-%dT%H:%M")}))
        db.commit()
    return counts_for(db, target_kind, [target_id])[target_id]


@router.delete("/reactions/{target_kind}/{target_id}/{kind}")
def unreact(target_kind: str, target_id: str, kind: str, user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    """Take a reaction back. Doing it twice is harmless."""
    _check(target_kind, kind)
    _author(db, target_kind, target_id)
    for r in _mine(db, user, target_kind, target_id):
        if r.data.get("kind") == kind:
            db.delete(r)
    db.commit()
    return counts_for(db, target_kind, [target_id])[target_id]
