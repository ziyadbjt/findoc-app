import { describe, expect, it } from "vitest"
import { amende, amendeFacture, echeance, isOverdue, overdueDays } from "./loi6921"

const NOW = new Date("2026-12-21")

describe("loi 69-21", () => {
  it("applique le taux BAM le premier mois puis +0,85 % par mois entamé", () => {
    expect(amende(10000, 1, 2.25)).toBe(225)
    expect(amende(10000, 31, 2.25)).toBe(310)
    expect(amende(10000, 95, 2.25)).toBe(480)
    expect(amende(10000, 0, 2.25)).toBe(0)
  })

  it("plafonne l'échéance à 120 jours et met 60 jours par défaut", () => {
    expect(echeance({ date_facture: "2026-01-01" }).toISOString().slice(0, 10)).toBe("2026-03-02")
    expect(echeance({ date_facture: "2026-01-01", date_echeance: "2026-12-31" }).toISOString().slice(0, 10)).toBe("2026-05-01")
  })

  it("ne met jamais une facture payée en retard", () => {
    const f = { date_facture: "2026-01-01", montant_ttc: 12000, paiement: "payée" }
    expect(isOverdue(f, NOW)).toBe(false)
    expect(amendeFacture(f, NOW)).toBe(0)
  })

  it("calcule le retard d'une facture impayée comme le backend", () => {
    const f = { date_facture: "2026-10-01", date_echeance: "2026-11-30", montant_ttc: 12000, paiement: "en_attente" }
    expect(overdueDays(f, NOW)).toBe(21)
    expect(amendeFacture(f, NOW)).toBe(270)
  })
})
