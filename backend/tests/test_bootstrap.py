import os
import sqlite3
import subprocess
import sys
import tempfile
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]


def test_premier_admin_cree_sur_base_vide():
    with tempfile.TemporaryDirectory() as tmp:
        db = os.path.join(tmp, "vide.db")
        env = {
            **os.environ,
            "DB_PATH": db,
            "UPLOAD_DIR": os.path.join(tmp, "uploads"),
            "SECRET_KEY": "x" * 40,
            "ADMIN_EMAIL": "Admin@Cabinet.ma",
            "ADMIN_PASSWORD": "motdepasse-solide",
        }
        subprocess.run([sys.executable, "-c", "import main"], cwd=BACKEND_DIR, env=env, check=True)
        with sqlite3.connect(db) as conn:
            rows = conn.execute("SELECT email, role, hashed_password FROM users").fetchall()
        assert len(rows) == 1
        email, role, hashed = rows[0]
        assert (email, role) == ("admin@cabinet.ma", "admin")
        assert hashed.startswith("$2")
