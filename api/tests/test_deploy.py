from app.core.config import Settings
from app.db import SessionLocal
from app.models import User
from scripts.load_seed import main as load_seed
from tests.conftest import token


def test_restart_keeps_existing_data():
    with SessionLocal() as db:
        db.add(User(id="u_restart_probe", display_name="Probe", roles=["resident"], data={}))
        db.commit()
    try:
        load_seed(if_empty=True)
        with SessionLocal() as db:
            assert db.get(User, "u_restart_probe") is not None
    finally:
        with SessionLocal() as db:
            probe = db.get(User, "u_restart_probe")
            if probe:
                db.delete(probe)
                db.commit()


def test_host_database_urls_use_psycopg():
    for url in ("postgres://u:p@h/db", "postgresql://u:p@h/db"):
        assert Settings(database_url=url).database_url == "postgresql+psycopg://u:p@h/db"
    assert Settings(database_url="sqlite:///./x.db").database_url == "sqlite:///./x.db"


def test_reset_ends_its_own_transaction_before_reloading(client, monkeypatch):
    """On Postgres, a reload that starts while the request still holds a transaction hangs for good."""
    from sqlalchemy.orm import Session

    import scripts.load_seed

    opened, still_open = [], []
    real_get = Session.get

    def spy_get(self, *args, **kwargs):
        opened.append(self)
        return real_get(self, *args, **kwargs)

    headers = token(client, "admin")
    monkeypatch.setattr(Session, "get", spy_get)
    monkeypatch.setattr(scripts.load_seed, "main",
                        lambda: still_open.extend(s for s in opened if s.in_transaction()))
    assert client.post("/api/v1/admin/reset-demo", headers=headers).status_code == 200
    assert opened and not still_open
