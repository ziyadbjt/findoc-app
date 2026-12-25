"""Delais de paiement et amendes, loi 69-21 (Maroc).

Regles appliquees :
- delai legal par defaut : 60 jours apres la date de facture ; un delai convenu ne
  peut pas depasser 120 jours (l'echeance de la facture est plafonnee a +120 jours) ;
- amende sur le montant non paye dans les delais : taux directeur de Bank Al-Maghrib
  pour le premier mois de retard, majore de 0,85 % par mois ou fraction de mois
  supplementaire (tout mois entame compte entierement) ;
- une facture payee n'est jamais en retard ni penalisee.

Le taux directeur se regle avec la variable d'environnement TAUX_BAM (en %).
"""

import math
import os
from datetime import date, datetime, timedelta
from typing import Any

DELAI_LEGAL_JOURS = 60
DELAI_MAX_CONVENU_JOURS = 120
MAJORATION_MENSUELLE = 0.85
JOURS_PAR_MOIS = 30

_STATUTS_PAYES = {"payee", "payée", "paye", "payé", "paid", "regle", "réglé", "reglee", "réglée"}


def taux_bam_defaut() -> float:
    try:
        return float(os.getenv("TAUX_BAM", "2.25"))
    except ValueError:
        return 2.25


def _get(facture: Any, champ: str) -> Any:
    if isinstance(facture, dict):
        return facture.get(champ)
    return getattr(facture, champ, None)


def _parse_date(valeur: Any) -> date | None:
    if not valeur:
        return None
    if isinstance(valeur, datetime):
        return valeur.date()
    if isinstance(valeur, date):
        return valeur
    try:
        return datetime.strptime(str(valeur)[:10], "%Y-%m-%d").date()
    except ValueError:
        return None


def est_payee(facture: Any) -> bool:
    return str(_get(facture, "paiement") or "").strip().lower() in _STATUTS_PAYES


def echeance(date_facture: Any, date_echeance: Any = None, delai_jours: int = DELAI_LEGAL_JOURS) -> date | None:
    emise = _parse_date(date_facture)
    prevue = _parse_date(date_echeance)
    if emise is None:
        return prevue
    plafond = emise + timedelta(days=DELAI_MAX_CONVENU_JOURS)
    if prevue is None:
        return emise + timedelta(days=delai_jours)
    return min(prevue, plafond)


def amende(montant: float, retard_jours: int, taux_bam: float | None = None) -> float:
    if retard_jours <= 0 or not montant or montant <= 0:
        return 0.0
    taux_bam = taux_bam_defaut() if taux_bam is None else taux_bam
    mois = math.ceil(retard_jours / JOURS_PAR_MOIS)
    taux = taux_bam + MAJORATION_MENSUELLE * (mois - 1)
    return round(montant * taux / 100, 2)


def situation(
    facture: Any,
    aujourd_hui: date | None = None,
    taux_bam: float | None = None,
    delai_jours: int = DELAI_LEGAL_JOURS,
) -> dict[str, Any]:
    aujourd_hui = aujourd_hui or date.today()
    ech = echeance(_get(facture, "date_facture"), _get(facture, "date_echeance"), delai_jours)
    payee = est_payee(facture)
    retard = 0 if payee or ech is None else max(0, (aujourd_hui - ech).days)
    return {
        "echeance": ech.isoformat() if ech else None,
        "payee": payee,
        "retard_jours": retard,
        "en_retard": retard > 0,
        "amende": amende(float(_get(facture, "montant_ttc") or 0), retard, taux_bam),
    }


def est_en_retard(facture: Any, aujourd_hui: date | None = None) -> bool:
    return situation(facture, aujourd_hui)["en_retard"]
