"""C5: admin review queue. Nothing skips it except a verified owner's edits to their own business."""
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app.core.security import require_admin
from app.db import get_db
from app.models import BoardPost, Business, BusinessRole, Record, Reply, ReviewItem, User
from app.services import events as event_rules
from app.services.facts import apply_changes
from app.services.hours import now_in_town

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_admin)])


EVENT_REPORTS = ("correction_flag", "removal_request")  # these can be about a business or an event


def _item_out(db: Session, it: ReviewItem) -> dict:
    d = it.data
    out = {"id": it.id, "kind": it.kind, "status": it.status, "submitted": it.submitted,
           "submitted_by": it.submitted_by, "details": d.get("details"), "business_id": it.business_id,
           "proposed": d.get("proposed"), "field": d.get("field"), "snapshot": d.get("snapshot"),
           "reasons": d.get("reasons"), "decision_reason": d.get("decision_reason")}
    if it.kind == "event" and d.get("action"):
        fields = d.get("proposed") or {}
        before = d.get("before") or {}
        out |= {"action": d["action"], "urgent": bool(d.get("urgent")), "event_id": d.get("event_id"),
                "event_title": d.get("event_title"), "proposed": None,
                "preview": [{"field": k, "old": before.get(k), "new": v} for k, v in fields.items()
                            if d["action"] == "edit" or v not in (None, "", [])]}
    if it.kind == "event" and d.get("suggested"):
        out["suggested"] = True
    if it.kind == "event" and d.get("revised"):
        out |= {"revised": d["revised"], "revisions": len(d.get("revisions") or [])}
    if it.kind in EVENT_REPORTS and d.get("event_id"):
        out |= {"event_id": d["event_id"], "event_title": d.get("event_title")}
    if it.kind == "reported_reply" and str(d.get("post_id", "")).startswith("evt_"):
        out["event_id"] = d["post_id"]
        reply = db.get(Reply, d.get("reply_id"))
        if reply is not None and reply.data.get("text") != d.get("snapshot"):
            out["edited_to"] = reply.data.get("text")
    if it.business_id and (b := db.get(Business, it.business_id)):
        out["business_name"] = b.name
        out["claim_status"] = b.claim_status
        if it.kind == "claim" and b.claim_status == "verified":
            out["warning"] = "This business already has a verified owner. Approving replaces nothing; check first."
    return out


@router.get("/queue")
def queue(status: str = Query("pending", max_length=16), kind: str | None = Query(None, max_length=32),
          db: Session = Depends(get_db)):
    q = select(ReviewItem).where(ReviewItem.status == status)
    if kind:
        q = q.where(ReviewItem.kind == kind)
    items = [_item_out(db, it) for it in db.scalars(q.order_by(ReviewItem.submitted)).all()]
    if kind in (None, "board_post") and status == "pending":
        for p in db.scalars(select(BoardPost).where(BoardPost.status == "pending")).all():
            items.append({"id": f"post:{p.id}", "kind": "board_post", "status": "pending", "submitted": p.created,
                          "submitted_by": p.author_user_id, "details": p.data.get("body"),
                          "title": p.data.get("title"), "hold_reason": p.data.get("hold_reason")})
    if kind in (None, "event") and status == "pending":
        # Events that arrived already waiting, as two in the seed did.
        for r in db.scalars(select(Record).where(Record.collection == "events")).all():
            if r.data.get("moderation_status") == "pending":
                shown = event_rules.with_place(r.data, event_rules.venue_name(db, r.data))
                items.append({"id": f"event:{r.id}", "kind": "event", "status": "pending", "submitted": r.data.get("starts"),
                              "submitted_by": None, "action": "publish", "event_title": r.data.get("title"),
                              "details": r.data.get("description"), "submitted_by_name": "The events listing",
                              "preview": [{"field": k, "old": None, "new": shown[k]}
                                          for k in ("starts", "ends", "location_text", "organizer") if shown.get(k)]})
    names = {u.id: u.display_name for u in db.scalars(select(User).where(
        User.id.in_({i["submitted_by"] for i in items if i.get("submitted_by")}))).all()}
    for i in items:
        i["submitted_by_name"] = names.get(i.get("submitted_by"), i.get("submitted_by_name") or "Visitor")
    # Removals and cancellations first: people may be relying on that information right now.
    return sorted(items, key=lambda i: (not i.get("urgent"), i.get("submitted") or ""))


