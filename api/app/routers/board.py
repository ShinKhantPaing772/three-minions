"""C4: community board. New posts wait for review; only approved posts are public."""
import secrets

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import is_admin, optional_user, require_signed_in
from app.db import get_db
from app.models import BoardPost, Record, Reply, ReviewItem, User
from app.services.hours import now_in_town
from app.services.ratelimit import limit

router = APIRouter(prefix="/board", tags=["board"])
KINDS = {"general", "lost_found", "event", "looking_for", "help_offered", "road_closure"}
REACTIONS = {"thanks", "helpful", "me_too"}


def _names(db: Session, ids: set[str]) -> dict[str, str]:
    users = db.scalars(select(User).where(User.id.in_(ids))).all() if ids else []
    return {u.id: u.display_name for u in users}


def _post_out(p: BoardPost, names: dict) -> dict:
    d = p.data
    return {"id": p.id, "kind": p.kind, "title": d.get("title"), "body": d.get("body"),
            "neighbourhood": d.get("neighbourhood"), "links": d.get("links") or [], "created": p.created,
            "status": p.status, "author": names.get(p.author_user_id, "A neighbour"),
            "posting_as": d.get("posting_as"), "reply_count": d.get("reply_count", 0),
            "reaction_counts": d.get("reaction_counts") or {}}


@router.get("")
def list_posts(kind: str | None = Query(None, max_length=32), neighbourhood: str | None = Query(None, max_length=64),
               limit_: int = Query(30, alias="limit", ge=1, le=100), offset: int = Query(0, ge=0),
               db: Session = Depends(get_db)):
    q = select(BoardPost).where(BoardPost.status == "approved")
    if kind:
        q = q.where(BoardPost.kind == kind)
    rows = [p for p in db.scalars(q.order_by(BoardPost.created.desc())).all()
            if not neighbourhood or p.data.get("neighbourhood") == neighbourhood]
    page = rows[offset:offset + limit_]
    names = _names(db, {p.author_user_id for p in page if p.author_user_id})
    return {"total": len(rows), "items": [_post_out(p, names) for p in page]}


@router.get("/mine")
def my_posts(user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    rows = db.scalars(select(BoardPost).where(BoardPost.author_user_id == user.id)
                      .order_by(BoardPost.created.desc())).all()
    return [{**_post_out(p, {user.id: user.display_name}), "hold_reason": p.data.get("hold_reason"),
             "rejection_reason": p.data.get("rejection_reason")} for p in rows]


@router.get("/{post_id}")
def get_post(post_id: str, viewer: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    p = db.get(BoardPost, post_id)
    if p is None or (p.status != "approved" and not is_admin(viewer)
                     and (viewer is None or viewer.id != p.author_user_id)):
        raise HTTPException(404, "No post with that id")
    replies = db.scalars(select(Reply).where(Reply.post_id == post_id, Reply.status == "visible")).all()
    names = _names(db, {p.author_user_id} | {r.data.get("author_user_id") for r in replies} - {None})
    out = _post_out(p, names)
    out["replies"] = sorted(({"id": r.id, "parent_reply_id": r.data.get("parent_reply_id"),
                              "author": names.get(r.data.get("author_user_id"), "A neighbour"),
                              "text": r.data.get("text"), "created": r.data.get("created")} for r in replies),
                            key=lambda r: r["created"] or "")
    return out


class PostIn(BaseModel):
    kind: str = Field(max_length=32)
    title: str = Field(min_length=3, max_length=120)
    body: str = Field(min_length=3, max_length=3000)
    neighbourhood: str | None = Field(None, max_length=64)


@router.post("", status_code=201)
def create_post(body: PostIn, request: Request, user: User = Depends(require_signed_in),
                db: Session = Depends(get_db)):
    limit(request, "post", 5, 3600)
    if body.kind not in KINDS:
        raise HTTPException(422, f"kind must be one of {sorted(KINDS)}")
    pid = f"post_{secrets.token_hex(4)}"
    now = now_in_town().strftime("%Y-%m-%dT%H:%M")
    db.add(BoardPost(id=pid, author_user_id=user.id, kind=body.kind, status="pending", created=now, data={
        "id": pid, "author_user_id": user.id, "posting_as": None, "kind": body.kind, "title": body.title.strip(),
        "body": body.body.strip(), "neighbourhood": body.neighbourhood, "links": [], "created": now,
        "status": "pending", "hold_reason": "new_post", "reviewed_by": None, "rejection_reason": None,
        "reply_count": 0, "reaction_counts": {}}))
    db.commit()
    return {"id": pid, "status": "pending", "message": "Thanks. Your post will appear once an admin approves it."}


class ReplyIn(BaseModel):
    text: str = Field(min_length=1, max_length=1500)
    parent_reply_id: str | None = Field(None, max_length=64)


@router.post("/{post_id}/replies", status_code=201)
def reply(post_id: str, body: ReplyIn, request: Request, user: User = Depends(require_signed_in),
          db: Session = Depends(get_db)):
    limit(request, "reply", 20, 3600)
    p = db.get(BoardPost, post_id)
    if p is None or p.status != "approved":
        raise HTTPException(404, "No post with that id")
    rid = f"rep_{secrets.token_hex(4)}"
    db.add(Reply(id=rid, post_id=post_id, status="visible", data={
        "id": rid, "post_id": post_id, "parent_reply_id": body.parent_reply_id, "author_user_id": user.id,
        "created": now_in_town().strftime("%Y-%m-%dT%H:%M"), "text": body.text.strip(), "status": "visible"}))
    p.data = {**p.data, "reply_count": (p.data.get("reply_count") or 0) + 1}
    db.commit()
    return {"id": rid}


@router.post("/{post_id}/reactions/{kind}")
def react(post_id: str, kind: str, user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    if kind not in REACTIONS:
        raise HTTPException(422, f"Use one of {sorted(REACTIONS)}")
    p = db.get(BoardPost, post_id)
    if p is None or p.status != "approved":
        raise HTTPException(404, "No post with that id")
    rid = f"{user.id}:{post_id}:{kind}"
    if db.get(Record, ("reactions", rid)) is None:
        db.add(Record(collection="reactions", id=rid,
                      data={"user_id": user.id, "target_kind": "post", "target_id": post_id, "kind": kind}))
        counts = dict(p.data.get("reaction_counts") or {})
        counts[kind] = counts.get(kind, 0) + 1
        p.data = {**p.data, "reaction_counts": counts}
        db.commit()
    return p.data["reaction_counts"]


class ReportIn(BaseModel):
    reason: str = Field(max_length=32)  # personal_info | unkind | spam | other
    details: str | None = Field(None, max_length=500)


@router.post("/replies/{reply_id}/report", status_code=202)
def report_reply(reply_id: str, body: ReportIn, request: Request, user: User = Depends(require_signed_in),
                 db: Session = Depends(get_db)):
    limit(request, "report", 20, 3600)
    r = db.get(Reply, reply_id)
    if r is None:
        raise HTTPException(404, "No reply with that id")
    if body.reason == "personal_info":
        r.status = "hidden_pending_review"  # hide at once: personal details shouldn't wait for an admin
    db.add(ReviewItem(id=f"rq_{secrets.token_hex(4)}", kind="reported_reply", status="pending", business_id=None,
                      submitted_by=user.id, submitted=now_in_town().strftime("%Y-%m-%dT%H:%M"),
                      data={"reply_id": reply_id, "post_id": r.post_id, "reasons": {body.reason: 1},
                            "snapshot": r.data.get("text"), "details": body.details}))
    db.commit()
    return {"status": "pending", "message": "Thanks. An admin will review this reply."}
