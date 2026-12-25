import { beforeEach, describe, expect, it } from "vitest"
import * as api from "../index"
import * as demo from "./index"
import { buildSeed } from "./seed"
import { genererEcritures } from "./ecritures"
import { parseFacture, parseReleve, parseSociete, rapprocher, toFloat } from "./extract"
import { facturesExemple, releveExemple } from "./samples"
import { getState, resetState } from "./store"
import { isOverdue } from "../../utils/loi6921"

const memoire = new Map()
const stockage = {
  getItem: (k) => memoire.get(k) ?? null, setItem: (k, v) => memoire.set(k, String(v)),
  removeItem: (k) => memoire.delete(k), clear: () => memoire.clear(),
}

beforeEach(() => {
  memoire.clear()
  Object.defineProperty(globalThis, "localStorage", { value: stockage, configurable: true })
  Object.defineProperty(globalThis, "sessionStorage", { value: stockage, configurable: true })
  resetState()
})

describe("jeu de donnees", () => {
  it("reste coherent quelle que soit la date de visite", () => {
    for (const date of ["2027-01-02", "2027-06-15", "2028-02-29"]) {
      const { factures } = buildSeed(new Date(`${date}T12:00:00Z`))
      expect(new Set(factures.map((f) => f.id)).size).toBe(factures.length)
      factures.forEach((f) => {
        expect(f.montant_ht + f.tva).toBeCloseTo(f.montant_ttc, 2)
        const e = genererEcritures(f)
        expect(e.reduce((s, l) => s + l.debit - l.credit, 0)).toBeCloseTo(0, 2)
      })
      expect(factures.filter((f) => f.dossier_id === 2 && isOverdue(f, new Date(`${date}T12:00:00Z`))).length).toBe(5)
    }
  })
})

describe("lecture de documents", () => {
  it("lit les nombres aux formats francais et anglais", () => {
    expect(toFloat("12 400,50 MAD")).toBe(12400.5)
    expect(toFloat("1.234,56")).toBe(1234.56)
    expect(toFloat("1,234.56")).toBe(1234.56)
    expect(toFloat("12.400")).toBe(12400)
  })

  it("extrait une facture", () => {
    const f = parseFacture("ATELIER X SARL\nFacture N° AX-12\nDate : 03/11/2026\nÉchéance : 02/01/2027\nTotal HT 8 500,00 MAD\nTVA 20 % 1 700,00 MAD\nTotal TTC 10 200,00 MAD")
    expect(f).toMatchObject({ fournisseur: "ATELIER X SARL", num_facture: "AX-12", date_facture: "2026-11-03", date_echeance: "2027-01-02", montant_ht: 8500, tva: 1700, montant_ttc: 10200, coherent: true })
    expect(parseFacture("photo illisible").coherent).toBe(false)
  })

  it("lit un releve et ne propose une facture qu'une fois, dans le bon sens", () => {
    const lignes = parseReleve("date;libelle;montant\n03/11/2026;VIR EMIS ALPHA;-1200,00\n04/11/2026;VIR RECU ALPHA;1200,00\n05/11/2026;VIR EMIS ALPHA;-1200,00")
    expect(lignes.map((l) => l.montant)).toEqual([-1200, 1200, -1200])
    const res = rapprocher(lignes, [{ id: 1, type: "achat", fournisseur: "ALPHA", montant_ttc: 1200, date_facture: "2026-11-01" }])
    expect(res.map((l) => l.matched_to)).toEqual([1, null, null])
  })

  it("extrait une fiche societe", () => {
    expect(parseSociete("Raison sociale : BETA SARL\nICE : 004567890123456\nVille : Rabat\nCapital social : 200 000 MAD"))
      .toMatchObject({ raison_sociale: "BETA SARL", forme_juridique: "SARL", ice: "004567890123456", ville: "Rabat", capital_social: 200000 })
  })
})

describe("api de demonstration", () => {
  it("couvre toutes les fonctions de l'API", () => {
    Object.keys(api).forEach((nom) => expect(demo[nom], nom).toBeTypeOf("function"))
  })

  it("conserve les modifications et repart a neuf apres reinitialisation", async () => {
    const [f] = (await demo.getFactures(2)).data
    await demo.updateFacture(f.id, { fournisseur: "MODIFIE" })
    expect((await demo.getFactures(2)).data[0].fournisseur).toBe("MODIFIE")
    expect(localStorage.getItem("findoc:demo:v1")).toContain("MODIFIE")
    resetState()
    expect((await demo.getFactures(2)).data[0].fournisseur).toBe(f.fournisseur)
  })

  it("rapproche le releve d'exemple avec les factures ouvertes", async () => {
    const [fichier] = releveExemple(2)
    fichier.text = () => new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsText(fichier) })
    const { bank_lines } = (await demo.uploadBankStatement(2, fichier)).data
    expect(bank_lines).toHaveLength(7)
    expect(bank_lines.filter((l) => l.matched_to)).toHaveLength(6)
  })

  it("ne conserve jamais les mots de passe saisis", async () => {
    await demo.createAdminUser({ nom: "Test", email: "t@demo.example", role: "collab", password: "secret-saisi" })
    expect(JSON.stringify(getState())).not.toContain("secret-saisi")
  })

  it("repond avec les chiffres du dossier", async () => {
    let texte = ""
    await demo.sendChatMessage({ dossier_id: 2, message: "Quels retards ?" }, { onChunk: (c) => { texte += c } })
    expect(texte).toMatch(/^5 factures en retard/)
  })

  it("genere des PDF d'exemple", () => {
    const fichiers = facturesExemple(2)
    expect(fichiers).toHaveLength(2)
    fichiers.forEach((f) => expect(f.type).toBe("application/pdf"))
  })
})
