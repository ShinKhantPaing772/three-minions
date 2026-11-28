"""Passwords, tokens and role checks. Every permission is enforced here, on the server."""
from datetime import UTC, datetime, timedelta

import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db import get_db
from app.models import Business, BusinessRole, User

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login", auto_error=False)


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verify_password(password: str, password_hash: str | None) -> bool:
    return bool(password_hash) and bcrypt.checkpw(password.encode(), password_hash.encode())


def create_token(user: User) -> str:
    payload = {"sub": user.id, "exp": datetime.now(UTC) + timedelta(minutes=settings.jwt_expire_minutes)}
    return jwt.encode(payload, settings.jwt_secret, algorithm="HS256")


def optional_user(token: str | None = Depends(oauth2_scheme), db: Session = Depends(get_db)) -> User | None:
    """The signed-in user, or None for a visitor. Bad tokens are treated as signed out."""
    if not token:
        return None
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
    except jwt.PyJWTError:
        return None
    user = db.get(User, payload["sub"])
    if user is None or user.account_status != "active":
        return None
    return user


def require_signed_in(user: User | None = Depends(optional_user)) -> User:
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sign in to do this")
    return user


def is_admin(user: User | None) -> bool:
    return user is not None and "admin" in (user.roles or [])


def require_admin(user: User = Depends(require_signed_in)) -> User:
    if not is_admin(user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Admins only")
    return user


def is_verified_owner(db: Session, user: User | None, business_id: str) -> bool:
    """True when the user owns this business AND an admin has verified the claim."""
    if user is None:
        return False
    business = db.get(Business, business_id)
    if business is None or business.claim_status != "verified":
        return False
    role = db.scalar(select(BusinessRole).where(
        BusinessRole.user_id == user.id, BusinessRole.business_id == business_id,
        BusinessRole.role == "owner"))
    return role is not None


def owned_business_ids(db: Session, user: User) -> list[str]:
    rows = db.scalars(select(BusinessRole.business_id).where(
        BusinessRole.user_id == user.id, BusinessRole.role == "owner")).all()
    return [b for b in rows if is_verified_owner(db, user, b)]
