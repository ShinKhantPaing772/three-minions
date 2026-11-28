"""Keeps vulgar words out of comments and replies, which go live without review.

The words come from an open list we fetch, not one we wrote: data/team/profanity_en.json, made by
data/team/fetch_profanity_list.py from @dsojevic/profanity-list (MIT). Each term has a severity
from 1 (mild) to 4 (severe). We block BLOCK_FROM and up, apart from the spellings in ALLOWED.

Only whole words and phrases match, so "class", "Scunthorpe" and "Dickens" never trip it. Before
matching, text is folded: lower case, accents and invisible characters removed, symbol swaps
undone (@ for a, 0 for o, $ for s), and letters split up by spaces or dots joined again. Any
letter may be stretched ("soooo").

It can't judge meaning: insults that use no listed word, threats, and words masked with * get
through. People can still report those, as before.
"""
import json
import re
import unicodedata
from dataclasses import dataclass
from pathlib import Path

from fastapi import HTTPException

LIST = Path(__file__).resolve().parents[3] / "data" / "team" / "profanity_en.json"
BLOCK_FROM = 2  # 1 mild ("damn", "crap"), 2 medium, 3 strong, 4 severe

# Spellings in the list that we don't block, because each has an ordinary use on a town site.
ALLOWED = {
    # Words people use about themselves.
    "enby", "cishet", "transbian", "gaysian", "twink", "t-girl", "tgirl",
    # Everyday meanings: a flower, baseball, golf, cribbage, skeet shooting, riding, shirts,
    # sports, music lessons, courage, "poof, it's gone", a nickname, gear, soccer drills, gift
    # wrapping, and kisses at the end of a message.
    "pansy", "switch hitter", "threesome", "pegging", "skeet", "bareback", "collared", "domination",
    "fingering", "fingered", "spunk", "poof", "cissy", "cissie", "strap on", "ball kicking",
    "ball-kicking", "wrapping men", "xxx",
    # How churches talk about their services.
    "jesus christ",
    # A Muslim honorific, also used as a name.
    "haji", "hajji", "hadji",
    # Words people need to name health services, art and theatre, crimes, and hate symbols they
    # want reported.
    "sex", "nude", "nudity", "rape", "rapist", "date rape", "swastika", "svastika", "suastika",
    "neonazi", "neo-nazi", "neo nazi",
}

# Our additions to the list's own exceptions, written the same way ("*" is the listed word).
EXTRA_EXCEPTIONS = {"cum": ["* laude"], "pussy": ["* willow", "* willows"]}

_LETTER = r"[^\W\d_]"
_WORD = re.compile(f"{_LETTER}+")
_GAP = r"[\W_]+"
# The same letter twice or more, so "soooo" and "so" share a key.
_REPEATS = re.compile(r"(.)\1+")
# Three or more single letters with one space, dot, dash, underscore or star between them.
_SPACED = re.compile(rf"(?<!{_LETTER})(?:{_LETTER}[ .\-_*]){{2,}}{_LETTER}(?!{_LETTER})")
# Symbols people use for letters. "1" and "|" can stand for i or l, so both readings are tried.
_SWAPS = [str.maketrans({"@": "a", "4": "a", "0": "o", "1": "i", "!": "i", "|": "i", "3": "e",
                         "5": "s", "$": "s", "7": "t", "9": "g"}),
          str.maketrans({"@": "a", "4": "a", "0": "o", "1": "l", "!": "i", "|": "l", "3": "e",
                         "5": "s", "$": "s", "7": "t", "9": "g"})]
_ENDINGS = "!?.,;:)]}'\""


@dataclass(frozen=True)
class _Term:
    word: str  # the spelling that matched, shown to the writer
    exceptions: tuple[str, ...]


def _key(word: str) -> str:
    return _REPEATS.sub(r"\1", word)


def _pattern(spelling: str) -> str:
    """'shit' becomes 's+h+i+t+', so any letter may repeat. A space matches any gap between
    words, and a hyphen may be left out ("cream-pie" never matches "cream pie")."""
    out = []
    for ch in spelling:
        if ch == " ":
            out.append(_GAP)
        elif ch == "-":
            out.append("-?")
        elif ch.isalpha():
            out.append(re.escape(ch) + "+")
        else:
            out.append(re.escape(ch))
    return "".join(out)


