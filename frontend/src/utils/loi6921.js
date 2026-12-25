// Delais de paiement et amendes, loi 69-21 (Maroc). Meme regles que backend/services/loi6921.py :
// - echeance : date de facture + 60 jours par defaut, plafonnee a 120 jours ;
// - amende : taux directeur BAM le premier mois, + 0,85 % par mois ou fraction de mois
//   supplementaire (tout mois entame compte entierement) ;
// - une facture payee n'est jamais en retard.

export const TAUX_BAM = Number(import.meta.env.VITE_TAUX_BAM || 2.25)
export const MAJORATION_MENSUELLE = 0.85
export const DELAI_LEGAL_JOURS = 60
const DELAI_MAX_JOURS = 120
const JOUR_MS = 86400000

const STATUTS_PAYES = new Set(["payee", "payée", "paye", "payé", "paid", "regle", "réglé", "reglee", "réglée"])

const parseDate = (value) => {
  if (!value) return null
  const d = new Date(String(value).slice(0, 10))
  return Number.isNaN(d.getTime()) ? null : d
}

export function isPaid(facture) {
  return STATUTS_PAYES.has(String(facture?.paiement || "").trim().toLowerCase())
}

export function echeance(facture) {
  const emise = parseDate(facture?.date_facture)
  const prevue = parseDate(facture?.date_echeance)
  if (!emise) return prevue
  if (!prevue) return new Date(emise.getTime() + DELAI_LEGAL_JOURS * JOUR_MS)
  const plafond = new Date(emise.getTime() + DELAI_MAX_JOURS * JOUR_MS)
  return prevue < plafond ? prevue : plafond
}

export function overdueDays(facture, now = new Date()) {
  if (isPaid(facture)) return 0
  const ech = echeance(facture)
  if (!ech) return 0
  return Math.max(0, Math.floor((now - ech) / JOUR_MS))
}

export function amende(montant, jours, tauxBam = TAUX_BAM) {
  if (!jours || jours <= 0 || !montant || montant <= 0) return 0
  const mois = Math.ceil(jours / 30)
  const taux = tauxBam + MAJORATION_MENSUELLE * (mois - 1)
  return Math.round(montant * taux) / 100
}

export function amendeFacture(facture, now = new Date()) {
  return amende(facture?.montant_ttc || 0, overdueDays(facture, now))
}

export function isOverdue(facture, now = new Date()) {
  return overdueDays(facture, now) > 0
}

export const REGLE_AMENDE = `taux BAM ${TAUX_BAM.toFixed(2).replace(".", ",")} % le 1er mois, + 0,85 % par mois entamé`
