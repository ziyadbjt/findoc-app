import os
import shutil
import sys
import tempfile
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
_TMP = tempfile.mkdtemp(prefix="findoc-tests-")

# Base de test isolee : copie de la base de demo, jamais la vraie.
shutil.copy(BACKEND_DIR / "findoc.db", os.path.join(_TMP, "findoc.db"))
os.environ["DB_PATH"] = os.path.join(_TMP, "findoc.db")
os.environ["SECRET_KEY"] = "test-secret-key-0123456789-abcdefghijklmnop"
os.environ["MAX_UPLOAD_MB"] = "1"
os.environ.pop("ANTHROPIC_API_KEY", None)
os.chdir(_TMP)  # les uploads atterrissent dans le dossier temporaire
sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402

DEMO_LOGIN = {"username": "ziyad@cabinetchami.ma", "password": "password123"}


@pytest.fixture(scope="session")
def client():
    return TestClient(main.app)


def login(client, username, password):
    res = client.post("/auth/login", data={"username": username, "password": password})
    return res


@pytest.fixture(scope="session")
def admin_headers(client):
    res = login(client, **DEMO_LOGIN)
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


@pytest.fixture(scope="session")
def junior_headers(client, admin_headers):
    res = client.post(
        "/admin/users",
        json={"email": "junior@test.ma", "password": "junior-pass", "nom": "Junior", "role": "junior"},
        headers=admin_headers,
    )
    assert res.status_code == 200, res.text
    res = login(client, "junior@test.ma", "junior-pass")
    return {"Authorization": f"Bearer {res.json()['access_token']}"}
