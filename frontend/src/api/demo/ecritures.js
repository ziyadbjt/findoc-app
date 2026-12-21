// Regles d'imputation, alignees sur backend/services/claude.py (generer_ecritures, _default_pcm).

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100

const REGLES_PCM = [
  [/cnss|amo|cotisation/, "6174000", "Charges sociales"],
  [/loyer|location|bail/, "6131000", "Locations"],
  [/assurance|prime/, "6134000", "Assurances"],
  [/electricit|eau|energie|solaire/, "6125000", "Eau et electricite"],
  [/carburant|gasoil|essence|transport|logisti|fret/, "6142000", "Transport"],
  [/telecom|internet|fibre|telephon/, "6145000", "Telecommunications"],
  [/informat|logiciel|digital|cloud|maintenance|hebergement|licence/, "6133000", "Services informatiques"],
  [/honoraire|conseil|audit|consult|etude/, "6136000", "Honoraires"],
  [/print|imprim|papeterie|fourniture|bureau/, "6125400", "Fournitures de bureau"],
]

export function imputer(texte, type = "achat") {
  if (type === "vente") return { compte_pcm: "7111000", categorie: "Ventes de marchandises" }
  const haystack = String(texte || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  const regle = REGLES_PCM.find(([re]) => re.test(haystack))
  return regle
    ? { compte_pcm: regle[1], categorie: regle[2] }
    : { compte_pcm: "6111000", categorie: "Achats de marchandises" }
}

export function codeTiers(nom, prefixe = "FL") {
  const slug = String(nom || "").toUpperCase().normalize("NFD").replace(/[^A-Z0-9]/g, "").slice(0, 8)
  return `${prefixe}${slug || "INCONNU"}`
}

export function genererEcritures(facture) {
  const ht = round2(facture.montant_ht)
  const tva = round2(facture.tva)
  const ttc = round2(facture.montant_ttc)
  if (ttc <= 0) return []
  const nom = facture.fournisseur || ""
  const lignes = []
  const ajouter = (compte_pcm, libelle, debit, credit) =>
    lignes.push({
      id: facture.id * 10 + lignes.length + 1,
      facture_id: facture.id,
      journal: facture.type === "vente" ? "VT" : "AC",
      compte_pcm, libelle, debit, credit,
    })

  if (facture.type === "vente") {
    ajouter("342100", `Client ${nom}`, ttc, 0)
    if (tva) ajouter("445700", `TVA collectée ${facture.num_facture || ""}`.trim(), 0, tva)
    ajouter(facture.compte_pcm || "7111000", `Vente ${nom}`, 0, ht)
    return lignes
  }

  ajouter(facture.compte_pcm || "6111000", `Achat ${nom}`, ht, 0)
  if (tva) ajouter("344100", `TVA déductible ${facture.num_facture || ""}`.trim(), tva, 0)
  // Fournisseur etranger : retenue a la source de 10 % du HT.
  const ras = String(facture.code_tiers || "").startsWith("FE") ? round2(ht * 0.1) : 0
  if (ras) ajouter("445500", "RAS à reverser DGI 10 %", 0, ras)
  ajouter("401100", `Fournisseur ${nom}`, 0, round2(ttc - ras))
  return lignes
}
