"""Local news and community groups: public lists that send people on to them.

Every story links to the outlet that published it, and every group to its own site. The portal
shows a headline and a summary, never the story itself. It never says who belongs to a group,
who runs one or who asked to join, and it names reporters, never their accounts.
"""
from collections import Counter

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Business, Record, User
from app.services.creators import public_creators

router = APIRouter(tags=["community"])

GROUP_FIELDS = ("name", "description", "kind", "verification", "membership_policy", "website", "external_url")


def _records(db: Session, collection: str) -> list[Record]:
    return list(db.scalars(select(Record).where(Record.collection == collection)))


def _names(db: Session) -> dict:
    """(name, street) for what stories and groups point at, by (kind, id). An event counts only
    while it's public, so the title of a hidden or unapproved event never shows here."""
    town = db.get(Record, ("town", "town"))
    places = (town.data.get("places") or []) if town else []
    names = {("place", p["id"]): (p.get("name"), (p.get("address") or {}).get("street")) for p in places}
    names |= {("business", b.id): (b.name, (b.data.get("address") or {}).get("street")) for b in db.scalars(select(Business))}
    names |= {("group", r.id): (r.data.get("name"), None) for r in _records(db, "groups")}
    names |= {("creator", c["id"]): (c["name"], None) for c in public_creators(db)}
    names |= {("event", r.id): (r.data.get("title"), None) for r in _records(db, "events")
              if r.data.get("moderation_status") == "approved" and not r.data.get("hidden")}
    return names


def _ref(names: dict, ref: dict | None) -> dict | None:
    """A business, place, group or event with its name. None if it's gone or not public, and for a
    topic, which is only a tag such as "ev-charging", with no name to show."""
    kind, ident = (ref or {}).get("kind"), (ref or {}).get("id")
    if (kind, ident) not in names:
        return None
    name, street = names[(kind, ident)]
    return {"kind": kind, "id": ident, "name": name, "street": street}


def _bylines(db: Session, stories: list[dict]) -> dict[str, str]:
    """Reporters' display names. An account that is erased or suspended gives no name."""
    ids = {s.get("byline_user_id") for s in stories} - {None}
    users = db.scalars(select(User).where(User.id.in_(ids))).all() if ids else []
    return {u.id: u.display_name for u in users if u.account_status == "active"}


@router.get("/news")
def news(db: Session = Depends(get_db)):
    """Local headlines, newest first, each with the outlet that published it and a link to the full story there."""
    outlets = {r.id: r.data for r in _records(db, "news_outlets")}
    stories = [r.data for r in sorted(_records(db, "news_stories"), key=lambda r: r.id)]
    names, bylines = _names(db), _bylines(db, stories)
    out = []
    for s in stories:
        outlet = outlets.get(s.get("outlet_id"))
        if outlet is None or not s.get("url"):
            continue  # a headline we can't credit, or send people on from, isn't shown
        about = _ref(names, s.get("about"))
        out.append({k: s.get(k) for k in ("id", "headline", "summary", "published", "section", "url")} | {
            "byline": bylines.get(s.get("byline_user_id")) or s.get("byline"),
            "outlet": {k: outlet.get(k) for k in ("id", "name", "website")},
            "about": about,
            "mentions": [m for m in (_ref(names, m) for m in s.get("mentions") or []) if m and m != about],
        })
    out.sort(key=lambda s: s["published"] or "", reverse=True)  # stable, so a day's stories stay in id order
    counts = Counter(s["outlet"]["id"] for s in out)
    return {
        "outlets": sorted(({"id": i, **{k: o.get(k) for k in ("name", "kind", "website")}, "stories": counts[i]}
                           for i, o in outlets.items()), key=lambda o: (o["name"] or "").casefold()),
        "stories": out,
    }


@router.get("/groups")
def groups(db: Session = Depends(get_db)):
    """Community groups in name order, with where they meet and how to reach them on their own site."""
    names = _names(db)
    out = []
    for r in _records(db, "groups"):
        meets = r.data.get("meets")
        out.append({"id": r.id, **{k: r.data.get(k) for k in GROUP_FIELDS},
                    "meets": {"schedule": meets.get("schedule"), "venue": _ref(names, meets.get("venue"))} if meets else None})
    return sorted(out, key=lambda g: (g["name"] or "").casefold())
