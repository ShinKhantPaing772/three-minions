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
from app.services import appeals, fair, new_business, review_context
from app.routers import shoutouts as shoutout_rules
from app.services.facts import apply_changes
from app.services.hours import now_in_town

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_admin)])


EVENT_REPORTS = ("correction_flag", "removal_request")  # these can be about a business or an event


def _item_out(db: Session, it: ReviewItem) -> dict:
    d = it.data
    out = {"id": it.id, "kind": it.kind, "status": it.status, "submitted": it.submitted,
           "submitted_by": it.submitted_by, "details": d.get("details"), "business_id": it.business_id,
           "proposed": d.get("proposed"), "field": d.get("field"), "snapshot": d.get("snapshot"),
           "reasons": d.get("reasons"), "decision_reason": d.get("decision_reason"), "checked_how": d.get("checked_how")}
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
    if it.kind == "reported_reply":
        out["context"] = review_context.reply_context(db, it)
        # Personal details can hurt someone while they wait, so these go to the top.
        out["urgent"] = "personal_info" in (d.get("reasons") or {})
    elif it.kind == "creator_work":
        out["context"] = review_context.creator_context(db, it)
    elif it.kind == "new_business":
        out["context"] = review_context.new_business_context(db, it)
    elif it.kind in EVENT_REPORTS and d.get("event_id"):
        out["context"] = review_context.event_report_context(db.get(Record, ("events", d["event_id"])))
    elif it.kind != "event" and it.business_id and (about := db.get(Business, it.business_id)):
        out["context"] = review_context.business_context(db, it, about)
    if it.business_id and (b := db.get(Business, it.business_id)):
        out["business_name"] = b.name
        out["claim_status"] = b.claim_status
        if it.kind == "claim" and b.claim_status == "verified":
            out["warning"] = "This business already has a verified owner. Approving replaces nothing; check first."
    if it.kind == "new_business" and not it.business_id:
        p = d.get("proposed") or {}
        out["business_name"] = p.get("name")
        # Shown by name, as the sender chose them.
        out["proposed"] = {**p, "category": new_business.categories(db).get(p.get("category"), p.get("category")),
                           "neighbourhood": new_business.neighbourhoods(db).get(p.get("neighbourhood"), p.get("neighbourhood"))}
        if p.get("name") and (same := new_business.already_listed(db, p["name"])):
            out["warning"] = f"A business called {same.name} is already listed. Check it isn't the same one."
    if it.kind == "reported_reply" and it.submitted_by is None and d.get("removed_by"):
        out["submitted_by_name"] = "An admin, without a report"
    if it.status != "pending":
        _archived(db, it, out)
    return out


# Things that put new words on the site. Turned down, those words were never public.
NEW_EVENT = ("create", "publish", "request", None)


def _archived(db: Session, it: ReviewItem, out: dict) -> None:
    """What was decided. The archive can be browsed by anyone with admin access, so it doesn't
    repeat what was kept off the site: removed personal details, anything turned down before it
    was ever public, and what someone wrote to prove a claim, which can hold contact details."""
    d = it.data
    reviewer = db.get(User, it.reviewed_by) if it.reviewed_by else None
    appeal_waiting = (d.get("appeal") or {}).get("status") == "appeal_pending"
    out |= {"decided": d.get("decided"), "decided_by": reviewer.display_name if reviewer else None,
            "appeal_waiting": appeal_waiting, "warning": None}
    if it.kind != "reported_reply":
        # The comparison facts describe things as they are now, not as they were when decided.
        out["context"] = None
    if it.status == "removed" and appeals.about_personal_details(it):
        out |= {"withheld": "personal_info", "snapshot": None, "edited_to": None}
    new_event = it.kind == "event" and d.get("action") in NEW_EVENT
    if it.status == "rejected" and (it.kind == "edit" or new_event or (it.kind == "event" and d.get("action") == "edit")):
        out |= {"withheld": "turned_down", "details": None, "proposed": None, "preview": []}
        if new_event:
            out["event_title"] = None
    # Older records hold the admin's own note on how a claim was checked. Ones decided on
    # this site hold the claimant's words.
    if it.kind == "claim" and d.get("decided"):
        out |= {"withheld": "claim", "details": None}
    # A new listing's proof can hold contact details too. Turned down, its facts were never public.
    if it.kind == "new_business" and d.get("decided"):
        out |= {"withheld": "claim", "details": None}
        if it.status == "rejected":
            out |= {"withheld": "turned_down", "proposed": None, "business_name": None}


