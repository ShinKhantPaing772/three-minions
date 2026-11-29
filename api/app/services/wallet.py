"""Add to Google Wallet: a signed link that saves an event ticket.

Google makes the pass from what the link carries when the person taps it, so this server never
calls Google. The link is signed (RS256) with a Google Cloud service account's key.

Set GOOGLE_WALLET_ISSUER_ID and GOOGLE_WALLET_SERVICE_ACCOUNT to turn it on. Until Google approves
the issuer account for everyone, only the issuer's own users and its test accounts can save a
pass, and Google marks it [TEST ONLY]. A saved pass keeps the details it was saved with.
"""
import json
import time
from datetime import datetime
from functools import lru_cache

import jwt

from app.core.config import settings

SAVE_URL = "https://pay.google.com/gp/v/save/"


@lru_cache(maxsize=4)
def _key(raw: str) -> dict | None:
    try:
        key = json.loads(raw)
    except ValueError:
        return None
    return key if isinstance(key, dict) and key.get("client_email") and key.get("private_key") else None


def ready() -> bool:
    return bool(settings.google_wallet_issuer_id.strip()) and _key(settings.google_wallet_service_account) is not None


def _text(value: str) -> dict:
    return {"defaultValue": {"language": "en-CA", "value": value}}


def _stamp(stored: str | None) -> str | None:
    """Google wants seconds; stored times stop at minutes."""
    return datetime.fromisoformat(stored).isoformat(timespec="seconds") if stored else None


def save_link(*, event: dict, place: str | None, code: str, shown_code: str, name: str, party: int,
              scan_value: str, site: str) -> str:
    key = _key(settings.google_wallet_service_account)
    if key is None:
        raise RuntimeError("Google Wallet isn't set up")
    issuer = settings.google_wallet_issuer_id.strip()
    # One class per event, one object per ticket. IDs allow letters, digits, ".", "_" and "-".
    class_id = f"{issuer}.fergie-{event['id']}"
    when = {k: v for k, v in (("start", _stamp(event.get("starts"))), ("end", _stamp(event.get("ends")))) if v}
    ticket_class = {"id": class_id, "issuerName": "Fergie", "reviewStatus": "UNDER_REVIEW",
                    "eventName": _text(event.get("title") or "Event"), "dateTime": when}
    if place:
        ticket_class["venue"] = {"name": _text(place), "address": _text(f"{place}, Fergie, ON")}
    ticket = {"id": f"{issuer}.fergie-{code}", "classId": class_id, "state": "ACTIVE",
              "ticketHolderName": name, "ticketNumber": shown_code,
              "barcode": {"type": "QR_CODE", "value": scan_value, "alternateText": shown_code},
              "textModulesData": [{"id": "people", "header": "People", "body": str(party)}]}
    claims = {"iss": key["client_email"], "aud": "google", "typ": "savetowallet", "iat": int(time.time()),
              "origins": [site] if site else [],
              "payload": {"eventTicketClasses": [ticket_class], "eventTicketObjects": [ticket]}}
    return SAVE_URL + jwt.encode(claims, key["private_key"], algorithm="RS256")