class DecisionIn(BaseModel):
    decision: str = Field(pattern="^(approve|reject)$")
    reason: str | None = Field(None, max_length=500)
    changes: dict | None = Field(None, description="For corrections: the fixed facts to apply")


@router.post("/queue/{item_id}/decision")
def decide(item_id: str, body: DecisionIn, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    approve = body.decision == "approve"
    if item_id.startswith("post:"):
        p = db.get(BoardPost, item_id[5:])
        if p is None or p.status != "pending":
            raise HTTPException(404, "No pending post with that id")
        p.status = "approved" if approve else "rejected"
        p.data = {**p.data, "status": p.status, "reviewed_by": admin.id,
                  "rejection_reason": None if approve else (body.reason or "Doesn't fit the board")}
        db.commit()
        return {"id": item_id, "status": p.status}

    if item_id.startswith("event:"):
        r = db.get(Record, ("events", item_id[6:]))
        if r is None or r.data.get("moderation_status") != "pending":
            raise HTTPException(404, "No pending event with that id")
        state = "approved" if approve else "rejected"
        event_rules.save(r, {**r.data, "moderation_status": state, "history": list(r.data.get("history") or [])},
                         "published" if approve else "not published", "admin")
        db.commit()
        return {"id": item_id, "status": state}

    it = db.get(ReviewItem, item_id)
    if it is None or it.status != "pending":
        raise HTTPException(404, "No pending item with that id")
    b = db.get(Business, it.business_id) if it.business_id else None
    stamp = now_in_town().strftime("%Y-%m-%d")
    effect = None
    try:
        if it.kind == "event" and it.data.get("action"):
            effect = event_rules.decide_change(db, it, approve)
        elif it.kind in EVENT_REPORTS and it.data.get("event_id"):
            # A mistake is fixed with the event's edit form, then marked here. A removal hides the event.
            if approve and it.kind == "removal_request":
                record = event_rules.get_event(db, it.data["event_id"])
                if not record.data.get("hidden"):
                    event_rules.take_action(record, "remove", "admin")
                effect = "Event removed"
        elif approve and it.kind == "claim" and b:
            b.claim_status = "verified"
            b.data = {**b.data, "claim": {"status": "verified", "owner_user_id": it.submitted_by}}
            if not db.scalar(select(BusinessRole).where(BusinessRole.user_id == it.submitted_by,
                                                        BusinessRole.business_id == b.id, BusinessRole.role == "owner")):
                db.add(BusinessRole(user_id=it.submitted_by, business_id=b.id, role="owner", since=stamp))
            if (u := db.get(User, it.submitted_by)) and "business_owner" not in (u.roles or []):
                u.roles = [*(u.roles or []), "business_owner"]
                flag_modified(u, "roles")
            effect = "Owner verified"
        elif approve and it.kind == "edit" and b:
            effect = apply_changes(db, b, it.data.get("proposed") or {}, by=it.submitted_by,
                                   source=f"suggested by a resident, approved by admin {stamp}")
        elif approve and it.kind == "correction_flag" and b and body.changes:
            effect = apply_changes(db, b, body.changes, by=admin.id, source=f"corrected by admin after a report {stamp}",
                                   allow_admin_fields=True)
        elif approve and it.kind == "removal_request" and b:
            effect = apply_changes(db, b, {"status": "closed"}, by=admin.id,
                                   source=f"marked closed by admin after a removal request {stamp}")
        elif it.kind == "reported_reply" and (r := db.get(Reply, it.data.get("reply_id"))):
            # approve = the report is right: remove the reply; reject = keep it visible
            # Keeping never brings back something its author has since deleted.
            if r.status != "deleted":  # a board reply its author deleted stays that way
                r.status = "removed" if approve or r.data.get("deleted_by_author") else "visible"
            r.data = {**r.data, "status": r.status, "removal_reason": body.reason if approve else None}
            effect = "Reply removed" if approve else "Reply kept"
    except ValueError as e:
        raise HTTPException(422, str(e))
    it.status = ("approved" if approve else "rejected") if it.kind != "reported_reply" else ("removed" if approve else "kept")
    it.reviewed_by = admin.id
    it.data = {**it.data, "decision_reason": body.reason, "decided": stamp}
    db.commit()
    return {"id": it.id, "status": it.status, "effect": effect}