def _decided_posts(db: Session) -> list[dict]:
    items = []
    for p in db.scalars(select(BoardPost).where(BoardPost.status.in_(("approved", "rejected")))).all():
        d = p.data
        if not d.get("reviewed_by"):
            continue
        shown = p.status == "approved"
        reviewer = db.get(User, d["reviewed_by"])
        items.append({"id": f"post:{p.id}", "kind": "board_post", "status": p.status, "submitted": p.created,
                      "submitted_by": p.author_user_id, "decided": d.get("decided"),
                      "decided_by": reviewer.display_name if reviewer else None,
                      "decision_reason": d.get("rejection_reason"),
                      "title": d.get("title") if shown else None, "details": d.get("body") if shown else None,
                      "withheld": None if shown else "turned_down", "post_id": p.id if shown else None})
    return items


def _shoutout_item(db: Session, r: Record) -> dict:
    d = r.data
    b = db.get(Business, d.get("business_id"))
    return {"id": f"shoutout:{r.id}", "kind": "shoutout", "status": d.get("status"), "submitted": d.get("created"),
            "submitted_by": d.get("author_user_id"), "details": d.get("text"), "business_id": d.get("business_id"),
            "business_name": b.name if b else None,
            "context": review_context.shoutout_context(db, d) if d.get("status") == "pending" else None}


def _decided_shoutouts(db: Session) -> list[dict]:
    """Shoutouts decided on this site. One turned down was never public, so its words aren't repeated."""
    items = []
    for r in shoutout_rules.all_shoutouts(db):
        d = r.data
        if not d.get("reviewed_by"):
            continue
        reviewer = db.get(User, d["reviewed_by"])
        item = _shoutout_item(db, r) | {"decided": d.get("decided"), "decided_by": reviewer.display_name if reviewer else None,
                                        "decision_reason": d.get("decision_reason")}
        if d.get("status") == "rejected":
            item |= {"details": None, "withheld": "turned_down"}
        items.append(item)
    return items


def _decided_listing_events(db: Session) -> list[dict]:
    """Events that came with the listing and were decided here."""
    items = []
    for r in db.scalars(select(Record).where(Record.collection == "events")).all():
        review = r.data.get("review")
        if not review:
            continue
        shown = review["status"] == "approved"
        reviewer = db.get(User, review.get("by"))
        items.append({"id": f"event:{r.id}", "kind": "event", "action": "publish", "status": review["status"],
                      "submitted": review["decided"], "submitted_by": None, "submitted_by_name": "The events listing",
                      "decided": review["decided"], "decided_by": reviewer.display_name if reviewer else None,
                      "decision_reason": review.get("reason"), "event_title": r.data.get("title") if shown else None,
                      "event_id": r.id if shown else None, "details": r.data.get("description") if shown else None,
                      "withheld": None if shown else "turned_down"})
    return items


