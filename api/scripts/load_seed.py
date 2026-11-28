"""Load the Fergie seed (data/seed/) into the database. Drops and reloads every table.

Usage, from api/:   python -m scripts.load_seed
                    python -m scripts.load_seed --if-empty   (servers: keep existing data on restart)
The seed files are read, never modified.
"""
import csv
import json
import sys
from pathlib import Path

from sqlalchemy import inspect, select

from app.core.security import hash_password
from app.db import Base, SessionLocal, engine
from app.models import (Activity, BoardPost, Business, BusinessRole, Record, Reply,
                        ReviewItem, User)

SEED = Path(__file__).resolve().parents[2] / "data" / "seed"
DEMO_PASSWORD = "demo1234"  # only for the three is_demo accounts; documented in SUBMISSION.md

GENERIC = ["events", "notices", "reactions", "creators", "groups", "memberships", "follows",
           "rsvps", "shoutouts", "business_updates", "reports", "categories"]


def load(name: str):
    return json.loads((SEED / f"{name}.json").read_text(encoding="utf-8"))


def has_data() -> bool:
    if not inspect(engine).has_table(User.__tablename__):
        return False
    with SessionLocal() as db:
        return db.scalar(select(User.id).limit(1)) is not None


def main(if_empty: bool = False) -> None:
    if if_empty and has_data():
        print("Database already has data; leaving it as it is.")
        return
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    counts: dict[str, int] = {}
    with SessionLocal() as db:
        for u in load("users"):
            db.add(User(
                id=u["id"], display_name=u["display_name"], email=u.get("email"),
                roles=u.get("roles") or ["resident"], is_demo=bool(u.get("is_demo")),
                account_status=u.get("account_status") or "active",
                password_hash=hash_password(DEMO_PASSWORD) if u.get("is_demo") else None,
                data={k: u.get(k) for k in ("joined", "bio", "profile")},
            ))
        counts["users"] = len(load("users"))

        businesses = load("businesses")
        for b in businesses:
            claim = b.get("claim") or {}
            db.add(Business(id=b["id"], name=b["name"], category=b["category"],
                            status=b.get("status") or "open",
                            claim_status=claim.get("status") or "unclaimed", data=b))
        counts["businesses"] = len(businesses)

        roles = load("business_roles")
        for r in roles:
            db.add(BusinessRole(user_id=r["user_id"], business_id=r["business_id"], role=r["role"],
                                since=r.get("since"), public=bool(r.get("public", True))))
        counts["business_roles"] = len(roles)

        posts = load("board_posts")
        for p in posts:
            db.add(BoardPost(id=p["id"], author_user_id=p.get("author_user_id"), kind=p["kind"],
                             status=p["status"], created=p["created"], data=p))
        counts["board_posts"] = len(posts)

        replies = load("replies")
        for r in replies:
            db.add(Reply(id=r["id"], post_id=r["post_id"], status=r.get("status") or "visible", data=r))
        counts["replies"] = len(replies)

        queue = load("review_queue")
        for q in queue:
            db.add(ReviewItem(id=q["id"], kind=q["kind"], status=q["status"],
                              business_id=q.get("business_id"), submitted_by=q.get("submitted_by"),
                              submitted=q.get("submitted"), reviewed_by=q.get("reviewed_by"), data=q))
        counts["review_queue"] = len(queue)

        for name in GENERIC:
            rows = load(name)
            for i, r in enumerate(rows):
                db.add(Record(collection=name, id=str(r.get("id") or f"{name}_{i:05d}"), data=r))
            counts[name] = len(rows)

        news = load("news")
        for o in news["outlets"]:
            db.add(Record(collection="news_outlets", id=o["id"], data=o))
        for s in news["stories"]:
            db.add(Record(collection="news_stories", id=s["id"], data=s))
        counts["news_stories"] = len(news["stories"])
        db.add(Record(collection="town", id="town", data=load("town")))

        with (SEED / "activity.csv").open(newline="", encoding="utf-8") as f:
            n = 0
            for row in csv.DictReader(f):
                db.add(Activity(**{k: (v or None) for k, v in row.items() if k != "results_count"},
                                results_count=int(row["results_count"]) if row["results_count"] else None))
                n += 1
        counts["activity"] = n
        db.commit()

    width = max(len(k) for k in counts)
    for k, v in counts.items():
        print(f"{k:<{width}}  {v}")


if __name__ == "__main__":
    main(if_empty="--if-empty" in sys.argv[1:])
