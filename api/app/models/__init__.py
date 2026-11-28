"""Tables for the Fergie seed (data/seed/) plus what the portal adds.

Most seed records are stored whole in a `data` JSON column, with the fields we filter or
join on copied into real columns. That keeps every seed field available to the pages
without a migration each time we start using a new one.
"""
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base, JSONType


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    display_name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str | None] = mapped_column(String(255), unique=True, index=True)
    roles: Mapped[list] = mapped_column(JSONType, default=list)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)
    account_status: Mapped[str] = mapped_column(String(32), default="active")
    password_hash: Mapped[str | None] = mapped_column(String(255))
    data: Mapped[dict] = mapped_column(JSONType, default=dict)  # joined, bio, profile


class Business(Base):
    __tablename__ = "businesses"
    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    name: Mapped[str] = mapped_column(String(200), index=True)
    category: Mapped[str] = mapped_column(String(64), index=True)
    status: Mapped[str] = mapped_column(String(32), default="open")
    claim_status: Mapped[str] = mapped_column(String(32), default="unclaimed")
    data: Mapped[dict] = mapped_column(JSONType)  # the full seed record, kept current


class BusinessRole(Base):
    __tablename__ = "business_roles"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(String(64), index=True)
    business_id: Mapped[str] = mapped_column(String(80), index=True)
    role: Mapped[str] = mapped_column(String(32))  # owner | manager | staff
    since: Mapped[str | None] = mapped_column(String(32))
    public: Mapped[bool] = mapped_column(Boolean, default=True)


class FactChange(Base):
    """Every change to a business fact: what, who, when and on whose word."""
    __tablename__ = "fact_changes"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    business_id: Mapped[str] = mapped_column(String(80), index=True)
    field: Mapped[str] = mapped_column(String(64))
    old_value: Mapped[object | None] = mapped_column(JSONType)
    new_value: Mapped[object | None] = mapped_column(JSONType)
    changed_by: Mapped[str | None] = mapped_column(String(64))
    source: Mapped[str] = mapped_column(String(200))
    changed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class BoardPost(Base):
    __tablename__ = "board_posts"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    author_user_id: Mapped[str | None] = mapped_column(String(64), index=True)
    kind: Mapped[str] = mapped_column(String(32), index=True)
    status: Mapped[str] = mapped_column(String(32), index=True)  # approved | pending | rejected
    created: Mapped[str] = mapped_column(String(32), index=True)
    data: Mapped[dict] = mapped_column(JSONType)


class Reply(Base):
    __tablename__ = "replies"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    post_id: Mapped[str] = mapped_column(String(64), index=True)
    status: Mapped[str] = mapped_column(String(32), default="visible")
    data: Mapped[dict] = mapped_column(JSONType)


class ReviewItem(Base):
    __tablename__ = "review_queue"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    kind: Mapped[str] = mapped_column(String(32), index=True)
    status: Mapped[str] = mapped_column(String(32), index=True)  # pending | approved | rejected
    business_id: Mapped[str | None] = mapped_column(String(80), index=True)
    submitted_by: Mapped[str | None] = mapped_column(String(64))
    submitted: Mapped[str | None] = mapped_column(String(32))
    reviewed_by: Mapped[str | None] = mapped_column(String(64))
    data: Mapped[dict] = mapped_column(JSONType)  # details, proposed changes, decision reason


class Activity(Base):
    """Tracked site activity, same columns as data/seed/activity.csv."""
    __tablename__ = "activity"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    timestamp: Mapped[str] = mapped_column(String(32), index=True)
    session_id: Mapped[str | None] = mapped_column(String(64))
    visitor_id: Mapped[str | None] = mapped_column(String(64), index=True)
    user_id: Mapped[str | None] = mapped_column(String(64))
    consent: Mapped[str | None] = mapped_column(String(16))
    event: Mapped[str] = mapped_column(String(32), index=True)
    query: Mapped[str | None] = mapped_column(Text)
    results_count: Mapped[int | None] = mapped_column(Integer)
    business_id: Mapped[str | None] = mapped_column(String(80), index=True)
    action: Mapped[str | None] = mapped_column(String(32))
    visitor_region: Mapped[str | None] = mapped_column(String(32))
    device: Mapped[str | None] = mapped_column(String(16))
    referrer: Mapped[str | None] = mapped_column(String(64))


class Record(Base):
    """Every other seed collection (events, notices, reactions, creators, news, groups,
    memberships, follows, rsvps, shoutouts, business_updates, reports, categories, town)."""
    __tablename__ = "records"
    collection: Mapped[str] = mapped_column(String(40), primary_key=True)
    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    data: Mapped[dict] = mapped_column(JSONType)
