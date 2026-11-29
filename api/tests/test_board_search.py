"""Searching the board: approved posts only, by what they say and never by who wrote them."""
from tests.conftest import token

API = "/api/v1/board"


def search(client, q, **more):
    r = client.get(API, params={"q": q, "limit": 100, **more})
    assert r.status_code == 200, r.text
    return r.json()


def everything(client, **more):
    items, offset = [], 0
    while True:
        page = client.get(API, params={"limit": 100, "offset": offset, **more}).json()
        items += page["items"]
        offset += 100
        if offset >= page["total"]:
            return items


def test_finds_words_in_the_title_or_the_text_in_the_boards_own_order(client):
    found = search(client, "kirk street")
    assert found["total"] >= 1
    for p in found["items"]:
        said = f'{p["title"]} {p["body"]}'.lower()
        assert "kirk" in said and "street" in said
    order = [p["id"] for p in everything(client)]
    assert [p["id"] for p in found["items"]] == sorted((p["id"] for p in found["items"]), key=order.index)


def test_every_word_has_to_be_there(client):
    assert search(client, "kirk zzzznothing")["total"] == 0


def test_capitals_accents_and_apostrophes_dont_matter(client):
    plain = search(client, "kirk")["total"]
    assert search(client, "KIRK")["total"] == plain
    assert search(client, "Kírk")["total"] == plain
    assert search(client, "k'irk")["total"] == plain


def test_a_blank_search_shows_the_whole_board(client):
    whole = client.get(API).json()["total"]
    assert search(client, "   ")["total"] == whole


def test_who_wrote_a_post_cannot_be_searched(client):
    posts = everything(client)
    for author in sorted({p["author"] for p in posts if " " in p["author"]})[:25]:
        said_it = {p["id"] for p in posts if all(w in f'{p["title"]} {p["body"]}'.lower() for w in author.lower().split())}
        assert {p["id"] for p in search(client, author)["items"]} <= said_it, author


def test_search_works_with_a_type_and_with_pages(client):
    both = search(client, "the", kind="general")
    assert both["total"] and all(p["kind"] == "general" for p in both["items"])
    first = client.get(API, params={"q": "the", "limit": 5}).json()
    second = client.get(API, params={"q": "the", "limit": 5, "offset": 5}).json()
    assert first["total"] == second["total"] == search(client, "the")["total"]
    assert not {p["id"] for p in first["items"]} & {p["id"] for p in second["items"]}


def test_a_post_waiting_for_review_is_never_found(client):
    r = client.post(API, headers=token(client, "resident"),
                    json={"kind": "general", "title": "Quixotic zeppelin sighting", "body": "Waiting for an admin."})
    assert r.status_code == 201
    for headers in ({}, token(client, "resident"), token(client, "admin")):
        assert client.get(API, params={"q": "quixotic zeppelin"}, headers=headers).json()["total"] == 0


def test_a_very_long_search_is_turned_down(client):
    assert client.get(API, params={"q": "a" * 101}).status_code == 422
