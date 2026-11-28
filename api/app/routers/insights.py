from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db import get_db
from app.services.gaps import find_gaps

router = APIRouter(prefix="/insights", tags=["insights"])


@router.get("/gaps")
def gaps(db: Session = Depends(get_db)):
    """Public on purpose: anyone thinking of opening a business here should be able to see this."""
    return find_gaps(db)
