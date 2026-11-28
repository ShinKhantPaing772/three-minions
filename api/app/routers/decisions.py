"""What was decided about your own replies, and your appeal."""
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app.core.security import require_signed_in
from app.db import get_db
from app.models import ReviewItem, User
from app.services import appeals
from app.services.hours import now_in_town
from app.services.ratelimit import limit

router = APIRouter(prefix="/decisions", tags=["decisions"])


@router.get("/mine")
def my_decisions(user: User = Depends(require_signed_in), db: Session = Depends(get_db)):
    return appeals.mine(db, user.id)


class AppealIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    details: str = Field(min_length=10, max_length=1000)


@router.post("/{item_id}/appeal", status_code=202)
def appeal(item_id: str, body: AppealIn, request: Request, user: User = Depends(require_signed_in),
           db: Session = Depends(get_db)):
    """One appeal for each removed reply, from its author only."""
    entry = next((d for d in appeals.mine(db, user.id) if d["id"] == item_id), None)
    if entry is None:
        raise HTTPException(404, "No removal of yours with that id")
    if not entry["can_appeal"]:
        raise HTTPException(409, "You've already appealed this, or there's nothing to appeal")
    limit(request, "appeal", 10, 3600)
    item = db.get(ReviewItem, item_id)
    item.data = {**item.data, "appeal": {"status": appeals.WAITING, "details": body.details,
                                         "submitted": now_in_town().strftime("%Y-%m-%dT%H:%M")}}
    flag_modified(item, "data")
    db.commit()
    return {"status": "waiting", "message": "Your appeal is waiting for an admin. You'll see the answer here."}
