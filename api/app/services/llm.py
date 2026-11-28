"""Thin wrapper over the Spur-provided model (tasks N2, N4, N6).

Keep every prompt returning JSON and validate it with Pydantic before acting on it.
Fill in once the portal shows the endpoint format (many are OpenAI-compatible).
"""
from app.core.config import settings


async def complete_json(system: str, user: str) -> dict:
    if not settings.spur_api_key:
        raise RuntimeError("SPUR_API_KEY is not set")
    raise NotImplementedError("Wire up the Spur endpoint at kickoff")
