// Assistant de la demo : les reponses sont calculees par des regles sur les donnees du dossier.
// Dans la version complete, ces textes sont rediges par Claude (backend/services).
import { amendeFacture, isOverdue, isPaid, overdueDays } from "../../utils/loi6921"
import { formatMAD } from "../../utils/format"

const mad = (n) => `${formatMAD(Math.round(n || 0)).split(",")[0]} MAD`
const somme = (rows, key) => rows.reduce((s, f) => s + Number(f[key] || 0), 0)
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`

export function indicateurs(factures) {
  const achats = factures.filter((f) => (f.type || "achat") !== "vente")
  const ventes = factures.filter((f) => f.type === "vente")
  const retards = factures.filter((f) => isOverdue(f)).sort((a, b) => overdueDays(b) - overdueDays(a))
  const parTiers = (rows) => {
    const totaux = {}
    rows.forEach((f) => { totaux[f.fournisseur] = (totaux[f.fournisseur] || 0) + Number(f.montant_ttc || 0) })
    return Object.entries(totaux).sort((a, b) => b[1] - a[1])
  }
  const collectee = somme(ventes, "tva")
  const deductible = somme(achats, "tva")
  return {
    achats, ventes, retards,
    totalAchats: somme(achats, "montant_ttc"), totalVentes: somme(ventes, "montant_ttc"),
    margeHt: somme(ventes, "montant_ht") - somme(achats, "montant_ht"),
    collectee, deductible, soldeTva: collectee - deductible,
    amendes: retards.reduce((s, f) => s + amendeFacture(f), 0),
    fournisseurs: parTiers(achats), clients: parTiers(ventes),
    aRevoir: factures.filter((f) => f.validation_status === "a_verifier" || (f.confidence != null && f.confidence < 0.8)),
    aEncaisser: somme(ventes.filter((f) => !isPaid(f)), "montant_ttc"),
    aPayer: somme(achats.filter((f) => !isPaid(f)), "montant_ttc"),
  }
}

const ligneRetard = (f) => `- ${f.fournisseur} (${f.num_facture}) : ${mad(f.montant_ttc)}, ${overdueDays(f)} jours de retard`

const sujets = [
  [/tva/, (k) =>
    `TVA sur l'ensemble du dossier :\n- Collectée : ${mad(k.collectee)}\n- Déductible : ${mad(k.deductible)}\n- ${k.soldeTva >= 0 ? "À payer" : "Crédit"} : ${mad(Math.abs(k.soldeTva))}\n\nLe détail par mois ou par trimestre est dans Déclaration TVA.`],
  [/retard|p[eé]nalit|amende|69|relanc|impay|[eé]ch[eé]ance/, (k) => k.retards.length
    ? `${pluriel(k.retards.length, "facture")} en retard pour ${mad(somme(k.retards, "montant_ttc"))} :\n${k.retards.slice(0, 5).map(ligneRetard).join("\n")}\n\nAmende estimée selon la loi 69-21 : ${mad(k.amendes)}. Vous pouvez préparer un courrier depuis Relances.`
    : "Aucune facture en retard sur ce dossier."],
  [/tr[eé]sor|cash|encaiss|d[eé]caiss|solde/, (k) =>
    `Flux ouverts :\n- À encaisser : ${mad(k.aEncaisser)}\n- À payer : ${mad(k.aPayer)}\n- Position nette attendue : ${mad(k.aEncaisser - k.aPayer)}\n\nLa page Trésorerie projette ces flux dans le temps.`],
  [/client|vente|chiffre|\bca\b/, (k) =>
    `Ventes : ${mad(k.totalVentes)} TTC sur ${pluriel(k.ventes.length, "facture")}.\nPrincipaux clients :\n${k.clients.slice(0, 3).map(([n, t]) => `- ${n} : ${mad(t)}`).join("\n")}`],
  [/fournisseur|achat|d[eé]pense|charge/, (k) =>
    `Achats : ${mad(k.totalAchats)} TTC sur ${pluriel(k.achats.length, "facture")}.\nPrincipaux fournisseurs :\n${k.fournisseurs.slice(0, 3).map(([n, t]) => `- ${n} : ${mad(t)} (${Math.round((t / (k.totalAchats || 1)) * 100)} %)`).join("\n")}`],
  [/anomal|doublon|v[eé]rifi|revoir|valider/, (k) => k.aRevoir.length
    ? `${pluriel(k.aRevoir.length, "facture")} à revoir :\n${k.aRevoir.slice(0, 5).map((f) => `- ${f.fournisseur} (${f.num_facture}) : ${f.analyse_ai || "confiance faible"}`).join("\n")}`
    : "Aucune facture à revoir."],
]

