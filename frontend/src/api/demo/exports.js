// Exports de la demo, memes feuilles et colonnes que backend/services/export.py.
import * as XLSX from "xlsx"
import { amendeFacture, echeance, overdueDays } from "../../utils/loi6921"
import { isoDay } from "./seed"

const r2 = (n) => Math.round(n * 100) / 100

export function classeurJournal(factures, ecritures) {
  const wb = XLSX.utils.book_new()
  const feuille = (nom, entetes, lignes) => {
    const ws = XLSX.utils.aoa_to_sheet([entetes, ...lignes])
    ws["!cols"] = entetes.map((h) => ({ wch: Math.min(Math.max(h.length + 2, 14), 28) }))
    XLSX.utils.book_append_sheet(wb, ws, nom)
  }
  const parId = new Map(factures.map((f) => [f.id, f]))

  feuille("Journal SAGE",
    ["Numero facture", "Date", "Exercice", "Traitement", "Compte PCM", "Code tiers", "Libelle", "Debit (MAD)", "Credit (MAD)"],
    ecritures.map((e) => {
      const f = parId.get(e.facture_id) || {}
      return [f.num_facture, f.date_facture, f.exercice_rattachement, f.traitement_comptable, e.compte_pcm, f.code_tiers, e.libelle, e.debit, e.credit]
    }))

  const balance = {}
  ecritures.forEach((e) => {
    const b = (balance[e.compte_pcm] ||= [0, 0])
    b[0] += e.debit
    b[1] += e.credit
  })
  feuille("Balance PCM", ["Compte PCM", "Debit total", "Credit total", "Solde"],
    Object.entries(balance).sort().map(([c, [d, cr]]) => [c, r2(d), r2(cr), r2(d - cr)]))

  const tva = {}
  factures.forEach((f) => {
    const m = (tva[String(f.date_facture).slice(0, 7)] ||= [0, 0])
    m[f.type === "vente" ? 0 : 1] += f.tva || 0
  })
  feuille("TVA mensuelle", ["Mois", "TVA collectee", "TVA deductible", "Solde DGI"],
    Object.entries(tva).sort().map(([m, [c, d]]) => [m, r2(c), r2(d), r2(c - d)]))

  feuille("Penalites Loi 69-21",
    ["Numero facture", "Fournisseur", "Date facture", "Echeance", "Retard (jours)", "Montant TTC", "Penalite"],
    factures.filter((f) => f.type !== "vente" && amendeFacture(f) > 0)
      .map((f) => [f.num_facture, f.fournisseur, f.date_facture, isoDay(echeance(f)), overdueDays(f), f.montant_ttc, amendeFacture(f)]))

  return new Blob([XLSX.write(wb, { type: "array", bookType: "xlsx" })], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  })
}

export function csvTva(dossier, factures, mois, annee) {
  const choix = factures.filter((f) => {
    const d = String(f.date_facture || "")
    const exercice = Number(f.exercice_rattachement || d.slice(0, 4))
    return (!annee || exercice === Number(annee)) && (!mois || !annee || Number(d.slice(5, 7)) === Number(mois))
  })
  const ventes = choix.filter((f) => f.type === "vente")
  const achats = choix.filter((f) => f.type !== "vente")
  const total = (rows) => r2(rows.reduce((s, f) => s + (f.tva || 0), 0))
  const ligne = (prefixe) => (f) => [`${prefixe} - ${f.fournisseur}`, f.montant_ht, f.montant_ht ? Math.round((f.tva / f.montant_ht) * 1000) / 10 : 0, f.tva]
  const solde = r2(total(ventes) - total(achats))
  const rows = [
    ["DECLARATION TVA (demonstration)"],
    ["Dossier", dossier.raison_sociale],
    ["Periode", mois && annee ? `${String(mois).padStart(2, "0")}/${annee}` : annee || "Tous"],
    [],
    ["RUBRIQUE", "BASE HT (MAD)", "TAUX TVA (%)", "TVA (MAD)"],
    ...ventes.map(ligne("Vente")), ["TOTAL TVA COLLECTEE", "", "", total(ventes)], [],
    ...achats.map(ligne("Achat")), ["TOTAL TVA DEDUCTIBLE", "", "", total(achats)], [],
    [solde >= 0 ? "TVA A PAYER" : "CREDIT DE TVA", "", "", Math.abs(solde)],
  ]
  return new Blob([`\ufeff${rows.map((r) => r.join(";")).join("\r\n")}`], { type: "text/csv;charset=utf-8" })
}
