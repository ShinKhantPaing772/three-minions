"""The one way the site matches typed words, shared by the lists the server searches."""
import unicodedata

SEARCH_MAX = 100  # the most anyone can type, the same as in web/lib/search.ts


def plain(text: str) -> str:
    """Lower case, without accents or apostrophes, so "seniors" finds "Seniors'" and "cafe" finds "café"."""
    flat = unicodedata.normalize("NFD", text.lower())
    return "".join(c for c in flat if not unicodedata.combining(c) and c not in "'\u2019")


def says_all(words: list[str], *parts: str | None) -> bool:
    """Whether every word appears somewhere in these. `words` come from plain(what_was_typed).split()."""
    said = plain(" ".join(p for p in parts if p))
    return all(w in said for w in words)
