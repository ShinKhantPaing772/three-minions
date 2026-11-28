"""Which display names a new account may use.

A display name sits beside comments that appear at once, so someone calling themselves
"Demo Admin" or using a business's name could be believed. This refuses those and the easy
disguises. It can't catch every look-alike, and reports and admin review still matter.
"""
import re
import unicodedata

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Business, Record, User

# Words that claim a role on the site, wherever they appear in a name.
ROLE_WORDS = ("admin", "admins", "administrator", "moderator", "moderators", "official", "organizer", "organiser")
# Names the site itself uses.
SITE_NAMES = ("Fergie", "Town of Fergie", "A neighbour", "A neighbor")
# Alphabets with letters that pass for Latin ones.
LOOKALIKE_SCRIPTS = {"CYRILLIC", "GREEK", "ARMENIAN", "CHEROKEE"}

RESERVED = ("That name is reserved for the town, its businesses and groups, or site staff. "
            "Choose another, such as your own name.")

# Characters often swapped to get past a check. "i", "l" and "1" are treated as one.
_SWAPS = str.maketrans({"0": "o", "1": "i", "l": "i", "3": "e", "5": "s", "@": "a", "$": "s"})


def tidy(name: str) -> str:
    """The name as it will be stored: ordinary character forms and single spaces."""
    return " ".join(unicodedata.normalize("NFKC", name).split())


def _words(name: str) -> list[str]:
    """The name's words with case, accents and common swaps removed, for comparing only."""
    plain = "".join(c for c in unicodedata.normalize("NFKD", name) if not unicodedata.combining(c))
    return re.findall(r"[^\W_]+", plain.casefold().replace("&", " and ").translate(_SWAPS))


def _joined(name: str) -> str:
    """All the words run together, without a leading "the", so spacing can't hide a match."""
    words = _words(name)
    return "".join(words[1:] if words[:1] == ["the"] and len(words) > 1 else words)


def _taken(db: Session) -> set[str]:
    businesses = db.scalars(select(Business.name)).all()
    groups = [r.data.get("name") or "" for r in db.scalars(select(Record).where(Record.collection == "groups"))]
    staff = [u.display_name for u in db.scalars(select(User)) if u.is_demo or "admin" in (u.roles or [])]
    return {_joined(n) for n in (*SITE_NAMES, *businesses, *groups, *staff)}


def problem(db: Session, name: str) -> str | None:
    """Why a tidied name can't be used, or None if it can."""
    if any(unicodedata.category(c).startswith("C") for c in name):
        return "That name has hidden characters. Type it again."
    if len(name) < 2 or not any(c.isalpha() for c in name):
        return "Use a name of at least two characters, with a letter in it."
    scripts = {unicodedata.name(c, "").split(" ")[0] for c in name if c.isalpha()}
    if "LATIN" in scripts and scripts & LOOKALIKE_SCRIPTS:
        return "That name mixes alphabets, which can make it look like someone else's. Use one alphabet."
    roles = {_joined(w) for w in ROLE_WORDS}
    joined = _joined(name)
    if joined in roles or roles & set(_words(name)) or joined in _taken(db):
        return RESERVED
    return None
