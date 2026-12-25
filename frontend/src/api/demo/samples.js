// Documents d'exemple generes a la volee, pour essayer l'import sans avoir de facture sous la main.
import { getState } from "./store"
import { isoDay } from "./seed"
import { isPaid } from "../../utils/loi6921"

const JOUR = 86400000
const mad = (n) => Number(n || 0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, " ").replace(".", ",")
const fr = (iso) => (iso ? iso.split("-").reverse().join("/") : "")

// PDF minimal d'une page, texte Helvetica. Chaque ligne : [x, y, taille, texte, gras].
export function creerPdf(lignes, traits = []) {
  const echappe = (s) => String(s).replace(/[\\()]/g, "\\$&")
  const contenu = [
    ...traits.map(([x1, y1, x2, y2]) => `0.6 w 0.75 G ${x1} ${y1} m ${x2} ${y2} l S`),
    ...lignes.map(([x, y, taille, texte, gras]) => `BT /${gras ? "F2" : "F1"} ${taille} Tf ${x} ${y} Td (${echappe(texte)}) Tj ET`),
  ].join("\n")
  const police = (nom) => `<< /Type /Font /Subtype /Type1 /BaseFont /${nom} /Encoding /WinAnsiEncoding >>`
  const objets = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>",
    `<< /Length ${contenu.length} >>\nstream\n${contenu}\nendstream`,
    police("Helvetica"),
    police("Helvetica-Bold"),
  ]
  let pdf = "%PDF-1.4\n"
  const offsets = objets.map((o, i) => {
    const pos = pdf.length
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`
    return pos
  })
  const xref = pdf.length
  pdf += `xref\n0 ${objets.length + 1}\n0000000000 65535 f \n`
  pdf += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")
  pdf += `trailer\n<< /Size ${objets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
  // Latin-1 : un caractere = un octet, les offsets restent justes.
  return Uint8Array.from(pdf, (c) => (c.charCodeAt(0) < 256 ? c.charCodeAt(0) : 63))
}

export function facturePdf(f, dossier) {
  const societe = dossier?.raison_sociale || "Client"
  const [emetteur, client] = f.type === "vente" ? [societe, f.fournisseur] : [f.fournisseur, societe]
  const taux = f.montant_ht > 0 ? Math.round((f.tva / f.montant_ht) * 100) : 0
  return creerPdf(
    [
      [56, 770, 18, emetteur, true],
      [56, 750, 9, "Document fictif, démonstration FinDoc"],
      [56, 700, 13, `Facture N° ${f.num_facture || ""}`, true],
      [56, 680, 10, `Date : ${fr(f.date_facture)}`],
      [56, 664, 10, `Échéance : ${fr(f.date_echeance)}`],
      [340, 700, 10, "Client :"],
      [340, 684, 11, client, true],
      [56, 600, 10, `Objet : ${f.objet || f.categorie || "Prestation"}`],
      [330, 540, 11, "Total HT"], [450, 540, 11, `${mad(f.montant_ht)} MAD`],
      [330, 518, 11, `TVA ${taux} %`], [450, 518, 11, `${mad(f.tva)} MAD`],
      [330, 490, 12, "Total TTC", true], [450, 490, 12, `${mad(f.montant_ttc)} MAD`, true],
    ],
    [[56, 735, 539, 735], [56, 620, 539, 620], [330, 508, 539, 508], [56, 460, 539, 460]]
  )
}

const pdfFile = (octets, nom) => new File([octets], nom, { type: "application/pdf" })

export function facturesExemple(dossierId) {
  const dossier = getState().dossiers.find((d) => d.id === Number(dossierId))
  const jour = (n) => isoDay(Date.now() + n * JOUR)
  const suffixe = String(Date.now()).slice(-4)
  return [
    { fournisseur: "ATELIER NUMERIQUE SARL", objet: "Maintenance informatique", montant_ht: 8500, tva: 1700, montant_ttc: 10200, num_facture: `ATN-${suffixe}`, date_facture: jour(-4), date_echeance: jour(56) },
    { fournisseur: "GARAGE ANFA SERVICES", objet: "Carburant et entretien flotte", montant_ht: 3240, tva: 648, montant_ttc: 3888, num_facture: `GAS-${suffixe}`, date_facture: jour(-2), date_echeance: jour(28) },
  ].map((f) => pdfFile(facturePdf(f, dossier), `facture-exemple-${f.num_facture}.pdf`))
}

export function releveExemple(dossierId) {
  const factures = getState().factures.filter((f) => f.dossier_id === Number(dossierId) && !isPaid(f) && f.statut !== "erreur")
  const choisir = (type) => factures.filter((f) => (f.type || "achat") === type).sort((a, b) => a.date_facture.localeCompare(b.date_facture)).slice(0, 3)
  const mouvements = [...choisir("achat"), ...choisir("vente")].map((f, i) => {
    const vente = f.type === "vente"
    return [isoDay(Date.now() - (i + 1) * JOUR), `${vente ? "VIR RECU" : "VIR EMIS"} ${f.fournisseur}`, vente ? f.montant_ttc : -f.montant_ttc]
  })
  mouvements.push([isoDay(Date.now() - 3 * JOUR), "FRAIS TENUE DE COMPTE", -85])
  const csv = ["date;libelle;montant", ...mouvements.map(([d, l, m]) => `${fr(d)};${l};${m.toFixed(2).replace(".", ",")}`)].join("\n")
  return [new File([csv], "releve-exemple.csv", { type: "text/csv" })]
}

export function societeExemple() {
  const lignes = [
    "EXTRAIT DU REGISTRE DE COMMERCE",
    "Raison sociale : MENUISERIE BOUREGREG SARL",
    "Capital social : 200 000 MAD",
    "ICE : 004567890123456",
    "Identifiant fiscal : 45678901",
    "Registre de commerce : 67890 Rabat",
    "CNSS : 6543210",
    "Adresse : Quartier industriel, Rabat",
    "Ville : Rabat",
    "Téléphone : +212 500 000 004",
    "Email : contact@menuiserie-bouregreg.example",
    "Activité : Menuiserie et agencement",
  ]
  return [pdfFile(creerPdf(lignes.map((l, i) => [56, 770 - i * 26, i ? 11 : 15, l, !i])), "extrait-rc-exemple.pdf")]
}
