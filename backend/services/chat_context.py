from datetime import datetime

from services import loi6921


def build_chat_context(db, dossier_id: int) -> dict:
    from models.schemas import Dossier, Ecriture, Facture

    dossier = db.query(Dossier).filter(Dossier.id == dossier_id).first()
    factures = db.query(Facture).filter(Facture.dossier_id == dossier_id).order_by(Facture.date_facture.desc()).all()
    facture_ids = [facture.id for facture in factures]
    ecritures = db.query(Ecriture).filter(Ecriture.facture_id.in_(facture_ids)).all() if facture_ids else []

    achats = [facture for facture in factures if (facture.type or "achat") == "achat"]
    ventes = [facture for facture in factures if facture.type == "vente"]
    situations = {facture.id: loi6921.situation(facture) for facture in factures}
    retards = [facture for facture in factures if situations[facture.id]["en_retard"]]
    penalties = round(sum(situations[facture.id]["amende"] for facture in retards), 2)

    dossier_payload = dossier.__dict__.copy() if dossier else {}
    dossier_payload.pop("_sa_instance_state", None)

    factures_payload = []
    for facture in factures:
        row = facture.__dict__.copy()
        row.pop("_sa_instance_state", None)
        factures_payload.append(row)

    ecritures_payload = []
    for ecriture in ecritures:
        row = ecriture.__dict__.copy()
        row.pop("_sa_instance_state", None)
        ecritures_payload.append(row)

    stats = {
        "generated_at": datetime.utcnow().isoformat(),
        "achats_ttc": round(sum(float(f.montant_ttc or 0) for f in achats), 2),
        "ventes_ttc": round(sum(float(f.montant_ttc or 0) for f in ventes), 2),
        "tva_deductible": round(sum(float(f.tva or 0) for f in achats), 2),
        "tva_collectee": round(sum(float(f.tva or 0) for f in ventes), 2),
        "factures_en_retard": len(retards),
        "penalites_totales": round(penalties, 2),
    }

    return {
        "dossier": dossier_payload,
        "factures": factures_payload,
        "ecritures": ecritures_payload,
        "stats": stats,
    }
