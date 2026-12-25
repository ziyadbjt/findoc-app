// Jeu de donnees fictif. Toutes les societes sont inventees. Les dates sont calculees par
// rapport au jour de la visite pour que la demo reste actuelle.
import { codeTiers, imputer } from "./ecritures"

const JOUR = 86400000
export const isoDay = (date) => new Date(date).toISOString().slice(0, 10)

const round2 = (n) => Math.round(n * 100) / 100

const DOSSIERS = [
  {
    id: 2, raison_sociale: "ATLAS INDUSTRIES SA", ice: "001234567890123", if_number: "12345678",
    rc_number: "123456 Casa", cnss_number: "9876543", capital_social: 5000000, forme_juridique: "SA",
    ville: "Casablanca", adresse: "Zone industrielle, Casablanca", telephone: "+212 500 000 001",
    email_societe: "contact@atlas-industries.example", site_web: "atlas-industries.example",
    secteur: "Industrie", regime_tva: "debits", logo_hue: 168,
  },
  {
    id: 3, raison_sociale: "RIAD ZELLIGE SARL", ice: "002345678901234", if_number: "23456789",
    rc_number: "45678 Marrakech", cnss_number: "8765432", capital_social: 300000, forme_juridique: "SARL",
    ville: "Marrakech", adresse: "Médina, Marrakech", telephone: "+212 500 000 002",
    email_societe: "contact@riad-zellige.example", site_web: "riad-zellige.example",
    secteur: "Hôtellerie", regime_tva: "encaissements", logo_hue: 28,
  },
  {
    id: 4, raison_sociale: "SOUSS PRIMEURS SARL", ice: "003456789012345", if_number: "34567890",
    rc_number: "56789 Agadir", cnss_number: "7654321", capital_social: 1000000, forme_juridique: "SARL",
    ville: "Agadir", adresse: "Parc agro-industriel, Agadir", telephone: "+212 500 000 003",
    email_societe: "contact@souss-primeurs.example", site_web: "souss-primeurs.example",
    secteur: "Agroalimentaire", regime_tva: "debits", logo_hue: 100,
  },
]

// nom, objet, HT de base, taux TVA, age en jours de chaque facture, options
const FLUX = {
  2: {
    achats: [
      ["IMMO ZERKTOUNI SARL", "Location atelier", 18000, 20, [20, 50, 80, 110, 140, 170, 200, 230, 260, 290], { fixe: true }],
      ["ACIERS DU LITTORAL SA", "Matières premières", 42000, 20, [12, 41, 74, 103, 133, 166, 195, 226, 258, 288], { retard: [103] }],
      ["MEDINA PRINT SARL", "Fournitures imprimerie", 6200, 20, [9, 68, 128, 188, 248], { doublon: 9 }],
      ["NORDIC CLOUD AB", "Licences logiciel cloud", 14500, 20, [15, 76, 136, 196, 256], { etranger: true }],
      ["CHAOUIA ENERGIE SA", "Électricité atelier", 7400, 14, [17, 47, 78, 108, 138, 169, 199, 229, 259, 289], {}],
      ["RAPID FRET MAROC SARL", "Transport marchandises", 9800, 14, [25, 84, 144, 204, 264], { retard: [84] }],
      ["CABINET BENNIS CONSEIL", "Honoraires conseil", 15000, 20, [72, 162, 252], { retard: [72] }],
    ],
    ventes: [
      ["BTP HORIZON SA", "Pièces usinées", 86000, 20, [8, 38, 98, 158, 218, 278], {}],
      ["COOPERATIVE AL AMAL", "Structures métalliques", 54000, 20, [22, 82, 142, 202, 262], { retard: [82] }],
      ["TANGER MECANIQUE SARL", "Sous-ensembles", 61500, 20, [31, 61, 121, 181, 241], { retard: [121] }],
      ["OASIS EQUIPEMENTS SARL", "Pièces sur mesure", 38000, 20, [14, 104, 164, 224, 284], {}],
    ],
  },
  3: {
    achats: [
      ["BLANCHISSERIE DU SUD SARL", "Entretien du linge", 4200, 20, [10, 40, 70, 100, 130, 160], {}],
      ["MARCHE CENTRAL FOOD SARL", "Achats alimentaires", 11800, 10, [6, 36, 66, 96, 126, 156], { retard: [96] }],
      ["PALMERAIE ENERGIE SA", "Électricité", 5300, 14, [18, 48, 79, 109, 139], {}],
    ],
    ventes: [
      ["VOYAGES CARAVANE SARL", "Séjours groupe", 32000, 10, [7, 37, 67, 97, 127, 157], {}],
      ["EVENTS ATLAS SARL", "Séminaire entreprise", 24500, 20, [28, 88, 148], { retard: [88] }],
    ],
  },
  4: {
    achats: [
      ["AGRI SEMENCES SARL", "Semences et plants", 27000, 20, [16, 77, 137, 197], { retard: [77] }],
      ["FROID SERVICE SARL", "Maintenance chambre froide", 8900, 20, [26, 86, 146, 206], {}],
      ["RAPID FRET MAROC SARL", "Transport frigorifique", 16400, 14, [13, 43, 73, 105, 135, 165], {}],
    ],
    ventes: [
      ["FRESH IMPORT BV", "Primeurs export", 74000, 0, [11, 44, 75, 106, 136, 167, 198], { retard: [75] }],
      ["MARCHES DU NORD SARL", "Primeurs", 39000, 20, [21, 81, 141, 201], {}],
    ],
  },
}