function analyse(dossier, k) {
  const [top, montant] = k.fournisseurs[0] || ["aucun", 0]
  const part = Math.round((montant / (k.totalAchats || 1)) * 100)
  return [
    "Points forts",
    `- Marge brute HT de ${mad(k.margeHt)} sur les factures enregistrées.`,
    `- ${mad(k.aEncaisser)} restent à encaisser, pour ${mad(k.aPayer)} à payer.`,
    "",
    "Risques prioritaires",
    k.retards.length
      ? `- ${pluriel(k.retards.length, "facture")} en retard (${mad(somme(k.retards, "montant_ttc"))}), amende loi 69-21 estimée à ${mad(k.amendes)}.`
      : "- Aucun retard de paiement.",
    `- ${top} représente ${part} % des achats${part > 40 ? ", une dépendance à surveiller" : ""}.`,
    "",
    "Actions recommandées",
    k.retards.length ? `- Traiter d'abord ${k.retards[0].fournisseur}, en retard de ${overdueDays(k.retards[0])} jours.` : "- Maintenir le suivi des échéances.",
    k.aRevoir.length ? `- Revoir ${pluriel(k.aRevoir.length, "facture")} avant la clôture.` : "- Valider les écritures du mois.",
    "",
    `Appréciation : ${dossier.raison_sociale} présente ${k.soldeTva >= 0 ? `une TVA à payer de ${mad(k.soldeTva)}` : `un crédit de TVA de ${mad(-k.soldeTva)}`} et une activité ${k.margeHt >= 0 ? "bénéficiaire" : "déficitaire"}.`,
  ].join("\n")
}

export function repondre(message, dossier, factures) {
  const k = indicateurs(factures)
  const q = String(message || "").toLowerCase()
  if (/analyse|r[eé]sum|synth[eè]se|situation|bilan/.test(q)) return analyse(dossier, k)
  const sujet = sujets.find(([re]) => re.test(q))
  if (sujet) return sujet[1](k)
  return `Dossier ${dossier.raison_sociale} : ${pluriel(factures.length, "facture")}, ${mad(k.totalVentes)} de ventes et ${mad(k.totalAchats)} d'achats TTC.\n\nDans cette démo, je peux répondre sur : la TVA, les retards et pénalités, la trésorerie, les clients, les fournisseurs, les factures à revoir, ou faire une synthèse.`
}

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"]

export function rapport(dossier, toutes, mois, annee) {
  const prefixe = `${annee}-${String(mois).padStart(2, "0")}`
  const factures = toutes.filter((f) => String(f.date_facture || "").startsWith(prefixe))
  const titre = `Rapport mensuel, ${MOIS[mois - 1]} ${annee}\n${dossier.raison_sociale}`
  if (!factures.length) return `${titre}\n\nAucune facture enregistrée sur cette période.`
  const k = indicateurs(factures)
  return `${titre}

1. Activité
Ventes : ${mad(k.totalVentes)} TTC (${pluriel(k.ventes.length, "facture")})
Achats : ${mad(k.totalAchats)} TTC (${pluriel(k.achats.length, "facture")})
Marge brute HT : ${mad(k.margeHt)}

2. TVA du mois
Collectée : ${mad(k.collectee)}
Déductible : ${mad(k.deductible)}
${k.soldeTva >= 0 ? "À payer" : "Crédit"} : ${mad(Math.abs(k.soldeTva))}

3. Délais de paiement (loi 69-21)
${k.retards.length ? `${k.retards.map(ligneRetard).join("\n")}\nAmende estimée : ${mad(k.amendes)}` : "Aucune facture de ce mois n'est en retard."}

4. Points d'attention
${k.aRevoir.length ? k.aRevoir.map((f) => `- ${f.fournisseur} (${f.num_facture}) : ${f.analyse_ai || "à vérifier"}`).join("\n") : "Aucune anomalie relevée."}

Texte de démonstration calculé à partir des factures. La version complète le fait rédiger par Claude.`
}

// Affichage progressif, comme le flux de l'API.
export async function diffuser(texte, handlers = {}, delai = 14) {
  const morceaux = texte.match(/\s*\S+\s*/g) || []
  for (const m of morceaux) {
    await new Promise((r) => setTimeout(r, delai))
    handlers.onChunk?.(m)
  }
  handlers.onDone?.({})
  return {}
}
