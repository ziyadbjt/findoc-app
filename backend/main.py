import os
import sqlite3

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from models import schemas
from models.database import engine
from routers import admin, auth, chat, dossiers, factures, learning, reconciliation, relances
from routers.auth import hash_password


schemas.Base.metadata.create_all(bind=engine)

_DB_PATH = os.getenv("DB_PATH", os.path.join(os.path.dirname(__file__), "findoc.db"))
_NEW_COLS = [
    ("if_number", "TEXT"),
    ("rc_number", "TEXT"),
    ("cnss_number", "TEXT"),
    ("capital_social", "REAL"),
    ("adresse", "TEXT"),
    ("telephone", "TEXT"),
    ("email_societe", "TEXT"),
    ("site_web", "TEXT"),
    ("logo_hue", "INTEGER"),
    ("exercice_courant", "INTEGER"),
]
_FACTURE_NEW_COLS = [
    ("stored_filename", "TEXT"),
    ("exercice_rattachement", "INTEGER"),
    ("traitement_comptable", "TEXT"),
    ("analyse_ai", "TEXT"),
    ("validation_status", "TEXT"),
    ("texte_source", "TEXT"),
    ("ocr_payload", "TEXT"),
]
_USER_NEW_COLS = [
    ("username", "TEXT"),
]
with sqlite3.connect(_DB_PATH) as connection:
    user_existing = {row[1] for row in connection.execute("PRAGMA table_info(users)")}
    for col, typ in _USER_NEW_COLS:
        if col not in user_existing:
            connection.execute(f"ALTER TABLE users ADD COLUMN {col} {typ}")
    connection.execute("CREATE UNIQUE INDEX IF NOT EXISTS ix_users_username ON users(username) WHERE username IS NOT NULL AND username != ''")
    connection.execute(
        """
        UPDATE users
        SET username = 'ziyad'
        WHERE (username IS NULL OR username = '')
          AND lower(email) IN ('ziyad@cabinetchami.ma', 'ziyad@findoc.local')
        """
    )
    # Les anciens comptes pouvaient avoir un mot de passe stocke en clair : on le chiffre en bcrypt.
    for user_id, password in connection.execute(
        "SELECT id, hashed_password FROM users WHERE hashed_password IS NOT NULL AND hashed_password NOT LIKE '$2%'"
    ).fetchall():
        connection.execute("UPDATE users SET hashed_password = ? WHERE id = ?", (hash_password(password), user_id))
    existing = {row[1] for row in connection.execute("PRAGMA table_info(dossiers)")}
    for col, typ in _NEW_COLS:
        if col not in existing:
            connection.execute(f"ALTER TABLE dossiers ADD COLUMN {col} {typ}")
    facture_existing = {row[1] for row in connection.execute("PRAGMA table_info(factures)")}
    for col, typ in _FACTURE_NEW_COLS:
        if col not in facture_existing:
            connection.execute(f"ALTER TABLE factures ADD COLUMN {col} {typ}")

def _bootstrap_admin():
    """Cree le premier compte admin a partir de ADMIN_EMAIL / ADMIN_PASSWORD si la base n'a aucun utilisateur."""
    email = os.getenv("ADMIN_EMAIL", "").strip().lower()
    password = os.getenv("ADMIN_PASSWORD", "")
    if not email or not password:
        return
    with sqlite3.connect(_DB_PATH) as connection:
        if connection.execute("SELECT COUNT(*) FROM users").fetchone()[0]:
            return
        connection.execute(
            "INSERT INTO users (email, hashed_password, nom, role, created_at) VALUES (?, ?, ?, 'admin', CURRENT_TIMESTAMP)",
            (email, hash_password(password), os.getenv("ADMIN_NOM", "Administrateur")),
        )


_bootstrap_admin()

app = FastAPI(
    title="FinDoc Backend API",
    summary="API de gestion documentaire et comptable pour FinDoc.",
    description=(
        "Cette API centralise les flux principaux de FinDoc : authentification, dossiers, "
        "upload et extraction de factures, reconciliation bancaire, chat IA et export Excel.\n\n"
        "Ordre de lecture recommande dans /docs :\n"
        "1. Authentification\n"
        "2. Dossiers\n"
        "3. Factures\n"
        "4. Reconciliation bancaire\n"
        "5. Chat IA"
    ),
    version="2.4.0",
    contact={"name": "FinDoc", "email": "support@findoc.app"},
)

# Origines autorisees en production (ex. l'URL Vercel du frontend), separees par des virgules.
_FRONTEND_ORIGINS = [o.strip().rstrip("/") for o in os.getenv("FRONTEND_ORIGINS", "").split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        *_FRONTEND_ORIGINS,
    ],
    allow_origin_regex=r"https?://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(dossiers.router)
app.include_router(factures.router)
app.include_router(reconciliation.router)
app.include_router(chat.router)
app.include_router(learning.router)
app.include_router(admin.router)
app.include_router(relances.router)


@app.get(
    "/",
    tags=["system"],
    summary="Verifier que l'API est en ligne",
    description="Retourne un message simple confirmant que le backend FinDoc fonctionne.",
)
def root():
    return {
        "message": "FinDoc API is running",
        "docs": "/docs",
        "admin": "/admin",
        "status": "/admin/status",
    }


@app.get("/health", tags=["system"], summary="Sonde de sante pour l'hebergeur")
def health():
    return {"status": "ok"}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000, reload=True)
