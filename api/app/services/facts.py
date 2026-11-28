"""Changing business facts. Every change records who made it, when, and on whose word,
so each fact stays traceable, correctable and removable."""
import copy

from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app.models import Business, FactChange
from app.services.hours import now_in_town
from app.services.validate import check_fact

# Facts an owner (or a suggested edit) may change. Name, address and category come from the
# registry and change only through an admin.
EDITABLE = {"description", "phone", "website", "booking_url", "hours", "hours_note",
            "hours_exceptions", "owner_content", "deals", "attributes", "tags", "social",
            "payment", "price_level", "seasonal", "status"}
ADMIN_ONLY = {"name", "address", "category", "subcategory", "geo"}


# Keys that name an account. They're kept in the database and never sent to the public.
ACCOUNT_KEYS = {"edited_by"}


def without_accounts(value):
    """A copy of a fact with account IDs taken out, at any depth."""
    if isinstance(value, dict):
        return {k: without_accounts(v) for k, v in value.items() if k not in ACCOUNT_KEYS}
    if isinstance(value, list):
        return [without_accounts(v) for v in value]
    return value


# Facts an owner can vouch for with "Still correct". Registry facts are left to admins.
CONFIRMABLE = ("description", "phone", "website", "booking_url", "hours", "hours_note")


def confirm_facts(db: Session, business: Business, *, by: str, source: str) -> list[str]:
    """Record that facts were checked and haven't changed. Returns the fields newly confirmed."""
    data = copy.deepcopy(business.data)
    today = now_in_town().strftime("%Y-%m-%d")
    latest = fact_sources(data)
    fields = [f for f in CONFIRMABLE
              if data.get(f) not in (None, "", {}) and latest.get(f) != {"source": source, "as_of": today}]
    if not fields:
        return []
    for field in fields:
        db.add(FactChange(business_id=business.id, field=field, old_value=data[field], new_value=data[field],
                          changed_by=by, source=source))
    data.setdefault("sources", []).append({"fields": fields, "source": source, "as_of": today})
    data["last_updated"] = today
    business.data = data
    flag_modified(business, "data")
    return fields


def _get(d: dict, path: str):
    for part in path.split("."):
        if not isinstance(d, dict):
            return None
        d = d.get(part)
    return d


def _set(d: dict, path: str, value) -> None:
    parts = path.split(".")
    for part in parts[:-1]:
        if d.get(part) is None:
            d[part] = {}
        d = d[part]
        if not isinstance(d, dict):
            raise ValueError(f"'{path}' can't be changed this way")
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
    # Check the finished value, so a change to one part (such as "hours.mon") is checked too.
    for field in set(changed):
        check_fact(field, data.get(field))
    if changed:
        fields = sorted(set(changed))
        data.setdefault("sources", []).append({"fields": fields, "source": source, "as_of": today})
        data["last_updated"] = today
        if "attributes" in fields and isinstance(data.get("attributes"), dict):
            # The premises facts carry their own date and source, shown beside them on the page.
            data["attributes"]["attributes_as_of"] = today
            data["attributes"]["attributes_source"] = source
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
