// Lecture reelle des documents dans le navigateur (texte du PDF + regles), sans IA.
// Meme logique que parse_invoice_text dans backend/services/document_ai.py.

export async function lirePdf(file) {
  const [pdfjs, worker] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
  const pdf = await task.promise
  const pages = []
  for (let n = 1; n <= Math.min(pdf.numPages, 10); n += 1) {
    const { items } = await (await pdf.getPage(n)).getTextContent()
    pages.push(regrouperLignes(items))
  }
  await task.destroy()
  return pages.join("\n")
}

export function regrouperLignes(items) {
  const lignes = []
  items.filter((it) => it.str?.trim()).forEach((it) => {
    const [, , , , x, y] = it.transform
    let ligne = lignes.find((l) => Math.abs(l.y - y) < 3)
    if (!ligne) lignes.push((ligne = { y, morceaux: [] }))
    ligne.morceaux.push({ x, str: it.str.trim() })
  })
  return lignes
    .sort((a, b) => b.y - a.y)
    .map((l) => l.morceaux.sort((a, b) => a.x - b.x).map((m) => m.str).join(" "))
    .join("\n")
}

const NUMBER = /\d{1,3}(?:[ .\u00a0\u202f]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?/g
const TTC = /t\.?\s?t\.?\s?c\b|net\s+[aà]\s+payer|total\s+[aà]\s+payer|montant\s+total|total\s+g[eé]n[eé]ral/i
const HT = /\bh\.?\s?t\b|hors\s+tax/i
const TVA = /\bt\.?\s?v\.?\s?a\b|\btaxe\b/i
const ECHEANCE = /[eé]ch[eé]ance|due\s+date|payable\s+(?:avant|le)/i
const NUMERO = /(?:facture|invoice)\s*(?:n\s*[°o]|n\b|num[eé]ro|no\.?|#)?\s*[:.]?\s*([A-Z0-9][A-Z0-9/\-_.]{2,})/i

export function toFloat(value) {
  let s = String(value ?? "").replace(/[\s\u00a0\u202f]|MAD|DHS?/gi, "")
  if (!s) return null
  if (s.includes(",") && s.includes(".")) {
    // Le dernier separateur est le separateur decimal.
    s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "")
  } else {
    s = s.replace(",", ".")
    if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "")
  }
  const n = Number(s.replace(/[^0-9.-]/g, ""))
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null
}

export function lireDate(ligne) {
  let m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(ligne)
  let y, mo, d
  if (m) [, y, mo, d] = m
  else {
    m = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/.exec(ligne)
    if (!m) return null
    ;[, d, mo, y] = m
  }
  const date = new Date(Date.UTC(+y, +mo - 1, +d))
  if (date.getUTCMonth() !== +mo - 1 || date.getUTCDate() !== +d) return null
  return date.toISOString().slice(0, 10)
}

function montantLigne(ligne) {
  const tous = ligne.match(NUMBER) || []
  const utiles = tous.filter((c) => !/^\d{1,2}$/.test(c.trim()) || tous.length === 1)
  return utiles.length ? toFloat(utiles.at(-1)) : null
}

const r2 = (n) => Math.round(n * 100) / 100

export function parseFacture(texte) {
  const lignes = String(texte || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  let ht = null, tva = null, ttc = null, date_facture = null, date_echeance = null, num_facture = null
  for (const l of lignes) {
    if (ttc === null && TTC.test(l)) ttc = montantLigne(l)
    else if (ht === null && HT.test(l)) ht = montantLigne(l)
    else if (tva === null && TVA.test(l) && !/\bICE\b|identifiant/i.test(l)) tva = montantLigne(l)

    if (date_echeance === null && ECHEANCE.test(l)) date_echeance = lireDate(l)
    else if (date_facture === null) date_facture = lireDate(l)

    if (num_facture === null) {
      const m = NUMERO.exec(l)
      if (m && /\d/.test(m[1])) num_facture = m[1].replace(/\.$/, "")
    }
  }
  if (ht !== null && ttc !== null && tva === null) tva = r2(ttc - ht)
  else if (ttc !== null && tva !== null && ht === null) ht = r2(ttc - tva)
  else if (ht !== null && tva !== null && ttc === null) ttc = r2(ht + tva)

  const fournisseur = lignes.slice(0, 8)
    .find((l) => /[A-Za-z]{3}/.test(l) && !/^(facture|invoice|date|client)\b/i.test(l))?.slice(0, 120) || ""
  const objet = lignes.find((l) => /^(objet|d[eé]signation)\s*:/i.test(l))?.replace(/^[^:]+:\s*/, "") || ""
  const coherent = ![ht, tva, ttc].includes(null) && ttc > 0 && Math.abs(ht + tva - ttc) <= 1
  return { fournisseur, objet, num_facture, date_facture, date_echeance, montant_ht: ht, tva, montant_ttc: ttc, coherent }
}

export function parseReleve(texte) {
  const lignes = []
  String(texte || "").split(/\r?\n/).forEach((brut) => {
    const date = lireDate(brut)
    if (!date) return
    let libelle, montant
    if (brut.includes(";")) {
      const cols = brut.split(";").map((c) => c.trim())
      libelle = cols[1]
      // Colonnes possibles : montant signe, ou debit puis credit.
      const [a, b] = [toFloat(cols[2]), toFloat(cols[3])]
      montant = cols[2] ? (cols.length > 3 && cols[3] === "" && a > 0 ? -a : a) : b
    } else {
      const reste = brut.replace(/\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4}/, "").trim()
      const m = /^(.*?)\s+([-+\u2212]?\s?\d[\d\s\u00a0\u202f.,]*)$/.exec(reste)
      if (!m) return
      libelle = m[1].trim()
      montant = toFloat(m[2].replace("\u2212", "-"))
    }
    if (!libelle || !montant) return
    const id = `txn-${lignes.length + 1}`
    lignes.push({
      id, date, libelle, montant, type: montant >= 0 ? "credit" : "debit",
      reference: libelle.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12) || id,
    })
  })
  return lignes
}

