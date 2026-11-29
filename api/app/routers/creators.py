"""Local artists, makers and musicians: who they are, their confirmed works and their own sites."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db import get_db
from app.services.creators import public_creators

router = APIRouter(tags=["creators"])


@router.get("/creators")
def creators(db: Session = Depends(get_db)):
    return public_creators(db)


@router.get("/creators/{creator_id}")
def creator(creator_id: str, db: Session = Depends(get_db)):
    found = next((c for c in public_creators(db) if c["id"] == creator_id), None)
    if found is None:
        raise HTTPException(404, "No creator with that id")
    return found
