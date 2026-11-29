"""Creator pages: public, confirmed works only, no accounts, small follower totals hidden."""
import json
from pathlib import Path

SEED = json.loads((Path(__file__).resolve().parents[2] / "data" / "seed" / "creators.json").read_text(encoding="utf-8"))


def test_every_creator_is_listed_without_an_account(client):
    rows = client.get("/api/v1/creators").json()
    assert len(rows) == len(SEED)
    assert "user_id" not in str(rows)
    # Followers are a total, shown only from 5 up.
    assert all(r["followers"] is None or r["followers"] >= 5 for r in rows)


def test_only_confirmed_works_are_shown(client):
    # wk_ines_2 is waiting on a "creator work" request in the queue.
    page = client.get("/api/v1/creators/cr_ines").json()
    ids = [w["id"] for w in page["works"]]
    assert "wk_ines_2" not in ids and "wk_ines_1" in ids
    assert page["works_being_checked"] == 1 and page["work_count"] == len(ids)
    assert "ownership" not in str(page) and "user_id" not in str(page)


def test_a_work_names_the_place_it_shows(client):
    seed = next(c for c in SEED for w in c["works"] if w.get("depicts_place_id") and w["ownership"] == "confirmed")
    work = next(w for w in client.get(f"/api/v1/creators/{seed['id']}").json()["works"] if w.get("depicts"))
    assert work["depicts"]["name"]


def test_unknown_creator_is_404(client):
    assert client.get("/api/v1/creators/cr_nobody").status_code == 404
