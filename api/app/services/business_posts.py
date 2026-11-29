"""What a business is saying right now: its live deals and its owner's updates.

A deal shows only inside its own window and an update only until it expires, so nothing out of date
is shown as current. Updates leave out the author's account: the page shows them as the verified
owner's, never as a person's.
"""
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Record
from app.services.facts import fact_sources
from app.services.hours import now_in_town

# What a visitor sees of an update. The author's account stays in the database.
UPDATE_FIELDS = ("id", "kind", "created", "expires", "text", "url")


def town_today() -> str:
    return now_in_town().strftime("%Y-%m-%d")


def live_deals(data: dict, today: str | None = None) -> list[dict]:
    """Deals whose window includes today, counting both end days."""
    today = today or town_today()
    return [d for d in data.get("deals") or []
            if (d.get("starts") or "")[:10] <= today <= (d.get("ends") or "9999-12-31")[:10]]


def page_updates(updates: list[dict], data: dict, today: str) -> dict:
    """Unexpired updates, newest first. An hours change posted on or after the day the hours were last
    checked goes beside the hours, because the table may not show it yet. An older one is already
    reflected in the checked hours, so it isn't repeated."""
    live = sorted((u for u in updates if not u.get("expires") or u["expires"][:10] >= today),
                  key=lambda u: u.get("created") or "", reverse=True)
    checked = (fact_sources(data).get("hours") or {}).get("as_of") or ""

    def public(u: dict) -> dict:
        return {k: u.get(k) for k in UPDATE_FIELDS}

    return {
        "updates": [public(u) for u in live if u.get("kind") != "hours_change"],
        "hours_updates": [public(u) for u in live if u.get("kind") == "hours_change"
                          and (u.get("created") or "")[:10] >= checked],
    }


def owner_posts(db: Session, business_id: str, data: dict, today: str | None = None) -> dict:
    from app.routers.reactions import counts_for  # here, so the router and this service don't import each other at load

    rows = db.scalars(select(Record).where(Record.collection == "business_updates")).all()
    mine = [r.data for r in rows if r.data.get("business_id") == business_id]
    out = page_updates(mine, data, today or town_today())
    totals = counts_for(db, "business_update", [u["id"] for u in out["updates"]])
    for u in out["updates"]:
        u["reactions"] = totals[u["id"]]
    return out
