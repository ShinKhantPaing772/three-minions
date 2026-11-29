"""The directory's access and amenity filter: only places whose facts say they offer it."""
import re
from pathlib import Path

from app.services.amenities import FILTERS, offers

URL = "/api/v1/businesses?limit=100"


def test_filter_keeps_only_places_that_say_they_offer_it(client):
    everything = client.get(URL).json()
    r = client.get(f"{URL}&amenity=step_free").json()
    assert 0 < r["total"] < everything["total"]
    assert all(b["attributes"]["wheelchair"] == "yes" for b in r["items"])
    # The count shown beside the option matches what choosing it finds.
    assert everything["amenity_counts"]["step_free"] == r["total"]


def test_several_options_must_all_be_offered(client):
    both = client.get(f"{URL}&amenity=step_free&amenity=accessible_washroom").json()
    one = client.get(f"{URL}&amenity=step_free").json()
    assert both["total"] <= one["total"]
    # The number beside an option is what adding it would find.
    assert one["amenity_counts"]["accessible_washroom"] == both["total"]
    assert all(offers(b, "step_free") and offers(b, "accessible_washroom") for b in both["items"])


def test_filter_works_with_category_and_search(client):
    r = client.get(f"{URL}&category=food-drink&amenity=vegan").json()
    assert r["total"] > 0 and all(b["category"] == "food-drink" and offers(b, "vegan") for b in r["items"])
    assert r["amenity_counts"]["vegan"] == r["total"]


def test_unknown_options_are_refused(client):
    assert client.get(f"{URL}&amenity=helipad").status_code == 422


def test_unknown_isnt_no(client):
    """A place that doesn't say whether it's step-free is left out of the filter, not listed as lacking it."""
    r = client.get(URL).json()
    silent = [b for b in r["items"] if "wheelchair" not in (b.get("attributes") or {})]
    assert all(not offers(b, "step_free") for b in silent)


def test_server_and_website_offer_the_same_options():
    ts = (Path(__file__).resolve().parents[2] / "web" / "lib" / "amenities.ts").read_text(encoding="utf-8")
    block = ts.split("export const AMENITIES", 1)[1].split("};", 1)[0]
    site = dict(re.findall(r'^\s+(\w+):\s*(?:yes\(|\{ label:)\s*"[^"]+",\s*(?:path:\s*)?"([\w.]+)"', block, re.M))
    assert site == {k: path for k, (path, _) in FILTERS.items()}
