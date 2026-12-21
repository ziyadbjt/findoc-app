import sqlite3
import os

from conftest import login


def test_demo_password_is_hashed_at_startup():
    with sqlite3.connect(os.environ["DB_PATH"]) as conn:
        hashes = [row[0] for row in conn.execute("SELECT hashed_password FROM users")]
    assert hashes and all(h.startswith("$2") for h in hashes)


def test_login_with_demo_account(client):
    assert login(client, "ziyad@cabinetchami.ma", "password123").status_code == 200
    assert login(client, "ziyad", "password123").status_code == 200


def test_old_hardcoded_password_no_longer_works(client):
    assert login(client, "ziyad", "ziyad123").status_code == 401


def test_wrong_password_rejected(client):
    assert login(client, "ziyad@cabinetchami.ma", "mauvais").status_code == 401


def test_register_requires_authentication(client):
    res = client.post("/auth/register", params={"email": "evil@x.com", "password": "p", "nom": "E", "role": "admin"})
    assert res.status_code == 401


def test_register_forbidden_for_non_admin(client, junior_headers):
    res = client.post(
        "/auth/register",
        params={"email": "evil2@x.com", "password": "p", "nom": "E", "role": "admin"},
        headers=junior_headers,
    )
    assert res.status_code == 403


def test_register_rejects_unknown_role(client, admin_headers):
    res = client.post(
        "/auth/register",
        params={"email": "x@x.com", "password": "p", "nom": "X", "role": "god"},
        headers=admin_headers,
    )
    assert res.status_code == 400


def test_admin_cannot_grant_super(client, admin_headers):
    res = client.post(
        "/admin/users",
        json={"email": "s@x.com", "password": "p", "nom": "S", "role": "super"},
        headers=admin_headers,
    )
    assert res.status_code == 403


def test_admin_status_and_page_need_admin(client, admin_headers, junior_headers):
    for path in ("/admin/status", "/admin"):
        assert client.get(path).status_code == 401
        assert client.get(path, headers=junior_headers).status_code == 403
        assert client.get(path, headers=admin_headers).status_code == 200


def test_list_users_works(client, admin_headers):
    res = client.get("/admin/users", headers=admin_headers)
    assert res.status_code == 200
    assert any(u["email"] == "ziyad@cabinetchami.ma" for u in res.json())


def test_upload_unknown_dossier_404(client, admin_headers):
    res = client.post(
        "/factures/9999/upload",
        files={"files": ("f.pdf", b"%PDF-1.4 test", "application/pdf")},
        headers=admin_headers,
    )
    assert res.status_code == 404


def test_upload_too_large_is_refused(client, admin_headers):
    big = b"%PDF-1.4\n" + b"0" * (1024 * 1024 + 10)
    res = client.post(
        "/factures/2/upload",
        files={"files": ("gros.pdf", big, "application/pdf")},
        headers=admin_headers,
    )
    assert res.status_code == 200
    result = res.json()["resultats"][0]
    assert result["statut"] == "erreur"
    assert "trop lourd" in result["erreur"]


def test_bank_statement_upload_too_large(client, admin_headers):
    big = b"0" * (1024 * 1024 + 10)
    res = client.post(
        "/reconciliation/2/upload",
        files={"file": ("releve.csv", big, "text/csv")},
        headers=admin_headers,
    )
    assert res.status_code == 413


def test_health_is_public(client):
    assert client.get("/health").json() == {"status": "ok"}


def test_chat_answer_without_ai_returns_local_answer(client, admin_headers):
    res = client.post("/chat/answer", json={"dossier_id": 2, "message": "quelles factures sont en retard ?"}, headers=admin_headers)
    assert res.status_code == 200
    assert res.json()["ok"] is True
    assert res.json()["answer"]
