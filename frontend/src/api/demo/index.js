// API de demonstration : memes fonctions et memes formes de reponse que src/api/index.js,
// mais executees dans le navigateur. Les noms correspondent un a un aux fonctions de l'API.
import { fichiers, getState, log, nextId, save } from "./store"
import { codeTiers, genererEcritures, imputer } from "./ecritures"
import { isoDay } from "./seed"
import { lirePdf, parseFacture, parseReleve, parseSociete, rapprocher } from "./extract"
import { facturePdf } from "./samples"
import { diffuser, rapport, repondre } from "./assistant"
import { amendeFacture, isOverdue, isPaid, overdueDays, TAUX_BAM } from "../../utils/loi6921"

const ok = (data, delai = 120) => new Promise((resolve) => setTimeout(() => resolve({ data: structuredClone(data) }), delai))
const erreur = (detail, status = 400) => {
  const e = new Error(detail)
  e.response = { status, data: { detail } }
  return e
}

const dossierPar = (id) => {
  const d = getState().dossiers.find((x) => x.id === Number(id))
  if (!d) throw erreur("Dossier introuvable", 404)
  return d
}
const facturePar = (id) => {
  const f = getState().factures.find((x) => String(x.id) === String(id))
  if (!f) throw erreur("Facture introuvable", 404)
  return f
}
// Le statut de paiement suit la date du jour, comme cote serveur.
const vue = (f) => ({ ...f, paiement: isPaid(f) ? "payee" : isOverdue(f) ? "en_retard" : f.paiement === "en_retard" ? "en_attente" : f.paiement })
const facturesDe = (dossierId) => getState().factures.filter((f) => f.dossier_id === Number(dossierId)).map(vue)
const ecrituresDe = (dossierId) => facturesDe(dossierId).flatMap(genererEcritures)

export const loginUser = () => ok({ access_token: "demo-token" })
export const getMe = () => ok(getState().user)

// Dossiers
export const getDossiers = () => ok(getState().dossiers)
export const getDossier = async (id) => ok(dossierPar(id))
export const updateDossier = async (id, payload) => {
  const d = Object.assign(dossierPar(id), payload)
  save()
  return ok(d)
}
export const createDossier = (data) => {
  const d = {
    regime_tva: "debits", ...data, id: nextId(),
    capital_social: data.capital_social === "" || data.capital_social == null ? null : Number(data.capital_social),
    exercice_courant: new Date().getFullYear(), created_at: new Date().toISOString(),
  }
  getState().dossiers.push(d)
  log("create_dossier", `Dossier ${d.raison_sociale} créé`, "dossier", d.id)
  return ok(d)
}
export const deleteDossier = async (id) => {
  const d = dossierPar(id)
  const s = getState()
  s.dossiers = s.dossiers.filter((x) => x !== d)
  s.factures = s.factures.filter((f) => f.dossier_id !== d.id)
  log("delete_dossier", `Dossier ${d.raison_sociale} supprimé`, "dossier", d.id)
  return ok({ ok: true })
}
export const getPCM = (id) => ok(getState().pcm[id] || [])
export const replacePCM = (id, comptes) => {
  getState().pcm[id] = comptes
  save()
  return ok(comptes)
}
export const extractSocieteFromDoc = async (file) => {
  const texte = await lireTexte(file)
  const societe = parseSociete(texte)
  if (!texte.trim() || societe.confiance === 0) {
    throw erreur("Aucune information lisible. La démo lit le texte des PDF et XML ; les scans et photos nécessitent la version complète avec Claude.", 422)
  }
  return ok(societe, 500)
}

async function lireTexte(file) {
  if (/\.pdf$/i.test(file.name)) {
    try {
      return await lirePdf(file)
    } catch {
      return ""
    }
  }
  if (/\.xml$/i.test(file.name)) {
    const doc = new DOMParser().parseFromString(await file.text(), "text/xml")
    return [...doc.querySelectorAll("*")].filter((el) => !el.children.length)
      .map((el) => `${el.tagName.replace(/_/g, " ")}: ${el.textContent.trim()}`).join("\n")
  }
  if (/\.(csv|txt)$/i.test(file.name)) return file.text()
  if (/\.xlsx?$/i.test(file.name)) {
    const XLSX = await import("xlsx")
    const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true })
    return XLSX.utils.sheet_to_csv(wb.Sheets[wb.SheetNames[0]], { FS: ";", dateNF: "yyyy-mm-dd" })
  }
  return ""
}

