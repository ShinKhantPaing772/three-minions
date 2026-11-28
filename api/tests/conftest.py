import os
import tempfile

import pytest

_db = os.path.join(tempfile.mkdtemp(), "test.db")
os.environ["DATABASE_URL"] = f"sqlite:///{_db}"
os.environ["JWT_SECRET"] = "test-secret"

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402
from scripts.load_seed import main as load_seed  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def seeded():
    load_seed()


@pytest.fixture
def client():
    return TestClient(app)


def token(client, role: str) -> dict:
    r = client.post(f"/api/v1/auth/demo/{role}")
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}
