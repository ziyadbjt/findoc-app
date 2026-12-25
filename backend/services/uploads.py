import os

from fastapi import HTTPException, UploadFile
from sqlalchemy.orm import Session

from models.schemas import Dossier

MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "20"))
MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024
_CHUNK = 1024 * 1024


def require_dossier(db: Session, dossier_id: int) -> Dossier:
    dossier = db.query(Dossier).filter(Dossier.id == dossier_id).first()
    if not dossier:
        raise HTTPException(status_code=404, detail="Dossier introuvable")
    return dossier


def save_upload(file: UploadFile, path: str) -> int:
    """Copy an upload to disk, refusing anything larger than MAX_UPLOAD_MB."""
    written = 0
    try:
        with open(path, "wb") as handle:
            while chunk := file.file.read(_CHUNK):
                written += len(chunk)
                if written > MAX_UPLOAD_BYTES:
                    raise HTTPException(
                        status_code=413,
                        detail=f"Fichier trop lourd : {file.filename} (max {MAX_UPLOAD_MB} Mo)",
                    )
                handle.write(chunk)
    except HTTPException:
        if os.path.exists(path):
            os.remove(path)
        raise
    if written == 0:
        os.remove(path)
        raise HTTPException(status_code=400, detail=f"Fichier vide : {file.filename}")
    return written