// Factures
export const getFactures = (id) => ok(facturesDe(id))
export const getEcritures = (id) => ok(ecrituresDe(id))
export const updateFacture = async (id, payload) => {
  const f = Object.assign(facturePar(id), payload)
  if (payload.validation_status === "valide") f.statut = "traite"
  save()
  return ok(vue(f))
}
export const getFactureFile = async (id) => {
  const f = facturePar(id)
  const fichier = fichiers.get(f.id)
  if (fichier) return { data: fichier }
  // Fichier importe lors d'une visite precedente : l'original n'est pas conserve.
  if (f.importee) throw erreur("Fichier non conservé", 404)
  return { data: new Blob([facturePdf(f, dossierPar(f.dossier_id))], { type: "application/pdf" }) }
}

export const uploadFactures = async (dossierId, files, options = {}) => {
  const dossier = dossierPar(dossierId)
  const resultats = []
  for (const [index, file] of [...files].entries()) {
    options.onUploadProgress?.({ loaded: index + 1, total: files.length })
    if (!/\.(pdf|png|jpe?g)$/i.test(file.name)) {
      resultats.push({ fichier: file.name, statut: "erreur", erreur: "Format non supporté (PDF, PNG, JPG)" })
      continue
    }
    const lu = parseFacture(await lireTexte(file))
    const date_facture = lu.date_facture || isoDay(Date.now())
    const { compte_pcm, categorie } = imputer(`${lu.fournisseur} ${lu.objet}`)
    const fournisseur = lu.fournisseur || file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").toUpperCase()
    const f = {
      id: nextId(), dossier_id: dossier.id, importee: true, nom_fichier: file.name, type: "achat",
      fournisseur, objet: lu.objet, code_tiers: codeTiers(fournisseur), compte_pcm, categorie,
      num_facture: lu.num_facture || file.name.replace(/\.[^.]+$/, ""),
      montant_ht: lu.montant_ht || 0, tva: lu.tva || 0, montant_ttc: lu.montant_ttc || 0,
      date_facture, date_echeance: lu.date_echeance || isoDay(new Date(date_facture).getTime() + 60 * 86400000),
      exercice_rattachement: Number(date_facture.slice(0, 4)), traitement_comptable: "exercice_courant",
      statut: "traite", paiement: "a_rapprocher", validation_status: "a_verifier",
      confidence: lu.coherent ? 0.85 : lu.montant_ttc ? 0.4 : 0,
      analyse_ai: lu.coherent
        ? "Montants lus dans le texte du PDF et cohérents (HT + TVA = TTC). À confirmer avant validation."
        : lu.montant_ttc
          ? "Montants partiels ou incohérents : à compléter."
          : "Aucun montant lisible dans la démo (scan ou photo) : saisie manuelle, ou lecture par Claude dans la version complète.",
      notes: "", created_at: new Date().toISOString(),
    }
    getState().factures.push(f)
    fichiers.set(f.id, file)
    resultats.push({
      id: f.id, fichier: file.name, fournisseur, num_facture: f.num_facture, date_facture, montant_ttc: f.montant_ttc,
      statut: "traite", source_ai: lu.coherent ? "demo" : "fallback", confiance: f.confidence, validation_status: f.validation_status,
    })
  }
  log("upload_facture", `${files.length} fichier(s) importé(s)`, "dossier", dossier.id)
  return ok({ total: files.length, resultats }, 600)
}

export const exportJournal = async (id) => {
  const { classeurJournal } = await import("./exports")
  log("export_journal", "Journal SAGE exporté", "dossier", Number(id))
  return { data: classeurJournal(facturesDe(id), ecrituresDe(id)) }
}
export const exportDgiTva = async (id, mois, annee) => {
  const { csvTva } = await import("./exports")
  log("export_journal", "Déclaration TVA exportée", "dossier", Number(id))
  return { data: csvTva(dossierPar(id), facturesDe(id), mois, annee) }
}

// Rapprochement bancaire
export const getReconciliation = (id) => {
  const resultats = facturesDe(id).map((f) => ({
    facture_id: f.id, fournisseur: f.fournisseur, montant_ttc: f.montant_ttc, date_facture: f.date_facture,
    echeance: f.date_echeance, statut_paiement: f.paiement, retard_jours: overdueDays(f),
    penalite_mad: amendeFacture(f), loi_6921: isOverdue(f),
  }))
  return ok({
    total_factures: resultats.length, retards_loi_6921: resultats.filter((r) => r.loi_6921).length,
    total_penalites_mad: Math.round(resultats.reduce((s, r) => s + r.penalite_mad, 0) * 100) / 100,
    taux_bam_applique: TAUX_BAM, resultats,
  })
}
export const uploadBankStatement = async (id, file) => {
  const lignes = parseReleve(await lireTexte(file))
  if (!lignes.length) throw erreur("Aucune opération lisible dans ce relevé", 422)
  return ok({ source_ai: "demo", bank_lines: rapprocher(lignes, facturesDe(id).filter((f) => !isPaid(f))) }, 500)
}