def _load(path: Path):
    """Single words go in a dict for a quick lookup per word; phrases are searched for, but only
    when their first word is in the text."""
    words: dict[str, list[tuple[re.Pattern, _Term]]] = {}
    phrases: list[tuple[str | None, re.Pattern, _Term]] = []
    for entry in json.loads(path.read_text(encoding="utf-8"))["terms"]:
        if entry["severity"] < BLOCK_FROM:
            continue
        exceptions = tuple(entry.get("exceptions") or ()) + tuple(EXTRA_EXCEPTIONS.get(entry["id"], ()))
        for spelling in entry["match"].split("|"):
            spelling = spelling.replace("*", "")  # "*" in the list means a letter may repeat, as here
            if spelling in ALLOWED:
                continue
            term = _Term(spelling, exceptions)
            forms = [spelling, spelling.replace("-", "")] if "-" in spelling else [spelling]
            for form in forms:
                if form.isalpha():
                    words.setdefault(_key(form), []).append((re.compile(_pattern(form)), term))
                else:
                    first = _WORD.match(form)
                    phrases.append((_key(first.group()) if first else None,
                                    re.compile(f"(?<!{_LETTER}){_pattern(form)}(?!{_LETTER})"), term))
    if not words:
        raise RuntimeError(f"No words to block were loaded from {path}")
    return words, phrases


# Loaded when the API starts, so a missing or broken list stops the server instead of letting
# everything through.
_WORDS, _PHRASES = _load(LIST)


def _fold(text: str) -> str:
    text = unicodedata.normalize("NFKD", text)
    text = "".join(c for c in text if not unicodedata.combining(c) and unicodedata.category(c) != "Cf")
    return text.casefold()


def _swap(text: str, table: dict) -> str:
    """Read symbols as letters inside words: "sh!t" becomes "shit", but "shit!" keeps its "!"."""
    out = []
    for token in text.split():
        core = token.rstrip(_ENDINGS)
        if any(c.isalpha() for c in core):
            token = core.translate(table) + token[len(core):]
        out.append(token)
    return " ".join(out)


def _versions(text: str) -> set[str]:
    plain = _fold(text)
    found = {plain, *(_swap(plain, table) for table in _SWAPS)}
    return found | {_SPACED.sub(lambda m: re.sub(r"[ .\-_*]", "", m.group()), v) for v in found}


def _excused(text: str, start: int, end: int, exceptions: tuple[str, ...]) -> bool:
    """The list's exceptions that reach past the word, like "* hound". The others only matter
    for matches inside a longer word, which we never make."""
    matched = re.escape(text[start:end])
    for exception in exceptions:
        if " " not in exception:
            continue
        rx = _GAP.join(re.escape(part).replace(r"\*", matched) for part in exception.split(" "))
        if exception.startswith("*") and re.compile(rx).match(text, start):
            return True
        if exception.endswith("*") and re.search(f"{rx}$", text[:end]):
            return True
    return False


def find_blocked(text: str) -> str | None:
    """The listed word or phrase in `text` that we don't allow, or None."""
    for version in _versions(text):
        tokens = list(_WORD.finditer(version))
        keys = {_key(t.group()) for t in tokens}
        for t in tokens:
            for rx, term in _WORDS.get(_key(t.group()), ()):
                if rx.fullmatch(t.group()) and not _excused(version, t.start(), t.end(), term.exceptions):
                    return term.word
        for first, rx, term in _PHRASES:
            if first is None or first in keys:
                for m in rx.finditer(version):
                    if not _excused(version, m.start(), m.end(), term.exceptions):
                        return term.word
    return None


def check_clean(text: str, what: str = "comment") -> None:
    """Refuse text with a word we don't allow, and say which word, so it's easy to fix."""
    word = find_blocked(text)
    if word:
        raise HTTPException(422, f'Your {what} has a word we don\'t allow here: "{word}". '
                                 "Please change it and try again.")