def _appeal_item(db: Session, it: ReviewItem, admin: User) -> dict | None:
    """An appeal as a queue item: waiting, or answered."""
    appeal = it.data.get("appeal")
    reply = db.get(Reply, it.data.get("reply_id"))
    if not appeal or reply is None:
        return None
    waiting = appeal.get("status") == appeals.WAITING
    restored = appeal.get("status") == appeals.RESTORED
    personal = appeals.about_personal_details(it)
    # Restored words are public again. Otherwise personal details stay out of lists.
    hide = personal and not restored
    context = review_context.reply_context(db, it)
    remover = db.get(User, it.data.get("removed_by") or it.reviewed_by) if (it.data.get("removed_by") or it.reviewed_by) else None
    context["facts"] = [review_context.fact("Why it was removed", appeals.removal_reason(it)),
                        review_context.fact("Removed by", remover.display_name if remover else None), *context["facts"]]
    out = {"id": f"appeal:{it.id}", "kind": "appeal", "status": "pending" if waiting else "approved" if restored else "rejected",
           "submitted": appeal.get("submitted"), "submitted_by": reply.data.get("author_user_id"),
           "details": None if hide and not waiting else appeal.get("details"),
           "snapshot": None if hide else it.data.get("snapshot"), "withheld": "personal_info" if hide else None}
    if waiting:
        # The admin can ask to see hidden words, because they can't judge them unseen.
        out |= {"context": context, "can_reveal": hide,
                "note": "You made the original decision. If another admin can answer this, let them."
                if remover and remover.id == admin.id else None}
    else:
        reviewer = db.get(User, appeal.get("by")) if appeal.get("by") else None
        out |= {"context": {"link": context.get("link")}, "decided": appeal.get("decided"),
                "decided_by": reviewer.display_name if reviewer else None, "decision_reason": appeal.get("reason")}
    return out


def _case(db: Session, item_id: str) -> dict:
    """The parts of a case that show whose it is."""
    if item_id.startswith("post:"):
        p = db.get(BoardPost, item_id[5:])
        return {"submitted_by": p.author_user_id if p else None, "data": {}}
    if item_id.startswith("event:"):
        r = db.get(Record, ("events", item_id[6:]))
        return {"data": {"organizer": r.data.get("organizer")} if r else {}}
    if item_id.startswith("shoutout:"):
        r = db.get(Record, ("shoutouts", item_id[9:]))
        return {"submitted_by": r.data.get("author_user_id"), "business_id": r.data.get("business_id"), "data": {}} if r else {"data": {}}
    if item_id.startswith("appeal:"):
        it = db.get(ReviewItem, item_id[7:])
        reply = db.get(Reply, it.data.get("reply_id")) if it else None
        return {"submitted_by": reply.data.get("author_user_id") if reply else None,
                "data": {"reply_id": it.data.get("reply_id"), "post_id": it.data.get("post_id")} if it else {}}
    it = db.get(ReviewItem, item_id)
    return {"submitted_by": it.submitted_by, "business_id": it.business_id, "data": it.data} if it else {"data": {}}


def _action(db: Session, item_id: str) -> tuple[str | None, str | None]:
    """The case's kind, and for an event change, what it asks for."""
    for prefix, kind, action in (("post:", "board_post", None), ("event:", "event", "publish"), ("appeal:", "appeal", None),
                                 ("shoutout:", "shoutout", None)):
        if item_id.startswith(prefix):
            return kind, action
    it = db.get(ReviewItem, item_id)
    return (it.kind, it.data.get("action")) if it else (None, None)


@router.get("/removal-reasons")
def removal_reasons():
    """For removing a comment straight from its page."""
    return fair.listed(fair.options("reported_reply", "approve"))


