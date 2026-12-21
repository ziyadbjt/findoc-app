from datetime import date

from services import loi6921

TODAY = date(2026, 12, 21)


def test_amende_premier_mois_au_taux_bam():
    assert loi6921.amende(10_000, 1, taux_bam=2.25) == 225.0
    assert loi6921.amende(10_000, 30, taux_bam=2.25) == 225.0


def test_amende_majoree_par_mois_entame():
    # 31 jours = 2 mois entames : 2,25 % + 0,85 %
    assert loi6921.amende(10_000, 31, taux_bam=2.25) == 310.0
    # 95 jours = 4 mois entames : 2,25 % + 3 x 0,85 %
    assert loi6921.amende(10_000, 95, taux_bam=2.25) == 480.0


def test_pas_d_amende_sans_retard():
    assert loi6921.amende(10_000, 0) == 0.0


def test_echeance_par_defaut_60_jours_et_plafond_120():
    assert loi6921.echeance("2026-01-01") == date(2026, 3, 2)
    assert loi6921.echeance("2026-01-01", "2026-02-15") == date(2026, 2, 15)
    assert loi6921.echeance("2026-01-01", "2026-12-31") == date(2026, 5, 1)


def test_facture_payee_jamais_en_retard():
    facture = {"date_facture": "2026-01-01", "montant_ttc": 12_000, "paiement": "payee"}
    info = loi6921.situation(facture, TODAY)
    assert info["en_retard"] is False
    assert info["amende"] == 0.0


def test_facture_impayee_en_retard():
    facture = {"date_facture": "2026-10-01", "date_echeance": "2026-11-30", "montant_ttc": 12_000, "paiement": "en_attente"}
    info = loi6921.situation(facture, TODAY, taux_bam=2.25)
    assert info["retard_jours"] == 21
    assert info["amende"] == 270.0


def test_api_reconciliation_ignore_les_factures_payees(client, admin_headers):
    data = client.get("/reconciliation/2", headers=admin_headers).json()
    payees = [r for r in data["resultats"] if r["statut_paiement"] == "payee"]
    assert payees, "la base demo contient des factures payees"
    assert all(r["penalite_mad"] == 0 and not r["loi_6921"] for r in payees)
    assert data["retards_loi_6921"] == sum(1 for r in data["resultats"] if r["loi_6921"])
    assert data["retards_loi_6921"] < data["total_factures"]
