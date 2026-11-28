"""The check that keeps vulgar words out of board replies and event comments.

Words to test with are read from the fetched list, so no swear words are typed into the repo."""
import json
from collections import defaultdict, deque

import pytest

from app.services import ratelimit, wordfilter
from app.services.wordfilter import ALLOWED, BLOCK_FROM, EXTRA_EXCEPTIONS, LIST, find_blocked
from tests.conftest import token

API = "/api/v1"
TERMS = json.loads(LIST.read_text(encoding="utf-8"))["terms"]


def spellings(keep) -> set[str]:
    return {s.replace("*", "") for t in TERMS if keep(t) for s in t["match"].split("|")}


EVERY = spellings(lambda t: True)
BLOCKED = spellings(lambda t: t["severity"] >= BLOCK_FROM) - ALLOWED
MILD = spellings(lambda t: t["severity"] < BLOCK_FROM) - BLOCKED
# A blocked word with letters people swap for symbols, to disguise in the tests below.
WORD = min(w for w in BLOCKED if w.isalpha() and len(w) >= 4 and set(w) & set("aeios"))


@pytest.fixture(autouse=True)
def fresh_rate_limits(monkeypatch):
    """Other test files post replies too; these tests shouldn't depend on how many."""
    monkeypatch.setattr(ratelimit, "_hits", defaultdict(deque))


def test_every_blocked_spelling_is_caught():
    assert sorted(s for s in BLOCKED if find_blocked(f"Well, {s}!") is None) == []


@pytest.mark.parametrize("disguise", [
    str.upper,
    lambda w: w.translate(str.maketrans("aeiou", "áéíöü")),
    lambda w: w.translate(str.maketrans("aeios", "@310$")),
    lambda w: w[0] + w[1] * 5 + w[2:],
    " ".join,
    ".".join,
    lambda w: w[:2] + "​" + w[2:],
    lambda w: f"({w})",
    lambda w: f"{w}!!!",
])
def test_disguised_spellings_are_caught(disguise):
    assert find_blocked(f"Honestly {disguise(WORD)} today") is not None


@pytest.mark.parametrize("text", [
    "Is there parking near the class?", "Scunthorpe", "A cocktail night at the Dickens market",
    "We'll assess the grass", "The therapist's office is upstairs", "Sussex and Essex",
    "Cucumber and cumin salad", "Please sign the document", "Analysis of the canal", "Hello!",
    "Ho ho ho", "Hot dogs with sauerkraut", "Banana cream pie", "Our coon hound is lost",
    "Shiitake mushrooms", "Peacocks and cockatoos", "Spicy and suspicious", "The basement",
    "Summa cum laude!", "Pussy willows are out", "Strap on your skates", "Pansy seeds",
    "Celebrating Jesus Christ at the 7 PM service", "Our switch hitter", "Golf threesome needs a fourth",
    "Pegging at cribbage night", "Same-sex couples welcome", "Hajji Ali's bakery",
    "5 tickets for $10", "Meet at 10:00 @ the park",
])
def test_everyday_words_pass(text):
    assert find_blocked(text) is None


def test_mild_words_pass():
    assert sorted(s for s in MILD if find_blocked(f"Well, {s}!")) == []


def test_allowed_spellings_are_in_the_list_and_pass():
    assert ALLOWED - EVERY == set()  # a typo would quietly allow nothing
    assert set(EXTRA_EXCEPTIONS) <= {t["id"] for t in TERMS}
    assert sorted(s for s in ALLOWED if find_blocked(f"Well, {s}!")) == []


def test_no_seed_text_is_blocked():
    """The Fergie seed is ordinary town text, so anything the check finds in it is a false alarm."""
    caught = []

    def walk(value, where):
        if isinstance(value, str):
            if word := find_blocked(value):
                caught.append((where, word))
        elif isinstance(value, dict):
            for v in value.values():
                walk(v, where)
        elif isinstance(value, list):
            for v in value:
                walk(v, where)

    for path in sorted((LIST.parents[1] / "seed").glob("*.json")):
        walk(json.loads(path.read_text(encoding="utf-8")), path.name)
    assert caught == []


def test_a_missing_list_stops_the_server(tmp_path):
    with pytest.raises(FileNotFoundError):
        wordfilter._load(tmp_path / "missing.json")


def test_the_api_image_includes_the_list():
    dockerfile = (LIST.parents[2] / "api" / "Dockerfile").read_text(encoding="utf-8")
    assert "COPY data/team/profanity_en.json /data/team/profanity_en.json" in dockerfile


def _first_post(client) -> str:
    return client.get(f"{API}/board").json()["items"][0]["id"]


def _replies(client, post: str) -> list:
    return client.get(f"{API}/board/{post}").json()["replies"]


def test_a_reply_with_a_blocked_word_is_refused_and_not_saved(client):
    resident = token(client, "resident")
    post = _first_post(client)
    before = _replies(client, post)
    r = client.post(f"{API}/board/{post}/replies", headers=resident, json={"text": f"What a {WORD} idea"})
    assert r.status_code == 422
    assert r.json()["detail"].startswith("Your reply has a word we don't allow here")
    assert _replies(client, post) == before
    ok = client.post(f"{API}/board/{post}/replies", headers=resident, json={"text": "What a lovely idea"})
    assert ok.status_code == 201


def test_an_edit_cannot_add_a_blocked_word(client):
    resident = token(client, "resident")
    post = _first_post(client)
    rid = client.post(f"{API}/board/{post}/replies", headers=resident, json={"text": "See you there"}).json()["id"]
    r = client.patch(f"{API}/board/replies/{rid}", headers=resident, json={"text": f"See you there, {WORD}"})
    assert r.status_code == 422
    assert next(x for x in _replies(client, post) if x["id"] == rid)["text"] == "See you there"


def _comments_url(client) -> str:
    return f"{API}/events/{client.get(f'{API}/events').json()[0]['id']}/comments"


def test_an_event_comment_with_a_blocked_word_is_refused_and_not_saved(client):
    resident = token(client, "resident")
    url = _comments_url(client)
    before = client.get(url).json()
    r = client.post(url, headers=resident, json={"text": f"What a {WORD} event"})
    assert r.status_code == 422
    assert r.json()["detail"].startswith("Your comment has a word we don't allow here")
    assert client.get(url).json() == before
    assert client.post(url, headers=resident, json={"text": "What a lovely event"}).status_code == 201


def test_an_event_comment_edit_cannot_add_a_blocked_word(client):
    resident = token(client, "resident")
    url = _comments_url(client)
    cid = client.post(url, headers=resident, json={"text": "Is there parking nearby?"}).json()["id"]
    r = client.patch(f"{url}/{cid}", headers=resident, json={"text": f"Is there parking nearby, {WORD}?"})
    assert r.status_code == 422
    assert next(c for c in client.get(url).json() if c["id"] == cid)["text"] == "Is there parking nearby?"
