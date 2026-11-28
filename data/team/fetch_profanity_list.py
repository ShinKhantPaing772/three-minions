"""Fetch an open list of English profanities and slurs, used to keep vulgar words out of comments.

Source:   @dsojevic/profanity-list 1.0.0 on npm, file en.json
          https://www.npmjs.com/package/@dsojevic/profanity-list
License:  MIT, Copyright (c) 2021 David Sojevic. The license text is copied into the output.

Each term has an id, the spellings it matches ("|" between spellings, "*" meaning the letter
before it can repeat), tags, a severity from 1 (mild) to 4 (severe), and sometimes exceptions.
The terms are copied as published and in the published order. Each one gets a "source" field
saying where it came from. Nothing else is added (no dates), so a re-run gives the same file.

The package is pinned to one version and checked against the sha512 hash the npm registry
publishes for it, so the list can't change without this script changing too.

Which terms the site acts on is decided in api/app/services/wordfilter.py, not here.

Run from anywhere:  python data/team/fetch_profanity_list.py
Needs Python 3 and its standard library, plus an internet connection.
"""

import base64
import hashlib
import io
import json
import sys
import tarfile
import urllib.request
from pathlib import Path

OUT = Path(__file__).resolve().parent / "profanity_en.json"
TARBALL = "https://registry.npmjs.org/@dsojevic/profanity-list/-/profanity-list-1.0.0.tgz"
# The registry's published hash for 1.0.0 (dist.integrity at registry.npmjs.org/@dsojevic/profanity-list).
INTEGRITY = "sha512-3HxqpC2mCss1/t+PohaZBs4sZ444HY7DTQzg+R11Oep9a6zAMgcxHYFrC/RNB2ROgmgFeiO0Jbeyq+L57RTnNw=="
SOURCE = "@dsojevic/profanity-list 1.0.0 (npm), en.json"


def main() -> None:
    with urllib.request.urlopen(TARBALL, timeout=60) as r:
        raw = r.read()
    got = "sha512-" + base64.b64encode(hashlib.sha512(raw).digest()).decode()
    if got != INTEGRITY:
        sys.exit(f"The download doesn't match the published hash, so nothing was written. Got {got}")
    with tarfile.open(fileobj=io.BytesIO(raw), mode="r:gz") as tar:
        terms = json.load(tar.extractfile("package/en.json"))
        license_text = tar.extractfile("package/LICENSE").read().decode("utf-8")
    out = {
        "source": SOURCE,
        "source_url": TARBALL,
        "license": "MIT",
        "license_text": license_text,
        "terms": [{**term, "source": SOURCE} for term in terms],
    }
    with open(OUT, "w", encoding="utf-8", newline="\n") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"Wrote {len(terms)} terms to {OUT}")


if __name__ == "__main__":
    main()
