"""The Spur-provided model, through its OpenAI-compatible chat endpoint.

Every prompt asks for one JSON object, and the caller checks it with Pydantic before acting on it.
The key and the model come from the environment (SPUR_API_KEY, SPUR_MODEL) and never from the repo.
"""
import json
import re

import httpx

from app.core.config import settings


class ModelUnavailable(Exception):
    """No key, no answer in time, an error from the provider, or a reply that isn't a JSON object."""


def configured() -> bool:
    return bool(settings.spur_api_key and settings.spur_model)


RETRY_STATUS = {429, 500, 502, 503, 504}


def complete_json(system: str, user: str, timeout: float = 15.0, attempts: int = 1) -> dict:
    """`attempts=2` tries once more when the provider answers at once that it's busy (429 or 5xx). A timeout isn't
    tried again: when Spur is congested an answer can take a minute or more, and a second wait only adds to it."""
    if not configured():
        raise ModelUnavailable("SPUR_API_KEY or SPUR_MODEL is not set")
    for attempt in range(1, attempts + 1):
        try:
            r = httpx.post(
                f"{settings.spur_base_url.rstrip('/')}/chat/completions",
                headers={"Authorization": f"Bearer {settings.spur_api_key}"},
                json={"model": settings.spur_model, "temperature": 0,
                      **({"reasoning_effort": settings.spur_reasoning_effort} if settings.spur_reasoning_effort else {}),
                      "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]},
                timeout=timeout,
            )
            if r.status_code in RETRY_STATUS and attempt < attempts:
                continue
            r.raise_for_status()
            return parse_json(r.json()["choices"][0]["message"]["content"] or "")
        except httpx.TimeoutException as e:
            # ConnectTimeout means Spur couldn't be reached; ReadTimeout means it was reached but didn't answer.
            raise ModelUnavailable(f"No answer in time ({type(e).__name__})") from e
        except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError) as e:
            raise ModelUnavailable(f"{type(e).__name__}: {e}") from e
    raise ModelUnavailable("No answer")


def parse_json(text: str) -> dict:
    """The JSON object in a reply. Some models wrap it in a code fence or put their reasoning first."""
    text = re.sub(r"<think>.*?</think>", "", text, flags=re.S)
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end < start:
        raise ModelUnavailable("The reply had no JSON object")
    try:
        out = json.loads(text[start:end + 1])
    except json.JSONDecodeError as e:
        raise ModelUnavailable("The reply wasn't valid JSON") from e
    if not isinstance(out, dict):
        raise ModelUnavailable("The reply wasn't a JSON object")
    return out
