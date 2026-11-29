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
from app.services.text_search import SEARCH_MAX, plain, says_all
from app.services.wordfilter import check_clean

from app.routers.reactions import counts_for as reaction_counts

router = APIRouter(prefix="/board", tags=["board"])
KINDS = {"general", "lost_found", "event", "looking_for", "help_offered", "road_closure"}
REACTIONS = {"thanks", "helpful", "me_too"}


def _names(db: Session, ids: set[str]) -> dict[str, str]:
    users = db.scalars(select(User).where(User.id.in_(ids))).all() if ids else []
    return {u.id: u.display_name for u in users}


def _admins(db: Session, ids: set[str]) -> set[str]:
    users = db.scalars(select(User).where(User.id.in_(ids))).all() if ids else []
    return {u.id for u in users if is_admin(u)}


def _on_board_since(p: BoardPost) -> str:
    """When the post appeared on the board. Posts approved before this was recorded keep the time they were written."""
    return p.data.get("published") or p.created


def _post_out(p: BoardPost, names: dict, admins: set[str] = frozenset()) -> dict:
    d = p.data
    return {"id": p.id, "kind": p.kind, "title": d.get("title"), "body": d.get("body"),
            "neighbourhood": d.get("neighbourhood"), "links": d.get("links") or [], "created": p.created,
            "status": p.status, "author": names.get(p.author_user_id, "A neighbour"),
            # So pages can tell a neighbour's road closure from one the town's admin posted.
            "published": d.get("published"), "from_admin": p.author_user_id in admins,
            "posting_as": d.get("posting_as"), "reply_count": d.get("reply_count", 0),
            "reaction_counts": d.get("reaction_counts") or {}}


def _says(p: BoardPost, words: list[str]) -> bool:
    """Whether every word is in the post's title or text. Who wrote it is deliberately left out, so a
    search can't be used to gather everything one neighbour has posted."""
    return says_all(words, p.data.get("title"), p.data.get("body"))


@router.get("")
def list_posts(kind: str | None = Query(None, max_length=32), neighbourhood: str | None = Query(None, max_length=64),
               limit_: int = Query(30, alias="limit", ge=1, le=100), offset: int = Query(0, ge=0),
               search: str | None = Query(None, alias="q", max_length=SEARCH_MAX,
                                          description="Words to find in a post's title or text"),
               db: Session = Depends(get_db)):
    q = select(BoardPost).where(BoardPost.status == "approved")
    if kind:
        q = q.where(BoardPost.kind == kind)
    rows = [p for p in db.scalars(q.order_by(BoardPost.created.desc(), BoardPost.id)).all()
            if not neighbourhood or p.data.get("neighbourhood") == neighbourhood]
    # Searching narrows the board without reordering it.
    if words := plain(search or "").split():
        rows = [p for p in rows if _says(p, words)]
    # Newest on the board first, so waiting for review doesn't push a post down.
    rows.sort(key=_on_board_since, reverse=True)
    page = rows[offset:offset + limit_]
    authors = {p.author_user_id for p in page if p.author_user_id}
    names, admins = _names(db, authors), _admins(db, authors)
    return {"total": len(rows), "items": [_post_out(p, names, admins) for p in page]}