// Rapprochement : sens, montant (2 %), proximite de date et nom du tiers. Une facture n'est proposee qu'une fois.
export function rapprocher(lignes, factures) {
  const prises = new Set()
  return lignes.map((ligne) => {
    const montant = Math.abs(ligne.montant)
    const sens = ligne.montant >= 0 ? "vente" : "achat"
    let best = null
    factures.forEach((f) => {
      if (!f.montant_ttc || prises.has(f.id) || (f.type || "achat") !== sens) return
      const ecart = Math.abs(montant - f.montant_ttc)
      if (ecart > montant * 0.02 && ecart > 5) return
      let score = ecart
      const jours = Math.abs(new Date(f.date_echeance || f.date_facture) - new Date(ligne.date)) / 86400000
      if (jours <= 10) score -= 10 - jours
      if ((f.fournisseur || "").toUpperCase().split(/\s+/).some((w) => w.length > 3 && ligne.libelle.toUpperCase().includes(w))) score -= 5
      if (!best || score < best.score) best = { f, score }
    })
    if (best) prises.add(best.f.id)
    return { ...ligne, matched_to: best?.f.id ?? null, matched_label: best?.f.fournisseur ?? null, match_score: best ? r2(best.score) : 0 }
  })
}

const champ = (texte, re) => re.exec(texte)?.[1]?.trim() || ""

export function parseSociete(texte) {
  const t = String(texte || "")
  const forme = champ(t, /\b(SARL[ -]AU|SARL|SNC|SCS|GIE|SA)\b/)
  const res = {
    raison_sociale: champ(t, /(?:raison sociale|d[eé]nomination)\s*:?\s*(.+)/i),
    forme_juridique: forme.replace(" ", "-") || "SARL",
    ice: champ(t, /\bICE\b\D{0,5}(\d{15})/),
    if_number: champ(t, /(?:identifiant fiscal|\bIF\b)\D{0,8}(\d{6,10})/i),
    rc_number: champ(t, /(?:registre (?:de|du) commerce|\bRC\b)\s*(?:\(RC\))?\s*:?\s*(\d{3,}[^\n]*)/i),
    cnss_number: champ(t, /CNSS\D{0,5}(\d{5,10})/i),
    capital_social: toFloat(champ(t, /capital(?: social)?\s*:?\s*([\d\s.,\u00a0]+)/i)),
    adresse: champ(t, /(?:adresse|si[eè]ge(?: social)?)\s*:?\s*(.+)/i),
    ville: champ(t, /ville\s*:?\s*(.+)/i),
    telephone: champ(t, /t[eé]l[eé]?(?:phone)?\s*:?\s*([+\d][\d\s.]{7,})/i),
    email_societe: champ(t, /([\w.+-]+@[\w-]+\.[\w.-]+)/),
    site_web: champ(t, /(?:site(?: web)?)\s*:?\s*(\S+\.\S+)/i),
    secteur: champ(t, /(?:secteur|activit[eé])\s*:?\s*(.+)/i),
    regime_tva: /encaissement/i.test(t) ? "encaissements" : "debits",
  }
  const cles = ["raison_sociale", "ice", "if_number", "rc_number", "ville", "adresse"]
  res.confiance = Math.round((cles.filter((k) => res[k]).length / cles.length) * 95) / 100
  return res
}
