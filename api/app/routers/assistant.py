"""Ask Fergie: questions about the town, answered from its own public listings (see services/assistant.py)."""
import logging
import time

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.db import get_db
from app.services import assistant
from app.services.llm import ModelUnavailable
from app.services.ratelimit import limit

router = APIRouter(tags=["assistant"])
log = logging.getLogger("uvicorn.error")


class AskIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    question: str = Field(min_length=2, max_length=300)
    # The browser keeps the conversation and sends the last few turns, so a follow-up like "what about Sunday?" works.
    earlier: list[assistant.Turn] = Field(default_factory=list, max_length=8)


@router.post("/assistant")
def ask(body: AskIn, request: Request, db: Session = Depends(get_db)):
    """Anyone can ask, signed in or not, and it doesn't look at who's asking, so everyone gets the same answer.
    Nothing about the question is kept. It goes to the AI provider with the public records the search found."""
    limit(request, "assistant", 20, 600, "That's a lot of questions in a few minutes. Try again shortly.")
    started = time.monotonic()
    try:
        return assistant.ask(db, body.question, body.earlier[-4:])
    except ModelUnavailable as e:
        # Why the AI service failed and how long it took, for the host's logs. Never the question or the key.
        log.warning("Ask Fergie: the AI service failed after %.1fs: %s", time.monotonic() - started, e)
        raise HTTPException(503, "Ask Fergie isn't available right now. The directory, events and notices pages still work.")
