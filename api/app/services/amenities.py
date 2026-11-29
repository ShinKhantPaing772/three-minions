"""What a business offers, read from its premises facts (`attributes`, OpenStreetMap style), for the directory filter.

The same options and the same "on" values as the website's list (web/lib/amenities.ts); a test keeps the two in step.
A place counts only when its facts say it offers the option. A missing fact is unknown, never "no", so a filter
can leave out a place that does offer something but hasn't said so.
"""

# option: (path in attributes, values that mean it's offered)
FILTERS: dict[str, tuple[str, frozenset[str]]] = {
    "step_free": ("wheelchair", frozenset({"yes"})),
    "partly_step_free": ("wheelchair", frozenset({"limited"})),
    "accessible_washroom": ("toilets_wheelchair", frozenset({"yes"})),
    "changing_table": ("changing_table", frozenset({"yes"})),
    "quiet_hours": ("quiet_hours", frozenset({"yes"})),
    "french": ("service_fr", frozenset({"yes"})),
    "pay_what_you_can": ("pay_what_you_can", frozenset({"yes"})),
    "vegetarian": ("diet.vegetarian", frozenset({"yes", "limited"})),
    "vegan": ("diet.vegan", frozenset({"yes", "limited"})),
    "gluten_free": ("diet.gluten_free", frozenset({"yes", "limited"})),
    "halal": ("diet.halal", frozenset({"yes", "limited"})),
    "organic": ("organic", frozenset({"yes"})),
    "indoor_seating": ("indoor_seating", frozenset({"yes"})),
    "outdoor_seating": ("outdoor_seating", frozenset({"yes", "patio", "garden", "sidewalk"})),
    "air_conditioning": ("air_conditioning", frozenset({"yes"})),
    "wifi": ("internet_access", frozenset({"wlan", "yes"})),
    "kid_friendly": ("kid_friendly", frozenset({"yes"})),
    "dogs": ("dog", frozenset({"yes", "leashed"})),
    "takeaway": ("takeaway", frozenset({"yes", "only"})),
    "delivery": ("delivery", frozenset({"yes"})),
    "reservation": ("reservation", frozenset({"yes", "recommended", "required"})),
    "second_hand": ("second_hand", frozenset({"yes", "only"})),
}


def _value(attrs: dict | None, path: str):
    d = attrs
    for part in path.split("."):
        if not isinstance(d, dict):
            return None
        d = d.get(part)
    return d


def offers(business: dict, option: str) -> bool:
    path, on = FILTERS[option]
    return str(_value(business.get("attributes"), path)) in on


def offered(business: dict) -> list[str]:
    return [k for k in FILTERS if offers(business, k)]
