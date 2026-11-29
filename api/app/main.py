from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.routers import (admin, assistant, auth, board, businesses, claims, community, creators, day, decisions, events, insights, mcp, owner,
                         reactions, registrations, shoutouts, town)

app = FastAPI(title="Fergie Portal API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.cors_origins.split(",") if o.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

for r in (admin, assistant, auth, board, businesses, claims, community, creators, day, decisions, events, insights, owner, reactions,
          registrations, shoutouts, town):
    app.include_router(r.router, prefix="/api/v1")

# MCP lives at /mcp, the short address people type into their AI app (see app/routers/mcp.py).
app.include_router(mcp.router)


@app.get("/health")
def health():
    return {"ok": True}