@router.get("/appeals/{item_id}/words")
def appeal_words(item_id: str, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    """The removed words behind a waiting appeal, sent only when an admin asks for them."""
    it = db.get(ReviewItem, item_id)
    if it is None or (it.data.get("appeal") or {}).get("status") != appeals.WAITING:
        raise HTTPException(404, "No waiting appeal with that id")
    if why := fair.conflict(db, admin, **_case(db, f"appeal:{item_id}")):
        raise HTTPException(403, why)
    return {"words": it.data.get("snapshot")}


@router.get("/queue")
def queue(status: str = Query("pending", max_length=16), kind: str | None = Query(None, max_length=32),
          admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    # "decided" is everything that has had an answer, whatever the answer was.
    q = select(ReviewItem).where(ReviewItem.status != "pending" if status == "decided" else ReviewItem.status == status)
    if kind:
        q = q.where(ReviewItem.kind == kind)
    items = [_item_out(db, it) for it in db.scalars(q.order_by(ReviewItem.submitted)).all()]
    if kind in (None, "board_post") and status == "pending":
        for p in db.scalars(select(BoardPost).where(BoardPost.status == "pending")).all():
            items.append({"id": f"post:{p.id}", "kind": "board_post", "status": "pending", "submitted": p.created,
                          "submitted_by": p.author_user_id, "details": p.data.get("body"),
                          "title": p.data.get("title"), "hold_reason": p.data.get("hold_reason"),
                          "context": {"facts": review_context.post_context(db, p)}})
    if kind in (None, "shoutout") and status == "pending":
        for r in shoutout_rules.all_shoutouts(db):
            if r.data.get("status") == "pending":
                items.append(_shoutout_item(db, r))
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
    if kind in (None, "appeal") and status in ("pending", "decided"):
        for it in appeals.reply_items(db):
            entry = _appeal_item(db, it, admin)
            if entry and (entry["status"] == "pending") == (status == "pending"):
                items.append(entry)
    if status == "pending":
        for i in items:
            action = i.get("action")
            i["conflict"] = fair.conflict(db, admin, **_case(db, i["id"]))
            i["reason_options"] = {d: fair.listed(fair.options(i["kind"], d, action)) for d in ("approve", "reject")}
            # Events that came with the listing have no sent date; their "submitted" is when they start.
            i["overdue"] = not i["id"].startswith("event:") and fair.overdue(i.get("submitted"), now_in_town())
            i["target_days"] = fair.REVIEW_TARGET_DAYS
            if i["kind"] == "claim":
                i["check_options"] = fair.claim_checks(db.get(Business, i.get("business_id")))
    if status == "decided":
        if kind in (None, "board_post"):
            items += _decided_posts(db)
        if kind in (None, "event"):
            items += _decided_listing_events(db)
        if kind in (None, "shoutout"):
            items += _decided_shoutouts(db)
    names = {u.id: u.display_name for u in db.scalars(select(User).where(
        User.id.in_({i["submitted_by"] for i in items if i.get("submitted_by")}))).all()}
    for i in items:
        i["submitted_by_name"] = names.get(i.get("submitted_by"), i.get("submitted_by_name") or "Visitor")
    if status != "pending":
        # The archive reads newest first. Older records have no decision date, only a sent one.
        return sorted(items, key=lambda i: (i.get("decided") or i.get("submitted") or "", i["id"]), reverse=True)
    # Removals and cancellations first: people may be relying on that information right now.
    return sorted(items, key=lambda i: (not i.get("urgent"), i.get("submitted") or ""))


class DecisionIn(BaseModel):
    decision: str = Field(pattern="^(approve|reject)$")
    reason_code: str | None = Field(None, max_length=32, description="From the shared list; needed to turn down or remove")
    reason: str | None = Field(None, max_length=500, description="A note shown with the reason")
    check: str | None = Field(None, max_length=32, description="Needed to verify a claim: how ownership was checked")
    changes: dict | None = Field(None, description="For corrections: the fixed facts to apply")


@router.post("/queue/{item_id}/decision")
def decide(item_id: str, body: DecisionIn, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    approve = body.decision == "approve"
    kind, action = _action(db, item_id)
    if kind is None:
        raise HTTPException(404, "No pending item with that id")
    if why := fair.conflict(db, admin, **_case(db, item_id)):
        raise HTTPException(403, why)
    try:
        reason = fair.reason_text(fair.options(kind, body.decision, action), body.reason_code, body.reason)
    except ValueError as e:
        raise HTTPException(422, str(e))
    checked = None
    if kind == "claim" and approve:
        claim = db.get(ReviewItem, item_id)
        offered = fair.claim_checks(db.get(Business, claim.business_id) if claim else None)
        if body.check not in {c["code"] for c in offered}:
            raise HTTPException(422, "Say how you checked they own it")
        checked = fair.CLAIM_CHECKS[body.check]
    if item_id.startswith("appeal:"):
        return _decide_appeal(db, item_id, approve, reason, admin)
    if item_id.startswith("post:"):
        p = db.get(BoardPost, item_id[5:])
        if p is None or p.status != "pending":
            raise HTTPException(404, "No pending post with that id")
        p.status = "approved" if approve else "rejected"
        p.data = {**p.data, "status": p.status, "reviewed_by": admin.id, "decided": now_in_town().strftime("%Y-%m-%d"),
                  "rejection_reason": None if approve else reason}
        if approve:
            # The board is ordered by this, not by when the post was written.
            p.data = {**p.data, "published": now_in_town().strftime("%Y-%m-%dT%H:%M:%S")}
        db.commit()
        return {"id": item_id, "status": p.status}

    if item_id.startswith("shoutout:"):
        r = db.get(Record, ("shoutouts", item_id[9:]))
        if r is None or r.data.get("status") != "pending":
            raise HTTPException(404, "No pending shoutout with that id")
        state = "approved" if approve else "rejected"
        r.data = {**r.data, "status": state, "reviewed_by": admin.id, "decided": now_in_town().strftime("%Y-%m-%d"),
                  "decision_reason": None if approve else reason}
        flag_modified(r, "data")
        db.commit()
        return {"id": item_id, "status": state}

    if item_id.startswith("event:"):
        r = db.get(Record, ("events", item_id[6:]))
        if r is None or r.data.get("moderation_status") != "pending":
            raise HTTPException(404, "No pending event with that id")
        state = "approved" if approve else "rejected"
        review = {"status": state, "by": admin.id, "decided": now_in_town().strftime("%Y-%m-%d"), "reason": reason}
        event_rules.save(r, {**r.data, "moderation_status": state, "review": review, "history": list(r.data.get("history") or [])},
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
        elif approve and it.kind == "new_business":
            created = new_business.create(db, it, stamp)
            it.business_id = created.id
            effect = "Business added"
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
            # Keeping never brings back a reply that's already gone, whether its author deleted it
            # or an admin removed it on another report. Only an appeal restores one.
            if r.status != "deleted" and (approve or r.status != "removed"):
                r.status = "removed" if approve or r.data.get("deleted_by_author") else "visible"
                r.data = {**r.data, "status": r.status, "removal_reason": reason if approve else None}
            effect = "Reply removed" if approve else "Reply kept"
    except ValueError as e:
        raise HTTPException(422, str(e))
    it.status = ("approved" if approve else "rejected") if it.kind != "reported_reply" else ("removed" if approve else "kept")
    it.reviewed_by = admin.id
    it.data = {**it.data, "decision_reason": reason, "decided": stamp}
    if checked:
        it.data = {**it.data, "checked_how": checked}
    if it.kind == "reported_reply" and approve:
        # Kept apart, so an appeal's answer never overwrites why it was removed.
        it.data = {**it.data, "removed_for": reason, "removed_on": stamp, "removed_by": admin.id,
                   "public_reason": body.reason_code}
    db.commit()
    return {"id": it.id, "status": it.status, "effect": effect}


def _decide_appeal(db: Session, item_id: str, restore: bool, reason: str, admin: User) -> dict:
    it = db.get(ReviewItem, item_id[7:])
    appeal = (it.data.get("appeal") or {}) if it else {}
    if appeal.get("status") != appeals.WAITING:
        raise HTTPException(404, "No waiting appeal with that id")
    reply = db.get(Reply, it.data.get("reply_id"))
    if restore:
        if reply is None or reply.status == "deleted" or reply.data.get("deleted_by_author"):
            raise HTTPException(409, "Its author has deleted this reply, so it can't be restored")
        reply.status = "visible"
        reply.data = {**reply.data, "status": "visible", "removal_reason": None}
        it.status = "kept"
        # Whoever reported it is told the new outcome.
        it.data = {**it.data, "decision_reason": f"Restored after an appeal. {reason}"}
    it.data = {**it.data, "appeal": {**appeal, "status": appeals.RESTORED if restore else appeals.DECLINED,
                                     "reason": reason, "by": admin.id, "decided": now_in_town().strftime("%Y-%m-%d")}}
    db.commit()
    return {"id": item_id, "status": "approved" if restore else "rejected", "effect": "Reply restored" if restore else "Stays removed"}
