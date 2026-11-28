"""Removed replies and comments: what their author is told, and the one appeal they get.

A removal is the review item that decided it (kind "reported_reply", status "removed"). Its
appeal is kept on the same item, in the shape the seed already uses.
"""
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import BoardPost, Record, Reply, ReviewItem
from app.services.fair import REASONS

WAITING, RESTORED, DECLINED = "appeal_pending", "restored", "declined"


def reply_items(db: Session) -> list[ReviewItem]:
    return db.scalars(select(ReviewItem).where(ReviewItem.kind == "reported_reply")
                      .order_by(ReviewItem.submitted, ReviewItem.id)).all()


def about_personal_details(item: ReviewItem) -> bool:
    d = item.data
    return "personal_info" in (d.get("reasons") or {}) or d.get("public_reason") == "personal_info"


def removal_reason(item: ReviewItem) -> str:
    """What the author is told. Never the admin's private note, and nothing about who reported it."""
    d = item.data
    recorded = d.get("decision_reason") if item.status == "removed" else None
    return d.get("removed_for") or recorded or REASONS.get(d.get("public_reason")) or "No reason was recorded."


def place(db: Session, post_id: str) -> dict:
    """The post or event a reply was on."""
    if str(post_id).startswith("evt_"):
        record = db.get(Record, ("events", post_id))
        return {"title": record.data.get("title") if record else "An event", "href": f"/events/{post_id}", "event": True}
    post = db.get(BoardPost, post_id)
    return {"title": post.data.get("title") if post else "A board post", "href": f"/board/{post_id}", "event": False}


def mine(db: Session, user_id: str) -> list[dict]:
    """The user's replies that an admin removed, one entry each."""
    by_reply: dict[str, list[ReviewItem]] = {}
    for item in reply_items(db):
        by_reply.setdefault(item.data.get("reply_id"), []).append(item)
    out = []
    for reply_id, items in by_reply.items():
        reply = db.get(Reply, reply_id)
        if reply is None or reply.data.get("author_user_id") != user_id:
            continue
        appealed = next((i for i in items if i.data.get("appeal")), None)
        removal = appealed or next((i for i in items if i.status == "removed"), None)
        # Something its author deleted wasn't taken from them.
        if removal is None or (reply.data.get("deleted_by_author") and not appealed):
            continue
        appeal = removal.data.get("appeal")
        state = None if not appeal else {WAITING: "waiting", RESTORED: "restored"}.get(appeal.get("status"), "declined")
        out.append({
            "id": removal.id, "where": place(db, removal.data.get("post_id") or reply.post_id),
            # Words removed for exposing someone aren't shown again, even to their author.
            "words": None if about_personal_details(removal) else removal.data.get("snapshot"),
            "written": reply.data.get("created"), "reason": removal_reason(removal), "decided": removal.data.get("removed_on") or removal.data.get("decided"),
            "can_appeal": appeal is None and reply.status == "removed",
            "appeal": appeal and {"state": state, "details": appeal.get("details"), "submitted": appeal.get("submitted"),
                                  "decided": appeal.get("decided"), "reason": appeal.get("reason")},
        })
    return sorted(out, key=lambda x: x["decided"] or x["written"] or "", reverse=True)