export function exerciceDemo(now = new Date()) {
  // Debut janvier, l'exercice precedent reste le plus parlant.
  return new Date(now.getTime() - 45 * JOUR).getFullYear()
}

export function buildSeed(now = new Date()) {
  const t = now.getTime()
  const jour = (age) => isoDay(t - age * JOUR)
  const factures = []
  const exercice = exerciceDemo(now)

  const ajouter = (f) => {
    const id = factures.length + 1
    const { compte_pcm, categorie } = imputer(`${f.fournisseur} ${f.objet}`, f.type)
    factures.push({
      id, compte_pcm, categorie, statut: "traite", confidence: 0.97, validation_status: "valide",
      exercice_rattachement: Number(f.date_facture.slice(0, 4)), traitement_comptable: "exercice_courant",
      analyse_ai: "Montants cohérents, aucun indice de rattachement à un autre exercice.",
      nom_fichier: `${f.num_facture}.pdf`, created_at: `${f.date_facture}T09:00:00`, notes: "",
      ...f,
    })
  }

  Object.entries(FLUX).forEach(([dossierId, flux]) => {
    ;["achats", "ventes"].forEach((sens) => {
      flux[sens].forEach(([nom, objet, base, taux, ages, opts], ligne) => {
        const type = sens === "ventes" ? "vente" : "achat"
        const prefixe = type === "vente" ? "CL" : opts.etranger ? "FE" : "FL"
        ages.forEach((age, i) => {
          // Variation deterministe de +/- 12 % pour des courbes credibles.
          const variation = opts.fixe ? 1 : 1 + (((i * 7 + ligne * 5) % 9) - 4) * 0.03
          const montant_ht = round2(base * variation)
          const tva = round2(montant_ht * (taux / 100))
          const enRetard = opts.retard?.includes(age)
          const date_facture = jour(age)
          ajouter({
            dossier_id: Number(dossierId), type, fournisseur: nom, objet, code_tiers: codeTiers(nom, prefixe),
            montant_ht, tva, montant_ttc: round2(montant_ht + tva), date_facture, date_echeance: jour(age - 60),
            num_facture: `${type === "vente" ? "VTE" : nom.slice(0, 3)}-${date_facture.slice(2, 4)}${date_facture.slice(5, 7)}-${String(dossierId * 100 + ligne * 10 + i).padStart(3, "0")}`,
            paiement: age > 60 && !enRetard ? "payee" : "en_attente",
          })
        })
        if (opts.doublon) {
          const source = factures.findLast((f) => f.fournisseur === nom && f.date_facture === jour(opts.doublon))
          ajouter({
            ...source, id: factures.length + 1, date_facture: jour(opts.doublon - 2), num_facture: `${source.num_facture}B`,
            nom_fichier: `${source.num_facture}B.pdf`, validation_status: "a_verifier", confidence: 0.74,
            analyse_ai: "Doublon probable : même fournisseur et même montant à deux jours d'intervalle.",
          })
        }
      })
    })
  })

  // Quelques factures a traiter, pour que la file de revue ne soit pas vide.
  const aRevoir = factures.filter((f) => f.dossier_id === 2 && f.type === "achat" && f.paiement !== "payee" && f.validation_status === "valide")
  aRevoir.slice(0, 2).forEach((f, i) => {
    f.validation_status = "a_verifier"
    f.confidence = i ? 0.71 : 0.78
    f.analyse_ai = "Compte de charge à confirmer avant validation."
  })
  aRevoir.slice(2, 4).forEach((f) => { f.validation_status = "a_valider"; f.statut = "a_valider"; f.confidence = 0.9 })

  const at = (heures) => new Date(t - heures * 3600000).toISOString()
  return {
    seededAt: t,
    nextId: 10000,
    user: { id: 1, email: "ziyad@cabinet-demo.example", username: "ziyad", nom: "Ziyad B.", role: "admin", status: "active" },
    users: [
      { id: 1, email: "ziyad@cabinet-demo.example", username: "ziyad", nom: "Ziyad B.", role: "admin", status: "active" },
      { id: 2, email: "salma@cabinet-demo.example", username: "salma", nom: "Salma R.", role: "collab", status: "active" },
      { id: 3, email: "yassine@cabinet-demo.example", username: "yassine", nom: "Yassine K.", role: "junior", status: "active" },
    ],
    dossiers: DOSSIERS.map((d) => ({ ...d, exercice_courant: exercice, created_at: jour(300) })),
    factures,
    pcm: {},
    corrections: [
      { id: 1, dossier_id: 2, fournisseur: "NORDIC CLOUD AB", champ: "compte_pcm", valeur_originale: "6111000", valeur_corrigee: "6133000", created_at: at(120) },
      { id: 2, dossier_id: 2, fournisseur: "RAPID FRET MAROC SARL", champ: "compte_pcm", valeur_originale: "6111000", valeur_corrigee: "6142000", created_at: at(290) },
    ],
    relances: [],
    team: [
      { id: 1, dossier_id: 2, user_id: 2, user_name: "Salma R.", user_email: "salma@cabinet-demo.example", content: "J'ai deux factures Medina Print avec le même montant, tu peux vérifier s'il y a doublon ?", created_at: at(5) },
      { id: 2, dossier_id: 2, user_id: 3, user_name: "Yassine K.", user_email: "yassine@cabinet-demo.example", content: "Relevé bancaire du mois reçu, prêt pour le rapprochement.", created_at: at(3) },
    ],
    prives: [
      { id: 1, dossier_id: 2, sender_id: 2, recipient_id: 1, sender_name: "Salma R.", sender_email: "salma@cabinet-demo.example", content: "Le client Tanger Mécanique dépasse 60 jours, on relance ?", created_at: at(20) },
    ],
    audit: [
      { id: 1, user_email: "ziyad@cabinet-demo.example", action: "login", ressource: "session", ressource_id: null, details: "Connexion au cabinet", ip: null, created_at: at(6) },
      { id: 2, user_email: "salma@cabinet-demo.example", action: "upload_facture", ressource: "dossier", ressource_id: 2, details: "3 fichier(s) importé(s)", ip: null, created_at: at(26) },
      { id: 3, user_email: "salma@cabinet-demo.example", action: "export_journal", ressource: "dossier", ressource_id: 2, details: "Journal SAGE exporté", ip: null, created_at: at(50) },
    ],
  }
}
