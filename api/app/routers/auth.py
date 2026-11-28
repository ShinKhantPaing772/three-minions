import re
import secrets

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordRequestForm
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import (create_token, hash_password, is_admin, owned_business_ids,
                               require_signed_in, verify_password)
from app.db import get_db
from app.models import User
from app.services import names
from app.services.ratelimit import limit

router = APIRouter(prefix="/auth", tags=["auth"])

# The three demo accounts shipped in the Fergie seed (data/seed/users.json).
DEMO_USERS = {"admin": "u_demo_admin", "resident": "u_demo_resident", "owner": "u_demo_owner"}


class SessionOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: dict


class SignupIn(BaseModel):
    display_name: str = Field(min_length=2, max_length=60)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


def user_out(db: Session, user: User) -> dict:
    return {
        "id": user.id,
        "display_name": user.display_name,
        "roles": user.roles,
        "is_admin": is_admin(user),
        "is_demo": user.is_demo,
        "owned_businesses": owned_business_ids(db, user),
    }


def _session(db: Session, user: User) -> SessionOut:
    return SessionOut(access_token=create_token(user), user=user_out(db, user))


# Per visitor address, per hour. Shared connections, such as a library's, count as one, so
# these are loose enough for a few neighbours and tight enough to stop a script.
SIGNUP_TRIES, SIGNUPS = 30, 10
SLOW_DOWN = "Too many sign-up attempts from this connection. Try again in an hour."


@router.post("/signup", response_model=SessionOut, status_code=201)
def signup(body: SignupIn, request: Request, db: Session = Depends(get_db)):
    # Attempts are counted too, so nobody can quickly test which emails have accounts.
    limit(request, "signup-try", SIGNUP_TRIES, 3600, SLOW_DOWN)
    display_name = names.tidy(body.display_name)
    if problem := names.problem(db, display_name):
        raise HTTPException(422, problem)
    email = body.email.lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with that email already exists")
    limit(request, "signup", SIGNUPS, 3600, SLOW_DOWN)
    slug = re.sub(r"[^a-z0-9]+", "_", display_name.lower()).strip("_")[:20] or "resident"
    user = User(id=f"u_{slug}_{secrets.token_hex(3)}", display_name=display_name,
                email=email, roles=["resident"], password_hash=hash_password(body.password),
                data={"joined": None})
    db.add(user)
    db.commit()
    return _session(db, user)


@router.post("/login", response_model=SessionOut)
def login(form: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == form.username.lower()))
    if user is None or not verify_password(form.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong email or password")
    return _session(db, user)


@router.post("/demo/{role}", response_model=SessionOut)
def demo_login(role: str, db: Session = Depends(get_db)):
    """One-click sign-in as one of the seed's demo accounts. Same accounts, same app as everyone."""
    user_id = DEMO_USERS.get(role)
    if user_id is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unknown demo role. Use admin, resident or owner.")
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Demo data not loaded: run scripts/load_seed.py")
    return _session(db, user)


@router.get("/me")
def me(user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    return user_out(db, user)
