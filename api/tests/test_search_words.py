"""Everyday searches find the businesses that offer them, and real gaps stay gaps."""
import csv
import json
from collections import defaultdict
from pathlib import Path

import pytest

from app.routers.businesses import PHRASES, SAME_AS, _score, _tokens

SEED = Path(__file__).resolve().parents[2] / "data" / "seed"
BUSINESSES = json.loads((SEED / "businesses.json").read_text(encoding="utf-8"))


def found(query: str) -> set[str]:
    terms = _tokens(query)
    return {b["name"] for b in BUSINESSES if terms and _score(b, terms)}


def seed_searches() -> dict[str, bool]:
    """Each search in the seed's activity, and whether it found anything there."""
    results = defaultdict(set)
    with (SEED / "activity.csv").open(newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            if row["event"] == "search" and row["query"]:
                results[row["query"].strip().lower()].add(row["results_count"] != "0")
    return {q: any(r) for q, r in results.items()}


def test_every_search_that_found_something_in_the_seed_still_does():
    missed = [q for q, ok in seed_searches().items() if ok and not found(q)]
    assert missed == []


def test_real_gaps_stay_gaps():
    # "ev charger" does find one listing: an electrician whose listing says they install chargers.
    filled = [q for q, ok in seed_searches().items() if not ok and found(q) and q != "ev charger"]
    assert filled == []


@pytest.mark.parametrize("query, name", [
    ("mechanic", "Kowalski Auto Service"), ("Car repair", "Kowalski Auto Service"),
    ("bed and breakfast", "Gorge View Bed & Breakfast"), ("library hours", "Fergie Public Library"),
    ("furnace repair", "Two Rivers Heating & Cooling"), ("dance classes", "Fergie Dance Academy"),
    ("feed store", "Township Feed & Seed Co-op"), ("family lawyer", "McAllister & Shaw LLP"),
    ("hairdresser", "Tangles Hair Studio"), ("drugstore", "Riverside Pharmacy"),
])
def test_everyday_words_find_the_business(query, name):
    assert name in found(query)


def test_a_swapped_word_matches_whole_words_only():
    assert "Bannock Valley Accounting" in found("taxes")
    assert "Fergie Taxi & Shuttle" not in found("taxes")


def test_the_word_lists_name_kinds_of_service_never_a_business():
    words = " | ".join([*PHRASES, *PHRASES.values(), *SAME_AS, *(w for group in SAME_AS.values() for w in group)])
    assert not [b["name"] for b in BUSINESSES if b["name"].lower() in words]


def test_half_typed_words_still_suggest():
    assert "Bannock Bakehouse" in found("bake")


def test_suggestions_are_not_always_the_first_names_in_the_alphabet(client):
    def five(seed: int) -> list[str]:
        r = client.get("/api/v1/businesses", params={"q": "shop", "limit": 5, "order": "shuffle", "seed": seed})
        return [b["name"] for b in r.json()["items"]]

    shown = [five(seed) for seed in range(1, 31)]
    assert five(7) == five(7)  # steady while someone types
    assert len({name for names in shown for name in names}) > 5
    assert any(not name.startswith(("Bannock", "Bardsley")) for names in shown for name in names)