// Relances
export const sendRelance = (payload) => {
  const s = getState()
  payload.facture_ids.forEach((facture_id) => s.relances.unshift({
    id: nextId(), facture_id, niveau: payload.niveau, destinataire_email: payload.destinataire_email,
    envoye: false, envoye_at: null, created_at: new Date().toISOString(),
  }))
  log("send_relance", `Relance niveau ${payload.niveau}, ${payload.facture_ids.length} facture(s)`, "facture", payload.facture_ids[0])
  return ok({ envoye: false, count: payload.facture_ids.length, message: "Relance enregistrée (démo : aucun email n'est envoyé)" })
}
export const getRelances = (id) => {
  const ids = new Set(facturesDe(id).map((f) => f.id))
  return ok(getState().relances.filter((r) => ids.has(r.facture_id)))
}

// Assistant et rapport
export const sendChatMessage = async (payload, handlers) =>
  diffuser(repondre(payload.message, dossierPar(payload.dossier_id), facturesDe(payload.dossier_id)), handlers)
export const generateMonthlyReport = async (id, mois, annee, handlers) =>
  diffuser(rapport(dossierPar(id), facturesDe(id), Number(mois), Number(annee)), handlers, 8)

// Messagerie interne
export const getTeamMessages = (id) => ok(getState().team.filter((m) => m.dossier_id === Number(id)), 0)
export const postTeamMessage = (id, content) => {
  const { user, team } = getState()
  const m = { id: nextId(), dossier_id: Number(id), user_id: user.id, user_name: user.nom, user_email: user.email, content, created_at: new Date().toISOString() }
  team.push(m)
  save()
  return ok(m)
}
const conversation = (id, autre) => getState().prives.filter((m) =>
  m.dossier_id === Number(id) && [m.sender_id, m.recipient_id].includes(Number(autre)))
export const getPrivateChatContacts = (id) => {
  const s = getState()
  return ok(s.users.filter((u) => u.id !== s.user.id && u.status !== "disabled").map((u) => {
    const dernier = conversation(id, u.id).at(-1)
    return { id: u.id, email: u.email, nom: u.nom, role: u.role, last_message: dernier?.content ?? null, last_message_at: dernier?.created_at ?? null }
  }), 0)
}
export const getPrivateMessages = (id, autre) => ok(conversation(id, autre), 0)
export const postPrivateMessage = (id, autre, content) => {
  const { user, prives } = getState()
  const m = { id: nextId(), dossier_id: Number(id), sender_id: user.id, recipient_id: Number(autre), sender_name: user.nom, sender_email: user.email, content, created_at: new Date().toISOString() }
  prives.push(m)
  save()
  return ok(m)
}

// Administration. Les mots de passe saisis ne sont jamais conserves.
export const getAdminUsers = () => ok(getState().users)
export const createAdminUser = async ({ nom, email, role }) => {
  const s = getState()
  if (s.users.some((u) => u.email.toLowerCase() === email.trim().toLowerCase())) throw erreur("Email déjà utilisé", 409)
  const u = { id: nextId(), nom, email: email.trim(), role, status: "active" }
  s.users.push(u)
  log("create_user", `${u.nom} (${u.role})`, "user", u.id)
  return ok(u)
}
export const updateAdminUser = async (id, payload) => {
  const u = getState().users.find((x) => x.id === Number(id))
  if (!u) throw erreur("Utilisateur introuvable", 404)
  ;["nom", "role", "status"].forEach((k) => { if (payload[k] != null) u[k] = payload[k] })
  log("update_user", u.nom, "user", u.id)
  return ok(u)
}
export const getAuditLog = () => ok(getState().audit)

// Apprentissage
export const recordCorrection = (payload) => {
  const c = { ...payload, id: nextId(), created_at: new Date().toISOString() }
  getState().corrections.unshift(c)
  save()
  return ok({ id: c.id, rag_indexed: false, rag_available: false })
}
export const getCorrections = (id) => ok(getState().corrections.filter((c) => c.dossier_id === Number(id)))
export const getRagStatus = () => ok({ rag_available: false, demo: true, message: "Simulé dans la démo" })
