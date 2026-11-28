"""A small in-memory rate limit for write routes. Enough for one server process."""
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request

_hits: dict[str, deque] = defaultdict(deque)


def limit(request: Request, bucket: str, max_hits: int, per_seconds: int,
          message: str = "Too many requests. Try again in a minute.") -> None:
    who = request.client.host if request.client else "unknown"
    key = f"{bucket}:{who}"
    now = time.monotonic()
    q = _hits[key]
    while q and now - q[0] > per_seconds:
        q.popleft()
    if len(q) >= max_hits:
        raise HTTPException(429, message)
    q.append(now)
