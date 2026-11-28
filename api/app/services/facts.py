"""Changing business facts. Every change records who made it, when, and on whose word,
so each fact stays traceable, correctable and removable."""
import copy

from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app.models import Business, FactChange
from app.services.hours import now_in_town

# Facts an owner (or a suggested edit) may change. Name, address and category come from the
# registry and change only through an admin.
EDITABLE = {"description", "phone", "website", "booking_url", "hours", "hours_note",
            "hours_exceptions", "owner_content", "deals", "attributes", "tags", "social",
            "payment", "price_level", "seasonal", "status"}
ADMIN_ONLY = {"name", "address", "category", "subcategory", "geo"}


def _get(d: dict, path: str):
    for part in path.split("."):
        if not isinstance(d, dict):
            return None
        d = d.get(part)
    return d


def _set(d: dict, path: str, value) -> None:
    parts = path.split(".")
    for part in parts[:-1]:
        d = d.setdefault(part, {})
    d[parts[-1]] = value


def apply_changes(db: Session, business: Business, changes: dict, *, by: str | None, source: str,
                  allow_admin_fields: bool = False) -> list[str]:
    """Apply {"field" or "field.sub": value} to a business. Returns the fields changed."""
    allowed = EDITABLE | (ADMIN_ONLY if allow_admin_fields else set())
    data = copy.deepcopy(business.data)
    today = now_in_town().strftime("%Y-%m-%d")
    changed = []
    for path, value in changes.items():
        top = path.split(".")[0]
        if top not in allowed:
            raise ValueError(f"'{top}' can't be changed this way")
        old = _get(data, path)
        if old == value:
            continue
        _set(data, path, value)
        db.add(FactChange(business_id=business.id, field=path, old_value=old, new_value=value,
                          changed_by=by, source=source))
        changed.append(top)
    if changed:
        fields = sorted(set(changed))
        data.setdefault("sources", []).append({"fields": fields, "source": source, "as_of": today})
        data["last_updated"] = today
        if "owner_content" in fields and isinstance(data.get("owner_content"), dict):
            data["owner_content"]["edited"] = today
            data["owner_content"]["edited_by"] = by
        business.data = data
        business.status = data.get("status") or business.status
        flag_modified(business, "data")
    return changed


def fact_sources(data: dict) -> dict[str, dict]:
    """The latest source for each field, so a page can show where each fact came from."""
    out: dict[str, dict] = {}
    for s in data.get("sources") or []:
        for f in s.get("fields") or []:
            if f not in out or (s.get("as_of") or "") >= (out[f].get("as_of") or ""):
                out[f] = {"source": s.get("source"), "as_of": s.get("as_of")}
    return out
