"""What the public may see of local creators, and who an event says is performing."""
import copy
import json
from pathlib import Path

from app.db import SessionLocal
from app.models import Record, ReviewItem, User

SEED = json.loads((Path(__file__).resolve().parents[2] / "data" / "seed" / "creators.json").read_text(encoding="utf-8"))
UNCONFIRMED = [(c, w) for c in SEED for w in c["works"] if w["ownership"] != "confirmed"]


def _keys(value) -> set:
    if isinstance(value, dict):
        return set(value) | {k for v in value.values() for k in _keys(v)}
    if isinstance(value, list):
        return {k for v in value for k in _keys(v)}
    return set()


def _work_ids(client) -> set:
    return {w["id"] for c in client.get("/api/v1/creators").json() for w in c["works"]}


def test_creators_are_public_and_carry_no_account_details(client):
    out = client.get("/api/v1/creators")
    assert out.status_code == 200 and len(out.json()) == len(SEED)
    assert not {"user_id", "email", "ownership", "image"} & _keys(out.json())
    assert not any(c["user_id"] and c["user_id"] in out.text for c in SEED)


def test_works_not_confirmed_as_the_creators_own_never_show(client):
    assert UNCONFIRMED
    shown = _work_ids(client)
    for creator, work in UNCONFIRMED:
        assert work["id"] not in shown
        detail = client.get(f"/api/v1/creators/{creator['id']}").json()
        assert all(w["id"] != work["id"] for w in detail["works"])
    assert shown == {w["id"] for c in SEED for w in c["works"] if w["ownership"] == "confirmed"}


def test_an_upload_waiting_or_turned_down_holds_the_work_back(client):
    assert "wk_ines_1" in _work_ids(client)
    with SessionLocal() as db:
        db.add(ReviewItem(id="rq_test_work", kind="creator_work", status="pending", submitted_by=None,
                          submitted="2026-11-28T09:00", data={"creator_id": "cr_ines", "work_id": "wk_ines_1"}))
        db.commit()
    try:
        for status, visible in (("pending", False), ("rejected", False), ("approved", True)):
            with SessionLocal() as db:
                db.get(ReviewItem, "rq_test_work").status = status
                db.commit()
            assert ("wk_ines_1" in _work_ids(client)) is visible, status
    finally:
        with SessionLocal() as db:
            db.delete(db.get(ReviewItem, "rq_test_work"))
            db.commit()


def test_only_works_open_to_selling_prints_carry_a_price(client):
    works = [w for c in client.get("/api/v1/creators").json() for w in c["works"]]
    assert any(w["price_from"] for w in works)
    assert all(w["price_from"] is None for w in works if not w["open_to_selling_prints"])


def test_a_closed_account_takes_its_creator_page_with_it(client):
    creator = next(c for c in SEED if c["user_id"])
    with SessionLocal() as db:
        db.get(User, creator["user_id"]).account_status = "suspended"
        db.commit()
    try:
        assert client.get(f"/api/v1/creators/{creator['id']}").status_code == 404
        assert all(c["id"] != creator["id"] for c in client.get("/api/v1/creators").json())
    finally:
        with SessionLocal() as db:
            db.get(User, creator["user_id"]).account_status = "active"
            db.commit()


def test_unknown_creator_is_not_found(client):
    assert client.get("/api/v1/creators/cr_nobody").status_code == 404


def test_an_event_names_its_performers(client):
    assert client.get("/api/v1/events/evt_001").json()["performers"] == [
        {"kind": "group", "id": "fergie-pipe-band", "name": "Fergie Pipe Band"}]
    assert [p["kind"] for p in client.get("/api/v1/events/evt_012").json()["performers"]] == ["business"]


def test_performers_with_nothing_public_are_left_out(client):
    hidden = next(c for c in SEED if c["user_id"])
    with SessionLocal() as db:
        record = db.get(Record, ("events", "evt_001"))
        before = copy.deepcopy(record.data)
        record.data = {**record.data, "performers": [
            {"kind": "creator", "id": "cr_ines"}, {"kind": "creator", "id": hidden["id"]},
            {"kind": "user", "id": hidden["user_id"]}, {"kind": "group", "id": "no-such-group"}]}
        db.get(User, hidden["user_id"]).account_status = "erased"
        db.commit()
    try:
        out = client.get("/api/v1/events/evt_001")
        assert [p["id"] for p in out.json()["performers"]] == ["cr_ines"]
        assert hidden["name"] not in out.text and hidden["user_id"] not in out.text
    finally:
        with SessionLocal() as db:
            db.get(Record, ("events", "evt_001")).data = before
            db.get(User, hidden["user_id"]).account_status = "active"
            db.commit()