@router.get("/mine")
def my_posts(user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    rows = db.scalars(select(BoardPost).where(BoardPost.author_user_id == user.id)
                      .order_by(BoardPost.created.desc())).all()
    mine = {user.id} if is_admin(user) else set()
    return [{**_post_out(p, {user.id: user.display_name}, mine), "hold_reason": p.data.get("hold_reason"),
             "rejection_reason": p.data.get("rejection_reason")} for p in rows]


@router.get("/{post_id}")
def get_post(post_id: str, viewer: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    p = db.get(BoardPost, post_id)
    if p is None or (p.status != "approved" and not is_admin(viewer)
                     and (viewer is None or viewer.id != p.author_user_id)):
        raise HTTPException(404, "No post with that id")
    rows = db.scalars(select(Reply).where(Reply.post_id == post_id, Reply.status.in_(("visible", "deleted")))).all()
    replies = [r for r in rows if r.status == "visible"]
    # A deleted reply stays as an empty placeholder only while others in its thread still answer it.
    answered = {r.data.get("parent_reply_id") for r in replies}
    gone = [r for r in rows if r.status == "deleted" and r.id in answered]
    names = _names(db, {p.author_user_id} | {r.data.get("author_user_id") for r in replies} - {None})
    out = _post_out(p, names, _admins(db, {p.author_user_id} - {None}))
    out["replies"] = sorted([*({"id": r.id, "parent_reply_id": r.data.get("parent_reply_id"),
                                "depth": r.data.get("depth") or (2 if r.data.get("parent_reply_id") else 1),
                                "author": names.get(r.data.get("author_user_id"), "A neighbour"),
                                "text": r.data.get("text"), "created": r.data.get("created"),
                                "edited": r.data.get("edited"), "deleted": False} for r in replies),
                             *({"id": r.id, "parent_reply_id": None, "depth": 1, "author": None, "text": None,
                                "created": r.data.get("created"), "edited": None, "deleted": True} for r in gone)],
                            key=lambda r: r["created"] or "")
    totals = reaction_counts(db, "reply", [r.id for r in replies])
    for r in out["replies"]:
        r["reactions"] = totals.get(r["id"]) if not r["deleted"] else None
    return out


@router.get("/{post_id}/replies/mine")
def my_replies(post_id: str, user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    """Ids of the viewer's own visible replies on a post, so the page can offer Edit. Ids only, no user data."""
    rows = db.scalars(select(Reply).where(Reply.post_id == post_id, Reply.status == "visible")).all()
    return {"reply_ids": [r.id for r in rows if r.data.get("author_user_id") == user.id]}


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


class ReplyEditIn(BaseModel):
    text: str = Field(min_length=1, max_length=1500)


@router.post("/{post_id}/replies", status_code=201)
def reply(post_id: str, body: ReplyIn, request: Request, user: User = Depends(require_signed_in),
          db: Session = Depends(get_db)):
    limit(request, "reply", 20, 3600)
    p = db.get(BoardPost, post_id)
    if p is None or p.status != "approved":
        raise HTTPException(404, "No post with that id")
    text = body.text.strip()
    if not text:
        raise HTTPException(422, "Write something before you reply")
    check_clean(text, "reply")
    parent_id, depth = None, 1
    if body.parent_reply_id:
        parent = db.get(Reply, body.parent_reply_id)
        if parent is None or parent.post_id != post_id or parent.status != "visible":
            raise HTTPException(422, "The reply you're answering isn't on this post")
        # Threads go two levels deep. Answering a second-level reply joins the same thread.
        parent_id = parent.data.get("parent_reply_id") or parent.id
        depth = 2
    rid = f"rep_{secrets.token_hex(4)}"
    db.add(Reply(id=rid, post_id=post_id, status="visible", data={
        "id": rid, "post_id": post_id, "parent_reply_id": parent_id, "depth": depth, "author_user_id": user.id,
        "created": now_in_town().strftime("%Y-%m-%dT%H:%M"), "text": text, "status": "visible", "edited": None}))
    p.data = {**p.data, "reply_count": (p.data.get("reply_count") or 0) + 1}
    db.commit()
    return {"id": rid, "parent_reply_id": parent_id, "depth": depth}


@router.patch("/replies/{reply_id}")
def edit_reply(reply_id: str, body: ReplyEditIn, request: Request, user: User = Depends(require_signed_in),
               db: Session = Depends(get_db)):
    """Authors can fix their own visible replies. Old text is kept for admins; reports keep their own snapshot."""
    limit(request, "reply_edit", 30, 3600)
    r = db.get(Reply, reply_id)
    if r is None or r.status in ("removed", "deleted"):
        raise HTTPException(404, "No reply with that id")
    if r.data.get("author_user_id") != user.id:
        raise HTTPException(403, "You can only edit your own replies")
    if r.status != "visible":
        raise HTTPException(409, "This reply is waiting for review and can't be edited")
    text = body.text.strip()
    if not text:
        raise HTTPException(422, "A reply can't be empty")
    check_clean(text, "reply")
    now = now_in_town().strftime("%Y-%m-%dT%H:%M")
    if text != r.data.get("text"):
        history = [*(r.data.get("history") or []), {"text": r.data.get("text"), "until": now}]
        r.data = {**r.data, "text": text, "edited": now, "history": history}
        db.commit()
    return {"id": r.id, "text": r.data.get("text"), "edited": r.data.get("edited")}


def _my_reactions(db: Session, user_id: str, post_id: str) -> list[Record]:
    """The user's reactions on a post. Seed rows and new rows use different ids, so match on the data."""
    rows = db.scalars(select(Record).where(Record.collection == "reactions")).all()
    return [r for r in rows if r.data.get("user_id") == user_id and r.data.get("target_kind") == "post"
            and r.data.get("target_id") == post_id]


def _reactable(db: Session, post_id: str, kind: str) -> BoardPost:
    if kind not in REACTIONS:
        raise HTTPException(422, f"Use one of {sorted(REACTIONS)}")
    p = db.get(BoardPost, post_id)
    if p is None or p.status != "approved":
        raise HTTPException(404, "No post with that id")
    return p


@router.get("/{post_id}/reactions/mine")
def my_reactions(post_id: str, user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    """Which reactions the viewer has given this post, so the buttons can show as pressed, and whether
    it's their own post, which shows its totals without buttons."""
    p = db.get(BoardPost, post_id)
    return {"kinds": sorted({r.data.get("kind") for r in _my_reactions(db, user.id, post_id)}),
            "own": bool(p and p.author_user_id == user.id)}


@router.post("/{post_id}/reactions/{kind}")
def react(post_id: str, kind: str, user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    p = _reactable(db, post_id, kind)
    # As for replies, shoutouts and owners' updates: a post's totals are always other people's.
    if p.author_user_id == user.id:
        raise HTTPException(403, "You can't react to your own post")
    if not any(r.data.get("kind") == kind for r in _my_reactions(db, user.id, post_id)):
        db.add(Record(collection="reactions", id=f"{user.id}:{post_id}:{kind}",
                      data={"user_id": user.id, "target_kind": "post", "target_id": post_id, "kind": kind,
                            "created": now_in_town().strftime("%Y-%m-%dT%H:%M")}))
        counts = dict(p.data.get("reaction_counts") or {})
        counts[kind] = counts.get(kind, 0) + 1
        p.data = {**p.data, "reaction_counts": counts}
        db.commit()
    return p.data.get("reaction_counts") or {}


@router.delete("/{post_id}/reactions/{kind}")
def unreact(post_id: str, kind: str, user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    """Take a reaction back. Doing it twice is harmless."""
    p = _reactable(db, post_id, kind)
    mine = [r for r in _my_reactions(db, user.id, post_id) if r.data.get("kind") == kind]
    if mine:
        for r in mine:
            db.delete(r)
        counts = dict(p.data.get("reaction_counts") or {})
        counts[kind] = max(counts.get(kind, 0) - len(mine), 0)
        p.data = {**p.data, "reaction_counts": counts}
        db.commit()
    return p.data.get("reaction_counts") or {}


@router.delete("/replies/{reply_id}")
def delete_reply(reply_id: str, request: Request, user: User = Depends(require_signed_in),
                 db: Session = Depends(get_db)):
    """Authors can delete their own replies. The text is wiped; a report already filed keeps its own snapshot."""
    limit(request, "reply_delete", 30, 3600)
    r = db.get(Reply, reply_id)
    if r is None or r.status in ("removed", "deleted"):
        raise HTTPException(404, "No reply with that id")
    if r.data.get("author_user_id") != user.id:
        raise HTTPException(403, "You can only delete your own replies")
    was_visible = r.status == "visible"
    r.status = "deleted"
    r.data = {**r.data, "status": "deleted", "text": None, "history": [],
              "deleted": now_in_town().strftime("%Y-%m-%dT%H:%M")}
    p = db.get(BoardPost, r.post_id)
    if p is not None and was_visible:
        p.data = {**p.data, "reply_count": max((p.data.get("reply_count") or 1) - 1, 0)}
    db.commit()
    return {"id": r.id, "status": "deleted"}


class ReportIn(BaseModel):
    reason: str = Field(max_length=32)  # personal_info | unkind | spam | other
    details: str | None = Field(None, max_length=500)


@router.post("/replies/{reply_id}/report", status_code=202)
def report_reply(reply_id: str, body: ReportIn, request: Request, user: User = Depends(require_signed_in),
                 db: Session = Depends(get_db)):
    limit(request, "report", 20, 3600)
    r = db.get(Reply, reply_id)
    if r is None or r.status in ("removed", "deleted"):
        raise HTTPException(404, "No reply with that id")
    if body.reason == "personal_info":
        r.status = "hidden_pending_review"  # hide at once: personal details shouldn't wait for an admin
    db.add(ReviewItem(id=f"rq_{secrets.token_hex(4)}", kind="reported_reply", status="pending", business_id=None,
                      submitted_by=user.id, submitted=now_in_town().strftime("%Y-%m-%dT%H:%M"),
                      data={"reply_id": reply_id, "post_id": r.post_id, "reasons": {body.reason: 1},
                            "snapshot": r.data.get("text"), "details": body.details}))
    db.commit()
    return {"status": "pending", "message": "Thanks. An admin will review this reply."}
