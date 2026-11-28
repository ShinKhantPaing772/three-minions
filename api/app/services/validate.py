"""Checks on business facts before they're saved.

Pages and the directory read these values directly (opening hours are parsed on every listing),
so one badly shaped value could break the site for everyone. Anything that goes through
apply_changes() is checked here, whoever sent it.
"""
import re
from datetime import date

from app.services.hours import DAYS

TIME = re.compile(r"(?:[01]\d|2[0-3]):[0-5]\d")
TEXT_LIMITS = {"description": 2000, "hours_note": 500, "phone": 40, "price_level": 20,
               "name": 200, "category": 64, "subcategory": 100}
REQUIRED_TEXT = {"name", "category"}
MAX_RANGES = 4


def _fail(message: str):
    raise ValueError(message)


def _text(value, label: str, limit: int, required: bool = False) -> None:
    if value is None and not required:
        return
    if not isinstance(value, str) or (required and not value.strip()):
        _fail(f"{label} must be text")
    if len(value) > limit:
        _fail(f"{label} can be at most {limit} characters")


def _link(value, label: str) -> None:
    if value in (None, ""):
        return
    _text(value, label, 500)
    # Only web addresses: a "javascript:" link would run code in a visitor's browser.
    if not re.fullmatch(r"https?://[^\s]+", value, re.IGNORECASE):
        _fail(f"{label} must be a web address starting with http:// or https://")


def _ranges(value, label: str) -> None:
    if not isinstance(value, list) or len(value) > MAX_RANGES:
        _fail(f"{label} must be a list of up to {MAX_RANGES} opening times")
    for r in value:
        if not (isinstance(r, list) and len(r) == 2 and all(isinstance(t, str) and TIME.fullmatch(t) for t in r)):
            _fail(f"{label}: each opening time needs a start and an end like 09:00 and 17:00")


def _month_day(value) -> bool:
    if not isinstance(value, str) or not re.fullmatch(r"\d\d-\d\d", value):
        return False
    try:
        date.fromisoformat(f"2024-{value}")  # a leap year, so 02-29 is allowed
    except ValueError:
        return False
    return True


def _strings(value, label: str) -> None:
    if value is None:
        return
    if not isinstance(value, list) or len(value) > 50 or not all(isinstance(x, str) and len(x) <= 100 for x in value):
        _fail(f"{label} must be a list of short pieces of text")


def check_fact(field: str, value) -> None:
    """Raise ValueError if `value` isn't safe to save as the business fact `field`."""
    if field in TEXT_LIMITS:
        _text(value, field.replace("_", " ").capitalize(), TEXT_LIMITS[field], required=field in REQUIRED_TEXT)
    elif field in ("website", "booking_url"):
        _link(value, "Website" if field == "website" else "Booking link")
    elif field == "hours":
        if value is None:
            return
        if not isinstance(value, dict) or not set(value) <= set(DAYS):
            _fail("Opening hours must list days as mon, tue, wed, thu, fri, sat and sun")
        for day, ranges in value.items():
            _ranges(ranges, day.capitalize())
    elif field == "hours_exceptions":
        if value is None:
            return
        if not isinstance(value, list) or len(value) > 100:
            _fail("Special hours must be a list")
        for ex in value:
            if not isinstance(ex, dict) or not isinstance(ex.get("date"), str) or not re.fullmatch(r"\d{4}-\d\d-\d\d", ex["date"]):
                _fail("Each special day needs a date like 2026-12-25")
            if "closed" in ex and not isinstance(ex["closed"], bool):
                _fail("A special day's 'closed' must be true or false")
            if ex.get("hours") is not None:
                _ranges(ex["hours"], ex["date"])
            _text(ex.get("note"), "A special day's note", 300)
    elif field == "seasonal":
        if value is not None and not (isinstance(value, dict) and _month_day(value.get("open_from")) and _month_day(value.get("open_to"))):
            _fail("A season needs open_from and open_to dates like 05-01 and 10-31")
    elif field == "status":
        if value not in ("open", "closed"):
            _fail("Status must be open or closed")
    elif field in ("tags", "payment"):
        _strings(value, field.capitalize())
        if value is None:
            _fail(f"{field.capitalize()} must be a list")
    elif field == "owner_content":
        if value is None:
            return
        if not isinstance(value, dict) or not set(value) <= {"text", "edited", "edited_by"}:
            _fail("The owner's message can only hold text")
        _text(value.get("text"), "The owner's message", 2000)
    elif field == "deals":
        if value is None:
            return
        if not isinstance(value, list) or len(value) > 20 or not all(isinstance(d, dict) for d in value):
            _fail("Deals must be a list")
        for deal in value:
            for key, item in deal.items():
                _link(item, "A deal's link") if key == "url" else _text(item, "A deal's details", 500)
    elif field == "social":
        if value is not None and not (isinstance(value, dict) and all(isinstance(x, str) and len(x) <= 300 for x in value.values())):
            _fail("Social accounts must be text")
    elif field in ("attributes", "address", "geo"):
        if value is not None and not isinstance(value, dict):
            _fail(f"{field.capitalize()} has the wrong shape")
        if value is not None and len(str(value)) > 5000:
            _fail(f"{field.capitalize()} is too long")
        if field == "attributes" and value:
            _amenities(value)


# The premises facts the "what's offered" picker writes, and the values each may hold. These are the
# seed's OpenStreetMap-style values plus three the seed doesn't have (quiet hours, service in French,
# pay what you can). Other attribute keys keep the general shape check above.
_YN = {"yes", "no", "unknown"}
AMENITY_VALUES = {
    "wheelchair": _YN | {"limited"}, "toilets_wheelchair": _YN, "changing_table": _YN, "quiet_hours": _YN,
    "service_fr": _YN, "pay_what_you_can": _YN, "organic": _YN, "indoor_seating": _YN,
    "outdoor_seating": _YN | {"patio", "garden", "sidewalk"}, "air_conditioning": _YN,
    "internet_access": _YN | {"wlan"}, "kid_friendly": _YN, "dog": _YN | {"leashed", "outside"},
    "takeaway": _YN | {"only"}, "delivery": _YN, "reservation": _YN | {"recommended", "required"},
    "second_hand": _YN | {"only"},
}
DIET_VALUES = _YN | {"limited"}


def _amenities(attrs: dict) -> None:
    for key, allowed in AMENITY_VALUES.items():
        if key in attrs and attrs[key] is not None and attrs[key] not in allowed:
            _fail(f"'{attrs[key]}' isn't a value for {key.replace('_', ' ')}")
    diet = attrs.get("diet")
    if diet is not None:
        if not isinstance(diet, dict) or any(v not in DIET_VALUES for v in diet.values()):
            _fail("Diet options must each be yes, limited, no or unknown")
