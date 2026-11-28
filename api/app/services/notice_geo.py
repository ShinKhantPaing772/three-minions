"""Where a town notice goes on the map.

Notices name a street and a neighbourhood but carry no coordinates. We place each one at the
middle of the businesses and places on its street, or, failing that, the middle of its
neighbourhood. This is worked out on every request from the seed's own coordinates, so no
location is ever typed into the data, and an admin's change of street moves the marker at once.
"""
import re
from collections import defaultdict

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Business, Record

_HOUSE_NUMBER = re.compile(r"^\d+[A-Za-z]?\s+")


def street_name(address_street: str | None) -> str | None:
    """'16 Queen Street' -> 'Queen Street'."""
    return _HOUSE_NUMBER.sub("", address_street).strip() if address_street else None


def _middle(points: list[dict]) -> dict:
    return {"lat": round(sum(p["lat"] for p in points) / len(points), 6),
            "lon": round(sum(p["lon"] for p in points) / len(points), 6)}


class Locator:
    def __init__(self, db: Session):
        by_street: dict[str, list[dict]] = defaultdict(list)
        by_area: dict[str, list[dict]] = defaultdict(list)
        rows = [b.data for b in db.scalars(select(Business)).all()]
        town = db.get(Record, ("town", "town"))
        rows += (town.data.get("places") or []) if town else []
        for r in rows:
            geo, address = r.get("geo"), r.get("address") or {}
            if not geo or geo.get("lat") is None:
                continue
            if street := street_name(address.get("street")):
                by_street[street.lower()].append(geo)
            if address.get("neighbourhood"):
                by_area[address["neighbourhood"]].append(geo)
        self.streets = {k: _middle(v) for k, v in by_street.items()}
        self.areas = {k: _middle(v) for k, v in by_area.items()}

    def locate(self, notice: dict) -> dict | None:
        """{lat, lon, basis} or None when neither the street nor the neighbourhood is known."""
        street = (notice.get("street") or "").strip().lower()
        if street in self.streets:
            return {**self.streets[street], "basis": "street"}
        if (area := notice.get("neighbourhood")) in self.areas:
            return {**self.areas[area], "basis": "neighbourhood"}
        return None
